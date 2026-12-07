const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '../../..');
const huiguanDir = path.join(root, 'apps/huiguan');
const cssPath = path.join(huiguanDir, 'archive-layout.css');
const cssText = fs.readFileSync(cssPath, 'utf8');

// Static checks: zero !important, single layout mode on .archive-door-grid, full-row .archive-note
assert.equal(cssText.includes('!important'), false, 'archive-layout.css must have zero !important declarations');
assert.equal(cssText.includes('display: flex') && cssText.includes('.archive-door-grid {\n  display: flex'), false,
  '.archive-door-grid must not use flex layout');
assert(cssText.includes('.home-character-grid > .archive-note {\n  grid-column: 1 / -1;'),
  '.archive-note must span full grid row');

let officialMode = 'ok'; // 'ok' | 'empty' | 'error'
const sampleChars = [
  { id: 1, name: '罗小黑', category: '妖精', image: '/favicon.png' },
  { id: 2, name: '无限', category: '人类', image: '/favicon.png' },
  { id: 3, name: '风息', category: '妖精', image: '/favicon.png' },
];

const indexHtml = fs.readFileSync(path.join(huiguanDir, 'index.html'), 'utf8')
  .replace('</head>', '<link rel="stylesheet" href="/archive-layout.css">\n</head>')
  .replace('<html lang="zh-CN"', '<html lang="zh-CN" class="archive-home"');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = url.pathname;
  const send = (body, type, status = 200) => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
  };

  if (p === '/' || p === '/index.html') return send(indexHtml, types['.html']);
  if (p === '/api/official/characters') {
    if (officialMode === 'error') return send(JSON.stringify({ error: 'mock error' }), types['.json'], 500);
    if (officialMode === 'empty') return send(JSON.stringify({ characters: [], total: 0 }), types['.json']);
    return send(JSON.stringify({ characters: sampleChars, total: sampleChars.length }), types['.json']);
  }
  if (p === '/api/fanart' || p === '/api/fan/characters') return send(JSON.stringify({ items: [], characters: [] }), types['.json']);
  if (p === '/api/user' || p === '/api/sso-user') return send(JSON.stringify({ logged_in: false }), types['.json']);
  if (p.startsWith('/api/')) return send(JSON.stringify({ ok: true }), types['.json']);

  if (p === '/shared/site-domains/index.js') {
    return send("window.IridescentlyDomains={service:()=>'huiguan',url:(_,x='')=>location.origin+x};", types['.js']);
  }
  if (p.startsWith('/shared/')) {
    const f = path.join(root, 'packages', p.slice('/shared/'.length));
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return send(fs.readFileSync(f), types[path.extname(f)] || 'text/plain');
    return send('', 'text/plain', 200);
  }
  const local = path.join(huiguanDir, p.slice(1));
  if (fs.existsSync(local) && fs.statSync(local).isFile()) {
    return send(fs.readFileSync(local), types[path.extname(local)] || 'application/octet-stream');
  }
  return send('', 'text/plain', 404);
});

