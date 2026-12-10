// الأدوار والطلبات (المرحلة الثالثة من لوحة الإدارة) — الرفض هو الافتراضي، والتحقق كله على الخادم:
//   المالك:   حساب الإدارة الحالي (admin_auth) — كل الصلاحيات، ومنها إدارة المراجعين وإسناد الطلبات.
//   المراجع:  حساب يُنشئه المالك بكلمة سر مؤقتة يلزم تغييرها أول دخول — يرى الطلبات المسندة إليه فقط ويكتب حكمه عليها،
//             ويقرأ «التطوير والجودة»؛ لا مفاتيح تحكم ولا أرشيف ولا حذف ولا بيانات تواصل العملاء.
//   المستخدم: صاحب الطلب — بلا حساب: ينشئ طلبًا (مراجعة/تصميم/تعديل) ويرفع تصميمه، فيأخذ رقم طلب ومفتاحًا خاصًا مرة واحدة،
//             ويتابع حالته ويضيف ملاحظات بهما. المفتاح لا يُخزَّن، بل تجزئته.
// لا مسار هنا يغيّر أوزان Mizan Score أو قيدًا هندسيًا أو ينشر شيئًا.
import { hashPassword, verifyPassword, burnTime, passwordStrength, randomToken, sha256Hex, safeEqual, SESSION_TTL_MS, SESSION_ABS_MS } from './admin-auth.mjs';
import { readSettings } from './site-settings.mjs';

