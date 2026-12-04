/* node apps/huiguan/tests/coc-sheet-browser.cjs — Chromium, synthetic routes only. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const origin = 'http://127.0.0.1:38716';
const site = path.resolve(__dirname, '..');
const assets = {
  '/hero.html': 'text/html',
  '/design-system/design-system.css': 'text/css',
  '/nav-extras.css': 'text/css',
  '/coc.css': 'text/css',
  '/coc.js': 'text/javascript',
  '/coc-lore.js': 'text/javascript',
};

async function run() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    const writes = [];
    const artworkRequests = [];
    let version = 1;
    let saved = null;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const file = url.pathname;
      if (file === '/api/user') return route.fulfill({ json: { logged_in: false } });
      if (file === '/api/oc/coc') {
        if (route.request().method() === 'POST') {
          const payload = route.request().postDataJSON();
          writes.push(payload);
          saved = payload.coc;
          return route.fulfill({ json: { ok: true, version: ++version } });
        }
        if (url.searchParams.get('code') !== 'fixture') return route.fulfill({ status: 404, json: {} });
        return route.fulfill({ json: { code: 'fixture', name: 'Fixture', version, coc: saved } });
      }
      if (Object.hasOwn(assets, file)) return route.fulfill({ path: path.join(site, file.slice(1)), contentType: assets[file] });
      if (file.startsWith('/assets/coc/')) {
        artworkRequests.push(file);
        return route.fulfill({ status: 404 });
      }
      return route.fulfill({ status: 204 });
    });

    await page.goto(origin + '/hero.html#abilities');
    await page.locator('#exampleBanner').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#saveBtn').isVisible(), false);
    assert.equal(await page.locator('#saveState').isVisible(), false);
    assert.equal(await page.locator('#exportBtn').isVisible(), true);
    assert.equal(await page.locator('#printBtn').isVisible(), true);
    assert.equal(await page.locator('[data-list="abilities"]').isVisible(), false);
    await page.locator('[data-sys-icon="4"]').click();
    await page.locator('[data-sys-lore="4"]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-sys-icon="4"] .sys-glyph').textContent(), '金');
    assert.deepEqual(artworkRequests, []);
    await page.keyboard.press('Control+s');
    assert.equal(writes.length, 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);

    await page.goto(origin + '/hero.html?code=fixture#abilities');
    await page.locator('#saveBtn').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#saveState').isVisible(), true);
    const system = page.locator('[data-field="abilities.0.system"]');
    const mp = page.locator('[data-field="abilities.0.mp"]');
    assert.equal(await page.locator('[data-out="ability-mp-sum"]').textContent(), '0');
    await system.selectOption('空间');
    assert.match(await mp.getAttribute('placeholder'), /占位/);
    assert.equal(await mp.inputValue(), '');
    const cost = page.locator('[data-field="abilities.0.cost"]');
    await cost.fill('8 MP');
    assert.equal(await page.locator('[data-out="ability-mp-sum"]').textContent(), '8');
    await cost.fill('1 MP / 刻');
    assert.match(await page.locator('[data-out="ability-mp-note"]').textContent(), /待定/);
    await cost.fill('一张符纸');
    await mp.fill('-1');
    await page.locator('#mp-error-0').waitFor({ state: 'visible' });
    await page.locator('#saveBtn').click();
    assert.equal(writes.length, 0);
    await mp.fill('3');
    assert.match(await page.locator('[data-out="ability-meta-0"]').textContent(), /一张符纸.*灵力：3 MP/);
    await page.locator('#saveBtn').click();
    await page.getByText('已保存', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(writes.length, 1);
    assert.equal(writes[0].version, 1);
    assert.equal(saved.abilities[0].mp, 3);
    await page.route('**/coc-lore.js*', route => route.fulfill({ contentType: 'text/javascript', body:
      fs.readFileSync(path.join(site, 'coc-lore.js'), 'utf8') +
      '\nwindow.COC_LORE.systems.find(x => x.value === "空间").skills = [{ name: "测试技能", desc: "合成测试说明" }];'
    }));
    await page.reload();
    await page.locator('#saveBtn').waitFor({ state: 'visible' });
    await page.locator('[data-sys-icon="0"]').click();
    const lore = page.locator('[data-sys-lore="0"]');
    await lore.getByText('测试技能', { exact: true }).press('Enter');
    await lore.getByText('合成测试说明', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(await mp.inputValue(), '3');
    assert.equal(await system.inputValue(), '空间');

    await page.goto(origin + '/hero.html?code=missing');
    await page.locator('#pageState').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#saveBtn').isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('PASS CoG read-only and owner views, icon interaction, MP save/reload, mobile layout');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
