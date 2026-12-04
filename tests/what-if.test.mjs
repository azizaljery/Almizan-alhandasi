import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { serialize } from '../dist/draw/doc.mjs';
import { analyzeDoc } from '../dist/draw/digest.mjs';
import { runScenario, approveScenario, discardScenario, keepScenario, quickScenarios, economyDelta } from '../dist/what-if.mjs';
import { ensureMemory, originalIntact, memoryView, recordDecision } from '../dist/home-memory.mjs';
import { lockParts } from '../dist/design-lock-edit.mjs';
import { explainScenario } from '../dist/architect-critic.mjs';

const land = { width: 20, length: 30, floors: 1, streets: ['s'], entries: ['s'] };
const gen = generateVillaDesigns({ land, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 1 });
const doc = gen.designs[0].doc;
const fresh = () => ({ input: { land, requirements: {} }, designs: [{ doc: serialize(doc) }], current: 0, locks: [] });
const rooms = analyzeDoc(doc).levels[0].rooms.filter(r => !r.unlabelled), byType = t => rooms.find(r => r.type === t);

test('ماذا لو: توسعة الصالة تُقاس على نسخة معزولة ولا تمس الجلسة', () => {
  const s = fresh(), before = JSON.stringify(s);
  const sc = runScenario(s, quickScenarios(doc).find(q => q.op === 'enlarge'));
  assert.equal(JSON.stringify(s), before, 'الجلسة لم تتغير');
  assert.ok(['ready', 'needsApproval', 'rejected'].includes(sc.status));
  assert.ok(sc.area.after > sc.area.before, 'المساحة زادت');
  assert.ok(sc.review && !sc.review.error && Array.isArray(sc.review.harmed));
  assert.ok(Number.isFinite(sc.score.before) && Number.isFinite(sc.score.after));
});
test('ماذا لو: التكلفة بلا أسعار «غير معروفة» ومع أسعار موثقة تُحسب للبنود المسعرة فقط', () => {
  const sc = runScenario(fresh(), { op: 'enlarge', target: byType('kitchen').id, gain: 3 });
  assert.equal(economyDelta(sc.before, sc.after, {}).cost.status, 'unknown');
  const e = economyDelta(sc.before, sc.after, { rooms: 100 });
  assert.equal(e.cost.status, 'documented'); assert.equal(e.cost.priced, 1);
});
test('ماذا لو: لا اعتماد دون قرار صريح، والأصل يبقى محفوظًا بعد الاعتماد', () => {
  let s = fresh(); const sc = runScenario(s, { op: 'enlarge', target: byType('living').id, gain: 3 });
  assert.throws(() => approveScenario(s, sc), /صريح/);
  if (sc.status === 'rejected') return;
  s = approveScenario(keepScenario(s, sc), sc, { confirm: true, acceptLocked: true });
  assert.equal(s.designs.length, 2); assert.equal(s.current, 1);
  assert.equal(s.memory.original.doc, serialize(doc)); assert.equal(originalIntact(s), true);
  const v = memoryView(s); assert.ok(v.decisions.some(d => d.kind === 'scenario-approved'));
});
test('ماذا لو: المرفوض (تراجع إلزامي) لا يُعتمد حتى بقرار', () => {
  const sc = runScenario(fresh(), { op: 'split', target: byType('majlis').id });
  if (sc.status !== 'rejected') return; // يعتمد على الهندسة؛ المهم ألا يُعتمد المرفوض
  assert.throws(() => approveScenario(fresh(), sc, { confirm: true, acceptLocked: true }), /إلزاميًا/);
});
test('ماذا لو: الدمج والوصل والفصل والتقسيم تعمل أو تشرح سبب التعذر', () => {
  const s = fresh();
  for (const spec of [{ op: 'merge', a: byType('kitchen').id, b: byType('dining').id }, { op: 'connect', a: byType('kitchen').id, b: byType('dining').id }, { op: 'disconnect', a: byType('living').id, b: byType('kitchen').id }, { op: 'split', target: byType('majlis').id }, { op: 'shrink', target: rooms.find(r => r.type === 'bedroom').id, gain: 2 }]) {
    const sc = runScenario(s, spec);
    assert.ok(sc.status !== 'failed' || (sc.reason && sc.reason.length > 5), spec.op);
  }
});
test('ماذا لو: سيناريو يمس جزءًا معتمدًا يحتاج موافقة صريحة على ذلك', () => {
  const liv = byType('living'), nb = byType('dining') || byType('kitchen');
  let s = lockParts(fresh(), rooms.filter(r => r.id !== liv.id).map(r => r.id));
  const sc = runScenario(s, { op: 'enlarge', target: liv.id, gain: 3 });
  if (sc.status !== 'needsApproval') return; void nb;
  assert.throws(() => approveScenario(s, sc, { confirm: true }), /اعتمدته/);
});
test('ذاكرة المنزل: الأصل يُحفظ مرة واحدة، والسجل يرفض نوعًا مجهولًا، والاستبعاد يُسجَّل', () => {
  let s = ensureMemory(fresh()); const first = s.memory.original.at;
  s = ensureMemory(s); assert.equal(s.memory.original.at, first);
  assert.throws(() => recordDecision(s, { kind: 'x' }), /غير معروف/);
  const sc = runScenario(s, { op: 'enlarge', target: byType('kitchen').id, gain: 2 });
  s = discardScenario(s, sc); assert.equal(s.memory.scenarios.at(-1).status, 'discarded');
  assert.equal(s.designs.length, 1);
});

