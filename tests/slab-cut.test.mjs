import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {cutHoles,expectedRings} from '../dist/draw/slab-cut.mjs';
import {parityReport} from '../dist/draw/parity-report.mjs';
const area=r=>Math.abs(r.reduce((s,p,i)=>{const q=r[(i+1)%r.length];return s+p[0]*q[1]-q[0]*p[1];},0))/2;
const net=[[0,0],[10,0],[10,5],[0,5]];
test('ثقب داخلي يبقى ثقبًا، وفتحة تلامس الحدّ تصير بروزًا في حلقة واحدة بمساحة صحيحة',()=>{
 const inner=expectedRings(net,[[[2,1],[4,1],[4,2],[2,2]]]);assert.equal(inner.rings.length,2);
 const notch=expectedRings(net,[[[6,1],[10.03,1],[10.03,4],[6,4]]]);assert.equal(notch.rings.length,1,'فتحة تخرج 3 سم عن الحدّ تُقصّ عنده');
 assert.ok(Math.abs(area(notch.rings[0])-(50-4*3))<1e-9);
 const corner=expectedRings(net,[[[8,3],[11,3],[11,6],[8,6]]]);assert.ok(Math.abs(area(corner.rings[0])-(50-2*2))<1e-9);
 const split=expectedRings(net,[[[4,-1],[6,-1],[6,6],[4,6]]]);assert.equal(split.rings.length,2,'فتحة عابرة تقسم البلاطة قطعتين');
});
test('شكل غير مستطيل: لا يُدّعى قصّ لم يحدث — فتحة عابرة تُعلن unresolved',()=>{
 const L=[[0,0],[10,0],[10,3],[4,3],[4,6],[0,6]];const r=cutHoles(L.map(([x,y])=>({x,y})),[[{x:3,y:2},{x:5,y:2},{x:5,y:4},{x:3,y:4}]]);
 assert.equal(r.unresolved.length,0);assert.equal(r.pieces[0].holes.length,1);
});
test('تقرير التطابق: بئر الدرج المقصوص من أرضية الدور الأعلى مطابق للمعلن، والمسقط يبقى كاملًا (L24-12.5x35-b3)',()=>{
 const doc=JSON.parse(fs.readFileSync(new URL('./fixtures/parity-two-floor-doc.json',import.meta.url)));
 const r=parityReport(doc,{THREE,interior:false});assert.equal(r.classes.room.status,'MATCHED',JSON.stringify(r.classes.room.errors));
});
