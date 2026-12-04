import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVillaDesigns, generateVillaTwoFloors } from '../dist/villa-layout.mjs';
import { serialize, parseDoc } from '../dist/draw/doc.mjs';
import { analyzeDoc } from '../dist/draw/digest.mjs';
import { reviewDoc } from '../dist/draw/review.mjs';
import { measureRelations, guardRelations, daylightOf } from '../dist/relationship-guardian.mjs';
import { runScenario } from '../dist/what-if.mjs';
import { regenerate, roomCounts, REGEN_TARGETS } from '../dist/aziz-regenerate.mjs';
import { ruleInfo } from '../dist/code-rules.mjs';
import { ROOM_TYPES } from '../dist/draw/catalog.mjs';

const IN = (w, l, floors = 1) => ({ land: { width: w, length: l, floors, streets: ['s'], entries: ['s'] }, counts: { bedrooms: floors > 1 ? 5 : 4, majlis: 1, baths: floors > 1 ? 5 : 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {} });
const R = (id, v, o = {}) => ({ id, label: id, value: v, kind: o.kind || 'metric', unit: 'm', dir: o.dir || 'min', tol: o.tol ?? .5, protected: o.protected ?? false, deps: o.deps || [] });

test('الحارس: لا معرّف مكرر، وكل تغيّر بصنفه (لا تغيير / داخل السماحية / تحسن / تراجع / مفقود / غائب / جديد / مجهول)', () => {
  assert.throws(() => guardRelations([R('a', 1), R('a', 2)], [R('a', 1)]), e => e.code === 'DUPLICATE_RELATION_ID');
  const g = guardRelations(
    [R('same', 5), R('tol', 5), R('imp', 5), R('reg', 5), R('lost', 5), R('gone', 5), R('new', null), R('unk', null), R('st', 1, { kind: 'state', dir: 'max', tol: 0, protected: true })],
    [R('same', 5), R('tol', 5.4), R('imp', 3), R('reg', 7), R('lost', null), R('new', 4), R('unk', null), R('st', 0, { kind: 'state', dir: 'max', tol: 0, protected: true })]);
  const ch = Object.fromEntries(g.rows.map(r => [r.id, r.change]));
  assert.deepEqual(ch, { same: 'UNCHANGED', tol: 'WITHIN_TOL', imp: 'IMPROVED', reg: 'REGRESSED', lost: 'LOST', gone: 'ABSENT', new: 'NEW', unk: 'UNKNOWN', st: 'REGRESSED' });
  assert.equal(g.verdict, 'BLOCK'); assert.equal(g.complete, false, 'المجهول والجديد غير المقيس قبلًا يمنعان «الاكتمال»');
  assert.deepEqual(g.protectedRegressed.map(r => r.id), ['st']); assert.deepEqual(g.tradeoffs.map(r => r.id), ['reg']);
  assert.deepEqual(g.lost.map(r => r.id).sort(), ['gone', 'lost'], 'الغائب فقد ما لم يُجِزه المستدعي');
  const loose = guardRelations([R('reg', 5), R('gone', 5, { deps: ['x'] })], [R('reg', 7)], { strict: false, absentOk: r => r.deps.includes('x') });
  assert.equal(loose.verdict, 'UNCHANGED', 'غير الصارم: تراجع مترّي مفاضلة، والغائب المُجاز معلن'); assert.equal(loose.tradeoffs.length, 1); assert.equal(loose.absent.length, 1);
});

test('الحارس على مخطط دورين: معرّفات دلالية فريدة (صالة كل دور باسمه)، وعلاقات لكل غرفة', () => {
  const d = generateVillaTwoFloors({ ...IN(20, 30, 2), keep: 1 }).designs[0].doc, rel = measureRelations(d), ids = rel.map(r => r.id);
  assert.equal(new Set(ids).size, ids.length); assert.deepEqual(rel.duplicates, []);
  assert.ok(ids.filter(x => /^saudi:hall/.test(x)).length >= 1 && ids.every(x => !/:r\d+$/.test(x)), 'لا معرّف داخلي في المفاتيح');
  const rooms = analyzeDoc(d).levels.flatMap(l => l.rooms.filter(r => !r.unlabelled && !['corridor', 'lobby', 'entrance', 'courtyard'].includes(r.type)));
  for (const check of ['reachable', 'walk']) assert.equal(ids.filter(x => x.startsWith(`room:${check}:`)).length, rooms.length, 'فحص ' + check + ' لكل غرفة');
  // الفحص غير المنطبق على نوع الغرفة لا يُنشأ (لا يُعدّ نجاحًا): النافذة للأنواع التي تلزمها، والحد الأدنى لما له حد في الكتالوج
  assert.equal(ids.filter(x => x.startsWith('room:window:')).length, rooms.filter(r => ROOM_TYPES[r.type]?.windowRequired).length);
  assert.equal(ids.filter(x => x.startsWith('room:size:')).length, rooms.filter(r => ROOM_TYPES[r.type]?.minArea || ROOM_TYPES[r.type]?.minWidth).length);
  for (const r of rel.filter(x => x.id.startsWith('room:window:'))) assert.ok(Number.isFinite(r.evidence.windows), 'النافذة مقيسة بعدّ النوافذ الخارجية لا بغياب ملاحظة');
});

test('إضاءة الصالة الداخلية عبر غرفة مجاورة (SBC 201-2007 §7.5.2.1 من نسخة ثانوية): فتحة بنصف الجدار وزجاج 8٪ من المساحتين، دون ادعاء امتثال', () => {
  const input = IN(15, 30), ds = generateVillaDesigns({ ...input, keep: 3 }).designs;
  let done = 0;
  for (let i = 0; i < ds.length && !done; i++) {
    const lv = analyzeDoc(ds[i].doc).levels[0], L = lv.rooms.find(r => r.type === 'living');
    if (!L || L.edges.some(e => e.exterior)) continue;
    for (const B of lv.rooms.filter(r => ['dining', 'kitchen'].includes(r.type) && L.edges.some(e => e.space === r.spaceId))) {
      const sc = runScenario({ input, designs: ds.map(d => ({ doc: serialize(d.doc) })), current: i, locks: [] }, { op: 'open-wall', a: L.id, b: B.id });
      if (sc.status !== 'ready') continue;
      const after = parseDoc(serialize(sc.after)), lv2 = analyzeDoc(after).levels[0], dl = daylightOf(lv2, after).get(L.id);
      assert.equal(dl.mode, 'borrowed'); assert.ok(dl.borrow.openM2 >= .5 * dl.borrow.wallM2 - 1e-6 && dl.borrow.openM2 >= Math.max(.1 * L.area, 2.33) - 1e-6 && dl.borrow.combined >= .08);
      assert.ok(reviewDoc(after).some(x => x.code === 'NO_WINDOW' && x.targetIds.includes(L.id)), 'ملاحظة «بلا نافذة» تبقى معلنة: الإضاءة مستعارة لا نافذة مباشرة');
      assert.equal(sc.guardian.protectedRegressed.length + sc.guardian.lost.length, 0);
      assert.ok(sc.guardian.improved.some(r => r.id.startsWith('room:light:')));
      const info = ruleInfo('daylight-borrowed'); assert.equal(info.compliance, false); assert.match(info.label, /نسخة ثانوية/);
      done++; break;
    }
  }
  assert.ok(done, 'جُرّبت الإضاءة المستعارة فعليًا على مخطط حقيقي');
});

test('إعادة التوليد: كل بديل مقبول يحفظ عدد الغرف والأدوار ويحقق هدفه بلا تراجع علاقة محمية؛ النقص يُشرح ولا يُختلق', () => {
  const input = IN(20, 30), ds = generateVillaDesigns({ ...input, keep: 3 }).designs;
  const i = ds.findIndex(d => REGEN_TARGETS['majlis-service'].check(d.doc) === false); assert.ok(i >= 0, 'تصميم بلا خدمة للمجلس');
  const s = { input, designs: ds.map(d => ({ doc: serialize(d.doc) })), current: i, locks: [] };
  const r = regenerate(s, { targets: ['majlis-service'], keep: 4, rounds: 1, repairUnits: 2 });
  assert.ok(r.tried > 0);
  const base = roomCounts(ds[i].doc);
  for (const a of r.accepted) {
    const d = parseDoc(a.doc), c = roomCounts(d);
    for (const t of ['bedroom', 'majlis', 'kitchen', 'dining', 'living']) assert.equal(c[t] || 0, base[t] || 0, t);
    assert.equal(a.reached['majlis-service'], true); assert.equal(REGEN_TARGETS['majlis-service'].check(d), true, 'الهدف يتحقق بإعادة القياس');
    assert.equal(a.reasons.length, 0);
  }
  for (const x of r.rejected) assert.ok(x.reasons.length, 'كل مرفوض بسببه');
  if (r.alternatives.length < 4) { assert.ok(r.infeasible); assert.equal(r.infeasible.found, r.alternatives.length); assert.ok(r.infeasible.top.length || r.infeasible.generator.length); }
  for (const a of r.needsApproval) assert.ok(a.regressions.length > 0 && a.needsApproval, 'البديل الذي يضعف علاقة محمية يحتاج موافقة صريحة ولا يُعد متوافقًا');
  assert.equal(r.engineeringApproval, false);
  // ذاكرة الاستراتيجيات: مفتاحها سياق الأرض والبرنامج والأهداف، تتراكم بالأعداد، والخطة التي لم تنجح في 6 محاولات تُقلَّص لجولة ولا تُحذف
  const ctx = Object.keys(r.memory.contexts)[0], plan = r.plans[0];
  assert.ok(r.memory.contexts[ctx].plans[plan].tried >= r.tried);
  const mem = { v: 2, contexts: { [ctx]: { plans: { [plan]: { tried: 6, ok: 0 } } } } };
  const r2 = regenerate(s, { targets: ['majlis-service'], keep: 4, rounds: 3, repairUnits: 0, memory: mem });
  assert.ok(r2.planStats[plan].deprioritized && r2.planStats[plan].rounds <= 1);
  const other = regenerate({ ...s, input: IN(25, 30) , designs: s.designs }, { targets: ['majlis-service'], keep: 4, rounds: 1, repairUnits: 0, memory: mem });
  assert.ok(!other.planStats[plan]?.deprioritized, 'ذاكرة أرض لا تُعمَّم على أرض أخرى');
});

test('هوية التصميم: إزالة الفناء أو فقد مدخل المجلس المستقل لا تُعد توافقًا، والاعتماد يحتاج موافقة صريحة', async () => {
  const { identityOf, identityChanges, adoptAlternative, docHash } = await import('../dist/aziz-regenerate.mjs');
  const input = IN(20, 30), ds = generateVillaDesigns({ ...input, keep: 3 }).designs;
  const court = ds.find(d => identityOf(d.doc).courtyard), plain = ds.find(d => !identityOf(d.doc).courtyard);
  assert.ok(court && plain);
  assert.ok(identityChanges(identityOf(court.doc), identityOf(plain.doc)).includes('أُزيل الفناء الداخلي'));
  const s = { input, designs: [{ doc: serialize(court.doc) }], current: 0, locks: [] };
  assert.throws(() => adoptAlternative(s, { doc: serialize(plain.doc), plan: 'اختبار', baseHash: docHash(s.designs[0].doc) }, { confirm: true, targets: [] }), e => ['IDENTITY', 'TRADEOFF', 'HARD', 'REJECTED', 'LOST'].includes(e.code));
  assert.throws(() => adoptAlternative(s, { doc: serialize(plain.doc) }, { confirm: false }), e => e.code === 'CONFIRM');
});

test('مراجعة الناقد المستقل: لا احتساب مزدوج لزجاج الغرفة المُعيرة، ولا استعارة لغرفة النوم، والفتحة المعاقة لا تُحسب', () => {
  const room = (id, type, area, edges) => ({ id, type, area, spaceId: 's' + id, name: id, edges, unlabelled: false });
  const A = room('A', 'living', 30, [{ space: 'sB', length: 6 }]), C = room('C', 'dining', 30, [{ space: 'sB', length: 6 }]), B = room('B', 'kitchen', 20, [{ exterior: true, length: 6 }, { space: 'sA', length: 6 }, { space: 'sC', length: 6 }]);
  const Bd = room('D', 'bedroom', 30, [{ space: 'sB', length: 6 }]);
  const arch = (x, y) => ({ kind: 'arch', w: 4, h: 2.9, p: { x: 0, y: 0 }, u: { x: 1, y: 0 }, n: { x: 0, y: 1 }, wall: { t: .2 }, sides: [{ room: x }, { room: y }] });
  const win = { window: true, w: 4, h: 1.5, sides: [{ room: B, exterior: true }] }; // 6 م² = 8.6٪ من الغرفتين (70) لكنها 7.5٪ من الثلاث (80)
  const doc = { levels: [{ id: 'L', height: 3.2 }], fixtures: [] };
  const one = daylightOf({ level: { id: 'L' }, rooms: [A, B], openings: [win, arch(A, B)] }, doc);
  assert.equal(one.get('A').mode, 'borrowed', 'غرفة واحدة تستعير: تنجح');
  const two = daylightOf({ level: { id: 'L' }, rooms: [A, B, C], openings: [win, arch(A, B), arch(C, B)] }, doc);
  assert.equal(two.get('A').pass, false); assert.equal(two.get('C').pass, false, 'الزجاج نفسه لا يُحسب لغرفتين: 6 م² < 8٪ من 80 م²');
  const bed = daylightOf({ level: { id: 'L' }, rooms: [Bd, B], openings: [win, arch(Bd, B)] }, doc);
  assert.equal(bed.get('D').pass, false, 'غرفة النوم لا تُضاء بالاستعارة');
  const blocked = daylightOf({ level: { id: 'L' }, rooms: [A, B], openings: [win, arch(A, B)] }, { ...doc, fixtures: [{ id: 'f', level: 'L', kind: 'sofa-3', x: 0, y: .5, w: 2.2, d: .9, rot: 0 }] });
  assert.equal(blocked.get('A').pass, false, 'أريكة في حيّز الفتحة تعيقها');
});

test('مراجعة الناقد المستقل: العلاقة الجديدة الفاشلة تمنع، والمكرر لا يُقارن، والبديل لتصميم تغيّر يُرفض', async () => {
  const S = (id, v, o = {}) => ({ id, label: id, value: v, kind: 'state', unit: 'pass', dir: 'max', tol: 0, protected: true, deps: [], ...o });
  const g = guardRelations([S('x', null)], [S('x', 0), S('y', 0)]);
  assert.equal(g.verdict, 'BLOCK'); assert.deepEqual(g.newFailed.map(r => r.id).sort(), ['x', 'y']);
  const ok = guardRelations([S('x', null)], [S('x', 1)]); assert.equal(ok.verdict, 'UNCHANGED'); assert.equal(ok.complete, false, 'الجديد الناجح ليس تحسنًا ولا اكتمالًا');
  const dupAfter = Object.assign([S('a', 1)], { duplicates: ['a'] }); assert.equal(guardRelations([S('a', 1)], dupAfter).complete, false);
  const { adoptAlternative } = await import('../dist/aziz-regenerate.mjs');
  const input = IN(20, 30), ds = generateVillaDesigns({ ...input, keep: 2 }).designs, s = { input, designs: ds.map(d => ({ doc: serialize(d.doc) })), current: 0, locks: [] };
  assert.throws(() => adoptAlternative(s, { doc: s.designs[1].doc, baseHash: 'deadbeef' }, { confirm: true, acceptTradeoffs: true }), e => e.code === 'STALE');
});

test('مراجعة الناقد (الجولة الثانية): إن لم تكفِ المُعيرة الأولى تُجرَّب التالية، والبديل بلا بصمة أصله لا يُعتمد', async () => {
  const room = (id, type, area, edges) => ({ id, type, area, spaceId: 's' + id, name: id, edges, unlabelled: false });
  const arch = (x, y) => ({ kind: 'arch', w: 4, h: 2.9, p: { x: 0, y: 0 }, u: { x: 1, y: 0 }, n: { x: 0, y: 1 }, wall: { t: .2 }, sides: [{ room: x }, { room: y }] });
  // C تستعير من E (أعلى نسبة زجاج لنفسها) لكن A تستعير من E أيضًا فتفشل مجموعتهما؛ عبر B تكفي C وحدها
  const A = room('A', 'living', 30, [{ space: 'sE', length: 6 }]), C = room('C', 'dining', 25, [{ space: 'sE', length: 6 }, { space: 'sB', length: 6 }]);
  const E = room('E', 'kitchen', 10, [{ exterior: true, length: 6 }, { space: 'sA', length: 6 }, { space: 'sC', length: 6 }]), B = room('B', 'lobby', 20, [{ exterior: true, length: 6 }, { space: 'sC', length: 6 }]);
  const win = (r, w) => ({ window: true, w, h: 1.5, sides: [{ room: r, exterior: true }] });
  const lv = { level: { id: 'L' }, rooms: [A, C, E, B], openings: [win(E, 2.8), win(B, 2.6), arch(A, E), arch(C, E), arch(C, B)] };
  const d = daylightOf(lv, { levels: [{ id: 'L', height: 3.2 }], fixtures: [] });
  assert.equal(d.get('C').pass, true); assert.equal(d.get('C').via, 'B', 'انتقلت C إلى المُعيرة التالية');
  const { adoptAlternative } = await import('../dist/aziz-regenerate.mjs');
  const input = IN(20, 30), ds = generateVillaDesigns({ ...input, keep: 2 }).designs, s = { input, designs: ds.map(x => ({ doc: serialize(x.doc) })), current: 0, locks: [] };
  assert.throws(() => adoptAlternative(s, { doc: s.designs[1].doc }, { confirm: true, acceptTradeoffs: true }), e => e.code === 'STALE', 'بلا بصمة الأصل لا اعتماد');
});
