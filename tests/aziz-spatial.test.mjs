import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectFootprint } from '../dist/aziz-spatial/footprint.mjs';
import { searchSpatial } from '../dist/aziz-spatial/search.mjs';
import { buildProgram,spatialKit,generateVillaDesigns } from '../dist/villa-layout.mjs';
const rect=(x0,y0,x1,y1)=>({x0,y0,x1,y1});
test('Measured occupied geometry distinguishes a notch, an open court, a closed court, and invalid geometry',()=>{
 const a=rect(0,0,12,4),b=rect(0,4,3,10),c=rect(9,4,12,10),d=rect(3,8,9,10);
 assert.equal(inspectFootprint([a]).shape,'compact');
 assert.equal(inspectFootprint([a,b]).shape,'L');
 assert.equal(inspectFootprint([a,b,c]).shape,'U');
 const closed=inspectFootprint([a,b,c,d]);assert.equal(closed.shape,'courtyard');assert.equal(closed.builtArea,96);
 assert.equal(inspectFootprint([a,rect(3,3,4,4)]).reason,'overlap');
 assert.equal(inspectFootprint([b,c]).reason,'disconnected');
});
const counts={bedrooms:3,baths:3,majlis:1,kitchens:1,halls:1,dining:1};
test('Spatial search accounts for bounded failure without declaring the plot infeasible',()=>{
 const program=buildProgram(counts);
 const result=searchSpatial(program,5,6,spatialKit());
 assert.deepEqual(result.candidates,[]);assert.ok(result.diagnostics.attempts>0);
 assert.equal(result.diagnostics.rejections['GEOMETRY_CONSTRAINT/envelope'].count,result.diagnostics.attempts);
 assert.ok(result.diagnostics.rejections['SEARCH_INCOMPLETE/bounded-parameter-grid']);
 assert.ok(searchSpatial(program,30,30,spatialKit(),{shape:'stepped'}).diagnostics.rejections['UNSUPPORTED_TOPOLOGY/stepped']);
});
test('Shared L and U solver preserves every requested room and never fills the remainder with the majlis',()=>{
 const program=buildProgram(counts,{areas:{majlis:33}});
 for(const shape of ['L','U']){
  const {candidates}=searchSpatial(program,30,35,spatialKit(),{shape});
  assert.ok(candidates.length);
  for(const c of candidates){
   assert.equal(c.footprint.shape,shape);
   assert.deepEqual(c.placed.map(p=>p.block.id).sort(),program.blocks.map(b=>b.id).sort());
   const m=c.placed.find(p=>p.block.men);
   assert.ok(Math.abs((m.r.x1-m.r.x0)*(m.r.y1-m.r.y0)-m.block.area)<1);
   assert.ok(c.footprint.builtArea<c.env.w*c.env.d-1);
  }
 }
});
test('Existing generation entry point keeps spatial opt-in and builds the selected documents through native gates',()=>{
 const land={width:28,length:32,streets:['s'],entries:['s'],floors:1};
 const requirements={prefs:{shape:'L'},tweaks:{engine:'legacy'}};
 const old=generateVillaDesigns({land,counts,requirements,keep:2});
 assert.equal(old.search.spatial,undefined);
 const current=generateVillaDesigns({land,counts,requirements:{...requirements,tweaks:{...requirements.tweaks,spatial:true}},keep:2});
 assert.ok(current.search.spatial.returned>0);
 assert.ok(current.designs.some(d=>d.spatialConcept==='L'));
 for(const d of current.designs) assert.ok(d.doc.walls.length && d.doc.openings.length);
});
test('A two-storey spatial alternative uses a real stair and an upper floor above the supported wing',async()=>{
 const {generateVillaTwoFloors,checkDoc}=await import('../dist/villa-layout.mjs');
 const result=generateVillaTwoFloors({land:{width:27,length:30,floors:2,entries:['s'],streets:['s']},
   counts:{bedrooms:2,majlis:2,kitchens:1,halls:2,baths:4,dining:1},requirements:{prefs:{shape:'L'},tweaks:{engine:'legacy',spatial:true}},keep:3});
 const design=result.designs.find(d=>d.spatialConcept==='L');
 assert.ok(design);
 assert.equal(design.doc.levels.length,2);
 assert.ok(design.doc.stairs.some(s=>s.level===design.doc.levels[0].id));
 assert.equal(checkDoc(design.doc).ok,true);
});
