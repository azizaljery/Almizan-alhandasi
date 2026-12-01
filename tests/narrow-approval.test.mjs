import test from 'node:test';
globalThis.__mizanNoDeadline=true; // results are defined by native work units, never by machine speed
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {approvalSignature,readApprovals,areaBound,searchHallRelax,MAX_HALL_LEVEL} from '../dist/narrow-search.mjs';
import {generateInitialDesign,diagnoseFit} from '../dist/home-flow.mjs';
import {buildBrief} from '../dist/shara/brief-engine.mjs';
import {verifyRequest} from '../dist/rules.mjs';
import {fitStatement} from '../dist/fit-ladder.mjs';
import {parseDoc} from '../dist/draw/doc.mjs';
const fx=JSON.parse(fs.readFileSync('tests/fixtures/qa-cases.json','utf8'));
const caseOf=id=>{const c=fx.cases.find(x=>x.id===id),b=buildBrief(c.text,{land:c.land});return {land:c.land,counts:b.counts,requirements:b.requirements,idea:c.text,rooms:[]};};
const NARROW_OK=['n12.5x25-f2-b4m','n12.5x30-f2-b4m'];
test('an approval is bound to one land and one programme and refuses anything it was not given for',()=>{
 const a=caseOf(NARROW_OK[0]),sig=approvalSignature(a.land,a.counts);
 assert.equal(sig,approvalSignature({...a.land,streets:[...a.land.streets].reverse()},{...a.counts,zero:0}));
 assert.notEqual(sig,approvalSignature({...a.land,width:a.land.width+1},a.counts));assert.notEqual(sig,approvalSignature(a.land,{...a.counts,bedrooms:a.counts.bedrooms+1}));
 assert.deepEqual(readApprovals(null,a),{});assert.deepEqual(readApprovals({},a),{});assert.deepEqual(readApprovals({hall:3,signature:sig},a),{hall:3});
 for(const bad of [{hall:0,signature:sig},{hall:MAX_HALL_LEVEL+1,signature:sig},{hall:2.5,signature:sig},{hall:'3',signature:sig}])assert.throws(()=>readApprovals(bad,a),{code:'INVALID_APPROVAL'});
 assert.throws(()=>readApprovals({hall:3,signature:sig,rooms:0},a),{code:'INVALID_APPROVAL'},'an unknown relaxation key is never ignored');
 assert.throws(()=>readApprovals({hall:3,signature:'stale'},a),{code:'APPROVAL_STALE'});
 assert.throws(()=>readApprovals({hall:3,signature:sig},{land:{...a.land,length:a.land.length+1},counts:a.counts}),{code:'APPROVAL_STALE'});
 assert.throws(()=>readApprovals([3],a),{code:'INVALID_APPROVAL'});
});
test('the hall search tries the least relaxation first, stops at the first design, and stops starting tries after its budget',async()=>{
 const tried=[];const found=await searchHallRelax({generate:async l=>{tried.push(l);return l===3?{ok:true}:null;}});
 assert.deepEqual(tried,[1,2,3]);assert.equal(found.found.level,3);assert.deepEqual(found.trace.map(t=>t.state),['NONE','NONE','FOUND']);
 // work units, not clocks: the same candidates give the same result whatever the machine speed
 let clock=0;const a=await searchHallRelax({workUnits:2,now:()=>clock+=1000,generate:async()=>null}),b=await searchHallRelax({workUnits:2,now:()=>0,generate:async()=>null});
 assert.deepEqual(a.trace.map(x=>x.state),['NONE','NONE','NOT_TRIED_WORK_BUDGET']);assert.deepEqual(a.trace.map(x=>x.state),b.trace.map(x=>x.state));assert.equal(a.stop,'WORK_BUDGET');assert.equal(a.deterministic,true);assert.equal(a.workUnits,2);assert.equal(a.exhausted,false);
 // the wall-clock deadline is a separate, non-comparable stop reason (enabled here explicitly)
 globalThis.__mizanNoDeadline=false;let t=0;let slow;try{slow=await searchHallRelax({budgetMs:100,now:()=>t,generate:async()=>{t+=60;return null;}});}finally{globalThis.__mizanNoDeadline=true;}
 assert.equal(slow.stop,'DEADLINE');assert.equal(slow.deterministic,false);
 assert.deepEqual(slow.trace.map(x=>x.state),['NONE','NONE','NOT_TRIED_DEADLINE']);assert.equal(slow.found,null);assert.equal(slow.exhausted,false,'a budget stop is not exhaustion');
 const thrown=await searchHallRelax({generate:async()=>{throw Object.assign(Error('x'),{code:'VILLA_NO_FIT'});}});assert.equal(thrown.exhausted,true);assert.ok(thrown.trace.every(x=>x.code==='VILLA_NO_FIT'));
});
test('the area bound is a lower bound at the engine minimum sizes and never claims more than that',()=>{
 const a=caseOf('n10x22-f1-b2');
 const fits=areaBound(a.requirements,{netArea:115.2,floors:1});assert.equal(fits.status,'NOT_EXCLUDED_BY_AREA');assert.ok(fits.atMinimum<fits.atDefault);
 const exceeds=areaBound(a.requirements,{netArea:60,floors:1});assert.equal(exceeds.status,'EXCEEDS_AT_ENGINE_MINIMUM');assert.match(exceeds.note,/لا حدّ نظامي/);
 assert.equal(areaBound({counts:{}},{netArea:0,floors:1}).status,'UNKNOWN');
});
// A synthetic land (not in qa-cases). The default path reaches a design only by shrinking default sizes (fit ladder); with the client's
// approval the hall limit is relaxed instead and every size stays as designed. Neither result changes a client-asked requirement.
const synthetic=()=>{const text='غرفتين نوم ومجلس رجال ومطبخ وصالة',land={width:13,length:30,floors:1,floorsExplicit:true,streets:['s'],entries:['s']},b=buildBrief(text,{land});return {land,counts:b.counts,requirements:b.requirements,idea:text,rooms:[]};};
test('13x30 one floor: the hall limit is relaxed only after the client approves it, and the ladder keeps its own behaviour otherwise',{timeout:180000},async()=>{
 const a=synthetic();
 const plain=await generateInitialDesign({...a});assert.equal(plain.fit?.hallRelax,undefined,'the default path never relaxes the hall on its own');assert.ok(plain.fit.applied.length>0,'it reached a design by shrinking default sizes');
 const d=await diagnoseFit({land:a.land,counts:a.counts,requirements:a.requirements});
 const hall=d.options.find(o=>o.kind==='hall');assert.ok(hall?.ok,'hall option found in isolation');assert.equal(hall.requiresApproval,true);assert.equal(hall.level,5);
 assert.deepEqual(hall.counts,a.counts,'counts untouched');assert.equal(hall.hallRelax.withinApplied,true);assert.equal(d.facts.hallSearch.at(-1).state,'FOUND');
 await assert.rejects(generateInitialDesign({...a,approvedRelaxations:{hall:hall.level,signature:'stale'}}),{code:'APPROVAL_STALE'});
 await assert.rejects(generateInitialDesign({...a,approvedRelaxations:{hall:hall.level,signature:hall.signature,rooms:1}}),{code:'INVALID_APPROVAL'});
 await assert.rejects(generateInitialDesign({...a,land:{...a.land,length:31},approvedRelaxations:{hall:hall.level,signature:hall.signature}}),{code:'APPROVAL_STALE'},'a changed land makes the approval stale');
 const out=await generateInitialDesign({...a,approvedRelaxations:{hall:hall.level,signature:hall.signature}});
 assert.equal(out.fit.hallRelax.approved,true);assert.equal(out.fit.hallRelax.withinApplied,true);assert.deepEqual(out.fit.applied,[],'no room was dropped or shrunk');
 assert.ok(verifyRequest(out.doc,a.requirements,{entry:'s'}).every(x=>x.ok!==false),'every stated requirement verified on the emitted design');assert.match(out.notes[0],/باعتمادك/);
 const doc=typeof out.doc==='string'?parseDoc(out.doc):out.doc,st=fitStatement(doc,a.requirements,{land:a.land,fit:out.fit});
 assert.ok(st.items.some(i=>i.id==='F-hall-relax'&&i.approved===true&&/اعتمدتَ/.test(i.why)&&/بدل المعتاد/.test(i.text)),'the statement lists the approved relaxation');
 const again=await generateInitialDesign({...a});assert.equal(again.fit?.hallRelax,undefined,'the relaxation does not leak into the next unapproved call');assert.deepEqual(again.fit.applied.map(x=>x.id),plain.fit.applied.map(x=>x.id));
});
for(const id of NARROW_OK)test(`${id}: the level-5 design measures beyond the applied limit, so it is not offered and not delivered even if approved`,{timeout:180000},async()=>{
 const a=caseOf(id);
 await assert.rejects(generateInitialDesign({...a}),{code:'FIT_IMPOSSIBLE'});
 const d=await diagnoseFit({land:a.land,counts:a.counts,requirements:a.requirements}),hall=d.options.find(o=>o.kind==='hall');
 assert.equal(hall.ok,false);const last=d.facts.hallSearch.at(-1);assert.equal(last.code,'HALL_EXCEEDS_APPLIED_LIMIT');assert.ok(last.measured.ratio>last.measured.appliedRatio+.01,JSON.stringify(last));
 await assert.rejects(generateInitialDesign({...a,approvedRelaxations:{hall:5,signature:approvalSignature(a.land,a.counts)}}),{code:'HALL_EXCEEDS_APPLIED_LIMIT'});
 await assert.rejects(generateInitialDesign({...a}),{code:'FIT_IMPOSSIBLE'},'and nothing leaked');
});
test('where the search finds nothing it says so with numbers and offers no relaxed design',{timeout:120000},async()=>{
 const a=caseOf('n10x22-f1-b2'),d=await diagnoseFit({land:a.land,counts:a.counts,requirements:a.requirements});
 const hall=d.options.find(o=>o.kind==='hall');assert.equal(hall.ok,false);assert.equal(d.facts.hallSearch.length,MAX_HALL_LEVEL);assert.ok(d.facts.hallSearch.every(t=>t.state==='NONE'));
 assert.ok(['NOT_EXCLUDED_BY_AREA','EXCEEDS_AT_ENGINE_MINIMUM'].includes(d.facts.areaBound.status));assert.ok(d.facts.areaBound.available>0);
 // Approval-gated options exist only when a real generation verified them: the hall search found nothing, so no hall option is offered;
 // the isolated proposal is the one verified option, it relaxes only what it names, and it is bound to this land and programme.
 const gated=d.options.filter(o=>o.ok&&o.requiresApproval);assert.ok(gated.every(o=>o.kind==='proposal'),'only the verified proposal is offered');
 for(const o of gated){assert.equal(o.signature,approvalSignature(a.land,a.counts));assert.ok(o.relaxedAsked.length>0||o.floorsChanged,'it names what it relaxes');}
 await assert.rejects(generateInitialDesign({...a}),{code:'FIT_IMPOSSIBLE'});
});
