// فحص التطبيق الذاتي: يشغّل المحركات الهندسية نفسها داخل عارض التطبيق (WKWebView في iOS وWebView في Android) ويقيس زمن كل خطوة.
// لا محاكاة: هي الوحدات التي يستعملها الموقع حرفيًا. النتيجة تظهر في الصفحة، وتُكتب سطرًا واحدًا في سجل الجهاز (MIZAN_SELFTEST)
// ليقرأه مسار الاختبار الآلي في GitHub Actions على محاكي Android.
const $ = id => document.getElementById(id);
const rows = [], started = performance.now();
const T = { land: { width: 20, length: 25, floors: 2, streets: ['s'], entries: ['s'] }, text: 'عائلة من ستة أفراد، أبغى أربع غرف نوم ومجلس رجال ومجلس نساء ومطبخ ومقلط' };
const ctx = {};
function show() {
  $('stRows').innerHTML = rows.map(r => `<tr class="${r.ok ? 'ok' : 'bad'}"><td>${r.ok ? '✓' : '✗'}</td><td>${r.name}</td><td>${r.detail}</td><td dir="ltr" style="white-space:nowrap">${r.ms} ms</td></tr>`).join('');
  const bad = rows.filter(r => !r.ok).length;
  $('stSum').textContent = `${rows.length - bad} من ${rows.length} ناجحة · ${((performance.now() - started) / 1000).toFixed(1)} ث`;
}
async function step(name, fn) {
  const t0 = performance.now(); let ok = false, detail = '';
  try { const r = await fn(); ok = r !== false; detail = typeof r === 'string' ? r : ''; } catch (e) { detail = String(e?.message || e).slice(0, 160); }
  rows.push({ name, ok, detail, ms: Math.round(performance.now() - t0) }); show();
  await new Promise(r => setTimeout(r, 0));
}
const need = (c, msg) => { if (!c) throw new Error(msg); };

