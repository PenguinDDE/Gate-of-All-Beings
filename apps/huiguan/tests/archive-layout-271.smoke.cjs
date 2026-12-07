const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '../../..');
const huiguanDir = path.join(root, 'apps/huiguan');
const cssText = fs.readFileSync(path.join(huiguanDir, 'archive-layout.css'), 'utf8');
const indexHtml = fs.readFileSync(path.join(huiguanDir, 'index.html'), 'utf8');
// UI 1.0 stays out of the real page; the harness injects it only for CSS coverage.
const testHtml = indexHtml
  .replace('<html lang="zh-CN">', '<html lang="zh-CN" class="archive-home">')
  .replace('</head>', '<link rel="stylesheet" href="/archive-layout.css"></head>');

// Static checks against real files
assert.equal(cssText.includes('!important'), false, 'archive-layout.css must have zero !important declarations');
assert.equal(/\.archive-door-grid[^{]*\{[^}]*display\s*:\s*flex/.test(cssText), false,
  '.archive-door-grid must not use flex layout');
assert(cssText.includes('.home-character-grid > .archive-note {\n  grid-column: 1 / -1;'),
  '.archive-note must span full grid row');
assert.equal(indexHtml.includes('archive-layout.css'), false, 'index.html must not inject archive-layout.css');
assert.equal(indexHtml.includes('class="archive-home"'), false, 'index.html must not inject archive-home');

let officialMode = 'ok'; // 'ok' | 'empty' | 'error'
const sampleChars = [
  { id: 1, name: '罗小黑', category: '妖精', image: '/favicon.png' },
  { id: 2, name: '无限', category: '人类', image: '/favicon.png' },
  { id: 3, name: '风息', category: '妖精', image: '/favicon.png' },
];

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

  if (p === '/' || p === '/index.html') return send(testHtml, types['.html']);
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

async function openArchive(page, base) {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    document.getElementById('homeBoot')?.remove();
    const room = document.getElementById('archiveRoom');
    room.setAttribute('aria-hidden', 'false');
    room.scrollIntoView({ behavior: 'instant' });
  });
}

