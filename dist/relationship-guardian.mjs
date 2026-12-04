// حارس شبكة العلاقات المعمارية: يقيس كل علاقة على حدة قبل وبعد أي إصلاح أو سيناريو، ويمنع أن يُخفي تحسّن علاقةٍ تراجعَ أخرى
// خلف الدرجة الإجمالية. القياس من المحركات الأصلية فقط: الحياة اليومية (مسارات doorRoutes/roomLeg)، جودة السعودية (doorRoutes)،
// مراجعة المسقط (review.mjs). لا أوزان: كل علاقة تُقارن بوحدتها واتجاهها وهامشها، والمجهول لا يُعدّ فوزًا ولا يُخفى.
import { analyzeDoc } from './draw/digest.mjs';
import { analyzeDailyLife } from './daily-life.mjs';
import { evaluateSaudiQuality, doorRoutes } from './architect/saudi-quality.mjs';
import { reviewDoc, fixtureRect } from './draw/review.mjs';
import { docToLegacy } from './draw/export-legacy.mjs';
import { assessOpenings } from './opening-aware.mjs';
import { CODE_RULES, ruleInfo } from './code-rules.mjs';
import { ROOM_TYPES } from './draw/catalog.mjs';

export const GUARDIAN_VERSION = 'relationship-guardian/2';
const r2 = v => Math.round(v * 100) / 100;
const LIGHT = new Set(['bedroom', 'master', 'living', 'majlis', 'dining', 'kitchen']);
const PRIVATE = new Set(['bedroom', 'master', 'bath', 'living', 'kitchen', 'service', 'laundry', 'storage']);

/**
 * قياس العلاقات: [{ id, label, kind: 'metric'|'state'|'count', unit, dir, tol, value, protected, deps, evidence, status }]
 * المعرّفات دلالية (أسماء الغرف لا معرّفاتها الداخلية) لتبقى قابلة للمقارنة بعد إعادة التوليد، ولا تتكرر: المكرر يُميَّز برقم
 * ويُسجَّل في rel.duplicates. «protected» = حالة نجاح/إخفاق أو عدد ملاحظات (لا يُقبل تراجعه آليًا)؛ المقاييس المترية مفاضلات.
 */
