import test from 'node:test';
import assert from 'node:assert/strict';
import { refinementRegression } from '../dist/intelligence/refinement-regression.mjs';
const note=(area,id,status='PASS')=>({area,id,status});
const assessment=notes=>({critic:{notes},coverage:{geometryId:JSON.stringify(notes)}});
const baseline=[note('proportion','living'),note('proportion','bedroom','REVIEW_REQUIRED'),
  note('hospitality','guest'),note('furniture','bed')];
test('a gain in one room cannot conceal damage to a previously passing room',()=>{
  const after=structuredClone(baseline); after[0].status='REVIEW_REQUIRED';after[1].status='PASS';
  const result=refinementRegression(assessment(baseline),assessment(after),'same-brief');
  assert.equal(result.accepted,false);assert.deepEqual(result.lostChecks,['proportion|living']);
});
test('unmeasured or missing critic evidence cannot approve a refinement',()=>{
  for(const notes of [baseline.slice(1),baseline.map(n=>({...n,status:'NOT_EVALUATED'})),[]])
    assert.equal(refinementRegression(assessment(baseline),assessment(notes),'same-brief').accepted,false);
});
test('a measured gain with other checks preserved passes the regression guard',()=>{
  const after=baseline.map(n=>({...n,status:'PASS'}));
  assert.equal(refinementRegression(assessment(baseline),assessment(after),'same-brief').accepted,true);
});
test('dropping a mandatory finding or losing its measurement cannot improve coverage',()=>{
 const before=assessment(baseline),after=assessment(baseline);
 before.coverage.checks=[{id:'closure',status:'FAIL'}];
 for(const checks of [[],[{id:'closure',status:'UNKNOWN'}]]) {
  after.coverage.checks=checks;
  const result=refinementRegression(before,after,'same-brief');
  assert.equal(result.accepted,false);assert.deepEqual(result.lostMandatory,['closure']);
 }
});
