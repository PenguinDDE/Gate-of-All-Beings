// #95: built Cards, Slay and Management through the real Shell; no production accounts, saves or APIs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '../../..');
const modulesDir = process.env.MODULES_DIR || (process.env.IRIDESCENTLY_ENVIRONMENT === 'test' &&
  process.env.IRIDESCENTLY_STORAGE_ROOT &&
  path.join(process.env.IRIDESCENTLY_STORAGE_ROOT, 'test', 'releases/candidate/modules'));
const modules = ['cards', 'slay', 'management'];
assert(modulesDir && modules.every(key => fs.existsSync(path.join(modulesDir, key, 'index.html'))),
  'Build the test module candidates first or set MODULES_DIR');
const home = '<main id="home">' + modules.map(key => `<a id="${key}" href="/app/shell/m/${key}">${key}</a>`).join(' ') + '</main>';
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript',
  '.css':'text/css', '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml',
  '.webp':'image/webp', '.jpg':'image/jpeg', '.woff2':'font/woff2', '.ogg':'audio/ogg', '.mp3':'audio/mpeg'};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { res.writeHead(400).end(); return; }
  const send = (body, type, status = 200) => {
    res.writeHead(status, {'Content-Type':type, 'Cache-Control':'no-store'});
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  if (pathname === '/') return send(home, types['.html']);
  let dir, relative;
  if (pathname.startsWith('/app/shell/')) [dir, relative] = [path.join(root,'apps/shell'), 'index.html'];
  else if (pathname === '/app/portal.json') [dir, relative] = [path.join(root,'apps/shell'), 'portal.json'];
  else if (pathname.startsWith('/shared/')) [dir, relative] = [path.join(root,'packages'), pathname.slice(8)];
  else if (['/avatar-cropper.js','/avatar-cropper.css'].includes(pathname)) [dir, relative] = [path.join(root,'apps/huiguan'), pathname.slice(1)];
  else if (pathname.startsWith('/design-system/')) [dir, relative] = [path.join(root,'apps/huiguan/design-system'), pathname.slice(15)];
  else if (['/assets/site-language.js','/assets/iridescently-mark.png'].includes(pathname)) [dir, relative] = [path.join(root,'apps/www'), pathname.slice(1)];
  else {
    const match = /^\/app\/modules\/(cards|slay|management)\/(.*)$/.exec(pathname);
    if (match) [dir, relative] = [path.resolve(modulesDir, match[1]), match[2] || 'index.html'];
  }
  if (dir) {
    const file = path.resolve(dir, relative);
    if (file.startsWith(dir + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return send(fs.readFileSync(file), types[path.extname(file)] || 'application/octet-stream');
    }
  }
  return send('', 'text/plain', 404);
});

async function openCase(browser, base) {
  const context = await browser.newContext({serviceWorkers:'block', locale:'zh-CN'});
  const reports = [], errors = [], cloud = new Map();
  let account = {logged_in:true, kind:'local', user_id:'issue95A', nickname:'Fixture Keeper A'};
  await context.addInitScript(origin => {
    if (location.origin === origin) sessionStorage.setItem('zszm.enteredThisTab','1');
  }, base);
  await context.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === base) {
      if (['/api/user', '/api/sso-user'].includes(url.pathname)) return route.fulfill({json:account});
      if (url.pathname === '/api/gate/identity') {
        const identity = {schema_version:1, id:'main', display_name:account.nickname, species_name:'测试灵体', avatar_frame_id:'default'};
        return route.fulfill({json:{logged_in:true, owner:{kind:account.kind, user_id:account.user_id}, identity, identities:[identity]}});
      }
      if (/^\/(?:app\/modules\/cards\/)?api\/card-balance$/.test(url.pathname)) {
        return route.fulfill({json:{revision:0, updatedAt:null, overrides:{}, editable:false}});
      }
      if (url.pathname === '/api/progress/report' && req.method() === 'POST') {
        reports.push(req.postDataJSON());
        return route.fulfill({json:{ok:true, ranked:false}});
      }
      return route.continue();
    }
    if (url.origin === 'http://localhost:8089') {
      const headers = {'access-control-allow-origin':base,'access-control-allow-credentials':'true',
        'access-control-allow-headers':'content-type','access-control-allow-methods':'GET, POST, OPTIONS'};
      const json = (data,status=200) => route.fulfill({headers,json:data,status});
      if (req.method() === 'OPTIONS') return route.fulfill({headers,status:204});
      if (url.pathname === '/api/user') return json(account);
      if (url.pathname === '/api/game/load') return cloud.has(account.user_id)
        ? json({ok:true,state:cloud.get(account.user_id)}) : json({error:'暂无云存档'},404);
      if (url.pathname === '/api/game/save' && req.method() === 'POST') {
        cloud.set(account.user_id,req.postDataJSON().state);
        return json({ok:true});
      }
    }
    // Site nav rewrites the Shell return link from the shared domain map. Do not contact the site.
    if (req.isNavigationRequest() && (url.origin === 'https://zszm.iridescently.xyz' || url.hostname === 'zszm.localhost') && url.pathname === '/') {
      return route.fulfill({status:302, headers:{location:base+'/#home'}});
    }
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.stack));
  page.on('console', m => {if (m.type() === 'error' && !m.text().startsWith('Failed to load resource:')) console.error(m.text());});
  const homeReady = () => page.locator('#home').waitFor();
  const goHome = async () => {
    await page.locator('#iridescently-shell-return').click();
    await homeReady();
    assert.equal(page.url(), base+'/#home');
  };
  const enter = async key => {
    await page.locator('#home #'+key).click();
    await page.waitForURL(base+'/app/shell/m/'+key);
  };
  const revisit = async (key, check) => {
    await goHome();
    await page.goBack({waitUntil:'commit'});
    await check();
    await page.goForward({waitUntil:'commit'});
    await homeReady();
    await enter(key);
    await check();
  };
  await page.goto(base+'/#home');
  return {context, page, reports, errors, cloud, enter, revisit, goHome,
    switchAccount: id => { account = {...account, user_id:'issue95'+id, nickname:'Fixture Keeper '+id}; }};
}