export function measureRelations(doc) {
  const rel = [], seen = new Map(), duplicates = [];
  const push = (id, label, value, o = {}) => {
    // المعرّف المكرر يُميَّز أولًا بغرفه (deps)؛ فإن بقي مكررًا لا يُقارن أبدًا: قيمته مجهولة ويُعلن في duplicates (لا مقارنة علاقتين مختلفتين باسم واحد)
    let key = id; if (seen.has(key) && o.deps?.length) key = `${id}@${o.deps.join('+')}`;
    const n = (seen.get(key) || 0) + 1; seen.set(key, n); if (n > 1) duplicates.push(key);
    const kind = o.kind || 'metric';
    rel.push({ id: n > 1 ? `${key}#${n}` : key, label: n > 1 ? `${label} (مكرر ${n})` : label, value: n > 1 ? null : value ?? null, kind, unit: o.unit || 'm', dir: o.dir || 'min', tol: o.tol ?? .5,
      protected: o.protected ?? kind !== 'metric', deps: o.deps || [], evidence: n > 1 ? { duplicate: true } : o.evidence ?? null, status: n > 1 ? 'DUPLICATE' : value == null ? 'UNKNOWN' : 'MEASURED' });
    if (n === 2) { const first = rel.find(r => r.id === key); if (first) { first.value = null; first.status = 'DUPLICATE'; first.evidence = { duplicate: true }; } }
  };
  const finish = () => Object.assign(rel, { duplicates });
  let m; try { m = analyzeDoc(doc); } catch { push('geometry', 'قراءة الهندسة', null); return finish(); }
  // اسم دلالي لكل غرفة: «الدور/الاسم»، والاسم المكرر في الدور نفسه يُميَّز بترتيب موضعه (ثابت بين النسخ)
  const keyOf = new Map();
  for (const lv of m.levels) {
    const byName = new Map(); for (const r of lv.rooms.filter(r => !r.unlabelled)) { if (!byName.has(r.name)) byName.set(r.name, []); byName.get(r.name).push(r); }
    for (const [nm, rs] of byName) rs.sort((a, b) => (a.centroid?.y ?? 0) - (b.centroid?.y ?? 0) || (a.centroid?.x ?? 0) - (b.centroid?.x ?? 0)).forEach((r, i) => keyOf.set(r.id, `${lv.level.name}/${nm}${rs.length > 1 ? '#' + (i + 1) : ''}`));
  }
  const K = id => keyOf.get(id) || id, names = ids => (ids || []).map(K);
  const sem = (code, title) => code.replace(/:r\d+/g, '') + (/:r\d+/.test(code) ? ':' + (title || '') : '');
  // مسارات الحياة اليومية (لكل مسار طوله المقيس)
  try {
    for (const it of analyzeDailyLife(doc).items) {
      const paths = (it.evidence?.paths || []).filter(p => Number.isFinite(p.lengthM));
      if (/^(guest-|family-|food:|baths)/.test(it.code)) {
        const worst = paths.length ? Math.max(...paths.map(p => p.lengthM)) : null;
        const deps = names(it.location?.roomIds || it.roomIds);
        push('path:' + sem(it.code, it.title), it.title, worst, { unit: 'm', dir: 'min', tol: .5, deps, evidence: { state: it.state, measured: paths.every(p => p.measured !== false) } });
        // تحقق العلاقة نفسها (المسار موجود ويحترم حدوده): غيابه حقيقة مقيسة لا «مجهول»
        push('ok:' + sem(it.code, it.title), 'تحقق: ' + it.title, it.state === 'verified' ? 1 : it.state === 'violated' ? 0 : null, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, deps });
      }
      if (/^(exposure-|furniture-)/.test(it.code)) push('state:' + sem(it.code, it.title), it.title, it.state === 'verified' ? 1 : it.state === 'violated' ? 0 : null, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, deps: names(it.location?.roomIds) });
    }
  } catch { push('daily', 'الحياة اليومية', null); }
  // جودة سعودية: خدمة المطبخ، استقلال المداخل، الصالات
  try {
    for (const c of evaluateSaudiQuality(doc, {}).checks) {
      const v = c.state === 'pass' ? 1 : c.state === 'fail' ? 0 : null;
      // صالات متعددة (دوران) كانت تتكرر بالمعرّف نفسه «saudi:hall»: الآن باسم الغرفة
      const rid = (c.id.match(/:(r\d+)$/) || [])[1];
      push('saudi:' + c.id.replace(/:r\d+$/, '') + (rid ? ':' + K(rid) : ''), c.title, v, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, deps: names(c.roomIds || (rid ? [rid] : [])), evidence: c.evidence?.route ? { metres: c.evidence.route.metres } : null });
    }
  } catch { push('saudi', 'الجودة السعودية', null); }
  // الطعام ↔ المجلس للضيف: أقصر مسار لا يعبر فراغات الأسرة الخاصة (doorRoutes الأصلي)
  try {
    const g = m.levels[0], majlis = g.rooms.filter(r => r.type === 'majlis'), dining = g.rooms.find(r => r.type === 'dining');
    if (majlis.length && dining) {
      const R = doorRoutes(g), ban = g.rooms.filter(r => PRIVATE.has(r.type)).map(r => r.id);
      for (const mj of majlis) {
        const free = R.between(mj.id, dining.id, ban), any = R.between(mj.id, dining.id);
        // غير قابل للوصول = حالة مقيسة (0)، والطول عندها غير معرّف (مجهول، لا «صفر» ولا «لا تغيير»)
        push('guest-dining:' + K(mj.id), `من «${mj.name}» إلى «${dining.name}» دون عبور خاص الأسرة`, free ? r2(free.metres) : null, { unit: 'm', dir: 'min', tol: .5, deps: [K(mj.id), K(dining.id)], evidence: { reachable: !!free, anyRoute: any ? r2(any.metres) : null } });
        push('guest-dining-ok:' + K(mj.id), `الضيف يصل إلى الطعام من «${mj.name}» دون عبور خاص الأسرة`, free ? 1 : 0, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, deps: [K(mj.id), K(dining.id)] });
      }
    }
  } catch { /* بلا طابق أرضي قابل للتحليل */ }
  // إمكانية الإضاءة الطبيعية لكل غرفة: زجاج خارجي ≥ 8٪ من أرضيتها، أو إضاءة عبر غرفة مجاورة بشروطها (سجل القواعد:
  // daylight-glazing-8pct و daylight-borrowed — SBC 201-2007 §7.5.2 و§7.5.2.1 من نسخة ثانوية، ومرجع IRC R303.1؛ لا يُدّعى امتثال للكود الساري)
  const DL = CODE_RULES['daylight-glazing-8pct'].threshold, BR = CODE_RULES['daylight-borrowed'].threshold;
  for (const lv of m.levels) {
    const daylight = daylightOf(lv, doc, DL, BR);
    for (const r of lv.rooms.filter(r => LIGHT.has(r.type) && r.area > 0)) {
      const d = daylight.get(r.id);
      const rule = d.mode === 'borrowed' ? 'daylight-borrowed' : 'daylight-glazing-8pct';
      push('room:light:' + K(r.id), `إضاءة طبيعية «${r.name}» (زجاج ≥ 8٪ من الأرض، مباشرة أو عبر غرفة مجاورة — ${ruleInfo(rule).label})`, d.pass ? 1 : 0, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, deps: [K(r.id), ...(d.via ? [K(d.via)] : [])],
        evidence: { ratio: r2(d.ratio), mode: d.mode, via: d.via ? K(d.via) : null, rule, ...(d.borrow ? { borrow: d.borrow } : {}) } });
    }
  }
  // خصوصية الفتحات لكل دور (opening-aware الأصلي): عدد غرف النوم المكشوفة نوافذها/أبوابها، ودرجة مسار الضيف — لكل غرفة وزنها، فلا يُخفي
  // إصلاحُ غرفة تراجعَ أخرى، ويظهر التحسن الجزئي (غرفة من ثلاث) الذي لا يغيّر حالة الملاحظة الإجمالية
  for (const lv of m.levels) {
    try {
      const ax = assessOpenings(docToLegacy(doc, { level: lv.level.id }).model).axes || {};
      const cnt = a => a && a.status !== 'unavailable' ? (a.exposedRoomIds || []).length : null;
      push('openings:bedroom-windows:' + lv.level.id, `غرف نوم نوافذها على شارع/جار — ${lv.level.name}`, cnt(ax.bedroomWindowExposure), { kind: 'count', unit: 'count', dir: 'min', tol: 0, evidence: { rooms: ax.bedroomWindowExposure?.exposedRoomIds || [] } });
      push('openings:bedroom-doors:' + lv.level.id, `غرف نوم أبوابها مكشوفة — ${lv.level.name}`, cnt(ax.bedroomDoorExposure), { kind: 'count', unit: 'count', dir: 'min', tol: 0 });
      const gp = ax.guestPath; push('openings:guest-path:' + lv.level.id, `مسار الضيف دون أبواب العائلة — ${lv.level.name}`, gp && gp.status !== 'unavailable' && Number.isFinite(gp.score) ? gp.score : null, { kind: 'metric', unit: '%', dir: 'max', tol: 1 });
    } catch { /* دور لا يُحوَّل: لا قياس ولا ادعاء */ }
  }
  // علاقات كل غرفة: الوصول من المدخل (عدد الأبواب والأمتار بمسارات doorRoutes)، والنافذة، والحد الأدنى للمساحة/العرض، وانكشاف نافذة النوم.
  // غرفة كانت مقيسة ثم اختفت أو صار وصولها مجهولًا = فقد قياس، لا «لا تغيير».
  // كل فحص يُقاس مباشرة من الهندسة لا من «غياب ملاحظة»: الوصول من شبكة الأبواب (reach)، النافذة من النوافذ الخارجية المرسومة،
  // والحد الأدنى من الكتالوج؛ الفحص غير المنطبق على نوع الغرفة لا يُنشأ أصلًا (لا يُعدّ ناجحًا).
  let issues = []; try { issues = reviewDoc(doc); } catch { issues = null; }
  const expoByLevel = new Map(rel.filter(r => /^openings:bedroom-windows:/.test(r.id)).map(r => [r.id.split(':').pop(), r.value == null ? null : new Set(r.evidence?.rooms || [])]));
  for (const lv of m.levels) {
    let R = null, entry = null; try { R = doorRoutes(lv); entry = lv.entries?.[0]?.room || null; } catch { R = null; }
    for (const r of lv.rooms.filter(r => !r.unlabelled && !['corridor', 'lobby', 'entrance', 'courtyard'].includes(r.type))) {
      const k = K(r.id), reach = lv.reach?.get?.(r.id), def = ROOM_TYPES[r.type] || {};
      push('room:reachable:' + k, `«${r.name}» يُوصل إليها من المدخل`, lv.seedKind ? (reach ? 1 : 0) : null, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, deps: [k] });
      push('room:doors:' + k, `أبواب من المدخل إلى «${r.name}»`, reach ? reach.doors : null, { kind: 'metric', unit: 'doors', dir: 'min', tol: .5, deps: [k] });
      let metres = null; if (R && entry && entry !== r.id) { const p = R.between(entry, r.id); metres = p ? r2(p.metres) : null; } else if (entry === r.id) metres = 0;
      push('room:walk:' + k, `مشي من المدخل إلى «${r.name}» (م)`, metres, { unit: 'm', dir: 'min', tol: .3, deps: [k] });
      if (def.windowRequired) { const n = (lv.openings || []).filter(o => o.window && o.sides.some(sd => sd.room?.id === r.id && (sd.exterior || o.sides.some(x => x !== sd && x.room?.type === 'courtyard')))).length; push('room:window:' + k, `«${r.name}» لها نافذة خارجية`, n > 0 ? 1 : 0, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, deps: [k], evidence: { windows: n } }); }
      if (def.minArea || def.minWidth) { const width = r.shape === 'rectangle' ? r.rect?.w : r.eqWidth, ok = (!def.minArea || r.area >= def.minArea - 1e-6) && (!def.minWidth || (Number.isFinite(width) && width >= def.minWidth - 1e-6));
        push('room:size:' + k, `«${r.name}» فوق الحد الأدنى للمساحة والعرض`, def.minWidth && !Number.isFinite(width) ? null : ok ? 1 : 0, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, deps: [k], evidence: { area: r2(r.area), width: Number.isFinite(width) ? r2(width) : null, minArea: def.minArea || null, minWidth: def.minWidth || null } }); }
      if (['bedroom', 'master'].includes(r.type) && expoByLevel.has(lv.level.id)) { const ex = expoByLevel.get(lv.level.id); push('room:private-window:' + k, `نافذة «${r.name}» غير مكشوفة للشارع/الجار`, ex == null ? null : ex.has(r.id) ? 0 : 1, { kind: 'state', unit: 'pass', dir: 'max', tol: 0, deps: [k] }); }
    }
  }
  // ملاحظات المسقط: عدد كل رمز (نوافذ، خصوصية، وصول…) — أقل أفضل
  try {
    if (!issues) throw new Error('review'); const counts = {}; for (const i of issues) if (i.severity !== 'info') counts[i.code] = (counts[i.code] || 0) + 1;
    for (const code of ['NO_WINDOW', 'BATH_PRIVACY', 'UNREACHABLE_ROOM', 'BEDROOM_FROM_ENTRY', 'SWING_BLOCKED', 'MIN_AREA', 'MIN_WIDTH', 'CORRIDOR_NARROW'])
      push('review:' + code, 'عدد: ' + code, counts[code] || 0, { kind: 'count', unit: 'count', dir: 'min', tol: 0 });
  } catch { push('review', 'مراجعة المسقط', null); }
  return finish();
}

