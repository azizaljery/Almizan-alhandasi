// مسار خدمة المطبخ إلى الطعام في الاختيار: بديل لا يصل مطبخه إلى طعامه إلا عبر الصالة/المجلس/غرف النوم (أو يتجاوز المستهدف)
// لا يتقدّم على بديل يصل، ولا يُعرض إلا لإكمال العدد المطلوب من البدائل (فلا ينقص عدد البدائل ولا تنقص أنماطها بسببه) ويُعلن في ملاحظاته. المصدر: فحص 'kitchen-dining' الأصلي في saudi-quality.
import { scorePlan } from './plan-score.mjs';
import { reviewDesign } from './design-review.mjs';
import { measureRelations, guardRelations } from './relationship-guardian.mjs';
import { evaluateSaudiQuality } from './architect/saudi-quality.mjs';
import { verifyRequest } from './rules.mjs';
import { solarSite } from './geo-land.mjs';
export function servingRouteFails(doc) {
  try { return evaluateSaudiQuality(typeof doc === 'string' ? JSON.parse(doc) : doc, {}).checks.find(c => c.id === 'kitchen-dining')?.state === 'fail'; } catch { return false; }
}
export const SERVING_NOTE = 'مسار المطبخ إلى الطعام في هذا البديل يمرّ بالصالة أو غرف لا يُفضَّل عبورها (أو يتجاوز المستهدف)؛ عُرض لإكمال البدائل، وبدائل أخرى تحفظ مسار الخدمة.';
/** يعيد المجموعة التي يُختار منها: الصالحة أولًا، وغير الصالحة فقط لبلوغ minCount (بترتيبها الأصلي) مع إعلانها. */
export function preferServing(designs, minCount = 3) {
  const bad = [], good = [];
  for (const d of designs) (d.doc && servingRouteFails(d.doc) ? bad : good).push(d);
  if (!bad.length) return designs;
  const out = [...good];
  for (const d of designs) { if (out.length >= minCount) break; if (bad.includes(d)) { d.servingRoute = 'FAIL'; d.notes = [...(d.notes || []), SERVING_NOTE]; out.push(d); } }
  return designs.filter(d => out.includes(d));
}
export default { servingRouteFails, preferServing };

/**
 * تصحيح ذاتي محدود لعزيز (PRIVACY_BLOCKED): التصميم الذي يمر طعامه عبر المعيشة/المجلس يُعاد توزيعه بالمولّد الأصلي نفسه
 * بعد ترقية العلاقة المخالفة («المطبخ يلاصق الطعام») إلى قيد صلب، ضمن ميزانية توليد واحدة إضافية.
 * القبول (لكل تصميم): البديل يجتاز المسار، ولا يزيد بنود طلب العميل غير المنفّذة، وليس نسخة من تصميم معروض. وإلا يبقى الأصل كما هو (تراجع).
 * لا يمس طلبًا صريحًا من العميل لشكل/مفهوم/بذرة، ولا الدمج، ولا الأوزان. كل محاولة تُسجَّل في d.repair.
 */
