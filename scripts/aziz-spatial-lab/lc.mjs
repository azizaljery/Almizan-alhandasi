import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const V = await import(R+'dist/villa-layout.mjs'); const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs'); const { lConcept } = await import(R+'dist/aziz-spatial/concept-l.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
for (const c of fx.cases.filter(c=>!c.conflict)) { const b=buildBrief(c.text,{land:c.land}); const prog=V.buildProgram(b.counts,b.requirements);
 const plot={}; const W0=c.land.width-2.5, D0=c.land.length-5; globalThis.__villaDebug={};
 const r=lConcept(prog,W0,D0,V.spatialKit()); const rej=Object.entries(globalThis.__villaDebug).filter(([k,v])=>typeof v==='number'&&!/^(s\.|b\.|f\.)/.test(k)&&k!=='searchMs').sort((a,b)=>b[1]-a[1]).slice(0,3);
 console.log(c.id.padEnd(18),'L cands',r.length, JSON.stringify(rej), r[0]?`best env ${r[0].env.w}x${r[0].env.d} pen ${r[0].pen.toFixed(0)}`:''); }
