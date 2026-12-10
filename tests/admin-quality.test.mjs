import test from 'node:test';
import assert from 'node:assert/strict';
import { qualitySnapshot } from '../scripts/admin-quality.mjs';
import { SCORE_WEIGHTS } from '../dist/plan-score.mjs';
import { createAdmin } from '../worker/admin.mjs';
import worker from '../worker/index.mjs';
import { LocalD1, client, assetsStub, ORIGIN } from './fixtures/local-d1-admin.mjs';

const GOOD = 'ميزان-Alpha-Tree-7391!';
const snap = await qualitySnapshot({ root: '.', now: new Date('2026-12-10T00:00:00Z'), env: {} });
const mk = files => { const db = new LocalD1(); const env = { DB: db, ASSETS: assetsStub({ '/admin.html': '<html></html>', ...files }) }; const admin = createAdmin(); return { db, env, admin, c: client(admin, env) }; };
const authed = async files => { const x = mk(files); const r = await x.c.call('/api/admin/setup', { method: 'POST', body: { password: GOOD, confirm: GOOD } }); assert.equal(r.status, 201); return x; };

test('اللقطة: أوزان الميزان كما هي في plan-score حرفيًا، ومجموعها 100، وبصمة الملف حاضرة', () => {
  assert.equal(snap.schema, 'mizan-admin-quality/1');
  assert.deepEqual(Object.fromEntries(snap.score.weights.map(w => [w.id, w.weight])), { ...SCORE_WEIGHTS });
  assert.equal(snap.score.total, Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0));
  assert.match(snap.score.fingerprint, /^[0-9a-f]{16}$/);
});
test('اللقطة: لا رقم بلا مصدر، ولا NaN، وخارج سير النشر لا يُدّعى نجاح الاختبارات', () => {
  for (const e of snap.evidence) {
    assert.ok(e.path, e.id);
    if (e.values) { assert.ok(e.committedAt, `${e.id} بلا تاريخ إيداع`); for (const [l, v] of e.values) assert.ok(Number.isFinite(v), `${e.id}: ${l}`); }
  }
  assert.equal(snap.build.ci, null); assert.equal(snap.build.gate, null);
  const a = snap.acceptance.last; if (a) { assert.ok(a.path && a.finishedAt && Number.isFinite(a.counts.tests)); assert.equal(typeof a.forThisBuild, 'boolean'); }
  assert.ok(!/NaN|undefined/.test(JSON.stringify(snap)));
  if (!snap.capabilities.available) assert.match(snap.capabilities.note, /لا يوجد سجل/);
});
test('اللقطة في سير النشر: رابط التشغيل وعبارة البوابة فقط من متغيرات GitHub', async () => {
  const s = await qualitySnapshot({ root: '.', env: { GITHUB_ACTIONS: 'true', GITHUB_RUN_ID: '42', GITHUB_REPOSITORY: 'o/r', GITHUB_SERVER_URL: 'https://github.com' } });
  assert.equal(s.build.ci.run, 'https://github.com/o/r/actions/runs/42'); assert.match(s.build.gate, /npm test/);
});
test('المسار المحمي: 401 بلا جلسة، و200 بجلسة المالك، ولا كتابة عليه', async () => {
  const x = await authed({ '/admin/quality.json': JSON.stringify(snap) });
  const anon = client(x.admin, x.env);
  assert.equal((await anon.call('/api/admin/quality', { useCookie: false })).status, 401);
  const r = await x.c.call('/api/admin/quality'); assert.equal(r.status, 200);
  assert.equal(r.data.available, true); assert.deepEqual(r.data.score, snap.score);
  for (const method of ['POST', 'PUT', 'DELETE']) assert.equal((await x.c.call('/api/admin/quality', { method, body: {} })).status === 200, false, method);
});
test('بلا لقطة في البناء: يقول إنها غير موجودة ولا يعرض أرقامًا', async () => {
  const x = await authed({});
  const r = await x.c.call('/api/admin/quality');
  assert.equal(r.status, 200); assert.equal(r.data.available, false); assert.equal(r.data.score, undefined);
  const bad = await authed({ '/admin/quality.json': '{"schema":"other","score":{"total":999}}' });
  assert.equal((await bad.c.call('/api/admin/quality')).data.available, false);
});
test('الملف نفسه لا يُخدَّم للعموم: /admin/* يمر بالإدارة ويرجع 404', async () => {
  const env = { DB: new LocalD1(), ASSETS: assetsStub({ '/admin.html': '<h1>admin</h1>', '/admin/quality.json': JSON.stringify(snap) }) };
  for (const p of ['/admin/quality.json', '/admin/QUALITY.json', '/admin/x/../quality.json']) {
    const res = await worker.fetch(new Request(ORIGIN + p), env, {});
    assert.equal(res.status, 404, p); assert.ok(!(await res.text()).includes('mizan-admin-quality'), p);
  }
  assert.equal((await worker.fetch(new Request(ORIGIN + '/admin'), env, {})).status, 200);
  assert.equal((await worker.fetch(new Request(ORIGIN + '/admin/'), env, {})).status, 200);
});
