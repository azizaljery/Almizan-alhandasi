// Reproducible native generation/quality comparison; no relaxing client requests.
// node scripts/quality-lab/intelligence-acceptance.mjs <checkout> <output>
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
const load=p=>import(pathToFileURL(path.join(root,p)));
const {buildBrief}=await load('dist/shara/brief-engine.mjs');
const {generateVillaDesigns,generateVillaTwoFloors,clearVillaPools}=await load('dist/villa-layout.mjs');
const {scoreDesign}=await load('dist/design-session.mjs');
const {reviewDesign}=await load('dist/design-review.mjs');
const {architecturalCritic,diversityReport}=await load('dist/sharaa-v3/design-quality.mjs');
const {planSheet}=await load('dist/draw/plan-sheet.mjs');
const cases=[
{id:'independent-east-compact',text:'فيلا دور واحد غرفتي نوم ومجلس رجال وصالة ومطبخ',land:{width:17,length:27,floors:1,streets:['e'],entries:['e']}},
{id:'independent-west-family',text:'فيلا دورين أربع غرف نوم ومجلس رجال ومجلس نساء وصالة ومطبخ',land:{width:23,length:29,floors:2,streets:['w'],entries:['w']}},
{id:'independent-north-court',text:'فيلا دور واحد ثلاث غرف نوم ومجلس رجال وصالة ومطبخ وفناء',land:{width:21,length:31,floors:1,streets:['n'],entries:['n']}}
];
fs.mkdirSync(out,{recursive:true});
const results=[];
for(const c of cases){
  clearVillaPools();
  const brief=buildBrief(c.text,{land:c.land});
  const requirements={...brief.requirements,tweaks:{...brief.requirements.tweaks,spatial:true}};
  const row={id:c.id,conflict:!!c.conflict,designs:[]},started=performance.now();
  try {
    const generate=c.land.floors===2?generateVillaTwoFloors:generateVillaDesigns;
    const result=generate({land:c.land,counts:brief.counts,requirements,keep:3});
    row.search=result.search;
    for(const [i,d] of result.designs.entries()){
      const critic=architecturalCritic(d.doc);
      const review=reviewDesign(d.doc,{land:c.land,requirements,entry:c.land.entries[0]});
      row.designs.push({pattern:d.pat,concept:d.spatialConcept||null,
        score:scoreDesign({input:{land:c.land,requirements}},{doc:JSON.stringify(d.doc)}),
        critic:critic.summary,usability:critic.functionalUsability||null,
        mandatory:review.findings.filter(f=>f.severity==='mandatory').map(({id,state})=>({id,state}))});
      if(i===0) for(const level of d.doc.levels) fs.writeFileSync(path.join(out,c.id+'-'+level.id+'.svg'),planSheet(d.doc,{levelId:level.id}).svg);
    }
    row.diversity=diversityReport(result.designs.map(d=>d.doc));
  } catch(error) {
    row.error={code:error.code||'IMPLEMENTATION_ERROR',message:error.message};
  }
  row.ms=Math.round(performance.now()-started);results.push(row);
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2)+'\n');
  console.log(c.id,row.designs.length,row.error?.code||'');
}
