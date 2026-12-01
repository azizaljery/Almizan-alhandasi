import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {planSheet} from '../dist/draw/plan-sheet.mjs';
import {planDxf} from '../dist/draw/dxf-pro.mjs';
import {buildBuildingScene} from '../dist/draw/scene3d.mjs';
import {sampleVilla} from '../dist/draw/samples.mjs';
import {applyCommand} from '../dist/draw/doc.mjs';
import {isOutdoorKind} from '../dist/draw/catalog.mjs';
import {fixtureSymbol} from '../dist/draw/plan-annot.mjs';
import {stairsFromDxf,stairsFromSvg,stairsFromScene,fixturesFromDxf,fixturesFromSvg,fixturesFromScene,compareRingOutputs,compareFixtureOutputs} from '../dist/draw/output-elements.mjs';
const fixture=name=>JSON.parse(fs.readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8'));
// Fixtures whose plan symbol has no outline (WC: tank only) are declared partial; the rendered mesh must still cover the part.
const partialSet=doc=>new Set(doc.fixtures.filter(f=>!isOutdoorKind(f.kind)&&fixtureSymbol(f).outline===null).map(f=>(f.level??doc.levels[0].id)+':'+f.id));
const outputs=(doc,built)=>({
 stairs:{CAD:doc.levels.flatMap(l=>stairsFromDxf(planDxf(doc,{levelId:l.id}).text,l.id)),SVG:doc.levels.flatMap(l=>stairsFromSvg(planSheet(doc,{levelId:l.id}).svg).map(r=>({...r,level:l.id}))),rendered:stairsFromScene(built.group)},
 fixtures:{CAD:doc.levels.flatMap(l=>fixturesFromDxf(planDxf(doc,{levelId:l.id}).text,l.id)),SVG:doc.levels.flatMap(l=>fixturesFromSvg(planSheet(doc,{levelId:l.id}).svg).map(r=>({...r,level:l.id}))),rendered:fixturesFromScene(built.group)}});
const twoLevels=kind=>{let doc=applyCommand(sampleVilla(),{type:'add-level',name:'الدور الأول',copyFrom:'L1'}).doc;
 if(kind)doc=applyCommand(doc,{type:'add-stair',level:'L2',kind,x:3,y:2,rot:0,w:1.1,run:3.2}).doc;return doc;};
const part=(built,levelId,name)=>built.levels.find(l=>l.id===levelId).parts[name];

for(const kind of [null,'L','U'])test('stairs: DXF, SVG and rendered treads agree'+(kind?` (extra ${kind} stair on L2)`:''),()=>{
 const doc=twoLevels(kind),built=buildBuildingScene(doc,THREE,{textures:false,interior:false});
 try{
  const o=outputs(doc,built).stairs,result=compareRingOutputs(o,{kind:'stair'});
  assert.equal(result.status,'MATCHED',JSON.stringify(result.errors));assert.equal(result.elements,doc.stairs.length);assert.ok(o.rendered.every(s=>s.renderedTreadHeights.length>=3),'rendered tread heights are measured');
  const shifted=structuredClone(o.SVG);shifted[0].rings[0][0][0]+=.02;
  assert.equal(compareRingOutputs({...o,SVG:shifted},{kind:'stair'}).status,'FAIL','a 2 cm move in one output is detected');
  assert.equal(compareRingOutputs({...o,rendered:o.rendered.slice(1)},{kind:'stair'}).status,'FAIL','a missing rendered stair is detected');
  assert.notEqual(compareRingOutputs({...o,CAD:o.CAD.slice(1)},{kind:'stair'}).status,'MATCHED','a missing CAD stair is never a match');
  const mesh=part(built,doc.stairs[0].level,'stairs');mesh.position.x+=.05;
  assert.equal(compareRingOutputs({...o,rendered:stairsFromScene(built.group)},{kind:'stair'}).status,'FAIL','the actual rendered matrix is measured');
 }finally{built.dispose();}
});
for(const file of ['flow-30x20-doc.json','flow-court-doc.json'])test('fixtures: outlines agree in CAD/SVG and the rendered footprint keeps the pose: '+file,()=>{
 const doc=fixture(file),built=buildBuildingScene(doc,THREE,{textures:true,interior:true});
 try{
  const o=outputs(doc,built).fixtures,partial=partialSet(doc),cmp=(x,opt={partial})=>compareFixtureOutputs(x,opt),result=cmp(o);
  assert.equal(result.status,'MATCHED',JSON.stringify(result.errors));assert.ok(result.elements>=30);
  assert.ok(partial.size>0&&result.partialIds.length===partial.size,'every WC is evaluated as partial, none silently skipped');
  assert.equal(compareFixtureOutputs(o).status,'FAIL','without the declaration the partial footprint is not accepted as full');
  const bad=structuredClone(o);bad.SVG[0].rings[0][0][1]+=.01;assert.equal(cmp(bad).status,'FAIL','1 cm outline change in SVG');
  assert.equal(cmp({...o,CAD:o.CAD.slice(1)}).status,'FAIL','a fixture missing from CAD');
  assert.equal(cmp({...o,rendered:o.rendered.slice(1)}).status,'FAIL','a fixture missing from the rendered scene');
  const mesh=part(built,o.CAD[0].level,'fixtures');
  mesh.position.x+=.3;assert.equal(cmp({...o,rendered:fixturesFromScene(built.group)}).status,'FAIL','a 30 cm rendered translation');
  mesh.position.x-=.3;assert.equal(cmp({...o,rendered:fixturesFromScene(built.group)}).status,'MATCHED','restoring the matrix restores parity');
  mesh.scale.set(.5,.5,.5);assert.equal(cmp({...o,rendered:fixturesFromScene(built.group)}).status,'FAIL','a half-size rendered fixture');
 }finally{built.dispose();}
});
test('fixture and stair extraction fail closed without frames, ids or tolerance',()=>{
 assert.throws(()=>stairsFromSvg('<svg/>'),/FRAME/);
 assert.throws(()=>stairsFromDxf('0\nEOF\n','L1'),/ORIGIN/);
 assert.equal(compareRingOutputs({CAD:[],SVG:[]},{kind:'stair'}).status,'UNKNOWN');
 assert.throws(()=>compareRingOutputs({CAD:[],SVG:[]},{kind:'stair',tolerance:.1}),/TOLERANCE/);
 assert.equal(compareFixtureOutputs({CAD:[],SVG:[],rendered:[]}).status,'UNKNOWN');
 const svg=planSheet(fixture('flow-court-doc.json')).svg;
 assert.throws(()=>fixturesFromSvg(svg.replace('<g class="walls">','<g class="walls" transform="translate(1,0)"><g class="x">')),/./);
});

// ---------------------------------------------------------------- walls and openings
import {wallsFromDxf,wallsFromSvg,wallsFromScene,compareWallOutputs,checkWallHeights,openingsFromDxf,openingsFromSvg,openingsFromScene,compareOpeningOutputs,checkOpeningHeights} from '../dist/draw/output-elements.mjs';
import {buildingModel} from '../dist/draw/building-model.mjs';
const wallOutputs=(doc,built)=>({CAD:doc.levels.flatMap(l=>wallsFromDxf(planDxf(doc,{levelId:l.id}).text,l.id)),SVG:doc.levels.flatMap(l=>wallsFromSvg(planSheet(doc,{levelId:l.id}).svg).map(r=>({...r,level:l.id}))),rendered:wallsFromScene(built.group)});
const openingOutputs=(doc,built)=>({CAD:doc.levels.flatMap(l=>openingsFromDxf(planDxf(doc,{levelId:l.id}).text,l.id)),SVG:doc.levels.flatMap(l=>openingsFromSvg(planSheet(doc,{levelId:l.id}).svg).map(r=>({...r,level:l.id}))),rendered:openingsFromScene(built.group)});
const hostAngle=(doc,walls)=>{const boxes=new Map(walls.CAD.map(w=>[w.level+':'+w.id,w.box]));return (id,level)=>boxes.get(level+':'+doc.openings.find(o=>o.id===id&&o.level===level)?.wall)?.angle;};

test('walls and openings: flow-30x20 agrees across DXF, SVG and rendered output, and common mutations are detected',()=>{
 const doc=fixture('flow-30x20-doc.json'),built=buildBuildingScene(doc,THREE,{textures:false,interior:false});
 try{
  const w=wallOutputs(doc,built),wr=compareWallOutputs(w);
  assert.equal(wr.status,'MATCHED',JSON.stringify(wr.errors));assert.equal(wr.elements,doc.walls.length);
  const model=buildingModel(doc),levels=Object.fromEntries(model.levels.map(L=>[L.id,{base:L.E,top:L.E+L.H,belowGrade:.6}]));
  assert.equal(checkWallHeights(w.rendered,levels).status,'MATCHED');
  // mutations in exactly one output
  const thick=structuredClone(w.SVG);thick[0].box.thickness+=.02;assert.equal(compareWallOutputs({...w,SVG:thick}).status,'FAIL','wall thickness changed in the SVG');
  const moved=structuredClone(w.CAD);moved[2].box.centre[0]+=.02;assert.equal(compareWallOutputs({...w,CAD:moved}).status,'FAIL','wall moved 2 cm in the CAD');
  assert.equal(compareWallOutputs({...w,rendered:w.rendered.slice(1)}).status,'FAIL','wall missing from 3D');
  const longer=structuredClone(w.rendered);longer[0].box.length+=.3;assert.equal(compareWallOutputs({...w,rendered:longer}).status,'FAIL','rendered wall longer than plan');
  const part=built.levels[0].parts.walls;part.position.z+=.02;assert.equal(compareWallOutputs({...w,rendered:wallsFromScene(built.group)}).status,'FAIL','rendered translation across the walls');part.position.z-=.02;
  const low=structuredClone(w.rendered);low[0].renderedElevation.max-=1;assert.equal(checkWallHeights(low,levels).status,'FAIL','wall shorter than its level');
  const o=openingOutputs(doc,built),or=compareOpeningOutputs(o,{hostAngle:hostAngle(doc,w)});
  assert.equal(or.status,'MATCHED',JSON.stringify(or.errors));assert.equal(or.elements,doc.openings.length);
  const host=hostAngle(doc,w),svgShift=structuredClone(o.SVG);const wall=doc.openings[0].wall,ang=host(doc.openings[0].id,doc.openings[0].level);
  svgShift[0].points=svgShift[0].points.map(p=>[p[0]+.02*Math.cos(ang),p[1]+.02*Math.sin(ang)]);assert.equal(compareOpeningOutputs({...o,SVG:svgShift},{hostAngle:host}).status,'FAIL','opening moved 2 cm along its wall in the SVG');
  assert.equal(compareOpeningOutputs({...o,CAD:o.CAD.slice(1)},{hostAngle:host}).status,'FAIL','opening missing from the CAD');
  assert.equal(compareOpeningOutputs({...o,rendered:o.rendered.slice(1)},{hostAngle:host}).status,'FAIL','opening missing from 3D');
  const op=built.levels[0].parts.openings;op.position.x+=.05;assert.equal(compareOpeningOutputs({...o,rendered:openingsFromScene(built.group)},{hostAngle:host}).status,'FAIL','rendered openings translated 5 cm');op.position.x-=.05;
  const expected={};for(const L of model.levels)for(const seg of L.solids.segments)for(const q of seg.openings)expected[L.id+':'+q.id]=q.kind==='arch'?{measurable:false}:{base:L.E+q.z0,top:L.E+q.z0+q.h};
  const hr=checkOpeningHeights(o.rendered,expected);assert.equal(hr.status,'MATCHED',JSON.stringify(hr.errors));assert.ok(hr.notEvaluated.length>0,'archways are reported as not evaluated, not as passed');
  const wrong=structuredClone(expected);const first=Object.keys(wrong).find(k=>wrong[k].top);wrong[first].top+=.4;assert.equal(checkOpeningHeights(o.rendered,wrong).status,'FAIL','a head height that disagrees with the source');
 }finally{built.dispose();}
});
test('known output discrepancies on flow-court are reported exactly, not hidden',()=>{
 const doc=fixture('flow-court-doc.json'),built=buildBuildingScene(doc,THREE,{textures:true,interior:true});
 try{
  const w=wallOutputs(doc,built),wr=compareWallOutputs(w);
  // Where walls meet the fence w24 the SVG extends each end by half a wall thickness (0.125 m); the CAD keeps the plan length.
  assert.equal(wr.status,'FAIL');assert.deepEqual(wr.errors.filter(e=>e.startsWith('SVG:GEOMETRY')).sort(),['SVG:GEOMETRY:L1:w1','SVG:GEOMETRY:L1:w12','SVG:GEOMETRY:L1:w13','SVG:GEOMETRY:L1:w2','SVG:GEOMETRY:L1:w24']);
  assert.deepEqual(wr.errors.filter(e=>!e.startsWith('SVG:GEOMETRY')).sort(),[],'rendered walls and fence agree with the plan');
  // The source declares window o22 on w9, which the building model rejects; only the 2D sheet draws it.
  const o=openingOutputs(doc,built),or=compareOpeningOutputs(o,{hostAngle:hostAngle(doc,w)});
  assert.equal(or.status,'FAIL');assert.deepEqual(or.errors,['SVG:EXTRA:L1:o22']);
 }finally{built.dispose();}
});
