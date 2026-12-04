// الناقد المعماري: يشرح للعميل «لماذا هذا التصميم أفضل من ذاك» و«ماذا فعل هذا التعديل» من مقاييس فعلية فقط.
// لا أوزان جديدة ولا درجة جديدة: يقرأ أجزاء Mizan Score (plan-score: الوزن والدرجة وجملتا «الجيد/الضعيف»)، ومراجعة عزيز
// (reviewDesign)، والحياة اليومية (مسارات doorRoutes)، والكميات. القاعدة الحاكمة: مخالفة إلزامية لا تغطيها درجة مرتفعة.
// ما لم يُقَس يُذكر «غير متحقق» ولا يدخل الحكم.
import { parseDoc } from './draw/doc.mjs';
import { scoreDesign } from './design-session.mjs';
import { reviewDesign } from './design-review.mjs';
import { computeDocQuantities } from './draw/quantities-doc.mjs';
import { measureRelations } from './relationship-guardian.mjs';
import { analyzeDoc } from './draw/digest.mjs';
import { aestheticMetrics, aestheticSummary } from './architect/aesthetic.mjs';
import { lifeScenarios } from './daily-life.mjs';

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
  // محاور إضافية من حارس العلاقات والهندسة (قياس لا وزن): ما لم يُقَس يبقى null فيُحال البديل إلى المراجعة ولا يُحسب ناجحًا
  let rel = []; try { rel = measureRelations(doc); } catch { rel = []; }
  const states = re => { const xs = rel.filter(r => re.test(r.id)); return xs.length && xs.every(r => r.value != null) ? xs.filter(r => r.value === 0).length : null; };
  const metric = re => { const xs = rel.filter(r => re.test(r.id) && r.value != null).map(r => r.value); return xs.length ? r1(Math.max(...xs)) : null; };
  // أكبر بحر صافٍ: الضلع القصير للمستطيل المحيط الأصغر لكل غرفة (minRect.w)، والأكبر بينها — مؤشر تقريبي لا تحليل إنشائي
  let span = null; try { const spans = analyzeDoc(doc).levels.flatMap(l => l.rooms.filter(r => !r.unlabelled && r.type !== 'courtyard' && r.rect).map(r => r.rect.w)).filter(Number.isFinite); span = spans.length ? r1(Math.max(...spans)) : null; } catch { span = null; }
  const req = (score?.parts || []).find(x => x.id === 'req');
  const extra = {
    daylightFail: states(/^room:light:/),
    separationFail: states(/^(ok:guest-|state:exposure-|guest-dining-ok:|room:private-window:)/),
    // وصول الضيف للطعام: المسار دون عبور خاص الأسرة إن وُجد، وإلا أقصر مسار فعلي (العبور نفسه يظهر في محور الفصل)
    diningAccess: (() => { const xs = rel.filter(r => /^guest-dining:/.test(r.id)).map(r => r.value ?? r.evidence?.anyRoute ?? null); return xs.length && xs.every(v => v != null) ? r1(Math.max(...xs)) : null; })(),
    kitchenService: (() => { const xs = rel.filter(r => /^path:food/.test(r.id) && /طعام/.test(r.label) && !/مجلس/.test(r.label) && r.value != null); return xs.length ? r1(Math.min(...xs.map(r => r.value))) : null; })(),
    span, preference: req?.score ?? null,
  };
  // جمالي وحياة (إرشادي مقيس، لا يدخل الحكم ولا الميزان)
  let aesthetic = null, life = null; try { aesthetic = aestheticSummary(aestheticMetrics(doc)); } catch { aesthetic = null; }
  try { const L = lifeScenarios(doc).items, st = id => { const x = L.filter(i => i.id === id || i.id.startsWith(id + ':')); return x.length ? (x.every(i => i.state === 'verified') ? 1 : x.some(i => i.state === 'unverified') ? null : 0) : null; };
    life = { walking: L.find(i => i.id === 'walking')?.evidence?.metresPerDay ?? null, seats: L.filter(i => i.id.startsWith('gathering:')).reduce((t, i) => t + (i.evidence.seats || 0), 0) || null, elder: st('elder'), children: st('children') }; } catch { life = null; }
  return {
    ...extra, aesthetic, life,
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
  // صفوف إرشادية (لا تغيّر الحكم): جمال الواجهات ومحاكاة الحياة
  const A = pa.aesthetic || {}, B = pb.aesthetic || {}, LA = pa.life || {}, LB = pb.life || {};
  put('aes:rhythm', 'جمالي: تباين تباعد النوافذ (أقل أكثر انتظامًا)', A.rhythmCV, B.rhythmCV, 'lower', w => `إيقاع نوافذ أكثر انتظامًا في ${w === 'a' ? a : b}`);
  put('aes:heads', 'جمالي: محاذاة رؤوس النوافذ', A.headAligned, B.headAligned, 'higher', w => `رؤوس النوافذ أكثر محاذاة في ${w === 'a' ? a : b}`);
  put('aes:symmetry', 'جمالي: تناظر الواجهة الأمامية', A.frontSymmetry, B.frontSymmetry, 'higher', w => `واجهة أمامية أكثر تناظرًا في ${w === 'a' ? a : b}`);
  put('aes:proportion', 'جمالي: غرف بتناسب ≤ 1:1.6', A.proportion, B.proportion, 'higher', w => `غرف أحسن تناسبًا في ${w === 'a' ? a : b}`);
  put('life:walking', 'حياة: المشي اليومي المقدّر (م)', LA.walking, LB.walking, 'lower', w => `مشي يومي أقل في ${w === 'a' ? a : b}`);
  put('life:seats', 'حياة: سعة جلوس المجلس (شخص)', LA.seats, LB.seats, 'higher', w => `مجلس يتسع لعدد أكبر في ${w === 'a' ? a : b}`);
  put('life:elder', 'حياة: غرفة مناسبة لكبير السن (1 = متحقق)', LA.elder, LB.elder, 'higher', w => `${w === 'a' ? a : b} يناسب كبير السن`);
  put('life:children', 'حياة: غرف الأطفال قريبة من الوالدين (1 = متحقق)', LA.children, LB.children, 'higher', w => `غرف الأطفال أقرب في ${w === 'a' ? a : b}`);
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
 * المحاور الموسعة للبدائل المعاد توليدها: إضاءة كل غرفة، فصل الضيف والأسرة، وصول الضيف للطعام، خدمة المطبخ للطعام، الحركة،
 * كفاءة المساحة، الجدوى الإنشائية (أكبر بحر صافٍ لغرفة — مؤشر تقريبي معلن لا تحليل إنشائي)، والتزام طلبات العميل (جزء «مطابقة ما طلبته» من الميزان).
 */
export const PARETO_AXES_FULL = Object.freeze([
  { id: 'score', label: 'درجة الميزان', dir: 'max', get: p => p.total },
  { id: 'daylight', label: 'غرف دون الإضاءة الطبيعية', dir: 'min', get: p => p.daylightFail },
  { id: 'separation', label: 'إخفاقات فصل الضيف والأسرة', dir: 'min', get: p => p.separationFail },
  { id: 'dining', label: 'وصول الضيف للطعام (م)', dir: 'min', get: p => p.diningAccess },
  { id: 'kitchen', label: 'خدمة المطبخ للطعام (م)', dir: 'min', get: p => p.kitchenService },
  { id: 'circulation', label: 'مساحة الحركة (م²)', dir: 'min', get: p => p.circulation },
  { id: 'efficiency', label: 'كفاءة المساحة (الغرف ÷ البناء)', dir: 'max', get: p => p.roomsArea != null && p.built ? Math.round(p.roomsArea / p.built * 100) / 100 : null },
  { id: 'span', label: 'أكبر بحر صافٍ (م، مؤشر إنشائي تقريبي)', dir: 'min', get: p => p.span },
  { id: 'preference', label: 'مطابقة طلبات العميل', dir: 'max', get: p => p.preference },
]);
/**
 * واجهة المفاضلات (Pareto) بين البدائل الأصلية: المخالف إلزاميًا مستبعد، وما نقصه محور مقيس «يحتاج مراجعة» لا يدخل المقارنة.
 * المتفوَّق عليه: بديل آخر أفضل أو مساوٍ في كل المحاور وأفضل في واحد على الأقل. profiles: [{ index, profile }]
 */
export function paretoFront(profiles, axes = PARETO_AXES) {
  const eligible = [], review = [], rejected = [], missing = [];
  for (const x of profiles) {
    if (x.profile.mandatory.length) { rejected.push(x.index); continue; }
    const v = axes.map(a => a.get(x.profile));
    if (v.some(n => n == null || !Number.isFinite(n))) { review.push(x.index); missing.push({ index: x.index, axes: axes.filter((a, i) => v[i] == null || !Number.isFinite(v[i])).map(a => a.label) }); continue; }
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
  return { explain, front: front.map(a => a.index), dominated: [...dominatedBy].map(([index, by]) => ({ index, by })), review, missing, rejected, axes: axes.map(a => a.label) };
}

/** شرح سيناريو «ماذا لو؟» بلغة العميل: الأهم أولًا، من تقرير الأثر نفسه. */
export function explainScenario(sc) {
  if (!sc || sc.status === 'failed') return { lines: [sc?.reason || 'تعذّر القياس.'] };
  const lines = [];
  if (sc.status === 'rejected') {
    const lostCount = sc.guardian?.lost?.length ?? 0;
    const hasMandatoryIssue = Boolean(sc.hard?.issues?.length);
    if (lostCount > 0 && !hasMandatoryIssue) {
      lines.push(`فُقد قياس ${lostCount} علاقة، ولا اعتماد دون دليلها.`);
    } else {
      const reason = sc.impact?.mandatoryRegressions
        ?.map(regression => regression.requirement)
        .slice(0, 2)
        .join('، ');
      lines.push(`لا أنصح به: ${reason || 'يكسر شرطًا إلزاميًا'}.`);
    }
  }
  if (sc.area?.before != null && sc.area?.after != null && Math.abs(sc.area.after - sc.area.before) >= .05) lines.push(`«${sc.area.name}» ${sc.area.after >= sc.area.before ? 'تكبر' : 'تصغر'} ${fmt(Math.abs(sc.area.after - sc.area.before))} م².`);
  const s = sc.score || {}; if (s.before != null && s.after != null && s.before !== s.after) lines.push(`درجة الميزان ${s.after > s.before ? 'ترتفع' : 'تنخفض'} من ${s.before} إلى ${s.after}.`);
  const harmed = sc.review?.harmed || [], fixed = sc.review?.fixed || [];
  if (harmed.length) lines.push(`يظهر ${harmed.length} ${harmed.length === 1 ? 'ملاحظة جديدة' : 'ملاحظات جديدة'} في المراجعة، أولها: ${harmed[0].title}.`);
  if (fixed.length) lines.push(`يعالج ${fixed.length}: ${fixed[0].title}.`);
  const c = sc.economy?.cost; lines.push(c?.status === 'documented' ? `فرق التكلفة بأسعارك: ${c.delta > 0 ? '+' : ''}${fmt(c.delta)} ريال.` : 'فرق التكلفة غير معروف (لا أسعار مُدخلة).');
  if (!harmed.length && !fixed.length && sc.status !== 'rejected') lines.push('لا يغيّر شيئًا في المراجعة.');
  return { lines };
}

export default { CRITIC_VERSION, profileOf, critique, explainScenario, paretoFront, PARETO_AXES, PARETO_AXES_FULL };
