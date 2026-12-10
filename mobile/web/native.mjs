// جسر الإضافات الأصلية (Capacitor 8) بلا حزمة JavaScript إضافية: يستدعي الإضافة باسمها عبر جسر Capacitor المحقون في الصفحة.
// في المتصفح (معاينة أو اختبار) كل دالة لها بديل ويب صريح، فلا تتوقف الواجهة إن غاب الجسر.
const cap = () => globalThis.Capacitor;
export const isNative = () => !!cap()?.isNativePlatform?.();
export const platform = () => (isNative() ? cap().getPlatform() : 'web');

const proxies = new Map();
function plugin(name) {
  const C = cap(); if (!C) return null;
  if (C.Plugins?.[name]) return C.Plugins[name];
  if (typeof C.registerPlugin === 'function') { if (!proxies.has(name)) proxies.set(name, C.registerPlugin(name)); return proxies.get(name); }
  return null;
}
/** استدعاء دالة إضافة أصلية. يرمي خطأ «غير متاح» خارج التطبيق. */
export async function call(name, method, options = {}) {
  const C = cap();
  if (!isNative()) throw Object.assign(new Error(`${name}.${method} غير متاح خارج التطبيق`), { code: 'UNAVAILABLE' });
  const p = plugin(name);
  if (p && typeof p[method] === 'function') return p[method](options);
  if (typeof C.nativePromise === 'function') return C.nativePromise(name, method, options);
  throw Object.assign(new Error(`${name} غير مثبتة`), { code: 'UNIMPLEMENTED' });
}
/** مستمع حدث أصلي (زر الرجوع، تغيّر الشبكة، لوحة المفاتيح). يعيد دالة الإلغاء. */
export async function listen(name, eventName, fn) {
  if (!isNative()) return () => {};
  const p = plugin(name);
  if (p && typeof p.addListener === 'function') { const h = await p.addListener(eventName, fn); return () => h?.remove?.(); }
  const C = cap();
  if (typeof C.nativeCallback === 'function') { const id = C.nativeCallback(name, 'addListener', { eventName }, fn); return () => { try { C.nativeCallback(name, 'removeListener', { eventName, callbackId: id }, () => {}); } catch { /* لا شيء */ } }; }
  return () => {};
}
const safe = async (fn, fallback = null) => { try { return await fn(); } catch { return fallback; } };

// ---------------------------------------------------------------------------------------------------------- ملفات
export const blobToBase64 = blob => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => reject(r.error || new Error('تعذّر قراءة الملف')); r.readAsDataURL(blob); });
export const cleanName = name => String(name || 'mizan-file').replace(/[\\/:*?"<>|#&'\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || 'mizan-file';
/** مجلد البيانات الخاص بالتطبيق: Library في iOS (لا يظهر في تطبيق «الملفات») ومجلد ملفات التطبيق في Android. */
export const privateDir = () => (platform() === 'ios' ? 'LIBRARY' : 'DATA');
/** يكتب ملفًا في مجلد التطبيق (الخاص للمكتبة، Cache للمشاركة، Documents لـ «الملفات» في iOS). يعيد { uri, path }. */
export async function writeFile(path, blobOrText, directory = privateDir()) {
  const text = typeof blobOrText === 'string';
  const res = await call('Filesystem', 'writeFile', { path, directory, recursive: true, ...(text ? { data: blobOrText, encoding: 'utf8' } : { data: await blobToBase64(blobOrText) }) });
  return { uri: res?.uri, path };
}
export async function readText(path, directory = privateDir()) { const r = await call('Filesystem', 'readFile', { path, directory, encoding: 'utf8' }); return r?.data ?? ''; }
export async function listDir(path, directory = privateDir()) { const r = await safe(() => call('Filesystem', 'readdir', { path, directory }), { files: [] }); return (r?.files || []).map(f => (typeof f === 'string' ? { name: f } : f)); }
export async function removeFile(path, directory = privateDir()) { return call('Filesystem', 'deleteFile', { path, directory }); }
/** هل الملف موجود؟ يمشي المسار من الجذر بقوائم المجلدات، فلا يطلب ملفًا غائبًا (لا رسالة خطأ أصلية في السجل). */
export async function exists(path, directory = privateDir()) {
  const parts = String(path).split('/').filter(Boolean); let dir = '';
  for (const name of parts) {
    if (!(await listDir(dir, directory)).some(f => f.name === name)) return false;
    dir = dir ? `${dir}/${name}` : name;
  }
  return parts.length > 0;
}

/**
 * يحفظ ملفًا ويفتح ورقة المشاركة (حفظ في «الملفات» أو Drive أو إرسال). في iOS تبقى نسخة في «الملفات ← على iPhone ← الميزان الهندسي».
 * خارج التطبيق: تنزيل عادي.
 */
export async function saveAndShare(name, blob, { title = 'الميزان الهندسي', keepCopy = true } = {}) {
  const file = cleanName(name);
  if (!isNative()) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800); return { shared: false, downloaded: true }; }
  const { uri } = await writeFile('exports/' + file, blob, 'CACHE');
  if (keepCopy) await safe(() => writeFile(file, blob, platform() === 'ios' ? 'DOCUMENTS' : 'DATA'));
  const can = await safe(() => call('Share', 'canShare'), { value: true });
  if (can?.value === false) return { shared: false, uri };
  await call('Share', 'share', { title, dialogTitle: title, files: [uri] }).catch(e => { if (!/cancel/i.test(String(e?.message || e))) throw e; });
  return { shared: true, uri };
}

