// مزامنة المشاريع (dist/project-sync.mjs): تخزين نص مشفّر في جهاز العميل، مفهرس بمعرّف مشتق من رمزه، ومحمي بتجزئة إثبات الملكية.
// معطّلة افتراضيًا: تعمل فقط حين يفعّل المالك «مزامنة المشاريع» في لوحة الإدارة (sync_enabled) وبعد إنشاء جداول db/sync.sql.
// لا حسابات ولا بيانات شخصية: الخادم لا يرى المحتوى ولا الرمز. الحذف متاح لصاحب الرمز في أي وقت.
import { readSettings } from './site-settings.mjs';

export const SYNC_LIMITS = Object.freeze({ blobBytes: 8_200_000, bodyBytes: 8_400_000, putsPerHour: 120, readsPerHour: 600, failsPerWindow: 20, windowMs: 3600_000 });
const HEX64 = /^[0-9a-f]{64}$/, REV = /^[0-9a-f]{32}$/, B64 = /^[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (code, error, status) => json({ code, error }, status);
const sha256 = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
const same = (a, b) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };

async function rate(db, key, limit, now) {
  const row = await db.prepare('SELECT n, window_start FROM sync_rate WHERE k = ?').bind(key).first();
  if (!row || now - row.window_start > SYNC_LIMITS.windowMs) { await db.prepare('INSERT INTO sync_rate (k, n, window_start) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = 1, window_start = excluded.window_start').bind(key, now).run(); return true; }
  if (row.n >= limit) return false;
  await db.prepare('UPDATE sync_rate SET n = n + 1 WHERE k = ?').bind(key).run(); return true;
}

export function createSync({ now = () => Date.now() } = {}) {
  async function readBody(request) {
    const len = Number(request.headers.get('content-length') || 0); if (len > SYNC_LIMITS.bodyBytes) throw Object.assign(new Error('too_large'), { status: 413 });
    const text = await request.text(); if (text.length > SYNC_LIMITS.bodyBytes) throw Object.assign(new Error('too_large'), { status: 413 });
    try { return JSON.parse(text); } catch { throw Object.assign(new Error('bad_json'), { status: 400 }); }
  }
  return {
    async fetch(request, env) {
      const url = new URL(request.url), sub = url.pathname.replace(/^\/api\/sync/, '') || '/';
      const settings = await readSettings(env), enabled = String(settings.values?.sync_enabled ?? '0') === '1' && !!env?.DB;
      if (sub === '/status' && request.method === 'GET') return json({ enabled, version: 'mizan-sync/1', maxBytes: SYNC_LIMITS.blobBytes });
      if (!enabled) return fail('sync_disabled', 'مزامنة المشاريع غير مفعّلة بعد.', 503);
      if (request.method !== 'POST') return fail('method', 'هذا المسار يقبل POST فقط.', 405);
      let body; try { body = await readBody(request); } catch (e) { return fail(e.message, e.status === 413 ? 'المشروع أكبر من حد المزامنة.' : 'طلب غير صالح.', e.status || 400); }
      if (body?.v !== 'mizan-sync/1' || !HEX64.test(body.id || '') || !HEX64.test(body.auth || '')) return fail('bad_request', 'طلب مزامنة غير صالح.', 400);
      const db = env.DB, t = now(), ip = request.headers.get('cf-connecting-ip') || 'unknown', authHash = await sha256('auth|' + body.auth);
      const row = await db.prepare('SELECT id, auth_hash, rev, blob, updated_at FROM project_sync WHERE id = ?').bind(body.id).first();
      const owner = row ? same(row.auth_hash, authHash) : null;
      if (row && !owner) { if (!(await rate(db, 'fail:' + ip, SYNC_LIMITS.failsPerWindow, t))) return fail('locked', 'محاولات كثيرة؛ انتظر ثم أعد المحاولة.', 429); return fail('forbidden', 'الرمز لا يطابق هذا المشروع.', 403); }
      if (sub === '/get') {
        if (!(await rate(db, 'get:' + ip, SYNC_LIMITS.readsPerHour, t))) return fail('rate', 'طلبات كثيرة؛ انتظر قليلًا.', 429);
        if (!row) return fail('not_found', 'لا توجد نسخة سحابية لهذا الرمز.', 404);
        return json({ rev: row.rev, updatedAt: row.updated_at, blob: row.blob });
      }
      if (sub === '/delete') { if (row) await db.prepare('DELETE FROM project_sync WHERE id = ?').bind(body.id).run(); return json({ deleted: !!row }); }
      if (sub === '/put') {
        if (!(await rate(db, 'put:' + ip, SYNC_LIMITS.putsPerHour, t))) return fail('rate', 'طلبات كثيرة؛ انتظر قليلًا.', 429);
        if (!REV.test(body.rev || '') || (body.base !== null && body.base !== undefined && !REV.test(body.base)) || typeof body.blob !== 'string' || !B64.test(body.blob)) return fail('bad_request', 'طلب مزامنة غير صالح.', 400);
        if (body.blob.length > SYNC_LIMITS.blobBytes) return fail('too_large', 'المشروع أكبر من حد المزامنة.', 413);
        const iso = new Date(t).toISOString();
        if (!row) { await db.prepare('INSERT INTO project_sync (id, auth_hash, rev, blob, size, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(body.id, authHash, body.rev, body.blob, body.blob.length, iso, iso).run(); return json({ rev: body.rev, created: true }); }
        if (row.rev !== body.base) return json({ code: 'conflict', error: 'تغيّر المشروع في جهاز آخر بعد آخر مزامنة لهذا الجهاز.', rev: row.rev, updatedAt: row.updated_at }, 409);
        await db.prepare('UPDATE project_sync SET rev = ?, blob = ?, size = ?, updated_at = ? WHERE id = ? AND rev = ?').bind(body.rev, body.blob, body.blob.length, iso, body.id, row.rev).run();
        return json({ rev: body.rev, created: false });
      }
      return fail('not_found', 'غير موجود.', 404);
    },
  };
}
export default createSync();