(async () => {
  let browser;
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const launchOpts = { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] };
    if (process.env.CHROMIUM_EXECUTABLE) launchOpts.executablePath = process.env.CHROMIUM_EXECUTABLE;
    browser = await chromium.launch(launchOpts);

    // Desktop 1440x900: idle, scroll stability, hover, selected + intermediate frame, return
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
    await ctx.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.origin === base ? route.continue() : route.abort();
    });
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });

    // 0. Scroll stability: toggling aria-hidden on #archiveRoom must not collapse hero / jump scroll
    const topBefore = await page.evaluate(() => {
      document.getElementById('homeBoot')?.remove();
      return document.getElementById('archiveRoom').getBoundingClientRect().top + window.scrollY;
    });
    await page.evaluate(() => document.getElementById('archiveRoom').setAttribute('aria-hidden', 'false'));
    const topAfter = await page.evaluate(() => document.getElementById('archiveRoom').getBoundingClientRect().top + window.scrollY);
    assert(Math.abs(topAfter - topBefore) < 2, `archiveRoom top jumped from ${topBefore} to ${topAfter}`);

    await page.evaluate(() => document.getElementById('archiveRoom').scrollIntoView({ behavior: 'instant' }));

    // 1. Idle state (A3 hidden .door-sub, 3 equal columns)
    const idleCheck = await page.evaluate(() => {
      const grid = document.querySelector('.archive-door-grid');
      const cols = [...grid.querySelectorAll('.archive-door')].map((el) => el.getBoundingClientRect().width);
      return {
        display: getComputedStyle(grid).display,
        cols,
        subDisplay: getComputedStyle(document.querySelector('.archive-door .door-sub')).display,
      };
    });
    assert.equal(idleCheck.display, 'grid');
    assert.equal(idleCheck.cols.length, 3);
    assert(Math.abs(idleCheck.cols[0] - idleCheck.cols[1]) < 2, 'idle columns must be equal width');
    assert.equal(idleCheck.subDisplay, 'none', 'A3: floating .door-sub must be hidden');

    // 2. Hover state (data-focus="official" widens col 01 and dims col 02)
    await page.evaluate(() => document.querySelector('.archive-door-grid').setAttribute('data-focus', 'official'));
    await page.waitForTimeout(550);
    const hoverCheck = await page.evaluate(() => {
      const doors = [...document.querySelectorAll('.archive-door')];
      return {
        w0: doors[0].getBoundingClientRect().width,
        w1: doors[1].getBoundingClientRect().width,
        op1: parseFloat(getComputedStyle(doors[1]).opacity),
      };
    });
    assert(hoverCheck.w0 > hoverCheck.w1 * 1.2, `hover focus must widen col 01 (${hoverCheck.w0} vs ${hoverCheck.w1})`);
    assert(hoverCheck.op1 < 0.6, `hover focus must dim col 02 (${hoverCheck.op1})`);
    await page.evaluate(() => document.querySelector('.archive-door-grid').removeAttribute('data-focus'));
    await page.waitForTimeout(500);

    // 3. Selected state + intermediate animation frame (A1 interpolates, A2 collapsed columns hidden)
    const idleW0 = idleCheck.cols[0];
    await page.evaluate(() => document.querySelector('.archive-door-grid').setAttribute('data-selected', 'character'));
    await page.waitForTimeout(120);
    const midW0 = await page.evaluate(() => document.querySelector('.archive-door[data-door="official"]').getBoundingClientRect().width);
    assert(midW0 > 2 && midW0 < idleW0 * 0.95, `A1: expected animated intermediate width at 120ms, got ${midW0} (idle=${idleW0})`);

    await page.waitForTimeout(500);
    const selCheck = await page.evaluate(() => {
      const grid = document.querySelector('.archive-door-grid');
      const off = document.querySelector('.archive-door[data-door="official"]');
      const fan = document.querySelector('.archive-door[data-door="fan"]');
      return {
        display: getComputedStyle(grid).display,
        offVis: getComputedStyle(off).visibility,
        offOp: getComputedStyle(off).opacity,
        offW: off.getBoundingClientRect().width,
        fanVis: getComputedStyle(fan).visibility,
        fanOp: getComputedStyle(fan).opacity,
        fanW: fan.getBoundingClientRect().width,
      };
    });
    assert.equal(selCheck.display, 'grid');
    assert.equal(selCheck.offVis, 'hidden', 'A2: collapsed official column must be hidden');
    assert.equal(selCheck.offOp, '0');
    assert(selCheck.offW < 2, `A2: collapsed official width must be ~0, got ${selCheck.offW}`);
    assert.equal(selCheck.fanVis, 'hidden', 'A2: collapsed fan column must be hidden');
    assert.equal(selCheck.fanOp, '0');
    assert(selCheck.fanW < 2, `A2: collapsed fan width must be ~0, got ${selCheck.fanW}`);

    // 4. Return state
    await page.evaluate(() => document.querySelector('.archive-door-grid').removeAttribute('data-selected'));
    await page.waitForTimeout(500);
    const retVis = await page.evaluate(() => getComputedStyle(document.querySelector('.archive-door[data-door="official"]')).visibility);
    assert.equal(retVis, 'visible');

    // 5. Empty data & 6. API error via real fetch() (A4: .archive-note spans full grid width)
    for (const mode of ['empty', 'error']) {
      officialMode = mode;
      await openArchive(page, base);
      await page.waitForFunction(() => {
        const note = document.querySelector('#homeOfficialGrid > .archive-note');
        return note && !note.textContent.includes('正在翻开');
      });
      const noteSpan = await page.evaluate(() => {
        const grid = document.getElementById('homeOfficialGrid');
        const note = grid.querySelector('.archive-note');
        return { gridW: grid.getBoundingClientRect().width, noteW: note.getBoundingClientRect().width };
      });
      assert(noteSpan.noteW >= noteSpan.gridW * 0.9, `A4 (${mode}): .archive-note must span full grid width (${noteSpan.noteW} vs ${noteSpan.gridW})`);
    }
    await ctx.close();

    // 7. Narrow viewport (390x844): idle AND selected state collapse
    officialMode = 'ok';
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
    await mobileCtx.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.origin === base ? route.continue() : route.abort();
    });
    const mPage = await mobileCtx.newPage();
    await openArchive(mPage, base);
    const mobileIdle = await mPage.evaluate(() => ({
      cols: getComputedStyle(document.querySelector('.archive-door-grid')).gridTemplateColumns.split(' ').length,
      overflow: document.documentElement.scrollWidth,
    }));
    assert.equal(mobileIdle.cols, 1, '390px idle must stack into 1 column');
    assert(mobileIdle.overflow <= 392, `390px idle must not overflow horizontally, got ${mobileIdle.overflow}`);

    await mPage.evaluate(() => document.querySelector('.archive-door-grid').setAttribute('data-selected', 'character'));
    await mPage.waitForTimeout(250);
    const mobileSelected = await mPage.evaluate(() => {
      const off = document.querySelector('.archive-door[data-door="official"]');
      const chr = document.querySelector('.archive-door[data-door="character"]');
      const main = chr.querySelector('.door-main');
      return {
        offDisplay: getComputedStyle(off).display,
        mainDisplay: getComputedStyle(main).display,
        chrVisible: getComputedStyle(chr).visibility === 'visible',
        overflow: document.documentElement.scrollWidth,
      };
    });
    assert.equal(mobileSelected.offDisplay, 'none', '390px selected must hide unselected doors');
    assert.equal(mobileSelected.mainDisplay, 'none', '390px selected must hide .door-main');
    assert.equal(mobileSelected.chrVisible, true);
    assert(mobileSelected.overflow <= 392, `390px selected must not overflow horizontally, got ${mobileSelected.overflow}`);
    await mobileCtx.close();

    console.log('PASS archive-layout #271 (harness-injected CSS, production index clean, 0 !important, hover, animated transition, 390px selected, real fetch empty/error)');
  } finally {
    await browser?.close();
    server.close();
  }
})();
