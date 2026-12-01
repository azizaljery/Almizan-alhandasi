import test from 'node:test';
import assert from 'node:assert/strict';
import {percentileNearestRank,evaluate,compareRuns,summarize} from '../scripts/lib/perf-stats.mjs';
test('nearest-rank p95 is the sorted sample at ceil(0.95 n)-1',()=>{
 assert.equal(percentileNearestRank(Array.from({length:20},(_,i)=>i+1),.95),19);assert.equal(percentileNearestRank([5],.95),5);assert.equal(percentileNearestRank([3,1,2],.5),2);
 assert.throws(()=>percentileNearestRank([],.95),/INVALID_SAMPLE/);assert.throws(()=>percentileNearestRank([1,NaN],.95),/INVALID_SAMPLE/);assert.throws(()=>percentileNearestRank([1],0),/INVALID_SAMPLE/);
 assert.deepEqual(summarize([4,1,9]),{n:3,min:1,p50:4,p95:9,max:9});
});
test('budgets are per metric; too few samples, a unit mismatch or a missing metric never pass',()=>{
 const samples={gen:{unit:'ms',values:[1,2,3,4,5]},mem:{unit:'MB',values:[100,110]}};
 const ok=evaluate(samples,{gen:{unit:'ms',p95:10,minSamples:5}});assert.equal(ok.status,'WITHIN_BUDGET');assert.equal(ok.metrics.mem.status,'MEASURED_NO_BUDGET');
 assert.equal(evaluate(samples,{gen:{unit:'ms',p95:4,minSamples:5}}).metrics.gen.status,'OVER_BUDGET');
 assert.equal(evaluate(samples,{gen:{unit:'ms',p95:10,minSamples:6}}).metrics.gen.status,'INSUFFICIENT');
 assert.equal(evaluate(samples,{mem:{unit:'ms',p95:500,minSamples:1}}).issues[0].reason,'UNIT_MISMATCH');
 assert.equal(evaluate(samples,{threeD:{unit:'ms',p95:50,minSamples:3}}).metrics.threeD.status,'NOT_MEASURED');
 assert.equal(evaluate({x:{unit:'ms',values:[]}}).status,'REVIEW_REQUIRED');assert.equal(evaluate({x:{unit:'ms',values:[1,-2]}}).status,'REVIEW_REQUIRED');
});
test('run comparison refuses a different device profile and flags a regression beyond the declared ratio',()=>{
 const p={node:'v22',platform:'linux',arch:'x64',cpuModel:'a',cores:4};const run=(p95,profile=p)=>({profile,metrics:{gen:{unit:'ms',p95}}});
 assert.equal(compareRuns(run(100),run(105),{maxRatio:1.1}).status,'NO_REGRESSION');assert.equal(compareRuns(run(100),run(120),{maxRatio:1.1}).status,'REVIEW_REQUIRED');
 assert.equal(compareRuns(run(100),run(100,{...p,cores:8}),{maxRatio:1.1}).status,'PROFILE_MISMATCH');assert.throws(()=>compareRuns(run(1),run(1),{}),/RATIO_REQUIRED/);
});
