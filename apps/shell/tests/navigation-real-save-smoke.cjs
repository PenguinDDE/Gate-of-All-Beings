const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '../../..');
const expanded = ['ecology','aeon','world-map'];
const modulesDir = process.env.MODULES_DIR || (process.env.IRIDESCENTLY_STORAGE_ROOT &&
  path.join(process.env.IRIDESCENTLY_STORAGE_ROOT, 'test', 'releases/candidate/modules'));
const built = key => modulesDir && fs.existsSync(path.join(modulesDir,key,'index.html'));
const home = '<main id="home">' + ['management','softie',...expanded].map(key =>
  `<a id="${key}" href="/app/shell/m/${key}">${key}</a>`).join(' ') + '</main>';
const shared = {
  '/shared/site-domains/index.js': "window.IridescentlyDomains={service:()=> 'zszm',url:(_,p='')=>location.origin+p}",
  '/shared/shared-session/session.js': "export async function refreshSession(){return {logged_in:true,name:'Test Keeper'}}",
  '/shared/shared-session/save.js': "export const get=k=>localStorage.getItem('shell:'+k); export const set=(k,v)=>localStorage.setItem('shell:'+k,v)",
};
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.jpg':'image/jpeg','.mjs':'text/javascript','.mp3':'audio/mpeg','.glb':'model/gltf-binary'};
const server = http.createServer((req,res)=>{
  const url = new URL(req.url,'http://127.0.0.1');
  const p = url.pathname;
  function send(bytes, type, status=200) {
    res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'});
    res.end(req.method === 'HEAD' ? undefined : bytes);
  }
  if (p === '/') return send(home,types['.html']);
  if (p.startsWith('/shared/')) {
    if (shared[p]) return send(shared[p],'text/javascript');
    const asset=path.join(root,'packages',p.slice('/shared/'.length));
    if (/^[\w./-]+$/.test(p) && !p.split('/').includes('..') && fs.existsSync(asset) && fs.statSync(asset).isFile()) {
      return send(fs.readFileSync(asset),types[path.extname(asset)]||'application/octet-stream');
    }
    return send('',types[path.extname(p)] || 'text/plain');
  }
  let file;
  if (p.startsWith('/app/shell/')) file = path.join(root,'apps/shell/index.html');
  else if (p === '/app/portal.json') file = path.join(root,'apps/shell/portal.json');
  else {
    const match = p.match(/^\/app\/modules\/(management|softie|ecology|aeon|world-map)\/([A-Za-z0-9_.\/-]*)$/);
    if (match && !match[2].split('/').includes('..')) file = path.join(...(built(match[1]) ? [modulesDir,match[1]] : [root,'apps',match[1],'dist']),match[2] || 'index.html');
  }
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send('','text/plain',404);
  return send(fs.readFileSync(file), types[path.extname(file)] || 'application/octet-stream');
});
(async()=>{
  for(const module of ['management','softie']) assert(built(module) || fs.existsSync(path.join(root,'apps',module,'dist/index.html')),'Build module first: '+module);
  const {createInitialState}=await import(require('node:url').pathToFileURL(path.join(root,'apps/management/src/core/gameState.js')));
  assert(expanded.every(built),'Build all module candidates or set MODULES_DIR');
  let browser, cloudSave=createInitialState(), saveWrites=0, progressWrites=[];
  const initialWidth=cloudSave.space.width;
  await new Promise((resolve,reject) => server.listen(0,'127.0.0.1',resolve).once('error',reject));
  const base='http://127.0.0.1:'+server.address().port;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    const context=await browser.newContext({serviceWorkers:'block',locale:'zh-CN'});
    await context.route('**/*',route=>{
      const request=route.request(), url=new URL(request.url());
      if(url.origin===base && url.pathname==='/api/progress/report' && request.method()==='POST'){progressWrites.push(request.postDataJSON());return route.fulfill({json:{ok:true}});}
      if(url.origin===base && ['/api/user','/api/sso-user'].includes(url.pathname)) return route.fulfill({json:{logged_in:true,user_id:'issue95A',kind:'local',nickname:'Test Keeper'}});
      if(url.origin===base) return route.continue();
      if (request.isNavigationRequest() && url.origin === 'https://zszm.iridescently.xyz' && url.pathname === '/') {
        return route.fulfill({status:302,headers:{location:base+'/#home'}});
      }
      // 本地服务域名的门庭入口，等价于测试站点的根页。
      if (request.isNavigationRequest() && url.hostname === 'zszm.localhost' && url.pathname === '/') {
        return route.fulfill({status:302,headers:{location:base+'/#home'}});
      }
      if(url.origin==='http://localhost:8089'){
        const headers={'access-control-allow-origin':base,'access-control-allow-credentials':'true','access-control-allow-headers':'content-type','access-control-allow-methods':'GET, POST, OPTIONS'};
        const send=(json,status=200)=>route.fulfill({headers,json,status});
        if(request.method()==='OPTIONS')return route.fulfill({headers,status:204});
        if(url.pathname==='/api/user')return send({logged_in:true,user_id:'issue95A',kind:'local',nickname:'Test Keeper'});
        if(url.pathname==='/api/game/load')return send({ok:true,state:cloudSave});
        if(url.pathname==='/api/game/save'){saveWrites++;cloudSave=request.postDataJSON().state;return send({ok:true});}
      }
      return route.abort();
    });
    // Software-rendered CI runners need more than 8s for a click inside the map iframe.
    const page=await context.newPage(); page.setDefaultTimeout(20000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const shellHome=async()=>{await Promise.all([page.waitForURL(base+'/#home',{waitUntil:'commit'}),page.locator('#iridescently-shell-return').click()]);await page.locator('#home').waitFor();};
    const readyManagement=()=>page.locator('.module-embed[aria-busy=false] #app:not([inert])').waitFor();
    const snapshot=()=>page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('iridescently.save.v1')||'{}')['m:management:lingjing-huiguan-save-issue95A']||'null')?.state);
    await page.goto(base+'/#home');
    await page.locator('#management').click();
    await readyManagement();
    await page.locator('#account-status').getByText('Test Keeper').waitFor({state:'attached'});
    await page.locator('#btn-pause').click();
    await page.locator('#btn-expand').click();
    await page.locator('#btn-save').click();
    let saved=await snapshot();
    assert(saved?.paused && saved.space.width===initialWidth+1,'Real local Management snapshot absent after UI save');
    await shellHome();
    await page.goBack({waitUntil:'commit'});
    await readyManagement();
    assert.equal((await snapshot()).space.width,saved.space.width);
    assert.equal(await page.locator('#btn-pause').getAttribute('aria-label'),'\u7ee7\u7eed');
    await page.goForward({waitUntil:'commit'});
    await page.waitForURL(base+'/#home',{waitUntil:'commit'});
    await page.locator('#management').click();
    await readyManagement();
    assert.equal((await snapshot()).space.width,saved.space.width);
    assert.equal(await page.locator('#btn-pause').getAttribute('aria-label'),'\u7ee7\u7eed');
    console.log('PASS real Management embedded: account mock, UI pause/expand/save, cold Back/Forward/re-entry (local snapshot preserved; '+saveWrites+' mock cloud write calls)');
    await shellHome();
    await page.locator('#softie').click();
    const readySoftie=()=>page.frameLocator('iframe.view').locator('body[data-softie-page="spirit"] main.spirit-playground').waitFor({state:'attached'});
    await readySoftie();
    await shellHome();
    await page.goBack({waitUntil:'commit'});
    await readySoftie();
    await page.goForward({waitUntil:'commit'});
    await page.waitForURL(base+'/#home',{waitUntil:'commit'});
    await page.locator('#softie').click();
    await readySoftie();
    console.log('PASS real Softie iframe: Spirit route remounts after cold Back/Forward/re-entry; GPU, multiplayer and preferences not verified');
    await shellHome();
    const navReady=async key=>{
      await page.waitForURL(base+'/app/shell/m/'+key,{waitUntil:'commit'});
      await page.locator('#iridescently-shell-user').getByText('Test Keeper').waitFor({state:'attached'});
    };
    const enter=async key=>{await page.locator('#'+key).click();await navReady(key);};
    const revisit=async (key,verify)=>{
      await shellHome();
      await page.goBack({waitUntil:'commit'});
      await navReady(key);
      await verify();
      await page.goForward({waitUntil:'commit'});
      await page.waitForURL(base+'/#home',{waitUntil:'commit'});
      await enter(key);
      await verify();
    };

    await enter('ecology');
    const ecoReady=()=>page.locator('.module-embed[aria-busy=false] #scene').waitFor();
    const ecoSave=()=>page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('iridescently.save.v1')||'{}')['m:ecology:zszm-ecology-v2']||'null'));
    await ecoReady();
    await page.waitForFunction(()=>/^细胞: [1-9]/.test(document.querySelector('#hud-cells')?.textContent||''));
    await page.locator('#btn-editor').click();
    assert(await page.locator('body.paused').count(),'Ecology pause did not take effect');
    let world;
    const verifyEco=async ()=>{
      await ecoReady();
      const save=await ecoSave();
      assert(save?.worldId && save.paused && save.time > 0,'Ecology did not persist a running then paused world');
      world ??= save;
      assert.equal(save.worldId,world.worldId);
      assert.equal(save.time,world.time,'Ecology paused time changed across navigation');
    };
    await revisit('ecology',verifyEco);
    await shellHome();
    const persistedWorld=await ecoSave();
    assert.equal(persistedWorld.worldId,world.worldId);
    assert.equal(persistedWorld.time,world.time);
    assert.equal(persistedWorld.paused,true);
    console.log('PASS real Ecology: pause, preserved world ID and elapsed time after Back/Forward/re-entry');

    await enter('aeon');
    const aeon=page.frameLocator('iframe.view');
    const aeonReady=()=>aeon.locator('#loading').waitFor({state:'hidden'});
    const aeonStart=async ()=>{
      await aeonReady();
      await aeon.locator('#mode-creative').click();
      await aeon.locator('#modal-start').click();
    };
    await aeonStart();
    await page.keyboard.press('Space');
    await aeon.locator('#btn-speed.paused').waitFor();
    await aeon.locator('#btn-3d').click();
    await aeon.locator('#mode-creative').waitFor();
    await aeonStart();
    const aeonPref=()=>page.evaluate(()=>localStorage.getItem('aeon3d'));
    const pref=await aeonPref();
    assert(['0','1'].includes(pref));
    assert(await page.locator('#iridescently-shell-return').evaluate(a=>{
      const r=a.getBoundingClientRect();
      return a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }),'AEON HUD covers the Shell return link');
    await revisit('aeon',async()=>{
      await aeonStart();
      assert.equal(await aeonPref(),pref);
      assert.match(await aeon.locator('#btn-3d').textContent(),pref==='1'?/3D/:/2D/);
    });
    await shellHome();
    console.log('PASS real AEON: Creative/pause and 2D/3D preference persisted; world saves not implemented');

    await enter('world-map');
    const map=page.frameLocator('iframe.view');
    const mapReady=()=>map.locator('#node-rail button').first().waitFor();
    await mapReady();
    await map.locator('#node-rail button').first().click();
    await map.locator('#city-panel').waitFor({state:'visible'});
    const theme=()=>map.locator('html').getAttribute('data-theme');
    const beforeTheme=await theme();
    // The footer button hangs Playwright's actionability check under SwiftShader; the click itself is still real.
    await map.locator('#theme-toggle').evaluate(el=>el.click());
    await map.locator(`html:not([data-theme="${beforeTheme}"])`).waitFor();
    const afterTheme=await theme();
    assert.notEqual(afterTheme,beforeTheme);
    await revisit('world-map',async()=>{await mapReady();assert.equal(await theme(),afterTheme);});
    console.log('PASS real World Map: opened a location and retained theme after Back/Forward/re-entry');

    assert.deepEqual(errors,[]);
    assert(progressWrites.every(item=>item.game!=='aeon' || item.finished===false && item.won===false),'AEON heartbeat was posted as a settlement');
    assert.equal(progressWrites.filter(item=>item.game!=='aeon').length,1,'unexpected extra progress POST during return or re-entry');
    assert.equal(saveWrites,1,'unexpected extra cloud save POST during return or re-entry');
  }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
