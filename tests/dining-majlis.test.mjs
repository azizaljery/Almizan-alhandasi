// «الطعام بجوار المجلس» في التوليد الأول: القيد يُنتج ما يتحقق على المستند المرسوم، والتصحيح يعرض بديلًا معلنًا بمفاضلته المقيسة،
// ولا يتقدّم إلى الأول إلا بلا نقص مقيس، ولا يُعرض بديل يفقد بندًا مما قاله العميل.
import test from 'node:test'; import assert from 'node:assert/strict';
import { buildBrief } from '../dist/shara/brief-engine.mjs';
import { generateVillaTwoFloors } from '../dist/villa-layout.mjs';
import { verifyRequest } from '../dist/rules.mjs';
import { ensureDiningMajlis, diningMajlisRule, DINING_MAJLIS_NOTE, DINING_MAJLIS_TWEAKS } from '../dist/service-route.mjs';

// حالة مجمّدة C02: أرض 15×30 بدورين، مدخل جنوبي، مجلس رجال بمدخل مستقل؛ البدائل المعتادة لا تلاصق فيها صالة الطعام المجلس
const land = { width: 15, length: 30, floors: 2, streets: ['s'], entries: ['s'] };
const brief = buildBrief('عندنا ضيوف كثير كل أسبوع، ابغى مجلس رجال كبير بمدخل مستقل ودورة مياه للضيوف وثلاث غرف نوم', { land });
const args = { land, counts: brief.counts, requirements: brief.requirements, keep: 5 };
const rule = diningMajlisRule(brief.requirements);
const met = d => verifyRequest(d.doc, brief.requirements, { entry: 's' }).find(x => x.id === rule.id)?.ok === true;

test('العرف يُنتج قاعدة «الطعام بجوار المجلس» مكانية قابلة للقياس', () => {
  assert.ok(rule, 'قاعدة المجاورة موجودة');
  assert.equal(rule.kind, 'adjacent');
  assert.equal(rule.custom, true, 'عرف افتراضي لا شرط قاله العميل');
});

test('القيد الصلب: كل بديل مولَّد به يحقق البند على المستند المرسوم، والمطبخ يلاصق الطعام', () => {
  const out = generateVillaTwoFloors({ ...args, keep: 3, requirements: { ...brief.requirements, tweaks: { ...DINING_MAJLIS_TWEAKS } } });
  assert.ok(out.designs.length >= 1);
  for (const d of out.designs) assert.ok(met(d), `${d.mode}: الطعام يلاصق المجلس بعد الرسم`);
  for (const d of out.designs) assert.ok(verifyRequest(d.doc, brief.requirements, { entry: 's' }).find(x => x.text === '«الطعام» بجوار «المطبخ»')?.ok, 'الطعام بجوار المطبخ');
});

test('التوليد الأول: بديل معلن يحقق البند يُضاف بمفاضلته، ولا يتقدّم إلى الأول مع نقص مقيس', () => {
  const out = generateVillaTwoFloors(args);
  const rec = out.diningMajlis;
  assert.ok(out.designs.some(met), 'بديل واحد على الأقل يحقق «الطعام بجوار المجلس»');
  assert.ok(rec && ['OFFERED', 'PROMOTED'].includes(rec.status), JSON.stringify(rec));
  const offered = out.designs.find(d => d.diningMajlis);
  assert.ok(met(offered));
  assert.ok(offered.notes.some(n => n.startsWith(DINING_MAJLIS_NOTE)), 'ملاحظة معلنة للعميل');
  assert.ok(offered.fails <= out.designs.find(d => d !== offered).fails || rec.status === 'PROMOTED', 'لا يفقد بندًا مما قاله العميل');
  if (rec.status === 'OFFERED') {
    assert.notEqual(out.designs[0], offered, 'لم يُقدَّم أولًا');
    assert.ok(rec.score < rec.scoreFirst || rec.warnings > rec.warningsFirst || rec.guardian.verdict === 'BLOCK', 'سبب عدم التقديم مقيس');
    assert.match(offered.notes.at(-1), /درجة الميزان \d+ مقابل \d+/);
  } else assert.equal(out.designs[0], offered);
});

test('لا يُعرض بديل يفقد بندًا مما قاله العميل، ولا تكرار حين يحققه بديل معروض', () => {
  const real = generateVillaTwoFloors({ ...args, keep: 3, requirements: { ...brief.requirements, tweaks: { ...DINING_MAJLIS_TWEAKS } } });
  const base = generateVillaTwoFloors({ ...args, keep: 3, requirements: { ...brief.requirements, tweaks: { serviceAdjacent: true } } });
  const unmet = base.designs.filter(d => !met(d));
  if (unmet.length) {
    const out = { designs: unmet.map(d => ({ ...d, notes: [...(d.notes || [])] })) };
    const r = ensureDiningMajlis(out, args, () => ({ designs: real.designs.map(d => ({ ...d, fails: 99 })) }));
    assert.equal(r.diningMajlis.status, 'NO_CANDIDATE');
    assert.equal(r.diningMajlis.reason, 'LOSES_CLIENT_REQUEST');
    assert.equal(r.designs.length, unmet.length, 'لا إضافة');
  }
  let called = 0;
  const done = { designs: [real.designs[0]] };
  ensureDiningMajlis(done, args, () => { called++; return real; });
  assert.equal(called, 0, 'لا توليد إضافي إن كان بديل معروض يحققه');
  ensureDiningMajlis({ designs: unmet.length ? unmet : real.designs }, { ...args, exclude: ['x'] }, () => { called++; return real; });
  assert.equal(called, 0, 'لا يعمل في إعادة التوليد (المستبعد/المعروض) ولا بطلب شكل أو بذرة');
});
