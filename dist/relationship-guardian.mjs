// حارس شبكة العلاقات المعمارية: يقيس كل علاقة على حدة قبل وبعد أي إصلاح أو سيناريو، ويمنع أن يُخفي تحسّن علاقةٍ تراجعَ أخرى
// خلف الدرجة الإجمالية. القياس من المحركات الأصلية فقط: الحياة اليومية (مسارات doorRoutes/roomLeg)، جودة السعودية (doorRoutes)،
// مراجعة المسقط (review.mjs). لا أوزان: كل علاقة تُقارن بوحدتها واتجاهها وهامشها، والمجهول لا يُعدّ فوزًا ولا يُخفى.
import { analyzeDoc } from './draw/digest.mjs';
import { analyzeDailyLife } from './daily-life.mjs';
import { evaluateSaudiQuality, doorRoutes } from './architect/saudi-quality.mjs';
import { reviewDoc } from './draw/review.mjs';
import { docToLegacy } from './draw/export-legacy.mjs';
import { assessOpenings } from './opening-aware.mjs';

export const GUARDIAN_VERSION = 'relationship-guardian/1';
const r2 = v => Math.round(v * 100) / 100;
const LIGHT = new Set(['bedroom', 'master', 'living', 'majlis', 'dining', 'kitchen']);
const PRIVATE = new Set(['bedroom', 'master', 'bath', 'living', 'kitchen', 'service', 'laundry', 'storage']);

/** قياس العلاقات: [{ id, label, kind: 'metric'|'state', unit, dir: 'min'|'max', tol, value, evidence }] */
export function measureRelations(doc) {
  const rel = [], push = (id, label, value, o = {}) => rel.push({ id, label, value: value ?? null, kind: o.kind || 'metric', unit: o.unit || 'm', dir: o.dir || 'min', tol: o.tol ?? .5, evidence: o.evidence ?? null, status: value == null ? 'UNKNOWN' : 'MEASURED' });
  let m; try { m = analyzeDoc(doc); } catch { return [{ id: 'geometry', label: 'قراءة الهندسة', value: null, status: 'UNKNOWN' }]; }
  // مسارات الحياة اليومية (لكل مسار طوله المقيس)
  try {
    for (const it of analyzeDailyLife(doc).items) {
      const paths = (it.evidence?.paths || []).filter(p => Number.isFinite(p.lengthM));
      if (/^(guest-|family-|food:|baths)/.test(it.code)) {
        const worst = paths.length ? Math.max(...paths.map(p => p.lengthM)) : null;
        push('path:' + it.code.replace(/:r\d+$/, ':' + (it.title || '')), it.title, worst, { unit: 'm', dir: 'min', tol: .75, evidence: { state: it.state, measured: paths.every(p => p.measured !== false) } });
        // تحقق العلاقة نفسها (المسار موجود ويحترم حدوده): غيابه حقيقة مقيسة لا «مجهول»
        push('ok:' + it.code.replace(/:r\d+$/, ':' + (it.title || '')), 'تحقق: ' + it.title, it.state === 'verified' ? 1 : it.state === 'violated' ? 0 : null, { kind: 'state', unit: 'pass', dir: 'max', tol: 0 });
      }
      if (/^(exposure-|furniture-)/.test(it.code)) push('state:' + it.code, it.title, it.state === 'verified' ? 1 : it.state === 'violated' ? 0 : null, { kind: 'state', unit: 'pass', dir: 'max', tol: 0 });
    }
  } catch { push('daily', 'الحياة اليومية', null); }
  // جودة سعودية: خدمة المطبخ، استقلال المداخل، الصالات
  try {
    for (const c of evaluateSaudiQuality(doc, {}).checks) {
      const v = c.state === 'pass' ? 1 : c.state === 'fail' ? 0 : null;
      push('saudi:' + c.id.replace(/:r\d+$/, ''), c.title, v, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, evidence: c.evidence?.route ? { metres: c.evidence.route.metres } : null });
    }
  } catch { push('saudi', 'الجودة السعودية', null); }
  // الطعام ↔ المجلس للضيف: أقصر مسار لا يعبر فراغات الأسرة الخاصة (doorRoutes الأصلي)
  try {
    const g = m.levels[0], majlis = g.rooms.filter(r => r.type === 'majlis'), dining = g.rooms.find(r => r.type === 'dining');
    if (majlis.length && dining) {
      const R = doorRoutes(g), ban = g.rooms.filter(r => PRIVATE.has(r.type)).map(r => r.id);
      for (const mj of majlis) {
        const free = R.between(mj.id, dining.id, ban), any = R.between(mj.id, dining.id);
        push('guest-dining:' + mj.name, `من «${mj.name}» إلى «${dining.name}» دون عبور خاص الأسرة`, free ? r2(free.metres) : null, { unit: 'm', dir: 'min', tol: .75, evidence: { reachable: !!free, anyRoute: any ? r2(any.metres) : null } });
        push('guest-dining-ok:' + mj.name, `الضيف يصل إلى الطعام من «${mj.name}» دون عبور خاص الأسرة`, free ? 1 : 0, { kind: 'state', unit: 'pass', dir: 'max', tol: 0 });
      }
    }
  } catch { /* بلا طابق أرضي قابل للتحليل */ }
  // إمكانية الإضاءة الطبيعية لكل غرفة معيشية: مساحة الزجاج الخارجي ≥ 8٪ من مساحة الأرض (مرجع IRC R303.1 / IBC 1204.2 — مرجع دولي
  // معلن، لا نص سعودي متحقق منه). حالة نجاح/إخفاق: إغلاق نافذة لا يُمنع ما دامت الغرفة فوق الحد، ويُمنع إن نزلت دونه
  for (const lv of m.levels) {
    const glaz = new Map();
    for (const op of lv.openings || []) if (op.window) for (const sd of op.sides || []) if (sd.exterior && sd.room && !sd.room.unlabelled) glaz.set(sd.room.id, (glaz.get(sd.room.id) || 0) + (op.w || 0) * (op.h || 0));
    for (const r of lv.rooms.filter(r => LIGHT.has(r.type) && r.area > 0)) {
      const ratio = (glaz.get(r.id) || 0) / r.area;
      push('light:' + r.id, `إضاءة طبيعية «${r.name}» (زجاج ≥ 8٪ من الأرض)`, ratio >= .08 ? 1 : 0, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, evidence: { ratio: r2(ratio), basis: 'IRC R303.1 / IBC 1204.2 (مرجع دولي)' } });
    }
  }
  // خصوصية الفتحات لكل دور (opening-aware الأصلي): عدد غرف النوم المكشوفة نوافذها/أبوابها، ودرجة مسار الضيف — لكل غرفة وزنها، فلا يُخفي
  // إصلاحُ غرفة تراجعَ أخرى، ويظهر التحسن الجزئي (غرفة من ثلاث) الذي لا يغيّر حالة الملاحظة الإجمالية
  for (const lv of m.levels) {
    try {
      const ax = assessOpenings(docToLegacy(doc, { level: lv.level.id }).model).axes || {};
      const cnt = a => a && a.status !== 'unavailable' ? (a.exposedRoomIds || []).length : null;
      push('openings:bedroom-windows:' + lv.level.id, `غرف نوم نوافذها على شارع/جار — ${lv.level.name}`, cnt(ax.bedroomWindowExposure), { kind: 'count', unit: 'count', dir: 'min', tol: 0, evidence: { rooms: ax.bedroomWindowExposure?.exposedRoomIds || [] } });
      push('openings:bedroom-doors:' + lv.level.id, `غرف نوم أبوابها مكشوفة — ${lv.level.name}`, cnt(ax.bedroomDoorExposure), { kind: 'count', unit: 'count', dir: 'min', tol: 0 });
      const gp = ax.guestPath; push('openings:guest-path:' + lv.level.id, `مسار الضيف دون أبواب العائلة — ${lv.level.name}`, gp && gp.status !== 'unavailable' && Number.isFinite(gp.score) ? gp.score : null, { kind: 'metric', unit: '%', dir: 'max', tol: 1 });
    } catch { /* دور لا يُحوَّل: لا قياس ولا ادعاء */ }
  }
  // ملاحظات المسقط: عدد كل رمز (نوافذ، خصوصية، وصول…) — أقل أفضل
  try {
    const counts = {}; for (const i of reviewDoc(doc)) if (i.severity !== 'info') counts[i.code] = (counts[i.code] || 0) + 1;
    for (const code of ['NO_WINDOW', 'BATH_PRIVACY', 'UNREACHABLE_ROOM', 'BEDROOM_FROM_ENTRY', 'SWING_BLOCKED', 'MIN_AREA', 'MIN_WIDTH', 'CORRIDOR_NARROW'])
      push('review:' + code, 'عدد: ' + code, counts[code] || 0, { kind: 'count', unit: 'count', dir: 'min', tol: 0 });
  } catch { push('review', 'مراجعة المسقط', null); }
  return rel;
}

