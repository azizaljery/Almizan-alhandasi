// Compare identical briefs through Aziz's public entry points (including two floors).
import fs from 'node:fs';
import path from 'node:path';
import {buildBrief} from '../dist/shara/brief-engine.mjs';
import {generateVillaDesigns,generateVillaTwoFloors,planMetrics} from '../dist/villa-layout.mjs';
import {reviewDesign} from '../dist/design-review.mjs';
import {planSheet} from '../dist/draw/plan-sheet.mjs';
import {defectsOfDoc} from '../tests/helpers/qa-defects.mjs';
import {scorePlan} from '../dist/plan-score.mjs';
import {critiqueDoc} from '../dist/design-critic-select.mjs';
const output=process.argv[2];
if(!output) throw Error('Expected an output directory');
fs.mkdirSync(output,{recursive:true});
const cases=JSON.parse(fs.readFileSync(new URL('../tests/fixtures/qa-cases.json',import.meta.url))).cases;
for(const [id,w,l,entry] of [['holdout-west',23,29,'w'],['holdout-north',18,34,'n'],['holdout-south',27,23,'s']]){
 const profile=cases.find(c=>c.id==='r20x20-f1-b3');
 cases.push({...profile,id,land:{...profile.land,width:w,length:l,streets:[entry],entries:[entry]}});
}
const rows=[];
for(const {id,text,land,conflict,extras} of cases) for(const spatial of [false,true]){
 const b=buildBrief(text,{land});
 const requirements={...b.requirements,prefs:{...b.requirements.prefs,shape:'L'},tweaks:{...b.requirements.tweaks,engine:'legacy',spatial}};
 const row={id,spatial,floors:land.floors,conflict:!!conflict};
 const start=performance.now();
 try{
  const gen=land.floors===2?generateVillaTwoFloors:generateVillaDesigns;
  const out=gen({land,counts:b.counts,requirements,keep:3});
  row.search=out.search;
  row.designs=out.designs.map((d,i)=>{
   const review=reviewDesign(d.doc,{land,requirements,entry:land.entries[0]});
   const mandatory=review.findings.filter(f=>f.severity==='mandatory');
   const defects=defectsOfDoc(d.doc,extras);
   if(i===0) for(const level of d.doc.levels){
     const sheet=planSheet(d.doc,{levelId:level.id});
     fs.writeFileSync(path.join(output,[id,spatial?'after':'before',level.id].join('-')+'.svg'),sheet.svg);
   }
   return {pat:d.pat,mode:d.mode,concept:d.spatialConcept||null,score:scorePlan(d.doc).total,critique:critiqueDoc(d.doc),
     violated:mandatory.filter(f=>f.state==='violated').map(f=>f.id),unverified:mandatory.filter(f=>f.state==='unverified').map(f=>f.id),
     walk:defects.maxWalk,circulation:defects.circ,defects:Object.fromEntries(Object.entries(defects.codes).map(([k,v])=>[k,v.length])),
     rooms:planMetrics(d.doc).levels.map(l=>l.rooms),walls:d.doc.walls.length,openings:d.doc.openings.length};
  });
 }catch(e){if(!/^VILLA_/.test(e.code||''))throw e;row.error={code:e.code,message:e.message,spatial:e.spatial};row.designs=[];}
 row.ms=Math.round(performance.now()-start);rows.push(row);
 fs.writeFileSync(path.join(output,'cases.json'),JSON.stringify(rows,null,2));
 console.log(id,spatial,row.designs.length,row.error?.code||'');
}
