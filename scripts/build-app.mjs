// نسخة التطبيق (iOS وAndroid) من المصدر نفسه: dist/client (ما يُنشر على الموقع حرفيًا) ← dist/app، ثم يُضاف غلاف التطبيق.
// لا نسخة ثانية من أي محرك: شرعاء وعزيز وMizan Score والمرسم و3D والمخرجات هي ملفات الموقع نفسها.
// يُستبعد ما للموقع وحده (لوحة الإدارة)، ويُحقن في كل صفحة: إعداد التطبيق، وapp-boot (قبل أي نص)، وأنماط الغلاف ونصه.
// الاستعمال: node scripts/build.mjs && node scripts/build-app.mjs   (المتغيرات: MIZAN_API_ORIGIN، MIZAN_APP_VERSION، MIZAN_APP_BUILD)
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, rmSync, cpSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const SRC = 'dist/client', OUT = 'dist/app', WEB = 'mobile/web';
assert.ok(existsSync(SRC + '/home.html'), 'ابنِ الموقع أولًا: node scripts/build.mjs');
const pkg = JSON.parse(readFileSync('mobile/package.json', 'utf8'));
let commit = 'unknown'; try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* خارج git */ }
const config = {
  apiOrigin: (process.env.MIZAN_API_ORIGIN || 'https://almizan-handasi.aljeryabod.workers.dev').replace(/\/+$/, ''),
  version: process.env.MIZAN_APP_VERSION || pkg.version || '1.0.0',
  build: process.env.MIZAN_APP_BUILD || null,
  commit, builtAt: new Date().toISOString(),
  ...(process.env.MIZAN_APP_PREVIEW ? { preview: process.env.MIZAN_APP_PREVIEW } : {}),
};
assert.match(config.apiOrigin, /^https:\/\/[a-z0-9.-]+$|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/, 'أصل الخادم يجب أن يكون https');

if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
cpSync(SRC, OUT, { recursive: true });
// للموقع وحده: الإدارة (المالك من المتصفح)، ورؤوس التخزين المؤقت للخادم
for (const p of ['admin.html', 'admin', '_headers', 'admin.mjs', 'admin.css', 'draw/_harness3d.html']) if (existsSync(join(OUT, p))) rmSync(join(OUT, p), { recursive: true, force: true });
// الغلاف: الوحدات في app/، والصفحات الخاصة بالتطبيق في الجذر (روابطها النسبية كبقية الصفحات)
mkdirSync(OUT + '/app', { recursive: true });
for (const f of readdirSync(WEB)) if (statSync(join(WEB, f)).isFile()) cpSync(join(WEB, f), join(OUT, 'app', f));
for (const f of readdirSync(WEB + '/pages')) cpSync(join(WEB, 'pages', f), join(OUT, f));

// الخطوط داخل التطبيق (تعمل بلا اتصال ولا تطلب Google): من حزم @fontsource إن ثُبّتت في mobile/ (مسار البناء في CI)،
// وإلا تبقى روابط Google كما في الموقع (معاينة محلية).
const FONTS = { 'IBM+Plex+Sans+Arabic': 'ibm-plex-sans-arabic', 'Aref+Ruqaa': 'aref-ruqaa', 'Amiri': 'amiri' };
const fontDir = name => join('mobile/node_modules/@fontsource', name);
const localFonts = Object.values(FONTS).every(n => existsSync(fontDir(n)));
if (localFonts) for (const n of Object.values(FONTS)) {
  mkdirSync(join(OUT, 'app/fonts', n), { recursive: true });
  for (const f of readdirSync(fontDir(n))) if (/^\d{3}\.css$/.test(f)) cpSync(join(fontDir(n), f), join(OUT, 'app/fonts', n, f));
  cpSync(join(fontDir(n), 'files'), join(OUT, 'app/fonts', n, 'files'), { recursive: true });
  for (const lic of ['LICENSE', 'LICENSE.md', 'OFL.txt']) if (existsSync(join(fontDir(n), lic))) cpSync(join(fontDir(n), lic), join(OUT, 'app/fonts', n, lic)); // رخصة OFL ترافق الخط
}
function fontLinks(href, up) {
  const out = [];
  for (const [, fam, spec] of href.matchAll(/family=([^:&]+)(?::wght@([\d;]+))?/g)) {
    const n = FONTS[fam]; if (!n) return null;
    for (const w of (spec || '400').split(';')) { if (!existsSync(join(OUT, 'app/fonts', n, w + '.css'))) return null; out.push(`<link rel="stylesheet" href="${up}app/fonts/${n}/${w}.css">`); }
  }
  return out.join('');
}

