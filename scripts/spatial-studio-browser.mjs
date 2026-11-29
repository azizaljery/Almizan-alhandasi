import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
const base=process.env.SITE_URL || 'http://localhost:4317';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const output=process.env.STUDIO_EVIDENCE_DIR || 'evidence/spatial-studio';
await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 for(const width of [1366,820,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},hasTouch:width!==1366});
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/,route=>route.abort());
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/studio.html');await page.waitForFunction(()=>globalThis.__mizanStudioExperience);
  await page.locator('#studioProjectMenu summary').click();await page.locator('#btnExample').click();await page.waitForFunction(()=>__mizanStudio.doc.fixtures.length===19 && !document.querySelector('#welcome:not([hidden])'));
  const target=await page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(r=>setTimeout(r,400));
    const e=__mizanStudio,f=e.doc.fixtures.find(f=>f.level===e.levelId),p=e.screen(f),r=e.canvas.getBoundingClientRect();
    const x=r.left+p.x,y=r.top+p.y; if(document.elementFromPoint(x,y)!==e.canvas)throw Error('Example fixture obscured at '+x+','+y); return {x,y};
  });
  if(width===1366) await page.mouse.dblclick(target.x,target.y);
  else {
    // Timestamp real Chromium touch events at the cadence of a human double tap.
    // A loaded CI worker may otherwise pause arbitrarily between protocol calls.
    const input=await ctx.newCDPSession(page),start=Date.now()/1000;
    for(const offset of [0,0.16]){
      await input.send('Input.dispatchTouchEvent',{type:'touchStart',timestamp:start+offset,touchPoints:[target]});
      await input.send('Input.dispatchTouchEvent',{type:'touchEnd',timestamp:start+offset+0.05,touchPoints:[]});
    }
  }
  await page.locator('.studio-context').waitFor();
  assert.ok(await page.locator('.studio-context button').count()>=2);
  await page.screenshot({path:join(output,'context-'+width+'.png')});
  await page.locator('.studio-context').getByText('إغلاق',{exact:true}).click();
  await page.locator('#studioProjectMenu summary').click();await page.locator('#cleanPresentation').click();
  assert.equal(await page.locator('#rail').isVisible(),false);
  await page.locator('#exitPresentation').click();assert.equal(await page.locator('#rail').isVisible(),true);
  if(width===1366){
    await page.locator('button[data-view="3d"]').click();
    await page.waitForFunction(()=>{
      const host=document.getElementById('threeHost');
      return globalThis.__mizanViewer?.built && host.style.visibility==='visible';
    },null,{polling:200,timeout:90000}).catch(async error=>{
      const state=await page.evaluate(()=>({sync:document.getElementById('studioSync').textContent,
        message:document.getElementById('threeMsg').textContent,built:!!globalThis.__mizanViewer?.built}));
      throw new Error('Model state during browser check: '+JSON.stringify(state),{cause:error});
    });
    await page.locator('[data-mode="isometric"]').click();
    assert.ok(await page.evaluate(()=>__mizanViewer.projectionCamera().isOrthographicCamera));
    await page.locator('[data-mode="exploded"]').click();
    await page.locator('.model-layers summary').click();await page.locator('[data-layer="walls"]').uncheck();
    assert.ok(await page.evaluate(()=>__mizanViewer.built.levels.every(l=>!l.parts.walls.visible)));
    await page.locator('[data-layer="walls"]').check();
    await page.locator('#modelRepresentation').selectOption('transparent');
    assert.ok(await page.evaluate(()=>__mizanViewer.inspectionMeshes.size>0 && __mizanViewer.inspectionMaterial.transparent));
    await page.locator('#modelRepresentation').selectOption('massing');
    assert.ok(await page.evaluate(()=>__mizanViewer.built.levels.every(l=>!l.parts.fixtures.visible)));
    await page.locator('#modelRepresentation').selectOption('finished');
    assert.ok(await page.evaluate(()=>!__mizanViewer.inspectionMeshes));
    await page.screenshot({path:join(output,'model.png')});
    await page.evaluate(async()=>{
      const {createDoc}=await import('./draw/doc.mjs');
      __mizanStudio.load(createDoc());
    });
    await page.waitForFunction(()=>document.getElementById('threeHost').style.visibility==='hidden');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS studio',width);
  await ctx.close();
 }
}finally{await browser.close();}
