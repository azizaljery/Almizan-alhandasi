// نسخة التطبيق من المصدر نفسه: لا محرك منسوخ، الإدارة مستبعدة، الإقلاع قبل أي نص، لا أسرار، العربية من اليمين،
// والإعداد الأصلي (Capacitor 8، API 36، الأذونات، بيان الخصوصية) كما تشترطه المتاجر. يبني dist/app من dist/client.
import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { routeLink, LINK_PAGES } from '../mobile/web/app-links.mjs';

const built = existsSync('dist/client/home.html');
const read = p => readFileSync(p, 'utf8');

test('بناء نسخة التطبيق: الصفحات نفسها مع غلاف التطبيق، والإدارة مستبعدة، ولا نسخ للمحركات', { skip: !built && 'ابنِ الموقع أولًا' }, () => {
  execFileSync(process.execPath, ['scripts/build-app.mjs'], { env: { ...process.env, MIZAN_API_ORIGIN: 'https://almizan-handasi.aljeryabod.workers.dev' }, stdio: 'pipe' });
  for (const f of ['home.html', 'studio.html', 'view3d.html', 'final.html', 'design.html', 'request.html', 'privacy.html', 'app-home.html', 'app-selftest.html', 'mep/systems.html']) {
    const h = read('dist/app/' + f);
    assert.match(h, /<html lang="ar" dir="rtl">/, f);
    const boot = h.indexOf('app-boot.js'), firstModule = h.search(/<script[^>]*type="module"/);
    assert.ok(boot > 0 && (firstModule === -1 || boot < firstModule), f + ': الإقلاع قبل نصوص الصفحة');
    assert.match(h, /viewport-fit=cover/, f); assert.match(h, /app-shell\.mjs/, f);
  }
  assert.equal(read('dist/app/index.html'), read('dist/app/app-home.html'), 'الصفحة الأولى «مشاريعي»');
  assert.ok(!existsSync('dist/app/admin.html') && !existsSync('dist/app/admin'), 'الإدارة من الموقع فقط');
  // المحركات: الملف نفسه حرفيًا بين الموقع والتطبيق
  for (const f of ['villa-layout.mjs', 'plan-score.mjs', 'shara/brief-engine.mjs', 'rules.mjs', 'home-flow.mjs', 'draw/editor/editor.mjs']) assert.equal(read('dist/app/' + f), read('dist/' + f), f);
  const cfg = JSON.parse(read('dist/app/app/config.json'));
  assert.equal(cfg.apiOrigin, 'https://almizan-handasi.aljeryabod.workers.dev'); assert.ok(!JSON.stringify(cfg).match(/key|secret|token/i), 'لا أسرار في الإعداد');
  assert.ok(!existsSync('dist/client/app'), 'نسخة التطبيق لا تُنشر على الموقع');
});

test('إقلاع التطبيق: /api إلى خادم الميزان بلا كوكيز، والتنزيلات تُحفظ، والطباعة لها بديل', () => {
  const b = read('mobile/web/app-boot.js');
  assert.match(b, /credentials: 'omit'/); assert.match(b, /pathname\.indexOf\('\/api\/'\) === 0/);
  assert.match(b, /HTMLAnchorElement\.prototype\.click/); assert.match(b, /window\.print = function/);
  assert.match(b, /mizan\.tab\.active\.v1/, 'استئناف المشروع عند فتح التطبيق');
  const n = read('mobile/web/native.mjs');
  for (const p of ['Filesystem', 'Share', 'Camera', 'Haptics', 'SplashScreen', 'SystemBars', 'Network', 'App', 'Preferences']) assert.ok(n.includes(`'${p}'`), p);
});

test('روابط almizan:// تفتح صفحات معروفة فقط', () => {
  const root = 'https://localhost/';
  assert.equal(routeLink('almizan://selftest', root), 'https://localhost/app-selftest.html');
  assert.equal(routeLink('almizan://open/studio', root), 'https://localhost/studio.html');
  assert.equal(routeLink('almizan://open/admin', root), null); assert.equal(routeLink('https://evil.example/x', root), null);
  assert.equal(routeLink('almizan://open/../../etc', root), null); assert.ok(LINK_PAGES.includes('final'));
});

