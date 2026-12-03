import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { serialize } from '../dist/draw/doc.mjs';
import { profileOf, critique, explainScenario } from '../dist/architect-critic.mjs';
import { runScenario, quickScenarios } from '../dist/what-if.mjs';

const land = { width: 20, length: 30, floors: 1, streets: ['s'], entries: ['s'] };
const out = generateVillaDesigns({ land, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 2 });
const session = { input: { land, requirements: {} }, designs: out.designs.map(d => ({ doc: serialize(d.doc) })), current: 0, locks: [] };

test('الناقد: يقارن بمقاييس فعلية ويعلل الحكم', () => {
  const pa = profileOf(session, session.designs[0].doc), pb = profileOf(session, session.designs[1].doc);
  const k = critique(pa, pb, { a: 'أ', b: 'ب' });
  assert.ok(k.rows.length >= 5); assert.ok(typeof k.headline === 'string' && k.headline.length > 5);
  for (const r of k.rows) assert.ok(r.winner === null || r.why.length > 0);
});
test('الناقد: المخالفة الإلزامية لا تغطيها درجة أعلى', () => {
  const base = profileOf(session, session.designs[0].doc);
  const bad = { ...base, total: 100, mandatory: [{ id: 'x' }] }, good = { ...base, total: 10, mandatory: [] };
  const k = critique(bad, good, { a: 'أ', b: 'ب' });
  assert.equal(k.verdict, 'b'); assert.match(k.reason, /إلزامية/);
});
test('الناقد: يشرح السيناريو ويعلن جهل التكلفة بلا أسعار', () => {
  const sc = runScenario(session, quickScenarios(out.designs[0].doc)[0]);
  const ex = explainScenario(sc); assert.ok(ex.lines.length >= 2); assert.ok(ex.lines.some(l => /غير معروف|بأسعارك/.test(l)));
});
