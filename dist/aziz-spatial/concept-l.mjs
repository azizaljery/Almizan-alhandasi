// AZIZ Spatial V2 — مولّد مفهوم L بمساحات دقيقة (معزول، يُفعَّل بمفتاح requirements.tweaks.spatial).
// الفكرة: لا يملأ غلافًا مستطيلًا. جناح أمامي عام بعمق محدد + ممر + ذراع خلفي خاص؛ عرض كل غرفة = مساحتها ÷ عمق الجناح،
// فتبقى المساحة المطلوبة (لا تضخم) ويصبح الركن الباقي فراغًا مقصودًا (ساحة/حديقة) لا هدرًا.
// الخرج بصيغة مرشحي المولّد نفسها فتمر على realizeLayout وبوابات المراجعة نفسها دون تخفيف سقف التضخم.
export const L_PARAMS = Object.freeze({ frontDepth: [5.2, 5.8, 6.4, 7.2, 8.0], hallW: [4.0, 4.8], armDepth: [4.6, 5.2, 5.8, 6.4, 7.0], gallery: 1.6, foyer: 2.8 });
// أصغر بُعد على جهة الباب لغرفة نوم بحمام، بحسب عمقها (قواعد score: صافي ≥ 2.9 للغرفة و3.35 للرئيسية بعد شريط الحمام أو بعد خصم عمقه)
const suiteMin = (b, depth) => (b.master ? (depth > 6.9 ? 4.3 : 5.6) : (depth > 5.4 ? 3.6 : 4.6));
const MINW = { majlis: 3.6, dining: 3.0, kitchen: 2.6, family: 3.4, suite: 3.2, maid: 2.6, driver: 2.6, office: 2.8, prayer: 2.4 };

/**
 * kit: { score, rulePenalty, snap, byRank } من villa-layout. يعيد مرشحي L (placed, circ, env) مرتبين بكلفتهم.
 * W وD: أبعاد المسطح القابل للبناء. لا يرفض إلا بقواعد score الأصلية (السقوف كما هي).
 */
