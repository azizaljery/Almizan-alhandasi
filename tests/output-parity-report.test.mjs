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