// ---------------------------------------------------------------------------------------------------------- كاميرا
/**
 * صورة من الكاميرا أو المعرض (يختار العميل). تعيد Blob بصيغة JPEG بأقصى بعد maxSide، أو null إن ألغى.
 * خارج التطبيق: حقل ملف بالتقاط مباشر (الجوال يفتح الكاميرا).
 */
export async function takePhoto({ maxSide = 1800, quality = 82, source = 'PROMPT' } = {}) {
  if (isNative()) {
    try {
      const r = await call('Camera', 'getPhoto', { resultType: 'dataUrl', source, quality, width: maxSide, height: maxSide, correctOrientation: true, saveToGallery: false,
        promptLabelHeader: 'صورة', promptLabelCancel: 'إلغاء', promptLabelPhoto: 'من الصور', promptLabelPicture: 'التقاط بالكاميرا' });
      if (!r?.dataUrl) return null;
      return await (await fetch(r.dataUrl)).blob();
    } catch (e) { if (/cancel|denied|User cancelled/i.test(String(e?.message || e))) return null; throw e; }
  }
  return new Promise(resolve => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' }); input.setAttribute('capture', 'environment');
    input.onchange = () => resolve(input.files?.[0] || null); input.oncancel = () => resolve(null); input.click();
  });
}

// ---------------------------------------------------------------------------------------------------------- واجهة
export const haptic = (style = 'LIGHT') => (isNative() ? safe(() => call('Haptics', 'impact', { style })) : Promise.resolve(null));
export const hideSplash = () => (isNative() ? safe(() => call('SplashScreen', 'hide', { fadeOutDuration: 250 })) : Promise.resolve(null));
export const setBars = style => (isNative() ? safe(() => call('SystemBars', 'setStyle', { style })) : Promise.resolve(null));
export async function networkStatus() { if (isNative()) { const s = await safe(() => call('Network', 'getStatus')); if (s) return s; } return { connected: navigator.onLine !== false, connectionType: 'unknown' }; }
export async function onNetwork(fn) {
  if (isNative()) return listen('Network', 'networkStatusChange', fn);
  const on = () => fn({ connected: true }), off = () => fn({ connected: false });
  addEventListener('online', on); addEventListener('offline', off); return () => { removeEventListener('online', on); removeEventListener('offline', off); };
}
export const appInfo = () => (isNative() ? safe(() => call('App', 'getInfo')) : Promise.resolve(null));
export const exitApp = () => (isNative() ? safe(() => call('App', 'minimizeApp')) : Promise.resolve(null));
export const onBack = fn => listen('App', 'backButton', fn);
export const prefs = {
  async get(key) { if (isNative()) { const r = await safe(() => call('Preferences', 'get', { key })); return r?.value ?? null; } try { return localStorage.getItem('mz.pref.' + key); } catch { return null; } },
  async set(key, value) { if (isNative()) return safe(() => call('Preferences', 'set', { key, value: String(value) })); try { localStorage.setItem('mz.pref.' + key, String(value)); } catch { /* لا تخزين */ } return null; },
};

export default { isNative, platform, call, listen, privateDir, writeFile, readText, listDir, removeFile, exists, saveAndShare, takePhoto, haptic, hideSplash, setBars, networkStatus, onNetwork, appInfo, exitApp, onBack, prefs, cleanName, blobToBase64 };