export function lConcept(program, W, D, kit, { max = 12, orders = 2 } = {}) {
  const { score, rulePenalty, snap, byRank } = kit, P = L_PARAMS, out = [];
  const blocks = program.blocks.filter(b => !b.open);
  const suites = blocks.filter(b => b.kind === 'suite' && !b.guest).sort(byRank).reverse(); // الرئيسية أولًا
  const pub = blocks.filter(b => !suites.includes(b)).sort(byRank);
  if (!suites.length || !pub.length) return out;
  // k: عدد غرف النوم (غير الرئيسية) التي تنتقل إلى طرف الجناح الأمامي البعيد عن المدخل لتقصير الذراع وإظهار الفراغ
  const variants = [];
  for (let k = 0; k <= Math.min(3, suites.length - 1); k++) { const arm = suites.slice(0, suites.length - k), mv = suites.slice(suites.length - k); for (const f of orders > 1 ? [[...pub, ...mv], [...[...pub].reverse(), ...mv]] : [[...pub, ...mv]]) variants.push({ arm, F: f }); }
  const emit = (placed, circ, w, d, hw, X1, A, shape) => {
    const s = score(placed, circ, w, d, program); if (s === null) return;
    const rp = rulePenalty(placed, circ, w, d, program.rules, program.entry);
    const sg = shape + placed.map(p => p.block.kind[0] + Math.round(p.r.x0 / 3) + Math.round(p.r.y0 / 3)).sort().join('');
    out.push({ mode: 'L', placed, circ, raw: s, rp, pen: s + rp.base + Math.min(...rp.p), wh: hw, wl: 0, wr: w - hw, armW: A, spatial: true, lShape: shape, env: { w, d, ox: snap((W - w) / 2) }, pat: 'L|sp|' + sg, sig: 'L|sp|' + sg + '|' + Math.round(w) + 'x' + Math.round(d) });
  };
  // ذراع عمودي على الجناح الأمامي (طولي): عمود غرف على الجانب الأيسر ممره على الحافة الخارجية، والفراغ المقصود يمين الذراع
  for (const bd1 of P.frontDepth) for (const hw of P.hallW) for (const bd2 of P.armDepth) for (const { arm: arm0, F } of variants) {
    const colW = snap(P.gallery + bd2);
    if (hw < colW + 0.4 && false) continue;
    const fw = F.map(b => Math.max(snap(b.area / bd1), MINW[b.kind] || 2.6)), X1 = snap(hw + fw.reduce((a, v) => a + v, 0));
    const hs = arm0.map(b => snap(Math.max(b.area / bd2, b.kind === 'suite' && b.bath !== false ? suiteMin(b, bd2) : (MINW[b.kind] || 2.6))));
    const w = X1, d = snap(bd1 + P.gallery + hs.reduce((a, v) => a + v, 0));
    if (w > W + 1e-6 || d > D + 1e-6 || X1 - colW < 3.6 || hw < P.gallery + 1.2) continue;
    let x = hw; const placed = [];
    F.forEach((b, i) => { placed.push({ block: b, r: { x0: x, y0: 0, x1: x + fw[i], y1: bd1 }, door: 'y1' }); x += fw[i]; });
    let y = bd1 + P.gallery; arm0.forEach((b, i) => { placed.push({ block: b, r: { x0: P.gallery, y0: y, x1: P.gallery + bd2, y1: y + hs[i] }, door: 'x0' }); y += hs[i]; });
    // ممر الواجهة الأمامية الداخلية تحت الجناح الأمامي (يصل الصالة بغرف الجناح) وممر الذراع على الحافة اليسرى
    const circ = [{ id: 'foyer', r: { x0: 0, y0: 0, x1: hw, y1: P.foyer } }, { id: 'hall', r: { x0: 0, y0: P.foyer, x1: hw, y1: bd1 } }, { id: 'gallery', r: { x0: 0, y0: bd1, x1: X1, y1: bd1 + P.gallery } }, { id: 'gallery-arm', r: { x0: 0, y0: bd1 + P.gallery, x1: P.gallery, y1: d } }];
    // غرف الجناح الأمامي تفتح على الصالة (الأولى) أو على ممر خلفي: يُستعاض بممر عرضي رفيع خلف الجناح الأمامي من حدود الذراع إلى X1
    emit(placed, circ, w, d, hw, X1, colW, 'col');
  }
  for (const bd1 of P.frontDepth) for (const hw of P.hallW) for (const bd2 of P.armDepth) for (const { arm: arm0, F } of variants) {
    // عرض الغرفة = مساحتها ÷ عمق الجناح، وبحد أدنى لنوعها (والجناح بحمام يحتاج عرضًا أكبر من عمق ضيق)
    const wOf = (b, depth) => snap(Math.max(b.area / depth, MINW[b.kind] || 2.6, b.kind === 'suite' && b.bath !== false ? suiteMin(b, depth) : 0));
    const fw = F.map(b => wOf(b, bd1)), aw = arm0.map(b => wOf(b, bd2));
    const X1 = snap(hw + fw.reduce((a, v) => a + v, 0)), A = snap(aw.reduce((a, v) => a + v, 0));
    const w = Math.max(X1, A), d = snap(bd1 + P.gallery + bd2);
    if (w > W + 1e-6 || d > D + 1e-6) continue;
    // L حقيقية: الذراع أقصر من الجناح الأمامي بفارق يُشكّل فراغًا مفتوحًا (≥ 3.6 م)، وإلا فالشكل مستطيل
    if (X1 - A < 3.6) continue;
    let x = hw; const placed = [];
    F.forEach((b, i) => { placed.push({ block: b, r: { x0: x, y0: 0, x1: x + fw[i], y1: bd1 }, door: 'y1' }); x += fw[i]; });
    x = 0; arm0.forEach((b, i) => { placed.push({ block: b, r: { x0: x, y0: bd1 + P.gallery, x1: x + aw[i], y1: d }, door: 'y0' }); x += aw[i]; });
    const circ = [{ id: 'foyer', r: { x0: 0, y0: 0, x1: hw, y1: P.foyer } }, { id: 'hall', r: { x0: 0, y0: P.foyer, x1: hw, y1: bd1 } }, { id: 'gallery', r: { x0: 0, y0: bd1, x1: X1, y1: bd1 + P.gallery } }];
    emit(placed, circ, w, d, hw, X1, A, 'row');
  }
  out.sort((a, b) => a.pen - b.pen);
  const seen = new Set(), res = [];
  for (const c of out) { if (seen.has(c.pat)) continue; seen.add(c.pat); res.push(c); if (res.length >= max) break; }
  return res;
}
export default { lConcept, L_PARAMS };
