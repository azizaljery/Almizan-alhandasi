import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import * as D from '../dist/draw/doc.mjs';
import {parityReport} from '../dist/draw/parity-report.mjs';
import {buildingModel} from '../dist/draw/building-model.mjs';
// جلسة المرسم الأصلية: أوامر doc.mjs الفعلية + createHistory + serialize/parseDoc. لا يُعاد توليد المستند: يُعدَّل ثم تُقارَن المخرجات الثلاثة بعد كل انتقال.
const load=n=>D.parseDoc(fs.readFileSync(new URL('./fixtures/'+n,import.meta.url),'utf8'));
const rep=d=>parityReport(d,{THREE,interior:true});
function session(file){
  const doc0=load(file),L=doc0.levels[0].id,len=w=>Math.hypot(w.b.x-w.a.x,w.b.y-w.a.y);
  const free=doc0.walls.find(w=>w.level===L&&len(w)>3.5&&!doc0.openings.some(o=>o.wall===w.id)&&w.kind!=='fence');
  const win=doc0.openings.find(o=>o.level===L&&o.kind==='window'),fx=doc0.fixtures.find(f=>f.level===L);
  const door=doc0.openings.find(o=>o.level===L&&o.kind==='door');
  const steps=[
    ['تحريك قطعة أثاث',d=>D.applyCommand(d,{type:'update',id:fx.id,patch:{x:fx.x+.1}}).doc],
    ['تحريك نافذة',d=>D.applyCommand(d,{type:'update',id:win.id,patch:{at:win.at-.2}}).doc],
    ['إضافة باب على جدار حر',d=>D.applyCommand(d,{type:'add-opening',wall:free.id,kind:'door',at:len(free)/2}).doc],
    ['قلب تأرجح باب',d=>D.applyCommand(d,{type:'flip-opening',id:door.id}).doc],
    ['تقسيم جدار حر',d=>D.applyCommand(d,{type:'split-wall',id:free.id,at:{x:free.a.x+(free.b.x-free.a.x)*.25,y:free.a.y+(free.b.y-free.a.y)*.25}}).doc],
    ['إضافة أريكة',d=>D.applyCommand(d,{type:'add-fixture',level:L,kind:'sofa-3',x:fx.x,y:fx.y+2,rot:0}).doc],
    ['حذف النافذة',d=>D.applyCommand(d,{type:'delete',ids:[win.id]}).doc],
  ];
  return {doc0,steps};
}
for(const file of ['parity-two-floor-doc.json','parity-r15-doc.json']) test(`المرسم ${file}: تعديل يدوي ثم Undo/Redo وحفظ وإعادة فتح — المخرجات الثلاثة متطابقة بعد كل انتقال`,()=>{
  const {doc0,steps}=session(file),h=D.createHistory(doc0),revs=[D.drawingRevision(doc0)];
  assert.equal(rep(doc0).overall,'MATCHED_WITHIN_DECLARED_SCOPE');
  for(const [label,f] of steps){
    h.commit(f(h.doc),label);const r=rep(h.doc);
    assert.equal(r.overall,'MATCHED_WITHIN_DECLARED_SCOPE',label+' '+JSON.stringify(Object.values(r.classes).flatMap(c=>c.errors||[]).slice(0,3)));
    assert.equal(D.validateDoc(h.doc).filter(i=>i.severity==='error').length,0,label);
    revs.push(D.drawingRevision(h.doc));
  }
  const fin=D.drawingRevision(h.doc),reopened=D.parseDoc(D.serialize(h.doc));
  assert.equal(D.drawingRevision(reopened),fin,'حفظ/فتح بلا تغيير');assert.equal(rep(reopened).overall,'MATCHED_WITHIN_DECLARED_SCOPE');
  for(let i=steps.length-1;i>=0;i--){h.undo();assert.equal(D.drawingRevision(h.doc),revs[i],'Undo إلى الحالة '+i);}
  assert.equal(rep(h.doc).overall,'MATCHED_WITHIN_DECLARED_SCOPE');
  for(let i=1;i<=steps.length;i++){h.redo();assert.equal(D.drawingRevision(h.doc),revs[i],'Redo إلى الحالة '+i);}
  assert.equal(rep(h.doc).overall,'MATCHED_WITHIN_DECLARED_SCOPE');
});
test('المرسم: فتحة يضعها المستخدم عبر عقدة تُزاح في المخرجات الثلاثة معًا ويُعلن الفرق عن المصدر لا يُخفى',()=>{
  const d0=load('opening-straddle-doc.json'),m0=buildingModel(d0).levels.flatMap(l=>l.solids.openings.filter(o=>o.adjusted).map(o=>o.id));
  assert.deepEqual(m0,['o19']);const r=rep(d0);assert.equal(r.overall,'MATCHED_WITHIN_DECLARED_SCOPE','المخرجات متفقة على الموضع المعدَّل');
});
