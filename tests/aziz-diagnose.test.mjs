import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { serialize } from '../dist/draw/doc.mjs';
import { diagnose, selfCorrect } from '../dist/aziz-diagnose.mjs';

const land = { width: 15, length: 30, floors: 1, streets: ['s'], entries: ['s'] };
const designs = generateVillaDesigns({ land, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 3 }).designs;

test('التشخيص: كل ملاحظة لها سبب، والإصلاح الموضعي عمليات أصلية، وما لا يُصلح يُقال لماذا', () => {
  for (const d of designs) for (const it of diagnose(d.doc).items) {
    assert.ok(it.problem); assert.ok(it.repairable ? it.specs.length > 0 : typeof it.needs === 'string');
    for (const sp of it.specs) assert.ok(['relocate', 'window', 'connect', 'enlarge', 'shrink', 'resnug', 'move-fixture'].includes(sp.op));
    for (const sp of it.specs.filter(x => x.op === 'relocate')) assert.ok(sp.to, 'نقل باب دورة المياه إلى ممر فقط');
  }
});
test('التصحيح الذاتي: محدود بالميزانية، لا يغيّر الجلسة، ولا يقبل إلا تحسنًا بلا ضرر', () => {
  for (const d of designs) {
    const s = { input: { land, requirements: {} }, designs: [{ doc: serialize(d.doc) }], current: 0, locks: [] }, before = JSON.stringify(s);
    const r = selfCorrect(s, { units: 3 });
    assert.equal(JSON.stringify(s), before); assert.ok(r.used <= 3); assert.equal(r.engineeringApproval, false);
    for (const t of r.trace.filter(x => x.accepted)) { assert.equal(t.harmed, 0); assert.ok(t.fixed > 0); assert.ok(t.dScore >= 0); }
    if (r.best) assert.equal(r.best.status, 'ready');
  }
});
