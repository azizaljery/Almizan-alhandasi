// node scripts/orient-perf-lab.mjs --out <file.json> [--runs 7] [--budgets budgets.json] [--cases id1,id2] [--compare before.json --max-ratio 1.25]
// Measures on THIS device only; a result from another device profile is never compared. No budget is built in: pass --budgets
// ({metric:{unit,p95,minSamples}}) or the run reports MEASURED_NO_BUDGET. Cold = first call in the process, warm = later calls.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {evaluate,compareRuns} from './lib/perf-stats.mjs';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..'),load=f=>import(pathToFileURL(path.join(root,f)));
const argv=process.argv.slice(2),opt=(k,d)=>{const i=argv.indexOf(k);return i<0?d:argv[i+1];};
const runs=Number(opt('--runs','7')),out=opt('--out'),caseIds=(opt('--cases','')||'').split(',').filter(Boolean);
if(!out||!Number.isInteger(runs)||runs<1||runs>50)throw Error('Expected --out and --runs 1..50');
const THREE=await load('dist/vendor/three.module.js'),{planSheet}=await load('dist/draw/plan-sheet.mjs'),{planDxf}=await load('dist/draw/dxf-pro.mjs'),{buildBuildingScene}=await load('dist/draw/scene3d.mjs');
const E=await load('dist/draw/output-elements.mjs'),V=await load('dist/villa-layout.mjs'),{buildBrief}=await load('dist/shara/brief-engine.mjs');
const ms=()=>Number(process.hrtime.bigint())/1e6,mb=()=>process.memoryUsage().rss/1048576;
const time=fn=>{const t=ms(),r=fn();return [ms()-t,r];};
const samples={};const push=(name,unit,v)=>((samples[name]??={unit,values:[]}).values.push(v));
const docs=['flow-30x20-doc.json','flow-court-doc.json'].map(f=>[f,JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures',f),'utf8'))]);
let peak=mb();
for(const [name,doc] of docs){
 const key=name.replace(/-doc\.json$/,'');
 for(let i=0;i<runs;i++){
  const phase=i===0?'cold':'warm';
  const [tScene,built]=time(()=>buildBuildingScene(doc,THREE,{textures:false,interior:false}));
  try{
   const [tDxf]=time(()=>doc.levels.map(l=>planDxf(doc,{levelId:l.id}).text));
   const [tSvg]=time(()=>doc.levels.map(l=>planSheet(doc,{levelId:l.id}).svg));
   const dxf=doc.levels.map(l=>planDxf(doc,{levelId:l.id}).text),svg=doc.levels.map(l=>planSheet(doc,{levelId:l.id}).svg);
   const [tExtract]=time(()=>{dxf.forEach(t=>{E.wallsFromDxf(t);E.openingsFromDxf(t);E.stairsFromDxf(t);E.fixturesFromDxf(t);});svg.forEach(t=>{E.wallsFromSvg(t);E.openingsFromSvg(t);});E.wallsFromScene(built.group);E.openingsFromScene(built.group);E.fixturesFromScene(built.group);});
   push(`${key}.scene.${phase}`,'ms',tScene);push(`${key}.dxf.${phase}`,'ms',tDxf);push(`${key}.svg.${phase}`,'ms',tSvg);push(`${key}.parityExtract.${phase}`,'ms',tExtract);
  }finally{built.dispose();}
  peak=Math.max(peak,mb());
 }
}
const fx=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/qa-cases.json'),'utf8'));
const attempt=c=>{const b=buildBrief(c.text,{land:c.land}),args={land:c.land,counts:b.counts,requirements:b.requirements,keep:5};try{const r=c.land.floors===2?V.generateVillaTwoFloors(args):V.generateVillaDesigns(args);return (r?.designs||r||[]).length?null:'NO_DESIGN';}catch(e){return e.code||'ERR';}};
// Cases that do not generate are listed, never silently skipped; timing is only taken on cases that return designs.
const generation=[],cases=[];
for(const c of fx.cases){if(caseIds.length&&!caseIds.includes(c.id))continue;if(cases.length>=3)break;const why=attempt(c);if(why)generation.push({case:c.id,state:'NOT_GENERATED_NOT_TIMED',code:why});else cases.push(c);}
for(const c of cases){
 const b=buildBrief(c.text,{land:c.land});
 for(let i=0;i<runs;i++){
  const phase=i===0?'cold':'warm',args={land:c.land,counts:b.counts,requirements:b.requirements,keep:5};
  const t=ms();let state='GENERATED',n=0,code=null;
  try{const r=c.land.floors===2?V.generateVillaTwoFloors(args):V.generateVillaDesigns(args);n=(r?.designs||r||[]).length||0;if(!n)state='NO_DESIGN';}catch(e){state='THROWN';code=e.code||'ERR';}
  const d=ms()-t;if(state==='GENERATED')push(`generate.${c.id}.${phase}`,'ms',d);else generation.push({case:c.id,run:i,state,code,ms:d});
  peak=Math.max(peak,mb());
 }
}
// A budget file is optional; absent metrics are reported as measured, never as passed.
const budgets=opt('--budgets')?JSON.parse(fs.readFileSync(opt('--budgets'),'utf8')):{};
const profile={node:process.version,platform:process.platform,arch:process.arch,cpuModel:os.cpus()[0]?.model||'unknown',cores:os.cpus().length,totalMemoryMB:Math.round(os.totalmem()/1048576)};
const result={schema:'orient-perf/1',commit:null,runsPerMetric:runs,profile,peakRssMB:Math.round(peak),...evaluate(samples,budgets),generationNotGenerated:generation,
 notMeasured:['3D->outputs capture on a real GPU/device (see docs: capture instrumentation)','worker round trip in a browser','network transfer'],capturedAt:new Date().toISOString()};
try{result.commit=(await import('node:child_process')).execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();}catch{}
if(opt('--compare')){const before=JSON.parse(fs.readFileSync(opt('--compare'),'utf8'));result.comparison=compareRuns(before,result,{maxRatio:Number(opt('--max-ratio'))});}
fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');
console.log(result.status,'metrics',Object.keys(result.metrics).length,'peakRssMB',result.peakRssMB,result.comparison?.status||'');
