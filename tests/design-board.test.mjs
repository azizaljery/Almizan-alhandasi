// المساقط ثلاثية الأبعاد لكل دور ولوحة العرض A3: الربط ببصمة المخطط، إعادة العارض إلى حاله، وصدق المحتوى (لا صورة من تصميم آخر،
// والصورة المحسّنة بالذكاء الاصطناعي بوسمها)، وأرقام غربية، وصفحة واحدة.
import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { savePlan3d, loadPlan3d, capturePlan3d, PLAN3D_KEY } from '../dist/plan3d-shots.mjs';
import { boardHtml, heroOf, BOARD_NOTE, AI_PHOTO_NOTE } from '../dist/design-board.mjs';
import { buildFinalData, projectBookHtml } from '../dist/final-outputs.mjs';
import { parseDoc } from '../dist/draw/doc.mjs';

const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const JPG = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-bytes').toString('base64');
const PNG = 'data:image/png;base64,' + Buffer.from('fake-png-bytes').toString('base64');
const doc = parseDoc(readFileSync(new URL('./fixtures/parity-two-floor-doc.json', import.meta.url), 'utf8'));

test('اللقطات تُحفظ مربوطة بالمخطط وتعود بترتيب أدواره؛ مخطط آخر لا يراها', async () => {
  const s = mem(), [L0, L1] = doc.levels;
  assert.equal(await savePlan3d(s, doc, [{ levelId: L1.id, name: L1.name, image: JPG }, { levelId: L0.id, name: L0.name, image: JPG }, { levelId: 'x', name: 'خطأ', image: 'javascript:alert(1)' }]), true);
  const got = await loadPlan3d(s, doc);
  assert.deepEqual(got.map(x => x.levelId), [L0.id, L1.id], 'بترتيب الأدوار، والصورة غير الصالحة مُسقطة');
  const other = JSON.parse(JSON.stringify(doc)); other.walls[0].a.x += .5;
  assert.equal(await loadPlan3d(s, other), null, 'تغيّر المخطط ← لا لقطات');
  assert.equal(await savePlan3d(mem(), doc, [{ levelId: L0.id, name: 'x', image: 'data:text/html;base64,AAAA' }]), false);
  assert.ok(s.getItem(PLAN3D_KEY));
});

test('الالتقاط: دور ظاهر وحده في وضع البيت المفتوح على منسوبه، ثم يعود العارض إلى حاله', async () => {
  const calls = [], V = {
    built: { levels: [{ id: 'g', name: 'الأرضي', elevation: 0 }, { id: 'u', name: 'الأول', elevation: 3.6 }] },
    mode: 'orbit', visibleLevels: null, orbit: { el: .3, dist: 40, az: 1, target: { y: 1.5, clone() { return { ...this }; } } },
    currentPose: () => ({ tag: 'pose0' }), isolateLevel(id) { calls.push('iso:' + id); this.visibleLevels = new Set([id]); },
    setMode(m) { calls.push('mode:' + m); this.mode = m; if (m === 'dollhouse') { this.orbit.target.y = 1.2; this.orbit.dist = 30; } },
    applyOrbitCamera() { calls.push(`cam:${this.orbit.target.y.toFixed(1)}:${Math.round(this.orbit.el * 180 / Math.PI)}:${this.orbit.dist}`); },
    capturePNG: async () => 'blob', applyPose(p) { calls.push('pose:' + p.tag); }, applyVisibility() { calls.push('vis'); }, requestRender() {},
  };
  const out = await capturePlan3d(V, { encode: async () => JPG });
  assert.deepEqual(out.map(x => [x.levelId, x.name]), [['g', 'الأرضي'], ['u', 'الأول']]);
  assert.deepEqual(calls.slice(0, 3), ['iso:g', 'mode:dollhouse', 'cam:1.0:58:24']);
  assert.ok(calls.includes('cam:4.6:58:24'), 'الدور العلوي على منسوبه');
  assert.equal(V.mode, 'orbit'); assert.equal(V.visibleLevels, null); assert.ok(calls.includes('pose:pose0'), 'الكاميرا تعود');
  await assert.rejects(capturePlan3d({ built: null }), /المجسّم غير جاهز/);
});

test('لوحة العرض: صفحة A3 واحدة، مساقط ثلاثية الأبعاد لكل دور، أرقام غربية، وسم صادق', () => {
  const data = buildFinalData(doc, { snapshot3d: PNG, now: new Date('2026-12-10') });
  const plan3d = doc.levels.map(l => ({ levelId: l.id, name: l.name, image: JPG }));
  const h = boardHtml(data, { plan3d, styleName: 'نجدي', strengths: ['استغلال المساحة: 81/100'] });
  assert.match(h, /@page\{size:A3 landscape;margin:0\}/);
  assert.equal((h.match(/class="bd-plan is3d"/g) || []).length, doc.levels.length);
  assert.match(h, /المعالجة المعمارية<\/th><td>نجدي/);
  assert.ok(h.includes(BOARD_NOTE)); assert.ok(!h.includes(AI_PHOTO_NOTE), 'لا وسم ذكاء اصطناعي بلا صورة محسّنة');
  assert.doesNotMatch(h.replace(/<svg[\s\S]*?<\/svg>/g, ''), /[٠-٩]/, 'أرقام غربية');
  assert.match(h, /الأرض<\/th><td>[\d.]+ × [\d.]+ م/);
  // صورة محسّنة: تتقدم وبوسمها؛ صورة بلا مخطط صالح لا تُعرض
  const ai = boardHtml({ ...data, proPhoto: { image: JPG } }, { plan3d });
  assert.equal(heroOf({ ...data, proPhoto: { image: JPG } }).kind, 'ai'); assert.ok(ai.includes(AI_PHOTO_NOTE));
  const none = boardHtml({ ...data, snapshot3d: 'https://evil.example/x.png' }, {});
  assert.match(none, /لا لقطة ثلاثية الأبعاد لهذا التصميم بعد/); assert.doesNotMatch(none, /evil\.example/);
  assert.equal((none.match(/class="bd-plan"/g) || []).length, doc.levels.length, 'بلا لقطات: المسقط ثنائي الأبعاد لكل دور');
});

