// node scripts/spatial-lab.mjs <checkout> <output-dir>
// Same inputs for the candidate commit and the development branch. No production writes.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const [rootArg, outArg] = process.argv.slice(2);
if(!rootArg || !outArg) throw Error('Expected checkout and output directory');
const root=path.resolve(rootArg), out=path.resolve(outArg);
const load=file=>import(pathToFileURL(path.join(root,file)));
const {buildProgram,referenceKit,spatialKit,realizeLayout}=await load('dist/villa-layout.mjs');
const kit=referenceKit();
const {buildBrief}=await load('dist/shara/brief-engine.mjs');
const {lConcept}=await load('dist/aziz-spatial/concept-l.mjs');
const spatial=fs.existsSync(path.join(root,'dist/aziz-spatial/search.mjs'))?await load('dist/aziz-spatial/search.mjs'):null;
const {planSheet}=await load('dist/draw/plan-sheet.mjs');
const {planDxf}=await load('dist/draw/dxf-pro.mjs');
const {buildingModel}=await load('dist/draw/building-model.mjs');
const {reviewDesign}=await load('dist/design-review.mjs');
const {critiqueDoc}=await load('dist/design-critic-select.mjs');
const {scorePlan}=await load('dist/plan-score.mjs');
const cases=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/qa-cases.json'))).cases;
for(const [id,width,length,side] of [['holdout-west',23,29,'w'],['holdout-north',18,34,'n'],['holdout-south',27,23,'s']]){
  const profile=cases.find(c=>c.id==='r20x20-f1-b3');
  cases.push({...profile,id,land:{...profile.land,width,length,streets:[side],entries:[side]}});
}
fs.mkdirSync(out,{recursive:true});
const results=[];
for(const {id,land,text,conflict} of cases){
 const brief=buildBrief(text,{land}), program=buildProgram(brief.counts,brief.requirements);
 const plot=kit.validatePlot({...land,streets:Object.fromEntries(land.streets.map(s=>[s,true])),entry:land.entries[0]});
 const fp=kit.generatorFootprint(land,plot), side=['e','w'].includes(plot.entry);
 const W=side?fp.h:fp.w,D=side?fp.w:fp.h;
 program.entry=plot.entry;
 for(const shape of spatial?['L','U','courtyard']:['L']){
  const started=performance.now();
  const row={id,shape,floors:land.floors,conflict:!!conflict,available:{W,D},built:0,geometryPassed:0,mandatoryPassed:0,rejected:{},samples:[]};
  const record=reason=>row.rejected[reason]=(row.rejected[reason]||0)+1;
  const legacyReasons={};
  let candidates;
  if(spatial){
    const result=spatial.searchSpatial(program,W,D,spatialKit(),{shape});
    candidates=result.candidates;row.search=result.diagnostics;
  } else {
    globalThis.__villaDebug=legacyReasons;
    try { candidates=lConcept(program,W,D,spatialKit()); } finally {delete globalThis.__villaDebug;}
    row.search={rejections:legacyReasons};
  }
  row.candidates=candidates.length;
  row.patterns=candidates.map(c=>c.sig);
  // Count the original isolated search even on two-storey inputs, but never count
  // the single-storey geometry as a two-storey design.
  if(land.floors!==1) record('IMPLEMENTATION_LIMITATION/vertical-core');
  else for(const c of candidates){
    const layout=realizeLayout(c,program,c.env.w,c.env.d);
    const raw=kit.layoutToDoc(layout,{land,plot,fp,entry:plot.entry,ox:c.env.ox,Wfull:W});
    row.built++;
    const check=kit.checkDoc(raw);
    if(!check.ok){check.problems.forEach(record);continue;}
    const doc=kit.settleDoors(kit.relaxFixtures(raw)), q=kit.quality(doc,{bedrooms:program.counts.bedrooms});
    if(q.reject){Object.keys(q.issues).forEach(record);continue;}
    row.geometryPassed++;
    const review=reviewDesign(doc,{land,entry:plot.entry,requirements:brief.requirements});
    const issues=review.findings.filter(f=>f.severity==='mandatory' && f.state!=='verified');
    if(!issues.length) row.mandatoryPassed++;
    issues.forEach(f=>record(f.id+'/'+f.state));
    if(row.samples.length) continue;
    const model=buildingModel(doc), cad=planDxf(doc,{model});
    const svg=id+'-'+shape+'.svg';
    fs.writeFileSync(path.join(out,svg),planSheet(doc).svg);
    row.samples.push({svg,mandatoryIssues:issues.map(f=>f.id),score:scorePlan(doc).total,critic:critiqueDoc(doc),walls:model.levels[0].walls.length,openings:model.levels[0].openings.length,cadBytes:Buffer.byteLength(cad.text)});
  }
  row.ms=Math.round(performance.now()-started);
  results.push(row);
 }
}
fs.writeFileSync(path.join(out,'cases.json'),JSON.stringify(results,null,2));
