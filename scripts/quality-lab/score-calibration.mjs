// Compare controlled changes to one generated plan. These are diagnostic
// experiments, not a claim that a high score certifies architectural quality.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildBrief } from '../../dist/shara/brief-engine.mjs';
import { generateVillaDesigns } from '../../dist/villa-layout.mjs';
import { scoreDesign } from '../../dist/design-session.mjs';
import { architecturalCritic, evidenceFromDesign } from '../../dist/sharaa-v3/design-quality.mjs';
import { analyzeDesign, walkPath } from '../../dist/sharaa-v3/relations.mjs';
import { analyzeDoc } from '../../dist/draw/digest.mjs';
import { reviewDoc, swingSectors, sectorPoints } from '../../dist/draw/review.mjs';

const cases=JSON.parse(readFileSync(new URL('../../tests/fixtures/qa-cases.json',import.meta.url))).cases;
const profile=cases.find(item=>item.id==='r20x20-f1-b3');
const {counts,requirements}=buildBrief(profile.text,{land:profile.land});
const result=generateVillaDesigns({land:profile.land,counts,requirements,keep:1});
const original=result.designs[0].doc;
const fixture=original.fixtures.find(item=>item.kind!=='rug' && item.h>=0.1);
if(!fixture) throw Error('The calibration plan has no suitable furniture');
const overlap={...original,fixtures:[...original.fixtures,{...fixture,id:'calibration-overlap'}]};
let blockedDoor;
const relations=analyzeDesign(original);
const kitchen=relations.rooms.find(room=>room.type==='kitchen');
const dining=relations.rooms.find(room=>room.type==='dining');
const serviceDoors=new Set(kitchen && dining ? walkPath(relations,kitchen.id,dining.id)?.doorIds || [] : []);
if(!serviceDoors.size) throw Error('The calibration plan has no measured kitchen-to-dining path');
for(const level of analyzeDoc(original).levels){
  for(const opening of level.openings){
    if(!opening.left || !opening.right || !serviceDoors.has(opening.id)) continue;
    const sector=swingSectors(opening)[0];
    if(!sector) continue;
    const point=sectorPoints(sector)[4];
    const obstacle={...fixture,id:'calibration-door-block',level:level.level.id,x:point.x,y:point.y,w:.6,d:.6,h:1,rot:0};
    const candidate={...original,fixtures:[...original.fixtures,obstacle]};
    if(reviewDoc(candidate,{only:['SWING_BLOCKED']}).some(issue=>issue.targetIds.includes(obstacle.id))){
      blockedDoor=candidate;
      break;
    }
  }
  if(blockedDoor) break;
}
if(!blockedDoor) throw Error('Could not construct a measured door obstruction');
const edits=[
  ['original',original],
  ['rename_living',{...original,labels:original.labels.map(label=>label.type==='living'?{...label,name:'جلسة عائلية'}:label)}],
  ['remove_windows',{...original,openings:original.openings.filter(opening=>!opening.kind.startsWith('window'))}],
  ['remove_furniture',{...original,fixtures:[]}],
  ['overlap_furniture',overlap],
  ['block_door_swing',blockedDoor],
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
  const furnishing=critic.notes.filter(note=>note.area==='furniture');
  const drawingIssues=reviewDoc(doc,{only:['SWING_BLOCKED','FIXTURE_OVERLAP']});
  return {name,total:score.total,parts:score.parts.map(({id,score,weight})=>({id,score,weight})),
    critic:critic.summary,rooms:model.levels.flatMap(level=>level.rooms).length,
    fixtures:doc.fixtures.length,openings:doc.openings.length,
    furnishing,paths:evidenceFromDesign(analyzeDesign(doc)).paths,
    drawingIssues:drawingIssues.map(({code,message,targetIds})=>({code,message,targetIds}))};
});
const report={case:profile.id,land:profile.land,interpretation:'Controlled edits preserve the room boundaries. Furniture removal is a sensitivity probe, not an architectural improvement.',results:output};
const path=process.argv[2];
if(path) writeFileSync(path,JSON.stringify(report,null,2)+'\n');
else console.log(JSON.stringify(report,null,2));
