// D1 root-cause histogram on the EXACT fixture case: counts of tries/rejections per mode and rejection reasons from the native scorer (no proxy geometry).
import fs from 'node:fs'; import {createHash} from 'node:crypto';
import {buildBrief} from '../dist/shara/brief-engine.mjs'; import {generateVillaDesigns} from '../dist/villa-layout.mjs';
import {rejectionSummary, digest} from './lib/completion03.mjs';
globalThis.__mizanNoDeadline = true;
const raw = fs.readFileSync(new URL('../tests/fixtures/qa-cases.json', import.meta.url)), fx = JSON.parse(raw), id = process.argv[2] || 'n12.5x25-f1-b3';
const c = fx.cases.find(x => x.id === id), b = buildBrief(c.text, {land: c.land});
globalThis.__villaDebug = {};
let err = null, out = null; try { out = generateVillaDesigns({land: c.land, counts: b.counts, requirements: {...b.requirements, tweaks: {engine: 'legacy'}}, keep: 3}); } catch (e) { err = e; }
const d = globalThis.__villaDebug, diag = d.diag || {}, reasons = {}, tries = {}, rej = {};
for (const [k, v] of Object.entries(d)) if (typeof v === 'number' && k !== 'searchMs') reasons[k] = v;
for (const [k, v] of Object.entries(diag)) { if (k.startsWith('s.try.')) tries[k.slice(6)] = v; else if (k.startsWith('s.rej.')) rej[k.slice(6)] = v; }
const report = {case: id, fixtureSha256: createHash('sha256').update(raw).digest('hex'), text: c.text, counts: b.counts, result: err ? {code: err.code, need: err.need, available: err.available} : {designs: out.designs.length},
  triesByMode: tries, rejectedByMode: rej, rejectionReasons: Object.fromEntries(Object.entries(reasons).sort((a, b) => b[1] - a[1])), otherDiag: Object.fromEntries(Object.entries(diag).filter(([k]) => !k.startsWith('s.')))};
report.semanticDigest = digest({r: report.result, t: tries, j: rej, w: report.rejectionReasons});
console.log(JSON.stringify(report, null, 1));
