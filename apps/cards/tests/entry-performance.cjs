/** Real production bundle in Chromium; the server exposes synthetic profiles only. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { chromium } = require('playwright');

const root = path.resolve(process.argv[2] || 'dist');
const check = process.argv.includes('--assert-priority');
const BASE = '/app/modules/cards/';
const identity = { schema_version: 1, id: 'fixture-oc', display_name: 'Fixture Player', species_name: 'Human', avatar_frame_id: 'default', avatar_mode: 'default' };
const mime = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const chunks = /\/(?:GameApp|ModeHall)-[^/?]+\.js$/;
const memory = new Map();

async function main() {
  const domains = await fs.readFile(path.resolve(__dirname, '../../../packages/site-domains/index.js'));
  const server = http.createServer(async (req, res) => {
    try {
      const { pathname: url } = new URL(req.url, 'http://localhost');
      const fixture = req.headers.cookie?.includes('complete=1');
      const account = fixture ? { logged_in: true, user_id: '101', uid: '101', kind: 'local' } : { logged_in: false };
      const profile = fixture ? { logged_in: true, owner: { kind: 'local', user_id: '101' }, identity, identities: [identity] } : { logged_in: false };
      if (url.startsWith('/api/')) {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(url === '/api/sso-user' ? account : url === '/api/gate/identity' ? profile : { ok: true, ...account, entries: [] }));
        return;
      }
      if (url === '/shared/site-domains/index.js') {
        res.setHeader('Content-Type', 'application/javascript');res.end(domains);return;
      }
      const rel = url === BASE ? 'index.html' : url.startsWith(BASE) ? url.slice(BASE.length) : url.slice(1);
      const file = path.resolve(root, rel);
      if (!file.startsWith(root + path.sep)) { res.writeHead(404).end(); return; }
      const ext = path.extname(file);
      if (!memory.has(file)) {
        let data;
        try { data = await fs.readFile(file); } catch (error) {
          if (error.code !== 'ENOENT' && error.code !== 'EISDIR') throw error;
          await fs.stat(root); // distinguish missing fixture scaffolding from a missing build
          if (['/assets/site-language.js','/avatar-cropper.js','/avatar-cropper.css','/design-system/design-system.css'].includes(url)) data = Buffer.alloc(0);
          else { res.writeHead(404).end(); return; }
        }
        const compressed = /\.(js|css|html|json|svg)$/.test(ext);
        memory.set(file, { data: compressed ? gzipSync(data) : data, compressed });
      }
      const { data, compressed } = memory.get(file);
      res.setHeader('Content-Type', mime[ext] || 'application/octet-stream');
      if (compressed) res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', data.length);
      res.end(data);
    } catch { res.writeHead(500).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.CARDS_CHROMIUM || undefined,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    for (const scenario of ['existing-enter', 'new-skip', 'return-6h', 'mobile']) {
      const mobile = scenario === 'mobile';
      const context = await browser.newContext({
        viewport: mobile ? { width: 844, height: 390 } : { width: 1366, height: 900 },
        deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile,
      });
      if (scenario !== 'new-skip') await context.addCookies([{ name: 'complete', value: '1', url: origin }]);
      if (scenario === 'return-6h') await context.addInitScript(() => localStorage.setItem('zszm.introSeenAt', String(Date.now() - 5 * 3600_000)));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', {cacheDisabled: true});
      await cdp.send('Network.emulateNetworkConditions', {offline:false, latency:90, downloadThroughput:200_000, uploadThroughput:100_000});
      await cdp.send('Emulation.setCPUThrottlingRate', {rate:2});
      await page.goto(origin + BASE, {waitUntil:'domcontentloaded',timeout:45000});
      const screen = mobile
        ? await (await page.waitForSelector('iframe[data-gate-viewport]', {state:'attached'})).contentFrame()
        : page.mainFrame();
      const hall = screen.locator('#mode-hall-title');
      let first = null;
      let before = null;
      if (scenario !== 'return-6h') {
        await screen.waitForFunction(() => performance.getEntriesByName('gate:first-frame').length, null, {timeout:45000});
        first = await screen.evaluate(() => performance.getEntriesByName('gate:first-frame')[0].startTime);
        if (scenario === 'new-skip') {
          await screen.locator('.gate-skip').click();
          await screen.locator('.gate-onboarding #login[aria-hidden="false"]').waitFor({timeout:45000});
          await screen.locator('#username').fill('BrowserFixture');
          await screen.locator('#login-submit').click();
          const activate = name => screen.locator('#'+name+'[aria-hidden="false"]').waitFor({timeout:15000});
          await activate('race-tree');
          await screen.locator('#race-tree-progress-range').evaluate(input => {input.value='4300';input.dispatchEvent(new Event('input',{bubbles:true}));});
          await screen.locator('#race-tree [data-race="r01"]').click();
          await activate('race-list');
          await screen.locator('#race-list [data-race="r01"]').click();
          await screen.locator('.species-submit').click();
          await activate('appearance-choice');
          await screen.locator('[data-choice="frame"]').click();
          await screen.locator('#avatar-continue').click();
          await screen.locator('.door-skip').click({timeout:30000});
        } else {
          await screen.locator('.gate-enter').click({timeout:45000});
          before = await screen.evaluate(() => performance.now());
          await screen.locator('.door-hit').click({timeout:30000});
        }
      }
      await hall.waitFor({timeout:45000});
      if (scenario === 'return-6h') assert.equal(await screen.locator('.gate-skip').count(),0,'recent visit replayed intro');
      const timing = await screen.evaluate(({first}) => ({
        hall: Math.round(performance.now()),
        lastScriptResponseBeforeFirst: performance.getEntriesByType('resource').filter(e=>e.startTime < first && /\.js$/.test(e.name)).reduce((n,e)=>n+e.encodedBodySize,0),
        resources: performance.getEntriesByType('resource').map(r=>({name:r.name,start:r.startTime,bytes:r.encodedBodySize})),
      }), {first});
      const warm = timing.resources.filter(r => chunks.test(r.name) || r.name.endsWith('/preload-manifest.json'));
      if (check && first != null) {
        assert(warm.length > 0, scenario + ': no hall requests measured');
        assert(warm.every(r => r.start >= first - 2), scenario + ': hall preload stole the opening window');
      }
      assert.deepEqual(errors, [], scenario + ': runtime errors');
      console.log(JSON.stringify({ scenario, firstFrameMs:first == null ? null : Math.round(first), hallMs:timing.hall, enterToHallMs:before == null ? null : Math.round(timing.hall-before), earlyScriptBytes:timing.lastScriptResponseBeforeFirst, earlyHallRequests:warm.filter(r=>r.start<first-2).map(r=>new URL(r.name).pathname.split('/').pop()) }));
      await context.close();
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode=1; });
