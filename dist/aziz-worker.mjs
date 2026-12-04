// عامل عزيز: إعادة التوليد والتصحيح الذاتي الثقيلان خارج خيط الواجهة (خاصة على الجوال). الحساب نفسه هو المحرك الأصلي.
import { regenerate } from './aziz-regenerate.mjs';
self.addEventListener('message', event => {
  const { op, session, opts } = event.data || {};
  try { if (op === 'regenerate') self.postMessage({ ok: true, result: regenerate(session, opts) }); else self.postMessage({ ok: false, error: 'عملية غير معروفة' }); }
  catch (e) { self.postMessage({ ok: false, error: String(e?.message || e) }); }
});
