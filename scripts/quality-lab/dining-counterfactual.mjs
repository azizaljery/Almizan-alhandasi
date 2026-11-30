import fs from 'node:fs';
import { buildBrief } from '../../dist/shara/brief-engine.mjs';
import { generateVillaDesigns,generateVillaTwoFloors,clearVillaPools } from '../../dist/villa-layout.mjs';
import { reviewDesign } from '../../dist/design-review.mjs';
import { azizReviewLevels } from '../../dist/integration/aziz-levels.mjs';
const cases=JSON.parse(fs.readFileSync(new URL('../../tests/fixtures/qa-cases.json',import.meta.url))).cases;
const ids=['n10x22-f1-b2','n10x22-f2-b3','n12.5x25-f1-b3','n12.5x25-f2-b4m','n12.5x30-f2-b4m'];
const rows=[];
for(const id of ids){const {land,text}=cases.find(c=>c.id===id), brief=buildBrief(text,{land});if(brief.program.find(row=>row.id==='dining')?.source!=='custom')throw Error(id+' dining not default');for(const withDining of [true,false]){
 const counts={...brief.counts,...(!withDining?{dining:0}:{})};
 const req=structuredClone(brief.requirements);req.counts={...counts};req.tweaks={...req.tweaks,spatial:true,engine:'legacy'};if(!withDining){ const related=req.rules.filter(r=>r.a==='dining'||r.b==='dining'); if(related.some(r=>r.custom!==true))throw Error(id+' has an explicit dining relationship; ablation refused'); req.rules=req.rules.filter(r=>r.a!=='dining'&&r.b!=='dining'); }
 clearVillaPools();const row={id,withDining,counts,status:'EXPERIMENT_ONLY',designs:[]},t=Date.now();
 try {const generate=land.floors===2?generateVillaTwoFloors:generateVillaDesigns;const out=generate({land,counts,requirements:req,keep:3});
 for(const d of out.designs){const review=reviewDesign(d.doc,{land,requirements:req,entry:land.entries[0]}); const aziz=azizReviewLevels(d.doc);row.designs.push({mandatory:review.findings.filter(f=>f.severity==='mandatory').map(({id,state})=>({id,state})),azizInvalid:aziz.levels.flatMap(l=>l.violations).filter(v=>v.code==='INVALID_SCHEMA').length});}
 } catch(e){row.error={code:e.code,message:e.message};}
 row.ms=Date.now()-t;rows.push(row);console.log(id,withDining,row.designs.length,row.error?.code||'');
 fs.writeFileSync(process.argv[2] || '/tmp/almizan-dining-experiment.json',JSON.stringify(rows,null,2)+'\n');
}}
