// Run in candidate checkout with exploratory setback patch installed. Original fixture is read only.
import fs from 'node:fs';import {buildBrief} from '../dist/shara/brief-engine.mjs';import {generateVillaDesigns,generatorFootprint,checkDoc,clearVillaPools} from '../dist/villa-layout.mjs';import {buildEnvelope,requiredSetbacks} from '../dist/municipal-rules.mjs';import {reviewDesign} from '../dist/design-review.mjs';import {fileSha,write} from './lib/oc4-core.mjs';
const out=process.argv[2];if(!out)throw Error('OUT_REQUIRED');const file='tests/fixtures/qa-cases.json',c=JSON.parse(fs.readFileSync(file)).cases.find(x=>x.id==='n12.5x25-f1-b3');
const reports=[];for(const [id,sides] of [['C-silent-1.5',{w:0,e:1.5,s:3}],['D-silent-1.0',{w:0,e:1,s:3}],['E-both-silent',{w:0,e:0,s:3}]]){
 const land={...c.land,...(sides?{setbackScenario:{mode:'EXPLORATORY',sides}}:{})};const b=buildBrief(c.text,{land:c.land});const requirements={...b.requirements,tweaks:{...b.requirements.tweaks,engine:'legacy'}};
 clearVillaPools();globalThis.__villaDebug={};let result,error;try{result=generateVillaDesigns({land,counts:b.counts,requirements,keep:3});}catch(e){error={code:e.code??null,message:e.message};}
 const debug=globalThis.__villaDebug,diag=debug.diag||{},tries=Object.fromEntries(Object.entries(diag).filter(([k])=>k.startsWith('s.try.'))),rejected=Object.fromEntries(Object.entries(diag).filter(([k])=>k.startsWith('s.rej.')));
 const designs=(result?.designs||[]).map(d=>({doc:d.doc,check:checkDoc(d.doc),review:reviewDesign(d.doc,{land:c.land,requirements,entry:c.land.entries[0]}),status:'REVIEW_REQUIRED'}));
 reports.push({id,land,normalRules:requiredSetbacks(c.land),envelope:buildEnvelope(land),tries,rejected,debug,error:error??null,designs,regulatoryStatus:'UNVERIFIED',originalProgramSolved:false});
}write(out,{fixtureSha256:fileSha(file),reports,engineeringApproval:false});
