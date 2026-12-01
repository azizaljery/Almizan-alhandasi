// مسار خدمة المطبخ إلى الطعام في الاختيار: بديل لا يصل مطبخه إلى طعامه إلا عبر الصالة/المجلس/غرف النوم (أو يتجاوز المستهدف)
// لا يتقدّم على بديل يصل، ولا يُعرض إلا لإكمال العدد المطلوب من البدائل (فلا ينقص عدد البدائل ولا تنقص أنماطها بسببه) ويُعلن في ملاحظاته. المصدر: فحص 'kitchen-dining' الأصلي في saudi-quality.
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
