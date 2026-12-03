import test from 'node:test';
import assert from 'node:assert/strict';
import { guardRelations, measureRelations } from '../dist/relationship-guardian.mjs';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';

const R = (id, value, o = {}) => ({ id, label: id, value, unit: o.unit || 'm', dir: o.dir || 'min', tol: o.tol ?? .5 });
test('الحارس: تحسن علاقة لا يعوّض تراجع أخرى، وفقد القياس يمنع', () => {
  const g = guardRelations([R('food', 15), R('family-kitchen', 5)], [R('food', 3), R('family-kitchen', 9)]);
  assert.equal(g.verdict, 'BLOCK'); assert.deepEqual(g.regressed.map(r => r.id), ['family-kitchen']); assert.deepEqual(g.improved.map(r => r.id), ['food']);
  assert.equal(guardRelations([R('guest-dining', 7)], [R('guest-dining', null)]).verdict, 'BLOCK');
  assert.equal(guardRelations([R('a', 5)], [R('a', 5.3)]).verdict, 'UNCHANGED', 'داخل الهامش');
  assert.equal(guardRelations([R('ok', 1, { dir: 'max', tol: 0 })], [R('ok', 0, { dir: 'max', tol: 0 })]).verdict, 'BLOCK');
});
test('الحارس: يقيس العلاقات الأصلية لتصميم حقيقي (مسارات، خدمة، ضيف↔طعام، ملاحظات المسقط)', () => {
  const doc = generateVillaDesigns({ land: { width: 20, length: 30, floors: 1, streets: ['s'], entries: ['s'] }, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 1 }).designs[0].doc;
  const rel = measureRelations(doc), ids = rel.map(r => r.id).join(' ');
  for (const k of ['path:guest-majlis', 'path:food', 'saudi:kitchen-dining', 'guest-dining-ok', 'review:NO_WINDOW']) assert.match(ids, new RegExp(k));
  assert.equal(guardRelations(rel, measureRelations(doc)).verdict, 'UNCHANGED', 'المستند نفسه لا يتغير');
});
