import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/dist/';
const { architecturalCritic } = await import(R+'sharaa-v3/design-quality.mjs');
const { parseDoc } = await import(R+'draw/doc.mjs');
const agg=(root)=>{ const o={}; for (const eng of ['legacy','hybrid','reference']) { const dir=`${root}/${eng}`; let n=0,rev=0,spill=0; for (const f of fs.readdirSync(dir).filter(f=>f.endsWith('.json'))) { const c=architecturalCritic(parseDoc(fs.readFileSync(`${dir}/${f}`,'utf8'))); n++; rev+=c.summary.review; spill+=c.notes.filter(x=>x.id.startsWith('furniture-spill')).length; } o[eng]={designs:n,review:rev,spill}; } 
 const j=JSON.parse(fs.readFileSync(`${root}/results.json`,'utf8')); let mand=0,met=0,nd=0; for(const r of j.rows) for(const e of Object.values(r.engines)) for(const d of e.designs||[]){nd++; if(d.allMandatoryMet) met++; mand+=(d.mandViolated||[]).length;} o.gates={designs:nd,allMandatoryMet:met,mandViolations:mand}; return o; };
console.log('BEFORE',JSON.stringify(agg('/tmp/claude-0/baseline/qa')));
console.log('AFTER ',JSON.stringify(agg('/tmp/claude-0/after-p1/qa')));
