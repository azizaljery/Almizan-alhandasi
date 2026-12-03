// الناقد المعماري: يشرح للعميل «لماذا هذا التصميم أفضل من ذاك» و«ماذا فعل هذا التعديل» من مقاييس فعلية فقط.
// لا أوزان جديدة ولا درجة جديدة: يقرأ أجزاء Mizan Score (plan-score: الوزن والدرجة وجملتا «الجيد/الضعيف»)، ومراجعة عزيز
// (reviewDesign)، والحياة اليومية (مسارات doorRoutes)، والكميات. القاعدة الحاكمة: مخالفة إلزامية لا تغطيها درجة مرتفعة.
// ما لم يُقَس يُذكر «غير متحقق» ولا يدخل الحكم.
import { parseDoc } from './draw/doc.mjs';
import { scoreDesign } from './design-session.mjs';
import { reviewDesign } from './design-review.mjs';
import { computeDocQuantities } from './draw/quantities-doc.mjs';

export const CRITIC_VERSION = 'architect-critic/1';
const r1 = v => Math.round(v * 10) / 10;
const fmt = v => new Intl.NumberFormat('ar-SA-u-nu-latn', { maximumFractionDigits: 1 }).format(v);

/** ملف قياس تصميم واحد (قراءة فقط). */
export function profileOf(session, docText, { reviewCtx = {} } = {}) {
  const doc = typeof docText === 'string' ? parseDoc(docText) : docText;
  const score = scoreDesign(session, { doc: typeof docText === 'string' ? docText : JSON.stringify(docText) });
  let review = null; try { review = reviewDesign(doc, reviewCtx); } catch { review = null; }
  const f = review?.findings || [];
  const mandatory = f.filter(x => x.severity === 'mandatory' && x.state === 'violated');
  const warnings = f.filter(x => x.severity === 'warning' && x.state === 'violated');
  const path = re => { const xs = f.filter(x => re.test(x.id)).flatMap(x => (x.evidence?.paths || []).map(p => p.lengthM).filter(Number.isFinite)); return xs.length ? r1(Math.max(...xs)) : null; };
  let q = null; try { q = Object.fromEntries(computeDocQuantities(doc).rows.map(r => [r.id, r.value])); } catch { q = null; }
  return {
    total: score?.total ?? null, parts: score?.parts || [], mandatory, warnings,
    paths: { guest: path(/^daily:guest-/), family: path(/^daily:family-/), food: path(/^daily:food/) },
    built: q?.footprint ?? null, roomsArea: q?.rooms ?? null, circulation: q?.circulation ?? null,
  };
}

