import test from 'node:test';
import assert from 'node:assert/strict';
import { groundScenario, shortlist, frameDistance } from '../dist/project-design-quality.mjs';
import { buildEnvelope } from '../dist/municipal-rules.mjs';
import { generatorFootprint } from '../dist/villa-layout.mjs';

for (const [front, left, right, rear] of [['s','w','e','n'],['n','e','w','s'],['w','n','s','e'],['e','s','n','w']]) {
  for (const side of [left, right]) test(front + '/' + side, () => {
    const land = { width: 25, length: 50, streets: [front], entries: [front] };
    land.setbackScenario = groundScenario(land, side);
    const fp = generatorFootprint(land, { ...land, entry: front, streets: { [front]: true } });
    const gaps = { w: fp.x-fp.half, s: fp.y-fp.half, e: 25-fp.x-fp.w-fp.half, n: 50-fp.y-fp.h-fp.half };
    for (const [edge, goal] of [[side,0],[front,4],[rear,2]]) assert.ok(Math.abs(gaps[edge]-goal)<0.051);
    assert.ok((fp.w+2*fp.half)*(fp.h+2*fp.half)<=25*50*.75+1e-8);
  });
}
test('side street and invalid front rejected, opposite neighbor retained', () => {
  const land = {width:25,length:50,entries:['s'],streets:['s','e']};
  assert.throws(()=>groundScenario(land,'e'));
  assert.throws(()=>groundScenario(land,'w',5));
  const original = buildEnvelope(land);
  land.setbackScenario=groundScenario(land,'w',3);
  assert.equal(buildEnvelope(land).sb.e,original.sb.e);
});
test('missing evidence, duplicates and empty signatures do not fill four slots', () => {
  const candidates=[['A',1,true],['A',9,true],['B',99,false],['',20,true]];
  const result=shortlist(candidates,{evaluate:([,score,complete])=>({pass:true,score,complete}), signature:([key])=>key});
  assert.equal(result.missing,3);
  assert.equal(result.alternatives[0].score,9);
  assert.equal(result.rejected.length,2);
});
test('portrait camera frames horizontal extent; wider screens retain vertical framing',()=>{
  assert.ok(frameDistance(10,42,.5)>frameDistance(10,42,1));
  assert.equal(frameDistance(10,42,2),frameDistance(10,42,1));
});
import { inspectSilentWall } from '../dist/project-design-quality.mjs';
test('wall-face check rejects real opening hosts and ignores a fence',()=>{
  const land={width:25,length:50,setbackScenario:{silentSide:'w'}};
  const doc={walls:[{id:'a',a:{x:.1,y:2},b:{x:.1,y:8},t:.2}],openings:[]};
  assert.equal(inspectSilentWall(doc,land).pass,true);
  doc.openings=[{id:'win',wall:'a'}];
  assert.deepEqual(inspectSilentWall(doc,land).openings,['win']);
  doc.walls[0].kind='fence';
  assert.equal(inspectSilentWall(doc,land).pass,false);
});
import { wallClearances } from '../dist/project-design-quality.mjs';
test('output measures wall faces and excludes other floors and fences',()=>{
 const wall={level:'g',a:{x:.1,y:4},b:{x:.1,y:48},t:.2};
 const doc={walls:[wall,{...wall,kind:'fence',a:{x:0,y:0}},{...wall,level:'upper',b:{x:25,y:50}}]};
 const gaps=wallClearances(doc,{width:25,length:50},"g"); assert.equal(gaps.w,0); assert.equal(gaps.s,4); assert.equal(gaps.n,2); assert.ok(Math.abs(gaps.e-24.8)<1e-8);
});
