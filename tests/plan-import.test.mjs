import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { planDxf } from '../dist/draw/dxf-pro.mjs';
import { analyzeDoc } from '../dist/draw/digest.mjs';
import { readDxf, linesToDoc, segmentsToWalls, pdfSegments } from '../dist/draw/plan-import.mjs';

const area = d => analyzeDoc(d).levels[0].rooms.reduce((s, r) => s + r.area, 0);
test('استيراد DXF مُصدَّر: الجدران والمساحة قريبة من الأصل، وفتحات وتسميات مستنتجة', () => {
  const doc = generateVillaDesigns({ land: { width: 20, length: 30, floors: 1, streets: ['s'], entries: ['s'] }, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 1 }).designs[0].doc;
  const dx = planDxf(doc), { doc: d2, report } = linesToDoc(readDxf(dx.text || dx.dxf));
  assert.ok(Math.abs(d2.walls.length - doc.walls.length) <= doc.walls.length * .2, 'عدد الجدران');
  assert.ok(Math.abs(area(d2) - area(doc)) / area(doc) < .05, 'المساحة الصافية ضمن 5٪');
  assert.ok(report.doors > 0 && report.labels > 0);
  assert.ok(report.notes.some(n => /تحتاج مراجعة/.test(n)) && report.review === 'REVIEW_REQUIRED', 'التقرير يعلن أنه نسخة تحتاج مراجعة');
  assert.equal(new Set(analyzeDoc(d2).levels[0].rooms.flatMap(r => (r.labelIds || []).length > 1 ? [r.id] : [])).size, 0, 'تسمية واحدة لكل غرفة');
});
test('رسم بخط واحد: محاور بسماكة معلنة، ومقياس من العرض المعروف', () => {
  const L = (x1, y1, x2, y2) => `0\nLINE\n8\n0\n10\n${x1}\n20\n${y1}\n11\n${x2}\n21\n${y2}\n`;
  const dxf = `0\nSECTION\n2\nENTITIES\n${L(0, 0, 1000, 0)}${L(1000, 0, 1000, 600)}${L(1000, 600, 0, 600)}${L(0, 600, 0, 0)}${L(500, 0, 500, 600)}0\nTEXT\n8\n0\n10\n250\n20\n300\n1\nمجلس\n0\nENDSEC\n0\nEOF\n`;
  const src = readDxf(dxf); assert.equal(src.segments.length, 5); assert.equal(src.texts[0].text, 'مجلس');
  const { doc, report } = linesToDoc(src, { knownWidthM: 10 });
  assert.equal(report.mode, 'single-line'); assert.match(report.scale, /أدخلته/);
  const rooms = analyzeDoc(doc).levels[0].rooms; assert.equal(rooms.length, 2); assert.ok(rooms.some(r => r.type === 'majlis'));
  assert.ok(Math.abs(rooms.reduce((s, r) => s + r.area, 0) - 55.68) < 1, 'المساحة الصافية بعد سماكة 20 سم');
});
test('PDF متجهي: مقاطع من عمليات الرسم مع التحويل', () => {
  const OPS = { save: 1, restore: 2, transform: 3, constructPath: 4, moveTo: 5, lineTo: 6, rectangle: 7, closePath: 8, curveTo: 9, curveTo2: 10, curveTo3: 11 };
  const segs = pdfSegments({ fnArray: [3, 4], argsArray: [[2, 0, 0, 2, 0, 0], [[7, 5, 6], [0, 0, 10, 5, 1, 1, 3, 1]]] }, OPS);
  assert.equal(segs.length, 5); assert.deepEqual(segs[0].a, { x: 0, y: 0 }); assert.deepEqual(segs[1].a, { x: 20, y: 0 });
  assert.equal(segmentsToWalls([]).walls.length, 0);
});

