// إعادة التوليد المعمارية لعزيز: حين لا يكفي التعديل الموضعي (الصالة داخلية بلا جدار خارجي، المجلس بلا جوار للطعام أو المطبخ)
// يطلب من المولّد الأصلي نفسه (generateVillaDesigns / generateVillaTwoFloors) توزيعات جديدة بقيود علاقة صريحة
// (tweaks.majlisService، tweaks.livingDaylight، والفناء عند الإذن الصريح فقط)، ثم يقيّم كل مرشح كاملًا وذريًا:
//   1) القيود الصلبة: عدد الغرف بأنواعها، عدد الأدوار، الأرض، الأجزاء المعتمدة (الأقفال) — أي إخلال = رفض.
//   2) حارس العلاقات علاقةً علاقة (غير صارم): تراجع علاقة محمية أو فقد قياس = رفض؛ تراجع المقاييس المترية مفاضلة معلنة.
//   3) الإلزامي في المراجعة: أي إلزامي جديد = رفض. 4) العلاقة المستهدفة تتحقق فعلًا (المجهول ليس تحققًا).
// المرشح المرفوض يُهمل كما هو (لا يمس الأصل)، والمقبول يُعرض بديلًا يحتاج قرار العميل — لا يُستبدل به التصميم المعتمد.
// إن قلّت البدائل المتمايزة المقبولة عن المطلوب يُشرح سبب الرفض بالأعداد، ولا يُختلق بديل.
import { parseDoc, serialize } from './draw/doc.mjs';
import { analyzeDoc } from './draw/digest.mjs';
import { analyzeDailyLife } from './daily-life.mjs';
import { reviewDesign } from './design-review.mjs';
import { mandatoryDelta, scenarioCandidates } from './what-if.mjs';
import { measureRelations, guardRelations, aggregateByType, roomTypesOf } from './relationship-guardian.mjs';
import { verifyLocks } from './design-lock.mjs';
import { profileOf, paretoFront, PARETO_AXES_FULL } from './architect-critic.mjs';
import { generateVillaDesigns, generateVillaTwoFloors } from './villa-layout.mjs';
import { selfCorrect } from './aziz-diagnose.mjs';
import { landForDesign, partySideOf, glazeForDaylight } from './ground-party.mjs';
import { inspectSilentWall } from './project-design-quality.mjs';

export const REGEN_VERSION = 'aziz-regenerate/1';
const OPTIONAL = /ملابس|مخزن|مستودع|غسيل|خادمة|سائق|مصلى|مكتب/;
// بصمة نص المستند (FNV-1a 32) لربط البديل بالتصميم الذي وُلّد له
const hashText = t => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };

/** الأهداف المعروفة وكيف تُقاس على المخطط الناتج (null = غير مقيس، لا يُعدّ تحققًا). */
export const REGEN_TARGETS = Object.freeze({
  'majlis-service': { title: 'نقل الطعام من المطبخ إلى المجلس دون عبور العائلة', tweak: { majlisService: true },
    check: doc => { const xs = analyzeDailyLife(doc).items.filter(i => /^food:/.test(i.code) && /مجلس/.test(i.title)); return xs.length ? xs.every(i => i.state === 'verified') : null; } },
  'living-daylight': { title: 'الصالة على واجهة خارجية بنافذة', tweak: { livingDaylight: true },
    check: doc => { const rel = measureRelations(doc).filter(r => /^room:light:/.test(r.id) && /الصالة|معيشة|جلوس/.test(r.label)); return rel.length && rel.every(r => r.value != null) ? rel.every(r => r.value === 1) : null; } },
});

