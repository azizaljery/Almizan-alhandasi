import test from 'node:test';import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {buildRichFixture,RICH_KINDS,FURNITURE_STYLES} from '../dist/draw/interior-furniture.mjs';
import {FIXTURES} from '../dist/draw/catalog.mjs';
const mats=new Proxy({},{get:()=>new THREE.MeshBasicMaterial()});
test('كل قطعة أثاث غنية بكل الأنماط والنماذج تغطي أثر رمز المسقط (w×d) ولا تقصر عنه',()=>{
 const bad=[];
 for(const k of RICH_KINDS)for(const style of FURNITURE_STYLES)for(const variant of [0,1,2,3]){
  const def=FIXTURES[k],g=buildRichFixture(THREE,k,{w:def.w,d:def.d,h:def.h},mats,{style,variant,seed:1});if(!g)continue;
  g.updateMatrixWorld(true);const b=new THREE.Box3().setFromObject(g);
  if(b.max.x-b.min.x<def.w-.004||b.max.z-b.min.z<def.d-.004)bad.push(`${k}/${style}/${variant}`);}
 assert.deepEqual(bad,[]);
});
