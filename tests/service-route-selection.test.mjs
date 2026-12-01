import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {servingRouteFails,preferServing,SERVING_NOTE} from '../dist/service-route.mjs';
const doc=n=>JSON.parse(fs.readFileSync(new URL('./fixtures/'+n,import.meta.url)));
const ok=doc('parity-r15-doc.json'),bad=doc('service-blocked-doc.json');
test('المسار الذي يعبر الصالة يُكشف، والمسار المباشر يمرّ',()=>{assert.equal(servingRouteFails(bad),true);assert.equal(servingRouteFails(ok),false);});
test('البديل غير الصالح لا يتقدّم على صالح ولا يُعرض إلا لإكمال الحد الأدنى ويُعلن',()=>{
  const A={id:'a',doc:bad,notes:[]},B={id:'b',doc:ok,notes:[]},C={id:'c',doc:ok,notes:[]};
  assert.deepEqual(preferServing([A,B,C],2).map(d=>d.id),['b','c'],'يُستبعد حين يتوفر الحد الأدنى من الصالحة');
  const r=preferServing([A,B],2);assert.deepEqual(r.map(d=>d.id),['a','b'],'يُعاد لإكمال العدد بترتيبه الأصلي');
  assert.ok(A.notes.includes(SERVING_NOTE));assert.equal(A.servingRoute,'FAIL');assert.equal(B.servingRoute,undefined);
  assert.deepEqual(preferServing([B,C],3).map(d=>d.id),['b','c'],'لا شيء يُحذف إن لم يوجد غير صالح');
});
