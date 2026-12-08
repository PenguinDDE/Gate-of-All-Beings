const fs = require('node:fs');
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const path = require('node:path');
const guidePath = process.argv[2] || 'packages/shared-ui/guide.js';
const guide = fs.readFileSync(guidePath, 'utf8');
const css = fs.readFileSync(path.join(path.dirname(guidePath), 'guide.css'), 'utf8');
const html = `<!doctype html><meta charset="utf-8">
<style>${css}
body { margin: 0; }
#grid { margin: 110px 40px; width: 980px; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; transition: grid-template-columns 320ms linear; }
#grid section { min-width: 0; height: 160px; padding: 10px; box-sizing: border-box; }
#grid[data-side=L], #grid.pure:has(#left:hover), #grid.key:has(#left:focus-within) {grid-template-columns: 2fr 1fr 1fr}
#grid[data-side=R], #grid.pure:has(#right:hover), #grid.key:has(#right:focus-within) {grid-template-columns: 1fr 1fr 2fr}
@media(prefers-reduced-motion:reduce) {#grid {transition:none}}
</style>
<div id="grid" class="pure"><section id="left"><button>左栏</button></section><section id="middle">当前目标</section><section id="right"><button>右栏</button></section></div>
<script>${guide}</script>
<script>
const grid = document.querySelector('#grid');
for (const [side,id] of [['L','left'],['R','right']]) {
 document.getElementById(id).addEventListener('pointerover',()=> {
   if (grid.className === 'attr') grid.dataset.side = side;
 });
}
IridescentlyGuide.init({});
IridescentlyGuide.define('qa',{title:'引导测试',steps:[{key:'target',target:'#middle',title:'登记页',body:'检查边框位置'}]});
IridescentlyGuide.tour('qa',{force:true});
</script>`;
async function measure(page) {
 return page.evaluate(() => {
   const target=document.querySelector('#middle').getBoundingClientRect();
   const ring=document.querySelector('.ling-guide__ring path').getBBox();
   return { dx:Math.abs(target.left + target.width / 2 - ring.x - ring.width / 2), x:target.x, width:target.width };
 });
}
(async()=>{
 const failures=[];
 const browser=process.env.GUIDE_ENGINE==='webkit' ? await webkit.launch() : await chromium.launch({channel:'chrome'});
 try {
  for (const [mode,reduced] of [['pure',false],['attr',false],['key',true],['pure',true]]) {
   const page = await browser.newPage({viewport:{width:1100,height:720},reducedMotion:reduced?'reduce':'no-preference'});
   await page.setContent(html);
   await page.locator('#grid').evaluate((node,name)=>{node.className=name},mode);
   await page.getByRole('heading',{name:'登记页',exact:true}).waitFor({state:'visible'});
   const move = side => mode==='key' ? page.locator((side==='R'?'#right':'#left')+' button').focus() : page.mouse.move(side==='R'?1000:70,170);
   await move('L');
   await page.waitForTimeout(400);
   const start = await measure(page);
   await move('R');
   if (reduced) await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
   else await page.waitForTimeout(140);
   const middle = await measure(page);
   await page.waitForTimeout(360);
   const end = await measure(page);
   const stats={mode,reduced,start,middle,end};
   console.log(JSON.stringify(stats));
   try {
    assert.ok(Math.abs(start.x-end.x)>150);
    assert.ok(Math.abs(start.width-end.width)<1);
    assert.ok(middle.dx<4 && end.dx<4);
    if (!reduced) {
      assert.ok(Math.abs(start.x-middle.x)>20 && Math.abs(end.x-middle.x)>20);
      await move('L');
      await page.waitForTimeout(70);
      await move('R');
      await page.waitForTimeout(110);
      await move('L');
      await page.waitForTimeout(100);
      assert.ok((await measure(page)).dx<5);
      await page.evaluate(()=>IridescentlyGuide.close());
      await page.waitForTimeout(400);
      assert.ok(!(await page.locator('.ling-guide').evaluate(node=>node.classList.contains('is-on'))));
      await page.evaluate(()=>IridescentlyGuide.tour('qa',{force:true}));
      await page.getByRole('heading',{name:'登记页',exact:true}).waitFor({state:'visible'});
      await move('R');
      await page.waitForTimeout(140);
      assert.ok((await measure(page)).dx<5);
      await page.waitForTimeout(400);
      const idle=await page.evaluate(()=>new Promise(resolve=>{
        let count=0;
        const observer=new MutationObserver(()=>{count++;});
        observer.observe(document.querySelector('.ling-guide__ring path'),{attributeFilter:['d']});
        setTimeout(()=>{observer.disconnect();resolve(count);},100);
      }));
      assert.equal(idle,0);
      console.log(JSON.stringify({mode,interrupted:true,closedAndReopened:true,idle}));
    }
   } catch (error) {failures.push(mode + '/' + reduced + ': ' + error.message);}
   await page.close();
  }
 } finally {await browser.close()}
 if(failures.length) throw new Error(failures.join('\n'));
})().catch(error=>{console.error(error.message);process.exitCode=1;});
