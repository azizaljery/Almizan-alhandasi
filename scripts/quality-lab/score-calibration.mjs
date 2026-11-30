// Compare controlled changes to one generated plan. These are diagnostic
// experiments, not a claim that a high score certifies architectural quality.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildBrief } from '../../dist/shara/brief-engine.mjs';
import { generateVillaDesigns } from '../../dist/villa-layout.mjs';
import { scoreDesign } from '../../dist/design-session.mjs';
import { architecturalCritic } from '../../dist/sharaa-v3/design-quality.mjs';
import { analyzeDoc } from '../../dist/draw/digest.mjs';

const cases=JSON.parse(readFileSync(new URL('../../tests/fixtures/qa-cases.json',import.meta.url))).cases;
const profile=cases.find(item=>item.id==='r20x20-f1-b3');
const {counts,requirements}=buildBrief(profile.text,{land:profile.land});
const result=generateVillaDesigns({land:profile.land,counts,requirements,keep:1});
const original=result.designs[0].doc;
const edits=[
  ['original',original],
  ['rename_living',{...original,labels:original.labels.map(label=>label.type==='living'?{...label,name:'جلسة عائلية'}:label)}],
  ['remove_windows',{...original,openings:original.openings.filter(opening=>!opening.kind.startsWith('window'))}],
  ['remove_furniture',{...original,fixtures:[]}],
  ...original.openings.filter(opening=>opening.entry).map(entry=>[
    'remove_entry_'+entry.id,
    {...original,openings:original.openings.filter(opening=>opening.id!==entry.id)},
  ]),
];
const output=edits.map(([name,doc])=>{
  const score=scoreDesign({input:{land:profile.land,requirements}},{doc:JSON.stringify(doc)});
  if(!score) throw Error('Unable to score '+name);
  const critic=architecturalCritic(doc);
  const model=analyzeDoc(doc);
  return {name,total:score.total,parts:score.parts.map(({id,score,weight})=>({id,score,weight})),
    critic:critic.summary,rooms:model.levels.flatMap(level=>level.rooms).length,
    fixtures:doc.fixtures.length,openings:doc.openings.length};
});
const report={case:profile.id,land:profile.land,interpretation:'Controlled edits preserve the room boundaries. Furniture removal is a sensitivity probe, not an architectural improvement.',results:output};
const path=process.argv[2];
if(path) writeFileSync(path,JSON.stringify(report,null,2)+'\n');
else console.log(JSON.stringify(report,null,2));
