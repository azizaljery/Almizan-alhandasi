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
  assert.ok(report.notes.some(n => /تحويل أولي/.test(n)), 'التقرير يعلن أنه أولي');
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