/**
 * مقارنة علاقة بعلاقة (لا تعويض بين العلاقات). لكل صف تغيّر واحد:
 *  UNCHANGED (القيمة نفسها) · WITHIN_TOL (تغيّر داخل سماحية القياس، أي اتجاه) · IMPROVED · REGRESSED (أسوأ بأكثر من السماحية)
 *  LOST (كانت مقيسة وصارت مجهولة/غائبة) · NEW (لم تكن مقيسة وصارت مقيسة — ليست تحسنًا) · UNKNOWN (مجهولة قبل وبعد — ليست «لا تغيير»).
 * الحكم: BLOCK إن تراجعت علاقة محمية أو فُقد قياس، أو تراجع مقياس مترّي بأكثر من سماحيته في الوضع الصارم (الافتراضي للإصلاح الآلي).
 * complete=false إن بقيت علاقات مجهولة: من يستهلك الحكم لا يعدّها نجاحًا.
 */
export function guardRelations(before, after, { strict = true, absentOk = null } = {}) {
  for (const [nm, list] of [['before', before], ['after', after]]) { const ids = list.map(r => r.id), d = ids.filter((x, i) => ids.indexOf(x) !== i); if (d.length) throw Object.assign(new Error(`معرّف علاقة مكرر في ${nm}: ${d[0]}`), { code: 'DUPLICATE_RELATION_ID', ids: d }); }
  const A = new Map(before.map(r => [r.id, r])), B = new Map(after.map(r => [r.id, r])), rows = [];
  for (const id of new Set([...A.keys(), ...B.keys()])) {
    const a = A.get(id), b = B.get(id), ref = a || b, av = a?.value ?? null, bv = b?.value ?? null;
    let change, delta = null;
    if (a && !b) change = 'ABSENT'; // العلاقة اختفت مع غرفتها (إعادة توزيع): ليست «مجهولة» ولا «بلا تغيير»
    else if (av == null && bv == null) change = 'UNKNOWN';
    else if (bv == null) change = 'LOST';
    else if (av == null) change = 'NEW';
    else { delta = (bv - av) * (ref.dir === 'max' ? 1 : -1); change = Math.abs(bv - av) < 1e-9 ? 'UNCHANGED' : delta < -ref.tol ? 'REGRESSED' : delta > ref.tol ? 'IMPROVED' : 'WITHIN_TOL'; }
    rows.push({ id, label: ref.label, unit: ref.unit, kind: ref.kind, protected: !!ref.protected, deps: ref.deps || [], tol: ref.tol, before: av, after: bv, delta: delta == null ? null : r2(delta), change });
  }
  const of = c => rows.filter(r => r.change === c);
  const regressed = of('REGRESSED'), improved = of('IMPROVED'), unknown = of('UNKNOWN'), fresh = of('NEW'), withinTol = of('WITHIN_TOL');
  // الغائب يُعامل فقدًا إلا إن أجازه المستدعي صراحة (غرفة اختيارية أزالتها إعادة التوليد) — ويبقى معلنًا في absent
  const absent = of('ABSENT'), absentAllowed = absent.filter(r => typeof absentOk === 'function' && absentOk(r)), lost = [...of('LOST'), ...absent.filter(r => !absentAllowed.includes(r))];
  const protectedRegressed = regressed.filter(r => r.protected), tradeoffs = regressed.filter(r => !r.protected);
  // علاقة محمية لم تكن مقيسة ثم ظهرت فاشلة (حالة 0 أو عدد ملاحظات > 0): ليست «لا تغيير» — تمنع كالتراجع
  const newFailed = fresh.filter(r => r.protected && ((r.kind === 'state' && r.after === 0) || (r.kind === 'count' && r.after > 0)));
  const block = protectedRegressed.length || newFailed.length || lost.length || (strict && tradeoffs.length);
  const verdict = block ? 'BLOCK' : improved.length ? 'IMPROVED' : 'UNCHANGED';
  return { v: GUARDIAN_VERSION, verdict, strict, complete: !unknown.length && !fresh.length && !(before.duplicates || []).length && !(after.duplicates || []).length, duplicates: [...new Set([...(before.duplicates || []), ...(after.duplicates || [])])], regressed, protectedRegressed, newFailed, tradeoffs, improved, lost, absent: absentAllowed, unknown, new: fresh, withinTol, rows,
    counts: Object.fromEntries(['UNCHANGED', 'WITHIN_TOL', 'IMPROVED', 'REGRESSED', 'LOST', 'ABSENT', 'NEW', 'UNKNOWN'].map(c => [c, of(c).length])),
    note: block ? `${newFailed.length ? `ظهرت ${newFailed.length} علاقة محمية فاشلة لم تكن مقيسة، و` : ''}تراجعت ${protectedRegressed.length} علاقة محمية${strict && tradeoffs.length ? ` و${tradeoffs.length} مقياس بأكثر من سماحيته` : ''}، وفُقد قياس ${lost.length}؛ لا يعوّضها تحسن غيرها ولا الدرجة الإجمالية.` : unknown.length ? `${unknown.length} علاقة غير مقيسة قبل وبعد: لا تُعدّ ناجحة.` : null };
}

