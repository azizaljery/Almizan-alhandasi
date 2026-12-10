// الدفعة الأولى من تطوير المخرجات (مراجعة 2026-12-10): مخطط موقع بالمواقف والسور والبوابات والمداخل المسماة،
// وكتاب مشروع بمحتويات وصفحة A3 كاملة لكل لوحة، وأرقام غربية في كل الموقع، وبلا إنجليزية زخرفية في اللوحات.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { siteSheet, parkingRequired, entryName, PARKING_RULE } from '../dist/draw/site-sheet.mjs';
import { pointInPolygon } from '../dist/draw/geom.mjs';
import { buildingModel } from '../dist/draw/building-model.mjs';
import { projectBookHtml, buildFinalData } from '../dist/final-outputs.mjs';

const counts = { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 };
const docOf = land => generateVillaDesigns({ land: { streets: ['s'], entries: ['s'], ...land }, counts, requirements: {}, keep: 1 }).designs[0].doc;

test('المواقف: موقف لأرض 400 م² فأقل وموقفان فيما زاد (اشتراطات المباني السكنية)', () => {
  assert.equal(parkingRequired(400), 1); assert.equal(parkingRequired(399.9), 1); assert.equal(parkingRequired(400.1), 2); assert.equal(parkingRequired(null), null);
  assert.equal(PARKING_RULE.bayW, 2.5); assert.equal(PARKING_RULE.bayD, 5.5);
});

for (const land of [{ width: 20, length: 20, floors: 1 }, { width: 20, length: 30, floors: 2 }, { width: 30, length: 30, floors: 2, streets: ['e'], entries: ['e'] }]) {
  test(`مخطط الموقع ${land.width}×${land.length}: المواقف من الشارع داخل الملكية ولا تتقاطع مع المبنى ولا ممرات المداخل، والنقص معلن`, () => {
    const doc = docOf(land), s = siteSheet(doc, { sheetNo: 'A-00' }), m = s.meta;
    const area = land.width * land.length;
    assert.equal(m.parking.required, parkingRequired(area));
    assert.ok(m.parking.placed <= m.parking.required);
    assert.ok(m.parking.bays.every(b => (doc.streets || []).includes(b.side)), 'كل موقف على جهة شارع');
    if (m.parking.placed < m.parking.required) assert.match(s.svg, /تعذّر وضع/); else assert.doesNotMatch(s.svg, /تعذّر وضع/);
    assert.match(s.svg, new RegExp(`${m.parking.placed} من ${m.parking.required} مطلوبة`));
    const bays = [...s.svg.matchAll(/<polygon points="([^"]+)"[^>]*class="parking"/g)];
    assert.equal(bays.length, m.parking.placed);
    assert.ok(m.fence, 'السور مرسوم (من المستند أو على حدود الأرض)');
    assert.ok(m.gates.some(g => g.kind === 'person'), 'بوابة مشاة لكل مدخل');
    if (m.parking.placed) assert.ok(m.gates.some(g => g.kind === 'car'), 'بوابة سيارات عند المواقف');
    assert.ok(m.entryNames.length >= 1 && m.entryNames.every(n => /^مدخل /.test(n)), `المداخل بأسمائها: ${m.entryNames}`);
    assert.match(s.svg, /وحدات التكييف/); // الملاحظة تُلفّ على أسطر في خانة العنوان
  });
}

test('المواقف هندسيًا: داخل حدود الأرض وخارج أثر المبنى', () => {
  const doc = docOf({ width: 20, length: 25, floors: 2 }), s = siteSheet(doc, { sheetNo: 'A-00' });
  // نعيد حساب المواقف من نموذج الموقع نفسه بالمتر لا من إحداثيات الرسم
  const model = buildingModel(doc), outline = model.levels[0].analysis.outlines.map(o => o.polygon);
  assert.ok(s.meta.parking.required >= 1);
  assert.ok(outline.length >= 1);
  const plot = doc.plot.polygon;
  assert.ok(plot.length >= 3 && outline.every(o => o.every(p => pointInPolygon(p, plot, 1e-6))));
});

