// OC4-close: تطابق CAD/2D/3D على وثيقتي flow؛ الجدران من هندسة واحدة، والفتحة المسقطة معلنة ومبلَّغ عنها لا مخفية.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {parityReport} from '../dist/draw/parity-report.mjs';
import {planSheet} from '../dist/draw/plan-sheet.mjs';
import {buildingModel} from '../dist/draw/building-model.mjs';
import {reviewDesign} from '../dist/design-review.mjs';
const doc=n=>JSON.parse(fs.readFileSync(new URL('./fixtures/'+n,import.meta.url),'utf8'));
for(const n of ['flow-court-doc.json','flow-30x20-doc.json'])test('parity '+n+': كل الفئات متطابقة ضمن النطاق المعلن',()=>{
  const r=parityReport(doc(n),{THREE,interior:true,source:n});
  assert.equal(r.overall,'MATCHED_WITHIN_DECLARED_SCOPE',JSON.stringify(Object.fromEntries(Object.entries(r.classes).map(([k,v])=>[k,v.errors||v.status]))));
  assert.equal(r.classes.wall.status,'MATCHED');assert.equal(r.classes.opening.status,'MATCHED');assert.equal(r.independence.status,'INDEPENDENT');
});
test('جدران العقد الثلاثية (w1,w2,w12,w13,w24) في SVG بطول DXF لا أطول بنصف السماكة',()=>{
  const d=doc('flow-court-doc.json'),svg=planSheet(d,{levelId:'L1'}).svg;
  const r=parityReport(d,{THREE,interior:false});assert.deepEqual(r.classes.wall.errors,[]);assert.ok(svg.includes('data-wall-id="w1"'));
});
test('الفتحة المسقطة o22: تُعلن في التقرير ولا تُرسم في 2D ويبلَّغ عنها في المراجعة',()=>{
  const d=doc('flow-court-doc.json'),r=parityReport(d,{THREE,interior:false});
  assert.deepEqual(r.declaredDropped.map(x=>x.id),['o22']);assert.equal(r.declaredDropped[0].reason,'OVERLAPS_PREVIOUS_OPENING');
  assert.ok(!planSheet(d,{levelId:'L1'}).svg.includes('data-opening-id="o22"'));
  assert.deepEqual(buildingModel(d).levels[0].solids.droppedOpenings.map(x=>x.id),['o22']);
  const f=reviewDesign(d,{}).findings.find(x=>x.id==='drawing:opening-placement');assert.equal(f.state,'violated');assert.equal(f.severity,'warning');
  const ok=reviewDesign(doc('flow-30x20-doc.json'),{}).findings.find(x=>x.id==='drawing:opening-placement');assert.equal(ok.state,'verified');
});
import {analyzeDesign,ventilationPossibility} from '../dist/sharaa-v3/relations.mjs';
test('وثيقة مولَّدة (15×25): فتحات تُزاح عن العقدة وسياج بارتفاع معلن 0.45 م تتطابق في المخرجات الثلاثة',()=>{
  const r=parityReport(doc('parity-r15-doc.json'),{THREE,interior:true});
  assert.equal(r.classes.opening.status,'MATCHED',JSON.stringify(r.classes.opening.errors));
  assert.equal(r.classes.wallHeight.status,'MATCHED',JSON.stringify(r.classes.wallHeight.errors));assert.equal(r.overall,'MATCHED_WITHIN_DECLARED_SCOPE');
});
import {checkWallHeights} from '../dist/draw/output-elements.mjs';
test('ارتفاع جدار معلن مخالف يُكشف، والسياج المنخفض لا يُحاسب على ارتفاع الدور',()=>{
  const levels={L1:{base:0,top:3.2,belowGrade:.6}},fence={id:'f',level:'L1',renderedElevation:{min:-.53,max:.45}};
  assert.deepEqual(checkWallHeights([fence],levels,{wallHeights:{'L1:f':.45}}).errors,[]);
  assert.deepEqual(checkWallHeights([fence],levels,{wallHeights:{'L1:f':.9}}).errors,['WALL_HEIGHT_MISMATCH:L1:f']);
  assert.deepEqual(checkWallHeights([fence],levels).errors,['SHORT_WALL:L1:f'],'بلا ارتفاع معلن يبقى الحد على ارتفاع الدور');
});
test('إمكانية التهوية: نسبة فتحات النوافذ والأبواب الزجاجية للغرف السكنية، بلا ادعاء أداء هوائي',()=>{
  const v=ventilationPossibility(analyzeDesign(doc('flow-court-doc.json')));
  assert.equal(v.status,'MEASURED');assert.equal(v.evaluated,7);assert.equal(v.share,1);assert.match(v.limits,/لا أداء هوائيًا/);
  const living=v.rooms.find(r=>r.type==='living');assert.deepEqual(living.glazedDoors.length>0,true,'الصالة تُهوّى عبر باب زجاجي على الحديقة الداخلية');
  const d=structuredClone(doc('flow-court-doc.json'));d.openings=d.openings.filter(o=>!['window','window2'].includes(o.kind)||o.wall!=='w10');
  const v2=ventilationPossibility(analyzeDesign(d));assert.ok(v2.share<=v.share);
  assert.equal(ventilationPossibility({rooms:[],windows:[],doors:[],byId:new Map()}).status,'NOT_APPLICABLE');
});
