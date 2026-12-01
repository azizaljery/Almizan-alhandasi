// node scripts/orient-parity-report.mjs <doc.json> <output.json> [--interior]
// Extracts from the emitted DXF, SVG and rendered scene (never from the source) and reports parity per element class.
// Source data is used only for identity relations (opening -> wall) and expected level/opening heights.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const load=f=>import(pathToFileURL(path.join(root,f)));
const THREE=await load('dist/vendor/three.module.js');
const {planSheet}=await load('dist/draw/plan-sheet.mjs'),{planDxf}=await load('dist/draw/dxf-pro.mjs'),{buildBuildingScene}=await load('dist/draw/scene3d.mjs'),{buildingModel}=await load('dist/draw/building-model.mjs');
const P=await load('dist/draw/output-parity.mjs'),E=await load('dist/draw/output-elements.mjs'),{fixtureSymbol}=await load('dist/draw/plan-annot.mjs'),{isOutdoorKind}=await load('dist/draw/catalog.mjs');
import {createHash} from 'node:crypto';
const [file,out]=process.argv.slice(2),interior=process.argv.includes('--interior');
if(!file||!out)throw Error('Expected <doc.json> <output.json>');
const doc=JSON.parse(fs.readFileSync(file,'utf8')),built=buildBuildingScene(doc,THREE,{textures:interior,interior});
try{
 const dxf=Object.fromEntries(doc.levels.map(l=>[l.id,planDxf(doc,{levelId:l.id}).text])),svg=Object.fromEntries(doc.levels.map(l=>[l.id,planSheet(doc,{levelId:l.id}).svg]));
 const each=(fn,from)=>doc.levels.flatMap(l=>fn(from[l.id],l.id)),tag=rows=>rows;
 const rooms=P.compareRoomOutputs({CAD:each(P.roomsFromDxf,dxf),SVG:doc.levels.flatMap(l=>P.roomsFromSvg(svg[l.id])),rendered:P.roomsFromScene(built.group)});
 const walls={CAD:each(E.wallsFromDxf,dxf),SVG:doc.levels.flatMap(l=>E.wallsFromSvg(svg[l.id]).map(r=>({...r,level:l.id}))),rendered:E.wallsFromScene(built.group)};
 const boxes=new Map(walls.CAD.map(w=>[w.level+':'+w.id,w.box]));
 const host=(id,level)=>boxes.get(level+':'+doc.openings.find(o=>o.id===id&&o.level===level)?.wall)?.angle;
 const model=buildingModel(doc),levels=Object.fromEntries(model.levels.map(L=>[L.id,{base:L.E,top:L.E+L.H,belowGrade:.6}]));
 const op={CAD:each(E.openingsFromDxf,dxf),SVG:doc.levels.flatMap(l=>E.openingsFromSvg(svg[l.id]).map(r=>({...r,level:l.id}))),rendered:E.openingsFromScene(built.group)};
 const expected={};for(const L of model.levels)for(const seg of L.solids.segments)for(const o of seg.openings)expected[L.id+':'+o.id]=o.kind==='arch'?{measurable:false}:{base:L.E+o.z0,top:L.E+o.z0+o.h};
 const st={CAD:each(E.stairsFromDxf,dxf),SVG:doc.levels.flatMap(l=>E.stairsFromSvg(svg[l.id]).map(r=>({...r,level:l.id}))),rendered:E.stairsFromScene(built.group)};
 const fx={CAD:each(E.fixturesFromDxf,dxf),SVG:doc.levels.flatMap(l=>E.fixturesFromSvg(svg[l.id]).map(r=>({...r,level:l.id}))),rendered:E.fixturesFromScene(built.group)};
 const report={schema:'orient-output-parity/1',source:path.basename(file),interior,classes:{
  room:rooms,wall:E.compareWallOutputs(walls),wallHeight:E.checkWallHeights(walls.rendered,levels),opening:E.compareOpeningOutputs(op,{hostAngle:host}),
  openingHeight:E.checkOpeningHeights(op.rendered,expected),stair:st.CAD.length?E.compareRingOutputs(st,{kind:'stair'}):{status:'NOT_APPLICABLE',kind:'stair',reason:'no stairs in document'},fixture:E.compareFixtureOutputs(fx,{partial:new Set(doc.fixtures.filter(f=>!isOutdoorKind(f.kind)&&fixtureSymbol(f).outline===null).map(f=>(f.level??doc.levels[0].id)+':'+f.id))})},
  independence:E.checkSourceIndependence({CAD:{kind:'dxf',text:doc.levels.map(l=>dxf[l.id]).join('\n')},SVG:{kind:'svg',text:svg[doc.levels[0].id]},rendered:{kind:'scene',object:built.group}},t=>createHash('sha256').update(t).digest('hex')),
  manifest:E.checkManifestCompleteness(E.sourceManifest(doc),{room:{CAD:each(P.roomsFromDxf,dxf),SVG:doc.levels.flatMap(l=>P.roomsFromSvg(svg[l.id]).map(r=>({...r,level:r.level??l.id}))),rendered:P.roomsFromScene(built.group)},wall:walls,opening:op,stair:st,fixture:fx},{allowed:E.outdoorFixtureAllowance(doc)}),
  notEvaluated:['structural columns','roof and parapet geometry','stairwell cuts in upper floors (see output-room-parity test)','door swing direction','material/finish identity','arch opening head height (no rendered head)'],
  engineeringApproval:false};
 report.overall=[...Object.values(report.classes),report.manifest,report.independence].some(c=>c.status==='FAIL')?'DISCREPANCIES_REPORTED':Object.values(report.classes).some(c=>c.status==='UNKNOWN')?'UNKNOWN':'MATCHED_WITHIN_DECLARED_SCOPE';
 fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
 console.log(report.overall,Object.fromEntries(Object.entries(report.classes).map(([k,v])=>[k,v.status])));
}finally{built.dispose();}
