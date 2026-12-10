// لقطات الواجهات المُصيَّرة من «الواجهة الواقعية» نفسها (الطراز والخامات التي اختارها العميل): أمامية وزاوية وجانبية وخلفية
// بالكاميرات الجاهزة في الإطار، تُحفظ مربوطة ببصمة المخطط وتظهر في المخرجات وكتاب المشروع ولوحة العرض.
// هي مناظير شبه أمامية للعرض، لا رسومات بمقياس: الواجهات المرسومة بالمقياس تبقى في لوحتي A-E1 وA-E2.
import { documentHash } from './delivery-ui.mjs';

export const FACADE_VIEWS_KEY = 'mizan.studio.facadeviews.bound.v1';
export const FACADE_VIEWS = Object.freeze([
  { id: 'front', name: 'الواجهة الأمامية' }, { id: 'corner', name: 'منظور الزاوية' }, { id: 'side', name: 'الواجهة الجانبية' }, { id: 'back', name: 'الواجهة الخلفية' },
]);
const IMG = /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/, MAX = 1500000, IDS = new Set(FACADE_VIEWS.map(v => v.id));

export async function saveFacadeViews(storage, doc, items, meta = {}) {
  const ok = (items || []).filter(x => x && IDS.has(x.id) && IMG.test(x.image || '') && x.image.length <= MAX).map(x => ({ id: x.id, name: FACADE_VIEWS.find(v => v.id === x.id).name, image: x.image }));
  if (!ok.length) return false;
  storage.setItem(FACADE_VIEWS_KEY, JSON.stringify({ documentHash: await documentHash(doc), style: typeof meta.style === 'string' ? meta.style.slice(0, 40) : null, items: ok, at: new Date().toISOString() }));
  return true;
}
export async function loadFacadeViews(storage, doc) {
  try {
    const s = JSON.parse(storage.getItem(FACADE_VIEWS_KEY) || 'null');
    if (!s || s.documentHash !== await documentHash(doc)) return null;
    const order = FACADE_VIEWS.map(v => v.id), items = (s.items || []).filter(x => IDS.has(x.id) && IMG.test(x.image || '')).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    return items.length ? { style: s.style || null, items } : null;
  } catch { return null; }
}

/** يلتقط المناظير من إطار الواجهة الواقعية (يحتاج __facadeNav و__facadeHQ داخله) ثم يعيد الكاميرا إلى موضعها الأول. */
export async function captureFacadeViews(frame, { views = FACADE_VIEWS.map(v => v.id), samples = 24, settleMs = 900, onProgress = null, encode } = {}) {
  const w = frame?.contentWindow, nav = w?.__facadeNav, hq = w?.__facadeHQ;
  if (!nav || typeof nav.view !== 'function' || typeof hq !== 'function') throw new Error('الواجهة الواقعية لم تكتمل بعد');
  const out = [];
  try {
    for (const [i, id] of views.entries()) {
      onProgress?.(i, views.length, FACADE_VIEWS.find(v => v.id === id)?.name || id);
      nav.view(id);
      await new Promise(r => setTimeout(r, settleMs)); // انتقال الكاميرا (~700 م.ث) يكتمل قبل التصيير
      const r = await hq({ scale: 1, samples });
      if (!r?.blob) throw new Error('تعذّر تصيير ' + id);
      out.push({ id, name: FACADE_VIEWS.find(v => v.id === id)?.name || id, image: await encode(r.blob) });
    }
  } finally { try { nav.view('home'); } catch { /* الكاميرا تبقى حيث هي */ } }
  return out;
}

export default { FACADE_VIEWS_KEY, FACADE_VIEWS, saveFacadeViews, loadFacadeViews, captureFacadeViews };
