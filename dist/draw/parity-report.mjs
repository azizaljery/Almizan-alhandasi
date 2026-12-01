// تقرير تطابق المخرجات CAD / SVG / المجسم لوثيقة واحدة: يستخرج من DXF وSVG والمشهد المبني لا من المصدر (المصدر للعلاقات والارتفاعات المتوقعة فقط).
// وحدة واحدة يستعملها سكربت التقرير وبوابة المحاور، فلا يتكرر المنطق.
import {planSheet} from './plan-sheet.mjs';
import {planDxf} from './dxf-pro.mjs';
import {buildBuildingScene} from './scene3d.mjs';
import {buildingModel} from './building-model.mjs';
import * as P from './output-parity.mjs';
import * as E from './output-elements.mjs';
import {fixtureSymbol} from './plan-annot.mjs';
import {isOutdoorKind} from './catalog.mjs';
import {stairLayout} from './stairs3d.mjs';
import {expectedRings as slabRings} from './slab-cut.mjs';
import {createHash} from 'node:crypto';
/** @param {object} doc @param {{THREE:object, interior?:boolean, source?:string}} opts */
export function parityReport(doc, {THREE, interior = true, source = 'doc'} = {}) {
 const built = buildBuildingScene(doc, THREE, {textures: interior, interior});
 // فتحات أسقطها المجسم الهندسي من المخرجات الثلاثة معًا: معلنة هنا لا مخفية، وتظهر في مراجعة التصميم كعيب وضع (drawing:opening-placement)
 const declaredDropped = buildingModel(doc).levels.flatMap(L => (L.solids.droppedOpenings || []).map(d => ({...d, level: L.id}))), droppedKeys = new Set(declaredDropped.map(d => d.level + ':' + d.id));
 try {
 const dxf=Object.fromEntries(doc.levels.map(l=>[l.id,planDxf(doc,{levelId:l.id}).text])),svg=Object.fromEntries(doc.levels.map(l=>[l.id,planSheet(doc,{levelId:l.id}).svg]));
 const each=(fn,from)=>doc.levels.flatMap(l=>fn(from[l.id],l.id)),tag=rows=>rows;
 // بئر الدرج: المجسم يقصّ فتحته من أرضية الدور الأعلى، والمسقط يرسم الغرفة كاملة؛ التوقّع للمجسم = حلقة الغرفة مطروحًا منها فتحة الدرج المعلنة (من مصدر واحد: stairLayout + slab-cut)
 const mdl=buildingModel(doc),voids=new Map();mdl.levels.forEach((L,i)=>{const lower=mdl.levels[i-1];if(!lower)return;voids.set(L.id,doc.stairs.filter(s=>s.level===lower.id).map(s=>stairLayout(s,L.E-lower.E).hole));});
 const roomExpect=(name,room)=>{if(name!=='rendered')return null;const holes=(voids.get(room.level)||[]).filter(h=>h.length);if(!holes.length)return null;
  const inside=(ring,p)=>{let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++)if((ring[i][1]>p[1])!==(ring[j][1]>p[1])&&p[0]<(ring[j][0]-ring[i][0])*(p[1]-ring[i][1])/(ring[j][1]-ring[i][1])+ring[i][0])c=!c;return c;};
  const ring=room.rings[0],mine=holes.filter(h=>inside(ring,[h.reduce((s,p)=>s+p.x,0)/h.length,h.reduce((s,p)=>s+p.y,0)/h.length]));
  return mine.length&&room.rings.length===1?slabRings(ring,mine).rings:null;};
 const rooms=P.compareRoomOutputs({CAD:each(P.roomsFromDxf,dxf),SVG:doc.levels.flatMap(l=>P.roomsFromSvg(svg[l.id])),rendered:P.roomsFromScene(built.group)},{expectedRings:roomExpect});
 const walls={CAD:each(E.wallsFromDxf,dxf),SVG:doc.levels.flatMap(l=>E.wallsFromSvg(svg[l.id]).map(r=>({...r,level:l.id}))),rendered:E.wallsFromScene(built.group)};
 const boxes=new Map(walls.CAD.map(w=>[w.level+':'+w.id,w.box]));
 const host=(id,level)=>boxes.get(level+':'+doc.openings.find(o=>o.id===id&&o.level===level)?.wall)?.angle;
 const model=buildingModel(doc),levels=Object.fromEntries(model.levels.map(L=>[L.id,{base:L.E,top:L.E+L.H,belowGrade:.6}]));
 const op={CAD:each(E.openingsFromDxf,dxf),SVG:doc.levels.flatMap(l=>E.openingsFromSvg(svg[l.id]).map(r=>({...r,level:l.id}))),rendered:E.openingsFromScene(built.group)};
 const expected={};for(const L of model.levels)for(const seg of L.solids.segments)for(const o of seg.openings)expected[L.id+':'+o.id]=o.kind==='arch'?{measurable:false}:{base:L.E+o.z0,top:L.E+o.z0+o.h};
 const st={CAD:each(E.stairsFromDxf,dxf),SVG:doc.levels.flatMap(l=>E.stairsFromSvg(svg[l.id]).map(r=>({...r,level:l.id}))),rendered:E.stairsFromScene(built.group)};
 const fx={CAD:each(E.fixturesFromDxf,dxf),SVG:doc.levels.flatMap(l=>E.fixturesFromSvg(svg[l.id]).map(r=>({...r,level:l.id}))),rendered:E.fixturesFromScene(built.group)};
 const report={schema:'orient-output-parity/1',source:source,interior,classes:{
  room:rooms,wall:E.compareWallOutputs(walls),wallHeight:E.checkWallHeights(walls.rendered,levels,{wallHeights:Object.fromEntries(doc.walls.filter(w=>Number.isFinite(w.h)).map(w=>[w.level+':'+w.id,w.h]))}),opening:E.compareOpeningOutputs(op,{hostAngle:host}),
  openingHeight:E.checkOpeningHeights(op.rendered,expected),stair:st.CAD.length?E.compareRingOutputs(st,{kind:'stair'}):{status:'NOT_APPLICABLE',kind:'stair',reason:'no stairs in document'},fixture:E.compareFixtureOutputs(fx,{partial:new Set(doc.fixtures.filter(f=>!isOutdoorKind(f.kind)&&fixtureSymbol(f).outline===null).map(f=>(f.level??doc.levels[0].id)+':'+f.id))})},
  independence:E.checkSourceIndependence({CAD:{kind:'dxf',text:doc.levels.map(l=>dxf[l.id]).join('\n')},SVG:{kind:'svg',text:svg[doc.levels[0].id]},rendered:{kind:'scene',object:built.group}},t=>createHash('sha256').update(t).digest('hex')),
  manifest:E.checkManifestCompleteness(E.sourceManifest(doc),{room:{CAD:each(P.roomsFromDxf,dxf),SVG:doc.levels.flatMap(l=>P.roomsFromSvg(svg[l.id]).map(r=>({...r,level:r.level??l.id}))),rendered:P.roomsFromScene(built.group)},wall:walls,opening:op,stair:st,fixture:fx},{allowed:(cls,output,key)=>E.outdoorFixtureAllowance(doc)(cls,output,key)||(cls==='opening'&&droppedKeys.has(key))}),
  notEvaluated:['structural columns','roof and parapet geometry','stairwell cuts in upper floors (see output-room-parity test)','door swing direction','material/finish identity','arch opening head height (no rendered head)'],
  declaredDropped,
  engineeringApproval:false};
 report.overall=[...Object.values(report.classes),report.manifest,report.independence].some(c=>c.status==='FAIL')?'DISCREPANCIES_REPORTED':Object.values(report.classes).some(c=>c.status==='UNKNOWN')?'UNKNOWN':'MATCHED_WITHIN_DECLARED_SCOPE';
  return report;
 } finally { built.dispose(); }
}
