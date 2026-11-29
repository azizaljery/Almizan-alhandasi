import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleVilla} from '../dist/draw/samples.mjs';
import {levelGeometry} from '../dist/draw/building-model.mjs';
import {planDxf} from '../dist/draw/dxf-pro.mjs';
import {planSheet} from '../dist/draw/plan-sheet.mjs';

test('A relocated opening retains its source ID in the sheet, CAD and the geometry consumed by the viewer',()=>{
  const doc=sampleVilla(), opening=doc.openings[0], id=opening.id;
  for(const delta of [0,.08]){
    opening.at+=delta;
    const level=levelGeometry(doc).find(l=>l.walls.some(w=>w.id===opening.wall));
    const sheet=planSheet(doc,{levelId:level.id}), cad=planDxf(doc,{levelId:level.id});
    assert.equal(level.openings.find(o=>o.id===id).at,opening.at);
    assert.ok(sheet.svg.includes('data-opening-id="'+id+'"'));
    assert.ok(cad.text.replaceAll('\r','').includes('1000\n'+id+'\n'));
    assert.ok(sheet.svg.includes('data-wall-id="'+opening.wall+'"'));
    assert.ok(cad.text.replaceAll('\r','').includes('1000\n'+opening.wall+'\n'));
  }
});
