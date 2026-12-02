// ملاحظة: المخرجات في جذر dist/client لا في مجلد فرعي، لأن new URL('./x', import.meta.url) يجب أن يُحلّ نسبةً إلى الجذر.
// تجميع كود المتصفح المنشور (dist/client فقط): يقلّل ~200 طلب وسلسلة استيراد بعمق ~20 إلى حزم قليلة.
// المصدر في dist/ يبقى كما هو (الاختبارات والعمال والاستيراد الديناميكي غير الحرفي تعمل عليه).
// كل نصوص الصفحات تُجمَّع في استدعاء واحد مع splitting، فالوحدة المشتركة بين نصّين في الصفحة نفسها نسخة واحدة.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { build } from 'esbuild';
const ROOT = 'dist/client';
const pages = readdirSync(ROOT).filter(f => f.endsWith('.html'));
const entries = new Set();
// النصوص المضمّنة (<script type="module">…) تُستخرج لملفات كي تشارك الحزم نفسها ولا تسحب الشجرة غير المجمّعة.
for (const p of pages) {
  let n = 0;
  const h = readFileSync(`${ROOT}/${p}`, 'utf8').replace(/<script type="module">([\s\S]*?)<\/script>/g, (m, code) => {
    const name = `inline-${p.replace('.html', '')}-${++n}.mjs`; writeFileSync(`${ROOT}/${name}`, code);
    return `<script type="module" src="./${name}"></script>`;
  });
  writeFileSync(`${ROOT}/${p}`, h);
}
for (const p of pages) for (const [, src] of readFileSync(`${ROOT}/${p}`, 'utf8').matchAll(/<script[^>]*type="module"[^>]*src="\.\/([^"]+\.mjs)"/g)) entries.add(src);
const res = await build({
  entryPoints: [...entries].map(e => `${ROOT}/${e}`), outdir: ROOT, outbase: ROOT, bundle: true, splitting: true, format: 'esm',
  target: 'es2022', minify: true, entryNames: 'b-[name]-[hash]', chunkNames: 'c-[hash]', metafile: true, write: true, logLevel: 'warning',
  // three تُحمَّل كسولًا من رابط محسوب وقت التشغيل؛ لا تُدرج في الحزم.
  external: ['*/vendor/three.module.js'],
});
const map = {};
for (const [out, m] of Object.entries(res.metafile.outputs)) if (m.entryPoint) map[m.entryPoint.replace(`${ROOT}/`, '')] = out.replace(`${ROOT}/`, '');
for (const p of pages) {
  let h = readFileSync(`${ROOT}/${p}`, 'utf8');
  h = h.replace(/(<script[^>]*type="module"[^>]*src=")\.\/([^"]+\.mjs)"/g, (m, a, s) => map[s] ? `${a}./${map[s]}"` : m);
  writeFileSync(`${ROOT}/${p}`, h);
}
writeFileSync(`${ROOT}/_headers`, '/b-*\n  Cache-Control: public, max-age=31536000, immutable\n/c-*\n  Cache-Control: public, max-age=31536000, immutable\n/vendor/*\n  Cache-Control: public, max-age=604800\n/assets/*\n  Cache-Control: public, max-age=604800\n/*.html\n  Cache-Control: no-cache\n');
console.log(`Client bundled: ${entries.size} entries -> ${Object.keys(res.metafile.outputs).length} files.`);
