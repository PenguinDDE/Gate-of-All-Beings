// Requires Node >=22.13 for node:sqlite.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '../../..');
const modulesDir = process.env.MODULES_DIR || (process.env.IRIDESCENTLY_STORAGE_ROOT &&
  path.join(process.env.IRIDESCENTLY_STORAGE_ROOT, 'test', 'releases/candidate/modules'));
const built = (key) => modulesDir && fs.existsSync(path.join(modulesDir, key, 'index.html'));
if (!built('juling')) throw new Error('juling build missing: run `npm run build:modules -- juling` with a test storage root first');

const home = '<main id="home"><a id="juling" href="/app/shell/m/juling">juling</a></main>';
const shared = {
  '/shared/site-domains/index.js': "window.IridescentlyDomains={service:()=> 'zszm',url:(_,p='')=>location.origin+p}",
  '/shared/shared-session/session.js': "export async function refreshSession(){return {logged_in:true,user_id:'issue95A',kind:'local',name:'Test Keeper'}}",
  '/shared/shared-session/save.js': "export const get=k=>localStorage.getItem('shell:'+k); export const set=(k,v)=>localStorage.setItem('shell:'+k,v)",
};
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.mjs': 'text/javascript; charset=utf-8',
};

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
    srv.once('error', reject);
  });
}

function initTempStorage() {
  const storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-juling-95-'));
  const realRoot = fs.realpathSync(storageRoot);
  const envRoot = path.join(realRoot, 'test');
  const roots = {
    data: path.join(envRoot, 'data'),
    assets: path.join(envRoot, 'assets'),
    cache: path.join(envRoot, 'cache'),
    releases: path.join(envRoot, 'releases'),
    backups: path.join(envRoot, 'backups'),
  };
  for (const dir of Object.values(roots)) fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(roots.data, 'juling'), { recursive: true });
  fs.writeFileSync(
    path.join(roots.data, '.storage-ready.json'),
    JSON.stringify({ schema: 1, state: 'ready', environment: 'test', roots }),
    'utf8',
  );
  return { storageRoot: realRoot, dbPath: path.join(roots.data, 'juling', 'save.db') };
}

async function waitForServer(url, proc) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`juling server exited early with code ${proc.exitCode}`);
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Timed out waiting for juling server');
}

function readDbSoul(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const row = db.prepare('SELECT value FROM save_state WHERE key = ?').get('soul');
    return row ? Number(row.value) : 0;
  } finally {
    db.close();
  }
}

