// عامل التوليد: البحث عن التوزيعات (توليد أولي، تصميم آخر، علاج الملاحظات، الدمج، تشخيص التعذّر) يجري هنا
// خارج الخيط الرئيسي حتى لا تتجمّد الواجهة. الدوال نفسها بلا تغيير: نفس المدخلات ← نفس التصاميم.
import { generateInitialDesign, diagnoseFit } from './home-flow.mjs';
import { createSession, redesign, mergeDesigns, extendSession } from './design-session.mjs';
import { applyFix } from './design-fixes.mjs';
import { refineDesign } from './design-refine.mjs';

export const OPS = {
  /** توليد أولي + جلسة التصميم؛ ومعها ما يلزم لتسليم المرسم إن تعذّر الحفظ. */
  async generate({ input, sessionArgs }) {
    const out = await generateInitialDesign(input);
    return { session: createSession({ ...sessionArgs, result: out }), handoff: { doc: out.doc, notes: out.notes || [], dna: out.dna || null, alternatives: out.alternatives || [] } };
  },
  redesign: ({ session, ask }) => redesign(session, ask),
  /** خطوة إكمال واحدة في الخلفية (تصميم مختلف يُضاف في نهاية القائمة)؛ تُسلسل من الصفحة حتى يتقدّم طلب العميل عليها. */
  extend: ({ session, target, relaxed }) => extendSession(session, { target, relaxed: !!relaxed }),
  fix: ({ session, id }) => applyFix(session, id),
  /** «حسّن هذا التصميم»: تعديلات صغيرة آمنة حتمية؛ النتيجة قبل/بعد أو «لا تحسين متاح» بسببه. لا يمسّ الجلسة. */
  refine: ({ session, index }) => refineDesign(session, index ?? session.current),
  merge: ({ session, a, b }) => mergeDesigns(session, a, b),
  diagnose: ({ input }) => diagnoseFit(input),
  ping: async () => 'ready',
};
/** النتيجة بيانات صِرفة كما تُحفظ في التخزين (JSON)، فتطابق ما تقرؤه الصفحات بعد الحفظ حرفيًا. */
export const plain = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
/** The proposal crosses to the page without the heavy design object: what it relaxes, with numbers, and the signature to approve. */
const proposalData = p => (p ? { state: p.state, signature: p.signature, applied: p.applied, relaxedAsked: p.relaxedAsked, floorsChanged: p.floorsChanged, floors: p.floors, floorsAsked: p.floorsAsked, statement: p.statement } : null);
export const errorData = e => ({ message: e?.message || String(e), code: e?.code || null, unclear: e?.unclear || null, v3Findings: e?.v3Findings || null, spatial: e?.spatial || null, proposal: proposalData(e?.proposal), name: e?.name || 'Error' });

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof document === 'undefined') {
  self.addEventListener('message', async ev => {
    const { id, op, args } = ev.data || {};
    try { if (!OPS[op]) throw Error('عملية غير معروفة: ' + op); self.postMessage({ id, ok: true, result: plain(await OPS[op](args || {})) }); }
    catch (e) { self.postMessage({ id, ok: false, error: errorData(e) }); }
  });
}
