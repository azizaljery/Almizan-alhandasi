import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import test from 'node:test';
import {twoRooms,spaciousRooms} from './helpers/studio-merge-fixture.mjs';
test('native studio room merge previews, commits and undoes on phone, tablet and desktop', {timeout:180000}, async t=>{
let chromium;try{({chromium}=await import('playwright'))}catch(error){if(process.env.MIZAN_REQUIRE_BROWSER_TESTS)throw error;return t.skip('Playwright unavailable')}
const root=path.resolve('dist'),out=process.env.MIZAN_STUDIO_EVIDENCE || '/tmp/mizan-studio-merge-browser';fs.mkdirSync(out,{recursive:true});
const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'};
const server=http.createServer((req,res)=>{const file=path.join(root,decodeURIComponent(new URL(req.url,'http://local').pathname));if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return}res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;try{browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']})}catch(error){server.close();if(process.env.MIZAN_REQUIRE_BROWSER_TESTS)throw error;return t.skip('Chromium unavailable')};
const results=[];
try{for(const [width,height]of [[390,844],[834,1112],[1440,960]]){
const context=await browser.newContext({viewport:{width,height},isMobile:width<900,hasTouch:width<900});
await context.addInitScript(doc=>localStorage.setItem('mizan.studio.doc.v1',JSON.stringify(doc)),twoRooms());
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/studio.html`);await page.waitForFunction(()=>globalThis.__mizanStudio?.doc?.labels.length===2);await page.waitForTimeout(500);
await page.evaluate(()=>{const e=globalThis.__mizanStudio;e.setTool('select');e.fit()});
await page.screenshot({path:`${out}/${width}-before.png`});
const pt=await page.evaluate(()=>{const e=globalThis.__mizanStudio,p=e.screen({x:2,y:2}),r=e.canvas.getBoundingClientRect();return{x:r.left+p.x,y:r.top+p.y}});
if(width<900){await page.touchscreen.tap(pt.x,pt.y);await page.waitForTimeout(90);await page.touchscreen.tap(pt.x,pt.y)}else await page.mouse.dblclick(pt.x,pt.y);
await page.getByRole('button',{name:'دمج مع غرفة مجاورة',exact:true}).waitFor();
const menu=page.locator('.studio-context');const bounds=await menu.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);
await menu.locator('button').first().focus();
await page.keyboard.press('End');assert.equal(await page.evaluate(()=>document.activeElement.textContent),'إغلاق');
await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.textContent),'اسم الغرفة واستخدامها');
await page.screenshot({path:`${out}/${width}-context.png`});
await page.getByRole('button',{name:'دمج مع غرفة مجاورة',exact:true}).click();
await page.getByRole('dialog').locator('select').selectOption('merge:r2');
await page.getByRole('dialog').getByRole('button',{name:'تأكيد',exact:true}).click();
await page.getByRole('button',{name:'اعتماد التعديل في المرسم',exact:true}).waitFor();
await page.screenshot({path:`${out}/${width}-preview.png`});
await page.getByRole('button',{name:'اعتماد التعديل في المرسم',exact:true}).click();
assert.equal(await page.evaluate(()=>globalThis.__mizanStudio.doc.labels.length),1);
assert.equal(await page.evaluate(()=>globalThis.__mizanStudio.doc.walls.length),4);
await page.screenshot({path:`${out}/${width}-after.png`});
await page.click('#undo');assert.equal(await page.evaluate(()=>globalThis.__mizanStudio.doc.labels.length),2);

// Continue with real edit gestures on a native single-room document. Fixtures
// are test input; movement and numeric resizing use the visible client tools.
await page.evaluate(async()=>{
 const {createDoc,applyCommand}=await import('/draw/doc.mjs');let doc=createDoc();
 for(const command of [
  {type:'add-rect',level:'L1',a:{x:0,y:0},b:{x:8,y:5},t:.2},
  {type:'add-label',level:'L1',name:'المعيشة',roomType:'living',seed:{x:4,y:2.5}},
  {type:'add-fixture',level:'L1',kind:'chair',x:2,y:2,w:.45,d:.45},
 ])doc=applyCommand(doc,command).doc;
 const e=globalThis.__mizanStudio;e.load(doc);e.setTool('select');e.setOpts({snap:false});
 globalThis.__gestureTypes=[];e.canvas.addEventListener('pointermove',event=>{if(event.isTrusted)globalThis.__gestureTypes.push(event.pointerType)});
});
if(width<900 && await page.locator('#studioPanelClose').isVisible())await page.locator('#studioPanelClose').click();
const screen=async point=>page.evaluate(point=>{const e=globalThis.__mizanStudio,p=e.screen(point),r=e.canvas.getBoundingClientRect();return{x:r.left+p.x,y:r.top+p.y}},point);
const from=await screen({x:2,y:2}),to=await screen({x:2.5,y:2});
if(width<900){
 const cdp=await context.newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...from,id:1}]});
 for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:from.x+(to.x-from.x)*i/8,y:from.y,id:1}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
 assert.ok(await page.evaluate(()=>globalThis.__gestureTypes.includes('touch')));
}else{await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:8});await page.mouse.up()}
assert.ok(Math.abs(await page.evaluate(()=>globalThis.__mizanStudio.doc.fixtures[0].x)-2.5)<.03);
await page.click('#undo');assert.equal(await page.evaluate(()=>globalThis.__mizanStudio.doc.fixtures[0].x),2);
// The wall inspector keeps connected endpoints together when length changes.
const wall=await screen({x:8,y:2.5});
if(width<900){await page.touchscreen.tap(wall.x,wall.y);await page.waitForTimeout(90);await page.touchscreen.tap(wall.x,wall.y)}else await page.mouse.dblclick(wall.x,wall.y);
await page.getByRole('button',{name:'أبعاد الجدار وسماكته',exact:true}).click();
const length=page.locator('#tab-props label').filter({has:page.locator('span').filter({hasText:/^الطول$/})}).locator('input').first();
await length.fill('5.4');await length.press('Tab');
assert.ok(Math.abs(await page.evaluate(()=>{const w=globalThis.__mizanStudio.doc.walls.find(w=>w.id==='w2');return Math.hypot(w.b.x-w.a.x,w.b.y-w.a.y)})-5.4)<.001);
assert.equal(await page.evaluate(()=>globalThis.__mizanStudio.lv.rooms.length),1);
await page.screenshot({path:`${out}/${width}-dimensions.png`});
if(width<900)await page.locator('#studioPanelClose').click();
await page.click('#undo');assert.ok(Math.abs(await page.evaluate(()=>{const w=globalThis.__mizanStudio.doc.walls.find(w=>w.id==='w2');return Math.hypot(w.b.x-w.a.x,w.b.y-w.a.y)})-5)<.001);


// Exercise the existing native enlargement and bedroom split from the same
// context menu; a large input leaves room for both donor and recipient.
const large=spaciousRooms();
await page.evaluate(doc=>{const e=globalThis.__mizanStudio;e.load(doc);e.setTool('select')},large);
const openRoom=async()=>{const p=await screen({x:4,y:4});if(width<900){await page.touchscreen.tap(p.x,p.y);await page.waitForTimeout(90);await page.touchscreen.tap(p.x,p.y)}else await page.mouse.dblclick(p.x,p.y)};
const initialArea=await page.evaluate(()=>globalThis.__mizanStudio.lv.rooms.find(r=>r.id==='r1').area);
await openRoom();await page.getByRole('button',{name:'توسيع الغرفة',exact:true}).click();
await page.getByRole('dialog').locator('input[type=number]').fill('1');await page.getByRole('dialog').getByRole('button',{name:'تأكيد',exact:true}).click();
await page.getByRole('button',{name:'اعتماد التعديل في المرسم',exact:true}).waitFor({timeout:6000});
await page.screenshot({path:`${out}/${width}-enlarge-preview.png`});
await page.getByRole('button',{name:'اعتماد التعديل في المرسم',exact:true}).click();
assert.ok(await page.evaluate(()=>globalThis.__mizanStudio.lv.rooms.find(r=>r.id==='r1').area)>initialArea+.8);
await page.click('#undo');
await openRoom();await page.getByRole('button',{name:'اقتطاع غرفة نوم',exact:true}).click();
await page.getByRole('button',{name:'اعتماد التعديل في المرسم',exact:true}).waitFor({timeout:6000});
await page.screenshot({path:`${out}/${width}-split-preview.png`});
await page.getByRole('button',{name:'اعتماد التعديل في المرسم',exact:true}).click();
assert.equal(await page.evaluate(()=>globalThis.__mizanStudio.lv.rooms.length),3);
assert.equal(await page.evaluate(()=>globalThis.__mizanStudio.doc.labels.filter(r=>r.type==='bedroom').length),1);
await page.click('#undo');assert.equal(await page.evaluate(()=>globalThis.__mizanStudio.lv.rooms.length),2);

assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
assert.deepEqual(errors,[]);results.push({width,height,merge:true,undo:true,fixtureDrag:true,nativeTouch:width<900,numericWallResize:true,enlargement:true,bedroomSplit:true,horizontalOverflow:false,errors});await context.close();
}fs.writeFileSync(`${out}/results.json`,JSON.stringify(results,null,2));console.log(JSON.stringify(results));}finally{await browser.close();server.close()}

});
