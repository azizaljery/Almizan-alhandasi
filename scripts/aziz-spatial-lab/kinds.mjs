import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const { generateInitialDesign } = await import(R+'dist/home-flow.mjs');
const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs');
const { architecturalCritic } = await import(R+'dist/sharaa-v3/design-quality.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
const k={}, ex=[];
for (const c of fx.cases) { const b=buildBrief(c.text,{land:c.land}); try { const out=await generateInitialDesign({land:c.land,counts:b.counts,requirements:b.requirements});
 for (const a of [out, ...(out.alternatives||[])]) for(const n of architecturalCritic(a.doc).notes.filter(n=>n.id.startsWith('furniture-spill'))){ const kind=/قطعة (\S+)/.exec(n.reason)[1]; const key=kind+' '+n.measured.protrusionM; k[key]=(k[key]||0)+1; } } catch{} }
console.log(Object.entries(k).sort((a,b)=>b[1]-a[1]).slice(0,12));
