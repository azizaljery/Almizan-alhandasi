// ربط سيناريو «الدور الأرضي على حد الجار» (project-design-quality.mjs) بالتوليد الأول وإعادة التوزيع وبوابة البدائل.
// السيناريو تصميمي استكشافي (EXPLORATORY)، لا يُعدّ إذنًا بلديًا ولا يُعتمد نظاميًا؛ للدور الواحد على أرض مستطيلة فقط.
import { groundScenario, inspectSilentWall, wallClearances, shortlist } from './project-design-quality.mjs';
import { measureRelations, guardDocs, daylightOf } from './relationship-guardian.mjs';
import { scenarioCandidates } from './what-if.mjs';
import { reviewDesign } from './design-review.mjs';
import { scorePlan } from './plan-score.mjs';
import { analyzeDoc } from './draw/digest.mjs';
import { parseDoc } from './draw/doc.mjs';

const OPP = { n: 's', s: 'n', e: 'w', w: 'e' };
export const SIDE_AR = { n: 'الشمال', s: 'الجنوب', e: 'الشرق', w: 'الغرب' };
export const GATE_SIZE = 4;
const TOL = .051; // وجه الجدار بعد التقريب إلى شبكة 5 سم

/** الجهات المؤهلة لجدار صامت: جانبية بالنسبة لشارع الواجهة، ليست شارعًا ولا الخلف. */
export function partySides(land) {
  const front = land?.entries?.[0] ?? land?.entry;
  if (!OPP[front] || !Array.isArray(land?.streets)) return [];
  return ['n', 's', 'e', 'w'].filter(s => s !== front && s !== OPP[front] && !land.streets.includes(s));
}

/**
 * يقرأ اختيار العميل (raw.partyWall: جهة أو 'auto') ويعيد الحقول التي تُحفظ مع الأرض:
 * { partyWall, frontSetback, setbackScenario? }. 'auto' تُجرَّب فيه الجهتان عند التوليد.
 */
export function normalizePartyWall(raw, base) {
  const pick = raw?.partyWall;
  if (pick === undefined || pick === null || pick === '' || pick === 'none') return {};
  if (base.floors !== 1) throw Error('سيناريو الجدار الصامت للدور الأرضي الواحد فقط؛ لا يُطبَّق على دورين.');
  const sides = partySides(base);
  if (!sides.length) throw Error('لا حد جار جانبي مؤهل للجدار الصامت في هذه الأرض (الجانبان شارعان).');
  const frontM = raw.frontSetback === undefined || raw.frontSetback === null || raw.frontSetback === '' ? 4 : Number(raw.frontSetback);
  if (pick === 'auto') { groundScenario(base, sides[0], frontM); return { partyWall: 'auto', frontSetback: frontM }; }
  if (!sides.includes(pick)) throw Error(`الجهة ${SIDE_AR[pick] || pick} ليست حد جار جانبيًا مؤهلًا؛ المؤهل: ${sides.map(s => SIDE_AR[s]).join(' و')}.`);
  return { partyWall: pick, frontSetback: frontM, setbackScenario: groundScenario(base, pick, frontM) };
}

/** جهة الجدار الصامت في مستند مولَّد: الارتداد المخزن في doc.plot.setbacks = 0 على حد ليس شارعًا (أو null). */
export function partySideOf(doc, land) {
  doc = typeof doc === 'string' ? parseDoc(doc) : doc;
  const sb = doc?.plot?.setbacks; if (!sb || !land?.partyWall) return null;
  return partySides(land).find(s => sb[s] === 0) || null;
}

/** الأرض التي وُلّد بها تصميم: من السيناريو المحفوظ، أو (في «auto») من جهة الجدار الصامت المسجلة في التصميم. */
export function landForDesign(land, design) {
  if (land?.setbackScenario) return land;
  const side = design?.partySide || (design?.doc ? partySideOf(design.doc, land) : null);
  if (land?.partyWall === 'auto' && side) return { ...land, setbackScenario: groundScenario(land, side, land.frontSetback ?? 4) };
  return land;
}

const docOf = d => typeof d === 'string' ? parseDoc(d) : d;

