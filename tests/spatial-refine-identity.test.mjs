import test from 'node:test';
import assert from 'node:assert/strict';
import {createDoc,applyCommand} from '../dist/draw/doc.mjs';
import {architecturalCritic} from '../dist/sharaa-v3/design-quality.mjs';
import {refineSpatial} from '../dist/aziz-spatial/refine.mjs';

test('a changed plan with the same pattern label is evaluated, but an unchanged plan is rejected',()=>{
 let doc=createDoc();
 doc=applyCommand(doc,{type:'add-walls',level:'L1',points:[{x:0,y:0},{x:4,y:0},{x:4,y:12},{x:0,y:12}],closed:true,t:.2}).doc;
 doc=applyCommand(doc,{type:'add-label',level:'L1',name:'صالة',roomType:'living',seed:{x:2,y:6}}).doc;
 assert.ok(architecturalCritic(doc).notes.some(n=>n.area==='proportion'&&n.status==='REVIEW_REQUIRED'));
 const lead={doc,pat:'same-pattern',spatialConcept:'L',notes:[]};
 const result={designs:[lead],search:{}};
 const args={land:{width:20,length:20,entries:['s'],streets:['s'],floors:1},requirements:{counts:{},tweaks:{spatial:true}}};
 const moved=structuredClone(doc);moved.walls[0].h=3.3;
 const changed=refineSpatial(result,args,()=>({designs:[{...lead,doc:moved}]}));
 assert.ok(changed.search.improvementAttempts.length>=1);
 assert.notEqual(changed.search.improvementAttempts[0].reason,'no-distinct-concept');
 assert.ok(changed.search.improvementAttempts[0].geometryBefore);
 assert.notEqual(changed.search.improvementAttempts[0].geometryBefore,changed.search.improvementAttempts[0].geometryAfter);
 const unchanged=refineSpatial(result,args,()=>({designs:[{...lead,doc:structuredClone(doc)}]}));
 assert.equal(unchanged.search.improvementAttempts[0].reason,'geometry-already-evaluated');
});
