import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFileSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,join,extname,normalize} from 'node:path';
import {sampleVilla} from '../dist/draw/samples.mjs';
import {createSession,SESSION_KEY} from '../dist/design-session.mjs';
import {serialize} from '../dist/draw/doc.mjs';

test('native experience comparison is readable and switches real stored designs on desktop, tablet and mobile',{timeout:120000},async t=>{
 const {chromium}=await import('playwright');
 const root=resolve('dist'),mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'};
 const server=http.createServer((req,res)=>{const f=normalize(join(root,decodeURIComponent(new URL(req.url,'http://x').pathname)));if(!f.startsWith(root+'/')||!existsSync(f)||!extname(f)){res.writeHead(404).end();return;}res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(readFileSync(f));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']});
  const doc=sampleVilla(),bare=structuredClone(doc);bare.fixtures=[];
  const session=createSession({land:{width:16,length:20,floors:1,streets:['s'],entries:['s']},counts:{bedrooms:2},requirements:{counts:{bedrooms:2},prefs:{},rules:[]},result:{doc,notes:[]}});
  session.designs.push({...structuredClone(session.designs[0]),doc:serialize(bare),score:null});
  const origin=`http://127.0.0.1:${server.address().port}`;
  const out=process.env.ORIENT_SCREENSHOTS;if(out)mkdirSync(out,{recursive:true});
  for(const [width,height,touch] of [[1440,1000,false],[820,1180,true],[390,844,true]]){
   const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:width<600});
   await ctx.addInitScript(([key,value])=>localStorage.setItem(key,value),[SESSION_KEY,JSON.stringify(session)]);
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/design.html');await page.locator('#architectureExperience').scrollIntoViewIfNeeded();
   if(out)await page.screenshot({path:join(out,`experience-${width}-before.png`)});
   const open=page.locator('#architectureExperience>button');if(touch)await open.tap();else await open.click();
   await page.locator('#architectureExperienceResults table').waitFor();
   assert.match(await page.locator('#architectureExperienceResults').innerText(),/فراغات بأثاث وظيفي صالح/);
   assert.doesNotMatch(await page.locator('#architectureExperience').innerText(),/undefined|NaN/);
   const row=page.locator('#architectureExperienceResults tbody tr').filter({hasText:'فراغات بأثاث وظيفي صالح'});
   assert.equal(await row.locator('td').count(),2);assert.notEqual(await row.locator('td').nth(0).innerText(),await row.locator('td').nth(1).innerText());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`no page overflow ${width}`);
   if(out)await page.screenshot({path:join(out,`experience-${width}-after.png`)});
   const select=page.locator('#architectureExperienceResults button').filter({hasText:'التصميم 2'});if(touch)await select.tap();else await select.click();
   await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).current===1,SESSION_KEY);
   assert.deepEqual(errors,[]);await ctx.close();
  }
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
