import test from 'node:test';
import assert from 'node:assert/strict';
import {captureForOutputs} from '../dist/view3d-capture.mjs';
test('output navigation requests a single facade sample and leaves HQ photography explicit',async()=>{
 let options;const blob=new Blob(['photo']);
 const result=await captureForOutputs({exterior:true,frame:{contentWindow:{__facadeHQ:async opts=>{options=opts;return{blob};}}}});
 assert.deepEqual(options,{scale:1,samples:1});assert.equal(result.blob,blob);assert.equal(result.view,'facade');
});
test('a stalled optional renderer cannot prevent outputs or produce a claimed snapshot',async()=>{
 const result=await captureForOutputs({viewer:{built:true,capturePNG:()=>new Promise(()=>{})},timeoutMs:15});
 assert.deepEqual(result,{status:'timeout',blob:null});
});
test('renderer errors and missing geometry remain optional without replacing any engineering gate',async()=>{
 assert.deepEqual(await captureForOutputs({}),{status:'unavailable',blob:null});
 assert.deepEqual(await captureForOutputs({viewer:{built:true,capturePNG:async()=>{throw Error('lost WebGL');}}}),{status:'unavailable',blob:null});
 let scale;const blob=new Blob(['native']);const result=await captureForOutputs({viewer:{built:true,capturePNG:async value=>{scale=value;return blob;}}});
 assert.equal(scale,1);assert.equal(result.blob,blob);assert.equal(result.view,'model');
});

test('timing is reported through an optional recorder and never changes the result shape or breaks on a recorder error',async()=>{
 let t=0;const seen=[];const blob=new Blob(['x']);
 const ok=await captureForOutputs({viewer:{built:true,capturePNG:async()=>{t+=40;return blob;}},now:()=>t,onTiming:x=>seen.push(x)});
 assert.equal(ok.status,'captured');assert.deepEqual(Object.keys(ok).sort(),['blob','status','view']);
 assert.deepEqual(seen,[{view:'model',status:'captured',elapsedMs:40,timeoutMs:8000}]);
 const timed=await captureForOutputs({viewer:{built:true,capturePNG:()=>new Promise(()=>{})},timeoutMs:15,onTiming:x=>seen.push(x)});
 assert.equal(timed.status,'timeout');assert.equal(seen.at(-1).status,'timeout');assert.equal(seen.at(-1).timeoutMs,15);
 assert.equal((await captureForOutputs({viewer:{built:true,capturePNG:async()=>blob},onTiming:()=>{throw Error('recorder failed');}})).status,'captured');
});