export const STAFF_COOKIE = '__Host-mz_staff';
export const ROLE_AR = Object.freeze({ owner: 'المالك', reviewer: 'المراجع', user: 'المستخدم' });
export const REQUEST_KINDS = Object.freeze({ review: 'مراجعة تصميمي', design: 'طلب تصميم جديد', change: 'تعديل على تصميمي' });
export const REQUEST_STATUS = Object.freeze({ new: 'جديد', assigned: 'أُسند إلى مراجع', in_review: 'قيد المراجعة', needs_changes: 'يحتاج تعديلًا', approved: 'اعتمده المراجع', closed: 'مغلق' });
export const REQ_LIMITS = Object.freeze({ title: 120, message: 4000, contactName: 80, contact: 120, note: 2000, designBytes: 600_000, bodyBytes: 700_000, createPerHour: 5, keyFails: 10, windowMs: 15 * 60_000 });
/** مصفوفة الصلاحيات المعلنة (يطابقها الاختبار مع سلوك الخادم الفعلي). */
export const PERMISSIONS = Object.freeze({
  owner: Object.freeze(['*']),
  reviewer: Object.freeze(['GET /state', 'GET /session', 'POST /logout', 'POST /password/change', 'GET /quality', 'GET /requests', 'GET /requests/:id', 'POST /requests/:id/start', 'POST /requests/:id/verdict']),
  user: Object.freeze(['GET /api/requests/status', 'POST /api/requests', 'GET /api/requests/:number', 'POST /api/requests/:number/notes']),
});
export const requestNumber = id => 'R-' + String(id).padStart(6, '0');
export const parseRequestNumber = s => { const m = /^R-?0*(\d{1,12})$/i.exec(String(s || '').trim()); return m ? Number(m[1]) : null; };
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
const LOGIN_RE = /^[a-z0-9._-]{3,32}$/;
export function tempPassword() { const A = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'; return [...crypto.getRandomValues(new Uint8Array(20))].map(x => A[x % A.length]).join(''); }

/**
 * @param {{ now, iso, json, fail, readBody, sameOrigin, audit, cookieOf, csrfOf, lock: { lockState, recordFail, recordOk }, API_HEADERS }} ctx
 */
export function createRoles(ctx) {
  const { now, iso, json, fail, readBody, sameOrigin, audit, cookieOf, csrfOf, lock } = ctx;
  const hasTables = async db => { try { await db.prepare('SELECT 1 FROM client_requests LIMIT 1').first(); await db.prepare('SELECT 1 FROM staff_accounts LIMIT 1').first(); return true; } catch { return false; } };
  const noTables = () => fail('no_roles', 'جداول الأدوار والطلبات غير موجودة بعد؛ شغّل db/roles.sql.', 503);
  const event = (db, requestId, actor, kind, note = '', visible = 1) => db.prepare('INSERT INTO request_events (request_id, at, actor, kind, note, visible) VALUES (?,?,?,?,?,?)').bind(requestId, iso(), actor, kind, clean(note, REQ_LIMITS.note), visible ? 1 : 0).run();
  const shapeReq = (r, { contact = false } = {}) => ({ id: r.id, number: requestNumber(r.id), created_at: r.created_at, updated_at: r.updated_at, kind: r.kind, kindAr: REQUEST_KINDS[r.kind], status: r.status, statusAr: REQUEST_STATUS[r.status], title: r.title, message: r.message, assigned_to: r.assigned_to ?? null, verdict: r.verdict || null, verdict_note: r.verdict_note || '', design_bytes: r.design_bytes || 0, ...(contact ? { contact_name: r.contact_name, contact: r.contact } : {}) });
  const parseDesign = v => {
    if (v === undefined || v === null || v === '') return null;
    const text = typeof v === 'string' ? v : JSON.stringify(v);
    if (text.length > REQ_LIMITS.designBytes) throw fail('design_too_large', 'ملف التصميم أكبر من المسموح.', 413);
    let d; try { d = JSON.parse(text); } catch { throw fail('bad_design', 'ملف التصميم غير صالح.'); }
    if (!d || typeof d !== 'object' || Array.isArray(d) || !Array.isArray(d.levels) || !Array.isArray(d.walls)) throw fail('bad_design', 'ملف التصميم ليس مستند الميزان.');
    return text;
  };
  async function readLarge(request) {
    if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) throw fail('json_required', 'أرسل JSON.', 415);
    if (Number(request.headers.get('content-length')) > REQ_LIMITS.bodyBytes) throw fail('too_large', 'الطلب كبير.', 413);
    const t = await request.text(); if (t.length > REQ_LIMITS.bodyBytes) throw fail('too_large', 'الطلب كبير.', 413);
    try { const v = JSON.parse(t); if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0; return v; } catch { throw fail('bad_json', 'بيانات غير صالحة.'); }
  }
  const ipKey = async (request, p) => p + (await sha256Hex('req-client|' + (request.headers.get('CF-Connecting-IP') || 'unknown'))).slice(0, 32);

  // ------------------------------------------------------------ جلسات المراجعين
  async function newStaffSession(db, acc) {
    const token = randomToken(32), csrf = await csrfOf(token), t = now();
    await db.prepare('DELETE FROM staff_sessions WHERE expires_at < ?').bind(t).run();
    await db.prepare('INSERT INTO staff_sessions (token_hash, account_id, epoch, created_at, last_seen, expires_at) VALUES (?,?,?,?,?,?)').bind(await sha256Hex('staff|' + token), acc.id, acc.epoch, t, t, t + SESSION_TTL_MS).run();
    return { csrf, cookie: `${STAFF_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_MS / 1000}` };
  }
  const clearStaff = `${STAFF_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`;
  async function staffSessionOf(db, request) {
    const token = cookieOf(request, STAFF_COOKIE); if (!token || token.length < 20 || token.length > 100) return null;
    let s; try { s = await db.prepare('SELECT s.token_hash, s.epoch AS sepoch, s.created_at, s.last_seen, s.expires_at, a.id, a.name, a.login, a.role, a.epoch, a.disabled, a.must_change, a.hash, a.salt, a.params FROM staff_sessions s JOIN staff_accounts a ON a.id = s.account_id WHERE s.token_hash = ?').bind(await sha256Hex('staff|' + token)).first(); } catch { return null; }
    const t = now();
    if (!s || s.disabled || s.sepoch !== s.epoch || s.expires_at <= t || t - s.created_at > SESSION_ABS_MS) return null;
    if (t - s.last_seen > 5 * 60_000) await db.prepare('UPDATE staff_sessions SET last_seen = ?, expires_at = ? WHERE token_hash = ?').bind(t, t + SESSION_TTL_MS, s.token_hash).run();
    return { ...s, token };
  }
  async function staffCsrf(request, staff) {
    sameOrigin(request);
    const h = request.headers.get('x-csrf-token') || '';
    if (!h || !(await safeEqual(h, await csrfOf(staff.token)))) throw fail('csrf', 'انتهت صلاحية الطلب؛ أعد تحميل الصفحة.', 403);
  }
  /** دخول المراجع: اسم المستخدم + كلمة السر، بنفس قفل المحاولات الفاشلة للإدارة. */
  async function staffLogin(request, db, body) {
    if (!(await hasTables(db))) throw noTables();
    const st = await lock.lockState(db, request);
    if (st.wait > 0) throw fail('locked', 'محاولات كثيرة؛ انتظر قليلًا ثم أعد المحاولة.', 429, { retryAfter: Math.ceil(st.wait / 1000) });
    const login = clean(body.login, 40).toLowerCase(), pw = typeof body.password === 'string' ? body.password.slice(0, 300) : '';
    const acc = LOGIN_RE.test(login) ? await db.prepare('SELECT * FROM staff_accounts WHERE login = ?').bind(login).first() : null;
    const ok = acc && !acc.disabled && pw ? await verifyPassword(pw, acc) : (await burnTime(pw), false);
    if (!ok) { await lock.recordFail(db, st.key); throw fail('bad_login', 'بيانات الدخول غير صحيحة.', 401); }
    await lock.recordOk(db, st.key);
    const s = await newStaffSession(db, acc); await audit(db, 'staff_login', `${acc.login} (${ROLE_AR[acc.role]})`);
    return json({ ok: true, csrf: s.csrf, role: acc.role, mustChange: !!acc.must_change }, 200, { 'set-cookie': s.cookie });
  }

  // ------------------------------------------------------------ واجهة المراجع (الرفض افتراضي)
  async function reviewerRequest(db, staff, id) {
    const r = await db.prepare('SELECT * FROM client_requests WHERE id = ?').bind(id).first();
    if (!r || r.assigned_to !== staff.id) throw fail('forbidden', 'هذا الطلب غير مسند إليك.', 403);
    return r;
  }
  async function staffApi(request, env, db, staff, sub, viewQuality) {
    const m = request.method;
    if (sub === '/state' && m === 'GET') return json({ state: 'authed', role: staff.role, roleAr: ROLE_AR[staff.role], name: staff.name, mustChange: !!staff.must_change });
    if (sub === '/session' && m === 'GET') return json({ ok: true, expiresAt: staff.expires_at, csrf: await csrfOf(staff.token), role: staff.role });
    if (m !== 'GET') await staffCsrf(request, staff);
    if (sub === '/logout' && m === 'POST') { await db.prepare('DELETE FROM staff_sessions WHERE token_hash = ?').bind(staff.token_hash).run(); await audit(db, 'staff_logout', staff.login); return json({ ok: true }, 200, { 'set-cookie': clearStaff }); }
    if (sub === '/password/change' && m === 'POST') {
      const b = await readBody(request);
      if (typeof b.current !== 'string' || typeof b.password !== 'string' || typeof b.confirm !== 'string') throw fail('bad_input', 'أكمل الحقول الثلاثة.');
      if (!(await verifyPassword(b.current.slice(0, 300), staff))) throw fail('bad_current', 'كلمة السر الحالية غير صحيحة.', 403);
      if (b.password !== b.confirm) throw fail('mismatch', 'كلمتا السر الجديدتان غير متطابقتين.');
      if (b.password === b.current) throw fail('same', 'اختر كلمة سر مختلفة عن الحالية.');
      const st = passwordStrength(b.password); if (!st.ok) throw fail('weak', st.problems.join(' '), 400, { strength: st });
      const h = await hashPassword(b.password);
      await db.prepare('UPDATE staff_accounts SET hash=?, salt=?, params=?, must_change=0, epoch=epoch+1, updated_at=? WHERE id=?').bind(h.hash, h.salt, h.params, iso(), staff.id).run();
      await db.prepare('DELETE FROM staff_sessions WHERE account_id = ?').bind(staff.id).run();
      await audit(db, 'staff_password', staff.login);
      const s = await newStaffSession(db, { id: staff.id, epoch: staff.epoch + 1 }); return json({ ok: true, csrf: s.csrf }, 200, { 'set-cookie': s.cookie });
    }
    if (staff.must_change) throw fail('must_change', 'غيّر كلمة السر المؤقتة أولًا.', 403);
    if (staff.role !== 'reviewer') throw fail('forbidden', 'لا صلاحية.', 403);
    if (sub === '/quality' && m === 'GET') return viewQuality();
    if (sub === '/requests' && m === 'GET') {
      const { results } = await db.prepare('SELECT * FROM client_requests WHERE assigned_to = ? ORDER BY id DESC LIMIT 200').bind(staff.id).all();
      return json({ rows: results.map(r => shapeReq(r)) });
    }
    let mm = /^\/requests\/(\d+)$/.exec(sub);
    if (mm && m === 'GET') {
      const r = await reviewerRequest(db, staff, Number(mm[1]));
      const { results } = await db.prepare('SELECT at, actor, kind, note, visible FROM request_events WHERE request_id = ? ORDER BY id').bind(r.id).all();
      return json({ ...shapeReq(r), design: r.design_payload ? JSON.parse(r.design_payload) : null, events: results });
    }
    mm = /^\/requests\/(\d+)\/(start|verdict)$/.exec(sub);
    if (mm && m === 'POST') {
      const r = await reviewerRequest(db, staff, Number(mm[1]));
      if (['approved', 'closed'].includes(r.status)) throw fail('closed', 'الطلب مغلق أو معتمد.', 409);
      if (mm[2] === 'start') {
        await db.prepare("UPDATE client_requests SET status='in_review', updated_at=? WHERE id=?").bind(iso(), r.id).run();
        await event(db, r.id, 'reviewer:' + staff.login, 'start', 'بدأت مراجعة طلبك.'); await audit(db, 'request_start', `${requestNumber(r.id)} ${staff.login}`);
        return json({ ok: true, status: 'in_review' });
      }
      const b = await readBody(request), verdict = b.verdict, note = clean(b.note, REQ_LIMITS.note);
      if (!['approved', 'needs_changes'].includes(verdict)) throw fail('bad_verdict', 'الحكم: معتمد أو يحتاج تعديلًا.');
      if (verdict === 'needs_changes' && note.length < 10) throw fail('note_required', 'اكتب ما يحتاج تعديلًا (10 أحرف على الأقل).');
      await db.prepare('UPDATE client_requests SET status=?, verdict=?, verdict_note=?, updated_at=? WHERE id=?').bind(verdict, verdict, note, iso(), r.id).run();
      await event(db, r.id, 'reviewer:' + staff.login, 'verdict', `${REQUEST_STATUS[verdict]}${note ? ': ' + note : ''}`);
      await audit(db, 'request_verdict', `${requestNumber(r.id)} ${verdict} ${staff.login}`);
      return json({ ok: true, status: verdict });
    }
    throw fail('forbidden', 'لا صلاحية لهذا الإجراء.', 403);
  }

  // ------------------------------------------------------------ واجهة المالك للفريق والطلبات (داخل جلسة المالك وCSRF الخاص بها)
  async function ownerApi(request, env, db, sub) {
    if (!/^\/(team|requests)(\/|$)/.test(sub)) return null;
    if (!(await hasTables(db))) throw noTables();
    const m = request.method, url = new URL(request.url);
    if (sub === '/team' && m === 'GET') {
      const { results } = await db.prepare("SELECT a.id, a.name, a.login, a.role, a.disabled, a.must_change, a.created_at, (SELECT COUNT(*) FROM client_requests r WHERE r.assigned_to = a.id AND r.status NOT IN ('approved','closed')) AS open FROM staff_accounts a ORDER BY a.id").all();
      return json({ rows: results.map(r => ({ ...r, roleAr: ROLE_AR[r.role] })), roles: PERMISSIONS });
    }
    if (sub === '/team' && m === 'POST') {
      const b = await readBody(request), name = clean(b.name, 60), login = clean(b.login, 40).toLowerCase();
      if (name.length < 2) throw fail('bad_name', 'اكتب اسم المراجع.');
      if (!LOGIN_RE.test(login)) throw fail('bad_login_name', 'اسم المستخدم: 3–32 من الحروف اللاتينية الصغيرة والأرقام و . _ -');
      const pw = tempPassword(), h = await hashPassword(pw), t = iso();
      try { await db.prepare("INSERT INTO staff_accounts (name, login, role, hash, salt, params, must_change, disabled, epoch, created_at, updated_at) VALUES (?,?, 'reviewer', ?,?,?, 1, 0, 1, ?, ?)").bind(name, login, h.hash, h.salt, h.params, t, t).run(); }
      catch { throw fail('login_taken', 'اسم المستخدم مستعمل.', 409); }
      const acc = await db.prepare('SELECT id FROM staff_accounts WHERE login = ?').bind(login).first();
      await audit(db, 'team_add', `${login} (المراجع)`);
      return json({ ok: true, id: acc.id, login, tempPassword: pw, note: 'كلمة سر مؤقتة تظهر مرة واحدة؛ يلزم المراجع تغييرها عند أول دخول.' }, 201);
    }
    let mm = /^\/team\/(\d+)\/(disable|enable|reset)$/.exec(sub);
    if (mm && m === 'POST') {
      const id = Number(mm[1]), acc = await db.prepare('SELECT id, login FROM staff_accounts WHERE id = ?').bind(id).first();
      if (!acc) throw fail('not_found', 'الحساب غير موجود.', 404);
      let extra = {};
      if (mm[2] === 'reset') { const pw = tempPassword(), h = await hashPassword(pw); await db.prepare('UPDATE staff_accounts SET hash=?, salt=?, params=?, must_change=1, epoch=epoch+1, updated_at=? WHERE id=?').bind(h.hash, h.salt, h.params, iso(), id).run(); extra = { tempPassword: pw }; }
      else await db.prepare('UPDATE staff_accounts SET disabled=?, epoch=epoch+1, updated_at=? WHERE id=?').bind(mm[2] === 'disable' ? 1 : 0, iso(), id).run();
      await db.prepare('DELETE FROM staff_sessions WHERE account_id = ?').bind(id).run();
      await audit(db, 'team_' + mm[2], acc.login);
      return json({ ok: true, ...extra });
    }
    if (sub === '/requests' && m === 'GET') {
      const st = url.searchParams.get('status'), where = st && REQUEST_STATUS[st] ? ' WHERE status = ?' : '', args = where ? [st] : [];
      const { results } = await db.prepare(`SELECT * FROM client_requests${where} ORDER BY id DESC LIMIT 300`).bind(...args).all();
      return json({ rows: results.map(r => shapeReq(r, { contact: true })), statuses: REQUEST_STATUS, kinds: REQUEST_KINDS });
    }
    mm = /^\/requests\/(\d+)$/.exec(sub);
    if (mm && m === 'GET') {
      const r = await db.prepare('SELECT * FROM client_requests WHERE id = ?').bind(Number(mm[1])).first(); if (!r) throw fail('not_found', 'الطلب غير موجود.', 404);
      const { results } = await db.prepare('SELECT at, actor, kind, note, visible FROM request_events WHERE request_id = ? ORDER BY id').bind(r.id).all();
      return json({ ...shapeReq(r, { contact: true }), design: r.design_payload ? JSON.parse(r.design_payload) : null, events: results });
    }
    if (mm && m === 'DELETE') {
      const id = Number(mm[1]); await db.prepare('DELETE FROM request_events WHERE request_id = ?').bind(id).run();
      const r = await db.prepare('DELETE FROM client_requests WHERE id = ?').bind(id).run(); await audit(db, 'request_delete', requestNumber(id));
      return json({ ok: true, deleted: r.meta?.changes || 0 });
    }
    mm = /^\/requests\/(\d+)\/(assign|status)$/.exec(sub);
    if (mm && m === 'POST') {
      const id = Number(mm[1]), r = await db.prepare('SELECT * FROM client_requests WHERE id = ?').bind(id).first(); if (!r) throw fail('not_found', 'الطلب غير موجود.', 404);
      const b = await readBody(request);
      if (mm[2] === 'assign') {
        const rid = b.reviewer === null ? null : Number(b.reviewer);
        if (rid !== null) { const acc = await db.prepare("SELECT id, login, disabled FROM staff_accounts WHERE id = ? AND role = 'reviewer'").bind(rid).first(); if (!acc || acc.disabled) throw fail('bad_reviewer', 'المراجع غير موجود أو موقوف.'); }
        const status = rid === null ? (r.status === 'assigned' ? 'new' : r.status) : (r.status === 'new' ? 'assigned' : r.status);
        await db.prepare('UPDATE client_requests SET assigned_to=?, status=?, updated_at=? WHERE id=?').bind(rid, status, iso(), id).run();
        await event(db, id, 'owner', 'assign', rid === null ? 'أُلغي الإسناد.' : 'أُسند طلبك إلى مراجع.', rid !== null);
        await audit(db, 'request_assign', `${requestNumber(id)} → ${rid ?? '—'}`);
        return json({ ok: true, status });
      }
      if (!REQUEST_STATUS[b.status]) throw fail('bad_status', 'حالة غير معروفة.');
      await db.prepare('UPDATE client_requests SET status=?, updated_at=? WHERE id=?').bind(b.status, iso(), id).run();
      await event(db, id, 'owner', 'status', clean(b.note, REQ_LIMITS.note) || REQUEST_STATUS[b.status], b.visible !== false);
      await audit(db, 'request_status', `${requestNumber(id)} ${b.status}`);
      return json({ ok: true, status: b.status });
    }
    throw fail('not_found', 'مسار غير معروف.', 404);
  }

  // ------------------------------------------------------------ واجهة المستخدم العامة: /api/requests*
  async function publicApi(request, env) {
    const db = env?.DB, url = new URL(request.url), path = url.pathname.replace(/\/+$/, ''), m = request.method;
    try {
      if (!db?.prepare || !(await hasTables(db))) throw fail('unavailable', 'استقبال الطلبات غير متاح الآن.', 503);
      const settings = await readSettings(env), closed = String(settings.values?.requests_intake_closed ?? '0') === '1';
      if (path === '/api/requests/status' && m === 'GET') return json({ open: !closed, kinds: REQUEST_KINDS, statuses: REQUEST_STATUS, limits: { designBytes: REQ_LIMITS.designBytes } });
      if (path === '/api/requests' && m === 'POST') {
        sameOrigin(request); if (closed) throw fail('closed', 'استقبال الطلبات مغلق مؤقتًا.', 503);
        const key = await ipKey(request, 'rq:'), t = now();
        const c = await db.prepare('SELECT window_start, fails FROM admin_attempts WHERE key = ?').bind(key).first();
        if (c && t - c.window_start < 3600_000 && c.fails >= REQ_LIMITS.createPerHour) throw fail('rate', 'طلبات كثيرة من هذا الجهاز؛ حاول بعد ساعة.', 429);
        const b = await readLarge(request), kind = b.kind, title = clean(b.title, REQ_LIMITS.title), message = clean(b.message, REQ_LIMITS.message);
        if (!REQUEST_KINDS[kind]) throw fail('bad_kind', 'اختر نوع الطلب.');
        if (title.length < 3) throw fail('bad_title', 'اكتب عنوانًا للطلب.');
        if (kind !== 'design' && !b.design) throw fail('design_required', 'أرفق تصميمك لطلب المراجعة أو التعديل.');
        const design = parseDesign(b.design), secret = randomToken(24), at = iso();
        await db.prepare('INSERT INTO client_requests (created_at, updated_at, kind, status, title, message, contact_name, contact, design_payload, design_bytes, key_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
          .bind(at, at, kind, 'new', title, message, clean(b.contact_name, REQ_LIMITS.contactName), clean(b.contact, REQ_LIMITS.contact), design, design ? design.length : 0, await sha256Hex('rq|' + secret)).run();
        const row = await db.prepare('SELECT id FROM client_requests WHERE key_hash = ?').bind(await sha256Hex('rq|' + secret)).first();
        await event(db, row.id, 'system', 'create', 'استلمنا طلبك.');
        await db.prepare('INSERT INTO admin_attempts (key, window_start, fails, locked_until) VALUES (?,?,1,0) ON CONFLICT(key) DO UPDATE SET fails = CASE WHEN window_start < ? THEN 1 ELSE fails + 1 END, window_start = CASE WHEN window_start < ? THEN ? ELSE window_start END').bind(key, t, t - 3600_000, t - 3600_000, t).run();
        await audit(db, 'request_new', `${requestNumber(row.id)} ${kind}`);
        return json({ ok: true, number: requestNumber(row.id), key: secret, note: 'احفظ رقم الطلب والمفتاح؛ المفتاح لا يظهر مرة أخرى ولا نستطيع استعادته.' }, 201);
      }
      const mm = /^\/api\/requests\/(R-?\d{1,12})(\/notes)?$/i.exec(path);
      if (mm) {
        // قفل محاولات المفتاح الخاطئ منفصل عن قفل دخول الإدارة (لا يرفع العدّاد العام لها)
        const id = parseRequestNumber(mm[1]), kk = await ipKey(request, 'rk:'), t0 = now();
        const att = await db.prepare('SELECT window_start, fails FROM admin_attempts WHERE key = ?').bind(kk).first();
        if (att && t0 - att.window_start < REQ_LIMITS.windowMs && att.fails >= REQ_LIMITS.keyFails) throw fail('locked', 'محاولات كثيرة؛ انتظر قليلًا.', 429, { retryAfter: Math.ceil((att.window_start + REQ_LIMITS.windowMs - t0) / 1000) });
        const r = id ? await db.prepare('SELECT * FROM client_requests WHERE id = ?').bind(id).first() : null;
        const given = request.headers.get('x-request-key') || '';
        const ok = r && given.length >= 20 && given.length <= 80 && await safeEqual(await sha256Hex('rq|' + given), r.key_hash);
        if (!ok) { const w = REQ_LIMITS.windowMs; await db.prepare('INSERT INTO admin_attempts (key, window_start, fails, locked_until) VALUES (?,?,1,0) ON CONFLICT(key) DO UPDATE SET fails = CASE WHEN window_start < ? THEN 1 ELSE fails + 1 END, window_start = CASE WHEN window_start < ? THEN ? ELSE window_start END').bind(kk, t0, t0 - w, t0 - w, t0).run(); throw fail('not_found', 'رقم الطلب أو المفتاح غير صحيح.', 404); }
        if (!mm[2] && m === 'GET') {
          const { results } = await db.prepare('SELECT at, actor, kind, note FROM request_events WHERE request_id = ? AND visible = 1 ORDER BY id').bind(r.id).all();
          return json({ number: requestNumber(r.id), kind: r.kind, kindAr: REQUEST_KINDS[r.kind], status: r.status, statusAr: REQUEST_STATUS[r.status], title: r.title, created_at: r.created_at, updated_at: r.updated_at, verdict: r.verdict || null, verdict_note: r.verdict_note || '', hasDesign: !!r.design_payload, events: results.map(e => ({ at: e.at, who: e.actor === 'client' ? 'أنت' : e.actor === 'owner' || e.actor === 'system' ? 'الميزان' : 'المراجع', note: e.note })) });
        }
        if (mm[2] && m === 'POST') {
          sameOrigin(request);
          if (r.status === 'closed') throw fail('closed', 'الطلب مغلق.', 409);
          const b = await readLarge(request), note = clean(b.note, REQ_LIMITS.note), design = parseDesign(b.design);
          if (!note && !design) throw fail('empty', 'اكتب ملاحظة أو أرفق تصميمًا.');
          if (design) await db.prepare('UPDATE client_requests SET design_payload=?, design_bytes=?, updated_at=? WHERE id=?').bind(design, design.length, iso(), r.id).run();
          else await db.prepare('UPDATE client_requests SET updated_at=? WHERE id=?').bind(iso(), r.id).run();
          await event(db, r.id, 'client', design ? 'upload' : 'note', note || 'رفعتُ نسخة جديدة من التصميم.');
          return json({ ok: true });
        }
      }
      throw fail('not_found', 'مسار غير معروف.', 404);
    } catch (e) {
      if (e.status) return json({ error: e.code, message: e.message, ...(e.extra || {}) }, e.status, e.extra?.retryAfter ? { 'retry-after': String(e.extra.retryAfter) } : {});
      return json({ error: 'server', message: 'تعذّر تنفيذ الطلب.' }, 500);
    }
  }

  return { staffLogin, staffSessionOf, staffApi, ownerApi, publicApi, hasTables };
}
