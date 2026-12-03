import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { reviewDesign } from '../dist/design-review.mjs';
import { dayInHome, DAY_ROUTES } from '../dist/design-review-ui.mjs';

test('يوم في منزلك: يجمع مسارات الضيف والأسرة والطعام من التقرير بألوانها دون تعديل المستند', () => {
  const out = generateVillaDesigns({ land: { width: 20, length: 30, floors: 1, streets: ['s'], entries: ['s'] }, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 1 });
  const doc = out.designs[0].doc, before = JSON.stringify(doc);
  const day = dayInHome(reviewDesign(doc, {}));
  assert.ok(day, 'يوجد مسار واحد على الأقل');
  assert.ok(day.location.shapes.length > 0 && day.location.shapes.every(s => s.type === 'segment' && s.color));
  const colors = new Set(DAY_ROUTES.map(r => r.color));
  assert.ok(day.location.shapes.every(s => colors.has(s.color)));
  assert.ok(day.legend.some(l => l.key === 'guest'));
  assert.equal(JSON.stringify(doc), before);
});
test('يوم في منزلك: لا شيء بلا تقرير', () => { assert.equal(dayInHome(null), null); assert.equal(dayInHome({ findings: [] }), null); });
