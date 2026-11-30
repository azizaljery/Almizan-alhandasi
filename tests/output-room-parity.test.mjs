import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {planSheet} from '../dist/draw/plan-sheet.mjs';
import {planDxf} from '../dist/draw/dxf-pro.mjs';
import {buildBuildingScene} from '../dist/draw/scene3d.mjs';
import {roomsFromDxf,roomsFromSvg,roomsFromScene,compareRoomOutputs} from '../dist/draw/output-parity.mjs';
import {sampleVilla} from '../dist/draw/samples.mjs';
import {applyCommand} from '../dist/draw/doc.mjs';
const fixture=name=>JSON.parse(fs.readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8'));
for(const file of ['flow-30x20-doc.json','flow-court-doc.json'])test('independent DXF/SVG/rendered-triangle room boundaries: '+file,()=>{
 const doc=fixture(file),built=buildBuildingScene(doc,THREE,{textures:false,interior:false});
 try {
  const CAD=doc.levels.flatMap(level=>roomsFromDxf(planDxf(doc,{levelId:level.id}).text,level.id));
  const SVG=doc.levels.flatMap(level=>roomsFromSvg(planSheet(doc,{levelId:level.id}).svg));
  const rendered=roomsFromScene(built.group),result=compareRoomOutputs({CAD,SVG,rendered});
  assert.equal(result.status,'MATCHED',JSON.stringify(result.errors));assert.ok(result.rooms>8);
  assert.equal(result.wallOpeningParity,'NOT_EVALUATED');assert.equal(result.engineeringApproval,false);
  const altered=structuredClone(SVG);altered[0].rings[0][0][0]+=.05;
  assert.equal(compareRoomOutputs({CAD,SVG:altered,rendered}).status,'FAIL','same IDs cannot hide changed geometry');
  const first=built.rooms.values().next().value;first.floor.position.x=.05;
  assert.equal(compareRoomOutputs({CAD,SVG,rendered:roomsFromScene(built.group)}).status,'FAIL','actual rendered translation is measured');
  first.floor.position.x=0;
  assert.equal(compareRoomOutputs({CAD,SVG,rendered:rendered.slice(1)}).status,'FAIL','missing output cannot pass');
 } finally {built.dispose();}
});
test('missing extraction frames, missing geometry and unsupported tolerances fail closed',()=>{
 assert.throws(()=>roomsFromSvg('<svg/>'),/FRAME/);
 const svg=planSheet(fixture('flow-court-doc.json')).svg;
 assert.throws(()=>roomsFromSvg(svg.replace('<g class="floors">','<g class="floors" transform="translate(20,0)">')),/TRANSFORM/);
 assert.throws(()=>roomsFromDxf('0\nEOF\n','L1'),/ORIGIN/);
 assert.equal(compareRoomOutputs({CAD:[],SVG:[]}).status,'UNKNOWN');
 assert.throws(()=>compareRoomOutputs({CAD:[],SVG:[]},{tolerance:.1}),/TOLERANCE/);
});
test('a real stairwell cut in two levels remains a reported output discrepancy',()=>{
 const doc=applyCommand(sampleVilla(),{type:'add-level',name:'الدور الأول',copyFrom:'L1'}).doc;
 const built=buildBuildingScene(doc,THREE,{textures:false,interior:false});
 try {
  assert.ok(built.levels[0].stairs[0].layout.hole.length>=4);
  const CAD=doc.levels.flatMap(level=>roomsFromDxf(planDxf(doc,{levelId:level.id}).text,level.id));
  const SVG=doc.levels.flatMap(level=>roomsFromSvg(planSheet(doc,{levelId:level.id}).svg));
  const rendered=roomsFromScene(built.group),result=compareRoomOutputs({CAD,SVG,rendered});
  assert.equal(result.status,'FAIL','the 3D stairwell hole must not be silently ignored');
  assert.equal(result.verticalParity,'NOT_EVALUATED');
  assert.ok(rendered.some(r=>r.renderedElevation.min>3),'second-level vertices have measured elevations');
 }finally{built.dispose();}
});