/** المسافات الفعلية من وجه الجدار الخارجي إلى حد الملكية لكل جهة (الدور الأرضي، بلا أسوار)، مع المطلوب في السيناريو إن وُجد. */
export function clearanceReport(doc, land) {
  doc = docOf(doc);
  const g = wallClearances(doc, land, doc.levels[0].id), sc = land?.setbackScenario, front = land?.entries?.[0] ?? land?.entry;
  const want = sc ? { [front]: { min: sc.sides[front] - TOL, label: `≥ ${sc.sides[front]} م (أمامي)` }, [OPP[front]]: { min: sc.sides[OPP[front]] - TOL, label: `≥ ${sc.sides[OPP[front]]} م (خلفي)` }, [sc.silentSide]: { max: TOL, label: '0 م (جدار صامت على حد الجار)' } } : {};
  return Object.fromEntries(['n', 's', 'e', 'w'].map(s => {
    const v = Math.round(g[s] * 100) / 100, w = want[s];
    return [s, { side: s, sideAr: SIDE_AR[s], metres: v, street: (land?.streets || []).includes(s), required: w?.label || null, ok: !w ? null : (w.min == null || v >= w.min) && (w.max == null || v <= w.max) }];
  }));
}

/**
 * فحص المستند النهائي كاملًا (لا الدرجة): مخالفة إلزامية، علاقة محمية فاشلة (إضاءة، وصول، خصوصية، مسارات…)، الجدار الصامت بلا فتحات،
 * والارتدادات المقيسة. «complete» = لا قياس مفقود ولا تسمية مكررة؛ الدرجة لا تعوّض فقد الدليل.
 */
export function evaluatePlan(doc, land, { requirements = {} } = {}) {
  doc = docOf(doc);
  const reasons = [], missing = [];
  let findings = []; try { findings = reviewDesign(doc, { requirements, land, entry: land?.entries?.[0] }).findings; } catch (e) { missing.push('مراجعة المخطط: ' + e.message); }
  // البنود البلدية غير المتحققة (منسوب، مواقف، سور، ارتدادات بلا عرض شارع…) تحتاج بيانات موقع أو مرجعًا غير متحقق: «قيد المراجعة» تُعلن ولا تُعدّ نجاحًا
  // ولا فقد دليل للمسقط. الارتدادات نفسها تُقاس هنا مباشرة من وجه الجدار (clearanceReport). أي بند إلزامي آخر غير متحقق = دليل ناقص.
  const review = [];
  for (const f of findings) if (f.severity === 'mandatory') { if (f.state === 'violated') reasons.push('إلزامي: ' + f.title); else if (f.state === 'unverified') (/^municipal:/.test(f.id) ? review : missing).push((/^municipal:/.test(f.id) ? '' : 'إلزامي غير متحقق: ') + f.title); }
  const rel = measureRelations(doc);
  for (const r of rel) {
    if (!r.protected) continue;
    if (r.value == null) { missing.push(r.label); continue; }
    if ((r.kind === 'state' && r.value === 0) || (r.kind === 'count' && r.value > 0)) reasons.push(r.kind === 'count' ? `${r.label} = ${r.value}` : r.label);
  }
  if ((rel.duplicates || []).length) missing.push('تسميات مكررة: ' + rel.duplicates.join('، '));
  let clear = null; try { clear = clearanceReport(doc, land); } catch (e) { missing.push('ارتدادات: ' + e.message); }
  if (clear) for (const c of Object.values(clear)) if (c.ok === false) reasons.push(`ارتداد ${c.sideAr} ${c.metres} م والمطلوب ${c.required}`);
  if (land?.setbackScenario) { const s = inspectSilentWall(doc, land); if (!s.pass) reasons.push(s.reason || (s.openings?.length ? `${s.openings.length} فتحة على الجدار الصامت` : 'الكتلة لا تلامس حد الجار')); }
  let score = null; try { score = scorePlan(doc).total; } catch { missing.push('درجة الميزان'); }
  return { pass: !reasons.length, complete: !missing.length, score, reasons, missing, underReview: review, clearances: clear, reason: reasons[0] || (missing.length ? 'دليل ناقص: ' + missing[0] : null) };
}

const LIGHT = ['majlis', 'living', 'dining', 'kitchen', 'master', 'bedroom'];
/**
 * علاج الفتحات أثناء التوليد (سيناريو الجدار الصامت): الغرفة ذات الجدار الخارجي التي زجاجها دون 8٪ يُوسَّع زجاجها بالعملية الأصلية «glaze»
 * على جدرانها المواجهة للفراغ المفتوح. يُرفض التوسيع إن فتح نافذة على الجدار الصامت أو أضعف أي علاقة محمية (حارس صارم)، فلا تُحذف نافذة
 * ولا يُكسب فحص على حساب آخر. يعيد { doc, steps }.
 */
