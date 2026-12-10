// تطبيقا iOS وAndroid: بوابة الأصل في الخادم، ومزامنة المشاريع المشفّرة، وملف المشروع المشترك بين الموقع والتطبيق.
import test from 'node:test'; import assert from 'node:assert/strict';
import worker from '../worker/index.mjs';
import { appGate, appOrigins } from '../worker/app-origin.mjs';
import { LocalD1 } from './fixtures/local-d1-admin.mjs';
import { newSyncKey, formatKey, normalizeKey, deriveIds, seal, open, push, pull, remove, syncStatus } from '../dist/project-sync.mjs';
import { bundleCurrent, parseBundle, openBundle, bundleFileName, BUNDLE_FORMAT } from '../dist/project-library.mjs';
import { PROJECT_KEYS, listPast } from '../dist/project-lifecycle.mjs';

const SITE = 'https://site.test', IOS = 'capacitor://localhost', ANDROID = 'https://localhost';
const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), map: m }; };
const envOf = (sync = '1') => { const DB = new LocalD1(); DB.sqlite.prepare("INSERT INTO site_settings (key, value, updated_at) VALUES ('sync_enabled', ?, '2026-12-10')").run(sync); return { DB }; };
const call = (env, path, { method = 'GET', origin = null, body, headers = {}, ip = '1.1.1.1' } = {}) => worker.fetch(new Request(SITE + path, { method, headers: { 'cf-connecting-ip': ip, ...(origin ? { origin } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, {});

test('بوابة الأصل: أصلا التطبيق فقط، بلا كوكيز، والإدارة مرفوضة، وطلبات الموقع لا تتغير', async () => {
  assert.deepEqual(appOrigins({}), [IOS, ANDROID]); assert.deepEqual(appOrigins({ APP_ORIGINS: 'off' }), []);
  assert.equal(appGate(new Request(SITE + '/api/sync/status', { headers: { origin: SITE } })), null, 'الموقع نفسه يمر كما هو');
  assert.equal(appGate(new Request(SITE + '/api/sync/status', { headers: { origin: 'https://evil.example' } })), null, 'أصل غريب لا يحصل على CORS');
  assert.equal(appGate(new Request(SITE + '/home.html', { headers: { origin: IOS } })), null, 'الملفات الثابتة خارج البوابة');
  const pre = appGate(new Request(SITE + '/api/requests', { method: 'OPTIONS', headers: { origin: IOS } }));
  assert.equal(pre.preflight.status, 204); assert.equal(pre.preflight.headers.get('access-control-allow-origin'), IOS); assert.equal(pre.preflight.headers.get('access-control-allow-credentials'), null);
  const adm = appGate(new Request(SITE + '/api/admin/state', { headers: { origin: ANDROID } })); assert.equal(adm.preflight.status, 403);
  const g = appGate(new Request(SITE + '/api/requests', { method: 'POST', headers: { origin: ANDROID, cookie: '__Host-mz_admin=secret' }, body: '{}' }));
  assert.equal(g.request.headers.get('origin'), SITE, 'يمر بفحص «المصدر نفسه» كطلب الموقع'); assert.equal(g.request.headers.get('cookie'), null, 'بلا كوكيز'); assert.equal(g.request.headers.get('x-mizan-app'), ANDROID);
  const res = g.finish(new Response('{}', { headers: { 'set-cookie': 'a=b', 'access-control-allow-origin': SITE } }));
  assert.equal(res.headers.get('access-control-allow-origin'), ANDROID); assert.equal(res.headers.get('set-cookie'), null);
  // عبر الوركر كاملًا: حالة المزامنة من التطبيق تصل برؤوس CORS
  const r = await call(envOf('0'), '/api/sync/status', { origin: IOS });
  assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), IOS); assert.deepEqual((await r.json()).enabled, false);
});

test('المزامنة: معطّلة افتراضيًا، والتشفير في الجهاز، والخادم لا يرى المحتوى ولا الرمز', async () => {
  const off = await call({ DB: new LocalD1() }, '/api/sync/put', { method: 'POST', origin: SITE, body: {} });
  assert.equal(off.status, 503, 'دون تفعيل المالك');
  const key = newSyncKey(); assert.match(key, /^[0-9a-f]{64}$/); assert.equal(normalizeKey(formatKey(key)), key);
  assert.throws(() => normalizeKey('123'), /64 خانة/);
  const { id, auth } = await deriveIds(key); assert.notEqual(id, auth); assert.ok(!id.includes(key) && !auth.includes(key));
  const s = await seal(key, 'مشروعي'); assert.doesNotMatch(s, /مشروعي/); assert.equal(await open(key, s), 'مشروعي');
  await assert.rejects(open(newSyncKey(), s), /الرمز لا يطابق/);
});

test('المزامنة كاملة عبر الخادم: رفع، جلب من جهاز ثانٍ، تعارض، رمز خاطئ، حذف', async () => {
  const env = envOf('1'), f = origin => (path, init = {}) => call(env, path, { method: init.method || 'GET', origin, body: init.body ? JSON.parse(init.body) : undefined });
  const web = f(SITE), phone = f(IOS), tablet = f(ANDROID);
  assert.equal((await syncStatus({ fetchImpl: phone })).enabled, true);
  const key = newSyncKey(), text = JSON.stringify({ format: BUNDLE_FORMAT, data: { 'mizan.studio.doc.v1': '{"walls":[]}' } });
  const a = await push(key, text, { fetchImpl: web });
  const got = await pull(key, { fetchImpl: phone }); assert.equal(got.text, text); assert.equal(got.rev, a.rev);
  const row = env.DB.sqlite.prepare('SELECT * FROM project_sync').get(); assert.doesNotMatch(row.blob, /walls/); assert.ok(!JSON.stringify(row).includes(key), 'الرمز لا يُخزَّن');
  const b = await push(key, text + ' ', { base: a.rev, fetchImpl: phone });
  await assert.rejects(push(key, text + '  ', { base: a.rev, fetchImpl: tablet }), e => e.status === 409 && e.server.rev === b.rev, 'جهاز بنسخة قديمة لا يمحو الأحدث');
  const other = newSyncKey(), ids = await deriveIds(other);
  const forged = await call(env, '/api/sync/get', { method: 'POST', origin: SITE, body: { v: 'mizan-sync/1', id: (await deriveIds(key)).id, auth: ids.auth } });
  assert.equal(forged.status, 403, 'معرّف صحيح بإثبات خاطئ');
  assert.equal(await pull(other, { fetchImpl: web }), null, 'رمز بلا نسخة');
  assert.deepEqual(await remove(key, { fetchImpl: tablet }), { deleted: true }); assert.equal(await pull(key, { fetchImpl: web }), null);
});

test('ملف المشروع: لقطة الحالي، تحقق صارم، فتح يحفظ الحالي أولًا، ولا مفاتيح غريبة', () => {
  const doc = JSON.stringify({ title: 'فيلا الرياض', walls: [1] }), session = JSON.stringify({ createdAt: '2026-12-10T10:00:00Z', input: { land: { width: 20, length: 25 } }, designs: [{}], approved: 0 });
  const A = mem({ 'mizan.studio.doc.v1': doc, 'mizan.design.session.v1': session, 'mizan.ai.code': 'kept' });
  const b = bundleCurrent(A, Date.parse('2026-12-10T11:00:00Z'));
  assert.equal(b.format, BUNDLE_FORMAT); assert.equal(b.title, 'فيلا الرياض'); assert.deepEqual(Object.keys(b.data).sort(), ['mizan.design.session.v1', 'mizan.studio.doc.v1']);
  assert.ok(!('mizan.ai.code' in b.data), 'رمز الدخول ليس من المشروع'); assert.match(bundleFileName(b), /^mizan-project-فيلا-الرياض\.mizan\.json$/);
  assert.equal(bundleCurrent(mem()), null);
  assert.throws(() => parseBundle('{"format":"x"}'), /ليس ملف مشروع/); assert.throws(() => parseBundle(''), /فارغ/);
  const evil = parseBundle(JSON.stringify({ ...b, data: { ...b.data, 'mizan.access': 'x', 'evil': 'y' } }));
  assert.deepEqual(Object.keys(evil.data).sort(), Object.keys(b.data).sort(), 'لا يُكتب إلا مفاتيح المشروع');
  const B = mem({ 'mizan.studio.doc.v1': JSON.stringify({ title: 'قديم', walls: [2] }), 'mizan.design.session.v1': JSON.stringify({ createdAt: 'x', input: { land: { width: 15, length: 30 } } }) }), S = mem();
  const r = openBundle(B, S, JSON.stringify(b));
  assert.equal(r.ok, true); assert.ok(r.archived, 'الحالي محفوظ في «مشاريعي السابقة»');
  assert.equal(B.getItem('mizan.studio.doc.v1'), doc); assert.equal(listPast(B).length, 1);
  assert.ok(PROJECT_KEYS.includes('mizan.studio.doc.v1'));
});
