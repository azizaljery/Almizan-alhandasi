// Run against a specific checkout, including a separate baseline snapshot.
// node scripts/orient-engineering-lab.mjs <checkout> <output-directory>
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const [checkout,output]=process.argv.slice(2);
if(!checkout||!output)throw Error('Expected checkout and output directory');
const load=file=>import(pathToFileURL(path.resolve(checkout,file)));
const {buildBrief}=await load('dist/shara/brief-engine.mjs');
const {generateVillaTwoFloors,clearVillaPools,checkDoc,planMetrics}=await load('dist/villa-layout.mjs');
const {scorePlan}=await load('dist/plan-score.mjs');
const {architecturalCritic}=await load('dist/sharaa-v3/design-quality.mjs');
const {reviewDesign}=await load('dist/design-review.mjs');
const {planSheet}=await load('dist/draw/plan-sheet.mjs');
fs.mkdirSync(output,{recursive:true});
const rows=[];
for(const width of [13.5,14.5,15.5]){
 const land={width,length:30,floors:2,streets:['s'],entries:['s']};
 const text='فيلا دورين 4 غرف نوم ومجلس رجال ومطبخ وصالة';
 const brief=buildBrief(text,{land});
 const requirements={...brief.requirements,prefs:{...brief.requirements.prefs,shape:'L'},tweaks:{...brief.requirements.tweaks,spatial:true,engine:'legacy'}};
 clearVillaPools();
 const result=generateVillaTwoFloors({land,counts:brief.counts,requirements,keep:3});
 const design=result.designs.find(d=>d.spatialConcept==='L');
 const row={land,text,counts:brief.counts,availableAlternatives:result.designs.length,hasL:!!design};
 if(design){
  const doc=design.doc,report=reviewDesign(doc,{land,requirements,entry:'s'});
  Object.assign(row,{score:scorePlan(doc).total,critic:architecturalCritic(doc).summary,nativeValid:checkDoc(doc).ok,
   mandatory:report.findings.filter(f=>f.severity==='mandatory').map(f=>({id:f.id,state:f.state})),
   metrics:planMetrics(doc),stairs:doc.stairs,levels:doc.levels});
  fs.writeFileSync(path.join(output,`${width}x30.json`),JSON.stringify(doc,null,2));
  for(const level of doc.levels)fs.writeFileSync(path.join(output,`${width}x30-${level.id}.svg`),planSheet(doc,{levelId:level.id}).svg);
 }
 rows.push(row);console.log(width,row.hasL,row.score??'not-generated');
}
fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(rows,null,2));