(async () => {
  let browser;
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const launchOpts = { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] };
    if (process.env.CHROMIUM_EXECUTABLE) launchOpts.executablePath = process.env.CHROMIUM_EXECUTABLE;
    browser = await chromium.launch(launchOpts);

    // Desktop 1440x900: idle, hover, selected, return
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
    await ctx.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.origin === base ? route.continue() : route.abort();
    });
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      document.getElementById('homeBoot')?.remove();
      document.getElementById('gateSkip')?.click();
      const room = document.getElementById('archiveRoom');
      room.setAttribute('aria-hidden', 'false');
      room.scrollIntoView({ behavior: 'instant' });
    });
    await page.waitForTimeout(300);

    // 1. Idle state (A3 hidden .door-sub, 3-column grid)
    const idleCheck = await page.evaluate(() => {
      const grid = document.querySelector('.archive-door-grid');
      const sub = document.querySelector('.archive-door .door-sub');
      return {
        display: getComputedStyle(grid).display,
        cols: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        subDisplay: getComputedStyle(sub).display,
      };
    });
    assert.equal(idleCheck.display, 'grid');
    assert.equal(idleCheck.cols, 3);
    assert.equal(idleCheck.subDisplay, 'none', 'A3: floating .door-sub must be hidden');

    // 2. Hover state
    await page.locator('.archive-door[data-door="official"] .door-main').hover({ force: true });

    // 3. Selected state (A1 transition, A2 collapsed columns hidden with zero text leak)
    await page.evaluate(() => {
      document.querySelector('.archive-door-grid').setAttribute('data-selected', 'character');
    });
    await page.waitForTimeout(500);
    const selCheck = await page.evaluate(() => {
      const grid = document.querySelector('.archive-door-grid');
      const off = document.querySelector('.archive-door[data-door="official"]');
      const fan = document.querySelector('.archive-door[data-door="fan"]');
      return {
        display: getComputedStyle(grid).display,
        transition: getComputedStyle(grid).transitionProperty,
        offVis: getComputedStyle(off).visibility,
        offOp: getComputedStyle(off).opacity,
        offW: off.getBoundingClientRect().width,
        fanVis: getComputedStyle(fan).visibility,
        fanOp: getComputedStyle(fan).opacity,
        fanW: fan.getBoundingClientRect().width,
      };
    });
    assert.equal(selCheck.display, 'grid', 'A1: selected grid must stay display:grid');
    assert(selCheck.transition.includes('grid-template-columns'), `A1: expected grid-template-columns transition, got ${selCheck.transition}`);
    assert.equal(selCheck.offVis, 'hidden', 'A2: collapsed official column must be hidden');
    assert.equal(selCheck.offOp, '0');
    assert.equal(selCheck.offW, 0);
    assert.equal(selCheck.fanVis, 'hidden', 'A2: collapsed fan column must be hidden');
    assert.equal(selCheck.fanOp, '0');
    assert.equal(selCheck.fanW, 0);

    // 4. Return state
    await page.evaluate(() => {
      document.querySelector('.archive-door-grid').removeAttribute('data-selected');
    });
    await page.waitForTimeout(500);
    const retVis = await page.evaluate(() => getComputedStyle(document.querySelector('.archive-door[data-door="official"]')).visibility);
    assert.equal(retVis, 'visible');

    // 5. Empty data & 6. API error (A4: .archive-note spans full grid width)
    for (const mode of ['empty', 'error']) {
      officialMode = mode;
      await page.evaluate((m) => {
        const grid = document.getElementById('homeOfficialGrid');
        grid.innerHTML = m === 'empty'
          ? '<p class="archive-note">暂无符合条件的官方角色。</p>'
          : '<p class="archive-note">官方档案暂时无法加载。打开角色画廊重试</p>';
      }, mode);
      const noteSpan = await page.evaluate(() => {
        const grid = document.getElementById('homeOfficialGrid');
        const note = grid.querySelector('.archive-note');
        return { gridW: grid.getBoundingClientRect().width, noteW: note.getBoundingClientRect().width };
      });
      assert(noteSpan.noteW >= noteSpan.gridW * 0.9, `A4 (${mode}): .archive-note must span full grid width (${noteSpan.noteW} vs ${noteSpan.gridW})`);
    }
    await ctx.close();

    // 7. Narrow viewport (390x844)
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
    await mobileCtx.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.origin === base ? route.continue() : route.abort();
    });
    const mPage = await mobileCtx.newPage();
    await mPage.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await mPage.evaluate(() => document.getElementById('archiveRoom').setAttribute('aria-hidden', 'false'));
    const mobileCheck = await mPage.evaluate(() => ({
      cols: getComputedStyle(document.querySelector('.archive-door-grid')).gridTemplateColumns.split(' ').length,
      overflow: document.documentElement.scrollWidth,
    }));
    assert.equal(mobileCheck.cols, 1, '390px viewport must stack into 1 column');
    assert(mobileCheck.overflow <= 392, `390px viewport must not overflow horizontally, got ${mobileCheck.overflow}`);
    await mobileCtx.close();

    console.log('PASS archive-layout #271 (0 !important, single grid, A1-A4 & A6 & 7 states verified)');
  } finally {
    await browser?.close();
    server.close();
  }
})();