const TYPE_GROUP = { master: 'bedroom' };
/** بصمة عدد الغرف بأنواعها لكل دور. */
export function roomCounts(doc) {
  const out = {};
  for (const lv of analyzeDoc(doc).levels) for (const r of lv.rooms.filter(r => !r.unlabelled)) { const t = TYPE_GROUP[r.type] || r.type; out[t] = (out[t] || 0) + 1; }
  return out;
}
/** بصمة التوزيع لقياس التمايز: نوع الغرفة ومركزها على شبكة 2 م. */
export function layoutSignature(doc) {
  const s = new Set();
  for (const [i, lv] of analyzeDoc(doc).levels.entries()) for (const r of lv.rooms.filter(r => !r.unlabelled)) s.add(`${i}:${TYPE_GROUP[r.type] || r.type}@${Math.round(r.centroid.x / 2)},${Math.round(r.centroid.y / 2)}`);
  return s;
}
export const similarity = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.max(1, new Set([...a, ...b]).size); };

/** القيود الصلبة بين الأصل والمرشح. */
export function hardConstraints(base, cand, { locks = [], input = {} } = {}) {
  const v = [];
  const cb = roomCounts(base), cc = roomCounts(cand);
  for (const t of new Set([...Object.keys(cb), ...Object.keys(cc)])) if (['bedroom', 'majlis', 'kitchen', 'dining', 'living', 'bath'].includes(t) && (cb[t] || 0) !== (cc[t] || 0)) v.push({ id: 'count:' + t, text: `عدد «${t}» ${cb[t] || 0} ← ${cc[t] || 0}` });
  if (base.levels.length !== cand.levels.length) v.push({ id: 'floors', text: `عدد الأدوار ${base.levels.length} ← ${cand.levels.length}` });
  const pb = base.plot || {}, pc = cand.plot || {};
  if (pb.width != null && (Math.abs((pb.width || 0) - (pc.width || 0)) > .01 || Math.abs((pb.depth ?? pb.length ?? 0) - (pc.depth ?? pc.length ?? 0)) > .01)) v.push({ id: 'plot', text: 'الأرض تغيّرت' });
  if (locks.length) { let r; try { r = verifyLocks(cand, locks); } catch { r = null; } if (!r || !r.ok) v.push({ id: 'locks', text: `جزء معتمد لم يبق كما هو (${locks.length} قفل)` }); }
  if (input.requirements?.prefs?.courtyard === false && analyzeDoc(cand).levels.some(l => l.rooms.some(r => r.type === 'courtyard'))) v.push({ id: 'pref:courtyard', text: 'فناء رغم رفض العميل له' });
  return { ok: !v.length, violations: v };
}

/**
 * هوية التصميم المقيسة: وجود فناء داخلي، جهة المدخل الرئيسي، جهة باب المجلس الخارجي. تغيّرها في البديل لا يُعد توافقًا:
 * يُعرض «يحتاج موافقتك» مع ذكر ما تغيّر (هوية المعماري ليست قرار عزيز).
 */
export function identityOf(doc) {
  const m = analyzeDoc(doc), g = m.levels[0] || { rooms: [], openings: [] };
  const entry = g.openings.find(o => o.door && o.o.entry) || null, mj = g.rooms.find(r => r.type === 'majlis');
  const mjDoor = mj ? g.openings.find(o => o.door && o.sides.length === 1 && o.sides[0].room.id === mj.id) : null;
  return { courtyard: m.levels.some(l => l.rooms.some(r => r.type === 'courtyard')), entrySide: entry?.sides?.[0]?.compass || null, majlisOwnEntry: !!mjDoor, majlisEntrySide: mjDoor?.sides?.[0]?.compass || null };
}
export function identityChanges(a, b) {
  const out = [];
  if (a.courtyard && !b.courtyard) out.push('أُزيل الفناء الداخلي');
  if (!a.courtyard && b.courtyard) out.push('أُضيف فناء داخلي');
  if (a.entrySide && b.entrySide && a.entrySide !== b.entrySide) out.push('تغيّرت جهة المدخل الرئيسي');
  if (a.majlisOwnEntry && !b.majlisOwnEntry) out.push('فقد المجلس مدخله الخارجي المستقل');
  return out;
}

/**
 * يعيد توليد بدائل للتصميم الحالي تحقق الأهداف المطلوبة. permit.courtyard = true فقط إن أذن العميل صراحة بالفناء.
 * يعيد { targets, tried, accepted, alternatives, rejected, infeasible, pareto, engineeringApproval:false }.
 */