/** مقارنة تصميمين: معايير، فائز كل معيار ودليله، والحكم العام. names: { a, b }. */
export function critique(pa, pb, { a = 'الأول', b = 'الثاني' } = {}) {
  const rows = [], unmeasured = [];
  const put = (id, label, va, vb, better, why) => {
    if (va == null || vb == null) { unmeasured.push(label); return; }
    const w = va === vb ? null : (better === 'lower' ? (va < vb ? 'a' : 'b') : (va > vb ? 'a' : 'b'));
    rows.push({ id, label, a: va, b: vb, winner: w, why: w ? why(w) : 'متعادلان' });
  };
  // أجزاء الميزان: الوزن الأصلي يرتب أهمية المعيار في الشرح فقط (لا حساب جديد)
  for (const p of pa.parts) {
    const q = pb.parts.find(x => x.id === p.id); if (!q) continue;
    put('part:' + p.id, p.label, p.score, q.score, 'higher', w => (w === 'a' ? p.good || p.bad : q.good || q.bad) || '');
    rows.at(-1) && (rows.at(-1).weight = p.weight);
  }
  put('mandatory', 'شروط إلزامية مخالفة', pa.mandatory.length, pb.mandatory.length, 'lower', w => `${w === 'a' ? a : b} أقل مخالفة إلزامية`);
  put('warnings', 'تحذيرات المراجعة', pa.warnings.length, pb.warnings.length, 'lower', w => `${w === 'a' ? a : b} أقل تحذيرًا`);
  put('guest', 'أطول مسار للضيف (م)', pa.paths.guest, pb.paths.guest, 'lower', w => `مسار الضيف أقصر في ${w === 'a' ? a : b}`);
  put('family', 'أطول مسار للأسرة (م)', pa.paths.family, pb.paths.family, 'lower', w => `مسار الأسرة أقصر في ${w === 'a' ? a : b}`);
  put('food', 'أطول مسار لنقل الطعام (م)', pa.paths.food, pb.paths.food, 'lower', w => `نقل الطعام أقصر في ${w === 'a' ? a : b}`);
  put('circulation', 'مساحة الحركة (م²)', pa.circulation, pb.circulation, 'lower', w => `حركة أقل هدرًا في ${w === 'a' ? a : b}`);
  put('built', 'مسطح البناء (م²)', pa.built, pb.built, 'lower', w => `${w === 'a' ? a : b} أصغر بناءً (أقل كميات)`);
  const winsA = rows.filter(r => r.winner === 'a'), winsB = rows.filter(r => r.winner === 'b');
  // الحكم: الإلزامي أولًا؛ ثم درجة الميزان (الحكم المستقل)؛ عدد المعايير شرح لا حَكَم
  let verdict, reason;
  if (pa.mandatory.length !== pb.mandatory.length) { verdict = pa.mandatory.length < pb.mandatory.length ? 'a' : 'b'; reason = `${verdict === 'a' ? b : a} فيه مخالفة إلزامية لا تغطيها أي درجة.`; }
  else if (pa.total != null && pb.total != null && pa.total !== pb.total) { verdict = pa.total > pb.total ? 'a' : 'b'; reason = `درجة الميزان ${fmt(Math.max(pa.total, pb.total))} مقابل ${fmt(Math.min(pa.total, pb.total))}.`; }
  else { verdict = null; reason = 'متقاربان في الإلزامي ودرجة الميزان؛ الاختيار بحسب ما يهمك أدناه.'; }
  const top = (ws, n = 3) => [...ws].sort((x, y) => (y.weight || 0) - (x.weight || 0)).slice(0, n).map(r => `${r.label}: ${r.why}`);
  const conflict = verdict && (verdict === 'a' ? winsB.length > winsA.length : winsA.length > winsB.length);
  return {
    v: CRITIC_VERSION, verdict, reason, rows, unmeasured,
    score: { a: pa.total, b: pb.total },
    strengths: { a: top(winsA), b: top(winsB) },
    // تعارض المؤشرات يُعلن ولا يُخفى: الفائز بالحكم قد يخسر معايير أكثر
    note: conflict ? `تنبيه: ${verdict === 'a' ? a : b} يتقدم في الحكم لكنه يخسر معايير أكثر (${verdict === 'a' ? winsB.length : winsA.length} مقابل ${verdict === 'a' ? winsA.length : winsB.length})؛ اقرأ المفاضلات.` : null,
    headline: verdict ? `${verdict === 'a' ? a : b} أفضل: ${reason}` : reason,
  };
}

/** محاور المفاضلة (نفس الوحدات والمنهج لكل تصميم): الاتجاه min/max. لا وزن ولا مجموع جديد. */
export const PARETO_AXES = Object.freeze([
  { id: 'score', label: 'درجة الميزان', dir: 'max', get: p => p.total },
  { id: 'warnings', label: 'تحذيرات المراجعة', dir: 'min', get: p => p.warnings.length },
  { id: 'guest', label: 'مسار الضيف (م)', dir: 'min', get: p => p.paths.guest },
  { id: 'food', label: 'مسار الطعام (م)', dir: 'min', get: p => p.paths.food },
  { id: 'circulation', label: 'مساحة الحركة (م²)', dir: 'min', get: p => p.circulation },
]);
/**
 * واجهة المفاضلات (Pareto) بين البدائل الأصلية: المخالف إلزاميًا مستبعد، وما نقصه محور مقيس «يحتاج مراجعة» لا يدخل المقارنة.
 * المتفوَّق عليه: بديل آخر أفضل أو مساوٍ في كل المحاور وأفضل في واحد على الأقل. profiles: [{ index, profile }]
 */