export function repairServing(out, args, regenerate) {
  const tw = args.requirements?.tweaks || {}, pr = args.requirements?.prefs || {};
  if (!out?.designs?.length || tw.serviceAdjacent || tw.designSeed || pr.shape || args.blend) return out; // tweaks.spatial وضع محرك لا طلب عميل
  const bad = out.designs.map((d, i) => ({ d, i })).filter(x => { try { return servingRouteFails(x.d.doc); } catch { return false; } });
  if (!bad.length) return out;
  let rep;
  try { rep = regenerate({ ...args, keep: Math.max(8, args.keep || 0), requirements: { ...args.requirements, tweaks: { ...tw, serviceAdjacent: true } } }); }
  catch (e) { for (const { d } of bad) d.repair = { problem: 'PRIVACY_BLOCKED', status: 'NO_CANDIDATE', reason: e.code || 'GENERATION_FAILED' }; return out; }
  const fails = d => Number.isFinite(d.fails) ? d.fails : (d.ledger || []).filter(x => !x.ok).length;
  const key = d => JSON.stringify(d.doc.walls?.map(w => [w.a, w.b]));
  const used = new Set(out.designs.map(key));
  const pool = (rep?.designs || []).filter(c => { try { return !servingRouteFails(c.doc); } catch { return false; } }).slice(0, 8); // ميزانية: 8 مرشحين لكل استدعاء
  for (const { d, i } of bad) {
    // بوابة القبول: لا يزيد غير المنفّذ من طلب العميل، ولا تنقص درجة الميزان (حكم مستقل)، ولا تزيد تحذيرات المراجعة
    const ctx = { land: args.land, requirements: args.requirements }, warn = doc => { try { return reviewDesign(doc, ctx).findings.filter(x => x.state === 'violated' && x.severity !== 'info').length; } catch { return Infinity; } };
    const sc = doc => { try { return scorePlan(doc).total; } catch { return -Infinity; } };
    // + حارس العلاقات: تحسين خدمة المطبخ لا يُقبل إن تراجعت علاقة أخرى أو فُقد قياسها (لا تعويض بالدرجة)
    const sB = sc(d.doc), wB = warn(d.doc), relB = measureRelations(d.doc), tried = [];
    let guard = null;
    const c = pool.find(x => { if (used.has(key(x)) || fails(x) > fails(d)) return false; const s2 = sc(x.doc), w2 = warn(x.doc), g = guardRelations(relB, measureRelations(x.doc));
      tried.push({ score: s2, warnings: w2, guardian: g.verdict, regressed: g.regressed.map(r => r.label), lost: g.lost.map(r => r.label) });
      if (s2 >= sB && w2 <= wB && g.verdict !== 'BLOCK') { guard = g; return true; } return false; });
    if (!c) { d.repair = { problem: 'PRIVACY_BLOCKED', status: 'ROLLED_BACK', scoreBefore: sB, warningsBefore: wB, tried, reason: pool.length ? 'كل البدائل المصححة تُضعف علاقة معمارية أخرى أو تفقد طلبًا أو تخفض درجة الميزان أو تزيد التحذيرات أو تكرر تصميمًا معروضًا' : 'لم يجد المولّد توزيعًا يلاصق فيه المطبخ الطعام' }; continue; }
    used.add(key(c));
    c.repair = { problem: 'PRIVACY_BLOCKED', status: 'REPAIRED', method: 'native-generator/hard-relation:kitchen~dining', replacedMode: d.mode ?? null, failsBefore: fails(d), failsAfter: fails(c), scoreBefore: sB, scoreAfter: sc(c.doc), warningsBefore: wB, warningsAfter: warn(c.doc), guardian: { verdict: guard.verdict, improved: guard.improved.map(r => r.label) } };
    c.notes = [...(c.notes || []).filter(n => n !== SERVING_NOTE), 'عزيز: كان مسار الطعام في هذا البديل يمر عبر المعيشة؛ أعدت توزيعه ليلاصق المطبخُ الطعامَ دون أن يفقد شيئًا من طلبك.'];
    delete c.servingRoute;
    out.designs[i] = c;
  }
  return out;
}

/**
 * «الطعام بجوار المجلس» (العرف السعودي «المقلط بين المجلس والمطبخ» أو طلب صريح من العميل): إن لم يحققه أي بديل في التوليد الأول،
 * يُعاد التوليد مرة واحدة بالمولّد الأصلي نفسه بقيدين صلبين (كل صالة طعام تلامس مجلس الضيوف بطول باب، والمطبخ يلامس الطعام)،
 * ويُضاف أفضل مرشح يحقق البند فعلًا (مقيسًا على المستند المرسوم بـverifyRequest، لا بنية المولّد) بديلًا معلنًا بمفاضلته المقيسة.
 * يتقدم إلى الأول فقط إن لم يزد غير المنفّذ من طلب العميل، ولم تنقص درجة الميزان المعروضة، ولم تزد تحذيرات المراجعة، ولم يمنعه
 * حارس العلاقات (التراجع في أي علاقة يمنع التقديم الآلي ويُعرض للقرار). لا يمس الأوزان ولا يخفف أي قياس. السجل في d.diningMajlis.
 */
