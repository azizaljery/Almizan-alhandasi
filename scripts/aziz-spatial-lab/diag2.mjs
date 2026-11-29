import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const V = await import(R+'dist/villa-layout.mjs'); const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
const tot={};
for (const id of ['r25x30-f1-b4w','r20x30-f1-b4m','s22x24-f1-b3','c20x25-f1-b3','l30x30-f1-b5']) { const c=fx.cases.find(x=>x.id===id); const b=buildBrief(c.text,{land:c.land});
 globalThis.__villaDebug={}; V.clearVillaPools?.();
 const req={...b.requirements,tweaks:{...(b.requirements.tweaks||{}),engine:'legacy'}};
 V.generateVillaDesigns({land:c.land,counts:b.counts,requirements:req,keep:40,maxSim:1});
 const d=globalThis.__villaDebug; const rej={}; for(const [k,v] of Object.entries(d)) if(typeof v==='number'&&!/^(s\.|b\.|f\.)/.test(k)) rej[k.replace(/:.*/,'')]=(rej[k.replace(/:.*/,'')]||0)+v;
 console.log(id, JSON.stringify(Object.entries(rej).sort((a,b)=>b[1]-a[1]).slice(0,10)), 'L try/rej', d.diag?.['s.try.L'], d.diag?.['s.rej.L']); }
