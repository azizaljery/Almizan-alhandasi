// الدرس التفاعلي: شروط إتمام كل درس تُقرأ من المستند الفعلي، والتخطي لا يترك الدروس اللاحقة بلا غرفة، وتمرين المستخدم لا يمسّ مشروعه المحفوظ.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, normalize, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDoc, applyCommand } from '../dist/draw/doc.mjs';
import { analyzeDoc } from '../dist/draw/digest.mjs';
import { LESSONS, snapshot, ensurePrereqs, roomGuide, WALL_TARGET } from '../dist/studio-tutorial.mjs';

function fakeEditor() {
  const e = { levelId: 'L1', opts: { thickness: .2 }, doc: createDoc({ title: 't' }), history: { canRedo: false },
    exec(cmd) { const r = applyCommand(e.doc, cmd); e.doc = r.doc; return r; },
    stats() { const lv = analyzeDoc(e.doc).levelById.get('L1'); return { rooms: lv?.rooms.length || 0 }; } };
  return e;
}
const ctx = (e, base, mem = {}) => ({ editor: e, doc: e.doc, s: snapshot(e.doc, e.stats()), base: base || snapshot(e.doc, e.stats()), mem, view: 'plan' });
const id = n => LESSONS.findIndex(l => l.id === n);

test('كل درس له عنوان وتعليمات وشرط إتمام، وترتيبه يبدأ بالجدار وينتهي بالمجسم', () => {
  assert.equal(LESSONS[0].id, 'wall'); assert.equal(LESSONS.at(-1).id, '3d');
  for (const L of LESSONS) { assert.ok(L.title && L.say && L.tip && L.ok, L.id); assert.equal(typeof L.done, 'function', L.id); assert.equal(typeof L.guide, 'function', L.id); }
});

test('الشروط لا تتحقق على لوحة فارغة وتتحقق بعد الفعل المطلوب فقط', () => {
  const e = fakeEditor(), base = snapshot(e.doc, e.stats());
  for (const L of LESSONS.filter(l => !['undo', '3d'].includes(l.id))) assert.equal(L.done(ctx(e, base)), false, L.id + ' على لوحة فارغة');
  e.exec({ type: 'add-wall', level: 'L1', a: { x: 1, y: 1 }, b: { x: 4.5, y: 1 }, t: .2, kind: 'wall' });
  assert.equal(LESSONS[id('wall')].done(ctx(e, base)), true);
  assert.equal(LESSONS[id('length')].done(ctx(e, base)), true, 'الجدار 3.5 م يطابق هدف الدرس');
  assert.equal(WALL_TARGET, 3.5);
});

test('درس الطول يرفض 3.4 ويقبل 3.5', () => {
  const e = fakeEditor(); e.exec({ type: 'add-wall', level: 'L1', a: { x: 0, y: 0 }, b: { x: 3.4, y: 0 }, t: .2, kind: 'wall' });
  assert.equal(LESSONS[id('length')].done(ctx(e)), false);
  const w = e.doc.walls[0]; e.exec({ type: 'update', id: w.id, patch: { b: { x: 3.5, y: 0 } } });
  assert.equal(LESSONS[id('length')].done(ctx(e)), true);
});

test('الغرفة والباب والنافذة والاسم والأثاث والبعد والتحريك تُكتشف نسبةً لحالة بداية الدرس', () => {
  const e = fakeEditor(); e.exec({ type: 'add-wall', level: 'L1', a: { x: 1, y: 1 }, b: { x: 4.5, y: 1 }, t: .2, kind: 'wall' });
  ensurePrereqs(id('door'), e);
  assert.equal(e.stats().rooms, 1, 'التخطي لا يترك الدروس اللاحقة بلا غرفة مغلقة');
  const step = (lesson, cmd) => { const base = snapshot(e.doc, e.stats()); assert.equal(LESSONS[id(lesson)].done(ctx(e, base)), false, lesson + ' قبل'); e.exec(cmd); assert.equal(LESSONS[id(lesson)].done(ctx(e, base)), true, lesson + ' بعد'); };
  const w0 = e.doc.walls[0];
  step('door', { type: 'add-opening', wall: w0.id, kind: 'door', at: 1 });
  step('window', { type: 'add-opening', wall: e.doc.walls[2].id, kind: 'window', at: 1 });
  step('name', { type: 'add-label', level: 'L1', name: 'غرفة نوم', roomType: 'bedroom', seed: { x: 2.7, y: 2.5 } });
  step('fixture', { type: 'add-fixture', level: 'L1', kind: 'bed-double', x: 2.7, y: 2.5, rot: 0 });
  step('dimension', { type: 'add-dimension', level: 'L1', a: w0.a, b: w0.b, offset: .5 });
  step('move', { type: 'update', id: e.doc.walls[1].id, patch: { a: { x: e.doc.walls[1].a.x + .3, y: e.doc.walls[1].a.y } } });
});

test('نقاط إرشاد الغرفة تقع على جانب واحد من الجدار الأول وتعود إلى بدايته', () => {
  const g = roomGuide({ a: { x: 0, y: 0 }, b: { x: 3.5, y: 0 } }, 1, 3);
  assert.equal(g.length, 4); assert.deepEqual(g[0].p, { x: 3.5, y: 0 }); assert.deepEqual(g[3].p, { x: 0, y: 0 });
  assert.ok(g[1].p.y === g[2].p.y && Math.abs(g[1].p.y) === 3);
});

