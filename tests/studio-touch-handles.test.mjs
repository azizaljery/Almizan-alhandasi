import test from 'node:test';
import assert from 'node:assert/strict';
import { Editor } from '../dist/draw/editor/editor.mjs';
import { hitNode } from '../dist/draw/editor/hit.mjs';

const doc={walls:[{id:'w1',level:'L1',a:{x:0,y:0},b:{x:4,y:0}},
 {id:'w2',level:'L1',a:{x:0,y:0},b:{x:0,y:4}}]};
test('a shared corner handle belongs to the selected wall and has a 44px touch target',()=>{
 const selected=new Set(['w2']);
 assert.equal(hitNode(doc,'L1',{x:.4,y:0},.02,{radiusPx:22,wallIds:selected}).wall.id,'w2');
 assert.equal(hitNode(doc,'L1',{x:.4,y:0},.02,{radiusPx:9,wallIds:selected}),null);
 const editor={doc,px:.02,levelId:'L1',selection:selected,setNodeBase(){}};
 Editor.prototype.selectDown.call(editor,{pointerType:'touch'},{x:.4,y:0},{});
 assert.equal(editor.drag.type,'node');assert.deepEqual(editor.drag.from,{x:0,y:0});
});
function gesture(){return{doc,pointers:new Map([[1,{x:10,y:10}]]),canvas:{focus(){},setPointerCapture(){},releasePointerCapture(){}},
 drag:{type:'select-move'},ghost:{},previewDoc:{},selBox:{},setPreview(value){this.previewDoc=value},markDirty(){}};}
test('touch cancellation discards its preview without changing the document',()=>{
 const editor=gesture();Editor.prototype.onUp.call(editor,{pointerId:1},true);
 assert.equal(editor.previewDoc,null);assert.equal(editor.ghost,null);assert.equal(editor.drag,null);assert.equal(editor.doc,doc);
});
test('a second finger cancels the editing preview before starting pinch navigation',()=>{
 const editor=gesture();Editor.prototype.onDown.call(editor,{pointerId:2,clientX:30,clientY:10});
 assert.equal(editor.previewDoc,null);assert.equal(editor.drag,null);assert.equal(editor.doc,doc);assert.equal(editor.pinch.d,20);
});
