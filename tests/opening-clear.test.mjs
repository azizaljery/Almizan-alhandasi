import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {clearOpeningPositions} from '../dist/draw/opening-clear.mjs';
import {buildingModel} from '../dist/draw/building-model.mjs';
import {parityReport} from '../dist/draw/parity-report.mjs';
const load=()=>JSON.parse(fs.readFileSync(new URL('./fixtures/opening-straddle-doc.json',import.meta.url)));
const adjusted=d=>buildingModel(d).levels.flatMap(L=>L.solids.openings.filter(o=>o.adjusted).map(o=>L.id+':'+o.id));
test('فتحة تقطع عقدة جدار: يُكتب موضعها المعدَّل في المصدر دون مساس بالعرض والارتفاع والجدار',()=>{
  const d=load(),before=adjusted(d);assert.deepEqual(before,['L1:o19']);
  const o=d.openings.find(x=>x.id==='o19'),keep={w:o.w,h:o.h,wall:o.wall,sill:o.sill,kind:o.kind},at0=o.at;
  assert.equal(clearOpeningPositions(d),1);
  assert.notEqual(o.at,at0);assert.deepEqual({w:o.w,h:o.h,wall:o.wall,sill:o.sill,kind:o.kind},keep);
  assert.deepEqual(adjusted(d),[]);
  assert.equal(parityReport(d,{THREE,interior:true}).overall,'MATCHED_WITHIN_DECLARED_SCOPE');
  assert.equal(clearOpeningPositions(d),0,'تشغيل ثانٍ لا يغيّر شيئًا');
});
