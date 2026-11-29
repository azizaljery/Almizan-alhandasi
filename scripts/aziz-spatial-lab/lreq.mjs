import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const V = await import(R+'dist/villa-layout.mjs'); const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
const out=[];
for (const c of fx.cases.filter(c=>!c.conflict)) for (const shape of ['L','U']) { const txt=c.text+(shape==='L'?' وأريد التصميم على شكل حرف L':' وأريد التصميم على شكل حرف U حول فناء'); const b=buildBrief(txt,{land:c.land});
  const want=V.wantedShape(V.buildProgram(b.counts,b.requirements));
  const row={id:c.id,ask:shape,detected:want}; for (const eng of ['legacy','reference']) { const req={...b.requirements,tweaks:{...(b.requirements.tweaks||{}),engine:eng}}; try{ const r=c.land.floors===2?V.generateVillaTwoFloors({land:c.land,counts:b.counts,requirements:req,keep:6}):V.generateVillaDesigns({land:c.land,counts:b.counts,requirements:req,keep:6}); row[eng]=r.designs.map(d=>d.refId||d.mode).join(','); }catch(e){ row[eng]='✗'+(e.code||''); } }
  out.push(row); }
console.table(out);
const hit=(k,e)=>out.filter(r=>r.ask===k&&/(^|,)(L|spine-L|U|spine-U|front-court-U|court)/.test(r[e]||'')&&r.ask===k).length;
console.log('L asked:',out.filter(r=>r.ask==='L').length,'detected',out.filter(r=>r.ask==='L'&&r.detected==='L').length,'legacy has L',out.filter(r=>r.ask==='L'&&/(^|,)L(,|$)/.test(r.legacy)).length,'ref has spine-L',out.filter(r=>r.ask==='L'&&/spine-L/.test(r.reference)).length);
console.log('U asked:',out.filter(r=>r.ask==='U').length,'detected',out.filter(r=>r.ask==='U'&&r.detected).length, 'detectedVals',[...new Set(out.filter(r=>r.ask==='U').map(r=>r.detected))]);
