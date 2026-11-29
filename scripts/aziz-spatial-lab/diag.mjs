import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const V = await import(R+'dist/villa-layout.mjs'); const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
for (const id of ['r25x30-f1-b4w','r20x30-f1-b4m','s22x24-f1-b3']) { const c=fx.cases.find(x=>x.id===id); const b=buildBrief(c.text,{land:c.land});
 globalThis.__villaDebug={}; V.clearVillaPools?.();
 const req={...b.requirements,tweaks:{...(b.requirements.tweaks||{}),engine:'legacy'}};
 const r=V.generateVillaDesigns({land:c.land,counts:b.counts,requirements:req,keep:40,maxSim:1});
 console.log(id,'designs',r.designs.length,JSON.stringify(globalThis.__villaDebug.diag)); console.log(JSON.stringify(r.search||null).slice(0,500)); }
