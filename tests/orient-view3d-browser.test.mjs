import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

test('native 3D scenes, night, independently extracted room parity and responsive tools', {timeout:180000}, async t=>{
 let chromium;try{({chromium}=await import('playwright'));}catch(e){if(process.env.MIZAN_REQUIRE_BROWSER_TESTS)throw e;return t.skip('Playwright unavailable');}
 const root=path.resolve('dist'),doc=fs.readFileSync('tests/fixtures/flow-court-doc.json','utf8');
 const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
 const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://local').pathname));try{if(!file.startsWith(root+path.sep))throw Error('outside');res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const [width,height] of [[1440,1000],[820,1180],[390,844]]) {
   const context=await browser.newContext({viewport:{width,height},hasTouch:width<900,isMobile:width<900});
   try {
    await context.route('https://**/*',route=>route.abort());
    await context.addInitScript(value=>{try{localStorage.setItem('mizan.studio.doc.v1',value);localStorage.setItem('mizan.view3d.detail.v1','lite');}catch{}},doc);
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${server.address().port}/view3d.html?model=1`);
    await page.waitForFunction(()=>globalThis.__mizanOutputParity);
    assert.equal(await page.evaluate(()=>__mizanOutputParity.status),'MATCHED',JSON.stringify(await page.evaluate(()=>__mizanOutputParity)));
    assert.equal(await page.evaluate(()=>__mizanOutputParity.rooms),19);
    assert.match(await page.textContent('#parityStatus'),/لا يشمل/);
    await page.click('[data-scene="spaces"]');assert.equal(await page.evaluate(()=>__mizanViewer.mode),'dollhouse');
    await page.click('[data-scene="massing"]');assert.equal(await page.evaluate(()=>__mizanViewer.representation),'massing');
    await page.click('[data-scene="night"]');
    assert.equal(await page.evaluate(()=>__mizanViewer.style),'night');
    assert.ok(await page.evaluate(()=>__mizanViewer.belowHorizon===true));
    assert.equal(await page.evaluate(()=>__mizanViewer.sun.intensity),0);
    await page.click('[data-scene="exterior"]');assert.equal(await page.evaluate(()=>__mizanViewer.representation),'finished');
    await page.click('#toggleModelTools');assert.equal(await page.getAttribute('#toggleModelTools','aria-expanded'),'false');
    await page.click('#toggleModelTools');assert.equal(await page.getAttribute('#toggleModelTools','aria-expanded'),'true');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${width}: horizontal overflow`);
    assert.equal(await page.evaluate(()=>localStorage.getItem('mizan.studio.doc.v1')),doc,'view modes must not alter the engineering document');
    assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.mz-review-sidebar img,.ph img')].every(im=>im.complete&&im.naturalWidth>0)),true,'brand images loaded');
    assert.deepEqual(errors,[],`${width}: browser errors`);
    if(process.env.MIZAN_EVIDENCE_DIR){fs.mkdirSync(process.env.MIZAN_EVIDENCE_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.MIZAN_EVIDENCE_DIR,`native-3d-${width}.png`),timeout:90000});}
   } finally {await context.close();}
  }
 } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
