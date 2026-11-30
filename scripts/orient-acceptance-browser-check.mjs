import fs from 'node:fs';
// Runs in a fresh process so PLAYWRIGHT_BROWSERS_PATH and the compatibility
// module loader are active before Playwright resolves executable paths.
const { chromium } = await import('playwright');
const paths = [
  { mode: 'EXPLICIT_SYSTEM_EXECUTABLE', framework: 'playwright', options: { executablePath: process.env.CHROMIUM_PATH } },
  { mode: 'DEFAULT_HEADLESS_LAUNCH', framework: 'playwright', options: {} },
  { mode: 'DEFAULT_CHROMIUM_CHANNEL', framework: 'playwright', options: { channel: 'chromium' } },
  { mode: 'LEGACY_FRAMEWORK_PATH', framework: '/opt/npm-tools/node_modules/playwright/index.mjs', options: {} },
];
const results = [];
for (const entry of paths) {
  const framework = entry.framework === 'playwright' ? { chromium } : await import(entry.framework);
  const browser = await framework.chromium.launch({ headless: true,
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], ...entry.options });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent('<html lang="ar" dir="rtl"><title>Browser environment check</title><body>فحص بيئة المتصفح فقط، وليس اعتماد المنتج.</body></html>');
    results.push({ mode: entry.mode, framework: entry.framework, version: browser.version(), launch: 'PASS',
      defaultExecutablePath: framework.chromium.executablePath(),
      webgl: await page.evaluate(() => !!document.createElement('canvas').getContext('webgl')) });
    if (entry.mode === 'EXPLICIT_SYSTEM_EXECUTABLE' && process.env.ORIENT_PREFLIGHT_IMAGE) await page.screenshot({ path: process.env.ORIENT_PREFLIGHT_IMAGE });
  } finally { await browser.close(); }
}
fs.writeFileSync(process.env.ORIENT_BROWSER_REPORT, JSON.stringify({ installedPlaywright: JSON.parse(fs.readFileSync(new URL('../node_modules/playwright/package.json', import.meta.url))).version,
  systemExecutable: process.env.CHROMIUM_PATH, browserCache: process.env.PLAYWRIGHT_BROWSERS_PATH,
  legacyFrameworkAlias: '/opt/npm-tools/node_modules/playwright/index.mjs -> project node_modules/playwright/index.mjs', launches: results }, null, 2) + '\n');
console.log(JSON.stringify(results));
