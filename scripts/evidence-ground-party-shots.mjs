// لقطات الجوال (390×844) من المخطط نفسه بعد الربط: لقطة المدخل، واجهة الشارع، منظور الركن، منظور علوي مائل — بكاميرا مستقلة
// (captureEntryView/captureProjectViews) على نفس إصدار المستند — ومسقط صفحة التصميم مع «الأرض والارتدادات».
// الاستعمال: node scripts/evidence-ground-party-shots.mjs --root dist/client --doc <after-first.json> --out <dir>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = path.resolve(arg('--root', 'dist/client')), OUT = path.resolve(arg('--out', 'docs/master-intelligence/evidence/ground-party')), DOC = path.resolve(arg('--doc', path.join(OUT, 'after-first.json')));
fs.mkdirSync(OUT, { recursive: true });
const docText = fs.readFileSync(DOC, 'utf8');
const { createSession, SESSION_KEY } = await import(pathToFileURL(path.resolve('dist/design-session.mjs')).href);
const { parseDoc } = await import(pathToFileURL(path.resolve('dist/draw/doc.mjs')).href);
const { STUDIO_KEY } = await import(pathToFileURL(path.resolve('dist/draw/handoff.mjs')).href);
const { chromium } = await import('playwright');
const mime = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.ktx2': 'image/ktx2', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => { const f = path.resolve(ROOT, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); try { if (!f.startsWith(ROOT + path.sep)) throw Error('outside'); res.setHeader('Content-Type', mime[path.extname(f)] || 'application/octet-stream'); res.end(fs.readFileSync(f)); } catch { res.statusCode = 404; res.end(); } });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const land = { width: 25, length: 50, floors: 1, streets: ['s'], entries: ['s'], partyWall: 'w', frontSetback: 4, setbackScenario: { mode: 'EXPLORATORY', placement: 'ground-party-wall', silentSide: 'w', sides: { s: 4, n: 2, w: 0 } } };
const counts = { bedrooms: 4, majlis: 1, baths: 5, kitchens: 1, halls: 1, dining: 1 };
const session = createSession({ land, counts, requirements: { counts, prefs: {}, rules: [] }, result: { doc: parseDoc(docText), notes: [] } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = { errors: {} };
try {
  // 1) العرض ثلاثي الأبعاد على الجوال
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.route('https://**/*', r => r.abort());
  await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); localStorage.setItem('mizan.view3d.detail.v1', 'full'); } catch {} }, [STUDIO_KEY, docText]);
  const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto(origin + '/view3d.html?model=1');
  await page.waitForFunction(() => globalThis.__mizanViewer?.built?.bounds, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'mobile-3d-page.png') });
  const shots = await page.evaluate(doc => { const v = globalThis.__mizanViewer; return [v.captureEntryView(JSON.parse(doc), 's'), ...v.captureProjectViews('s')].map(s => ({ id: s.id, label: s.label, dataUrl: s.dataUrl })); }, docText);
  for (const s of shots) fs.writeFileSync(path.join(OUT, `mobile-${s.id}.png`), Buffer.from(s.dataUrl.split(',')[1], 'base64'));
  report.shots = shots.map(s => ({ id: s.id, label: s.label, file: `mobile-${s.id}.png` }));
  report.docUnchanged = (await page.evaluate(k => localStorage.getItem(k), STUDIO_KEY)) === docText;
  report.errors.view3d = errs; await ctx.close();
  // 2) صفحة التصميم: المسقط مع «الأرض والارتدادات» على الجوال
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx2.route('https://**/*', r => r.abort());
  await ctx2.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(session)]);
  const p2 = await ctx2.newPage(), errs2 = []; p2.on('pageerror', e => errs2.push(String(e)));
  await p2.goto(origin + '/design.html'); await p2.locator('#siteOn').waitFor({ timeout: 60000 });
  await p2.locator('#siteOn').check(); await p2.waitForTimeout(600);
  await p2.locator('.plancard').scrollIntoViewIfNeeded();
  await p2.locator('.plancard').screenshot({ path: path.join(OUT, 'mobile-plan-setbacks.png') });
  report.siteFacts = await p2.locator('#siteFacts').innerText();
  report.overflow = await p2.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  report.errors.design = errs2; await ctx2.close();
} finally { await browser.close(); server.close(); }
fs.writeFileSync(path.join(OUT, 'shots.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