// الصفحات: كل صفحات الجذر + صفحة الأنظمة (من المخرجات). الإطار الداخلي للواجهة الواقعية (facade-j) لا غلاف له.
const pages = [...readdirSync(OUT).filter(f => f.endsWith('.html')), 'mep/systems.html'].filter(p => existsSync(join(OUT, p)));
let fontsLocalized = 0;
for (const p of pages) {
  const up = '../'.repeat(p.split('/').length - 1);
  const head = `<script>window.MIZAN_APP=${JSON.stringify(config).replace(/</g, '\\u003c')};</script><script src="./${up}app/app-boot.js"></script>`.replace('./../', '../');
  const tail = `<link rel="stylesheet" href="${up || './'}app/app-shell.css"><script type="module" src="${up || './'}app/app-shell.mjs"></script>`;
  let h = readFileSync(join(OUT, p), 'utf8');
  assert.ok(h.includes('<html lang="ar" dir="rtl">'), p + ': العربية من اليمين');
  h = h.replace(/<meta name="viewport" content="([^"]*)">/, (m, c) => `<meta name="viewport" content="${/viewport-fit=cover/.test(c) ? c : c + ',viewport-fit=cover'}">`);
  h = h.replace(/<meta charset="utf-8">/i, m => m + head);
  assert.ok(h.includes('app-boot.js'), p + ': لا وسم charset لحقن الإقلاع');
  if (localFonts) h = h.replace(/<link[^>]+href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"[^>]*>/g, (m, href) => { const l = fontLinks(href.replace(/&amp;/g, '&'), up || './'); if (l) fontsLocalized++; return l || m; })
    .replace(/<link[^>]+href="https:\/\/fonts\.(?:googleapis|gstatic)\.com"[^>]*>/g, '');
  h = h.replace(/<\/body>/i, tail + '</body>');
  writeFileSync(join(OUT, p), h);
}
// الصفحة الأولى في التطبيق: «مشاريعي». Capacitor يفتح index.html؛ الصفحة القديمة تبقى باسمها البديل.
if (existsSync(join(OUT, 'index.html'))) cpSync(join(OUT, 'index.html'), join(OUT, 'planner.html'));
cpSync(join(OUT, 'app-home.html'), join(OUT, 'index.html'));
writeFileSync(join(OUT, 'app', 'config.json'), JSON.stringify(config, null, 2));

// لا أسرار ولا مفاتيح خادم في حزمة التطبيق
const SECRET = /sk-(?:proj-|ant-)?[a-zA-Z0-9_-]{20,}|ANTHROPIC_API_KEY\s*[:=]\s*['"][^'"]+|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}/;
let files = 0, bytes = 0;
const walk = d => { for (const n of readdirSync(d)) { const p = join(d, n), s = statSync(p); if (s.isDirectory()) walk(p); else { files++; bytes += s.size; if (['.js', '.mjs', '.html', '.json', '.css'].includes(extname(n))) assert.ok(!SECRET.test(readFileSync(p, 'utf8')), 'قيمة تشبه سرًا في ' + p); } } };
walk(OUT);
console.log(`App web bundle: ${pages.length} pages (fonts ${localFonts ? 'local ' + fontsLocalized : 'Google (no @fontsource)'}), ${files} files, ${(bytes / 1048576).toFixed(1)} MB → ${OUT} (API ${config.apiOrigin}, ${commit.slice(0, 8)}).`);
