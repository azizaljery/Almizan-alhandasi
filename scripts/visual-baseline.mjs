// خط الأساس البصري (V2 §1): 3 مخططات مختلفة × طرازين (نهار/غروب) × 8 كاميرات ثابتة × عروض 390/820/1440.
// لا يعدّل أي مصدر: الكاميرات تُحسب هنا من المستند نفسه (قاعدة ثابتة) وتُرسم بمشهد العارض نفسه، فتتكرر بعد كل حزمة بالكاميرا ذاتها.
// الاستعمال: node scripts/visual-baseline.mjs --root dist/client --out <dir> [--label before]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = path.resolve(arg('--root', 'dist/client')), OUT = path.resolve(arg('--out', 'docs/visual-baseline/before'));
fs.mkdirSync(OUT, { recursive: true });
const imp = p => import(pathToFileURL(path.resolve(p)).href);
const { generateVillaDesigns } = await imp('dist/villa-layout.mjs');
const { buildBrief } = await imp('dist/shara/brief-engine.mjs'), { generateInitialDesign } = await imp('dist/home-flow.mjs');
const { serialize } = await imp('dist/draw/doc.mjs');
const { analyzeDoc } = await imp('dist/draw/digest.mjs');
const { STUDIO_KEY } = await imp('dist/draw/handoff.mjs');
const { chromium } = await import('playwright');

const counts = { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 };
const FROZEN = arg('--frozen', null); // مثال: --frozen C01,C06,C12 → المخططات من المجموعة المجمّدة (الدور الأول لكل حالة)
const LAYOUTS = FROZEN ? JSON.parse(fs.readFileSync(path.resolve('docs/frozen-clients/frozen.json'), 'utf8')).cases.filter(c => FROZEN.split(',').includes(c.id)).map(c => ({ id: c.id, land: c.land, text: c.text, frozen: true })) : [
  { id: 'A', land: { width: 20, length: 20, floors: 2 }, pick: 0 },
  { id: 'B', land: { width: 25, length: 30, floors: 2 }, pick: 1 },
  { id: 'C', land: { width: 15, length: 30, floors: 1 }, pick: 0 },
];
const STYLES = ['day', 'dusk'];
const WIDTHS = [{ w: 390, h: 844, mobile: true }, { w: 820, h: 1180, mobile: true }, { w: 1440, h: 900, mobile: false }];
const CAMERAS = ['street', 'corner45', 'entry', 'majlis', 'living', 'top', 'dollhouse', 'section'];

const mime = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.ktx2': 'image/ktx2', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => { const f = path.resolve(ROOT, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); try { if (!f.startsWith(ROOT + path.sep)) throw Error('outside'); res.setHeader('Content-Type', mime[path.extname(f)] || 'application/octet-stream'); res.end(fs.readFileSync(f)); } catch { res.statusCode = 404; res.end(); } });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

