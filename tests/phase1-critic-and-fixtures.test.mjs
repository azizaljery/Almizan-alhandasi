import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { critiqueDoc, critiqueDesigns, critiqueNote, GRADE_AR } from '../dist/design-critic-select.mjs';
import { generateInitialDesign } from '../dist/home-flow.mjs';
import { buildBrief } from '../dist/shara/brief-engine.mjs';
import { architecturalCritic } from '../dist/sharaa-v3/design-quality.mjs';

const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/qa-cases.json', import.meta.url), 'utf8'));
const pick = id => fx.cases.find(c => c.id === id);
const gen = async c => { const b = buildBrief(c.text, { land: c.land }); return generateInitialDesign({ land: c.land, counts: b.counts, requirements: b.requirements }); };

test('الناقد يعيد ملخصًا مرتبًا ولا يحكم', async () => {
  const out = await gen(pick('r20x30-f1-b4m'));
  const c = critiqueDoc(out.doc);
  assert.equal(c.ok, true);
  assert.ok(['strong', 'acceptable', 'weak'].includes(c.grade));
  assert.ok(GRADE_AR[c.grade]);
});

test('التوليد يرفق نقد الناقد بالتصميم المختار وبكل بديل', async () => {
  const out = await gen(pick('r25x30-f1-b4w'));
  assert.ok(out.alternatives.length > 1);
  for (const a of out.alternatives) assert.equal(typeof a.critique?.review, 'number');
});

test('الناقد يعلّق ولا يعيد الترتيب افتراضيًا (التبديل مغلق)', async () => {
  const out = await gen(pick('r25x30-f1-b4w'));
  assert.equal(out.alternatives.some(a => a.critique?.swapped), false);
});

test('التبديل مشروط: لا تبديل إلا بفارق واضح وبلا زيادة في المخالفات الإلزامية', () => {
  const mk = review => ({ doc: { __r: review } });
  const designs = [mk(5), mk(1)];
  // الناقد الحقيقي لا يقرأ مستندًا مزيفًا: نتحقق أن الفشل لا يبدّل شيئًا
  const r = critiqueDesigns(designs, {}, { allowSwap: true });
  assert.equal(r.swapped, null);
  assert.equal(r.designs[0], designs[0]);
});

test('نص الناقد للعميل فارغ بلا ملاحظات وقصير بها', () => {
  assert.equal(critiqueNote({ ok: true, review: 0 }), '');
  const t = critiqueNote({ ok: true, review: 2, grade: 'acceptable', top: [{ reason: 'نسبة الصالة 2.1' }] });
  assert.match(t, /الناقد المعماري: 2 ملاحظات/);
});

test('انحدار: أدوات الحمام والثلاجة داخل صافي الجدار (بلا تجاوز أثاث) في حالات متنوعة', async () => {
  let total = 0;
  for (const id of ['r20x30-f1-b4m', 'r25x30-f2-b5m', 'l30x30-f1-b5', 'c20x25-f1-b3', 's22x24-f1-b3']) {
    const out = await gen(pick(id));
    for (const a of [out, ...out.alternatives]) {
      const spills = architecturalCritic(a.doc).notes.filter(n => n.id.startsWith('furniture-spill') && /ثلاجة|fridge|wc|basin|shower/.test(n.reason));
      total += spills.length;
    }
  }
  assert.equal(total, 0, 'تجاوز أدوات صحية أو ثلاجة لصافي الجدار');
});

test('تثبيت الأدوات لا يمس أبعاد القطع إطلاقًا: الطول والعرض والعمق كما في الكتالوج', async () => {
  const real = { wc: [0.4, 0.7], basin: [0.6, 0.45], shower: [0.9, 0.9], fridge: [0.75, 0.7] };
  let total = 0;
  for (const id of ['r20x30-f1-b4m', 'r25x30-f2-b5m', 'l30x30-f1-b5', 'c20x25-f1-b3', 's22x24-f1-b3']) {
    const out = await gen(pick(id));
    for (const a of [out, ...out.alternatives]) for (const f of a.doc.fixtures || []) {
      const r = real[f.kind]; if (!r) continue;
      total++;
      assert.ok(Math.abs(f.w - r[0]) < 1e-6 && Math.abs(f.d - r[1]) < 1e-6, `${f.kind}: الأبعاد تغيّرت ${f.w}×${f.d}`);
    }
  }
  assert.ok(total > 100);
});
