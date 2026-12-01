import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { reviewDoc } from '../dist/draw/review.mjs';

test('لا يخرج أول تصميم بباب يعترض مسارَه مرحاض (15×25، 3 غرف، مجلس)', () => {
  const out = generateVillaDesigns({ land: { width: 15, length: 25, floors: 1, streets: ['s'], entries: ['s'] }, counts: { bedrooms: 3, majlis: 1, baths: 3, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 5 });
  for (const d of out.designs) assert.equal(reviewDoc(d.doc).filter(i => i.code === 'SWING_BLOCKED').length, 0);
});
