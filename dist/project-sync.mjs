// مزامنة المشاريع بين الموقع وتطبيقي iOS وAndroid بلا حسابات: لكل مشروع «رمز مزامنة» يملكه العميل وحده.
// - الرمز (32 بايت عشوائية) لا يغادر الجهاز؛ يُشتق منه: معرّف الصف، وإثبات الملكية، ومفتاح التشفير (HKDF-SHA-256).
// - الملف يُشفَّر في الجهاز (AES-GCM 256) قبل الرفع؛ الخادم يخزّن نصًا مشفّرًا لا يستطيع قراءته، ويخزّن تجزئة الإثبات لا الإثبات.
// - التعارض: كل رفع يذكر النسخة التي بُني عليها؛ إن تغيّرت في الخادم يُرفض (409) ويقرر العميل: الاحتفاظ بالنسختين أو الاستبدال.
// - جهاز ثانٍ: يُدخل الرمز نفسه (نص أو رمز QR) فيرى المشروع. فقد الرمز = فقد النسخة السحابية (لا استعادة من الخادم).
// يعمل في المتصفح وعارض التطبيق (WebCrypto في سياق آمن). الخادم: worker/sync.mjs (معطّل افتراضيًا حتى يفعّله المالك).
export const SYNC_VERSION = 'mizan-sync/1';
export const SYNC_MAX_BYTES = 6_000_000;
const te = new TextEncoder(), td = new TextDecoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = h => new Uint8Array(String(h).match(/../g).map(x => parseInt(x, 16)));
const b64 = bytes => { let s = ''; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const subtle = () => { const s = globalThis.crypto?.subtle; if (!s) throw new Error('التشفير غير متاح في هذا المتصفح (يحتاج اتصالًا آمنًا).'); return s; };

/** رمز مزامنة جديد: 64 خانة سداسية. يُعرض للعميل مقسّمًا (مجموعات من 4) ليُنسخ أو يُمسح. */
export function newSyncKey() { const u = new Uint8Array(32); crypto.getRandomValues(u); return hex(u); }
export const formatKey = k => String(k).replace(/[^0-9a-f]/gi, '').toLowerCase().match(/.{1,4}/g)?.join('-') || '';
export const normalizeKey = k => { const x = String(k || '').replace(/[^0-9a-f]/gi, '').toLowerCase(); if (x.length !== 64) throw new Error('رمز المزامنة غير صحيح (64 خانة).'); return x; };

async function sha256hex(text) { return hex(await subtle().digest('SHA-256', te.encode(text))); }
/** المعرّف والإثبات: تجزئتان مستقلتان للرمز؛ الخادم لا يستطيع اشتقاق الرمز منهما. */
export async function deriveIds(key) { const k = normalizeKey(key); return { id: await sha256hex('mizan-sync-id|' + k), auth: await sha256hex('mizan-sync-auth|' + k) }; }
async function aesKey(key) {
  const base = await subtle().importKey('raw', unhex(normalizeKey(key)), 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('mizan-sync-salt/1'), info: te.encode('mizan-sync-enc') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** يشفّر نص ملف المشروع: «iv.ciphertext» بترميز base64. */
export async function seal(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(SYNC_VERSION) }, await aesKey(key), te.encode(text));
  return b64(iv) + '.' + b64(ct);
}
export async function open(key, sealed) {
  const [iv, ct] = String(sealed).split('.'); if (!iv || !ct) throw new Error('نسخة سحابية تالفة.');
  try { return td.decode(await subtle().decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: te.encode(SYNC_VERSION) }, await aesKey(key), unb64(ct))); }
  catch { throw new Error('تعذّر فك النسخة: الرمز لا يطابق هذا المشروع أو النسخة تالفة.'); }
}
/** رقم نسخة: تجزئة المحتوى المشفّر (يتغير بكل رفع). */
export const revOf = sealed => sha256hex('rev|' + sealed).then(h => h.slice(0, 32));

async function post(path, body, fetchImpl) {
  const r = await fetchImpl(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch { /* ليس JSON */ }
  if (!r.ok) throw Object.assign(new Error(j?.error || 'تعذّرت المزامنة.'), { status: r.status, code: j?.code, server: j });
  return j;
}
const F = () => (...a) => fetch(...a);
export async function syncStatus({ fetchImpl = F() } = {}) { try { const r = await fetchImpl('/api/sync/status'); return r.ok ? await r.json() : { enabled: false }; } catch { return { enabled: false, offline: true }; } }
/** يرفع ملف المشروع مشفّرًا. base: رقم النسخة التي بُني عليها هذا الجهاز (null لأول رفع). يعيد { rev }. 409 = تغيّر في جهاز آخر. */
export async function push(key, bundleText, { base = null, fetchImpl = F() } = {}) {
  if (bundleText.length > SYNC_MAX_BYTES) throw new Error('المشروع أكبر من حد المزامنة.');
  const { id, auth } = await deriveIds(key), blob = await seal(key, bundleText), rev = await revOf(blob);
  await post('/api/sync/put', { v: SYNC_VERSION, id, auth, rev, base, blob }, fetchImpl);
  return { rev };
}
/** يجلب النسخة السحابية ويفكها. null إن لم توجد. */
export async function pull(key, { fetchImpl = F() } = {}) {
  const { id, auth } = await deriveIds(key);
  try { const j = await post('/api/sync/get', { v: SYNC_VERSION, id, auth }, fetchImpl); return { rev: j.rev, updatedAt: j.updatedAt, text: await open(key, j.blob) }; }
  catch (e) { if (e.status === 404) return null; throw e; }
}
/** يحذف النسخة السحابية نهائيًا (حق العميل في حذف بياناته). */
export async function remove(key, { fetchImpl = F() } = {}) { const { id, auth } = await deriveIds(key); return post('/api/sync/delete', { v: SYNC_VERSION, id, auth }, fetchImpl); }

export default { SYNC_VERSION, SYNC_MAX_BYTES, newSyncKey, formatKey, normalizeKey, deriveIds, seal, open, revOf, syncStatus, push, pull, remove };