(async () => {
  const { storageRoot, dbPath } = initTempStorage();
  const julingPort = await freePort();
  const julingProc = spawn(process.execPath, [path.join(root, 'apps/juling/server.js')], {
    cwd: path.join(root, 'apps/juling'),
    env: {
      ...process.env,
      PORT: String(julingPort),
      HOST: '127.0.0.1',
      IRIDESCENTLY_ENVIRONMENT: 'test',
      IRIDESCENTLY_STORAGE_ROOT: storageRoot,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLogs = '';
  julingProc.stdout.on('data', (d) => { serverLogs += d.toString(); });
  julingProc.stderr.on('data', (d) => { serverLogs += d.toString(); });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;
    const send = (bytes, type, status = 200) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    };

    if (p.startsWith('/app/modules/juling/api/')) {
      const apiPath = '/api/' + p.slice('/app/modules/juling/api/'.length) + url.search;
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const upstream = await fetch(`http://127.0.0.1:${julingPort}${apiPath}`, {
        method: req.method,
        headers: req.headers['content-type'] ? { 'content-type': req.headers['content-type'] } : {},
        body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
      });
      const buf = Buffer.from(await upstream.arrayBuffer());
      return send(buf, upstream.headers.get('content-type') || 'application/json; charset=utf-8', upstream.status);
    }

    if (p === '/') return send(home, types['.html']);
    if (['/assets/site-language.js', '/assets/iridescently-mark.png'].includes(p)) {
      const asset = path.join(root, 'apps/www', p.slice(1));
      if (fs.existsSync(asset) && fs.statSync(asset).isFile()) {
        return send(fs.readFileSync(asset), types[path.extname(asset)] || 'application/octet-stream');
      }
    }
    if (p.startsWith('/design-system/')) {
      const asset = path.join(root, 'apps/huiguan/design-system', p.slice('/design-system/'.length));
      if (/^[\w./-]+$/.test(p) && !p.split('/').includes('..') && fs.existsSync(asset) && fs.statSync(asset).isFile()) {
        return send(fs.readFileSync(asset), types[path.extname(asset)] || 'application/octet-stream');
      }
      return send('', 'text/plain', 404);
    }
    if (p.startsWith('/shared/')) {
      if (shared[p]) return send(shared[p], types['.js']);
      const asset = path.join(root, 'packages', p.slice('/shared/'.length));
      if (/^[\w./-]+$/.test(p) && !p.split('/').includes('..') && fs.existsSync(asset) && fs.statSync(asset).isFile()) {
        return send(fs.readFileSync(asset), types[path.extname(asset)] || 'application/octet-stream');
      }
      return send('', types[path.extname(p)] || 'text/plain', 404);
    }

    let file;
    if (p.startsWith('/app/shell/')) file = path.join(root, 'apps/shell/index.html');
    else if (p === '/app/portal.json') file = path.join(root, 'apps/shell/portal.json');
    else {
      const match = p.match(/^\/app\/modules\/juling\/([A-Za-z0-9_./-]*)$/);
      if (match && !match[1].split('/').includes('..')) {
        const baseDir = path.join(modulesDir, 'juling');
        file = path.join(baseDir, match[1] || 'index.html');
      }
    }
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send('', 'text/plain', 404);
    return send(fs.readFileSync(file), types[path.extname(file)] || 'application/octet-stream');
  });

  let browser, page;
  const logs = [];
  try {
    await waitForServer(`http://127.0.0.1:${julingPort}/api/state`, julingProc);
    await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
    const base = 'http://127.0.0.1:' + server.address().port;

    const launchOpts = { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-features=BackForwardCache'] };
    if (process.env.CHROMIUM_EXECUTABLE) launchOpts.executablePath = process.env.CHROMIUM_EXECUTABLE;
    browser = await chromium.launch(launchOpts);
    const context = await browser.newContext({ serviceWorkers: 'block', locale: 'zh-CN' });
    await context.addInitScript((origin) => {
      if (location.origin === origin) sessionStorage.setItem('zszm.enteredThisTab', '1');
    }, base);

    const progressWrites = [];
    await context.route('**/*', (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === base && url.pathname === '/api/progress/report' && request.method() === 'POST') {
        progressWrites.push(request.postDataJSON());
        return route.fulfill({ json: { ok: true, ranked: true, game: 'juling', awarded: [], level: 1 } });
      }
      if (url.origin === base && ['/api/user', '/api/sso-user'].includes(url.pathname)) {
        return route.fulfill({ json: { logged_in: true, user_id: 'issue95A', kind: 'local', nickname: 'Test Keeper' } });
      }
      if (url.origin === base) return route.continue();
      if (request.isNavigationRequest() && url.origin === 'https://zszm.iridescently.xyz' && url.pathname === '/') {
        return route.fulfill({ status: 302, headers: { location: base + '/#home' } });
      }
      if (request.isNavigationRequest() && url.hostname === 'zszm.localhost' && url.pathname === '/') {
        return route.fulfill({ status: 302, headers: { location: base + '/#home' } });
      }
      return route.abort();
    });

    page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => { if (msg.type() === 'error') logs.push(msg.text()); });
    page.on('response', (res) => { if (res.status() >= 400) logs.push(`HTTP ${res.status()} ${res.url()}`); });

    const shellHome = async () => {
      await Promise.all([
        page.waitForURL(base + '/#home', { waitUntil: 'commit' }),
        page.locator('#iridescently-shell-return').click(),
      ]);
      await page.locator('#home').waitFor();
    };
    const navReady = async () => {
      await page.waitForURL(base + '/app/shell/m/juling', { waitUntil: 'commit' });
      await page.locator('.module-embed[aria-busy=false] .juling-ui').waitFor();
      await page.locator('#iridescently-shell-user').getByText('Test Keeper').waitFor({ state: 'attached' });
    };
    const julingSummary = () => page.evaluate(() => {
      const rootStore = JSON.parse(localStorage.getItem('iridescently.save.v1') || '{}');
      return JSON.parse(rootStore['m:juling:summary'] || 'null');
    });

    await page.goto(base + '/#home');
    await page.locator('#juling').click();
    await navReady();

    // Start run 1 on difficulty 5 (fastest decay/settlement)
    await page.locator('#diffSlider').fill('5');
    await page.getByRole('button', { name: '降临森林，开始聚灵' }).click();
    await page.locator('#phaseMeta').waitFor();

    // Play turns until run 1 settles ("本世结算")
    let settled = false;
    for (let turn = 0; turn < 300; turn++) {
      if (await page.locator('#overlay:not(.hidden) .kicker', { hasText: '本世结算' }).isVisible().catch(() => false)) {
        settled = true;
        break;
      }
      const prevMeta = await page.locator('#phaseMeta').textContent();
      const actionButtons = page.locator('#actions button');
      const count = await actionButtons.count();
      let clicked = false;
      for (const preferred of ['化形', '豪夺', '克伐', '聚灵']) {
        const btn = actionButtons.filter({ hasText: preferred }).first();
        if (await btn.count()) {
          await btn.click();
          clicked = true;
          break;
        }
      }
      if (!clicked && count > 0) await actionButtons.first().click();
      await Promise.race([
        page.locator('#overlay:not(.hidden)').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {}),
        page.waitForFunction((m) => document.querySelector('#phaseMeta')?.textContent !== m, prevMeta, { timeout: 5000 }).catch(() => {}),
      ]);
    }
    assert(settled, 'Juling run 1 did not reach settlement within 300 turns');
    await page.waitForFunction(() => {
      const rootStore = JSON.parse(localStorage.getItem('iridescently.save.v1') || '{}');
      const summary = JSON.parse(rootStore['m:juling:summary'] || 'null');
      return summary && summary.status !== 'running';
    });

    const reportDeadline = Date.now() + 5000;
    while (progressWrites.length === 0 && Date.now() < reportDeadline) {
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(1000);
    assert.equal(progressWrites.length, 1, 'Expected exactly 1 progress report on settlement');
    assert.equal(progressWrites[0].game, 'juling');
    assert.equal(progressWrites[0].finished, true);

    const dbSoul = readDbSoul(dbPath);
    assert(dbSoul > 0, `Expected positive soul persisted in SQLite save.db, got ${dbSoul}`);
    const summaryAfterSettle = await julingSummary();
    assert.equal(summaryAfterSettle.soul, dbSoul, 'Frontend m:juling:summary soul must match SQLite');
    assert.notEqual(summaryAfterSettle.status, 'running');

    // Return to Shell home, then cold Back / Forward / Re-entry
    await shellHome();
    await page.goBack({ waitUntil: 'commit' });
    await navReady();
    await page.getByRole('button', { name: '降临森林，开始聚灵' }).waitFor();
    const summaryAfterBack = await julingSummary();
    assert.equal(summaryAfterBack.soul, summaryAfterSettle.soul, 'Cold Back must keep m:juling:summary soul');
    assert.equal(summaryAfterBack.status, summaryAfterSettle.status, 'Cold Back must keep m:juling:summary status');
    await page.waitForTimeout(1000);
    assert.equal(progressWrites.length, 1, 'Cold Back must not trigger duplicate progress report');
    assert.equal(readDbSoul(dbPath), dbSoul, 'Cold Back must not reset persisted SQLite soul');

    await page.goForward({ waitUntil: 'commit' });
    await page.waitForURL(base + '/#home', { waitUntil: 'commit' });
    await page.locator('#juling').click();
    await navReady();
    const summaryAfterReentry = await julingSummary();
    assert.equal(summaryAfterReentry.soul, summaryAfterSettle.soul, 'Re-entry must keep m:juling:summary soul');
    assert.equal(summaryAfterReentry.status, summaryAfterSettle.status, 'Re-entry must keep m:juling:summary status');
    await page.getByRole('button', { name: '降临森林，开始聚灵' }).click();
    await page.waitForFunction((soul) => document.querySelector('#soulTag')?.textContent.includes(`魂灵 ${soul}`), dbSoul, { timeout: 20000 });
    const soulText = await page.locator('#soulTag').textContent();
    assert(soulText && soulText.includes(`魂灵 ${dbSoul}`), `Expected persisted soul ${dbSoul} in #soulTag, got "${soulText}"`);
    await page.waitForTimeout(1000);
    assert.equal(progressWrites.length, 1, 'Re-entry and starting run 2 must not trigger duplicate report');
    assert.equal(errors.length, 0, `Unexpected page errors: ${errors.join('; ')}`);

    console.log(`PASS real Juling: settlement (soul=${dbSoul}, reports=${progressWrites.length}), SQLite + m:juling:summary preserved across Back/Forward/re-entry`);
  } catch (err) {
    try { console.error('Page state:', await page?.evaluate(() => ({ url: location.href, busy: document.querySelector('.module-embed')?.getAttribute('aria-busy'), embed: document.querySelector('.module-embed')?.innerHTML.slice(0, 400) }))); } catch {}
    if (logs.length) console.error('Browser error logs:\n' + logs.join('\n'));
    if (serverLogs) console.error('Juling server logs:\n' + serverLogs);
    throw err;
  } finally {
    await browser?.close();
    server.close();
    if (julingProc.exitCode === null) {
      await new Promise((resolve) => {
        julingProc.once('exit', resolve);
        julingProc.kill();
        setTimeout(resolve, 1500);
      });
    }
    try { fs.rmSync(storageRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
  }
})();
