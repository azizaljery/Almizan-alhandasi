import test from 'node:test';
import assert from 'node:assert/strict';
import { createDoc, applyCommand, serialize } from '../dist/draw/doc.mjs';
import { analyzeDoc } from '../dist/draw/digest.mjs';
import { mergeRoomCandidates } from '../dist/studio-room-operations.mjs';
import { guardStudioChange } from '../dist/studio-room-edit.mjs';
import { snapshotPart } from '../dist/design-lock.mjs';

import { twoRooms } from './helpers/studio-merge-fixture.mjs';

test('merge removes the native partition and its door, retains external geometry and survivor identity',()=>{
 const doc=twoRooms(),original=serialize(doc),before=analyzeDoc(doc).levels[0];
 const candidates=mergeRoomCandidates(doc,'r1');assert.equal(candidates.length,1);
 const {doc:after,removedWallIds}=candidates[0];
 assert.equal(serialize(doc),original);assert.deepEqual(removedWallIds,['w5']);
 assert.equal(after.walls.length,4);assert.equal(after.openings.length,3);
 assert.deepEqual(after.walls,doc.walls.filter(w=>w.id!=='w5'));
 const rooms=analyzeDoc(after).levels[0].rooms;
 assert.equal(rooms.length,1);assert.equal(rooms[0].id,'r1');
 assert.ok(rooms[0].area>before.rooms.reduce((sum,r)=>sum+r.area,0));
 assert.equal(guardStudioChange(doc,after),null);
});
test('structural or locked rooms cannot be merged through the native studio flow',()=>{
 const structural=twoRooms();structural.walls.find(w=>w.id==='w5').structural=true;
 assert.equal(mergeRoomCandidates(structural,'r1').length,0);
 const doc=twoRooms();doc.settings.studioRoomLocks=[snapshotPart(doc,'r2')];
 const proposal=mergeRoomCandidates(doc,'r1')[0];
 assert.match(guardStudioChange(doc,proposal.doc),/مثبتة/);
});
test('merging native rooms can retain an irregular L footprint without substituting rectangles',()=>{
 let doc=createDoc();
 for(const command of [
  {type:'add-walls',level:'L1',points:[{x:0,y:0},{x:8,y:0},{x:8,y:4},{x:4,y:4},{x:4,y:8},{x:0,y:8}],closed:true,t:.2},
  {type:'add-wall',level:'L1',a:{x:0,y:4},b:{x:4,y:4},t:.2},
  {type:'add-label',level:'L1',name:'المعيشة',roomType:'living',seed:{x:2,y:2}},
  {type:'add-label',level:'L1',name:'المكتبة',roomType:'living',seed:{x:2,y:6}},
 ])doc=applyCommand(doc,command).doc;
 const proposal=mergeRoomCandidates(doc,'r1')[0];assert.ok(proposal);
 const room=analyzeDoc(proposal.doc).levels[0].rooms[0];
 assert.ok(room.net.length>=6);assert.equal(proposal.doc.walls.length,6);
 assert.deepEqual(proposal.doc.walls,doc.walls.slice(0,6));
});
