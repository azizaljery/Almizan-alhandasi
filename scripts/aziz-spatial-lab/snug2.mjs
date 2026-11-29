import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const V = await import(R+'dist/villa-layout.mjs'); const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs');
const { reviewDoc } = await import(R+'dist/draw/review.mjs'); const { architecturalCritic } = await import(R+'dist/sharaa-v3/design-quality.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
const base={wc:.7,basin:.45,shower:.9,fridge:.7}; let tot=0,shrunk=0,spill=0,docs=0; const dd={};
for (const c of fx.cases) { const b=buildBrief(c.text,{land:c.land}); for (const eng of ['legacy','reference']) { const req={...b.requirements,tweaks:{...(b.requirements.tweaks||{}),engine:eng}}; let r; try{ r=c.land.floors===2?V.generateVillaTwoFloors({land:c.land,counts:b.counts,requirements:req,keep:5}):V.generateVillaDesigns({land:c.land,counts:b.counts,requirements:req,keep:5}); }catch{continue;}
 for (const d of r.designs){ docs++; for(const x of d.doc.fixtures||[]) if(base[x.kind]!==undefined){ tot++; if(Math.abs(x.d-base[x.kind])>1e-6){shrunk++; dd[x.kind+' '+x.d]=(dd[x.kind+' '+x.d]||0)+1;} } for(const n of architecturalCritic(d.doc).notes.filter(n=>n.id.startsWith("furniture-spill"))){spill++; const k=/قطعة (\S+)/.exec(n.reason)[1]+" "+n.measured.protrusionM; dd[k]=(dd[k]||0)+1;} } } }
console.log({docs,fixtures:tot,shrunk,spill,dd});
