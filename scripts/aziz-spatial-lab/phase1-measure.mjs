import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const { generateInitialDesign } = await import(R+'dist/home-flow.mjs');
const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs');
const { critiqueDoc } = await import(R+'dist/design-critic-select.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
const rows=[]; let sw=0, ok=0, sumB=0, sumA=0;
for (const c of fx.cases) {
  const b = buildBrief(c.text,{land:c.land}); const t0=Date.now();
  try {
    const out = await generateInitialDesign({ land:c.land, counts:b.counts, requirements:b.requirements });
    const after = out.alternatives?.[0]?.critique || critiqueDoc(out.doc);
    const sp = out.alternatives?.[0]?.critique?.swapped;
    const before = sp ? sp.reviewBefore : after.review; ok++; sumB+=before; sumA+=after.review; if (sp) sw++;
    rows.push({id:c.id,before,after:after.review,swapped:!!sp,ms:Date.now()-t0,alts:out.alternatives?.length});
  } catch(e){ rows.push({id:c.id,err:e.code||'ERR'}); }
}
console.table(rows);
console.log({designed:ok, swapped:sw, avgBefore:(sumB/ok).toFixed(2), avgAfter:(sumA/ok).toFixed(2)});
fs.writeFileSync('/tmp/claude-0/phase1-after.json',JSON.stringify(rows));
