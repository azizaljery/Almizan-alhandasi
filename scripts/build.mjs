import { checkBrowserImports } from './check-browser-imports.mjs';
// Compile the separate Sites archive Worker and verify the authored public assets.
import { readFileSync, readdirSync, existsSync, mkdirSync, rmSync, cpSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const manifest = JSON.parse(readFileSync('.openai/hosting.json', 'utf8'));
// PDF rendering is self-hosted: uploaded drawings never go to a public converter.
mkdirSync('dist/vendor/pdfjs', { recursive: true });
for (const name of ['pdf.mjs', 'pdf.worker.mjs']) cpSync('node_modules/pdfjs-dist/build/' + name, 'dist/vendor/pdfjs/' + name);
cpSync('node_modules/pdfjs-dist/standard_fonts', 'dist/vendor/pdfjs/standard_fonts', { recursive: true });
cpSync('node_modules/pdfjs-dist/cmaps', 'dist/vendor/pdfjs/cmaps', { recursive: true });
cpSync('node_modules/pdfjs-dist/LICENSE', 'dist/vendor/pdfjs/LICENSE');
assert.equal(manifest.static, undefined, 'Archive API requires a Worker deployment, not a static-only Site');
assert.equal(manifest.d1, 'DB');
assert.ok(readdirSync('drizzle').some(file => file.endsWith('.sql')), 'D1 schema migration must ship with the source');
const html = readFileSync('dist/index.html', 'utf8');
assert.ok(html.includes('<html lang="ar" dir="rtl">'));
for (const [, name] of html.matchAll(/(?:src|href)="\.\/([^"#]+)"/g)) assert.ok(existsSync('dist/' + name), name);
const files = readdirSync('dist');
for (const file of readdirSync('vendor/claude-planner/src')) {
  assert.deepEqual(readFileSync('dist/claude/' + file), readFileSync('vendor/claude-planner/src/' + file), 'Claude source drift: ' + file);
  execFileSync(process.execPath, ['--check', 'dist/claude/' + file]);
}
for (const file of files.filter(name => /\.(mjs|js)$/.test(name))) {
  execFileSync(process.execPath, ['--check', 'dist/' + file]);
  const source = readFileSync('dist/' + file, 'utf8');
  for (const [, name] of source.matchAll(/(?:from\s*|new URL\()'\.\/([^']+)'/g)) assert.ok(existsSync('dist/' + name), file + ' -> ' + name);
  assert.ok(!/sk-(?:proj-)?[a-zA-Z0-9_-]{20,}/.test(source), 'Secret-like value in public asset');
}
const assistant = readFileSync('dist/assistant.mjs', 'utf8');
assert.match(assistant, /export const AI_ENABLED = true/);
assert.match(assistant, /X-Mizan-Access-Code/);
assert.ok(!assistant.includes('OPENAI_API_KEY') && !assistant.includes('ANTHROPIC_API_KEY'), 'Provider key must never be referenced by the browser client');
// Keep authored assets in dist/ while packaging only public files in dist/client.
// Server code and deployment metadata must never be served as browser assets.
if (existsSync('dist/client')) rmSync('dist/client', { recursive: true, force: true });
mkdirSync('dist/client', { recursive: true });
for (const entry of readdirSync('dist', { withFileTypes: true })) {
  if (['client', 'server', '.openai', 'app'].includes(entry.name) || entry.name.startsWith('.')) continue; // dist/app: نسخة التطبيق تُبنى من client (scripts/build-app.mjs)، لا تُنشر على الموقع
  cpSync(`dist/${entry.name}`, `dist/client/${entry.name}`, { recursive: true });
}
// رقم الإصدار المنشور: يسمح بالتحقق من أن ما يعمل على الموقع هو نفس هذا الالتزام فعلًا.
let commit = 'unknown';
try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}
writeFileSync('dist/client/version.json', JSON.stringify({ commit, builtAt: new Date().toISOString() }, null, 2));
// لقطة «التطوير والجودة» للإدارة: من ملفات المستودع فقط. /admin/* يمر بالوركر أولًا ويرجع 404 للعموم،
// فلا تُقرأ إلا عبر /api/admin/quality بجلسة المالك.
{
  const { qualitySnapshot } = await import('./admin-quality.mjs');
  mkdirSync('dist/client/admin', { recursive: true });
  writeFileSync('dist/client/admin/quality.json', JSON.stringify(await qualitySnapshot()));
}
if (existsSync('dist/server')) rmSync('dist/server', { recursive: true, force: true });
mkdirSync('dist/server', { recursive: true });
await build({
  entryPoints: ['worker/site-archive.mjs'],
  outfile: 'dist/server/index.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  sourcemap: false,
  minify: false,
});
execFileSync(process.execPath, ['--check', 'dist/server/index.js']);
const server = readFileSync('dist/server/index.js', 'utf8');
assert.ok(!/sk-(?:proj-)?[a-zA-Z0-9_-]{20,}/.test(server), 'Secret-like value in archive Worker');
assert.ok(server.includes('oai-authenticated-user-id'), 'Archive Worker must use the Sites forwarded stable user ID');
assert.ok(!server.includes('identity_contract_unverified'), 'Archive Worker must not retain a local-only identity gate after official Sites auth wiring');
console.log('Arabic app, browser imports, D1 migration and separately bundled archive Worker verified.');

for (const entry of ['dist/app.mjs', 'dist/home.mjs', 'dist/design.mjs', 'dist/view3d.mjs', 'dist/final.mjs', 'dist/client-tools/app.mjs', 'dist/delivery-verify.mjs', 'dist/facade-j/facade-realism/photo/pipeline.mjs']) {
  console.log(`Browser import graph verified: ${entry} — ${checkBrowserImports(entry)} modules.`);
}
await import('./bundle-client.mjs');