test('ماذا لو (إغلاق AX): المتقادم لا يُعتمد، والمغلق لا يُعاد، والدليل المختفي ليس إصلاحًا، والنقل يعمل', async () => {
  const { reviewDelta, mandatoryDelta } = await import('../dist/what-if.mjs');
  let s = fresh(); const sc = runScenario(s, { op: 'enlarge', target: byType('kitchen').id, gain: 2 });
  if (sc.status !== 'rejected') {
    const stale = { ...s, locks: [{ key: 'x', name: 'x', ids: [] }] };
    assert.throws(() => approveScenario(stale, sc, { confirm: true, acceptLocked: true }), /أعد تجربة/);
    const tampered = { ...sc, after: { ...sc.after, walls: sc.after.walls.slice(1) } };
    assert.throws(() => approveScenario(s, tampered, { confirm: true, acceptLocked: true }), /تغيّرت نسخة/);
    s = approveScenario(s, sc, { confirm: true, acceptLocked: true });
    assert.throws(() => approveScenario(s, sc, { confirm: true, acceptLocked: true }), /أعد تجربة|أُغلق/);
  }
  const d = reviewDelta({ findings: [{ id: 'a', state: 'violated', title: 't' }] }, { findings: [] });
  assert.equal(d.fixed.length, 0); assert.equal(d.review.length, 1);
  const h = mandatoryDelta([{ id: 'm', severity: 'mandatory', state: 'verified', title: 'x' }], [{ id: 'm', severity: 'mandatory', state: 'unverified', title: 'x' }]);
  assert.equal(h.issues[0].reason, 'VERIFICATION_LOST');
  assert.equal(mandatoryDelta([{ id: 'm', severity: 'mandatory', state: 'verified' }], []).issues[0].reason, 'EVIDENCE_REMOVED');
  const wid = analyzeDoc(doc).levels[0].rooms.find(r => r.type === 'kitchen').edges.find(e => e.space && e.wallIds?.length).wallIds[0];
  const mv = runScenario(fresh(), { op: 'move', wall: wid, offset: .3 });
  assert.ok(mv.status !== 'failed' || /الإزاحة/.test(mv.reason));
});

test('شرعاء → ماذا لو: فهم محدود للطلب الموضعي، والغامض يُسأل عنه، وغير الموضعي يعود لشرعاء', async () => {
  const { parseEditRequest } = await import('../dist/what-if.mjs');
  const R = [{ id: 'k', name: 'المطبخ' }, { id: 'd', name: 'صالة الطعام' }, { id: 'b2', name: 'غرفة نوم 2' }, { id: 'b3', name: 'غرفة نوم 3' }];
  assert.deepEqual(parseEditRequest('وسّع المطبخ ٣ م²', R), { status: 'PREVIEW', spec: { op: 'enlarge', target: 'k', gain: 3 } });
  assert.deepEqual(parseEditRequest('صغر غرفة نوم 2 بمقدار 1.5 م2', R).spec, { op: 'shrink', target: 'b2', gain: 1.5 });
  assert.deepEqual(parseEditRequest('ادمج المطبخ مع صالة الطعام', R).spec, { op: 'merge', a: 'k', b: 'd' });
  assert.deepEqual(parseEditRequest('افتح باب بين المطبخ وصالة الطعام', R).spec, { op: 'connect', a: 'k', b: 'd' });
  assert.match(parseEditRequest('وسع غرفة نوم 2', R).why, /كم مترًا/);
  assert.equal(parseEditRequest('صغر غرفة نوم 3 م2', R).status, 'NEEDS_CLARIFICATION');
  assert.equal(parseEditRequest('وسع غرفة نوم 4 م²', R)?.status, 'NEEDS_CLARIFICATION');
  assert.equal(parseEditRequest('أريد تصميمًا أفخم', R), null);
});
test('ماذا لو: فقد دليل علاقة يُرفض من أول معاينة ولا يظهر «جاهز للاعتماد»', () => {
  const sc = runScenario(fresh(), { op: 'merge', a: byType('dining').id, b: byType('kitchen').id });
  assert.ok(sc.guardian?.lost?.length > 0, 'الدمج يفقد قياس علاقات');
  assert.equal(sc.status, 'rejected');
  const { lines } = explainScenario(sc);
  assert.equal(
    lines[0],
    `فُقد قياس ${sc.guardian.lost.length} علاقة، ولا اعتماد دون دليلها.`,
  );
  assert.doesNotMatch(lines.join('\n'), /يكسر شرطًا إلزاميًا/);
  assert.match(sc.reasons[0], /فُقد قياس/);
  assert.throws(() => approveScenario(fresh(), sc, { confirm: true, acceptTradeoffs: true, acceptLocked: true }), e => e.code === 'LOST' || /يُفقد دليله|فُقد/.test(e.message));
});
