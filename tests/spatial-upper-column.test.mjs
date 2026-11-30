import test from 'node:test';
import assert from 'node:assert/strict';
import {upperWings} from '../dist/aziz-spatial/search.mjs';
import {buildProgram,spatialKit,generateVillaTwoFloors,checkDoc,clearVillaPools} from '../dist/villa-layout.mjs';
import {buildBrief} from '../dist/shara/brief-engine.mjs';
import {architecturalCritic} from '../dist/sharaa-v3/design-quality.mjs';
import {reviewDesign} from '../dist/design-review.mjs';
import {scorePlan} from '../dist/plan-score.mjs';

test('three en-suite rooms use the deep supported L arm with their original core',()=>{
 const p=buildProgram({bedrooms:3,baths:3},{counts:{bedrooms:3,baths:3},prefs:{allEnsuite:true}});
 p.blocks=p.blocks.filter(b=>b.kind==='suite');
 Object.assign(p,{hallArea:24,upperLounge:true,hall:true,guestWc:0,entry:'s'});
 const ground={env:{w:9.2,d:24},axis:'transverse',footprint:{void:{x0:6,x1:9.2,y0:9,y1:24}},
   circ:[{id:'hall',r:{x0:0,x1:4,y0:2.8,y1:7.2}}]};
 const stair={x0:.1,x1:2.7,y0:3.1,y1:7.1};
 const candidates=upperWings(p,ground,spatialKit(),stair,20);
 assert.ok(candidates.length,'a deep arm must not be discarded because a horizontal row cannot fit');
 for(const c of candidates){
  assert.deepEqual(c.placed.map(x=>x.block.id).sort(),p.blocks.map(x=>x.id).sort());
  assert.deepEqual(c.stairRect,stair);
  for(const r of [...c.placed,...c.circ].map(x=>x.r)) {
   assert.ok(r.x0>=0 && r.y0>=0 && r.x1<=9.201 && r.y1<=24.001);
   assert.ok(r.x1<=6.001 || r.y1<=9.001,'no upper room or route crosses the open void');
  }
 }
});

for(const width of [13.5,15.5])test(`native ${width} × 30 m four-bedroom villa materializes a checked L with proportionate rooms`,()=>{
 clearVillaPools();
 const land={width,length:30,floors:2,streets:['s'],entries:['s']};
 const b=buildBrief('فيلا دورين 4 غرف نوم ومجلس رجال ومطبخ وصالة',{land});
 const req={...b.requirements,prefs:{...b.requirements.prefs,shape:'L'},tweaks:{...b.requirements.tweaks,spatial:true,engine:'legacy'}};
 const result=generateVillaTwoFloors({land,counts:b.counts,requirements:req,keep:3});
 const design=result.designs.find(d=>d.spatialConcept==='L');
 assert.ok(design,'the public native entry point must produce the irregular alternative');
 assert.equal(checkDoc(design.doc).ok,true);
 assert.equal(design.doc.levels.length,2);assert.equal(design.doc.stairs.length,1);
 assert.equal(design.doc.labels.filter(l=>['bedroom','master'].includes(l.type)).length,4);
 assert.equal(architecturalCritic(design.doc).summary.review,0);
 assert.ok(scorePlan(design.doc).total>=68);
 const report=reviewDesign(design.doc,{land,requirements:req,entry:'s'});
 assert.deepEqual(report.findings.filter(f=>f.severity==='mandatory'&&f.state==='violated'),[]);
});
