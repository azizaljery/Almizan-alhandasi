import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleVilla} from '../dist/draw/samples.mjs';
import {architecturalExperience,compareArchitecturalExperience} from '../dist/design-experience.mjs';
import {rankPreferenceCandidates} from '../dist/preference-evidence.mjs';

test('native architectural comparison detects furniture removal without changing Mizan weights or choosing for the client',()=>{
 const good=sampleVilla(),bare=structuredClone(good);bare.fixtures=[];
 const before=JSON.stringify(good),profile=architecturalExperience(good),empty=architecturalExperience(bare);
 const axis=(p,id)=>p.axes.find(a=>a.id===id);
 assert.equal(axis(profile,'furnishing').value,100);
 assert.equal(axis(empty,'furnishing').value,0);
 assert.notEqual(profile.geometryId,empty.geometryId);
 assert.equal(axis(profile,'living-glass').direction,null,'more glass is not automatically superior');
 assert.equal(axis(profile,'service-route').value,null,'missing route stays unmeasured');
 const result=compareArchitecturalExperience([bare,good],0);
 assert.equal(result.selectedIndex,0);assert.deepEqual(result.pareto,[1]);
 assert.equal(result.engineeringApproval,false);assert.equal(profile.affectsMizanScore,false);
 assert.equal(JSON.stringify(good),before);
});

test('Pareto comparison cannot win by dropping a measured preference axis or submetric',()=>{
 const metric=(id,value)=>({id,status:'ESTIMATE',objective:value,direction:'minimize'});
 const full={candidateId:'full',evaluations:[metric('route',8),metric('width',2)]};
 const missing={candidateId:'missing',evaluations:[metric('route',7)]};
 assert.equal(rankPreferenceCandidates([full,missing],'full').selectedCandidateId,'full');
 const row=metrics=>({id:'movement',status:'ESTIMATE',objective:1,direction:'minimize',data:{preferenceMetrics:metrics.map(([name,value])=>({name,value,direction:'minimize'}))}});
 const base={candidateId:'base',evaluations:[row([['route',8],['area',30]])]};
 const partial={candidateId:'partial',evaluations:[row([['route',7]])]};
 assert.equal(rankPreferenceCandidates([base,partial],'base').selectedCandidateId,'base');
});

test('Pareto requires finite and direction-compatible evidence on every shared axis',()=>{
 const row=(id,objective,direction='minimize')=>({id,status:'ESTIMATE',objective,direction});
 const baseline={candidateId:'baseline',evaluations:[row('route',8),row('width',4)]};
 for(const bad of [row('width',NaN),row('width',3,'maximize'),{...row('width',3),status:'UNSUPPORTED'}]) {
  const trial={candidateId:'trial',evaluations:[row('route',7),bad]};
  assert.equal(rankPreferenceCandidates([baseline,trial],'baseline').selectedCandidateId,'baseline');
 }
});
