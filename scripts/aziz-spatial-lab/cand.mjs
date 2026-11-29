import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const V = await import(R+'dist/villa-layout.mjs'); const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
const c=fx.cases.find(x=>x.id==='r25x30-f1-b4w'); const b=buildBrief(c.text,{land:c.land}); const prog=V.buildProgram(b.counts,b.requirements);
const out=V.searchLayouts({...prog,caps:false},22,26,{keep:2,only:'L'}); console.log(out.length);
const k=out[0]; console.log(Object.keys(k)); 
console.log(JSON.stringify({mode:k.mode,pen:k.pen,pat:k.pat,sig:k.sig,meta:k.meta,circ:k.circ, placed:k.placed.map(p=>({kind:p.block.kind,id:p.block.id,area:p.block.area,name:p.block.name,r:p.r}))},null,0).slice(0,2500));
console.log(Object.keys(k.placed[0].block));