test('PDF متجهي بصيغة pdf.js الحديثة (DrawOPS داخل constructPath): المستطيل والخط، ومسار القص يُتجاهل', () => {
  const OPS = { save: 1, restore: 2, transform: 3, constructPath: 4, stroke: 20, fill: 22, endPath: 28 };
  const rect = new Float32Array([0, 0, 0, 1, 10, 0, 1, 10, 5, 1, 0, 5, 4]), line = new Float32Array([0, 1, 1, 1, 3, 1]), clip = new Float32Array([0, 0, 0, 1, 99, 99]);
  const segs = pdfSegments({ fnArray: [3, 4, 4, 4], argsArray: [[2, 0, 0, 2, 0, 0], [20, [rect], null], [22, [line], null], [28, [clip], null]] }, OPS);
  assert.equal(segs.length, 5, 'أربعة أضلاع للمستطيل وخط واحد، بلا مسار القص');
  assert.deepEqual(segs[0].a, { x: 0, y: 0 }); assert.deepEqual(segs[0].b, { x: 20, y: 0 }); assert.deepEqual(segs[3].b, { x: 0, y: 0 });
});
test('PDF متجهي خارجي (مقياس 1:100) عبر pdf.js الفعلي: أربعة جدران خارجية وقاطع وغرفتان', async t => {
  globalThis.DOMMatrix ??= class {}; Promise.try ??= (f, ...a) => new Promise(r => r(f(...a)));
  Uint8Array.prototype.toHex ??= function () { return Array.from(this, b => b.toString(16).padStart(2, '0')).join(''); };
  Map.prototype.getOrInsertComputed ??= function (k, f) { if (!this.has(k)) this.set(k, f(k)); return this.get(k); };
  Map.prototype.getOrInsert ??= function (k, v) { if (!this.has(k)) this.set(k, v); return this.get(k); };
  WeakMap.prototype.getOrInsertComputed ??= Map.prototype.getOrInsertComputed; WeakMap.prototype.getOrInsert ??= Map.prototype.getOrInsert;
  let pdfjs; try { pdfjs = await import('../dist/vendor/pdfjs/pdf.mjs'); } catch (e) { t.skip('pdf.js لا يعمل في هذه البيئة: ' + e.message); return; }
  const { readFileSync } = await import('node:fs');
  const data = new Uint8Array(readFileSync(new URL('./fixtures/import/external-vector-1to100.pdf', import.meta.url)));
  const task = pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true, verbosity: 0 }), pdf = await task.promise;
  const ops = await (await pdf.getPage(1)).getOperatorList(); await task.destroy();
  const { doc, report } = linesToDoc({ segments: pdfSegments(ops, pdfjs.OPS), texts: [], units: null, inserts: 0 }, { title: 'pdf', knownWidthM: 10 });
  assert.equal(report.walls, 5, 'أربعة جدران خارجية وقاطع'); assert.equal(report.rooms.closed, 2);
  assert.equal(report.review, 'REVIEW_REQUIRED');
  assert.equal(analyzeDoc(doc).levels[0].rooms.length, 2);
});
test('DXF خارجي بأسلوب AutoCAD (مم بلا وحدة، كتل INSERT، نصوص مكررة، أبعاد): الطوبولوجيا الفعلية لا المساحة فقط', async () => {
  const fs = await import('node:fs');
  const src = readDxf(fs.readFileSync(new URL('./fixtures/import/external-autocad-mm.dxf', import.meta.url), 'utf8'));
  assert.equal(src.units, null); assert.equal(src.inserts, 1);
  const { doc, report } = linesToDoc(src);
  assert.match(report.scale, /مليمتر/);
  assert.equal(doc.walls.length, 5, 'أربعة خارجية وقاطع');
  const ext = doc.walls.filter(w => w.t === .25), part = doc.walls.find(w => w.t === .12);
  assert.equal(ext.length, 4); assert.ok(part && Math.abs(part.a.x - 5) < 1e-6 && Math.abs(part.b.x - 5) < 1e-6, 'القاطع على x=5 بالضبط');
  for (const w of ext) for (const p of [w.a, w.b]) assert.ok([.125, 9.875].includes(+p.x.toFixed(3)) && [.125, 5.875].includes(+p.y.toFixed(3)), 'زوايا على المحاور');
  const door = doc.openings.find(o => o.kind === 'door'), win = doc.openings.find(o => o.kind === 'window');
  assert.ok(door && door.wall === part.id && Math.abs(door.w - .9) < .01, 'الباب في القاطع من كتلة A-DOOR');
  assert.ok(win && Math.abs(win.w - 1.5) < .01 && ext.some(w => w.id === win.wall), 'النافذة في الجدار الخارجي من طبقة A-GLAZ');
  assert.equal(report.guessedOpenings, 0, 'لا تقدير: الطبقات حددت النوع');
  const rooms = analyzeDoc(doc).levels[0].rooms;
  assert.equal(rooms.length, 2); assert.deepEqual(rooms.map(r => r.type).sort(), ['living', 'majlis']);
  for (const r of rooms) assert.ok(Math.abs(r.area - 4.69 * 5.5) < .05, 'صافي كل غرفة 4.69×5.5');
  assert.equal(doc.labels.filter(l => l.name === 'مجلس').length, 1, 'النص المكرر لا يكرر التسمية');
});

test('مقارنة بمرجع هندسي صحيح: الجدران والفتحات ومضيفها والغرف تُقاس صحيحًا/مفقودًا/زائفًا', async () => {
  const { compareToReference } = await import('../dist/draw/plan-import.mjs');
  const designs = generateVillaDesigns({ land: { width: 20, length: 30, floors: 1, streets: ['s'], entries: ['s'] }, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 2 }).designs;
  for (const d of designs) {
    const dx = planDxf(d.doc), { doc, report } = linesToDoc(readDxf(dx.text || dx.dxf)), c = compareToReference(doc, d.doc);
    assert.ok(c.walls.recall >= .8 && c.walls.falsePositive <= 2, 'الجدران ' + JSON.stringify(c.walls));
    assert.ok(c.openings.recall >= .6 && c.openings.hostOnMatchedWall >= .8, 'الفتحات ' + JSON.stringify(c.openings));
    for (const o of report.elements.openings) { assert.ok(doc.walls.some(w => w.id === o.wall)); assert.ok(['high', 'medium'].includes(o.confidence)); assert.ok(o.evidence.length > 0, 'كل فتحة بدليل'); }
    assert.equal(report.review, 'REVIEW_REQUIRED');
  }
});
