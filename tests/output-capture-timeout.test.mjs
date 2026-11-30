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
