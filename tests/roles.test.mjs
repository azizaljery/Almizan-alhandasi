// الأدوار الثلاثة (المالك، المراجع، المستخدم) والطلبات: التحقق كله على الخادم والرفض هو الافتراضي.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.mjs';
import { createAdmin } from '../worker/admin.mjs';
import { PERMISSIONS, REQUEST_STATUS, requestNumber, parseRequestNumber, REQ_LIMITS } from '../worker/roles.mjs';
import { LocalD1, client, assetsStub, ORIGIN } from './fixtures/local-d1-admin.mjs';
import { invalidateSettings } from '../worker/site-settings.mjs';

const OWNER_PW = 'ميزان-Alpha-Tree-7391!', NEW_PW = 'مراجع-Bravo-River-5182!';
const DESIGN = { version: 1, levels: [{ id: 'L1', name: 'الأرضي', elevation: 0 }], walls: [], openings: [], labels: [] };
function world() {
  const db = new LocalD1(), env = { DB: db, ASSETS: assetsStub({ '/admin.html': '<html></html>', '/admin/quality.json': JSON.stringify({ schema: 'mizan-admin-quality/1', score: { total: 100 } }) }) };
  const admin = createAdmin(); return { db, env, admin };
}
let ipN = 0;
const pub = (w, path, { method = 'GET', body, key, origin = ORIGIN, ip } = {}) => worker.fetch(new Request(ORIGIN + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' && origin ? { origin } : {}), ...(key ? { 'x-request-key': key } : {}), 'CF-Connecting-IP': ip || `9.9.9.${++ipN % 250}` }, body: body ? JSON.stringify(body) : undefined }), w.env, {}).then(async r => ({ status: r.status, data: await r.json().catch(() => null) }));
async function ownerOf(w) { const c = client(w.admin, w.env); assert.equal((await c.call('/api/admin/setup', { method: 'POST', body: { password: OWNER_PW, confirm: OWNER_PW } })).status, 201); return c; }
async function reviewerOf(w, owner, login = 'sara.r') {
  const add = await owner.call('/api/admin/team', { method: 'POST', body: { name: 'سارة', login } }); assert.equal(add.status, 201, JSON.stringify(add.data));
  const c = client(w.admin, w.env), li = await c.call('/api/admin/login', { method: 'POST', body: { login, password: add.data.tempPassword } });
  assert.equal(li.status, 200); assert.equal(li.data.role, 'reviewer'); assert.equal(li.data.mustChange, true);
  return { c, id: add.data.id, temp: add.data.tempPassword };
}
const newRequest = async (w, body = {}) => pub(w, '/api/requests', { method: 'POST', body: { kind: 'review', title: 'راجعوا تصميمي', message: 'أريد رأيكم في المجلس', contact: '0500000000', design: DESIGN, ...body } });

test('المستخدم: ينشئ طلبًا فيأخذ رقمًا ومفتاحًا مرة واحدة، ويتابعه بهما فقط', async () => {
  const w = world();
  const st = await pub(w, '/api/requests/status'); assert.equal(st.status, 200); assert.equal(st.data.open, true);
  const r = await newRequest(w); assert.equal(r.status, 201); assert.match(r.data.number, /^R-\d{6}$/); assert.ok(r.data.key.length >= 30);
  const row = w.db.sqlite.prepare('SELECT * FROM client_requests').get();
  assert.ok(!JSON.stringify(row).includes(r.data.key), 'المفتاح لا يُخزَّن');
  const v = await pub(w, '/api/requests/' + r.data.number, { key: r.data.key }); assert.equal(v.status, 200); assert.equal(v.data.status, 'new'); assert.equal(v.data.hasDesign, true);
  assert.equal(v.data.contact, undefined, 'التواصل لا يُعاد');
  assert.equal((await pub(w, '/api/requests/' + r.data.number, { key: 'x'.repeat(40) })).status, 404);
  assert.equal((await pub(w, '/api/requests/' + r.data.number)).status, 404);
  const n = await pub(w, `/api/requests/${r.data.number}/notes`, { method: 'POST', key: r.data.key, body: { note: 'أضفت ملاحظة' } }); assert.equal(n.status, 200);
  assert.ok((await pub(w, '/api/requests/' + r.data.number, { key: r.data.key })).data.events.some(e => e.note === 'أضفت ملاحظة' && e.who === 'أنت'));
});

test('المستخدم: الحدود — تصميم مطلوب للمراجعة، مصدر خارجي مرفوض، تكرار مفرط مرفوض، والاستقبال يُغلق من المالك', async () => {
  const w = world();
  assert.equal((await newRequest(w, { design: undefined })).data.error, 'design_required');
  assert.equal((await newRequest(w, { kind: 'design', design: undefined })).status, 201, 'طلب تصميم جديد بلا ملف');
  assert.equal((await newRequest(w, { design: { foo: 1 } })).data.error, 'bad_design');
  assert.equal((await pub(w, '/api/requests', { method: 'POST', origin: 'https://evil.test', body: { kind: 'design', title: 'xxx' } })).status, 403);
  const ip = '7.7.7.7'; let last;
  for (let i = 0; i <= REQ_LIMITS.createPerHour; i++) last = await pub(w, '/api/requests', { method: 'POST', ip, body: { kind: 'design', title: 'طلب رقم ' + i } });
  assert.equal(last.status, 429);
  const r = await newRequest(w); let k;
  for (let i = 0; i <= REQ_LIMITS.keyFails; i++) k = await pub(w, '/api/requests/' + r.data.number, { key: 'y'.repeat(40), ip: '6.6.6.6' });
  assert.equal(k.status, 429, 'محاولات المفتاح الخاطئ تُقفل');
  w.db.sqlite.exec("INSERT INTO site_settings VALUES ('requests_intake_closed','1','x')"); invalidateSettings(w.env);
  assert.equal((await newRequest(w)).status, 503);
  // قفل مفاتيح الطلبات لا يمسّ قفل دخول الإدارة العام
  assert.equal(w.db.sqlite.prepare("SELECT COUNT(*) n FROM admin_attempts WHERE key = 'global'").get().n, 0);
});

test('المالك ينشئ مراجعًا بكلمة سر مؤقتة، والمراجع لا يفعل شيئًا قبل تغييرها', async () => {
  const w = world(), owner = await ownerOf(w), rv = await reviewerOf(w, owner);
  const row = w.db.sqlite.prepare('SELECT * FROM staff_accounts').get();
  assert.ok(!JSON.stringify(row).includes(rv.temp), 'كلمة السر لا تُخزَّن');
  assert.equal((await rv.c.call('/api/admin/requests')).data.error, 'must_change');
  assert.equal((await rv.c.call('/api/admin/quality')).status, 403);
  assert.equal((await rv.c.call('/api/admin/state')).data.role, 'reviewer');
  assert.equal((await rv.c.call('/api/admin/session')).status, 200);
  const ch = await rv.c.call('/api/admin/password/change', { method: 'POST', body: { current: rv.temp, password: NEW_PW, confirm: NEW_PW } }); assert.equal(ch.status, 200, JSON.stringify(ch.data));
  assert.equal((await rv.c.call('/api/admin/requests')).status, 200);
  assert.equal((await rv.c.call('/api/admin/quality')).status, 200);
  assert.equal((await client(w.admin, w.env).call('/api/admin/login', { method: 'POST', body: { login: 'sara.r', password: rv.temp } })).status, 401, 'المؤقتة لم تعد صالحة');
});

test('المراجع: الرفض افتراضي لكل ما خارج مراجعته، ويرى المسند إليه فقط بلا بيانات تواصل', async () => {
  const w = world(), owner = await ownerOf(w), rv = await reviewerOf(w, owner);
  await rv.c.call('/api/admin/password/change', { method: 'POST', body: { current: rv.temp, password: NEW_PW, confirm: NEW_PW } });
  const other = await reviewerOf(w, owner, 'omar.r');
  const a = await newRequest(w), b = await newRequest(w, { title: 'طلب آخر' });
  const ida = parseRequestNumber(a.data.number), idb = parseRequestNumber(b.data.number);
  assert.equal((await owner.call(`/api/admin/requests/${ida}/assign`, { method: 'POST', body: { reviewer: rv.id } })).data.status, 'assigned');
  assert.equal((await owner.call(`/api/admin/requests/${idb}/assign`, { method: 'POST', body: { reviewer: other.id } })).status, 200);
  const list = await rv.c.call('/api/admin/requests'); assert.deepEqual(list.data.rows.map(r => r.id), [ida]);
  assert.ok(list.data.rows.every(r => r.contact === undefined));
  const one = await rv.c.call('/api/admin/requests/' + ida); assert.equal(one.status, 200); assert.equal(one.data.contact, undefined); assert.ok(one.data.design.levels);
  assert.equal((await rv.c.call('/api/admin/requests/' + idb)).status, 403, 'طلب غير مسند إليه');
  for (const [m, p, body] of [['GET', '/overview'], ['GET', '/designs'], ['GET', '/settings'], ['PUT', '/settings', { key: 'photo_enabled', value: '0' }], ['GET', '/audit'], ['GET', '/sessions'], ['GET', '/team'], ['POST', '/team', { name: 'x', login: 'abc' }], ['GET', '/export'], ['POST', '/password/disable', { confirmText: 'احذف', password: NEW_PW }], ['POST', `/requests/${ida}/assign`, { reviewer: null }], ['DELETE', `/requests/${ida}`], ['POST', '/sessions/revoke-all', {}]]) {
    const r = await rv.c.call('/api/admin' + p, { method: m, body });
    assert.equal(r.status, 403, `${m} ${p} → ${r.status}`);
  }
  assert.equal(w.db.sqlite.prepare("SELECT value FROM site_settings WHERE key='photo_enabled'").get(), undefined, 'لم يتغير إعداد');
  // الحكم
  assert.equal((await rv.c.call(`/api/admin/requests/${ida}/start`, { method: 'POST', body: {} })).data.status, 'in_review');
  assert.equal((await rv.c.call(`/api/admin/requests/${ida}/verdict`, { method: 'POST', body: { verdict: 'needs_changes', note: 'قصير' } })).data.error, 'note_required');
  assert.equal((await rv.c.call(`/api/admin/requests/${ida}/verdict`, { method: 'POST', body: { verdict: 'needs_changes', note: 'المقلط بعيد عن مجلس الرجال؛ قرّبه بباب خدمة.' } })).data.status, 'needs_changes');
  const seen = await pub(w, '/api/requests/' + a.data.number, { key: a.data.key });
  assert.equal(seen.data.status, 'needs_changes'); assert.match(seen.data.verdict_note, /المقلط/); assert.ok(seen.data.events.some(e => e.who === 'المراجع'));
  assert.ok(w.db.sqlite.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action = 'request_verdict'").get().n >= 1, 'الحكم في سجل العمليات');
});

test('المالك: كل الصلاحيات، وإيقاف المراجع يُبطل جلساته فورًا', async () => {
  const w = world(), owner = await ownerOf(w), rv = await reviewerOf(w, owner);
  const r = await newRequest(w), id = parseRequestNumber(r.data.number);
  const all = await owner.call('/api/admin/requests'); assert.equal(all.status, 200); assert.equal(all.data.rows[0].contact, '0500000000', 'المالك يرى التواصل');
  assert.equal((await owner.call('/api/admin/team')).data.rows.length, 1);
  assert.equal((await owner.call(`/api/admin/requests/${id}/status`, { method: 'POST', body: { status: 'closed', note: 'أُغلق' } })).data.status, 'closed');
  assert.equal((await owner.call(`/api/admin/team/${rv.id}/disable`, { method: 'POST', body: {} })).status, 200);
  assert.equal((await rv.c.call('/api/admin/state')).data.state, 'login', 'جلسة المراجع الموقوف انتهت');
  assert.equal((await owner.call(`/api/admin/requests/${id}`, { method: 'DELETE' })).data.deleted, 1);
  for (const p of ['/overview', '/designs', '/settings', '/audit', '/quality']) assert.equal((await owner.call('/api/admin' + p)).status, 200, p);
});

test('مصفوفة الصلاحيات المعلنة: المطور غير موجود، والمراجع لا يملك أي مسار كتابة خارج حكمه وكلمة سره', () => {
  assert.deepEqual(Object.keys(PERMISSIONS).sort(), ['owner', 'reviewer', 'user']);
  assert.deepEqual(PERMISSIONS.owner, ['*']);
  const writes = PERMISSIONS.reviewer.filter(x => !x.startsWith('GET '));
  assert.deepEqual(writes.sort(), ['POST /logout', 'POST /password/change', 'POST /requests/:id/start', 'POST /requests/:id/verdict'].sort());
  assert.ok(PERMISSIONS.user.every(x => x.includes('/api/requests')));
  assert.equal(requestNumber(12), 'R-000012'); assert.equal(parseRequestNumber('r-000012'), 12); assert.equal(parseRequestNumber('D-1'), null);
  assert.equal(Object.keys(REQUEST_STATUS).length, 6);
});