/** مقارنة علاقة بعلاقة: لا تعويض بين العلاقات. يعيد { verdict: 'BLOCK'|'IMPROVED'|'UNCHANGED'|'REVIEW_REQUIRED', regressed, improved, unknown, rows } */
export function guardRelations(before, after) {
  const A = new Map(before.map(r => [r.id, r])), B = new Map(after.map(r => [r.id, r])), rows = [];
  for (const id of new Set([...A.keys(), ...B.keys()])) {
    const a = A.get(id), b = B.get(id), ref = a || b;
    let change;
    if (!a || !b || a.value == null || b.value == null) change = (a?.value == null && b?.value == null) ? 'UNKNOWN_BOTH' : !b || b.value == null ? 'LOST' : 'NEW';
    else { const d = (b.value - a.value) * (ref.dir === 'max' ? 1 : -1); change = d < -ref.tol ? 'REGRESSED' : d > ref.tol ? 'IMPROVED' : 'UNCHANGED'; }
    rows.push({ id, label: ref.label, unit: ref.unit, before: a?.value ?? null, after: b?.value ?? null, change });
  }
  const regressed = rows.filter(r => r.change === 'REGRESSED'), improved = rows.filter(r => r.change === 'IMPROVED'), lost = rows.filter(r => r.change === 'LOST');
  // علاقة كانت مقيسة ثم صارت مجهولة = فقد دليل: يمنع كالتراجع (المجهول لا يُعدّ فوزًا ولا حيادًا)
  const verdict = regressed.length || lost.length ? 'BLOCK' : improved.length ? 'IMPROVED' : 'UNCHANGED';
  return { v: GUARDIAN_VERSION, verdict, regressed, improved, lost, rows, note: regressed.length || lost.length ? `تراجعت ${regressed.length} علاقة وفُقد قياس ${lost.length}؛ لا يعوّضها تحسن غيرها ولا الدرجة الإجمالية.` : null };
}

/** اختصار: قياس ومقارنة مستندين. */
export const guardDocs = (docA, docB) => guardRelations(measureRelations(docA), measureRelations(docB));

export default { GUARDIAN_VERSION, measureRelations, guardRelations, guardDocs };
