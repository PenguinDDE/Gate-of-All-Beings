/* hero.html: example mode hides Save, own sheets stay editable and POST canonical snake_case (#274/#275). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../../..');
const ORIGIN = 'http://127.0.0.1:5199';
const STATIC = [['/shared/site-domains/', 'packages/site-domains/'], ['/shared/shared-ui/', 'packages/shared-ui/'], ['/', 'apps/huiguan/']];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css' };

const sheet = {
  schema: 1,
  id: 'fixture',
  identity: { name: '契约测试', code: 'fixture', age_actual: 212, species_type: '妖精' },
  stats_mod: { str: 5 },
  stats_note: { str: '旧注' },
  meta: { archive_no: 'A-1' },
  rules: { initial_budget: 575, age_note: '按旧历' },
};

async function serve(route) {
  const url = new URL(route.request().url());
  const json = body => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  if (url.pathname === '/api/user') return json({ logged_in: false });
  if (url.pathname === '/api/oc/coc' && route.request().method() === 'POST') {
    const body = JSON.parse(route.request().postData());
    return json({ ok: true, version: 2, coc: body.coc });
  }
  if (url.pathname === '/api/oc/coc') return json({ code: 'fixture', name: '契约测试', version: 1, coc: sheet, seed: {} });
  if (url.pathname === '/api/sso-user') return route.fulfill({ status: 401, body: '' });
  if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
  const [prefix, dir] = STATIC.find(([p]) => url.pathname.startsWith(p));
  const file = path.resolve(root, dir, url.pathname.slice(prefix.length));
  if (file.startsWith(path.join(root, dir)) && fs.existsSync(file) && fs.statSync(file).isFile()) {
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  }
  return route.fulfill({ status: 404, body: '' });
}

async function visible(page, id) {
  return page.evaluate(id => {
    const el = document.getElementById(id);
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && el.getClientRects().length > 0;
  }, id);
}

function hasCamelKey(value) {
  if (Array.isArray(value)) return value.some(hasCamelKey);
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([key, item]) => /[a-z0-9][A-Z]/.test(key) || hasCamelKey(item));
  }
  return false;
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.route('**/*', serve);
    const errors = [];

    const example = await context.newPage();
    example.on('pageerror', e => errors.push(e.message));
    await example.goto(ORIGIN + '/hero.html');
    await example.waitForFunction(() => !document.getElementById('exampleBanner').hidden);
    assert.equal(await visible(example, 'exampleBanner'), true, 'example shows its banner');
    assert.equal(await visible(example, 'saveBtn'), false, 'example must hide Save');
    assert.equal(await visible(example, 'saveState'), false, 'example must hide save state');
    assert.equal(await visible(example, 'exportBtn'), true, 'example keeps export');
    assert.equal(await visible(example, 'printBtn'), true, 'example keeps print');

    await example.click('[data-tab="attributes"]');
    assert.equal(await example.locator('#tab-attributes').getAttribute('class'), 'panel active', 'tabs still switch');
    assert.equal(await visible(example, 'saveBtn'), false, 'tab switch keeps Save hidden');

    const downloadEvent = example.waitForEvent('download');
    await example.click('#exportBtn');
    const download = await downloadEvent;
    assert.match(download.suggestedFilename(), /会馆人设\.json$/, 'example still exports JSON');
    await example.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed += 1; }; });
    await example.click('#printBtn');
    assert.equal(await example.evaluate(() => window.__printed), 1, 'example still prints');

    const own = await context.newPage();
    own.on('pageerror', e => errors.push(e.message));
    await own.goto(ORIGIN + '/hero.html?code=fixture');
    await own.waitForFunction(() => document.querySelector('[data-bind="identity.age_actual"]').value === '212');
    assert.equal(await visible(own, 'exampleBanner'), false, 'own sheet hides example banner');
    assert.equal(await visible(own, 'saveBtn'), true, 'own sheet shows Save');
    assert.equal(await visible(own, 'saveState'), true, 'own sheet shows save state');
    await own.fill('[data-bind="identity.age_actual"]', '213');
    await own.click('[data-tab="attributes"]');
    assert.equal(await own.inputValue('[data-field="stats_mod.str"]'), '5', 'snake_case stats_mod renders');

    const post = own.waitForRequest(r => r.url().endsWith('/api/oc/coc') && r.method() === 'POST');
    await own.click('#saveBtn');
    const body = JSON.parse((await post).postData());
    assert.equal(body.coc.schema, 1, 'client writes schema 1');
    assert.equal(body.coc.identity.age_actual, 213, 'client writes snake_case age_actual');
    assert.equal(body.coc.stats_mod.str, 5, 'client writes snake_case stats_mod');
    assert.equal(hasCamelKey(body.coc), false, 'no legacy camelCase keys in POST');
    await own.waitForFunction(() => document.getElementById('saveState').textContent === '已保存');

    // 5xx 不是“没有数据”：不渲染示例档案，也不显示保存按钮，只提示刷新。
    const broken = await context.newPage();
    broken.on('pageerror', e => errors.push(e.message));
    await broken.route('**/api/oc/coc*', r => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' }));
    await broken.goto(ORIGIN + '/hero.html?code=broken');
    await broken.waitForFunction(() => !document.getElementById('pageState').hidden);
    assert.equal(await visible(broken, 'exampleBanner'), false, '5xx must not show the example banner');
    assert.equal(await visible(broken, 'saveBtn'), false, '5xx must hide Save');
    assert.match(await broken.locator('#pageState').textContent(), /503/, '5xx error names the status');

    assert.deepEqual(errors, [], 'no page errors');
    console.log('Huiguan COC sheet UI PASS');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
