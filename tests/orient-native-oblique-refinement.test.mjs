import test from 'node:test';
import assert from 'node:assert/strict';
import {createDoc,applyCommand} from '../dist/draw/doc.mjs';
import {analyzeDoc} from '../dist/draw/digest.mjs';
import {shiftWall,enumerateEdits} from '../dist/design-refine.mjs';

function plan(angle=0) {
 let doc=createDoc();
 const p=(x,y)=>({x:10+x*Math.cos(angle)-y*Math.sin(angle),y:10+x*Math.sin(angle)+y*Math.cos(angle)});
 const exec=command=>{doc=applyCommand(doc,command).doc;};
 // Concave outer ring and a real shared boundary, not room bounding boxes.
 exec({type:'add-walls',level:'L1',points:[[0,0],[8,0],[8,6],[6,6],[6,8],[0,8]].map(([x,y])=>p(x,y)),closed:true,t:.2});
 exec({type:'add-wall',level:'L1',a:p(4,0),b:p(4,8),t:.2,kind:'wall'});
 const wall=doc.walls.at(-1).id;
 exec({type:'add-label',level:'L1',name:'صالة',roomType:'living',seed:p(2,4)});
 exec({type:'add-label',level:'L1',name:'غرفة نوم',roomType:'bedroom',seed:p(6,3)});
 return {doc,wall};
}
test('native boundary transfer works on a rotated concave floor and conserves its envelope',()=>{
 for(const angle of [0,Math.PI/7,Math.PI/3]) {
  const {doc,wall}=plan(angle),before=structuredClone(doc);
  const initial=analyzeDoc(doc).levels[0].rooms;
  assert.equal(initial.length,2);
  const boundary=doc.walls.slice(0,-1).map(w=>structuredClone(w));
  assert.equal(shiftWall(doc,wall,.2),true);
  const rooms=analyzeDoc(doc).levels[0].rooms;
  assert.equal(rooms.length,2);
  assert.ok(Math.abs(rooms.reduce((s,r)=>s+r.area,0)-initial.reduce((s,r)=>s+r.area,0))<.02);
  assert.ok(Math.abs(rooms[0].area-initial[0].area)>1,'actual clear polygon changes');
  assert.deepEqual(doc.walls.slice(0,-1),boundary,'outer concave envelope stays fixed');
  assert.notDeepEqual(doc.walls.at(-1),before.walls.at(-1));
 }
});
test('oblique native walls enter the existing bounded repair candidate pipeline',()=>{
 const {doc,wall}=plan(Math.PI/7);
 assert.ok(enumerateEdits(doc).some(edit=>edit.kind==='shift'&&edit.ids.includes(wall)));
});

test('a rejected oblique transfer leaves source geometry and its openings unchanged',()=>{
 const {doc,wall}=plan(Math.PI/7);
 doc.openings.push({id:'oversized',wall,at:4,w:20,h:2,kind:'door'});
 const before=structuredClone(doc);
 assert.equal(shiftWall(doc,wall,.2),false);
 assert.deepEqual(doc,before);
});
