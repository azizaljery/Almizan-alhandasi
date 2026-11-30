import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFileSync,existsSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {contrast} from '../dist/ambient-cycle.mjs';

// Exercise the native land/interview journey; no replacement engine or fixture UI.
test('Orient journey: desktop, tablet and phone retain native land and interview state', {timeout:180000}, async t=>{
 let chromium;try{({chromium}=await import('playwright'));}catch(e){if(process.env.MIZAN_REQUIRE_BROWSER_TESTS)throw e;return t.skip('Playwright unavailable');}
 const root=path.resolve('dist');
 const mime={'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.json':'application/json','.png':'image/png'};
 const server=http.createServer((req,res)=>{const file=path.normalize(path.join(root,new URL(req.url,'http://x').pathname));if(!file.startsWith(root+path.sep)||!existsSync(file)){res.writeHead(404);res.end();return;}try{res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');res.end(readFileSync(file));}catch{res.writeHead(404);res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  try{browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']});}
  catch(e){if(process.env.MIZAN_REQUIRE_BROWSER_TESTS)throw e;return t.skip('Chromium unavailable');}
  const base='http://127.0.0.1:'+server.address().port;
  for(const [name,width,height] of [['desktop',1440,1000],['tablet',820,1180],['mobile',390,844]]){
   const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce',hasTouch:width<1000});const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{sessionStorage.setItem('mz-intro-seen','1');sessionStorage.setItem('mizan.ambient.clock',JSON.stringify({phase:.4,paused:true,at:Date.now()}));});
   await page.goto(base+'/home.html');await page.waitForSelector('body.almizan-excellence');await page.waitForFunction(()=>globalThis.__mizanHome?.stage==='welcome');
   assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
   await page.click('#start');
   const stepColors=await page.locator('#stageLand ol.steps li').evaluateAll(items=>items.map(li=>{
    const control=li.firstElementChild,hex=c=>'#'+c.match(/[\d.]+/g).slice(0,3).map(n=>Math.round(+n).toString(16).padStart(2,'0')).join('');
    const background=getComputedStyle(li).backgroundColor;
    return {text:control.textContent,fg:hex(getComputedStyle(control).color),bg:hex(background==='rgba(0, 0, 0, 0)'?getComputedStyle(document.body).backgroundColor:background)};
   }));
   for(const colors of stepColors)assert.ok(contrast(colors.fg,colors.bg)>=4.5,name+': readable journey step '+colors.text);
   await page.fill('#landLength','30');await page.fill('#landWidth','20');
   await page.check('[data-kind=street][value=s]');await page.check('[data-kind=entry][value=s]');await page.selectOption('#landFloors','2');
   assert.match(await page.locator('#landGeometrySummary').textContent(),/600 م²/);
   assert.match(await page.locator('#landGeometrySummary').textContent(),/دوران.*جنوب/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,name+': land has no horizontal overflow');
   const toggle=await page.locator('[data-kind=street][value=s]').boundingBox();assert.ok(toggle.height<=24,name+': checkbox keeps its native size');
   await page.click('#landForm button[type=submit]');await page.waitForSelector('#stageShara:not([hidden])');
   assert.equal(await page.locator('#sharaTitle').isVisible(),true);
   assert.ok((await page.locator('#chat').textContent()).trim().length>20);
   const state=await page.evaluate(()=>{const h=globalThis.__mizanHome;return JSON.stringify({stage:h.stage,session:h.session,tlog:h.tlog});});
   await page.reload();await page.waitForSelector('#stageShara:not([hidden])');
   assert.equal(await page.evaluate(()=>{const h=globalThis.__mizanHome;return JSON.stringify({stage:h.stage,session:h.session,tlog:h.tlog});}),state,name+': conversation restores exactly');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,name+': Sharaa has no horizontal overflow');
   if(process.env.MIZAN_VISUAL_EVIDENCE){mkdirSync(process.env.MIZAN_VISUAL_EVIDENCE,{recursive:true});await page.screenshot({path:path.join(process.env.MIZAN_VISUAL_EVIDENCE,name+'-sharaa.png'),fullPage:true});}
   assert.deepEqual(errors,[],name+': no runtime errors');await ctx.close();
  }
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
