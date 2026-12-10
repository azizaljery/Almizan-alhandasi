// صور الأرض والموقع للمشروع (من كاميرا الجوال في التطبيق، أو من ملف في الموقع): تظهر في المخرجات وكتاب المشروع.
// تُحفظ في IndexedDB على الجهاز نفسه، مربوطة بمعرّف المشروع، مصغّرة (JPEG بأقصى بعد 1600) وحتى 12 صورة للمشروع.
// لا تُرفع إلى أي خادم. المصدر واحد للموقع وتطبيقي iOS وAndroid؛ الكاميرا الأصلية تُستعمل إن وفّرها التطبيق (globalThis.MizanNative).
export const PHOTO_LIMITS = Object.freeze({ perProject: 12, maxSide: 1600, quality: .82, bookMax: 8 });
const DB = 'mizan-site-photos', STORE = 'photos';
const IMG = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function db() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('التخزين المحلي للصور غير متاح.'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: 'id' }); s.createIndex('pid', 'pid'); };
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error || new Error('تعذّر فتح التخزين المحلي.'));
  });
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((resolve, reject) => { const t = d.transaction(STORE, mode), s = t.objectStore(STORE); let out; Promise.resolve(fn(s)).then(v => { out = v; }); t.oncomplete = () => { d.close(); resolve(out); }; t.onerror = () => { d.close(); reject(t.error); }; }); };
const req = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

/** يصغّر الصورة إلى JPEG ويعيد data URL (يعمل في المتصفح وعارض التطبيق). */
export async function shrink(blob, { maxSide = PHOTO_LIMITS.maxSide, quality = PHOTO_LIMITS.quality } = {}) {
  const bmp = await createImageBitmap(blob), k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return c.toDataURL('image/jpeg', quality);
}
export async function listPhotos(pid) {
  if (!pid) return [];
  try { return (await tx('readonly', s => req(s.index('pid').getAll(pid)))).filter(p => IMG.test(p.image || '')).sort((a, b) => a.at - b.at); } catch { return []; }
}
/** يضيف صورة (Blob أو data URL). يرمي إن بلغ المشروع حده. */
export async function addPhoto(pid, input, { note = '' } = {}) {
  if (!pid) throw new Error('ابدأ مشروعًا أولًا.');
  const have = await listPhotos(pid); if (have.length >= PHOTO_LIMITS.perProject) throw new Error(`حد الصور ${PHOTO_LIMITS.perProject} لكل مشروع.`);
  const image = typeof input === 'string' ? input : await shrink(input);
  if (!IMG.test(image)) throw new Error('ليست صورة.');
  const p = { id: 'ph-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), pid, at: Date.now(), note: String(note).slice(0, 140), image };
  await tx('readwrite', s => req(s.put(p))); return p;
}
export async function removePhoto(id) { return tx('readwrite', s => req(s.delete(id))); }
/** للكتاب واللوحة: حتى bookMax صورة بترتيب الالتقاط. */
export async function photosForBook(pid) { return (await listPhotos(pid)).slice(0, PHOTO_LIMITS.bookMax).map(p => ({ image: p.image, at: p.at, note: p.note })); }

/** صورة جديدة: كاميرا التطبيق إن وُجدت، وإلا حقل ملف بالتقاط مباشر (الجوال يفتح الكاميرا). null إن ألغى العميل. */
export async function pickPhoto() {
  const N = globalThis.MizanNative;
  if (N?.isNative?.()) return N.takePhoto({ maxSide: PHOTO_LIMITS.maxSide });
  return new Promise(resolve => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' }); input.setAttribute('capture', 'environment');
    input.onchange = () => resolve(input.files?.[0] || null); input.addEventListener('cancel', () => resolve(null)); input.click();
  });
}

export default { PHOTO_LIMITS, shrink, listPhotos, addPhoto, removePhoto, photosForBook, pickPhoto };
