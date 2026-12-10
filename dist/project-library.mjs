// ملف المشروع (mizan-project/1): المشروع الحالي كاملًا (الأرض والتصميم والمرسم والواجهة والأنظمة…) في ملف واحد
// يُحفظ ويُفتح ويُشارك ويُزامن بين الموقع وتطبيقي iOS وAndroid. المصدر واحد: مفاتيح المشروع نفسها في dist/project-lifecycle.mjs.
// وحدة نقية: التخزين يُمرَّر. لا تُكتب إلا مفاتيح المشروع المعروفة، ولا يُقبل ملف يتجاوز الحجم أو بصيغة أخرى.
import { PROJECT_KEYS, hasProject, summarize, clearProject, archiveCurrent } from './project-lifecycle.mjs';

export const BUNDLE_FORMAT = 'mizan-project/1';
export const BUNDLE_MAX_BYTES = 12_000_000;
const KEYS = new Set(PROJECT_KEYS);
const get = (store, k) => { try { return store.getItem(k); } catch { return null; } };

/** معرّف ثابت للمشروع: تاريخ إنشاء جلسة التصميم إن وُجد، وإلا يُنشأ مرة ويُحفظ مع المشروع. */
export function projectId(local) {
  try { const s = JSON.parse(get(local, 'mizan.design.session.v1') || 'null'); if (s?.createdAt) return 'p-' + String(s.createdAt).replace(/[^0-9A-Za-z]/g, '').slice(0, 24); } catch { /* بلا جلسة */ }
  try { const h = JSON.parse(get(local, 'mizan.home.state.v1') || 'null'); if (h?.startedAt) return 'p-' + String(h.startedAt).replace(/[^0-9A-Za-z]/g, '').slice(0, 24); } catch { /* بلا حالة */ }
  return null;
}
/** عنوان مقروء: عنوان المخطط، أو أبعاد الأرض، أو «مشروع بلا اسم». */
export function projectTitle(data) {
  try { const d = JSON.parse(data['mizan.studio.doc.v1'] || 'null'); if (d?.title && !/^تصميم أولي/.test(d.title)) return String(d.title).slice(0, 80); } catch { /* بلا مخطط */ }
  const s = summarize(data, 0);
  return s.land ? `أرض ${s.land.width} × ${s.land.length} م` : 'مشروع بلا اسم';
}

/** لقطة المشروع الحالي ملفًا. null إن لم يوجد مشروع فيه عمل. */
export function bundleCurrent(local, now = Date.now(), id = null) {
  if (!hasProject(local)) return null;
  const data = {}; for (const k of PROJECT_KEYS) { const v = get(local, k); if (v !== null) data[k] = v; }
  const pid = id || projectId(local) || 'p-' + now.toString(36);
  return { format: BUNDLE_FORMAT, id: pid, title: projectTitle(data), savedAt: new Date(now).toISOString(), summary: summarize(data, now), data };
}

/** يقرأ ملف مشروع ويتحقق منه. يرمي خطأ عربيًا واضحًا عند الرفض. */
export function parseBundle(text) {
  if (typeof text !== 'string' || !text) throw new Error('الملف فارغ.');
  if (text.length > BUNDLE_MAX_BYTES) throw new Error('ملف المشروع أكبر من المسموح.');
  let b; try { b = JSON.parse(text); } catch { throw new Error('ليس ملف مشروع من الميزان الهندسي.'); }
  if (!b || b.format !== BUNDLE_FORMAT || !b.data || typeof b.data !== 'object') throw new Error('ليس ملف مشروع من الميزان الهندسي.');
  const data = {};
  for (const [k, v] of Object.entries(b.data)) if (KEYS.has(k) && typeof v === 'string') data[k] = v;
  if (!Object.keys(data).length) throw new Error('الملف لا يحوي مشروعًا.');
  return { format: BUNDLE_FORMAT, id: typeof b.id === 'string' ? b.id.slice(0, 40) : 'p-' + Date.now().toString(36), title: projectTitle(data), savedAt: typeof b.savedAt === 'string' ? b.savedAt : null, summary: summarize(data, Date.now()), data };
}

/**
 * يفتح ملف مشروع مكان الحالي. الحالي يُحفظ أولًا في «مشاريعي السابقة» (archive=true) فلا يضيع.
 * يعيد { ok, archived } ؛ ok=false إن تعذّرت الكتابة (التخزين ممتلئ) ويبقى الحالي كما كان.
 */
export function openBundle(local, session, bundle, { archive = true, now = Date.now() } = {}) {
  const b = typeof bundle === 'string' ? parseBundle(bundle) : bundle;
  const before = {}; for (const k of PROJECT_KEYS) { const v = get(local, k); if (v !== null) before[k] = v; }
  const archived = archive && hasProject(local) ? archiveCurrent(local, now) : null;
  clearProject(local, session);
  try { for (const [k, v] of Object.entries(b.data)) local.setItem(k, v); }
  catch { clearProject(local, session); for (const [k, v] of Object.entries(before)) { try { local.setItem(k, v); } catch { /* أفضل جهد */ } } return { ok: false, archived }; }
  return { ok: true, archived };
}

export const bundleText = b => JSON.stringify(b);
export const bundleFileName = b => `mizan-project-${String(b.title || 'project').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'project'}.mizan.json`;

export default { BUNDLE_FORMAT, BUNDLE_MAX_BYTES, projectId, projectTitle, bundleCurrent, parseBundle, openBundle, bundleText, bundleFileName };
