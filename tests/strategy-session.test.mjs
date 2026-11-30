import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionStrategyRecords, saveSession, SESSION_KEY } from '../dist/design-session.mjs';
test('project history survives native session storage and deduplicates repeated observations',()=>{
 const row={contextKey:'land-and-brief',strategyId:'proportion',elapsedMs:12,outcome:'NO_GAIN',
   evidence:[{geometryBefore:'before',geometryAfter:'after'}]};
 const session={designs:[{search:{strategyRecords:[row]}},{search:{strategyRecords:[structuredClone(row)]}}]};
 const store=new Map();
 assert.equal(saveSession({setItem:(key,value)=>store.set(key,value)},session),true);
 assert.deepEqual(sessionStrategyRecords(JSON.parse(store.get(SESSION_KEY))),[row]);
 assert.deepEqual(sessionStrategyRecords({designs:[]}),[]);
 assert.equal(session.designs[0].search.strategyRecords.length,1);
});
