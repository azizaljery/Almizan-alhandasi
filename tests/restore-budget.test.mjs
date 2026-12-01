import test from 'node:test';import assert from 'node:assert/strict';
import {climb,RESTORE_SAFETY_CAP_MS} from '../dist/fit-ladder.mjs';
// مهلة الردّ: النتيجة تُحدَّد بوحدات العمل لا بساعة الجهاز؛ والساعة سقف أمان معلن، والإلغاء فوري.
const req=()=>({counts:{bedrooms:4,majlis:1,baths:3,kitchens:1,halls:1,dining:1},prefs:{floors:1},sources:{bedroom:'custom',dining:'custom',majlis_men:'custom'}});
const land={width:15,length:25,entries:['s'],streets:['s'],floors:1,floorsExplicit:true};
// يقبل أي طلب بلا "dining"، ويقبل التجارب الاستكشافية (probe) إذا بقي الطلب سليمًا؛ فتُستعاد الدرجات الأخرى جميعًا
const attempt=async r=>r.counts.dining===0&&r.counts.bedrooms<=3?{}:null;
test('سرعة الجهاز لا تغيّر نتيجة الردّ: ساعة بطيئة جدًا (200ms لكل قراءة) تعطي ما تعطيه الساعة السريعة',async()=>{
  const fast=await climb(req(),land,attempt,{now:()=>0});
  let t=0;const slow=await climb(req(),land,attempt,{now:()=>(t+=200)});
  assert.deepEqual(slow.applied.map(s=>s.id),fast.applied.map(s=>s.id));
  assert.equal(fast.restore.stop,'COMPLETE');assert.equal(slow.restore.stop,'COMPLETE');
  assert.ok(RESTORE_SAFETY_CAP_MS>=10000);
});
test('سقف الأمان الزمني يُعلن عند وقوعه ولا يُخفى (DEADLINE)، وميزانية العمل تُعلن (WORK_BUDGET)',async()=>{
  let t=0;const capped=await climb(req(),land,attempt,{budgetMs:300,now:()=>(t+=200)});
  assert.equal(capped.restore.stop,'DEADLINE');assert.ok(capped.restore.attempts<capped.restore.planned);
  const limited=await climb(req(),land,attempt,{workUnits:1});
  assert.equal(limited.restore.stop,'WORK_BUDGET');assert.equal(limited.restore.attempts,1);
});
test('الإلغاء (AbortSignal) يوقف الردّ فورًا ويُبقي التصميم السليم الذي وُجد',async()=>{
  const ac=new AbortController();let calls=0;
  const r=await climb(req(),land,async q=>{calls++;if(calls>=2)ac.abort();return q.counts.dining===0&&q.counts.bedrooms<=3?{}:null;},{signal:ac.signal});
  assert.equal(r.restore.stop,'CANCELLED');assert.ok(r.out,'التصميم السليم يبقى');
});
