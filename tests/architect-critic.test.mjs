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

test('Pareto: الإلزامي مستبعد، والمجهول للمراجعة، والمتفوَّق عليه يُذكر من تفوّق عليه', async () => {
  const { paretoFront } = await import('../dist/architect-critic.mjs');
  const P = (total, warn, g, f, c, mand = 0) => ({ total, warnings: Array(warn).fill(0), mandatory: Array(mand).fill(0), paths: { guest: g, food: f }, circulation: c });
  const r = paretoFront([{ index: 0, profile: P(80, 2, 10, 8, 20) }, { index: 1, profile: P(70, 3, 12, 9, 22) }, { index: 2, profile: P(75, 1, 14, 6, 25) }, { index: 3, profile: P(99, 0, 1, 1, 1, 1) }, { index: 4, profile: P(90, 0, null, 5, 10) }]);
  assert.deepEqual(r.front.sort(), [0, 2]); assert.deepEqual(r.dominated, [{ index: 1, by: [0] }]); assert.deepEqual(r.rejected, [3]); assert.deepEqual(r.review, [4]);
});

test('Pareto: لكل بديل على الواجهة سبب تفوقه وما يتنازل عنه', async () => {
  const { paretoFront } = await import('../dist/architect-critic.mjs');
  const P = (total, warn, g, f, c) => ({ total, warnings: Array(warn).fill(0), mandatory: [], paths: { guest: g, food: f }, circulation: c });
  const r = paretoFront([{ index: 0, profile: P(80, 2, 10, 8, 20) }, { index: 2, profile: P(75, 1, 14, 6, 25) }]);
  const a = r.explain.find(x => x.index === 0), b = r.explain.find(x => x.index === 2);
  assert.ok(a.wins.some(w => /الميزان/.test(w)) && a.concedes.some(c => /تحذيرات/.test(c.axis) && c.other === 2));
  assert.ok(b.wins.some(w => /الطعام/.test(w)) && b.concedes.some(c => /الميزان/.test(c.axis)));
});

test('Pareto: الواجهة ذات العضو الواحد تشرح تفوقه على كل بديل يهيمن عليه بالأرقام', async () => {
  const { paretoFront } = await import('../dist/architect-critic.mjs');
  const P = (total, warn, g, f, c) => ({ total, warnings: Array(warn).fill(0), mandatory: [], paths: { guest: g, food: f }, circulation: c });
  const r = paretoFront([{ index: 0, profile: P(80, 1, 10, 6, 20) }, { index: 1, profile: P(70, 3, 12, 9, 22) }, { index: 2, profile: P(80, 2, 10, 6, 20) }]);
  assert.deepEqual(r.front, [0]);
  const x = r.explain[0];
  assert.equal(x.sole, true); assert.equal(x.wins.length, 0, 'لا منافس على الواجهة');
  assert.deepEqual(x.dominates.map(d => d.index).sort(), [1, 2]);
  assert.ok(x.dominates.find(d => d.index === 2).axes.length === 1 && /تحذيرات/.test(x.dominates.find(d => d.index === 2).axes[0]), 'يتفوق على البديل 2 في التحذيرات فقط');
});