test('الإعداد الأصلي: Capacitor 8، الهوية، الأذونات بنصوص عربية، بيان الخصوصية، ولا أسرار', () => {
  const pkg = JSON.parse(read('mobile/package.json')), cfg = JSON.parse(read('mobile/capacitor.config.json'));
  for (const d of ['@capacitor/core', '@capacitor/android', '@capacitor/ios']) assert.match(pkg.dependencies[d], /^\^8\./, d);
  assert.equal(cfg.webDir, '../dist/app'); assert.equal(cfg.appName, 'الميزان الهندسي'); assert.equal(cfg.server.androidScheme, 'https');
  assert.equal(cfg.server.url, undefined, 'لا تحميل للموقع من الإنترنت: الواجهة داخل التطبيق');
  const conf = read('mobile/scripts/configure-native.mjs');
  for (const k of ['NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription', 'UIFileSharingEnabled', 'ITSAppUsesNonExemptEncryption', 'CFBundleURLSchemes', 'targetSdkVersion']) assert.ok(conf.includes(k), k);
  assert.match(conf, /System\.getenv\("ANDROID_KEYSTORE_PATH"\)/, 'التوقيع من البيئة فقط');
  const pi = read('mobile/native/ios/PrivacyInfo.xcprivacy');
  assert.match(pi, /<key>NSPrivacyTracking<\/key>\s*<false\/>/); assert.match(pi, /CA92\.1/); assert.match(pi, /C617\.1/);
  for (const f of ['icon-only.png', 'icon-foreground.png', 'icon-background.png', 'splash.png', 'splash-dark.png']) assert.ok(existsSync('mobile/assets/' + f), f);
  const wf = read('.github/workflows/mobile.yml');
  assert.match(wf, /inputs\.testflight/); assert.doesNotMatch(wf, /upload-to-play|r0adkll\/upload-google-play|fastlane supply/, 'لا نشر في Google Play من المسار');
  for (const f of readdirSync('mobile/web')) if (/\.(m?js|html|css)$/.test(f)) assert.doesNotMatch(read('mobile/web/' + f), /sk-(?:proj-|ant-)?[a-zA-Z0-9_-]{20,}/, f);
});

test('ملفات الجهاز: المكتبة في مجلد خاص، وفحص الوجود لا يطلب ملفًا غائبًا', async () => {
  const calls = [], tree = { LIBRARY: { '': ['Caches', 'Preferences', 'projects'], projects: ['index.json', 'p1.json'] }, DATA: { '': [] } };
  let plat = 'ios';
  globalThis.Capacitor = {
    isNativePlatform: () => true, getPlatform: () => plat,
    Plugins: { Filesystem: {
      readdir: async ({ path, directory }) => { calls.push(['readdir', directory, path]); const l = tree[directory]?.[path]; if (!l) throw new Error('missing dir'); return { files: l.map(name => ({ name })) }; },
      readFile: async ({ path, directory }) => { calls.push(['readFile', directory, path]); throw new Error('should not read'); },
    } },
  };
  try {
    const N = await import('../mobile/web/native.mjs');
    assert.equal(N.privateDir(), 'LIBRARY', 'iOS: Library لا Documents (لا تظهر المكتبة في «الملفات»)');
    assert.equal(await N.exists('projects/index.json'), true);
    assert.equal(await N.exists('projects/none.json'), false);
    assert.equal(await N.exists('mizan-ci.json'), false);
    plat = 'android';
    assert.equal(N.privateDir(), 'DATA');
    assert.equal(await N.exists('projects/index.json'), false, 'مجلد غائب: لا قراءة ولا خطأ');
    assert.ok(!calls.some(c => c[0] === 'readFile'), 'لا readFile لملف غائب');
    assert.ok(!calls.some(c => c[0] === 'readdir' && c[1] === 'DATA' && c[2] === 'projects'), 'لا يُطلب مجلد غائب');
  } finally { delete globalThis.Capacitor; }
  const shell = read('mobile/web/app-shell.mjs'), home = read('mobile/web/app-home.mjs');
  assert.match(home, /N\.exists\('projects\/index\.json'\)/, 'مكتبة المشاريع تفحص الوجود قبل القراءة');
  assert.match(shell, /const CI_FILE = 'mizan-ci\.json'/);
  assert.match(shell, /routeLink\(/, 'ملف الفحص الآلي يمر بالقائمة البيضاء نفسها');
  assert.match(shell, /N\.removeFile\(CI_FILE\)/, 'ملف الفحص الآلي يُحذف بعد استعماله');
  assert.match(shell, /cfg\.tour\.map\(String\)\.filter\(p => LINK_PAGES\.includes\(p\)\)/, 'جولة الفحص لا تفتح إلا صفحات القائمة البيضاء');
  assert.match(shell, /console\.log\('MZ_TOUR ' \+ JSON\.stringify/, 'الجولة تكتب مقاسات العرض لكل صفحة');
});
