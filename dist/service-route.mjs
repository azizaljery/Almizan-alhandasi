// مسار خدمة المطبخ إلى الطعام في الاختيار: بديل لا يصل مطبخه إلى طعامه إلا عبر الصالة/المجلس/غرف النوم (أو يتجاوز المستهدف)
// لا يتقدّم على بديل يصل، ولا يُعرض إلا لإكمال العدد المطلوب من البدائل (فلا ينقص عدد البدائل ولا تنقص أنماطها بسببه) ويُعلن في ملاحظاته. المصدر: فحص 'kitchen-dining' الأصلي في saudi-quality.
import { scorePlan } from './plan-score.mjs';
import { reviewDesign } from './design-review.mjs';
import { measureRelations, guardRelations } from './relationship-guardian.mjs';
import { evaluateSaudiQuality } from './architect/saudi-quality.mjs';
export function servingRouteFails(doc) {
  try { return evaluateSaudiQuality(typeof doc === 'string' ? JSON.parse(doc) : doc, {}).checks.find(c => c.id === 'kitchen-dining')?.state === 'fail'; } catch { return false; }
}
export const SERVING_NOTE = 'مسار المطبخ إلى الطعام في هذا البديل يمرّ بالصالة أو غرف لا يُفضَّل عبورها (أو يتجاوز المستهدف)؛ عُرض لإكمال البدائل، وبدائل أخرى تحفظ مسار الخدمة.';
/** يعيد المجموعة التي يُختار منها: الصالحة أولًا، وغير الصالحة فقط لبلوغ minCount (بترتيبها الأصلي) مع إعلانها. */
export function preferServing(designs, minCount = 3) {
  const bad = [], good = [];
  for (const d of designs) (d.doc && servingRouteFails(d.doc) ? bad : good).push(d);
  if (!bad.length) return designs;
  const out = [...good];
  for (const d of designs) { if (out.length >= minCount) break; if (bad.includes(d)) { d.servingRoute = 'FAIL'; d.notes = [...(d.notes || []), SERVING_NOTE]; out.push(d); } }
  return designs.filter(d => out.includes(d));
}
export default { servingRouteFails, preferServing };

/**
 * تصحيح ذاتي محدود لعزيز (PRIVACY_BLOCKED): التصميم الذي يمر طعامه عبر المعيشة/المجلس يُعاد توزيعه بالمولّد الأصلي نفسه
 * بعد ترقية العلاقة المخالفة («المطبخ يلاصق الطعام») إلى قيد صلب، ضمن ميزانية توليد واحدة إضافية.
 * القبول (لكل تصميم): البديل يجتاز المسار، ولا يزيد بنود طلب العميل غير المنفّذة، وليس نسخة من تصميم معروض. وإلا يبقى الأصل كما هو (تراجع).
 * لا يمس طلبًا صريحًا من العميل لشكل/مفهوم/بذرة، ولا الدمج، ولا الأوزان. كل محاولة تُسجَّل في d.repair.
 */
export function repairServing(out, args, regenerate) {
  const tw = args.requirements?.tweaks || {}, pr = args.requirements?.prefs || {};
  if (!out?.designs?.length || tw.serviceAdjacent || tw.designSeed || pr.shape || args.blend) return out; // tweaks.spatial وضع محرك لا طلب عميل
  const bad = out.designs.map((d, i) => ({ d, i })).filter(x => { try { return servingRouteFails(x.d.doc); } catch { return false; } });
  if (!bad.length) return out;
  let rep;
  try { rep = regenerate({ ...args, keep: Math.max(8, args.keep || 0), requirements: { ...args.requirements, tweaks: { ...tw, serviceAdjacent: true } } }); }
  catch (e) { for (const { d } of bad) d.repair = { problem: 'PRIVACY_BLOCKED', status: 'NO_CANDIDATE', reason: e.code || 'GENERATION_FAILED' }; return out; }
  const fails = d => Number.isFinite(d.fails) ? d.fails : (d.ledger || []).filter(x => !x.ok).length;
  const key = d => JSON.stringify(d.doc.walls?.map(w => [w.a, w.b]));
  const used = new Set(out.designs.map(key));
  const pool = (rep?.designs || []).filter(c => { try { return !servingRouteFails(c.doc); } catch { return false; } }).slice(0, 8); // ميزانية: 8 مرشحين لكل استدعاء
  for (const { d, i } of bad) {
    // بوابة القبول: لا يزيد غير المنفّذ من طلب العميل، ولا تنقص درجة الميزان (حكم مستقل)، ولا تزيد تحذيرات المراجعة
    const ctx = { land: args.land, requirements: args.requirements }, warn = doc => { try { return reviewDesign(doc, ctx).findings.filter(x => x.state === 'violated' && x.severity !== 'info').length; } catch { return Infinity; } };
    const sc = doc => { try { return scorePlan(doc).total; } catch { return -Infinity; } };
    // + حارس العلاقات: تحسين خدمة المطبخ لا يُقبل إن تراجعت علاقة أخرى أو فُقد قياسها (لا تعويض بالدرجة)
    const sB = sc(d.doc), wB = warn(d.doc), relB = measureRelations(d.doc), tried = [];
    let guard = null;
    const c = pool.find(x => { if (used.has(key(x)) || fails(x) > fails(d)) return false; const s2 = sc(x.doc), w2 = warn(x.doc), g = guardRelations(relB, measureRelations(x.doc));
      tried.push({ score: s2, warnings: w2, guardian: g.verdict, regressed: g.regressed.map(r => r.label), lost: g.lost.map(r => r.label) });
      if (s2 >= sB && w2 <= wB && g.verdict !== 'BLOCK') { guard = g; return true; } return false; });
    if (!c) { d.repair = { problem: 'PRIVACY_BLOCKED', status: 'ROLLED_BACK', scoreBefore: sB, warningsBefore: wB, tried, reason: pool.length ? 'كل البدائل المصححة تُضعف علاقة معمارية أخرى أو تفقد طلبًا أو تخفض درجة الميزان أو تزيد التحذيرات أو تكرر تصميمًا معروضًا' : 'لم يجد المولّد توزيعًا يلاصق فيه المطبخ الطعام' }; continue; }
    used.add(key(c));
    c.repair = { problem: 'PRIVACY_BLOCKED', status: 'REPAIRED', method: 'native-generator/hard-relation:kitchen~dining', replacedMode: d.mode ?? null, failsBefore: fails(d), failsAfter: fails(c), scoreBefore: sB, scoreAfter: sc(c.doc), warningsBefore: wB, warningsAfter: warn(c.doc), guardian: { verdict: guard.verdict, improved: guard.improved.map(r => r.label) } };
    c.notes = [...(c.notes || []).filter(n => n !== SERVING_NOTE), 'عزيز: كان مسار الطعام في هذا البديل يمر عبر المعيشة؛ أعدت توزيعه ليلاصق المطبخُ الطعامَ دون أن يفقد شيئًا من طلبك.'];
    delete c.servingRoute;
    out.designs[i] = c;
  }
  return out;
}