(async () => {
  await new Promise((resolve, reject) => server.listen(0,'127.0.0.1',resolve).once('error',reject));
  const base = 'http://127.0.0.1:'+server.address().port;
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
    const slay = await openCase(browser, base);
    const {page} = slay;
    // Shift the wall clock for the daily blessing but keep it ticking for GSAP.
    await slay.context.addInitScript(() => {
      const RealDate = Date;
      const offset = new RealDate(2026, 0, 1, 12).getTime() - RealDate.now();
      const now = () => RealDate.now() + offset;
      Date = new Proxy(RealDate, {
        apply: () => new RealDate(now()).toString(),
        get: (target, key, receiver) => key === 'now' ? now : Reflect.get(target,key,receiver),
        construct: (target, args, newTarget) => Reflect.construct(target,args.length ? args : [now()],newTarget),
      });
      let seed = 286;
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    });
    await slay.enter('slay');
    const splash = page.locator('#SlayTheWeb .Splash');
    await splash.locator('.Splash-elementItem').filter({hasText:'锋锐金系'}).click();
    await splash.locator('.Splash-guildItem').filter({hasText:'苍南总馆'}).click();
    await splash.getByRole('button',{name:'开始',exact:true}).click();
    await page.locator('#Map[open] slay-map-node[can-visit="true"]').first().click();
    const run = () => page.evaluate(() => {
      const entries = JSON.parse(localStorage.getItem('iridescently.save.v1') || '{}');
      return JSON.parse(entries['m:slay:lxz-rebirth-run-v1'] || 'null');
    });
    await page.waitForFunction(() => {
      const entries = JSON.parse(localStorage.getItem('iridescently.save.v1') || '{}');
      return JSON.parse(entries['m:slay:lxz-rebirth-run-v1'] || 'null')?.floor === 1;
    });
    const saved = await run();
    assert(saved.state.sharedRunId);
    const slayCheckpoint = floor => page.waitForFunction(async floor => {
      const {readMode} = await import('/shared/shared-session/game.js');
      const record = await readMode('slay');
      const run = JSON.parse(record?.snapshot?.storage?.['lxz-rebirth-run-v1'] || 'null');
      return !!record && (run?.floor ?? null) === floor &&
        localStorage.getItem('iridescently.game.pending.slay') === null;
    }, floor);
    await slayCheckpoint(1);
    await slay.revisit('slay', async () => {
      await splash.getByRole('button',{name:'继续游戏',exact:true}).waitFor();
      assert.deepEqual((await run()).state, saved.state);
    });
    await splash.getByRole('button',{name:'继续游戏',exact:true}).click();
    await page.locator('.EndTurn').waitFor({state:'attached'});
    assert.deepEqual((await run()).state, saved.state);
    assert.deepEqual(slay.reports, [], 'Slay must not report settlement on navigation or resume');
    const slayEndTurn = page.locator('.EndTurn');
    const defeat = page.getByRole('button',{name:'踏入轮回',exact:true});
    for (let i = 0; i < 40 && !(await defeat.isVisible()); i++) {
      const before = await run();
      await slayEndTurn.click();
      await page.waitForFunction(turn => {
        const entries = JSON.parse(localStorage.getItem('iridescently.save.v1') || '{}');
        const current = JSON.parse(entries['m:slay:lxz-rebirth-run-v1'] || 'null');
        return !current || current.state.turn > turn;
      },before.state.turn);
    }
    const unfinished = await run();
    assert.equal(unfinished,null,`Slay did not settle in 40 turns (last turn ${unfinished?.state.turn}, HP ${unfinished?.state.player.currentHealth})`);
    await defeat.waitFor();
    await slayCheckpoint(null);
    assert.equal(await run(),null,'Slay must not offer to continue an already-settled run');
    assert.equal(slay.reports.length,1);
    assert.deepEqual(slay.reports[0],{game:'slay', score:2, finished:true, won:false, ref:'slay:'+saved.state.sharedRunId});
    await slay.revisit('slay', async () => {
      await splash.getByRole('button',{name:'开始',exact:true}).waitFor();
      assert.equal(await run(),null);
    });
    assert.equal(slay.reports.length,1,'Slay must not repeat settlement on re-entry');
    assert.deepEqual(slay.errors, []);
    console.log('PASS real Slay: floor 1 checkpoint and local queue flushed; Continue preserved run; one defeat settlement survived re-entry');
    const readSlay = () => page.evaluate(async () => {
      const {readMode, readGame} = await import('/shared/shared-session/game.js');
      const record = await readMode('slay');
      const {['lxz-rebirth-run-v1']: active, ['lxz-rebirth-discarded-runs-v1']: discarded, ...crossRun} = record.snapshot.storage;
      return {crossRun, resources:(await readGame()).resources};
    });
    await splash.locator('.Splash-elementItem').filter({hasText:'锋锐金系'}).click();
    await splash.locator('.Splash-guildItem').filter({hasText:'苍南总馆'}).click();
    await splash.getByRole('button',{name:'开始',exact:true}).click();
    await page.locator('#Map[open] slay-map-node[can-visit="true"]').first().click();
    await slayCheckpoint(1);
    const beforeAbandon = await run();
    const beforeProfile = await readSlay();
    await page.locator('.App').focus();
    await page.keyboard.press('Escape');
    const menu = page.locator('#Menu[open]');
    await menu.getByRole('button',{name:'保存',exact:true}).click();
    const sharedUrl = page.url();
    const abandon = menu.getByRole('button',{name:'放弃本局',exact:true});
    const dialog = page.getByRole('dialog',{name:'放弃本局？',exact:true});
    await abandon.click();
    await page.keyboard.press('e');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.deepEqual(await run(),beforeAbandon);
    await abandon.click();
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    assert.deepEqual(await run(),beforeAbandon);
    await abandon.click();
    await dialog.getByRole('button',{name:'确认放弃',exact:true}).evaluate(button => {
      button.click();
      button.click();
    });
    await splash.getByRole('button',{name:'开始',exact:true}).waitFor();
    await slayCheckpoint(null);
    assert.equal(await run(),null);
    assert.deepEqual(await readSlay(),beforeProfile,'Discard must preserve cross-run data and grant no reward');
    assert.equal(slay.reports.length,1,'Discard must not report a result');
    assert.equal(await splash.getByRole('button',{name:'继续游戏',exact:true}).count(),0);
    await slay.revisit('slay', async () => {
      await splash.getByRole('button',{name:'开始',exact:true}).waitFor();
      assert.equal(await run(),null);
    });
    await page.goto(sharedUrl);
    await splash.getByRole('button',{name:'开始',exact:true}).waitFor();
    assert.equal(await splash.getByRole('button',{name:'继续游戏',exact:true}).count(),0);
    assert.deepEqual(await readSlay(),beforeProfile);
    assert.equal(slay.reports.length,1);
    assert.deepEqual(slay.errors, []);
    console.log('PASS Slay abandon: Escape and Cancel preserved the run; double confirm removed it with no reward, statistic or report; no resume from history or share URL');
    await slay.context.close();

    const cards = await openCase(browser, base);
    const cardPage = cards.page;
    const journal = async () => {
      const button = cardPage.getByRole('navigation',{name:'游戏导航'}).getByRole('button',{name:'众生牌录',exact:true});
      await button.waitFor();
      if (await button.getAttribute('aria-current') !== 'page') await button.click();
    };
    const readWorld = () => cardPage.evaluate(async () => {
      const {readMode} = await import('/shared/shared-session/game.js');
      return (await readMode('world'))?.snapshot;
    });
    const identity = name => cardPage.getByRole('button',{name:'玩家形象：Fixture Keeper '+name,exact:true});
    await cards.enter('cards');
    await identity('A').waitFor();
    await journal();
    await cardPage.getByRole('button',{name:'出行',exact:true}).click();
    await cardPage.getByRole('button',{name:/^以.*启程/}).click();
    await cardPage.locator('.map-node.available').first().click();
    const endTurn = cardPage.getByRole('button',{name:'结束回合',exact:true});
    await endTurn.waitFor();
    const active = await readWorld();
    assert.equal(active.activity.state.phase,'battle');
    await cards.revisit('cards', async () => {
      await identity('A').waitFor();
      await journal();
      await endTurn.waitFor();
      assert.deepEqual((await readWorld()).activity,active.activity);
    });
    assert.deepEqual(cards.reports,[],'Cards must not settle just for leaving or resuming');

    // Play a complete losing battle via UI. No direct save writes or fabricated terminal state.
    for (let i = 0; i < 40 && await endTurn.isVisible(); i++) {
      const before = (await readWorld()).activity?.state;
      if (!before) break;
      await endTurn.click();
      await cardPage.waitForFunction(async turn => {
        const {readMode} = await import('/shared/shared-session/game.js');
        const run = (await readMode('world'))?.snapshot.activity?.state;
        return !run || run.battle?.turn > turn;
      },before.battle.turn);
    }
    await cardPage.getByRole('heading',{name:'众生牌录',exact:true}).waitFor();
    const settled = await readWorld();
    assert.equal(settled.activity,null);
    assert.equal(settled.journal.entries.length,active.journal.entries.length + 1);
    assert.equal(cards.reports.length,1,'Cards defeat must report exactly once');
    const [{game,finished,won,ref}] = cards.reports;
    assert.deepEqual({game,finished,won,ref}, {game:'cards',finished:true,won:false,ref:'journal:'+settled.journal.entries.at(-1).id});

    await cards.goHome();
    cards.switchAccount('B');
    await cards.enter('cards');
    await identity('B').waitFor();
    assert.equal(await identity('A').count(),0);
    await journal();
    await cardPage.getByRole('heading',{name:'众生牌录',exact:true}).waitFor();
    assert.deepEqual((await readWorld()).journal.entries,settled.journal.entries,
      'Cards journal is a device save, not a private account save');
    assert.equal(cards.reports.length,1,'Switching account or reopening the journal must not repeat settlement');
    assert.deepEqual(cards.errors,[]);
    console.log('PASS real Cards: expedition resumed after Back/Forward/re-entry; defeat written and reported once; B identity replaced A, device journal retained');
    await cards.context.close();

    const management = await openCase(browser, base);
    const manage = management.page;
    const manager = async id => {
      await management.enter('management');
      await manage.locator('.module-embed[aria-busy=false] #app:not([inert])').waitFor();
      await manage.locator('#account-status').getByText('Fixture Keeper '+id,{exact:true}).waitFor({state:'attached'});
    };
    const {createInitialState} = await import(require('node:url').pathToFileURL(path.join(root,'apps/management/src/core/gameState.js')));
    const initial = createInitialState();
    management.cloud.set('issue95A', initial);
    await manager('A');
    await manage.locator('#btn-pause').click();
    await manage.locator('#btn-expand').click();
    const savedA = manage.waitForResponse(r => r.url()==='http://localhost:8089/api/game/save' && r.request().method()==='POST' && r.ok());
    await manage.locator('#btn-save').click();
    await savedA;
    assert.equal(management.cloud.get('issue95A').space.width,initial.space.width+1);
    await management.goHome();
    management.switchAccount('B');
    await manager('B');
    const width = () => manage.evaluate(() => window.__lingjing.state().space.width);
    assert.equal(await width(),initial.space.width,"B must not inherit A's expanded map");
    assert.equal(management.cloud.has('issue95B'),false,'Navigation must not create a cloud save for B');
    await management.goHome();
    management.switchAccount('A');
    await manager('A');
    assert.equal(await width(),initial.space.width+1,'A must retain the expanded map after switching back');
    assert.deepEqual(management.errors,[]);
    await management.context.close();
    console.log('PASS real Management: distinct A/B account saves on the same browser, A retained its expanded map');

  } finally {
    try { await browser?.close(); }
    finally { server.close(); }
  }
})().catch(error => {console.error(error); process.exitCode=1;});
