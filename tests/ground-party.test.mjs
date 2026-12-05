import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLand } from '../dist/home-flow.mjs';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { groundScenario, inspectSilentWall } from '../dist/project-design-quality.mjs';
import { clearanceReport, partySideOf, landForDesign, evaluatePlan, alternativesGate, glazeForDaylight, partySides } from '../dist/ground-party.mjs';
import { fitFacts } from '../dist/fit-ladder.mjs';
import { scenarioCandidates } from '../dist/what-if.mjs';
import { analyzeDoc } from '../dist/draw/digest.mjs';

const base = { width: 25, length: 50, floors: 1, streets: ['s'], entries: ['s'] };
const counts = { bedrooms: 4, majlis: 1, baths: 5, kitchens: 1, halls: 1, dining: 1 };
const land = normalizeLand({ ...base, partyWall: 'w' }).land;
const out = generateVillaDesigns({ land, counts, requirements: {}, keep: 5 });

test('الأرض تحفظ اختيار الجار: جهة صريحة، «جرّب الجانبين»، والرفض للدورين أو لجهة غير مؤهلة', () => {
  assert.deepEqual(land.setbackScenario, groundScenario(base, 'w', 4));
  assert.equal(land.partyWall, 'w');
  const auto = normalizeLand({ ...base, partyWall: 'auto' }).land;
  assert.equal(auto.partyWall, 'auto'); assert.equal(auto.setbackScenario, undefined);
  assert.throws(() => normalizeLand({ ...base, floors: 2, partyWall: 'w' }), /دورين/);
  assert.throws(() => normalizeLand({ ...base, partyWall: 'n' }), /ليست حد جار/);
  assert.throws(() => normalizeLand({ ...base, streets: ['s', 'w'], partyWall: 'w' }), /ليست حد جار/);
  assert.deepEqual(partySides({ ...base, streets: ['s', 'e'] }), ['w']);
  assert.equal(normalizeLand(base).land.setbackScenario, undefined, 'بلا اختيار: الارتدادات النظامية كما هي');
});

test('التوليد الأول: الكتلة على حد الجار بلا أي فتحة، 4 م أمامًا و≥ 2 م خلفًا، مقيسة من وجه الجدار', () => {
  assert.ok(out.designs.length >= 3);
  for (const d of out.designs) {
    const rep = clearanceReport(d.doc, land), s = inspectSilentWall(d.doc, land);
    assert.ok(rep.w.metres <= .051, `غرب ${rep.w.metres}`); assert.equal(rep.w.ok, true);
    assert.ok(Math.abs(rep.s.metres - 4) <= .051, `جنوب ${rep.s.metres}`);
    assert.ok(rep.n.metres >= 2 - .051 && rep.e.metres > 0);
    assert.equal(s.pass, true, `فتحات على الجدار الصامت: ${s.openings}`);
    assert.equal(d.partySide, 'w'); assert.equal(partySideOf(d.doc, land), 'w');
  }
});

test('«جرّب الجانبين»: الجهتان تُولَّدان وتُقارنان، وكل تصميم يحمل جهته وأرضه', () => {
  const auto = normalizeLand({ ...base, partyWall: 'auto' }).land;
  const r = generateVillaDesigns({ land: auto, counts, requirements: {}, keep: 4 });
  assert.deepEqual(r.partyCompare.map(x => x.side).sort(), ['e', 'w']);
  assert.ok(new Set(r.designs.map(d => d.partySide)).size === 2);
  for (const d of r.designs) { const L = landForDesign(auto, d); assert.equal(L.setbackScenario.silentSide, d.partySide); assert.equal(inspectSilentWall(d.doc, L).pass, true); }
});

test('العمق أمامًا ثم خلفًا بحسب جهة المدخل (المدخل الشمالي والشرقي)', () => {
  for (const e of ['n', 'e', 's', 'w']) {
    const f = fitFacts({ width: 20, length: 30, streets: [e], entries: [e] });
    assert.ok(f.depthSetbacks[0] > f.depthSetbacks[1], `${e}: ${f.depthSetbacks}`);
  }
});

test('علاج الفتحات لا يفتح الجدار الصامت أبدًا، والبوابة لا تعدّ الدليل الناقص نجاحًا', () => {
  const d = out.designs[0].doc, wallIds = inspectSilentWall(d, land).wallIds, lv = analyzeDoc(d).levels[0];
  for (const r of lv.rooms.filter(r => ['majlis', 'living', 'dining', 'master', 'bedroom'].includes(r.type))) {
    let c; try { c = scenarioCandidates(d, { op: 'glaze', target: r.id, avoidWalls: wallIds }).candidates[0]; } catch { c = null; }
    if (c) assert.equal(c.doc.openings.filter(o => wallIds.includes(o.wall)).length, 0);
  }
  const g = glazeForDaylight(d, land); assert.equal(inspectSilentWall(g.doc, land).pass, true);
  const ev = evaluatePlan(d, land);
  assert.equal(typeof ev.pass, 'boolean'); assert.ok(Array.isArray(ev.missing) && Array.isArray(ev.underReview));
  const gate = alternativesGate(out.designs, land);
  for (const a of gate.alternatives) assert.ok(a.eval.pass && a.eval.complete);
  assert.equal(gate.passed + gate.missing, gate.limit);
  if (gate.passed < gate.limit) assert.ok(gate.topReasons.length > 0, 'النقص بأسبابه');
});
