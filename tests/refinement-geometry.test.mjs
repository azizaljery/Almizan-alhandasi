import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleVilla} from '../dist/draw/samples.mjs';
import {refinementGeometry} from '../dist/aziz-spatial/revision.mjs';
test('refinement sees furniture and opening geometry, ignores names and serialization order',()=>{
 const d=sampleVilla(), before=refinementGeometry(d);
 const renamed=structuredClone(d); renamed.labels[0].name='اسم جديد'; renamed.walls.reverse();
 assert.equal(refinementGeometry(renamed),before);
 const moved=structuredClone(d); moved.fixtures[0].x+=.2;
 assert.notEqual(refinementGeometry(moved),before);
 const door=structuredClone(d); door.openings[0].swing='out';
 if(d.openings[0].swing==='out') door.openings[0].swing='in';
 assert.notEqual(refinementGeometry(door),before);
 const level=structuredClone(d); level.levels[0].height=4.7;
 assert.notEqual(refinementGeometry(level),before);
});
test('columns, courtyard zones and roof geometry count; furniture colours do not',()=>{
 const d=sampleVilla(), before=refinementGeometry(d);
 for(const change of [
  x=>x.columns.push({id:'c-extra',level:'L1',x:2,y:2,size:.3,round:false}),
  x=>x.zones.push({id:'z-extra',level:'L1',type:'courtyard',polygon:[{x:1,y:1},{x:2,y:1},{x:2,y:2}]}),
  x=>x.roof.overhang=.5,
 ]){ const next=structuredClone(d); change(next); assert.notEqual(refinementGeometry(next),before); }
 const style=structuredClone(d); style.fixtures[0].color='#ffffff'; style.walls[0].finish='stone';
 assert.equal(refinementGeometry(style),before);
});