export function regenerate(session, { targets = [], permit = {}, keep = 6, rounds = 3, maxCandidates = 24, repairUnits = 6, minAlternatives = 4, memory = null, reviewCtx = {} } = {}) {
  const t0 = Date.now(), base = parseDoc(session.designs[session.current].doc), input = session.input || {}, locks = session.locks || [];
  const goals = targets.filter(t => REGEN_TARGETS[t]);
  if (!goals.length) return { v: REGEN_VERSION, targets, tried: 0, accepted: [], alternatives: [], rejected: [], infeasible: { reason: 'لا هدف معروف لإعادة التوليد.' } };
  const baseHash = hashText(serialize(base)), idBase = identityOf(base), relBase = aggregateByType(measureRelations(base), roomTypesOf(base)), rvBase = reviewDesign(base, reviewCtx).findings, sigBase = layoutSignature(base);
  // خطة الطلبات: كل هدف وحده ثم الأهداف معًا، والفناء فقط بإذن صريح. لا يُغيَّر شيء آخر في طلب العميل.
  const tw0 = input.requirements?.tweaks || {}, plans = [];
  const merge = ts => Object.assign({}, ...ts.map(t => REGEN_TARGETS[t].tweak));
  for (const g of goals) plans.push({ label: REGEN_TARGETS[g].title, tweaks: merge([g]) });
  if (goals.length > 1) plans.push({ label: 'الأهداف معًا', tweaks: merge(goals) });
  const courtOk = permit.courtyard === true && input.requirements?.prefs?.courtyard !== false;
  if (courtOk) plans.push({ label: 'فناء داخلي (بإذن العميل)', tweaks: merge(goals), prefs: { courtyard: true } });
  const floors = base.levels.length, gen = floors > 1 ? generateVillaTwoFloors : generateVillaDesigns;
  // سيناريو الجدار الصامت: إعادة التوزيع على جهة الجار نفسها التي وُلّد عليها التصميم الحالي (لا تُجرَّب جهة أخرى ولا يُسقط السيناريو)
  const genLand = floors > 1 ? input.land : landForDesign(input.land, { doc: base, partySide: partySideOf(base, input.land) });
  const pool = [], genErrors = [];
  // إصلاح لاحق ذري على المرشح المولَّد (عملية مركبة): الصالة على واجهة لكن زجاجها دون 8٪ ← توسيع زجاجها بالعملية الأصلية «glaze»
  // ثم تصحيح ذاتي محدود على المرشح نفسه (selfCorrect الأصلي بميزانية repairUnits) يعالج ما أفسده التوزيع الجديد محليًا
  // (نافذة نوم مكشوفة، باب حمام…) — كل خطوة بقبولها الصارم، والسلسلة كلها تُقيَّم بعدها مرة واحدة مقابل الأصل.
  const postRepair = doc => {
    const steps = [];
    if (genLand?.setbackScenario) { try { const g = glazeForDaylight(doc, genLand); doc = g.doc; steps.push(...g.steps); } catch { /* بلا علاج فتحات */ } }
    if (goals.includes('living-daylight') && REGEN_TARGETS['living-daylight'].check(doc) === false) {
      for (const lv of analyzeDoc(doc).levels) for (const r of lv.rooms.filter(r => r.type === 'living')) {
        try { const c = scenarioCandidates(doc, { op: 'glaze', target: r.id }).candidates[0]; if (c) { doc = c.doc; steps.push(c.desc); } } catch { /* لا تعديل */ }
      }
    }
    if (repairUnits > 0) {
      try { const sc = selfCorrect({ input, designs: [{ doc: serialize(doc) }], current: 0, locks: [] }, { units: repairUnits, reviewCtx });
        if (sc.best?.after) { doc = parseDoc(serialize(sc.best.after)); steps.push(...sc.steps.map(x => x.title || x.op)); } } catch { /* بلا تصحيح */ }
    }
    return { doc, steps };
  };
  // بحث متعدد الجولات: كل جولة تستبعد أنماط ما ولّدته الجولات السابقة (exclude الأصلي في المولّد) فيأتي المحرك بأفكار أخرى،
  // حتى تنفد الأفكار أو الجولات أو حد المرشحين. ذاكرة الاستراتيجيات (memory) ترتب الخطط بنسبة نجاحها السابقة وتتخطى الخطة التي لم تنجح قط بعد محاولات كافية.
  // الذاكرة مفتاحها السياق (الأرض والبرنامج والأهداف): ما نجح لأرض لا يُعمَّم على غيرها. الخطة الضعيفة تُؤخّر وتُقلَّص جولاتها ولا تُحذف
  const ctxKey = JSON.stringify([input.land?.width, input.land?.length, input.land?.floors, genLand?.setbackScenario?.silentSide || null, genLand?.setbackScenario?.sides?.[genLand?.entries?.[0]] ?? null, [...(input.land?.streets || [])].sort(), [...(input.land?.entries || [])].sort(), input.counts || input.requirements?.counts, input.requirements?.prefs || null, goals]);
  const mctx = memory?.contexts?.[ctxKey]?.plans || {}, rate = pl => { const m = mctx[pl.label]; return m ? (m.ok + 1) / (m.tried + 2) : .5; };
  plans.sort((a, b) => rate(b) - rate(a));
  const planStats = {};
  for (const pl of plans) {
    const m = mctx[pl.label], weak = m && m.tried >= 6 && m.ok === 0, myRounds = weak ? 1 : rounds;
    // بذرة التصميم (designSeed) ليست طلبًا للعميل: تُترك لتأتي أفكار جديدة؛ والأعداد من طلب شرعاء إن لم تكن في المدخل
    const { designSeed, ...twKeep } = tw0;
    const req = { ...(input.requirements || {}), tweaks: { ...twKeep, ...pl.tweaks }, ...(pl.prefs ? { prefs: { ...(input.requirements?.prefs || {}), ...pl.prefs } } : {}) };
    const exclude = []; planStats[pl.label] = { rounds: 0, designs: 0, ...(weak ? { deprioritized: 'لم تنجح في محاولات سابقة لهذه الأرض: جولة واحدة' } : {}) };
    for (let k = 0; k < myRounds && pool.length < maxCandidates; k++) {
      let out; try { out = gen({ land: genLand, counts: input.counts || input.requirements?.counts, requirements: req, keep, exclude: [...exclude] }); } catch (e) { if (!k) genErrors.push({ plan: pl.label, code: e.code || 'ERROR', text: e.code === 'VILLA_NO_FIT' ? 'لم يجد المولّد توزيعًا يحقق هذا القيد مع بقية طلبك في هذه الأرض' : String(e.message).slice(0, 160), raw: String(e.message).slice(0, 200) }); break; }
      const fresh = (out.designs || []).filter(d => d.pat && !exclude.includes(d.pat)); if (!fresh.length) break;
      planStats[pl.label].rounds++; planStats[pl.label].designs += fresh.length;
      for (const d of fresh) { exclude.push(d.pat); if (pool.length >= maxCandidates) break; const pr = postRepair(parseDoc(serialize(d.doc))); pool.push({ plan: pl.label, mode: d.mode, pat: d.pat, doc: pr.doc, post: pr.steps }); }
    }
  }
  // تقييم ذري لكل مرشح؛ المكرر بالبصمة يُقيَّم مرة
  const seen = [], rejected = [], accepted = [];
  for (const c of pool) {
    const sig = layoutSignature(c.doc);
    if (seen.some(s => similarity(s, sig) >= .999)) continue; seen.push(sig);
    const reasons = [], relC = measureRelations(c.doc), candKeys = new Set(relC.flatMap(r => r.deps || []));
    const hard = hardConstraints(base, c.doc, { locks, input }); if (!hard.ok) reasons.push(...hard.violations.map(x => 'قيد صلب: ' + x.text));
    if (genLand?.setbackScenario) { const sw = inspectSilentWall(c.doc, genLand); if (!sw.pass) reasons.push('قيد صلب: ' + (sw.openings?.length ? `${sw.openings.length} فتحة على الجدار الصامت` : 'الكتلة لا تلامس حد الجار')); }
    // الغرفة الاختيارية (ملابس، مخزن…) التي لا يحكمها عدد صلب قد تختفي مع إعادة التوزيع: تُعلن غائبة ولا تُعدّ فقد قياس
    let g; try { g = guardRelations(relBase, aggregateByType(relC, roomTypesOf(c.doc)), { strict: false, absentOk: r => r.deps.length > 0 && r.deps.every(k => !candKeys.has(k) && OPTIONAL.test(k)) }); } catch (e) { g = null; reasons.push('تعذّر قياس العلاقات: ' + e.message); }
    if (g) { for (const r of g.protectedRegressed) reasons.push('تراجع علاقة محمية: ' + r.label); for (const r of g.newFailed) reasons.push('علاقة محمية جديدة فاشلة: ' + r.label); for (const r of g.lost) reasons.push('فُقد قياس: ' + r.label); }
    let md = { issues: [] }; try { md = mandatoryDelta(rvBase, reviewDesign(c.doc, reviewCtx).findings); } catch { reasons.push('تعذّرت المراجعة'); }
    for (const i of md.issues || []) reasons.push('إلزامي: ' + (i.requirement || i.code || i.id || 'شرط إلزامي'));
    const reached = Object.fromEntries(goals.map(t => [t, REGEN_TARGETS[t].check(c.doc)]));
    for (const [t, ok] of Object.entries(reached)) if (ok !== true) reasons.push(`الهدف لم يتحقق: ${REGEN_TARGETS[t].title}${ok == null ? ' (غير مقيس)' : ''}`);
    const rec = { plan: c.plan, mode: c.mode, post: c.post, sig, reached, hard, guardian: g ? { counts: g.counts, improved: g.improved.map(r => r.label), tradeoffs: g.tradeoffs.map(r => ({ label: r.label, before: r.before, after: r.after })), complete: g.complete, unknown: g.unknown.map(r => r.label), absent: g.absent.map(r => r.label) } : null, permitCourtyard: courtOk, baseHash, simToBase: Math.round(similarity(sigBase, sig) * 100) / 100, reasons, doc: c.doc };
    // يحتاج موافقة صريحة: حقق الهدف وسلمت القيود الصلبة والإلزامي ولم يُفقد قياس، لكنه أضعف علاقة محمية — يُعرض بمفاضلته ولا يُطبّق آليًا
    // تغيّر الهوية (إضافة فناء بإذن العميل مقصودة ولا تُعد تغيّرًا)
    const idCh = identityChanges(idBase, identityOf(c.doc)).filter(x => !(courtOk && x === 'أُضيف فناء داخلي'));
    for (const x of idCh) reasons.push('الهوية: ' + x);
    rec.identity = idCh;
    rec.needsApproval = !!(g && hard.ok && !(md.issues || []).length && !g.lost.length && Object.values(reached).every(v => v === true) && (g.protectedRegressed.length || g.newFailed.length || idCh.length));
    rec.regressions = g ? [...g.protectedRegressed.map(r => ({ label: r.label, before: r.before, after: r.after })), ...g.newFailed.map(r => ({ label: r.label + ' (جديدة فاشلة)', before: null, after: r.after })), ...idCh.map(x => ({ label: 'الهوية: ' + x, before: null, after: null }))] : [];
    (reasons.length ? rejected : accepted).push(rec);
  }
  // بدائل متمايزة: لا يشبه أحدها الآخر بأكثر من 70٪، ولا الأصل بأكثر من 90٪ (بصمة نوع الغرفة ومركزها على شبكة 2 م)
  const alternatives = [];
  for (const a of accepted) if (a.simToBase < .9 && alternatives.every(b => similarity(a.sig, b.sig) < .7)) alternatives.push(a);
  const approvalAlts = [];
  for (const a of rejected.filter(r => r.needsApproval).sort((x, y) => x.regressions.length - y.regressions.length)) if (a.simToBase < .9 && [...alternatives, ...approvalAlts].every(b => similarity(a.sig, b.sig) < .7)) approvalAlts.push(a);
  const tally = {}; for (const r of rejected) for (const x of r.reasons) { const k = x.replace(/: .*$/, ''); tally[k] = (tally[k] || 0) + 1; }
  const topReasons = {}; for (const r of rejected) for (const x of r.reasons) topReasons[x] = (topReasons[x] || 0) + 1;
  const infeasible = alternatives.length < minAlternatives ? {
    found: alternatives.length, wanted: minAlternatives,
    reason: `وُجد ${alternatives.length} بديل متمايز متوافق من ${pool.length} مرشحًا ولّدها المحرك (${rejected.length} مرفوض)، والمطلوب ${minAlternatives}. لم أختلق بديلًا.`,
    tally, top: Object.entries(topReasons).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([text, n]) => ({ text, n })), generator: genErrors,
  } : null;
  // المفاضلة على الأصل والبدائل المقبولة بالمحاور الموسعة
  let pareto = null;
  try {
    const opts = [...alternatives.map(a => ({ a, kind: 'compliant' })), ...approvalAlts.map(a => ({ a, kind: 'needs-approval' }))];
    const profs = [{ index: 0, profile: profileOf(session, base, { reviewCtx }) }, ...opts.map((o, i) => ({ index: i + 1, profile: profileOf(session, o.a.doc, { reviewCtx }) }))];
    // محور لا قيمة له في أي بديل (مثل «مطابقة الطلبات» بلا طلبات معلنة) غير منطبق: يُسقط ويُعلن. محور ناقص في بعضها يُبقي ذلك البديل للمراجعة.
    const axes = PARETO_AXES_FULL.filter(ax => profs.some(p => ax.get(p.profile) != null)), dropped = PARETO_AXES_FULL.filter(ax => !axes.includes(ax)).map(ax => ax.label);
    pareto = { ...paretoFront(profs, axes), options: [{ index: 0, kind: 'current' }, ...opts.map((o, i) => ({ index: i + 1, kind: o.kind, plan: o.a.plan }))], notApplicable: dropped, values: profs.map(p => ({ index: p.index, v: axes.map(ax => ax.get(p.profile)) })) };
  } catch (e) { pareto = { error: e.message }; }
  // ذاكرة الاستراتيجيات: لكل خطة عدد مرشحيها وعدد المقبول منها (تُحفظ مع الجلسة ويُعاد استعمالها في الطلب التالي)
  const mem = { v: 2, contexts: { ...(memory?.contexts || {}) } }, cur = { ...mctx };
  for (const pl of plans) { const m = cur[pl.label] || { tried: 0, ok: 0 }; cur[pl.label] = { tried: m.tried + rejected.filter(r => r.plan === pl.label).length + accepted.filter(r => r.plan === pl.label).length, ok: m.ok + accepted.filter(r => r.plan === pl.label).length }; }
  mem.contexts[ctxKey] = { plans: cur, at: Date.now() };
  const strip = r => { const { doc, sig, ...rest } = r; return { ...rest, doc: serialize(doc) }; };
  return { v: REGEN_VERSION, baseHash, targets: goals, plans: plans.map(p => p.label), planStats, memory: mem, tried: pool.length, accepted: accepted.map(strip), alternatives: alternatives.map(strip), needsApproval: approvalAlts.map(strip), rejected: rejected.map(({ doc, sig, ...rest }) => rest), infeasible, pareto, ms: Date.now() - t0, engineeringApproval: false };
}


