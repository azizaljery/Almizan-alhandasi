import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const V = await import(R+'dist/villa-layout.mjs'); const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs');
const { parseDoc } = await import(R+'dist/draw/doc.mjs'); const { scorePlan } = await import(R+'dist/plan-score.mjs');
const { architecturalCritic } = await import(R+'dist/sharaa-v3/design-quality.mjs');
const { designSignature, signatureSimilarity } = await import(R+'dist/design-signature.mjs');
const { defectsOfDoc } = await import(R+'tests/helpers/qa-defects.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
const rows=[]; const allPool=[];
for (const c of fx.cases) { const b=buildBrief(c.text,{land:c.land});
 for (const eng of ['legacy','reference']) {
  const req={...b.requirements,tweaks:{...(b.requirements.tweaks||{}),engine:eng}};
  const args={land:c.land,counts:b.counts,requirements:req,keep:40,maxSim:1};
  let r; try { r = c.land.floors===2? V.generateVillaTwoFloors(args): V.generateVillaDesigns(args); } catch(e){ rows.push({id:c.id,eng,n:0,err:e.code}); continue; }
  const ds=r.designs; const sigs=ds.map(d=>{try{return designSignature(parseDoc(typeof d.doc==='string'?d.doc:JSON.stringify(d.doc)))}catch{return null}});
  const keptS=[]; sigs.forEach(s=>{ if(s && keptS.every(k=>!signatureSimilarity(k,s).copy)) keptS.push(s); });
  const macros=new Set(ds.map(d=>{try{return JSON.stringify(V.macroSig(JSON.parse(typeof d.doc==='string'?d.doc:JSON.stringify(d.doc))))}catch{return null}}));
  const modes={}; ds.forEach(d=>{const m=d.refId||d.mode; modes[m]=(modes[m]||0)+1;});
  const scores=ds.map(d=>{try{return scorePlan(parseDoc(typeof d.doc==='string'?d.doc:JSON.stringify(d.doc)),{ledger:[],site:null}).total}catch{return null}}).filter(x=>x!=null);
  const crit=ds.map(d=>architecturalCritic(parseDoc(typeof d.doc==='string'?d.doc:JSON.stringify(d.doc))).summary.review);
  rows.push({id:c.id,eng,n:ds.length,uniqSig:keptS.length,uniqMacro:macros.size,modes:Object.keys(modes).length,scMin:Math.min(...scores),scMax:Math.max(...scores),critMin:Math.min(...crit),critMax:Math.max(...crit),modeList:modes});
 } }
fs.writeFileSync('/tmp/claude-0/pool.json',JSON.stringify(rows));
console.table(rows.map(({modeList,...r})=>r));
