import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { applyRoomChoice, furnitureFit } from '../dist/room-custom-ui.mjs';
import { serialize } from '../dist/draw/doc.mjs';

const out = generateVillaDesigns({ land: { width: 20, length: 30, floors: 1, streets: ['s'], entries: ['s'] }, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 1 });
const doc = out.designs[0].doc, majlis = doc.labels.find(l => l.type === 'majlis');

test('تخصيص غرفة: يحفظ الأرضية والطراز واللون دون مسّ الهندسة، والتلقائي يحذف الاختيار', () => {
  const geom = d => serialize({ ...d, finish: null });
  let d = applyRoomChoice(doc, majlis.id, { floor: 'marbleCream', furniture: 'najdi', paint: '#e0d4c0' });
  assert.deepEqual(d.finish.roomProducts[majlis.id], { floor: 'marbleCream', furnitureProduct: 'najdi', paint: '#e0d4c0' });
  assert.equal(geom(d), geom(doc));
  d = applyRoomChoice(d, majlis.id, { floor: null, furniture: null, paint: null });
  assert.equal(d.finish.roomProducts?.[majlis.id], undefined);
});
test('تخصيص غرفة: يرفض قيمًا غير معروفة', () => {
  assert.throws(() => applyRoomChoice(doc, majlis.id, { floor: 'x' }), /غير معروفة/);
  assert.throws(() => applyRoomChoice(doc, majlis.id, { furniture: 'x' }), /غير معروف/);
});
test('ملاءمة الأثاث: حالة وسطور من محلل الحياة اليومية', () => {
  const f = furnitureFit(doc, majlis.id); assert.ok(['verified', 'violated', 'unverified'].includes(f.state)); assert.ok(f.lines.length >= 1);
});