test('دور واحد: المسقط ثلاثي الأبعاد والمسقط ثنائي الأبعاد جنبًا إلى جنب', () => {
  const data = buildFinalData(doc, { levelFilter: [doc.levels[0].id] });
  const h = boardHtml({ ...data, summary: { ...data.summary, levels: 1 } }, { plan3d: [{ levelId: doc.levels[0].id, name: doc.levels[0].name, image: JPG }] });
  assert.equal((h.match(/class="bd-plan is3d"/g) || []).length, 1); assert.equal((h.match(/class="bd-plan"/g) || []).length, 1);
});

test('كتاب المشروع وصفحة المخرجات يعرضان المساقط ثلاثية الأبعاد', () => {
  const data = buildFinalData(doc, {}); data.plan3d = doc.levels.map(l => ({ levelId: l.id, name: l.name, image: JPG }));
  const book = projectBookHtml(data);
  for (const l of doc.levels) assert.ok(book.includes(`<h2>المسقط ثلاثي الأبعاد — ${l.name}</h2>`));
  const fin = readFileSync('dist/final.mjs', 'utf8'), v3 = readFileSync('dist/view3d.mjs', 'utf8'), html = readFileSync('dist/final.html', 'utf8');
  assert.match(fin, /loadPlan3d\(localStorage, doc\)/); assert.match(fin, /#btnBook, #btnBoard/, 'اللوحة تمر ببوابة التسليم كالكتاب');
  assert.match(html, /id="btnBoard"/); assert.match(v3, /savePlan3dShots/); assert.match(readFileSync('dist/view3d.html', 'utf8'), /id="plan3dShots"/);
});

test('واجهة 3D وحوار شرعاء: لا تراكب ولا ألوان داكنة على داكن (مقيس بالمتصفح 2026-12-10)', () => {
  const v = readFileSync('dist/view3d-orient.css', 'utf8'), r = readFileSync('dist/review-theme.css', 'utf8');
  assert.match(v, /\.stage:has\(#facadeFrame:not\(\[hidden\]\)\) \.scene-presets\{bottom:auto;top:70px\}/, 'شريط المشاهد لا يغطي أدوات كاميرا الواجهة');
  assert.match(r, /body\.mizan-review \.shara\{--mz-gold:#e3cf9f/, 'فقاعة جواب العميل مرئية في اللوحة الداكنة');
  assert.match(readFileSync('dist/final.mjs', 'utf8'), /box\.scrollIntoView\(/, 'سبب حجب التنزيل يظهر أمام العميل');
});

test('لقطات الواجهات المصيّرة: مربوطة بالمخطط، بترتيبها، والكاميرا تعود؛ وتتقدم في لوحة العرض بوسمها', async () => {
  const { saveFacadeViews, loadFacadeViews, captureFacadeViews } = await import('../dist/facade-views.mjs');
  const calls = [], frame = { contentWindow: { __facadeNav: { view: id => calls.push(id) }, __facadeHQ: async () => ({ blob: 'b' }) } };
  const items = await captureFacadeViews(frame, { views: ['back', 'front'], settleMs: 0, encode: async () => JPG });
  assert.deepEqual(items.map(x => x.id), ['back', 'front']); assert.deepEqual(calls, ['back', 'front', 'home'], 'تعود الكاميرا إلى موضعها');
  await assert.rejects(captureFacadeViews({ contentWindow: {} }, {}), /الواجهة الواقعية لم تكتمل/);
  const s = mem(); assert.equal(await saveFacadeViews(s, doc, [...items, { id: 'evil', image: JPG }], { style: 'N' }), true);
  const got = await loadFacadeViews(s, doc); assert.deepEqual(got.items.map(x => x.id), ['front', 'back']); assert.equal(got.style, 'N');
  const other = JSON.parse(JSON.stringify(doc)); other.walls[0].a.x += .5; assert.equal(await loadFacadeViews(s, other), null);
  const data = buildFinalData(doc, { snapshot3d: PNG }), h = boardHtml(data, { facadeViews: got.items });
  assert.equal(heroOf(data, null, got.items).kind, 'facade'); assert.match(h, /من الواجهة الواقعية لتصميمك \(منظور للعرض لا رسم بمقياس\)/);
  const book = projectBookHtml({ ...data, facadeViews: got.items }); assert.match(book, /<h2>الواجهات من الواجهة الواقعية<\/h2>/);
});
