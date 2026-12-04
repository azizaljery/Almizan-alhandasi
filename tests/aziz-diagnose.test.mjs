import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { serialize } from '../dist/draw/doc.mjs';
import { diagnose, selfCorrect } from '../dist/aziz-diagnose.mjs';
import { OPS, runScenario } from '../dist/what-if.mjs';
import { docToLegacy } from '../dist/draw/export-legacy.mjs';
import { assessOpenings } from '../dist/opening-aware.mjs';
import { measureRelations } from '../dist/relationship-guardian.mjs';
import { ruleInfo } from '../dist/code-rules.mjs';

const land = { width: 15, length: 30, floors: 1, streets: ['s'], entries: ['s'] };
const designs = generateVillaDesigns({ land, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 3 }).designs;

test('التشخيص: كل ملاحظة لها سبب، والإصلاح الموضعي عمليات أصلية، وما لا يُصلح يُقال لماذا', () => {
  for (const d of designs) for (const it of diagnose(d.doc).items) {
    assert.ok(it.problem); assert.ok(it.repairable ? it.specs.length > 0 : typeof it.needs === 'string');
    for (const sp of it.specs) assert.ok(Object.hasOwn(OPS, sp.op), 'عمليات «ماذا لو؟» الأصلية فقط: ' + sp.op);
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

test('خصوصية النوافذ: إعادة توجيه نافذة غرفة النوم المكشوفة تُثبت بفحص opening-aware نفسه، والحارس يحسب التحسن الجزئي ويحمي الإضاءة', () => {
  const input = { land: { width: 20, length: 30, floors: 1, streets: ['s'], entries: ['s'] }, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {} };
  const ds = generateVillaDesigns({ ...input, keep: 3 }).designs;
  const exposed = doc => assessOpenings(docToLegacy(doc, { level: doc.levels[0].id }).model).axes.bedroomWindowExposure.exposedRoomIds;
  let tried = 0;
  for (let i = 0; i < ds.length; i++) {
    const it = diagnose(ds[i].doc).items.find(x => /^openings:bedroomWindowExposure/.test(x.id)); if (!it) continue;
    assert.ok(it.repairable || /جدار خارجي واحد/.test(it.needs || ''));
    for (const sp of it.specs) {
      const s = { input, designs: ds.map(d => ({ doc: serialize(d.doc) })), current: i, locks: [] }, sc = runScenario(s, sp);
      if (sc.status === 'failed') { assert.match(sc.reason, /لا جدار خارجيًا آخر|لا نافذة مكشوفة/); continue; }
      tried++;
      const b = exposed(sc.before), a = exposed(sc.after);
      assert.ok(b.includes(sp.target) && !a.includes(sp.target), 'الغرفة لم تعد مكشوفة بالفحص الأصلي');
      assert.ok(a.every(id => b.includes(id)), 'لا غرفة جديدة مكشوفة');
      const row = sc.guardian.rows.find(r => /^openings:bedroom-windows/.test(r.id));
      assert.equal(row.change, 'IMPROVED'); assert.equal(row.after, row.before - 1);
      const lightLost = sc.guardian.rows.filter(r => /^room:light:/.test(r.id) && r.change === 'REGRESSED');
      if (lightLost.length) assert.equal(sc.guardian.verdict, 'BLOCK', 'نزول غرفة دون 8٪ زجاج يُمنع');
    }
  }
  assert.ok(tried > 0, 'جُرّبت إعادة توجيه فعلية');
  assert.ok(measureRelations(ds[0].doc).some(r => /^room:light:/.test(r.id) && ruleInfo(r.evidence?.rule)?.refs.length && ruleInfo(r.evidence.rule).compliance === false), 'قياس الإضاءة مربوط بسجل القواعد ولا يدّعي امتثالًا للكود الساري');
});
