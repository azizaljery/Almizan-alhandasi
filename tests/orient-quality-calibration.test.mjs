import test from 'node:test';
import assert from 'node:assert/strict';
import {calibrationFixtures,runCalibration} from '../scripts/orient-quality-calibration.mjs';
import {architecturalExperience} from '../dist/design-experience.mjs';
import {serialize} from '../dist/draw/doc.mjs';

const result=runCalibration();
const row=id=>result.results.find(r=>r.id===id);
test('known native geometric perturbations discriminate in every specified direction',()=>{
 assert.deepEqual(result.counts,{pairs:9,discriminates:7,expectedUnknown:2,investigate:0,unknown:0});
 assert.equal(row('functional-furnishing-removal').good,100);assert.equal(row('functional-furnishing-removal').bad,0);
 assert.equal(row('furniture-collision').bad,75,'one of four furnishing-eligible rooms loses eligibility');
 assert.equal(row('direct-guest-bedroom-door').good,0);assert.equal(row('direct-guest-bedroom-door').bad,1);
});
test('clear polygons and door routes agree with independent fixture dimensions',()=>{
 assert.equal(row('hall-clear-width').good,5.8);assert.equal(row('hall-clear-width').bad,2.8);
 assert.equal(row('hall-proportion').good,1);assert.equal(row('hall-proportion').bad,4.21);
 assert.equal(row('food-service-distance').good,4);assert.equal(row('food-service-distance').bad,8);
});
test('concave halls and absent service routes remain unknown; glass is not a daylight grade',()=>{
 for(const id of ['concave-hall-unknown','missing-service-route-unknown']){
  assert.equal(row(id).good,null);assert.equal(row(id).bad,null);assert.equal(row(id).status,'EXPECTED_UNKNOWN');
 }
 const glass=calibrationFixtures().find(p=>p.axis==='living-glass');
 const axis=architecturalExperience(glass.good).axes.find(a=>a.id==='living-glass');
 assert.equal(axis.direction,null);assert.equal(axis.objective,null);
 assert.equal(result.compositeLuxuryScore,null);assert.equal(result.independentArchitecturalReview,false);
 assert.equal(result.affectsMizanScore,false);assert.equal(result.engineeringApproval,false);
});
test('calibration is deterministic, source preserving and bound to complete native documents',()=>{
 assert.deepEqual(runCalibration(),result);
 for(const pair of calibrationFixtures()){
  const original=serialize(pair.good);architecturalExperience(pair.good);assert.equal(serialize(pair.good),original);
  const r=row(pair.id);assert.match(r.documents[0].sha256,/^[a-f0-9]{64}$/);
  if(pair.expected!=='unknown'){
   assert.notEqual(r.documents[0].sha256,r.documents[1].sha256);
   assert.notEqual(r.documents[0].geometryId,r.documents[1].geometryId);
  }
 }
});