/**
 * إضاءة كل غرفة في دور (سجل القواعد daylight-glazing-8pct و daylight-borrowed — SBC 201-2007 §7.5.2/§7.5.2.1 من نسخة ثانوية):
 *  مباشرة: مساحة فتحات النوافذ الخارجية (العرض × الارتفاع — لا يُخصم الإطار؛ افتراض معلن) ≥ 8٪ من الأرضية.
 *  عبر غرفة مجاورة: فقط لأنواع الغرف في applies؛ فتحات مفتوحة (arch) على الجدار المشترك ≥ نصف مساحته وعُشر أرضية الداخلية أو 2.33 م²
 *  (الأكبر)، والفتحة غير معاقة بأثاث؛ والغرفة المُعيرة تُحسب مرة واحدة: زجاجها وزجاج كل من يستعير منها ≥ 8٪ من مجموع مساحاتهم (لا احتساب مزدوج).
 *  المُعيرة لا تكون مستعيرة (لا سلاسل).
 */
export function daylightOf(lv, doc, DL = CODE_RULES['daylight-glazing-8pct'].threshold, BR = CODE_RULES['daylight-borrowed'].threshold) {
  const applies = new Set(CODE_RULES['daylight-borrowed'].applies), glaz = new Map(), arches = new Map(), out = new Map(), height = (doc.levels.find(l => l.id === lv.level.id) || {}).height || 3.2;
  for (const op of lv.openings || []) {
    // الفناء المفتوح للسماء يُعدّ خارجًا: نافذة على الفناء زجاج خارجي للغرفة
    if (op.window) for (const sd of op.sides || []) { const other = (op.sides || []).find(x => x !== sd)?.room; if ((sd.exterior || other?.type === 'courtyard') && sd.room && !sd.room.unlabelled && sd.room.type !== 'courtyard') glaz.set(sd.room.id, (glaz.get(sd.room.id) || 0) + (op.w || 0) * (op.h || 0)); }
    if (op.kind === 'arch' && op.sides?.length === 2 && op.sides.every(sd => sd.room)) { const k = op.sides.map(sd => sd.room.id).sort().join('|'); if (!arches.has(k)) arches.set(k, []); arches.get(k).push(op); }
  }
  const fixtures = (doc.fixtures || []).filter(f => f.level === lv.level.id);
  // «غير معاقة»: لا قطعة أثاث تدخل حيّز الفتحة نفسه (امتداد عرضها حتى 0.3 م من وجه الجدار على الجهتين)؛ الأثاث البعيد عنها لا يعيقها
  const blocking = op => fixtures.filter(f => {
    if (['rug', 'plant', 'lamp'].includes(f.kind)) return false;
    const cs = fixtureRect(f).map(c => ({ al: (c.x - op.p.x) * op.u.x + (c.y - op.p.y) * op.u.y, ac: (c.x - op.p.x) * op.n.x + (c.y - op.p.y) * op.n.y }));
    const a0 = Math.min(...cs.map(c => c.al)), a1 = Math.max(...cs.map(c => c.al)), c0 = Math.min(...cs.map(c => c.ac)), c1 = Math.max(...cs.map(c => c.ac));
    const dist = c0 < 0 && c1 > 0 ? 0 : Math.min(Math.abs(c0), Math.abs(c1));
    return a1 > -op.w / 2 + .05 && a0 < op.w / 2 - .05 && dist < (op.wall?.t || .2) / 2 + .3; }), blocked = op => blocking(op).length > 0;
  const ratioOf = id => { const r = lv.rooms.find(x => x.id === id); return r && r.area > 0 ? (glaz.get(id) || 0) / r.area : 0; };
  // 1) المباشر
  for (const r of lv.rooms) { const ratio = ratioOf(r.id); out.set(r.id, ratio >= DL.ratio ? { pass: true, ratio, mode: 'direct' } : { pass: false, ratio, mode: (glaz.get(r.id) || 0) > 0 ? 'direct-insufficient' : 'none', all: [] }); }
  // 2) مرشحو الإعارة لكل غرفة غير مضاءة من نوع مسموح
  const want = new Map();
  for (const r of lv.rooms.filter(r => !out.get(r.id).pass && applies.has(r.type) && r.area > 0)) {
    for (const o of [...new Set(r.edges.filter(e => e.space && !e.exterior).map(e => lv.rooms.find(x => x.spaceId === e.space)).filter(x => x && !x.unlabelled))]) {
      const common = r.edges.filter(x => x.space === o.spaceId).reduce((t, x) => t + x.length, 0), wallA = common * height, ops = arches.get([r.id, o.id].sort().join('|')) || [];
      const free = ops.filter(op => !blocked(op)), oa = free.reduce((t, op) => t + op.w * op.h, 0), need = Math.max(BR.openingShare * r.area, BR.openingMinM2, BR.wallOpenShare * wallA);
      const cand = { via: o.id, blockers: ops.flatMap(op => blocking(op).map(f => f.id)), openM2: r2(oa), obstructedM2: r2(ops.reduce((t, op) => t + op.w * op.h, 0) - oa), wallM2: r2(wallA), needM2: r2(need), glazingM2: r2(glaz.get(o.id) || 0), opensOk: oa >= need - 1e-6, lenderDirect: (glaz.get(o.id) || 0) > 0 };
      out.get(r.id).all.push(cand);
    }
    const ok = out.get(r.id).all.filter(c => c.opensOk && c.lenderDirect).sort((x, y) => ratioOf(y.via) - ratioOf(x.via));
    if (ok.length) want.set(r.id, ok.map(c => c.via));
  }
  // تُجرَّب المُعيرات بالترتيب: إن فشلت مجموعة غرفةٍ انتقلت إلى المُعيرة التالية (لا رفض خاطئ لأن الاختيار الأول لم يكفِ)
  // 3) مجموعات حسب المُعيرة: نسبة زجاج المجموعة كلها
  const pick = new Map([...want].map(([rid]) => [rid, 0]));
  for (let round = 0; round < 8; round++) {
    const groups = new Map();
    for (const [rid, vs] of want) { const via = vs[pick.get(rid)]; if (via == null || want.has(via)) continue; if (!groups.has(via)) groups.set(via, []); groups.get(via).push(rid); }
    let moved = false;
    for (const [via, ids] of groups) {
      const L = lv.rooms.find(x => x.id === via), areas = [L, ...ids.map(id => lv.rooms.find(x => x.id === id))].reduce((t, x) => t + x.area, 0), g = [via, ...ids].reduce((t, id) => t + (glaz.get(id) || 0), 0), comb = g / areas;
      for (const id of ids) { const d = out.get(id), c = d.all.find(x => x.via === via); c.combined = r2(comb); c.sharedWith = ids.length - 1; c.needGlazingM2 = r2(BR.ratio * areas - (g - (glaz.get(via) || 0))); c.ok = comb >= BR.ratio;
        if (c.ok) out.set(id, { pass: true, ratio: d.ratio, mode: 'borrowed', via, borrow: c, all: d.all }); else { out.set(id, { ...d, pass: false, borrow: c }); } }
      // مجموعة فاشلة: آخر من انضم إليها ينتقل إلى مُعيرته التالية إن وُجدت
      if (comb < BR.ratio) { const mover = [...ids].reverse().find(id => pick.get(id) + 1 < want.get(id).length); if (mover) { pick.set(mover, pick.get(mover) + 1); moved = true; } }
    }
    if (!moved) break;
  }
  for (const [id, d] of out) if (!d.pass && !d.borrow && d.all?.length) { const best = [...d.all].sort((x, y) => y.openM2 - x.openM2)[0]; best.combined = r2(((glaz.get(best.via) || 0) + (glaz.get(id) || 0)) / ((lv.rooms.find(x => x.id === best.via)?.area || 0) + (lv.rooms.find(x => x.id === id)?.area || 1))); best.needGlazingM2 = r2(BR.ratio * ((lv.rooms.find(x => x.id === best.via)?.area || 0) + (lv.rooms.find(x => x.id === id)?.area || 0)) - (glaz.get(id) || 0)); d.borrow = best; }
  return out;
}

