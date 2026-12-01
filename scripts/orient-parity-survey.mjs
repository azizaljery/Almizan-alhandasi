// Survey: native generation of every case in the frozen set, then the shared parity report on each design. Output: per-class error histogram.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..'),out=process.argv[2];
const {native}=await import(pathToFileURL(path.join(root,'scripts/lib/oc4-native.mjs')).href);const n=await native(root);
const qa=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/qa-cases.json'))).cases,oc=path.join(root,'docs/orient-completion-evidence/oc4/');
const hold=JSON.parse(fs.readFileSync(oc+'holdout.json'));const sets=[...qa.map(c=>({...c,set:'original30'})),...qa.filter(c=>!c.conflict).map(c=>({...c,id:'x26/'+c.id,set:'noconflict26'})),...(Array.isArray(hold)?hold:hold.cases).map(c=>({...c,set:'holdout'}))];
const rows=[],hist={};
for(const c of sets){if(c.set==='noconflict26')continue; // identical inputs to original30 rows; reported through the same designs
 const r=await n.run(c);for(const [i,d] of (r.designs||[]).entries()){const pa=d.axes?.find(a=>a.id==='output-parity'),ve=d.axes?.find(a=>a.id==='ventilation');
  const errs=[];for(const [k,v] of Object.entries(pa?.evidence?.classes||{}))for(const e of v.errors||[])errs.push(k+':'+e.split(':').slice(0,2).join(':'));
  if(pa?.evidence?.manifest==='FAIL')errs.push('manifest');for(const e of errs)hist[e]=(hist[e]||0)+1;
  rows.push({id:c.id,set:c.set,design:i,parity:pa?.value??null,parityStatus:pa?.status,ventilation:ve?.value??null,errs});}
 if(!r.designs?.length)rows.push({id:c.id,set:c.set,design:null,error:r.error?.code||null});}
fs.writeFileSync(out,JSON.stringify({rows,hist},null,1));console.log('designs',rows.filter(r=>r.design!==null).length,'parity1',rows.filter(r=>r.parity===1).length,'parity0',rows.filter(r=>r.parity===0).length,JSON.stringify(hist));
