// The nine defects found in the Orient Completion package, each closed in the native modules and proved here.
// Every test builds its input from the real emitted outputs, then removes or corrupts one thing and expects it to be reported.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from '../dist/vendor/three.module.js';
import {planDxf} from '../dist/draw/dxf-pro.mjs';
import {planSheet} from '../dist/draw/plan-sheet.mjs';
import {buildBuildingScene} from '../dist/draw/scene3d.mjs';
import * as P from '../dist/draw/output-parity.mjs';
import * as E from '../dist/draw/output-elements.mjs';
import {searchHallRelax,approvalSignature,readApprovals} from '../dist/narrow-search.mjs';
import {compareRuns,evaluate} from '../scripts/lib/perf-stats.mjs';
const sha=t=>createHash('sha256').update(t).digest('hex');
const doc=JSON.parse(fs.readFileSync('tests/fixtures/flow-30x20-doc.json','utf8'));
function outputs(){
 const built=buildBuildingScene(doc,THREE,{textures:false,interior:false});
 const dxf=Object.fromEntries(doc.levels.map(l=>[l.id,planDxf(doc,{levelId:l.id}).text])),svg=Object.fromEntries(doc.levels.map(l=>[l.id,planSheet(doc,{levelId:l.id}).svg]));
 const each=fn=>doc.levels.flatMap(l=>fn(dxf[l.id],l.id)),sv=fn=>doc.levels.flatMap(l=>fn(svg[l.id]).map(r=>({...r,level:r.level??l.id})));
 const ex={room:{CAD:each(P.roomsFromDxf),SVG:sv(P.roomsFromSvg),rendered:P.roomsFromScene(built.group)},wall:{CAD:each(E.wallsFromDxf),SVG:sv(E.wallsFromSvg),rendered:E.wallsFromScene(built.group)},
  opening:{CAD:each(E.openingsFromDxf),SVG:sv(E.openingsFromSvg),rendered:E.openingsFromScene(built.group)},stair:{CAD:each(E.stairsFromDxf),SVG:sv(E.stairsFromSvg),rendered:E.stairsFromScene(built.group)},
  fixture:{CAD:each(E.fixturesFromDxf),SVG:sv(E.fixturesFromSvg),rendered:E.fixturesFromScene(built.group)}};
 return {built,dxf,svg,ex};
}
test('1 level id 0 is a level, not "no level"',()=>{
 const sq=[[0,0],[2,0],[2,1],[0,1]],row=level=>({id:'a',level,rings:[sq]});
 for(const level of [0,'0','L0'])assert.equal(P.compareRoomOutputs({CAD:[row(level)],SVG:[row(level)],rendered:[row(level)]}).status,'MATCHED');
 assert.equal(P.compareRoomOutputs({CAD:[row(0)],SVG:[row(1)],rendered:[row(0)]}).status,'FAIL','level 0 and level 1 are different keys');
 assert.equal(evaluate({x:{unit:'ms',values:[0,0,0]}},{x:{unit:'ms',p95:1,minSamples:3}}).metrics.x.status,'WITHIN_BUDGET','a measured 0 is a value');
});
test('2 independence is checked on the evidence: identical copies, a wrong format or a missing source are refused',()=>{
 const {built,dxf,svg}=outputs();try{
  const good={CAD:{kind:'dxf',text:dxf.L1},SVG:{kind:'svg',text:svg.L1},rendered:{kind:'scene',object:built.group}};
  assert.equal(E.checkSourceIndependence(good,sha).status,'INDEPENDENT');
  const copies=E.checkSourceIndependence({CAD:{kind:'dxf',text:dxf.L1},SVG:{kind:'svg',text:dxf.L1},rendered:{kind:'scene',object:built.group}},sha);
  assert.equal(copies.status,'FAIL');assert.ok(copies.errors.some(e=>/SVG:NOT_SVG_CONTENT/.test(e)));assert.ok(copies.errors.some(e=>/SVG:IDENTICAL_TO:CAD/.test(e)));
  assert.ok(E.checkSourceIndependence({...good,rendered:{kind:'scene',object:{}}},sha).errors.includes('rendered:NOT_A_SCENE'));
  assert.ok(E.checkSourceIndependence({CAD:good.CAD,SVG:good.SVG},sha).errors.includes('rendered:SOURCE_MISSING'));
  assert.ok(E.checkSourceIndependence({...good,SVG:{kind:'dxf',text:svg.L1}},sha).errors.some(e=>/SVG:WRONG_KIND/.test(e)),'a flag cannot rename a kind');
 }finally{built.dispose();}
});
test('3 the same ring from another start vertex, reversed, or with a redundant collinear vertex is the same ring',()=>{
 const sq=[[0,0],[2,0],[2,1],[0,1]];
 for(const other of [[[2,1],[0,1],[0,0],[2,0]],[...sq].reverse(),[[0,0],[1,0],[2,0],[2,1],[0,1]]])assert.equal(P.sameRing(sq,other,.004),true);
 assert.equal(P.sameRing(sq,[[0,0],[2,0],[2,1.01],[0,1.01]],.004),false,'a 1 cm change is not hidden by the normalisation');
});
test('4 the required elements come from the source manifest: an element absent from all three outputs is reported',()=>{
 const {built,ex}=outputs();try{
  const man=E.sourceManifest(doc),allow=E.outdoorFixtureAllowance(doc);
  assert.equal(E.checkManifestCompleteness(man,ex,{allowed:allow}).status,'MATCHED');
  const door=doc.openings.find(o=>o.kind!=='window'&&o.kind!=='arch').id,drop=cls=>Object.fromEntries(Object.entries(ex[cls]).map(([n,rows])=>[n,rows.filter(r=>r.id!==door)]));
  const mutated={...ex,opening:drop('opening')};
  assert.equal(E.compareOpeningOutputs(mutated.opening,{hostAngle:()=>undefined}).errors.some(e=>e.includes('MISSING:L1:'+door)),false,'cross-output comparison alone cannot see it');
  const r=E.checkManifestCompleteness(man,mutated,{allowed:allow});assert.equal(r.status,'FAIL');assert.deepEqual(r.missing.map(m=>m.output).sort(),['CAD','SVG','rendered']);assert.ok(r.missing.every(m=>m.key==='L1:'+door));
  const wc=doc.fixtures.find(f=>f.kind==='wc').id,noWc={...ex,fixture:Object.fromEntries(Object.entries(ex.fixture).map(([n,rows])=>[n,rows.filter(x=>x.id!==wc)]))};
  assert.equal(E.checkManifestCompleteness(man,noWc,{allowed:allow}).status,'FAIL','a WC is part of the manifest too (it has no plan outline and used to be invisible)');
  assert.ok(ex.fixture.CAD.some(x=>x.id===wc)&&ex.fixture.SVG.some(x=>x.id===wc),'WC is now traceable in CAD and SVG');
 }finally{built.dispose();}
});
test('5 a hung or slow attempt cannot hold the search: one overrun ends it, and the verification is the generator\'s own, not a flag',async()=>{
 let t=0;const calls=[];
 const r=await searchHallRelax({attemptBudgetMs:100,now:()=>t,generate:async l=>{calls.push(l);t+=500;return null;}});
 assert.deepEqual(calls,[1]);assert.equal(r.trace[0].overAttemptBudget,true);assert.equal(r.trace[1].state,'NOT_TRIED_ATTEMPT_OVERRAN');assert.equal(r.exhausted,false);
 const found=await searchHallRelax({attemptBudgetMs:100,now:()=>t,generate:async l=>{t+=500;return {ok:true};}});assert.equal(found.trace[0].overAttemptBudget,true,'a slow success is recorded as slow');
});
test('6 acceptance evidence is not a placeholder (see the evidence checker test)',async()=>{
 const {checkEvidence}=await import('../scripts/lib/evidence-check.mjs');
 assert.equal(checkEvidence({id:'x',evidence:['x']},{root:'.'}).status,'REJECTED');
});
test('7 a 9% regression passes only under a ratio the caller declared, and never under a default',()=>{
 const p={node:'v',platform:'p',arch:'a',cpuModel:'c',cores:4},run=v=>({profile:p,metrics:{m:{unit:'ms',p95:v}}});
 assert.equal(compareRuns(run(100),run(109),{maxRatio:1.10}).status,'NO_REGRESSION');assert.equal(compareRuns(run(100),run(109),{maxRatio:1.05}).status,'REVIEW_REQUIRED');
 assert.throws(()=>compareRuns(run(100),run(109)),/RATIO_REQUIRED/);
});
test('8 a bow-tie, a collapsed or a degenerate ring is an invalid boundary, never a match',()=>{
 const bow=[[0,0],[2,1],[2,0],[0,1]],line=[[0,0],[1,0],[2,0],[3,0]],two=[[0,0],[1,1]],ok=[[0,0],[2,0],[2,1],[0,1]];
 assert.equal(P.ringIssue(bow),'ZERO_AREA');assert.equal(P.ringIssue(line),'ZERO_AREA');assert.equal(P.ringIssue(two),'DEGENERATE');assert.equal(P.ringIssue(ok),null);
 const star=[[0,0],[4,0],[0,3],[4,3],[2,5]];assert.equal(P.ringIssue(star),'SELF_INTERSECTING','a bow-tie with non-zero net area is caught by the edge test');
 const r=P.compareRoomOutputs({CAD:[{id:'a',level:'L1',rings:[bow]}],SVG:[{id:'a',level:'L1',rings:[bow]}],rendered:[{id:'a',level:'L1',rings:[bow]}]});
 assert.equal(r.status,'FAIL');assert.ok(r.errors.every(e=>/INVALID_RING/.test(e)));
 const e=E.compareRingOutputs({CAD:[{id:'k',level:'L1',rings:[bow]}],SVG:[{id:'k',level:'L1',rings:[bow]}]},{kind:'stair'});assert.equal(e.status,'FAIL');
});
test('9 the order of keys never changes an approval or a signature',()=>{
 const land={width:13,length:30,floors:1,streets:['s','e'],entries:['s']},counts={bedrooms:2,majlis:1};
 const sig=approvalSignature(land,counts);
 assert.equal(sig,approvalSignature({entries:['s'],streets:['e','s'],floors:1,length:30,width:13},{majlis:1,bedrooms:2}));
 assert.deepEqual(readApprovals({signature:sig,hall:2},{land,counts}),readApprovals({hall:2,signature:sig},{land,counts}));
});
