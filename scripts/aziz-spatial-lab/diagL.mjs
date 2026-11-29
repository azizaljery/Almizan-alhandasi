import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const V = await import(R+'dist/villa-layout.mjs'); const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
const c=fx.cases.find(x=>x.id==='r25x30-f1-b4w'); const b=buildBrief(c.text,{land:c.land});
const program=V.buildProgram(b.counts,b.requirements);
for (const [W,D] of [[19,23],[21,25],[16,20]]) { globalThis.__villaDebug={}; const out=V.searchLayouts(program,W,D,{keep:8,only:'L'}); const d=globalThis.__villaDebug; const rej=Object.entries(d).filter(([k,v])=>typeof v==='number'&&!/^(s\.|b\.|f\.)/.test(k)&&k!=='searchMs').sort((a,b)=>b[1]-a[1]).slice(0,6); console.log(W,D,'L results',out.length, JSON.stringify(d.diag), JSON.stringify(rej)); }
const t2=buildBrief(c.text+' وأريد التصميم على شكل L',{land:c.land}); console.log('wantedShape', V.wantedShape(V.buildProgram(t2.counts,t2.requirements)));
const req={...t2.requirements,tweaks:{...(t2.requirements.tweaks||{}),engine:'legacy'}};
const r=V.generateVillaDesigns({land:c.land,counts:t2.counts,requirements:req,keep:8}); console.log('with L request modes', r.designs.map(d=>d.mode));
