// الناقد المعماري موصولًا بالتوليد: يراجع كل بديل قبل عرضه ويقدّم الأسلم معماريًا دون المساس ببوابات القبول.
// لا يعدّل أي مستند ولا أوزان Mizan Score. التبديل في ترتيب البدائل فقط، وبشروط: فرق واضح في ملاحظات الناقد
// وعدم زيادة المخالفات الإلزامية في مراجعة التصميم. ما يُبدَّل يُسجَّل في critique.swapped ليراجعه العميل.
import { architecturalCritic } from './sharaa-v3/design-quality.mjs';
import { reviewDesign } from './design-review.mjs';
import { scorePlan } from './plan-score.mjs';

// allowSwap مغلق افتراضيًا: القياس أظهر أن تبديل التصميم المقدَّم يخلّ بمنطق التنوع في الجلسة (اختبار design-twenty للدورين 30×30)،
// ولم يحسّن أيًّا من الحالات الثلاثين. يبقى الناقد مراجعًا ومعلّقًا على كل بديل دون إعادة ترتيب.
export const CRITIC_LIMITS = Object.freeze({ minGain: 2, weakAt: 3, allowSwap: false });

const gradeOf = review => (review === 0 ? 'strong' : review < CRITIC_LIMITS.weakAt ? 'acceptable' : 'weak');
export const GRADE_AR = Object.freeze({ strong: 'متماسك', acceptable: 'مقبول بملاحظات', weak: 'يحتاج تحسينًا' });

/** ملخص الناقد لمستند واحد: أعداد وأهم الملاحظات (الأعلى أولوية أولًا). لا حكم نهائي. */
export function critiqueDoc(doc) {
  try {
    const c = architecturalCritic(doc), rev = c.notes.filter(n => n.status === 'REVIEW_REQUIRED');
    return { ok: true, review: c.summary.review, notEvaluated: c.summary.notEvaluated, pass: c.summary.pass, grade: gradeOf(c.summary.review), top: rev.slice(0, 3).map(n => ({ area: n.area, id: n.id, reason: n.reason })) };
  } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 120) }; }
}

const planTotal = doc => { try { return scorePlan(doc, { ledger: null, site: null })?.total ?? null; } catch { return null; } };

function mandatoryViolations(doc, ctx) {
  try {
    const rep = reviewDesign(doc, ctx);
    return rep.findings.filter(f => f.severity === 'mandatory' && f.state === 'violated').length;
  } catch { return null; }
}

/**
 * يرتّب بدائل التوليد بعد مراجعة الناقد. designs: [{doc, ...}] الأول هو المختار من المحرك.
 * يعيد { designs, swapped } حيث designs بالأولوية ذاتها إلا عند التبديل الموثق.
 */
export function critiqueDesigns(designs, ctx = {}, opts = {}) {
  const lim = { ...CRITIC_LIMITS, ...opts };
  if (!Array.isArray(designs) || !designs.length) return { designs, swapped: null };
  const rows = designs.map(d => ({ d, c: critiqueDoc(d.doc) }));
  for (const r of rows) r.d.critique = r.c;
  const lead = rows[0];
  if (!lim.allowSwap || !lead.c.ok) return { designs, swapped: null };
  let best = null;
  for (const r of rows.slice(1)) if (r.c.ok && lead.c.review - r.c.review >= lim.minGain && (!best || r.c.review < best.c.review)) best = r;
  if (!best) return { designs, swapped: null };
  const mLead = mandatoryViolations(lead.d.doc, ctx), mBest = mandatoryViolations(best.d.doc, ctx);
  if (mLead === null || mBest === null || mBest > mLead) return { designs, swapped: null };
  // Mizan Score هو المرجع: لا تبديل إن نزلت درجة التصميم المقدَّم عن درجة المختار
  const sLead = planTotal(lead.d.doc), sBest = planTotal(best.d.doc);
  if (sLead === null || sBest === null || sBest < sLead) return { designs, swapped: null };
  const out = [best.d, ...rows.filter(r => r !== best).map(r => r.d)];
  const swapped = { from: designs.indexOf(lead.d), to: designs.indexOf(best.d), reviewBefore: lead.c.review, reviewAfter: best.c.review, mandatoryBefore: mLead, mandatoryAfter: mBest, scoreBefore: sLead, scoreAfter: sBest };
  best.d.critique = { ...best.c, swapped };
  return { designs: out, swapped };
}

/** سطر قصير للعميل عن أبرز ما رصده الناقد في التصميم المختار؛ فارغ إن لم يرصد شيئًا. */
export function critiqueNote(c) {
  if (!c?.ok || !c.review) return '';
  const first = c.top?.[0]?.reason;
  return `الناقد المعماري: ${c.review} ${c.review === 1 ? 'ملاحظة' : 'ملاحظات'} (${GRADE_AR[c.grade]})${first ? ' — ' + String(first).slice(0, 140) : ''}`;
}
export default { critiqueDoc, critiqueDesigns, critiqueNote, CRITIC_LIMITS, GRADE_AR };
