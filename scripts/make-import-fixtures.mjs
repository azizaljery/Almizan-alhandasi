// يولّد ملفات اختبار استيراد «خارجية» مستقلة عن مُصدِّر الميزان: DXF بأسلوب AutoCAD (مليمتر بلا $INSUNITS، كتل أبواب INSERT،
// جدران بخطين منفصلين، أبعاد على طبقة DIM، نصوص مكررة) — بيت 10×6 م بغرفتين، قاطع بباب، ونافذة في الجدار الجنوبي.
import fs from 'node:fs';
const out = [], E = (...kv) => { for (let i = 0; i < kv.length; i += 2) out.push(String(kv[i]), String(kv[i + 1])); };
const line = (layer, x1, y1, x2, y2) => E(0, 'LINE', 8, layer, 10, x1, 20, y1, 30, 0, 11, x2, 21, y2, 31, 0);
const text = (layer, x, y, t) => E(0, 'TEXT', 8, layer, 10, x, 20, y, 30, 0, 40, 250, 1, t);
E(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 0, 'ENDSEC');
E(0, 'SECTION', 2, 'BLOCKS', 0, 'BLOCK', 8, '0', 2, 'DOOR90', 70, 0, 10, 0, 20, 0);
line('0', 0, 0, 900, 0); line('0', 0, 0, 0, 900); E(0, 'ENDBLK', 0, 'ENDSEC');
E(0, 'SECTION', 2, 'ENTITIES');
const T = 250, t = 120, W = 10000, H = 6000;
// الجدار الجنوبي بنافذة 1500 من x=6000 إلى 7500 (وجهان)
for (const y of [0, T]) { line('A-WALL', 0, y, 6000, y); line('A-WALL', 7500, y, W, y); }
for (const y of [H - T, H]) line('A-WALL', 0, y, W, y);
for (const x of [0, T]) line('A-WALL', x, 0, x, H);
for (const x of [W - T, W]) line('A-WALL', x, 0, x, H);
// قاطع عند x=5000 (120 مم) بباب 900 من y=2000 إلى 2900
for (const x of [5000 - t / 2, 5000 + t / 2]) { line('A-WALL', x, T, x, 2000); line('A-WALL', x, 2900, x, H - T); }
E(0, 'INSERT', 8, 'A-DOOR', 2, 'DOOR90', 10, 5000, 20, 2000, 30, 0);
line('A-GLAZ', 6000, T / 2, 7500, T / 2);
line('DIM', 0, -800, W, -800); text('DIM', 5000, -1000, '10000');
text('A-ANNO', 2500, 3000, 'مجلس'); text('A-ANNO', 2500, 2600, 'مجلس'); text('A-ANNO', 7500, 3000, 'صالة'); text('A-ANNO', 7500, 2600, '22.4 m2');
E(0, 'ENDSEC', 0, 'EOF');
fs.writeFileSync(new URL('../tests/fixtures/import/external-autocad-mm.dxf', import.meta.url), out.join('\r\n') + '\r\n');
console.log('ok');
