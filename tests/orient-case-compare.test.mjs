import test from 'node:test';
import assert from 'node:assert/strict';
import {compareCaseRuns,summarizeRun,caseDigest,ENGINES} from '../scripts/lib/case-compare.mjs';
const design=(o={})=>({mandViolated:[],mandUnverified:[],allMandatoryMet:true,requestMet:true,defects:{},...o});
const run=(n,designs,extra={})=>({n,ms:5,err:n?null:{code:'VILLA_NO_FIT',message:'x'},designs,distinctSig:n,distinctMacro:n,...extra});
const row=(id,eng)=>({id,group:'g',engines:Object.fromEntries(ENGINES.map(e=>[e,eng[e]??eng.all]))});
const pack=(rows,digests={})=>({results:{rows},digests:Object.fromEntries(rows.map(r=>[r.id,digests[r.id]??'d']))});
const status=(a,b,engine='legacy')=>compareCaseRuns(a,b).rows.find(r=>r.engine===engine);
const good=run(2,[design(),design()]);

test('same solved case is SAME; a case failing in both runs stays UNRESOLVED and listed',()=>{
 const r=compareCaseRuns(pack([row('a',{all:good}),row('b',{all:run(0,[])})]),pack([row('a',{all:good}),row('b',{all:run(0,[])})]));
 assert.equal(r.rows.find(x=>x.id==='a'&&x.engine==='legacy').status,'SAME');
 assert.equal(r.rows.find(x=>x.id==='b'&&x.engine==='legacy').status,'UNRESOLVED');
 assert.equal(r.unresolvedKept.length,3,'one entry per engine, never hidden');assert.equal(r.status,'COMPARED_NO_REGRESSION');
});
test('lost and gained solutions are generation changes, reported separately from quality',()=>{
 assert.equal(status(pack([row('a',{all:good})]),pack([row('a',{all:run(0,[])})])).status,'LOST_SOLUTION');
 assert.equal(status(pack([row('a',{all:run(0,[])})]),pack([row('a',{all:good})])).status,'GAINED_SOLUTION');
 assert.equal(compareCaseRuns(pack([row('a',{all:good})]),pack([row('a',{all:run(0,[])})])).status,'REVIEW_REQUIRED');
});
test('quality regressions are detected per measured fact and never offset by a gain in another',()=>{
 const worse=run(2,[design({allMandatoryMet:false,mandViolated:['x']}),design({allMandatoryMet:false,mandViolated:['x']})],{distinctSig:9,distinctMacro:9});
 const r=status(pack([row('a',{all:good})]),pack([row('a',{all:worse})]));
 assert.equal(r.status,'REGRESSION');assert.ok(r.facts.some(f=>f.fact==='anyMandatoryMet'&&f.status==='REGRESSION'));assert.ok(r.facts.some(f=>f.fact==='distinctSig'&&f.status==='GAIN'));
 const moreDefects=run(2,[design({defects:{door:2}}),design({defects:{door:3}})]);
 assert.equal(status(pack([row('a',{all:good})]),pack([row('a',{all:moreDefects})])).facts.find(f=>f.fact==='fewestDefects').status,'REGRESSION');
});
test('unmeasured facts are UNKNOWN, not a win; review errors and missing engines do not pass',()=>{
 const unmeasured=run(2,[{reviewError:'x'},{reviewError:'x'}]);
 assert.equal(status(pack([row('a',{all:good})]),pack([row('a',{all:unmeasured})])).status,'UNKNOWN');
 assert.equal(status(pack([row('a',{all:good})]),pack([{id:'a',group:'g',engines:{}}])).status,'UNKNOWN');
 assert.equal(summarizeRun(null).state,'UNKNOWN');
});
test('different case definitions or a case present in one run only are UNMATCHED',()=>{
 assert.equal(status(pack([row('a',{all:good})],{a:'one'}),pack([row('a',{all:good})],{a:'two'})).status,'UNMATCHED');
 assert.equal(status(pack([row('a',{all:good})]),pack([])).status,'UNMATCHED');
 assert.throws(()=>compareCaseRuns(pack([row('a',{all:good}),row('a',{all:good})]),pack([row('a',{all:good})])),/DUPLICATE_CASE/);
});
test('case digests ignore key order but not content',()=>{
 assert.equal(caseDigest({a:1,b:{c:[1,2]}}),caseDigest({b:{c:[1,2]},a:1}));assert.notEqual(caseDigest({a:1}),caseDigest({a:2}));
});