test('الدرس يعمل بنقرات حقيقية على الحاسوب والجوال ولا يمسّ المشروع المحفوظ', { timeout: 600000 }, async t => {
  let chromium; try { ({ chromium } = await import('playwright')); } catch (e) { if (process.env.MIZAN_REQUIRE_BROWSER_TESTS) throw e; return t.skip('Playwright غير متاح في هذه البيئة'); }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
  const MIME = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
  const server = http.createServer((req, res) => { let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); const f = normalize(join(root, p)); if (!f.startsWith(root) || !existsSync(f) || extname(f) === '') { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f)); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`;
  let browser; try { browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) }); } catch (e) { server.close(); if (process.env.MIZAN_REQUIRE_BROWSER_TESTS) throw e; return t.skip('تعذّر تشغيل Chromium'); }
  try {
    for (const [W, H, touch] of [[1280, 800, false], [390, 844, true]]) {
      const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: touch, isMobile: touch });
      const saved = JSON.stringify((await import('../dist/draw/samples.mjs')).sampleVilla());
      await ctx.addInitScript(s => { try { if (!localStorage.getItem('mizan.studio.doc.v1')) localStorage.setItem('mizan.studio.doc.v1', s); } catch {} }, saved);
      const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e)));
      await pg.goto(base + '/studio.html'); await pg.waitForSelector('#planCanvas'); await pg.waitForTimeout(800);
      const before = await pg.evaluate(() => localStorage.getItem('mizan.studio.doc.v1'));
      const tap = async (x, y) => { if (touch) await pg.touchscreen.tap(x, y); else { await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.up(); } await pg.waitForTimeout(120); };
      const dots = () => pg.$$eval('.tut-dot', ns => ns.map(n => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y }; }));
      const step = () => pg.$eval('.tut-step', n => n.textContent).catch(() => '');
      await pg.click('#studioProjectMenu summary'); await pg.click('#btnLearn');
      await pg.click('.tut-btn.primary'); await pg.waitForTimeout(700);
      for (const p of await dots()) await tap(p.x, p.y); await pg.waitForTimeout(1500);
      assert.match(await step(), /2 من 11/, `${W}: بعد الجدار الأول`);
      const d2 = await dots(); await tap(d2[0].x, d2[0].y); if (touch) { await pg.click('#studioPanelToggle'); await pg.waitForTimeout(500); }
      const len = await pg.$('#tab-props input[type=number]'); await len.fill('3.5'); await len.press('Enter'); await pg.waitForTimeout(1500);
      assert.match(await step(), /3 من 11/, `${W}: بعد الطول`);
      for (const p of await dots()) await tap(p.x, p.y); await pg.waitForTimeout(1500);
      assert.match(await step(), /4 من 11/, `${W}: بعد إغلاق الغرفة`);
      const mid = async () => (await dots())[0];
      let d = await mid(); await pg.mouse.move(d.x - 20, d.y); await tap(d.x, d.y); await pg.waitForTimeout(1300); assert.match(await step(), /5 من 11/, `${W}: باب`);
      d = await mid(); await pg.mouse.move(d.x, d.y); await tap(d.x, d.y); await pg.waitForTimeout(1300); assert.match(await step(), /6 من 11/, `${W}: نافذة`);
      d = await mid(); await tap(d.x, d.y); await pg.waitForTimeout(500); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1500);
      assert.match(await step(), /7 من 11/, `${W}: تسمية الغرفة`);
      d = await mid(); await tap(d.x, d.y); await pg.waitForTimeout(1300); assert.match(await step(), /8 من 11/, `${W}: أثاث`);
      const [a, b] = await dots(); await tap(a.x, a.y); await tap(b.x, b.y); await tap(b.x, b.y + 40); await pg.waitForTimeout(1300); assert.match(await step(), /9 من 11/, `${W}: بعد`);
      // A mobile viewport maps 40 px to over one metre, which collides with
      // the bed in this lesson. Use a smaller valid movement on that viewport.
      d = await mid(); await pg.mouse.move(d.x, d.y); await pg.mouse.down(); await pg.mouse.move(d.x, d.y + (touch ? 16 : 40), { steps: 6 }); await pg.mouse.up(); await pg.waitForTimeout(1300); assert.match(await step(), /10 من 11/, `${W}: تحريك`);
      await pg.click('#undo'); await pg.waitForTimeout(1300); assert.match(await step(), /11 من 11/, `${W}: تراجع`);
      await pg.click('.studio-view [data-view="3d"]'); await pg.waitForTimeout(2000);
      assert.match(await pg.$eval('.tut-card', n => n.textContent), /أتممت الدرس/, `${W}: ختام`);
      assert.equal(await pg.evaluate(() => localStorage.getItem('mizan.studio.doc.v1')), before, `${W}: المشروع المحفوظ لم يتغير أثناء التمرين`);
      await pg.click('.tut-btn.primary'); await pg.waitForTimeout(800);
      assert.equal(await pg.evaluate(() => globalThis.__mizanTutorial.active), false);
      assert.ok((await pg.$eval('#docTitle', n => n.value)).length > 0 && !/تمرين/.test(await pg.$eval('#docTitle', n => n.value)), `${W}: عاد مشروع المستخدم`);
      assert.deepEqual(errs, [], `${W}: أخطاء صفحة`);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
});
