import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {replayGeometrySequence,modelDigest} from '../scripts/lib/geometry-replay.mjs';
import {createGeometrySession} from '../dist/geometry-session.mjs';
import {generateModel,defaultRooms} from '../dist/planner.mjs';
import {eligiblePartitions} from '../dist/geometry-editor.mjs';
import {encodeProject,decodeProject} from '../dist/project.mjs';
import {modelToStudioDoc} from '../dist/home-flow.mjs';
import {planDxf} from '../dist/draw/dxf-pro.mjs';
import {planSheet} from '../dist/draw/plan-sheet.mjs';
import {buildBuildingScene} from '../dist/draw/scene3d.mjs';
import * as THREE from '../dist/vendor/three.module.js';
import * as P from '../dist/draw/output-parity.mjs';
const SIZES=[[20,30],[18,28],[25,35]];
const plotOf=([width,length])=>({width,length,floors:1,entry:'s',streets:{s:true}});
const make=size=>generateModel(plotOf(size),defaultRooms());
const part=s=>eligiblePartitions(s.model).find(p=>p.eligible);
const win=(s,h)=>({id:'w'+h,type:'edit-opening',baseRevision:s.revision,openingId:s.model.openings.find(o=>o.type==='window').id,heightM:h});
const move=(s,d)=>({id:'m'+d,type:'move-partition',baseRevision:s.revision,wallId:part(s).wallId,deltaM:d});
const sequence=()=>[{op:'edit',command:s=>win(s,1)},{op:'edit',command:s=>move(s,.1),confirm:true,affectsRooms:true},{op:'undo'},{op:'redo'},{op:'undo'},{op:'undo'},{op:'undo'},{op:'redo'},{op:'redo'},
 {op:'cancel',command:s=>win(s,1.2)},{op:'stale-commit',command:s=>win(s,1.3)},{op:'detach-check'}];