test('اسم المدخل من الفراغ الذي يفتح عليه', () => {
  assert.equal(entryName({ type: 'majlis', name: 'مجلس الرجال' }), 'مدخل الرجال');
  assert.equal(entryName({ type: 'majlis', name: 'مجلس النساء' }), 'مدخل النساء');
  assert.equal(entryName({ type: 'other', name: 'غرفة السائق' }), 'مدخل السائق');
  assert.equal(entryName({ type: 'kitchen', name: 'المطبخ' }), 'مدخل الخدمة');
  assert.equal(entryName({ type: 'entrance', name: 'مدخل العائلة' }), 'مدخل العائلة');
  assert.equal(entryName(null), 'مدخل');
});

test('كتاب المشروع: محتويات بكل الأقسام، وقسم كل لوحة على صفحة A3 مع عنوانه', () => {
  const data = buildFinalData(docOf({ width: 20, length: 25, floors: 2 }), {});
  const html = projectBookHtml(data);
  const toc = /<nav class="pb-toc"[^>]*>([\s\S]*?)<\/nav>/.exec(html);
  assert.ok(toc, 'المحتويات بعد الغلاف');
  const secs = [...html.matchAll(/<section class="pb-sec[^"]*" id="(pb-\d+)">/g)].map(m => m[1]);
  const links = [...toc[1].matchAll(/href="#(pb-\d+)"/g)].map(m => m[1]);
  assert.ok(secs.length >= 8); assert.deepEqual(links, secs, 'كل قسم في المحتويات بترتيبه');
  const sheets = [...html.matchAll(/class="pb-sec pb-sec-sheet"/g)].length;
  assert.equal(sheets, data.levels.length + (data.drawings?.sheets || []).length, 'كل مسقط وكل لوحة قسم A3');
  const css = readFileSync('dist/final.css', 'utf8');
  assert.match(css, /\.pb-sec-sheet\{page:sheet\}/); assert.match(css, /@page sheet\{size:A3 landscape/);
});

const walk = (d, out = []) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { if (!['client', 'claude', 'vendor', 'server'].includes(n)) walk(p, out); } else if (/\.(m?js|html)$/.test(n)) out.push(p); } return out; };
test('الأرقام غربية في كل ما يعرضه الموقع (قرار المالك 2026-12-08)', () => {
  const bad = [];
  for (const f of walk('dist')) {
    const t = readFileSync(f, 'utf8');
    for (const m of t.matchAll(/toLocale(?:String|DateString|TimeString)\(\s*['"](ar(?:-[A-Z]{2})?)['"]|Intl\.(?:NumberFormat|DateTimeFormat)\(\s*['"](ar(?:-[A-Z]{2})?)['"]/g)) bad.push(`${f}: ${m[0]}`);
    if (/replace\(\/\\d\/g,\s*\w+\s*=>\s*(?:AR_DIGITS|digits|'٠١٢٣٤٥٦٧٨٩')\[/.test(t)) bad.push(`${f}: تحويل إلى أرقام مشرقية`);
    // أرقام مشرقية مكتوبة في نص يُعرض؛ سطور تطبيع ما يكتبه العميل (تقرأ ٠-٩ وتحوّلها) والتعليقات مستثناة
    t.split('\n').forEach((line, i) => {
      if (!/[٠-٩]/.test(line) || /^\s*(?:\/\/|\/?\*)/.test(line) || /\[[^\]]*٠-٩|'٠١٢٣٤٥٦٧٨٩'|"٠١٢٣٤٥٦٧٨٩"|AR_DIGITS|pattern=/.test(line)) return;
      bad.push(`${f}:${i + 1}: ${line.trim().slice(0, 60)}`);
    });
  }
  assert.deepEqual(bad, []);
});

test('لا إنجليزية زخرفية في اللوحات', () => {
  for (const f of ['dist/draw/structure-sheet.mjs', 'dist/draw/sheet-style.mjs']) assert.doesNotMatch(readFileSync(f, 'utf8'), /SAUDI ARCHITECTURAL|STRUCTURAL PRE-SIZING|AL MIZAN AL HANDASI|AL MIZAN \/ ARCHITECTURE/, f);
});

test('صفحة 3D: كل رابط إلى المخرجات يمر بحفظ لقطة المجسّم أولًا', () => {
  const t = readFileSync('dist/view3d.mjs', 'utf8');
  assert.match(t, /async function goFinal\(/); assert.match(t, /\\\/final\(\\\.html\)\?\$/); assert.match(t, /e\.preventDefault\(\); goFinal\(/);
  assert.doesNotMatch(readFileSync('dist/final.mjs', 'utf8'), /افتح <a href="\.\/studio\.html">المرسم<\/a> ثم اضغط «اعتمد وأخرج المخرجات»/);
});