async function run() {
  await step('الذاكرة المحلية (localStorage وIndexedDB)', async () => {
    localStorage.setItem('mz.selftest', '1'); need(localStorage.getItem('mz.selftest') === '1', 'localStorage'); localStorage.removeItem('mz.selftest');
    await new Promise((res, rej) => { const r = indexedDB.open('mz-selftest', 1); r.onsuccess = () => { r.result.close(); indexedDB.deleteDatabase('mz-selftest'); res(); }; r.onerror = () => rej(r.error); });
    return 'متاحة';
  });
  await step('التشفير في الجهاز (WebCrypto للمزامنة)', async () => { const S = await import('../project-sync.mjs'), k = S.newSyncKey(), c = await S.seal(k, 'اختبار'); need(await S.open(k, c) === 'اختبار', 'فك'); return 'AES-GCM 256'; });
  await step('شرعاء: فهم الطلب', async () => { const { buildBrief } = await import('../shara/brief-engine.mjs'); ctx.brief = buildBrief(T.text, { land: T.land }); need(ctx.brief?.requirements, 'لا متطلبات'); return `${(ctx.brief.requirements.rules || []).length} قاعدة مكانية`; });
  await step('المولّد: التصميم الأول (عزيز ومحركات التوزيع)', async () => {
    const { generateInitialDesign } = await import('../home-flow.mjs'), b = ctx.brief;
    ctx.result = await generateInitialDesign({ land: T.land, rooms: [], discovery: b.discovery, idea: T.text, counts: b.counts, requirements: b.requirements });
    ctx.doc = typeof ctx.result.doc === 'string' ? JSON.parse(ctx.result.doc) : ctx.result.doc;
    need(ctx.doc?.levels?.length === 2 && ctx.doc.walls.length > 20, 'مخطط ناقص');
    return `${ctx.doc.levels.length} دور، ${ctx.doc.walls.length} جدار، ${(ctx.result.alternatives || []).length} بدائل`;
  });
  await step('سجل الطلب (verifyRequest)', async () => { const { verifyRequest } = await import('../rules.mjs'); ctx.ledger = verifyRequest(ctx.doc, ctx.brief.requirements, { entry: 's' }); need(ctx.ledger.length > 5, 'سجل فارغ'); return `${ctx.ledger.filter(x => x.ok).length} من ${ctx.ledger.length} منفذة`; });
  await step('Mizan Score بأوزانه الثابتة', async () => {
    const { scorePlan, SCORE_WEIGHTS } = await import('../plan-score.mjs'), sum = Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0);
    need(sum === 100, 'مجموع الأوزان ' + sum); const s = scorePlan(ctx.doc, { ledger: ctx.ledger }); need(Number.isFinite(s.total), 'درجة'); return `الدرجة ${s.total} · الأوزان ${sum}`;
  });
  await step('مراجعة التصميم والناقد', async () => { const { reviewDesign } = await import('../design-review.mjs'); const r = reviewDesign(ctx.doc, { land: T.land, requirements: ctx.brief.requirements }); need(Array.isArray(r.findings), 'مراجعة'); return `${r.findings.filter(f => f.state === 'violated').length} ملاحظة`; });
  await step('الكميات والإنشائي المبدئي', async () => {
    const [{ computeDocQuantities }, { computeStructure }] = await Promise.all([import('../draw/quantities-doc.mjs'), import('../draw/structure.mjs')]);
    const q = computeDocQuantities(ctx.doc), st = computeStructure(ctx.doc); need(q.rows.length > 5, 'كميات'); return `${q.rows.length} بندًا · ${st.levels.reduce((a, l) => a + (l.columns?.length || 0), 0)} عمودًا`;
  });
  await step('طقم اللوحات (الموقع، الواجهات، قطاعان، الفتحات)', async () => { const { buildDrawingSet } = await import('../draw/drawing-set.mjs'); const s = buildDrawingSet(ctx.doc, {}); need(s.sheets.length >= 6 && !s.errors.length, s.errors.join('، ') || 'ناقص'); return s.sheets.map(x => x.no).join(' ') });
  await step('ملف CAD (DXF)', async () => { const { planDxf } = await import('../draw/dxf-pro.mjs'); const d = planDxf(ctx.doc, { levelId: ctx.doc.levels[0].id }); need(/SECTION/.test(d.text) && /EOF/.test(d.text), 'DXF'); return `${Math.round(d.text.length / 1024)} KB` });
  await step('المخرجات وكتاب المشروع ولوحة العرض', async () => {
    const [{ buildFinalData, projectBookHtml }, { boardHtml }] = await Promise.all([import('../final-outputs.mjs'), import('../design-board.mjs')]);
    const data = buildFinalData(ctx.doc, {}), book = projectBookHtml(data), board = boardHtml(data, {});
    need(/pb-toc/.test(book) && /@page\{size:A3 landscape/.test(board), 'كتاب أو لوحة'); return `الكتاب ${Math.round(book.length / 1024)} KB`;
  });
  await step('الأنظمة الهندسية (كهرباء وتكييف وسباكة)', async () => {
    const { computeOutputsMep } = await import('../mep/outputs-mep.mjs');
    const r = await computeOutputsMep({ studioRaw: JSON.stringify(ctx.doc) });
    need(r && typeof r === 'object', 'لا نتيجة'); return r.status || r.schema || 'محسوبة';
  });
  await step('ملف المشروع (حفظ وفتح)', async () => {
    const L = await import('../project-library.mjs'), b = L.parseBundle(JSON.stringify({ format: L.BUNDLE_FORMAT, data: { 'mizan.studio.doc.v1': JSON.stringify(ctx.doc) } }));
    need(b.data['mizan.studio.doc.v1'], 'ملف'); return L.bundleFileName({ title: 'اختبار' });
  });
  await step('ثلاثي الأبعاد (WebGL وبناء المجسم والذاكرة)', async () => {
    const [{ loadThreeRuntime }, { DrawViewer }] = await Promise.all([import('../three-runtime.mjs'), import('../draw/viewer-draw.mjs')]);
    const THREE = await loadThreeRuntime(), host = $('stGl');
    const v = new DrawViewer(host, { THREE, shadowSize: 1024, maxPixelRatio: 1.5, detail: 'auto' });
    const t0 = performance.now(); v.setDoc(ctx.doc); v.frameBuilding(); v.resize();
    let frames = 0; const f0 = performance.now(); await new Promise(res => { const tick = () => { frames++; v.orbit.az += .02; v.applyOrbitCamera?.(); v.requestRender?.(); if (performance.now() - f0 < 2000) requestAnimationFrame(tick); else res(); }; requestAnimationFrame(tick); });
    const info = v.renderer.info, mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : 'غير متاح';
    ctx.gl = { buildMs: Math.round(performance.now() - t0), fps: Math.round(frames / 2), detail: v.detail, geometries: info.memory.geometries, textures: info.memory.textures, calls: info.render.calls, heap: mem, webgl2: !!v.renderer.capabilities.isWebGL2 };
    v.dispose?.();
    return `الجودة ${ctx.gl.detail} · ~${ctx.gl.fps} إطار/ث · ${ctx.gl.geometries} شكل · ${ctx.gl.textures} نسيج · ذاكرة JS ${ctx.gl.heap}`;
  });
  const out = { ok: rows.every(r => r.ok), passed: rows.filter(r => r.ok).length, total: rows.length, ms: Math.round(performance.now() - started), platform: globalThis.MIZAN_APP?.platform || 'web', gl: ctx.gl || null, rows };
  globalThis.__mizanSelftest = out; document.documentElement.dataset.selftest = out.ok ? 'pass' : 'fail';
  // سطر مختصر لسجل الجهاز (logcat يقطع الأسطر الطويلة): النتيجة وما فشل وقياس 3D
  console.log('MIZAN_SELFTEST ' + JSON.stringify({ ok: out.ok, passed: out.passed, total: out.total, ms: out.ms, platform: out.platform, gl: out.gl, failed: rows.filter(r => !r.ok).map(r => r.name + ': ' + r.detail.slice(0, 80)), steps: rows.map(r => r.ms) }));
}
$('stRun').onclick = () => { rows.length = 0; run(); };
run();