// قاعدة ثابتة للغرف: ركن الغرفة الأقرب لأصل الغرفة نحو مركزها بعين 1.6 م
const roomRig = (doc, type) => {
  const a = analyzeDoc(doc);
  for (const lv of a.levels) { const r = lv.rooms.find(x => x.type === type); if (r) { const b = r.space.bounds, c = r.space.centroid; return { levelIndex: lv.levelIndex ?? 0, from: { x: b.x0 + (b.x1 - b.x0) * .2, y: b.y0 + (b.y1 - b.y0) * .2 }, to: { x: b.x1 - (b.x1 - b.x0) * .1, y: c.y }, room: r.id }; } }
  return null;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const index = { generated: new Date().toISOString(), renderer: null, layouts: [], shots: [], errors: [] };
try {
  for (const L of LAYOUTS) {
    const land = { streets: ['s'], entries: ['s'], ...L.land };
    let d;
    if (L.frozen) { const b = buildBrief(L.text, { land }); const r = await generateInitialDesign({ land, rooms: [], discovery: b.discovery, idea: L.text, counts: b.counts, requirements: b.requirements }); const { createSession, currentDoc } = await imp('dist/design-session.mjs'); const sess = createSession({ land, counts: b.counts, requirements: b.requirements, discovery: b.discovery, idea: L.text, result: r }); d = { doc: currentDoc(sess), mode: 'frozen' }; }
    else { const out = generateVillaDesigns({ land, counts, requirements: {}, keep: 3 }); d = out.designs[Math.min(L.pick, out.designs.length - 1)]; }
    const text = serialize(d.doc), FRONT = land.entries[0];
    const rigs = { majlis: roomRig(d.doc, 'majlis'), living: roomRig(d.doc, 'living') };
    index.layouts.push({ id: L.id, land, mode: d.mode, majlisRoom: rigs.majlis?.room, livingRoom: rigs.living?.room });
    for (const W of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width: W.w, height: W.h }, deviceScaleFactor: 1, isMobile: W.mobile, hasTouch: W.mobile });
      await ctx.route('https://**/*', r => r.abort());
      await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); localStorage.setItem('mizan.view3d.detail.v1', 'full'); } catch {} }, [STUDIO_KEY, text]);
      const page = await ctx.newPage(); page.on('pageerror', e => index.errors.push(`${L.id}/${W.w}: ${e}`));
      await page.goto(origin + '/view3d.html?model=1');
      await page.waitForFunction(() => globalThis.__mizanViewer?.built?.bounds, null, { timeout: 180000 });
      await page.waitForTimeout(1500);
      if (!index.renderer) index.renderer = await page.evaluate(() => { const v = globalThis.__mizanViewer, gl = v.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return { three: v.THREE.REVISION, gl: gl.getParameter(gl.VERSION), gpu: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : null }; });
      for (const style of STYLES) {
        await page.evaluate(s => { const v = globalThis.__mizanViewer; v.setStyle(s); v.renderNow(); }, style);
        await page.waitForTimeout(400);
        for (const cam of CAMERAS) {
          const t0 = Date.now();
          const r = await page.evaluate(({ cam, front, rig, docText }) => {
            const v = globalThis.__mizanViewer, T = v.THREE, el = v.renderer.domElement, b = v.built.bounds;
            const aspect = el.width / el.height;
            let url, meta = {};
            if (cam === 'street' || cam === 'corner45' || cam === 'top') {
              const id = { street: 'street', corner45: 'corner', top: 'overview' }[cam];
              const shots = v.captureProjectViews(front, { type: 'image/png' }), s = shots.find(x => x.id === id);
              url = s.dataUrl; meta = { position: s.position, target: s.target };
            } else if (cam === 'entry') {
              const s = v.captureEntryView(JSON.parse(docText), front); url = s.dataUrl;
            } else if (cam === 'majlis' || cam === 'living') {
              if (!rig) return { skip: 'no-room' };
              const lv = v.built.levels[rig.levelIndex] || v.built.levels[0], ground = lv.elevation;
              const c = v.camera.clone(); c.position.set(rig.from.x, ground + 1.6, -rig.from.y); c.lookAt(rig.to.x, ground + 1.4, -rig.to.y);
              Object.assign(c, { aspect, fov: 72, near: .06, far: Math.max(400, v.camera.far) }); c.updateProjectionMatrix();
              v.sky.position.copy(c.position); v.renderer.render(v.scene, c); url = el.toDataURL('image/png'); v.renderNow();
              meta = { position: { x: rig.from.x, y: ground + 1.6, z: -rig.from.y }, target: { x: rig.to.x, y: ground + 1.4, z: -rig.to.y } };
            } else if (cam === 'dollhouse' || cam === 'section') {
              v.setMode(cam, { animate: false }); v.renderNow(); v.renderer.render(v.scene, v.projectionCamera()); url = el.toDataURL('image/png');
              meta = { position: v.camera.position.toArray(), mode: cam }; v.setMode('orbit', { animate: false }); v.renderNow();
            }
            return { url, meta, w: el.width, h: el.height };
          }, { cam, front: FRONT, rig: rigs[cam] || null, docText: text }).catch(e => ({ error: String(e) }));
          const base = `${L.id}-${style}-${cam}-${W.w}`;
          if (r.url) fs.writeFileSync(path.join(OUT, base + '.png'), Buffer.from(r.url.split(',')[1], 'base64'));
          index.shots.push({ layout: L.id, style, camera: cam, width: W.w, file: r.url ? base + '.png' : null, canvas: r.w ? `${r.w}x${r.h}` : null, ms: Date.now() - t0, skip: r.skip, error: r.error, meta: r.meta });
        }
      }
      await ctx.close();
    }
  }
} finally { await browser.close(); server.close(); }
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
console.log(JSON.stringify({ shots: index.shots.length, ok: index.shots.filter(s => s.file).length, errors: index.errors, failed: index.shots.filter(s => !s.file).map(s => `${s.layout}-${s.style}-${s.camera}-${s.width}: ${s.error || s.skip}`), renderer: index.renderer }, null, 1));
