import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleVilla} from '../dist/draw/samples.mjs';
import {levelGeometry} from '../dist/draw/building-model.mjs';
import {planDxf} from '../dist/draw/dxf-pro.mjs';
import {planSheet} from '../dist/draw/plan-sheet.mjs';
import {applyCommand, createHistory} from '../dist/draw/doc.mjs';

test('Splitting a wall preserves openings in drawing outputs and undo, and refuses a cut through an opening',()=>{
  const source=sampleVilla();
  const history=createHistory(source);
  const split=applyCommand(source,{type:'split-wall',id:'w1',at:{x:6,y:0}}).doc;
  history.commit(split,'تقسيم الجدار');
  const opening=split.openings.find(o=>o.id==='o1');
  assert.notEqual(opening.wall,'w1');
  assert.equal(opening.at,3);
  const geometry=levelGeometry(split).find(level=>level.id==='L1');
  assert.equal(geometry.openings.find(o=>o.id==='o1').wall,opening.wall);
  const sheet=planSheet(split,{levelId:'L1'}),cad=planDxf(split,{levelId:'L1'});
  assert.ok(sheet.svg.includes('data-opening-id="o1"'));
  assert.ok(cad.text.replaceAll('\r','').includes('1000\no1\n'));
  assert.equal(sheet.meta.revision,cad.meta.revision);
  history.undo();
  assert.equal(history.doc.walls.length,source.walls.length);
  assert.equal(history.doc.openings.find(o=>o.id==='o1').wall,'w1');
  assert.throws(()=>applyCommand(source,{type:'split-wall',id:'w6',at:{x:6,y:2.5}}),/نقطة التقسيم تمر بفتحة/);
});

test('A relocated opening retains its source ID in the sheet, CAD and the geometry consumed by the viewer',()=>{
  const doc=sampleVilla(), opening=doc.openings[0], id=opening.id;
  let previous;
  for(const delta of [0,.08]){
    opening.at+=delta;
    const level=levelGeometry(doc).find(l=>l.walls.some(w=>w.id===opening.wall));
    const sheet=planSheet(doc,{levelId:level.id}), cad=planDxf(doc,{levelId:level.id});
    assert.equal(sheet.meta.revision,cad.meta.revision);
    assert.ok(cad.text.includes('MIZAN-REVISION '+cad.meta.revision));
    assert.notEqual(sheet.meta.revision,previous);previous=sheet.meta.revision;
    assert.equal(level.openings.find(o=>o.id===id).at,opening.at);
    assert.ok(sheet.svg.includes('data-opening-id="'+id+'"'));
    assert.ok(cad.text.replaceAll('\r','').includes('1000\n'+id+'\n'));
    assert.ok(sheet.svg.includes('data-wall-id="'+opening.wall+'"'));
    assert.ok(cad.text.replaceAll('\r','').includes('1000\n'+opening.wall+'\n'));
  }
});

test('Plan score responds to progressively removing real windows and access doors',async()=>{
  const {scorePlan}=await import('../dist/plan-score.mjs');
  const source=sampleVilla();
  const blind={...source,openings:source.openings.filter(o=>o.kind!=='window')};
  const sealed={...blind,openings:[]};
  assert.ok(scorePlan(source).total>scorePlan(blind).total);
  assert.ok(scorePlan(blind).total>scorePlan(sealed).total);
});

test('A room locked in the design stays protected after exporting and reopening it in Studio',async()=>{
  const {snapshotPart}=await import('../dist/design-lock.mjs');
  const {guardStudioChange}=await import('../dist/studio-room-edit.mjs');
  const {applyCommand,parseDoc,serialize}=await import('../dist/draw/doc.mjs');
  const source=sampleVilla();
  const room=source.labels.find(l=>l.type==='living');
  const snap=snapshotPart(source,room.id);
  source.settings.studioDesignLocks=[snap];
  const saved=parseDoc(serialize(source));
  const newName={type:'update',id:room.id,patch:{name:'اسم مختلف'}};
  assert.match(guardStudioChange(saved,applyCommand(saved,newName).doc,newName),/مثبتة/);
});

test('Renaming living rooms preserves their measured score and verified use',async()=>{
  const {scoreDesign}=await import('../dist/design-session.mjs');
  const doc=sampleVilla(), renamed=structuredClone(doc);
  for(const room of renamed.labels) if(room.type==='living') room.name='جلسة الأسرة';
  const context={input:{land:{entries:['s']},requirements:{counts:{halls:1},prefs:{bathsOffHall:true}}}};
  const before=scoreDesign(context,{doc:JSON.stringify(doc)});
  const after=scoreDesign(context,{doc:JSON.stringify(renamed)});
  assert.equal(after.total,before.total);
  assert.deepEqual(after.parts.map(p=>[p.id,p.score]),before.parts.map(p=>[p.id,p.score]));
});