const reopenOf=size=>model=>decodeProject(encodeProject({plot:plotOf(size),rooms:defaultRooms(),palette:'modern',rates:{},costReserve:0,vat:0,idea:'',model,alternatives:[model]})).model;
// Outputs are extracted from emitted DXF/SVG and the rendered scene; the signature is the CAD room geometry alone.
const outputsOf=model=>{
 const {doc}=modelToStudioDoc(model,null),built=buildBuildingScene(doc,THREE,{textures:false,interior:false});
 try{
  const dxf=doc.levels.flatMap(l=>P.roomsFromDxf(planDxf(doc,{levelId:l.id}).text,l.id)),svg=doc.levels.flatMap(l=>P.roomsFromSvg(planSheet(doc,{levelId:l.id}).svg).map(r=>({...r,level:r.level||l.id})));
  const rendered=P.roomsFromScene(built.group),cmp=P.compareRoomOutputs({CAD:dxf,SVG:svg,rendered});
  const signature=createHash('sha256').update(JSON.stringify(dxf.map(r=>[r.level,r.id,r.rings]).sort())).digest('hex').slice(0,16);
  return {ok:cmp.status==='MATCHED',detail:cmp.errors?.slice(0,3).join(' | ')||cmp.status,signature};
 }finally{built.dispose();}
};
for(const size of SIZES)test(`edit, undo, redo, cancel, stale and save/reopen replay on the real session at ${size.join('x')}, with CAD/SVG/3D agreeing after every step`,()=>{
 const r=replayGeometrySequence(make(size),sequence(),{reopen:reopenOf(size),outputs:outputsOf});
 assert.equal(r.status,'VERIFIED',JSON.stringify(r.violations));
 const edits=r.trace.filter(t=>t.op==='edit'),undos=r.trace.filter(t=>t.op==='undo'&&!t.noop);
 assert.equal(edits.length,2);assert.equal(new Set(edits.map(t=>t.digest)).size,2,'each edit changed the model');
 assert.ok(r.trace.every(t=>!t.outputs||t.outputs==='AGREE'));assert.ok(r.trace.filter(t=>t.outputs).length>=6,'outputs checked on every state change');
 const original=r.trace.find(t=>t.op==='undo'&&t.revision>=5)?.digest;assert.ok(original);
 assert.ok(undos.length>=3);assert.ok(r.finalRevision>=8,'undo/redo advance the revision, they never reuse one');
});
test('the replay is deterministic: the same sequence on the same design gives an identical trace',()=>{
 const a=replayGeometrySequence(make([20,30]),sequence()),b=replayGeometrySequence(make([20,30]),sequence());
 assert.deepEqual(a.trace,b.trace);assert.equal(a.finalDigest,b.finalDigest);
});
test('output signature follows the model: undo returns the exact earlier emitted rooms, and a room-moving edit changes them',()=>{
 const r=replayGeometrySequence(make([20,30]),sequence(),{outputs:outputsOf}),by=op=>r.trace.filter(t=>t.op===op&&t.outputSignature);
 assert.equal(r.status,'VERIFIED',JSON.stringify(r.violations));
 const edits=by('edit'),firstUndo=by('undo')[0];
 assert.notEqual(edits[1].outputSignature,edits[0].outputSignature,'moving a partition changed the emitted rooms');
 assert.equal(firstUndo.outputSignature,edits[0].outputSignature,'undo restored the earlier emitted rooms exactly');
});
test('the checker detects what it claims to: a broken undo, a reopen that differs, disagreeing outputs, a stale commit that is accepted',()=>{
 const model=make([20,30]),steps=[{op:'edit',command:s=>win(s,1)},{op:'undo'}];
 // 1. a session whose undo restores the wrong model
 const brokenUndo=(m,o)=>{const s=createGeometrySession(m,o);return Object.freeze({...s,undo:()=>{const st=s.undo();const bad=structuredClone(st.model);bad.rooms[0].w+=.5;return {...st,model:bad};}});};
 assert.ok(replayGeometrySequence(model,steps,{sessionFactory:brokenUndo}).violations.some(v=>v.code==='UNDO_DIGEST_MISMATCH'));
 // 2. a reopen that silently changes the model
 assert.ok(replayGeometrySequence(model,steps,{reopen:m=>{const x=structuredClone(m);x.rooms[0].h+=.2;return x;}}).violations.some(v=>v.code==='REOPEN_DIFFERS'));
 // 3. outputs that disagree, and outputs that do not update after a room-moving edit
 assert.ok(replayGeometrySequence(model,steps,{outputs:()=>({ok:false,detail:'x'})}).violations.some(v=>v.code==='OUTPUTS_DISAGREE'));
 assert.ok(replayGeometrySequence(model,[{op:'edit',command:s=>move(s,.1),confirm:true,affectsRooms:true}],{outputs:()=>({ok:true,signature:'same'})}).violations.some(v=>v.code==='OUTPUT_NOT_UPDATED'));
 assert.ok(replayGeometrySequence(model,[{op:'edit',command:s=>win(s,1)},{op:'undo'},{op:'redo'}],{outputs:(()=>{let n=0;return()=>({ok:true,signature:'s'+(n++)});})()}).violations.some(v=>v.code==='OUTPUT_SIGNATURE_UNSTABLE'));
 // 4. a session that accepts a stale preview id
 const lax=(m,o)=>{const s=createGeometrySession(m,o);return Object.freeze({...s,commit:()=>s.getState()});};
 assert.ok(replayGeometrySequence(model,[{op:'stale-commit',command:s=>win(s,1.3)}],{sessionFactory:lax}).violations.some(v=>v.code==='STALE_COMMIT_ACCEPTED'));
 // 5. snapshots handed out are live views of the session's own model
 const leaky=(m,o)=>{const s=createGeometrySession(m,o);let live=null;return Object.freeze({...s,getState:()=>{const st=s.getState();live??=st.model;return {...st,model:live};}});};
 assert.ok(replayGeometrySequence(model,[{op:'detach-check'}],{sessionFactory:leaky}).violations.some(v=>v.code==='SNAPSHOT_NOT_DETACHED'));
});
test('a command built on an old revision is rejected with STALE_REVISION and leaves the design unchanged',()=>{
 const model=make([20,30]);let old;
 const r=replayGeometrySequence(model,[{op:'edit',command:s=>{old=win(s,1);return old;}},{op:'edit',command:()=>old,expectError:'STALE_REVISION'}]);
 assert.equal(r.status,'VERIFIED',JSON.stringify(r.violations));assert.equal(r.trace.at(-1).rejectedWith,'STALE_REVISION');
});
test('sizes where the default program does not fit are reported, never silently replaced by another size',()=>{
 for(const size of [[15,25],[12,20]])assert.throws(()=>make(size),e=>typeof e.message==='string'&&e.message.length>0);
 assert.notEqual(modelDigest(make([20,30])),modelDigest(make([18,28])));
});
