// ذاكرة المنزل: ما يحفظه الميزان عن قرارات العميل في جلسته — المخطط الأصلي (لقطة لا تُمس)، والقرارات بترتيبها،
// والسيناريوهات المجرَّبة («ماذا لو؟») ونتيجتها. الأجزاء المعتمدة تبقى في أقفال الجلسة (design-lock) ولا تُنسخ هنا؛ الذاكرة تشير إليها.
// نقي: بلا DOM ولا تخزين؛ كل دالة تعيد جلسة جديدة ولا تعدّل الممرَّرة.
import { parseDoc, serialize, drawingRevision } from './draw/doc.mjs';

export const MEMORY_VERSION = 'home-memory/1';
export const DECISION_AR = Object.freeze({
  original: 'حُفظ المخطط الأصلي', lock: 'اعتماد جزء', unlock: 'فكّ اعتماد جزء', 'scenario-run': 'تجربة سيناريو',
  'scenario-approved': 'اعتماد سيناريو', 'scenario-discarded': 'استبعاد سيناريو', 'design-approved': 'اعتماد التصميم', request: 'طلب',
});
const clone = v => JSON.parse(JSON.stringify(v));
const stamp = now => (now instanceof Date ? now : new Date(now ?? Date.now())).toISOString();

/** يضمن وجود الذاكرة؛ وعند أول استدعاء يحفظ التصميم المعروض «مخططًا أصليًا» (لقطة نصية كاملة ومراجعتها). */
export function ensureMemory(session, { now = Date.now() } = {}) {
  const s = clone(session);
  if (!s.memory || s.memory.version !== MEMORY_VERSION) s.memory = { version: MEMORY_VERSION, original: null, decisions: [], scenarios: [] };
  if (!s.memory.original && s.designs?.[s.current]) {
    const text = s.designs[s.current].doc;
    s.memory.original = { design: s.current, doc: text, revision: drawingRevision(parseDoc(text)), at: stamp(now) };
    s.memory.decisions.push({ at: stamp(now), kind: 'original', text: `المخطط الأصلي: التصميم ${s.current + 1}`, design: s.current });
  }
  return s;
}

/** يضيف قرارًا إلى السجل. kind من DECISION_AR. */
export function recordDecision(session, { kind, text, design = session.current, ref = null }, { now = Date.now() } = {}) {
  if (!DECISION_AR[kind]) throw Object.assign(new Error('نوع قرار غير معروف: ' + kind), { code: 'BAD_DECISION' });
  const s = ensureMemory(session, { now });
  s.memory.decisions.push({ at: stamp(now), kind, text: String(text || DECISION_AR[kind]).slice(0, 300), design, ref });
  return s;
}

/** المخطط الأصلي كما حُفظ (مستند) أو null. */
export const originalDoc = session => (session?.memory?.original ? parseDoc(session.memory.original.doc) : null);
/** هل بقي المخطط الأصلي سليمًا؟ يقارن اللقطة بمراجعتها المحفوظة (لا يُعدَّل أبدًا؛ هذا فحص سلامة). */
export function originalIntact(session) {
  const o = session?.memory?.original; if (!o) return null;
  try { return drawingRevision(parseDoc(o.doc)) === o.revision; } catch { return false; }
}

/** ما يُعرض للعميل: الأصل، والأجزاء المعتمدة (من الأقفال)، والقرارات، والسيناريوهات وحالتها. */
export function memoryView(session) {
  const m = session?.memory || { decisions: [], scenarios: [], original: null };
  return {
    original: m.original ? { design: m.original.design, at: m.original.at, intact: originalIntact(session) } : null,
    approvedParts: (session.locks || []).map(l => ({ key: l.key, name: l.name, type: l.type })),
    decisions: m.decisions.map(d => ({ ...d, kindAr: DECISION_AR[d.kind] || d.kind })),
    scenarios: m.scenarios.map(x => ({ id: x.id, label: x.label, status: x.status, verdict: x.verdict, at: x.at })),
    designApproved: Number.isInteger(session.approved) ? session.approved : null,
  };
}

/** يحفظ ملخص سيناريو (بلا مستنداته الكبيرة: المستند المقترح يُحفظ مرة واحدة كنص). */
export function rememberScenario(session, sc, { now = Date.now() } = {}) {
  const s = ensureMemory(session, { now });
  const keep = { id: sc.id, label: sc.label, spec: sc.spec, status: sc.status, verdict: sc.verdict, base: sc.base, at: stamp(now), doc: sc.after ? serialize(sc.after) : null, summary: sc.summary || null };
  s.memory.scenarios = [...s.memory.scenarios.filter(x => x.id !== sc.id), keep];
  s.memory.decisions.push({ at: stamp(now), kind: 'scenario-run', text: `جُرّب: ${sc.label}`, design: sc.base, ref: sc.id });
  return s;
}
export function setScenarioStatus(session, id, status, { now = Date.now(), text = '' } = {}) {
  const s = ensureMemory(session, { now }), x = s.memory.scenarios.find(v => v.id === id);
  if (!x) throw Object.assign(new Error('السيناريو غير موجود.'), { code: 'NO_SCENARIO' });
  x.status = status;
  s.memory.decisions.push({ at: stamp(now), kind: status === 'approved' ? 'scenario-approved' : 'scenario-discarded', text: text || `${status === 'approved' ? 'اعتُمد' : 'استُبعد'}: ${x.label}`, design: x.base, ref: id });
  return s;
}

export default { MEMORY_VERSION, DECISION_AR, ensureMemory, recordDecision, originalDoc, originalIntact, memoryView, rememberScenario, setScenarioStatus };