export const DINING_MAJLIS_TWEAKS = Object.freeze({ diningMajlis: true, serviceAdjacent: true });
export const diningMajlisRule = requirements => (requirements?.rules || []).find(r => r.kind === 'adjacent' && ((r.a === 'dining' && r.b === 'majlis') || (r.a === 'majlis' && r.b === 'dining'))) || null;
export const DINING_MAJLIS_NOTE = 'بديل يحقق «الطعام بجوار المجلس»: صالة الطعام تلاصق مجلس الضيوف والمطبخ معًا.';
export function ensureDiningMajlis(out, args, regenerate) {
  const tw = args.requirements?.tweaks || {}, pr = args.requirements?.prefs || {}, rule = diningMajlisRule(args.requirements);
  if (!rule || !out?.designs?.length || tw.diningMajlis || tw.designSeed || pr.shape || args.blend || args.prefer || args.exclude?.length || args.shown?.length || (args.keep ?? 5) <= 1 || args.pick === 1) return out;
  const entry = args.land?.entries?.[0] || 's', ledgerOf = doc => verifyRequest(doc, args.requirements, { entry });
  const met = d => { try { const x = ledgerOf(d.doc).find(i => i.id === rule.id); return !!x && x.ok === true; } catch { return false; } };
  if (out.designs.some(met)) return out;
  let rep;
  try { rep = regenerate({ ...args, keep: 4, requirements: { ...args.requirements, tweaks: { ...tw, ...DINING_MAJLIS_TWEAKS } } }); }
  catch (e) { out.diningMajlis = { status: 'NO_CANDIDATE', reason: e.code || 'GENERATION_FAILED' }; return out; }
  const key = d => JSON.stringify(d.doc.walls?.map(w => [w.a, w.b])), used = new Set(out.designs.map(key));
  const fails = d => Number.isFinite(d.fails) ? d.fails : (d.ledger || []).filter(x => !x.ok).length;
  const geo = solarSite(args.land?.geo || null), site = { lat: geo.lat, north: geo.north };
  const sc = doc => { try { return scorePlan(doc, { ledger: ledgerOf(doc), site }).total; } catch { return -Infinity; } };
  const ctx = { land: args.land, requirements: args.requirements }, warn = doc => { try { return reviewDesign(doc, ctx).findings.filter(x => x.state === 'violated' && x.severity !== 'info').length; } catch { return Infinity; } };
  const pool = (rep?.designs || []).filter(c => { try { return !used.has(key(c)) && met(c) && !servingRouteFails(c.doc); } catch { return false; } })
    .map(c => ({ c, f: fails(c), s: sc(c.doc), w: warn(c.doc) })).sort((a, b) => a.f - b.f || b.s - a.s || a.w - b.w);
  const first = out.designs[0], fB = fails(first);
  // شرط العميل يتقدم على العرف: مرشح يفقد بندًا مما قاله العميل لا يُعرض بديلًا لأجل «الطعام بجوار المجلس»
  const keepClient = pool.filter(x => x.f <= fB);
  if (!keepClient.length) { out.diningMajlis = { status: 'NO_CANDIDATE', reason: pool.length ? 'LOSES_CLIENT_REQUEST' : 'NONE_MET_AFTER_DRAWING' }; return out; }
  const best = keepClient[0], sB = sc(first.doc), wB = warn(first.doc);
  let g; try { g = guardRelations(measureRelations(first.doc), measureRelations(best.c.doc)); } catch { g = { verdict: 'BLOCK', regressed: [], lost: [{ label: 'تعذّر القياس' }] }; }
  const promote = best.f <= fB && best.s >= sB && best.w <= wB && g.verdict !== 'BLOCK';
  const rec = { status: promote ? 'PROMOTED' : 'OFFERED', rule: rule.id, failsFirst: fB, fails: best.f, scoreFirst: sB, score: best.s, warningsFirst: wB, warnings: best.w,
    guardian: { verdict: g.verdict, regressed: (g.regressed || []).map(r => r.label).slice(0, 8), lost: (g.lost || []).map(r => r.label).slice(0, 4) } };
  const ds = best.s - sB, trade = [
    `درجة الميزان ${best.s} مقابل ${sB} في البديل الأول${ds ? ` (${ds > 0 ? '+' : ''}${ds})` : ''}`,
    `تحذيرات المراجعة ${best.w} مقابل ${wB}`,
    ...(rec.guardian.regressed.length ? [`ما يتراجع عن البديل الأول: ${rec.guardian.regressed.slice(0, 3).join('، ')}${rec.guardian.regressed.length > 3 ? '…' : ''}`] : []),
  ];
  best.c.diningMajlis = rec;
  best.c.notes = [...(best.c.notes || []), promote ? `${DINING_MAJLIS_NOTE} قُدِّم أولًا لأنه لا ينقص شيئًا مقيسًا عن البديل السابق.` : `${DINING_MAJLIS_NOTE} للمفاضلة: ${trade.join('؛ ')}.`];
  if (promote) { first.notes = [...(first.notes || []), 'هذا البديل لا يحقق «الطعام بجوار المجلس»؛ قُدِّم عليه بديل يحققه دون نقص مقيس.']; out.designs.unshift(best.c); }
  else out.designs.push(best.c);
  out.diningMajlis = rec;
  return out;
}