/**
 * تجميع علاقات الغرف حسب النوع لمقارنة توزيعين مختلفين: في المخطط المعاد توليده «غرفة نوم 4» غرفة أخرى، فلا تُقارن بالاسم.
 * كل فحص لكل غرفة (room:<check>:…) يصير عدد الإخفاقات لكل نوع غرفة (agg:<check>:<type>، أقل أفضل، محمي)، والمجهول يبقى مجهولًا.
 */
export function aggregateByType(relations, types = new Map()) {
  const out = relations.filter(r => !/^room:/.test(r.id)), groups = new Map();
  for (const r of relations.filter(r => /^room:/.test(r.id) && r.kind === 'state')) {
    const check = r.id.split(':')[1], t = types.get(r.deps?.[0]) || 'room', k = `agg:${check}:${t}`;
    if (!groups.has(k)) groups.set(k, { fail: 0, unknown: 0, n: 0, label: r.label }); const g = groups.get(k); g.n++; if (r.value == null) g.unknown++; else if (r.value === 0) g.fail++;
  }
  for (const [k, g] of groups) out.push({ id: k, label: `إخفاقات ${k.split(':')[1]} في ${k.split(':')[2]}`, value: g.unknown ? null : g.fail, kind: 'count', unit: 'count', dir: 'min', tol: 0, protected: true, deps: [], evidence: { rooms: g.n }, status: g.unknown ? 'UNKNOWN' : 'MEASURED' });
  return Object.assign(out, { duplicates: relations.duplicates || [] });
}
/** خريطة المفتاح الدلالي للغرفة ← نوعها (master يُعد bedroom). */
export function roomTypesOf(doc) {
  const m = analyzeDoc(doc), out = new Map();
  for (const lv of m.levels) { const byName = new Map(); for (const r of lv.rooms.filter(r => !r.unlabelled)) { if (!byName.has(r.name)) byName.set(r.name, []); byName.get(r.name).push(r); }
    for (const [nm, rs] of byName) rs.sort((a, b) => (a.centroid?.y ?? 0) - (b.centroid?.y ?? 0) || (a.centroid?.x ?? 0) - (b.centroid?.x ?? 0)).forEach((r, i) => out.set(`${lv.level.name}/${nm}${rs.length > 1 ? '#' + (i + 1) : ''}`, r.type === 'master' ? 'bedroom' : r.type)); }
  return out;
}

/** رسم العلاقات: الغرف عقدًا (بالمفتاح الدلالي)، والعلاقات حوافّ تعتمد على غرفها — لمعرفة ما يتأثر بتعديل غرفة. */
export function relationGraph(relations) {
  const byRoom = new Map();
  for (const r of relations) for (const d of r.deps || []) { if (!byRoom.has(d)) byRoom.set(d, []); byRoom.get(d).push(r.id); }
  return { rooms: [...byRoom.keys()], byRoom, affected: rooms => [...new Set(rooms.flatMap(k => byRoom.get(k) || []))] };
}

/** اختصار: قياس ومقارنة مستندين. */
export const guardDocs = (docA, docB, opts) => guardRelations(measureRelations(docA), measureRelations(docB), opts);

export default { GUARDIAN_VERSION, measureRelations, guardRelations, guardDocs, relationGraph, daylightOf, aggregateByType, roomTypesOf };
