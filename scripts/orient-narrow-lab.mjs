// node scripts/orient-narrow-lab.mjs --out <file.json> [--cases id1,id2]
// Classifies every case in tests/fixtures/qa-cases.json by what the product does today, with the numbers behind it.
// States: SATISFIED_DEFAULT (no reduction), SATISFIED_WITH_LADDER (non-asked sizes/items reduced, listed),
//         NEEDS_CLIENT_DECISION (no design that keeps every request; isolated verified options exist, none installed; includes the isolated proposal),
//         UNRESOLVED (no design and no verified option; the search ran and is NOT a proof of impossibility).
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..'),load=f=>import(pathToFileURL(path.join(root,f)));
const {generateInitialDesign,diagnoseFit}=await load('dist/home-flow.mjs'),{buildBrief}=await load('dist/shara/brief-engine.mjs');
const argv=process.argv.slice(2),opt=(k,d)=>{const i=argv.indexOf(k);return i<0?d:argv[i+1];},out=opt('--out'),only=(opt('--cases','')||'').split(',').filter(Boolean);
if(!out)throw Error('Expected --out');
const fx=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/qa-cases.json'),'utf8')),rows=[];
for(const c of fx.cases){
 if(only.length&&!only.includes(c.id))continue;
 const b=buildBrief(c.text,{land:c.land}),a={land:c.land,counts:b.counts,requirements:b.requirements,idea:c.text,rooms:[]};
 const row={id:c.id,group:c.group,floors:c.land.floors,counts:b.counts};const t=Date.now();
 try{
  const o=await generateInitialDesign(structuredClone(a)),applied=(o.fit?.applied||[]).map(x=>({id:x.id,kind:x.kind,label:x.label,asked:x.asked}));
  Object.assign(row,{state:applied.length||o.fit?.floors&&o.fit.floors!==o.fit.floorsAsked?.floors?'SATISFIED_WITH_LADDER':'SATISFIED_DEFAULT',reductions:applied,floorsDelivered:o.floors||o.fit?.floors||null,ms:Date.now()-t});
 }catch(e){
  row.error={code:e.code||'ERR',message:String(e.message).slice(0,160)};
  if(e.code!=='FIT_IMPOSSIBLE'){row.state='UNEXPECTED_ERROR';rows.push(row);continue;}
  const d=await diagnoseFit({land:c.land,counts:b.counts,requirements:b.requirements}),ok=d.options.filter(o=>o.ok);
  const hall=d.options.find(o=>o.kind==='hall');
  row.diagnosis={net:d.facts.net,required:d.facts.required,share:Math.round(d.facts.share*100)/100,areaBound:d.facts.areaBound,hallSearch:d.facts.hallSearch,
   verifiedOptions:ok.map(o=>({kind:o.kind,field:o.field,label:o.label,requiresApproval:!!o.requiresApproval})),triedOptions:d.options.length};
  row.state=ok.length?'NEEDS_CLIENT_DECISION':'UNRESOLVED';row.hallRelaxFound=!!hall?.ok;row.proposalOffered=d.options.some(o=>o.kind==='proposal'&&o.ok);row.proposalRelaxes=d.options.find(o=>o.kind==='proposal')?.relaxedAsked||null;row.ms=Date.now()-t;
 }
 rows.push(row);
}
const count=s=>rows.filter(r=>r.state===s).length,summary={cases:rows.length,SATISFIED_DEFAULT:count('SATISFIED_DEFAULT'),SATISFIED_WITH_LADDER:count('SATISFIED_WITH_LADDER'),NEEDS_CLIENT_DECISION:count('NEEDS_CLIENT_DECISION'),UNRESOLVED:count('UNRESOLVED'),UNEXPECTED_ERROR:count('UNEXPECTED_ERROR'),hallRelaxOffered:rows.filter(r=>r.hallRelaxFound).length,proposalOffered:rows.filter(r=>r.proposalOffered).length};
const result={schema:'orient-narrow-lab/1',policy:'search first for all requirements; diagnose; isolated alternatives; no reduction of a client request without explicit approval',summary,rows,
 note:'UNRESOLVED means the search found nothing; it is not a proof that no design exists. Hall relaxation is capped at the owner-set 1:5 and gated by the measured plan.',capturedAt:new Date().toISOString()};
fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(summary));
