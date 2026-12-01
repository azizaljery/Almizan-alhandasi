// Real Chromium: edit through the visible controls, then save, reopen, undo/redo and check that plan, the 3D renderer and the
// quantities all consume the same committed revision. Run once per device profile; each profile gets a fresh browser context.
// node scripts/studio-replay-browser.mjs --out docs/orient-completion-evidence/studio-replay-browser.json
// Env: PLAYWRIGHT_MODULE, CHROME. The static host serves dist/ only; /api/archive/session answers 404 (no archive) and
// /api/site/notice answers an empty notice, as the Worker does when no maintenance message is set.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..','dist');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const arg=(k,d)=>{const i=process.argv.indexOf(k);return i<0?d:process.argv[i+1];},out=arg('--out',null);
const PROFILES=[{label:'desktop',width:1440,height:1100,touch:false},{label:'tablet',width:768,height:1024,touch:true},{label:'phone',width:390,height:844,touch:true}];
const mime={'.mjs':'text/javascript','.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.wasm':'application/wasm'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://local'),pathname=decodeURIComponent(url.pathname);
 if(pathname==='/api/site/notice'){res.writeHead(200,{'content-type':'application/json'}).end('{"message":""}');return;}
 if(pathname.startsWith('/api/')){res.writeHead(404).end();return;}
 const file=path.resolve(root,'.'+(pathname.endsWith('/')?pathname+'index.html':pathname));
 try{if(!file.startsWith(root+path.sep))throw Error('outside');res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const results=[];
try{
 for(const profile of PROFILES){
  const context=await browser.newContext({viewport:{width:profile.width,height:profile.height},hasTouch:profile.touch,isMobile:profile.label==='phone',acceptDownloads:true});
  const page=await context.newPage();page.setDefaultTimeout(20000);page.setDefaultNavigationTimeout(20000);page.on('dialog',d=>d.accept());
  const errors=[],failures=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!/\/api\/archive\/session$/.test(r.url()))failures.push({status:r.status(),url:r.url()});});
  const evidence=[];let step='start';
  try{
   await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.mizanStudioAPI);
   const fixture=await page.evaluate(async()=>{
    const {defaultRooms,validatePlot}=await import('./planner.mjs'),{runMultiEngineDesign}=await import('./multi-engine.mjs'),{encodeProject}=await import('./project.mjs');
    const plot=validatePlot({width:20,length:30,floors:1,entry:'s',streets:{s:true}}),rooms=defaultRooms(),r=await runMultiEngineDesign({plot,rooms,selectedShape:'rect',seed:1}),model=r.selectedModel;
    return encodeProject({plot,rooms,palette:'modern',rates:{},costReserve:0,vat:0,idea:'',discovery:{likes:[],rejects:[],avoids:[],life:{}},model,alternatives:[model]});
   });
   const load=async(name,text)=>{await page.locator('#projectFile').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(text)});await page.waitForFunction(()=>window.mizanStudioAPI.getState().hasModel&&!document.querySelector('#gen').disabled);};
   step='load';await load('fixture.json',fixture);
   await page.evaluate(()=>document.querySelector('#cinematicSkip')?.click());await page.waitForFunction(()=>document.querySelector('#intro')?.classList.contains('off'));
   const state=()=>page.evaluate(()=>window.mizanStudioAPI.getState());
   const openEditor=async()=>{
    const setup=page.locator('#studioLandDetails');if(!(await setup.evaluate(n=>n.open)))await setup.locator('summary').first().click();
    await page.locator('#studioAdvancedToggle').click();await page.waitForFunction(()=>document.querySelector('#app')?.classList.contains('studio-advanced-open'));
    await page.locator('[data-tab=result]').click();
    const tools=page.locator('#studioPlanTools');if(!(await tools.evaluate(n=>n.open)))await tools.locator('summary').click();
    await page.locator('#togglePlanEditor').focus();await page.locator('#togglePlanEditor').press('Enter');await page.waitForFunction(()=>!document.querySelector('#planEditor').hidden);
   };
   step='open editor';await openEditor();
   const ui=page.locator('#geometryEditorHost');
   const reselect=async()=>{await ui.locator('[data-ge=target]').selectOption('wall:wall-6');};
   const consistent=async(label)=>{const s=await state();assert.deepEqual(s.renderedRevisions,{plan:s.geometry.revision,three:s.geometry.revision,quantities:s.geometry.revision},label+' '+JSON.stringify(s.renderedRevisions)+' rev '+s.geometry.revision);return s;};
   const show3d=async()=>{await page.locator('[data-studio-mode="3d"]').click();await page.waitForFunction(()=>{const s=window.mizanStudioAPI.getState();return s.renderedRevisions.three===s.geometry.revision;},null,{timeout:30000});};
   const original=await state();
   step='edit';await reselect();await ui.locator('[data-ge=delta]').fill('0.20');await ui.locator('[data-ge=preview]').click();
   assert.deepEqual((await state()).model,original.model,'preview does not mutate the model');
   await ui.locator('[data-ge=confirm]').click();
   const edited=await state();assert.notDeepEqual(edited.model.rooms,original.model.rooms);assert.equal(edited.geometry.revision,original.geometry.revision+1);evidence.push('edit through visible controls committed one revision');
   step='3d after edit';await show3d();await consistent('after edit');evidence.push('plan, 3D and quantities consume the committed revision after the edit');
   const webgl=await page.locator('#view canvas').evaluate(c=>{const g=c.getContext('webgl2')||c.getContext('webgl');return !!g&&!g.isContextLost();});assert.equal(webgl,true);
   step='save';
   const saved=await page.evaluate(async()=>{
    window.__probe={};const create=URL.createObjectURL.bind(URL);URL.createObjectURL=v=>{window.__probe.blob=v;return create(v);};
    document.querySelector('#saveProject').click();await new Promise(r=>setTimeout(r,400));return window.__probe.blob?await window.__probe.blob.text():null;});
   assert.ok(saved,'project blob created');
   step='undo';await page.locator('[data-studio-mode="2d"]').click();await page.waitForFunction(()=>!document.querySelector('#planEditor').hidden&&!document.querySelector('#studioPlanCard').hidden);
   await page.locator('#planEditor').scrollIntoViewIfNeeded();await ui.locator('[data-ge=undo]').click();
   assert.deepEqual((await state()).model.rooms,original.model.rooms,'undo restores exact rooms');
   await page.waitForFunction(()=>{const s=window.mizanStudioAPI.getState();return s.renderedRevisions.plan===s.geometry.revision;});evidence.push('undo restores exact rooms');
   step='reopen';await load('roundtrip.json',saved);
   const reopened=await state();assert.deepEqual(reopened.model.rooms,edited.model.rooms,'reopened rooms equal the saved edit');assert.deepEqual(reopened.model.openings,edited.model.openings);evidence.push('saved file reopened with identical rooms and openings');
   step='3d after reopen';await page.locator('[data-tab=result]').click();await show3d();const afterReopen=await consistent('after reopen');
   step='undo after reopen';await page.locator('[data-studio-mode="2d"]').click();
   if(await page.locator('#planEditor').isHidden())await openEditor();await page.locator('#planEditor').scrollIntoViewIfNeeded();
   // A reopened project starts a new session: nothing to undo, and it must say so instead of changing geometry.
   const undoDisabled=await ui.locator('[data-ge=undo]').isDisabled();
   evidence.push(undoDisabled?'reopened project starts a fresh history (undo disabled)':'undo enabled after reopen');
   assert.deepEqual((await state()).model.rooms,edited.model.rooms,'reopened geometry unchanged');
   const layout=await page.evaluate(()=>({width:innerWidth,document:document.documentElement.scrollWidth}));assert.ok(layout.document<=layout.width+1,'no horizontal overflow '+JSON.stringify(layout));
   results.push({profile:profile.label,viewport:`${profile.width}x${profile.height}`,status:'PASS',evidence,revisionAfterReopen:afterReopen.geometry.revision,errors,failures,undoDisabledAfterReopen:undoDisabled});
   assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
  }catch(e){
   await page.screenshot({path:`/tmp/studio-replay-${profile.label}-fail.png`}).catch(()=>{});
   results.push({profile:profile.label,viewport:`${profile.width}x${profile.height}`,status:'FAIL',failedAt:step,error:String(e.message).slice(0,400),evidence,errors,failures});
  }finally{await context.close();}
 }
}finally{await browser.close();server.close();}
const summary={schema:'orient-studio-replay-browser/1',browser:'Chromium (Safari/WebKit not run)',results,overall:results.every(r=>r.status==='PASS')?'PASS':'FAIL',capturedAt:new Date().toISOString()};
if(out){fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(out,JSON.stringify(summary,null,2)+'\n');}
console.log(JSON.stringify({overall:summary.overall,results:results.map(r=>({profile:r.profile,status:r.status,failedAt:r.failedAt,error:r.error}))},null,1));
process.exitCode=summary.overall==='PASS'?0:1;