export function glazeForDaylight(doc, land) {
  doc = docOf(doc); const steps = [];
  for (let pass = 0; pass < 2; pass++) {
    const lv = analyzeDoc(doc).levels[0], dl = daylightOf(lv, doc);
    for (const r of lv.rooms.filter(r => LIGHT.includes(r.type) && !dl.get(r.id)?.pass && r.edges.some(e => e.exterior && e.length >= 1.6))) {
      const avoidWalls = land?.setbackScenario ? inspectSilentWall(doc, land).wallIds || [] : [];
      let c; try { c = scenarioCandidates(doc, { op: 'glaze', target: r.id, avoidWalls }).candidates[0]; } catch { c = null; }
      if (!c) continue;
      if (land?.setbackScenario && !inspectSilentWall(c.doc, land).pass) continue;
      let g; try { g = guardDocs(doc, c.doc, { strict: true }); } catch { g = null; }
      if (!g || g.protectedRegressed.length || g.newFailed.length || g.lost.length) continue;
      doc = c.doc; steps.push(c.desc);
    }
    if (!steps.length) break;
  }
  return { doc, steps };
}

/** توقيع التوزيع: موضع كل نوع غرفة (أمام/خلف × يمين/يسار بالنسبة للمدخل) وأزواج التجاور بالأبواب — مستقل عن المعرّفات والتشطيب. */
export function planSignature(doc) {
  doc = docOf(doc);
  const lv = analyzeDoc(doc).levels[0], front = doc.plot?.entry || doc.entry || 's';
  const rs = lv.rooms.filter(r => !r.unlabelled && !['corridor', 'lobby', 'storage'].includes(r.type));
  if (!rs.length) return '';
  const xs = rs.map(r => r.centroid.x), ys = rs.map(r => r.centroid.y), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const zone = r => { const dx = r.centroid.x - mx, dy = r.centroid.y - my; const depth = { s: dy, n: -dy, e: -dx, w: dx }[front], lat = { s: dx, n: -dx, e: dy, w: -dy }[front]; return (depth < 0 ? 'F' : 'B') + (lat < 0 ? 'L' : 'R'); };
  const place = [...new Set(['majlis', 'living', 'dining', 'kitchen', 'master'].flatMap(t => rs.filter(r => r.type === t).map(r => t + ':' + zone(r))))].sort();
  const T = new Map(lv.rooms.map(r => [r.id, r.type])), adj = new Set();
  for (const [id, edges] of lv.graph) for (const e of edges) { const a = T.get(id), b = T.get(e.to); if (a && b && a !== b && !['corridor', 'lobby'].includes(a) && !['corridor', 'lobby'].includes(b)) adj.add([a, b].sort().join('~')); }
  return place.join(',') + '|' + [...adj].sort().join(',');
}

/** بوابة البدائل: يمر كل تصميم بالفحص الكامل ثم يُستبعد المكرر توزيعًا؛ يعيد العدد المجتاز وأسباب الرفض. */
export function alternativesGate(designs, land, { requirements = {}, limit = GATE_SIZE } = {}) {
  const evals = new Map();
  const res = shortlist(designs, {
    limit,
    evaluate: d => { const e = evaluatePlan(d.doc, landForDesign(land, d), { requirements }); evals.set(d, e); return e; },
    signature: d => planSignature(d.doc),
  });
  const keys = new Set(res.alternatives.map(a => a.key));
  const dupes = designs.filter(d => evals.get(d)?.pass && evals.get(d)?.complete && !res.alternatives.some(a => a.plan === d) && keys.has(planSignature(d.doc)));
  const tally = {}; for (const r of res.rejected) for (const why of [...(evals.get(r.plan)?.reasons || []), ...(evals.get(r.plan)?.missing || []).map(m => 'دليل ناقص: ' + m)]) tally[why] = (tally[why] || 0) + 1;
  return { passed: res.alternatives.length, limit, alternatives: res.alternatives.map(a => ({ design: a.plan, score: a.score, signature: a.key, eval: evals.get(a.plan) })),
    rejected: res.rejected.map(r => ({ design: r.plan, eval: evals.get(r.plan) })), duplicates: dupes.length, missing: res.missing,
    topReasons: Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([reason, count]) => ({ reason, count })) };
}

export default { glazeForDaylight, partySideOf, partySides, normalizePartyWall, landForDesign, clearanceReport, evaluatePlan, planSignature, alternativesGate, SIDE_AR, GATE_SIZE };