/**
 * اعتماد بديل معاد توليده بقرار العميل: يُعاد القياس كله لحظة الاعتماد (لا يُعتمد على حكم محفوظ)، ويُضاف تصميمًا جديدًا بجانب
 * الحالي (لا يُستبدل به أي تصميم ولا يمس المعتمد). البديل الذي يُضعف علاقة محمية يحتاج acceptTradeoffs صريحًا.
 */
export function adoptAlternative(session, alt, { confirm = false, acceptTradeoffs = false, targets = alt?.targets || Object.keys(alt?.reached || {}), reviewCtx = {} } = {}) {
  const fail = (code, msg) => Object.assign(new Error(msg), { code });
  if (!confirm) throw fail('CONFIRM', 'الاعتماد يحتاج تأكيدك.');
  if (!alt?.doc) throw fail('NO_ALT', 'لا بديل.');
  const base = parseDoc(session.designs[session.current].doc), cand = parseDoc(typeof alt.doc === 'string' ? alt.doc : serialize(alt.doc));
  if (!alt.baseHash || alt.baseHash !== hashText(serialize(base))) throw fail('STALE', 'وُلّد هذا البديل لتصميم آخر أو لنسخة سابقة من التصميم الحالي؛ أعد التوزيع.');
  const hard = hardConstraints(base, cand, { locks: session.locks || [], input: session.input || {} });
  if (!hard.ok) throw fail('HARD', 'البديل يخالف قيدًا صلبًا: ' + hard.violations.map(v => v.text).join('، '));
  const md = mandatoryDelta(reviewDesign(base, reviewCtx).findings, reviewDesign(cand, reviewCtx).findings);
  if ((md.issues || []).length) throw fail('REJECTED', 'البديل يكسر شرطًا إلزاميًا.');
  for (const t of targets) if (REGEN_TARGETS[t] && REGEN_TARGETS[t].check(cand) !== true) throw fail('TARGET', 'الهدف لم يعد متحققًا: ' + REGEN_TARGETS[t].title);
  const relC = measureRelations(cand), candKeys = new Set(relC.flatMap(r => r.deps || []));
  const g = guardRelations(aggregateByType(measureRelations(base), roomTypesOf(base)), aggregateByType(relC, roomTypesOf(cand)), { strict: false, absentOk: r => r.deps.length > 0 && r.deps.every(k => !candKeys.has(k) && OPTIONAL.test(k)) });
  if (g.lost.length) throw fail('LOST', 'فُقد قياس علاقة: ' + g.lost.map(r => r.label).join('، '));
  const idCh = identityChanges(identityOf(base), identityOf(cand)).filter(x => !(alt.permitCourtyard === true && x === 'أُضيف فناء داخلي')); if (idCh.length && acceptTradeoffs !== true) throw fail('IDENTITY', `يغيّر هوية التصميم (${idCh.join('، ')})؛ وافق على ذلك صراحةً أولًا.`);
  const weak = [...g.protectedRegressed, ...g.newFailed];
  if (weak.length && acceptTradeoffs !== true) throw fail('TRADEOFF', `يُضعف ${weak.length} علاقة محمية (${weak.slice(0, 3).map(r => r.label).join('، ')})؛ وافق على المفاضلة صراحةً أولًا.`);
  const s = JSON.parse(JSON.stringify(session)), idx = s.designs.length;
  s.designs.push({ doc: serialize(cand), pat: null, summary: `إعادة توليد عزيز: ${alt.plan || ''}`, notes: [...(alt.post || []).map(x => 'إصلاح بعد التوليد: ' + x), ...weak.map(r => 'مفاضلة وافقت عليها: ' + r.label)], floors: cand.levels.length, feedback: null, engine: 'regeneration', ledger: null, source: 'regeneration', label: alt.plan || 'إعادة توليد', regen: { plan: alt.plan, mode: alt.mode, post: alt.post || [], tradeoffs: weak.map(r => r.label), identity: idCh, at: Date.now() } });
  s.current = idx;
  return s;
}

export const docHash = doc => hashText(serialize(typeof doc === "string" ? parseDoc(doc) : doc));
export default { REGEN_VERSION, REGEN_TARGETS, regenerate, adoptAlternative, docHash, identityOf, identityChanges, hardConstraints, roomCounts, layoutSignature, similarity };
