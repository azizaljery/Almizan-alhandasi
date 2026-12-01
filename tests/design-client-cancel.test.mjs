import test from 'node:test';
import assert from 'node:assert/strict';
// A controllable fake Worker: jobs answer only when the test says so, and terminate() is observable.
const workers=[];
class FakeWorker{
 constructor(){this.listeners={};this.posted=[];this.terminated=false;workers.push(this);}
 addEventListener(type,fn){(this.listeners[type]||=[]).push(fn);}
 postMessage(m){if(this.terminated)throw Error('terminated');this.posted.push(m);}
 terminate(){this.terminated=true;}
 reply(id,result){for(const fn of this.listeners.message||[])fn({data:{id,ok:true,result}});}
}
globalThis.Worker=FakeWorker;
const client=await import('../dist/design-client.mjs?cancel');
const tick=()=>new Promise(r=>setTimeout(r,5));

test('abort terminates the busy worker, rejects with AbortError and leaves the next job working',async()=>{
 const c=new AbortController(),job=client.run('generate',{n:1},{signal:c.signal});
 await tick();const first=workers.at(-1);assert.equal(first.posted.length,1);assert.equal(client.cancellable(),true);
 c.abort();await assert.rejects(job,e=>e.name==='AbortError'&&e.code==='GENERATION_CANCELLED');
 assert.equal(first.terminated,true,'the old search is really stopped');
 const next=client.run('diagnose',{n:2});await tick();const second=workers.at(-1);assert.notEqual(second,first);
 second.reply(second.posted.at(-1).id,{ok:2});assert.deepEqual(await next,{ok:2});
});
test('timeout rejects with a deadline error that does not claim infeasibility',async()=>{
 const job=client.run('generate',{n:3},{timeoutMs:20});await tick();const w=workers.at(-1);
 await assert.rejects(job,e=>e.code==='GENERATION_TIMEOUT'&&/لا يثبت استحالة/.test(e.message));assert.equal(w.terminated,true);
});
test('other queued jobs survive a cancellation and are re-posted to the new worker',async()=>{
 const c=new AbortController(),a=client.run('generate',{n:'a'},{signal:c.signal}),b=client.run('refine',{n:'b'});await tick();
 const old=workers.at(-1);assert.equal(old.posted.length,2);c.abort();await assert.rejects(a,/./);
 const fresh=workers.at(-1);assert.notEqual(fresh,old);assert.equal(fresh.posted.length,1,'only the surviving job is re-posted');
 assert.equal(fresh.posted[0].op,'refine');fresh.reply(fresh.posted[0].id,'done');assert.equal(await b,'done');
});
test('an already aborted signal never reaches a worker; an invalid deadline fails closed',async()=>{
 const c=new AbortController();c.abort();const before=workers.length;
 await assert.rejects(client.run('generate',{},{signal:c.signal}),e=>e.code==='GENERATION_CANCELLED');assert.equal(workers.length,before);
 await assert.rejects(client.run('generate',{},{timeoutMs:0}),/INVALID_GENERATION_DEADLINE/);
 await assert.rejects(client.run('generate',{},{timeoutMs:-5}),/INVALID_GENERATION_DEADLINE/);
});
test('a result that arrives after cancellation is ignored',async()=>{
 const c=new AbortController(),job=client.run('generate',{n:'late'},{signal:c.signal});await tick();const w=workers.at(-1),id=w.posted.at(-1).id;
 c.abort();await assert.rejects(job,/./);w.reply(id,'late');// must not throw or resolve anything
});
test('completion before the deadline clears the timer and the abort listener',async()=>{
 const c=new AbortController(),job=client.run('generate',{n:'ok'},{signal:c.signal,timeoutMs:50});await tick();const w=workers.at(-1);
 w.reply(w.posted.at(-1).id,{fine:true});assert.deepEqual(await job,{fine:true});c.abort();await new Promise(r=>setTimeout(r,70));assert.equal(w.terminated,false,'a finished job cannot terminate a healthy worker later');
});

test('without a Worker the synchronous fallback cannot be preempted: it is reported, never claimed as cancellable',async()=>{
 const saved=globalThis.Worker;delete globalThis.Worker;
 try{
  const local=await import('../dist/design-client.mjs?local');
  assert.equal(local.cancellable(),false);
  const c=new AbortController();c.abort();await assert.rejects(local.run('ping',{},{signal:c.signal}),e=>e.code==='GENERATION_CANCELLED');
  const c2=new AbortController(),job=local.run('ping',{},{signal:c2.signal});c2.abort();
  await assert.rejects(job,e=>e.code==='GENERATION_CANCELLED','the late local result is discarded');
  assert.equal(await local.run('ping'),'ready','unaffected jobs still run locally');
 }finally{globalThis.Worker=saved;}
});
