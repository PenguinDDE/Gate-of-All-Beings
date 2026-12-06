const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const modules = process.env.MODULES_DIR || (process.env.IRIDESCENTLY_ENVIRONMENT === 'test' &&
  process.env.IRIDESCENTLY_STORAGE_ROOT &&
  path.join(process.env.IRIDESCENTLY_STORAGE_ROOT, 'test/releases/candidate/modules'));
assert(modules, 'Set MODULES_DIR or build the test module candidate');
const base = 'http://localhost:8089';
const shell = '/app/shell/m/management';

async function verify(allowCache) {
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_EXECUTABLE || chromium.executablePath(),
    ignoreDefaultArgs:allowCache ? ['--disable-back-forward-cache'] : [],
    args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15_000);
    if (allowCache && process.env.NAV_DIAGNOSTICS) {
      const devtools = await page.context().newCDPSession(page);
      await devtools.send('Page.enable');
      devtools.on('Page.backForwardCacheNotUsed', event => console.log(JSON.stringify(event)));
    }
    const reports = [], errors = [], cloudWrites = [];
    page.on('pageerror', error => errors.push(error.stack));
    page.on('request', request => {
      if (request.method() !== 'POST') return;
      if (request.url() === base + '/api/progress/report') reports.push(request.postDataJSON());
      if (request.url() === base + '/api/game/save') cloudWrites.push(request.postDataJSON());
    });
    await page.addInitScript(() => {
      window.addEventListener('pageshow', event => {
        const trace = JSON.parse(sessionStorage.getItem('navigation95') || '[]');
        trace.push({path:location.pathname, persisted:event.persisted,
          navigation:performance.getEntriesByType('navigation')[0]?.type,
          reasons:performance.getEntriesByType('navigation')[0]?.notRestoredReasons?.toJSON()});
        sessionStorage.setItem('navigation95', JSON.stringify(trace));
      });
    });
    const trace = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('navigation95') || '[]'));
    const identity = name => page.waitForFunction(name => document.querySelector('#identity')?.textContent === name, name);
    const switchTo = async id => {
      await page.locator('#' + id.toLowerCase()).click();
      await identity('Fixture ' + id);
      const account = await page.evaluate(() => fetch('/api/user').then(r => r.json()));
      assert.equal(account.kind, 'local');
      assert.equal(account.nickname, 'Fixture ' + id);
      return account.user_id;
    };
    const enter = async () => {
      if (allowCache) await page.locator('#management').evaluate(a => { a.search = '?bfcache=1'; });
      await page.locator('#management').click();
    };
    const home = async () => {
      await page.locator('#iridescently-shell-return').click();
      await page.locator('#home').waitFor();
    };
    const loaded = name => page.waitForFunction(name => {
      const app = document.querySelector('#app');
      const view = document.querySelector('#iridescently-shell-view');
      const account = document.querySelector('#account-status')?.textContent;
      const shellUser = document.querySelector('#iridescently-shell-user')?.textContent;
      return app && !app.inert && !view.inert && account?.includes(name) && shellUser === name;
    }, name);
    const width = () => page.evaluate(() => window.__lingjing.state().space.width);
    const readCloud = () => page.evaluate(async () => {
      const r = await fetch('/api/game/load');
      return {status:r.status, data:await r.json()};
    });
    const save = async () => {
      const response = page.waitForResponse(r => r.url() === base + '/api/game/save' && r.request().method() === 'POST');
      await page.locator('#btn-save').click();
      assert((await response).ok(), 'real Huiguan save must succeed');
    };

    await page.goto(base);
    const userA = await switchTo('A');
    await enter();
    await loaded('Fixture A');
    const originalWidth = await width();
    await page.locator('#btn-pause').click();
    await page.locator('#btn-expand').click();
    await save();
    const savedWidth = originalWidth + 1;
    assert.equal((await readCloud()).data.state.space.width, savedWidth);
    await home();
    await page.goBack({waitUntil:'commit'});
    await loaded('Fixture A');
    assert.equal(await width(), savedWidth);
    const firstBack = (await trace()).filter(e => e.path === shell).at(-1);
    assert.equal(firstBack.persisted, allowCache, JSON.stringify(await trace()));
    await page.goForward({waitUntil:'commit'});
    await identity('Fixture A');
    const userB = await switchTo('B');
    assert.notEqual(userA, userB);
    assert.equal((await readCloud()).status, 404, 'B must not see A’s cloud save');
    const beforeSwitchBack = (await trace()).length;
    await page.goBack({waitUntil:'commit'});
    await loaded('Fixture B');
    assert((await trace()).slice(beforeSwitchBack).some(e => e.path === shell && e.persisted === allowCache),
      'The browser must take the expected cache path when returning after an account change');
    assert.equal(await width(), originalWidth, 'B must not see A’s local or cached game');
    assert.equal((await readCloud()).status, 404, 'restoring the page must not upload A’s map to B');
    assert.equal(cloudWrites.length, 1, 'navigation must not submit an extra cloud save');
    assert.equal(reports.length, 1, 'navigation must not report progress again');
    await save();
    assert.equal((await readCloud()).data.state.space.width, originalWidth);
    await home();
    assert.equal(await switchTo('A'), userA);
    await enter();
    await loaded('Fixture A');
    assert.equal(await width(), savedWidth);
    assert.equal((await readCloud()).data.state.space.width, savedWidth);
    assert.equal(await page.locator('.module-embed #app').count(), 1);
    assert.equal(cloudWrites.length, 2);
    assert.equal(reports.length, 2);
    assert.deepEqual(errors, []);
    console.log('PASS Chromium %s %s real A=%s → B=%s → A, widths %d/%d/%d, saves=%d reports=%d', browser.version(),
      allowCache ? 'BFCache' : 'cold', userA, userB, savedWidth, originalWidth, savedWidth, cloudWrites.length, reports.length);
    console.log(JSON.stringify(await trace()));
  } finally {
    await browser.close();
  }
}

async function verifyWithFixture(allowCache) {
  const child = spawn(process.env.PYTHON || 'python', ['-B', '-X', 'utf8', path.join(__dirname, 'navigation-account-fixture.py'), modules],
    {windowsHide:true, stdio:['pipe', 'pipe', 'inherit']});
  const done = once(child, 'close');
  try {
    await Promise.race([
      once(child.stdout, 'data').then(([data]) => assert.equal(data.toString().trim(), 'READY')),
      done.then(([code]) => { throw new Error('Fixture exited before it was ready: ' + code); }),
    ]);
    await verify(allowCache);
  } finally {
    child.stdin.end();
    await done;
  }
}

(async () => {
  await verifyWithFixture(false);
  await verifyWithFixture(true);
})().catch(error => { console.error(error); process.exitCode = 1; });
