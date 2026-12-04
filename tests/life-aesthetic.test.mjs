import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVillaDesigns, generateVillaTwoFloors } from '../dist/villa-layout.mjs';
import { serialize, parseDoc } from '../dist/draw/doc.mjs';
import { analyzeDoc } from '../dist/draw/digest.mjs';
import { lifeScenarios, LIFE_LIMITS } from '../dist/daily-life.mjs';
import { aestheticMetrics, aestheticSummary } from '../dist/architect/aesthetic.mjs';
import { runScenario, parseEditRequest } from '../dist/what-if.mjs';
import { profileOf, critique } from '../dist/architect-critic.mjs';

const IN = (w, l, floors = 1) => ({ land: { width: w, length: l, floors, streets: ['s'], entries: ['s'] }, counts: { bedrooms: floors > 1 ? 5 : 4, majlis: 1, baths: floors > 1 ? 5 : 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {} });

test('محاكاة الحياة على مخطط حقيقي: كبير السن والأطفال والمناسبة والمشي اليومي بأرقام مقيسة من المسارات، والناقص «غير متحقق»', () => {
  const d = generateVillaDesigns({ ...IN(20, 30), keep: 1 }).designs[0].doc, L = lifeScenarios(d);
  const elder = L.items.find(i => i.id === 'elder'); assert.ok(['verified', 'violated'].includes(elder.state));
  if (elder.state === 'verified') assert.ok(elder.evidence.entryM <= LIFE_LIMITS.elderEntryM && elder.evidence.bathM <= LIFE_LIMITS.elderBathM && elder.evidence.narrowDoorM >= LIFE_LIMITS.elderDoorMinW);
  const ch = L.items.find(i => i.id.startsWith('children:')); assert.ok(ch.evidence.distances.length >= 1);
  assert.equal(ch.state === 'verified', ch.evidence.distances.every(x => x.m != null && x.m <= LIFE_LIMITS.childParentM));
  const g = L.items.find(i => i.id.startsWith('gathering:')); assert.ok(g.evidence.seats > 5 && g.evidence.seats < 80, 'سعة معقولة من محيط المجلس');
  const w = L.items.find(i => i.id === 'walking'); assert.ok(w.evidence.metresPerDay > 0);
  // دوران: غرف النوم في الأعلى ← مسارات أرضية ناقصة، فالمشي اليومي «غير متحقق» لا رقم مكتمل
  const d2 = generateVillaTwoFloors({ ...IN(20, 30, 2), keep: 1 }).designs[0].doc, w2 = lifeScenarios(d2).items.find(i => i.id === 'walking');
  if (w2.state === 'unverified') assert.equal(w2.evidence.metresPerDay, null);
});

test('الجمال المقيس: محاذاة رؤوس النوافذ ترفع المحاذاة إلى 100٪ دون تغيير مساحة الزجاج ولا أي علاقة، ولا تدخل الميزان', () => {
  const input = IN(20, 30), ds = generateVillaDesigns({ ...input, keep: 3 }).designs;
  let done = 0;
  for (let i = 0; i < ds.length; i++) {
    const a0 = aestheticMetrics(ds[i].doc); if (!a0.facades.some(f => f.headAligned != null && f.headAligned < 1)) continue;
    const sc = runScenario({ input, designs: ds.map(d => ({ doc: serialize(d.doc) })), current: i, locks: [] }, { op: 'align-windows' });
    assert.equal(sc.status, 'ready');
    const a1 = aestheticMetrics(sc.after);
    for (const f of a1.facades) if (f.headAligned != null) assert.equal(f.headAligned, 1);
    const glaz = d => d.openings.filter(o => /window/.test(o.kind)).reduce((t, o) => t + o.w * o.h, 0);
    assert.ok(Math.abs(glaz(parseDoc(serialize(sc.before))) - glaz(parseDoc(serialize(sc.after)))) < 1e-6, 'مساحة الزجاج كما هي');
    assert.equal(sc.guardian.protectedRegressed.length + sc.guardian.lost.length + sc.guardian.tradeoffs.length, 0);
    assert.equal(sc.score.before, sc.score.after, 'الميزان مستقل: لا يتغير بالجمال');
    done++;
  }
  assert.ok(done > 0);
  const s = aestheticSummary(aestheticMetrics(ds[0].doc)); assert.ok(Object.keys(s).every(k => s[k] == null || Number.isFinite(s[k])));
});

test('الناقد يعرض الجمال والحياة صفوفًا إرشادية ولا يغيّر الحكم بها', () => {
  const input = IN(20, 30), ds = generateVillaDesigns({ ...input, keep: 2 }).designs, s = { input, designs: ds.map(d => ({ doc: serialize(d.doc) })), current: 0 };
  const pa = profileOf(s, s.designs[0].doc), pb = profileOf(s, s.designs[1].doc), k = critique(pa, pb);
  assert.ok(k.rows.some(r => r.id.startsWith('aes:')) && k.rows.some(r => r.id.startsWith('life:')));
  const strip = p => ({ ...p, aesthetic: null, life: null }), k2 = critique(strip(pa), strip(pb));
  assert.equal(k.verdict, k2.verdict, 'الحكم من الإلزامي والميزان فقط');
});

test('شرعاء: لغة محدودة جديدة — فتح الجدار، توسيع النوافذ، توجيه النافذة، محاذاة الرؤوس، وطلب إعادة التوزيع يُحال لعزيز', () => {
  const rooms = [{ id: 'r1', name: 'الصالة' }, { id: 'r2', name: 'صالة الطعام' }, { id: 'r3', name: 'غرفة نوم 2' }];
  assert.deepEqual(parseEditRequest('افتح الجدار بين الصالة وصالة الطعام', rooms).spec, { op: 'open-wall', a: 'r1', b: 'r2' });
  assert.deepEqual(parseEditRequest('وسّع نوافذ صالة الطعام', rooms).spec, { op: 'glaze', target: 'r2' });
  assert.deepEqual(parseEditRequest('وجّه نافذة غرفة نوم 2 بعيدا عن الجار', rooms).spec, { op: 'reorient-window', target: 'r3' });
  assert.equal(parseEditRequest('حاذِ رؤوس النوافذ', rooms).spec.op, 'align-windows');
  assert.equal(parseEditRequest('أعد توزيع المخطط', rooms).status, 'NEEDS_REGENERATION');
  assert.equal(parseEditRequest('افتح الجدار بين الصالة والمطبخ', rooms).status, 'NEEDS_CLARIFICATION', 'غرفة غير موجودة تُسأل عنها');
});
