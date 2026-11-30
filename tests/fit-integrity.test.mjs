import test from 'node:test';
import assert from 'node:assert/strict';
import {climb} from '../dist/fit-ladder.mjs';
import {SharaSession} from '../dist/home-flow.mjs';

test('fit search preserves explicitly requested dining, bedrooms and floors', async () => {
  const requirements={counts:{bedrooms:4,majlis:1,baths:3,kitchens:1,halls:1,dining:1},prefs:{floors:1},sources:{bedroom:'said',dining:'said',majlis_men:'said'}};
  const land={width:15,length:25,entries:['s'],streets:['s'],floors:1,floorsExplicit:true};
  const trials=[];
  const result=await climb(requirements,land,async (request,{floors})=>{
    trials.push({counts:{...request.counts},floors});
    return request.counts.dining===0 || request.counts.bedrooms<4 || floors!==1 ? {} : null;
  },{hint:{ids:['dining'],floors:2}});
  assert.equal(result,null);
  assert.ok(trials.length);
  assert.ok(trials.every(t=>t.counts.dining===1 && t.counts.bedrooms===4 && t.floors===1));
});

test('an assumed dining room may be explored and its removal remains recorded', async () => {
  const requirements={counts:{bedrooms:2,majlis:1,baths:2,kitchens:1,halls:1,dining:1},prefs:{floors:1},sources:{bedroom:'said',dining:'custom',majlis_men:'said'}};
  const land={width:15,length:25,entries:['s'],streets:['s'],floors:1,floorsExplicit:true};
  const result=await climb(requirements,land,async request=>request.counts.dining===0?{}:null);
  assert.ok(result.applied.some(step=>step.key==='dining' && !step.asked));
  assert.equal(requirements.counts.dining,1);
});

test('legacy count edits are preserved as confirmed sources', () => {
  const land={width:15,length:25,entries:['s'],streets:['s'],floors:1};
  const session=new SharaSession({land});
  session.start(); session.answer('mode','free'); session.answer('free','أريد بيتًا بمجلس');
  session.answer('counts',{dining:1,bedrooms:3});
  assert.equal(session.requirements.sources.dining,'edit');
  assert.equal(session.requirements.sources.bedroom,'edit');
});

test('a missing source in an older project does not permit dropping that room', async () => {
  const requirements={counts:{bedrooms:2,majlis:1,baths:2,kitchens:1,halls:1,dining:1},prefs:{floors:1},sources:{bedroom:'said'}};
  const land={width:15,length:25,entries:['s'],streets:['s'],floors:1,floorsExplicit:true};
  const result=await climb(requirements,land,async request=>request.counts.dining===0?{}:null);
  assert.equal(result,null);
});


test('adjusting an assumed room never silently reduces explicitly requested bathrooms', async () => {
  const requirements={counts:{bedrooms:2,majlis:1,baths:8,kitchens:1,halls:1,dining:1},prefs:{floors:1},sources:{bedroom:'said',bath:'said',dining:'custom',majlis_men:'said'}};
  const land={width:15,length:25,entries:['s'],streets:['s'],floors:1,floorsExplicit:true};
  const trials=[];
  const result=await climb(requirements,land,async request=>{
    trials.push({...request.counts});
    return request.counts.dining===0?{}:null;
  });
  assert.ok(result);
  assert.ok(trials.length);
  assert.ok(trials.every(counts=>counts.baths===8), 'bath count must never change');
  assert.equal(requirements.counts.baths,8);
});

test('unknown bathroom provenance remains protected when a different step is applied', async () => {
  const requirements={counts:{bedrooms:2,majlis:1,baths:8,kitchens:1,halls:1,dining:1},prefs:{floors:1},sources:{bedroom:'said',dining:'custom'}};
  const land={width:15,length:25,entries:['s'],streets:['s'],floors:1,floorsExplicit:true};
  const trials=[];
  await climb(requirements,land,async request=>{trials.push({...request.counts});return request.counts.dining===0?{}:null;});
  assert.ok(trials.length);
  assert.ok(trials.every(counts=>counts.baths===8));
});
