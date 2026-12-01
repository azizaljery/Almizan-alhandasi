// OC4: مسار narrowHub الاحتياطي (عرض بناء 8.6–10.8 م). لا يغيّر D1 الأصلي ولا شيئًا يُحلّ اليوم؛ يُنتج فقط حين يكون العرض كافيًا ومعايير الجودة تمرّ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildBrief } from '../dist/shara/brief-engine.mjs';
import { generateVillaDesigns, clearVillaPools, checkDoc, NARROW_HUB } from '../dist/villa-layout.mjs';
import { reviewDesign } from '../dist/design-review.mjs';
const c = JSON.parse(readFileSync(new URL('./fixtures/qa-cases.json', import.meta.url), 'utf8')).cases.find(x => x.id === 'n12.5x25-f1-b3'), b = buildBrief(c.text, { land: c.land });
const req = { ...b.requirements, tweaks: { ...b.requirements.tweaks, engine: 'legacy' } };
const gen = sides => { clearVillaPools(); const land = sides ? { ...c.land, setbackScenario: { mode: 'EXPLORATORY', sides } } : c.land; try { return { r: generateVillaDesigns({ land, counts: b.counts, requirements: req, keep: 3 }) }; } catch (e) { return { e }; } };
test('حدود الصالة لا تنزل عن الحد الإرشادي 3.2 م ولا الجناح عن 3.4 م', () => { assert.ok(Math.min(...NARROW_HUB.hubs) >= 3.2); assert.ok(NARROW_HUB.wing >= 3.4); });
test('الأرض الأصلية (ارتدادات المحرك) تبقى بلا حل: لا تُخفَّف جودة ولا حدود', () => { assert.ok(['VILLA_NO_FIT', 'VILLA_BUILD_FAILED'].includes(gen(null).e?.code)); });
test('عرض لا يكفي (10.25 م) لا يُنتج شيئًا', () => { assert.ok(gen({ w: 0, e: 2.25, s: 3 }).e); });
test('عرض 10.75 م (مختبر استكشافي): تصميم يحقق كل البنود الإلزامية الأصلية دون فشل', () => {
  const { r, e } = gen({ w: 0, e: 1.75, s: 3 }); assert.ok(!e && r.designs.length >= 1);
  for (const d of r.designs) { assert.equal(checkDoc(d.doc).ok, true); const f = reviewDesign(d.doc, { land: c.land, requirements: req, entry: 's' }).findings; const mand = f.filter(x => x.severity === 'mandatory'); assert.ok(!mand.some(x => x.state === 'violated' || x.state === 'fail'), JSON.stringify(mand.filter(x => x.state === 'violated').map(x => x.id))); assert.equal(f.find(x => x.id === 'request:C-bed')?.state, 'verified'); }
});
test('الإعداد الافتراضي لا يتأثر: أرض واسعة تُحل بالمسار المعتاد', () => { clearVillaPools(); const land = { width: 15, length: 25, floors: 1, streets: ['s'], entries: ['s'] }, bb = buildBrief('3 غرف نوم ومجلس رجال ومطبخ وصالة', { land }); const r = generateVillaDesigns({ land, counts: bb.counts, requirements: { ...bb.requirements, tweaks: { engine: 'legacy' } }, keep: 3 }); assert.ok(r.designs.length >= 1); assert.ok(r.designs.every(d => !d.narrowHub)); });