export function paretoFront(profiles, axes = PARETO_AXES) {
  const eligible = [], review = [], rejected = [];
  for (const x of profiles) {
    if (x.profile.mandatory.length) { rejected.push(x.index); continue; }
    const v = axes.map(a => a.get(x.profile));
    if (v.some(n => n == null || !Number.isFinite(n))) { review.push(x.index); continue; }
    eligible.push({ index: x.index, v });
  }
  const better = (a, b) => { let strict = false; for (let i = 0; i < axes.length; i++) { const d = (a.v[i] - b.v[i]) * (axes[i].dir === 'max' ? 1 : -1); if (d < 0) return false; if (d > 0) strict = true; } return strict; };
  const dominatedBy = new Map();
  for (const a of eligible) { const by = eligible.filter(b => b !== a && better(b, a)).map(b => b.index); if (by.length) dominatedBy.set(a.index, by); }
  // لكل بديل على الواجهة: أين يتفوّق على بقية الواجهة (الأفضل في المحور) وما يتنازل عنه (أسوأ من بديل آخر على الواجهة)
  const front = eligible.filter(a => !dominatedBy.has(a.index)), fmt = (i, v) => (axes[i].unit === 'm' || /\(م/.test(axes[i].label) ? Math.round(v * 10) / 10 : Math.round(v * 10) / 10);
  const explain = front.map(a => {
    const wins = [], concedes = [];
    axes.forEach((ax, i) => {
      const vals = front.map(b => b.v[i]), bestV = ax.dir === 'max' ? Math.max(...vals) : Math.min(...vals);
      if (a.v[i] === bestV && front.some(b => b.v[i] !== bestV)) wins.push(`${ax.label}: ${fmt(i, a.v[i])}`);
      const better = front.filter(b => b !== a && (b.v[i] - a.v[i]) * (ax.dir === 'max' ? 1 : -1) > 0);
      if (better.length) { const top = better.reduce((x, y) => ((y.v[i] - x.v[i]) * (ax.dir === 'max' ? 1 : -1) > 0 ? y : x)); concedes.push({ axis: ax.label, mine: fmt(i, a.v[i]), other: top.index, theirs: fmt(i, top.v[i]) }); }
    });
    // ما يتفوّق به على كل بديل يهيمن عليه (يفسّر الواجهة ذات العضو الواحد: لا منافس على الواجهة، لكن له أسباب أمام المهيمَن عليهم)
    const dominates = eligible.filter(b => (dominatedBy.get(b.index) || []).includes(a.index)).map(b => ({ index: b.index, axes: axes.flatMap((ax, i) => (a.v[i] - b.v[i]) * (ax.dir === 'max' ? 1 : -1) > 0 ? [`${ax.label} (${fmt(i, a.v[i])} مقابل ${fmt(i, b.v[i])})`] : []) }));
    return { index: a.index, wins, concedes, dominates, sole: front.length === 1 };
  });
  return { explain, front: front.map(a => a.index), dominated: [...dominatedBy].map(([index, by]) => ({ index, by })), review, rejected, axes: axes.map(a => a.label) };
}

/** شرح سيناريو «ماذا لو؟» بلغة العميل: الأهم أولًا، من تقرير الأثر نفسه. */
export function explainScenario(sc) {
  if (!sc || sc.status === 'failed') return { lines: [sc?.reason || 'تعذّر القياس.'] };
  const lines = [];
  if (sc.status === 'rejected') lines.push(`لا أنصح به: ${sc.impact?.mandatoryRegressions?.map(r => r.requirement).slice(0, 2).join('، ') || 'يكسر شرطًا إلزاميًا'}.`);
  if (sc.area?.before != null && sc.area?.after != null) lines.push(`«${sc.area.name}» ${sc.area.after >= sc.area.before ? 'تكبر' : 'تصغر'} ${fmt(Math.abs(sc.area.after - sc.area.before))} م².`);
  const s = sc.score || {}; if (s.before != null && s.after != null && s.before !== s.after) lines.push(`درجة الميزان ${s.after > s.before ? 'ترتفع' : 'تنخفض'} من ${s.before} إلى ${s.after}.`);
  const harmed = sc.review?.harmed || [], fixed = sc.review?.fixed || [];
  if (harmed.length) lines.push(`يظهر ${harmed.length} ${harmed.length === 1 ? 'ملاحظة جديدة' : 'ملاحظات جديدة'} في المراجعة، أولها: ${harmed[0].title}.`);
  if (fixed.length) lines.push(`يعالج ${fixed.length}: ${fixed[0].title}.`);
  const c = sc.economy?.cost; lines.push(c?.status === 'documented' ? `فرق التكلفة بأسعارك: ${c.delta > 0 ? '+' : ''}${fmt(c.delta)} ريال.` : 'فرق التكلفة غير معروف (لا أسعار مُدخلة).');
  if (!harmed.length && !fixed.length && sc.status !== 'rejected') lines.push('لا يغيّر شيئًا في المراجعة.');
  return { lines };
}

export default { CRITIC_VERSION, profileOf, critique, explainScenario, paretoFront, PARETO_AXES };
