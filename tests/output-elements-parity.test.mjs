import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {planSheet} from '../dist/draw/plan-sheet.mjs';
import {planDxf} from '../dist/draw/dxf-pro.mjs';
import {buildBuildingScene} from '../dist/draw/scene3d.mjs';
import {sampleVilla} from '../dist/draw/samples.mjs';
import {applyCommand} from '../dist/draw/doc.mjs';
import {stairsFromDxf,stairsFromSvg,stairsFromScene,fixturesFromDxf,fixturesFromSvg,fixturesFromScene,compareRingOutputs,compareFixtureOutputs} from '../dist/draw/output-elements.mjs';
const fixture=name=>JSON.parse(fs.readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8'));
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
  const o=outputs(doc,built).fixtures,result=compareFixtureOutputs(o);
  assert.equal(result.status,'MATCHED',JSON.stringify(result.errors));assert.ok(result.elements>=30);
  const bad=structuredClone(o);bad.SVG[0].rings[0][0][1]+=.01;assert.equal(compareFixtureOutputs(bad).status,'FAIL','1 cm outline change in SVG');
  assert.equal(compareFixtureOutputs({...o,CAD:o.CAD.slice(1)}).status,'FAIL','a fixture missing from CAD');
  assert.equal(compareFixtureOutputs({...o,rendered:o.rendered.slice(1)}).status,'FAIL','a fixture missing from the rendered scene');
  const mesh=part(built,o.CAD[0].level,'fixtures');
  mesh.position.x+=.3;assert.equal(compareFixtureOutputs({...o,rendered:fixturesFromScene(built.group)}).status,'FAIL','a 30 cm rendered translation');
  mesh.position.x-=.3;assert.equal(compareFixtureOutputs({...o,rendered:fixturesFromScene(built.group)}).status,'MATCHED','restoring the matrix restores parity');
  mesh.scale.set(.5,.5,.5);assert.equal(compareFixtureOutputs({...o,rendered:fixturesFromScene(built.group)}).status,'FAIL','a half-size rendered fixture');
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
