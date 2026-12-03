// استيراد مخطط قائم (DXF من أي برنامج رسم، أو خطوط PDF متجهي) وتحويله إلى هندسة قابلة للتحرير في المرسم (mizan-draw/1).
// الطريقة: خطوط ← أزواج متوازية متقاربة (وجها جدار) ← جدار بمحور وسماكة؛ النصوص التي تحمل أسماء غرف ← تسميات.
// تحويل أولي يُعرض تقريره بصدق: ما فُهم جدارًا، وما بقي خطوطًا لم تُفهم، والوحدة المفترضة. لا يُخترع شيء غير مرسوم.
// الصورة النقطية (JPG/PNG/PDF ممسوح) لا تُحوَّل هنا: تحتاج تعرّفًا على الصورة لم يُبنَ بعد.
import { createDoc, applyCommandInPlace } from './doc.mjs';
import { analyzeDoc } from './digest.mjs';
import { classifyLayer, roomTypeOf } from './import-standards.mjs';

export const IMPORT_VERSION = 'plan-import/2';
export const IMPORT_LIMITS = Object.freeze({ minT: .07, maxT: .5, minLen: .2, angleDeg: 2, overlap: .5, snap: .12, maxSegments: 20000 });

// ------------------------------------------------------------------------------------------ قراءة DXF
const UNITS = { 1: .0254, 2: .3048, 4: .001, 5: .01, 6: 1 }; // $INSUNITS → متر
/**
 * يقرأ ملف DXF نصيًا (R12–R2018): الخطوط (LINE، LWPOLYLINE، POLYLINE/VERTEX) والنصوص (TEXT، MTEXT)، ويفك الكتل (INSERT) بتحويلاتها
 * (الموضع، المقياس 41/42، الدوران 50، نقطة الأساس) حتى 4 مستويات تداخل؛ كيان الكتلة على الطبقة «0» يرث طبقة الإدراج (قاعدة AutoCAD).
 * يحصي ما لا يُقرأ هندسيًا: DIMENSION، HATCH، ACAD_PROXY_ENTITY (كائنات AutoCAD Architecture غير مفكوكة)، الأقواس داخل الخطوط المتعددة.
 */
export function readDxf(text) {
  const lines = String(text).split(/\r?\n/), pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([parseInt(lines[i], 10), lines[i + 1].trim()]);
  let units = null, measurement = null, section = null;
  for (let i = 0; i < pairs.length; i++) if (pairs[i][0] === 9) { const v = pairs[i + 1]; if (pairs[i][1] === '$INSUNITS' && v?.[0] === 70) units = UNITS[+v[1]] ?? null; if (pairs[i][1] === '$MEASUREMENT' && v?.[0] === 70) measurement = +v[1] === 1 ? 'metric' : 'imperial'; }
  // تقطيع الكيانات في ENTITIES وBLOCKS
  const ents = [], blocksDef = new Map(); let ent = null, curBlock = null;
  const flush = () => { if (!ent) return; if (section === 'BLOCKS' && curBlock && !['BLOCK', 'ENDBLK'].includes(ent.type)) curBlock.ents.push(ent); else if (section === 'ENTITIES') ents.push(ent); ent = null; };
  for (let i = 0; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 0 && v === 'SECTION') { flush(); section = pairs[i + 1]?.[1]; continue; }
    if (c === 0 && v === 'ENDSEC') { flush(); section = null; continue; }
    if (section !== 'ENTITIES' && section !== 'BLOCKS') continue;
    if (c === 0) { flush(); ent = { type: v, g: [] }; if (section === 'BLOCKS' && v === 'BLOCK') curBlock = { ents: [], name: null, base: { x: 0, y: 0 } }; if (section === 'BLOCKS' && v === 'ENDBLK') { if (curBlock?.name) blocksDef.set(curBlock.name, curBlock); curBlock = null; } continue; }
    if (ent) { ent.g.push([c, v]); if (ent.type === 'BLOCK' && curBlock) { if (c === 2) curBlock.name = v; if (c === 10) curBlock.base.x = +v; if (c === 20) curBlock.base.y = +v; } }
  }
  flush();
  const get = (e, c, d = null) => { const x = e.g.find(p => p[0] === c); return x ? x[1] : d; };
  const segs = [], texts = [], blocks = [], arcs = [], skipped = { DIMENSION: 0, HATCH: 0, ACAD_PROXY_ENTITY: 0, arcs: 0, nestedTooDeep: 0 }, proxyLayers = {};
  const emit = (list, M, inheritLayer, depth) => {
    let poly = null;
    const P = (x, y) => ({ x: M[0] * x + M[2] * y + M[4], y: M[1] * x + M[3] * y + M[5] });
    const layerOf = e => { const l = get(e, 8, '0'); return l === '0' && inheritLayer ? inheritLayer : l; };
    const flushPoly = () => { if (poly && poly.pts.length > 1) for (let k = 0; k < poly.pts.length - (poly.closed ? 0 : 1); k++) segs.push({ a: poly.pts[k], b: poly.pts[(k + 1) % poly.pts.length], layer: poly.layer, block: poly.block }); poly = null; };
    for (const e of list) {
      const layer = layerOf(e), block = depth > 0 ? inheritLayer || true : null;
      if (e.type === 'LINE') segs.push({ a: P(+get(e, 10), +get(e, 20)), b: P(+get(e, 11), +get(e, 21)), layer, block });
      else if (e.type === 'LWPOLYLINE') {
        const pts = []; let cur = null;
        for (const [c, v] of e.g) { if (c === 10) { cur = { x: +v, y: 0 }; pts.push(cur); } else if (c === 20 && cur) cur.y = +v; else if (c === 42 && +v !== 0) skipped.arcs++; }
        const closed = (+get(e, 70, 0) & 1) === 1, Q = pts.map(q => P(q.x, q.y));
        for (let k = 0; k < Q.length - (closed ? 0 : 1); k++) segs.push({ a: Q[k], b: Q[(k + 1) % Q.length], layer, block });
      } else if (e.type === 'POLYLINE') { flushPoly(); poly = { pts: [], closed: (+get(e, 70, 0) & 1) === 1, layer, block }; }
      else if (e.type === 'VERTEX' && poly) poly.pts.push(P(+get(e, 10), +get(e, 20)));
      else if (e.type === 'SEQEND') flushPoly();
      else if (e.type === 'ARC') { const c = P(+get(e, 10), +get(e, 20)), sc0 = Math.hypot(M[0], M[1]); arcs.push({ c, r: +get(e, 40) * sc0, a0: +get(e, 50), a1: +get(e, 51), layer, block }); }
      else if (e.type === 'TEXT' || e.type === 'MTEXT') { const t = (e.g.filter(p => p[0] === 1 || p[0] === 3).map(p => p[1]).join('') || '').replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\P/g, ' ').replace(/\{\\[^;]*;|\}/g, '').replace(/\\[A-Za-z][^;]*;/g, '').trim(); if (t) texts.push({ p: P(+get(e, 10), +get(e, 20)), text: t, layer }); }
      else if (e.type === 'INSERT') {
        const name = get(e, 2, ''), def = blocksDef.get(name), ip = P(+get(e, 10, 0), +get(e, 20, 0));
        blocks.push({ p: ip, name, layer, depth });
        if (!def) continue; if (depth >= 4) { skipped.nestedTooDeep++; continue; }
        const sx = +get(e, 41, 1) || 1, sy = +get(e, 42, 1) || 1, r = (+get(e, 50, 0) || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        const L = [c * sx, s * sx, -s * sy, c * sy, 0, 0]; L[4] = +get(e, 10, 0) - (L[0] * def.base.x + L[2] * def.base.y); L[5] = +get(e, 20, 0) - (L[1] * def.base.x + L[3] * def.base.y);
        const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
        emit(def.ents, mul(M, L), layer, depth + 1);
      } else if (e.type in skipped) { skipped[e.type]++; if (e.type === 'ACAD_PROXY_ENTITY') proxyLayers[layer] = (proxyLayers[layer] || 0) + 1; }
    }
    flushPoly();
  };
  emit(ents, [1, 0, 0, 1, 0, 0], null, 0);
  return { segments: segs.filter(s => [s.a.x, s.a.y, s.b.x, s.b.y].every(Number.isFinite)), arcs: arcs.filter(a => Number.isFinite(a.r) && a.r > 0), texts, units, measurement, inserts: blocks.filter(k => k.depth === 0).length, blocks: blocks.filter(k => k.depth === 0), skipped, proxyLayers };
}

// ------------------------------------------------------------------------------------------ خطوط ← جدران
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y }), len = v => Math.hypot(v.x, v.y);
/** يحدد معامل التحويل إلى متر: من وحدة الملف، أو من عرض معروف يدخله العميل، أو تخمين من حجم الرسم (يُعلن). */
export function scaleOf({ segments, units }, { knownWidthM = null } = {}) {
  const xs = segments.flatMap(s => [s.a.x, s.b.x]), w = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  if (knownWidthM > 0 && w > 0) return { k: knownWidthM / w, basis: `من العرض الذي أدخلته (${knownWidthM} م)` };
  if (units) return { k: units, basis: 'من وحدة الملف' };
  if (w > 2000) return { k: .001, basis: 'خُمّنت مليمترًا (الرسم كبير)' };
  if (w > 200) return { k: .01, basis: 'خُمّنت سنتيمترًا' };
  return { k: 1, basis: 'خُمّنت مترًا' };
}

/** يزاوج الخطوط المتوازية المتقاربة إلى جدران. يعيد { walls:[{a,b,t}], unpaired, mode }. */
export function segmentsToWalls(segments, L = IMPORT_LIMITS) {
  const S = segments.map(s => { const d = sub(s.b, s.a), l = len(d); return { ...s, l, u: { x: d.x / (l || 1), y: d.y / (l || 1) } }; }).filter(s => s.l >= L.minLen).slice(0, L.maxSegments);
  const used = new Set(), walls = [], cos = Math.cos(L.angleDeg * Math.PI / 180);
  const order = S.map((s, i) => i).sort((i, j) => S[j].l - S[i].l);
  for (const i of order) {
    if (used.has(i)) continue; const A = S[i]; let best = null;
    for (let j = 0; j < S.length; j++) {
      if (j === i || used.has(j)) continue; const B = S[j];
      if (Math.abs(A.u.x * B.u.x + A.u.y * B.u.y) < cos) continue;
      const n = { x: -A.u.y, y: A.u.x }, dist = Math.abs((B.a.x - A.a.x) * n.x + (B.a.y - A.a.y) * n.y);
      if (dist < L.minT || dist > L.maxT) continue;
      const p = q => (q.x - A.a.x) * A.u.x + (q.y - A.a.y) * A.u.y;
      const lo = Math.max(0, Math.min(p(B.a), p(B.b))), hi = Math.min(A.l, Math.max(p(B.a), p(B.b))), ov = hi - lo;
      if (ov < L.overlap * Math.min(A.l, B.l)) continue;
      const score = ov - dist; if (!best || score > best.score) best = { j, dist, lo, hi, score, n, sign: Math.sign((B.a.x - A.a.x) * n.x + (B.a.y - A.a.y) * n.y) || 1 };
    }
    if (!best) continue;
    used.add(i); used.add(best.j);
    const off = { x: best.n.x * best.sign * best.dist / 2, y: best.n.y * best.sign * best.dist / 2 };
    walls.push({ a: { x: A.a.x + A.u.x * best.lo + off.x, y: A.a.y + A.u.y * best.lo + off.y }, b: { x: A.a.x + A.u.x * best.hi + off.x, y: A.a.y + A.u.y * best.hi + off.y }, t: Math.round(best.dist * 100) / 100 });
  }
  const unpaired = S.filter((s, i) => !used.has(i));
  // رسم بخط واحد للجدار (بلا وجهين): الخطوط نفسها محاور جدران بسماكة افتراضية معلنة
  if (walls.length < .2 * S.length / 2 && S.length >= 4) return { walls: S.map(s => ({ a: s.a, b: s.b, t: .2 })), unpaired: [], mode: 'single-line' };
  return { walls, unpaired, mode: 'double-line' };
}

/** يلحم الأطراف: كل طرف قريب من محور جدار غير موازٍ يُنقل إلى نقطة تقاطع المحورين (زاوية L أو التقاء T)، بلا متوسطات تقديرية. */
export function snapWalls(walls, tol = IMPORT_LIMITS.snap) {
  const W = walls.map(w => ({ ...w, a: { ...w.a }, b: { ...w.b } }));
  const dir = w => { const d = sub(w.b, w.a), l = len(d); return { x: d.x / (l || 1), y: d.y / (l || 1), l }; };
  const cross = (u, v) => u.x * v.y - u.y * v.x;
  for (const w of W) for (const end of ['a', 'b']) {
    const p = w[end], u = dir(w); let best = null;
    for (const o of W) {
      if (o === w) continue; const v = dir(o), den = cross(u, v); if (Math.abs(den) < .2) continue;
      const q = sub(o.a, w.a), t = cross(q, v) / den, X = { x: w.a.x + u.x * t, y: w.a.y + u.y * t };
      const along = (X.x - o.a.x) * v.x + (X.y - o.a.y) * v.y, reach = w.t / 2 + o.t / 2 + tol;
      if (along < -reach || along > v.l + reach) continue;
      const d = len(sub(p, X)); if (d <= reach && (!best || d < best.d)) best = { d, X, o, along, v };
    }
    if (best) { w[end] = best.X; const o = best.o; // الطرف المقابل للجدار الآخر يُمد إلى الزاوية إن كان قريبًا
      for (const e2 of ['a', 'b']) if (len(sub(o[e2], best.X)) <= o.t / 2 + w.t / 2 + tol) o[e2] = { ...best.X }; }
  }
  // الجدار الأفقي/الرأسي قبل اللحام يبقى كذلك: نقل طرفه إلى تقاطع جدار آخر لا يُميله (تقاطع الجدار المجاور قد يُحسب على وجهه لا محوره)
  W.forEach((w, i) => { const o = walls[i]; if (Math.abs(o.a.y - o.b.y) < 1e-6) { w.a.y = o.a.y; w.b.y = o.a.y; } else if (Math.abs(o.a.x - o.b.x) < 1e-6) { w.a.x = o.a.x; w.b.x = o.a.x; } });
  return W.filter(w => len(sub(w.b, w.a)) >= .05);
}

/** الجدار شبه الأفقي/الرأسي (ميل ≤ 2°) يُعدَّل أفقيًا/رأسيًا تمامًا حول منتصفه (أطراف مشطوفة في الرسم الأصلي تميل المحور). */
export function orthogonalize(walls, deg = 2) {
  const k = Math.tan(deg * Math.PI / 180);
  return walls.map(w => { const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y;
    if (Math.abs(dy) <= Math.abs(dx) * k) { const y = (w.a.y + w.b.y) / 2; return { ...w, a: { x: w.a.x, y }, b: { x: w.b.x, y } }; }
    if (Math.abs(dx) <= Math.abs(dy) * k) { const x = (w.a.x + w.b.x) / 2; return { ...w, a: { x, y: w.a.y }, b: { x, y: w.b.y } }; }
    return w; });
}

export function openingRects(evidence) {
  // مستطيل = خطان متوازيان من طبقة الفتحة نفسها بطول متساوٍ ومتحاذيان، والمسافة بينهما سماكة جدار. الإقران بالأزواج لا بالاتصال،
  // فالباب الملاصق لباب آخر أو لنافذة يبقى مستطيلًا مستقلًا.
  const E = evidence.map(e => { const d = sub(e.b, e.a), l = len(d); return { ...e, src: e, l, u: { x: d.x / (l || 1), y: d.y / (l || 1) } }; })
    .filter(e => e.l >= .5 && (Math.abs(e.u.x) > .999 || Math.abs(e.u.y) > .999));
  const used = new Set(), out = [];
  for (let i = 0; i < E.length; i++) {
    if (used.has(i)) continue; const A = E[i], n = { x: -A.u.y, y: A.u.x }; let best = null;
    for (let j = 0; j < E.length; j++) {
      if (j === i || used.has(j) || E[j].role !== A.role) continue; const B = E[j];
      if (Math.abs(A.u.x * B.u.x + A.u.y * B.u.y) < .999 || Math.abs(A.l - B.l) > .06) continue;
      const dist = Math.abs((B.a.x - A.a.x) * n.x + (B.a.y - A.a.y) * n.y); if (dist < IMPORT_LIMITS.minT || dist > IMPORT_LIMITS.maxT) continue;
      const p = q => (q.x - A.a.x) * A.u.x + (q.y - A.a.y) * A.u.y, lo = Math.min(p(B.a), p(B.b)), hi = Math.max(p(B.a), p(B.b));
      if (Math.abs(lo) > .06 || Math.abs(hi - A.l) > .06) continue;
      if (!best || dist > best.dist) best = { j, dist, B };
    }
    if (!best) continue; used.add(i); used.add(best.j);
    const w = A.l; if (w > (A.role === 'window' ? 6 : 3) || w < 2 * best.dist) continue;
    const ca = { x: (A.a.x + A.b.x) / 2, y: (A.a.y + A.b.y) / 2 }, cb = { x: (best.B.a.x + best.B.b.x) / 2, y: (best.B.a.y + best.B.b.y) / 2 };
    out.push({ c: { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 }, u: Math.abs(A.u.x) > .5 ? { x: 1, y: 0 } : { x: 0, y: 1 }, w, t: best.dist, role: A.role, layer: A.layer, segs: [A.src, best.B.src] });
  }
  return out;
}

/**
 * فتحة مرسومة عند طرف جدار (بينه وبين جدار متعامد) لا تقع في فجوة بين جدارين على خط واحد، فلا يراها دمج الفجوات:
 * يُمد الجدار عبر مستطيل الفتحة وتُسجَّل فجوة بموضعها، فتُنشأ الفتحة بدليلها ويُغلق الفراغ. الفتحة التي لا يحاذيها أي جدار
 * وطرفاها على جدارين يُنشأ لها جدار بسماكتها. لا شيء بلا دليل من طبقة فتحات.
 */
export function extendToOpenings(walls, rects) {
  const W = walls.map(w => ({ ...w, a: { ...w.a }, b: { ...w.b }, gaps: [...(w.gaps || [])] }));
  const axisOf = w => { const d = sub(w.b, w.a), l = len(d); return { u: { x: d.x / (l || 1), y: d.y / (l || 1) }, l }; };
  for (const r of rects) {
    const ra = { x: r.c.x - r.u.x * r.w / 2, y: r.c.y - r.u.y * r.w / 2 }, rb = { x: r.c.x + r.u.x * r.w / 2, y: r.c.y + r.u.y * r.w / 2 };
    const cands = [];
    for (const w of W) {
      const { u, l } = axisOf(w); if (Math.abs(u.x * r.u.x + u.y * r.u.y) < .98) continue;
      const off = Math.abs((r.c.x - w.a.x) * -u.y + (r.c.y - w.a.y) * u.x); if (off > Math.max(w.t, r.t) / 2 + .06) continue;
      const p = q => (q.x - w.a.x) * u.x + (q.y - w.a.y) * u.y, lo = Math.min(p(ra), p(rb)), hi = Math.max(p(ra), p(rb));
      if (lo >= -.05 && hi <= l + .05) { cands.length = 0; cands.push({ inside: true }); break; } // داخل جدار: فجوته تعالجها الأدلة
      const gapEnd = hi <= .05 ? -hi : lo >= l - .05 ? lo - l : null; // المسافة بين طرف الجدار والفتحة
      if (gapEnd == null || gapEnd > .35) continue;
      cands.push({ w, u, l, lo, hi, side: hi <= .05 ? 'a' : 'b', gapEnd });
    }
    if (cands.some(c => c.inside)) continue;
    // فتحة بين جدارين على خط واحد: يتولاها دمج الفجوات
    if (cands.filter(c => c.side === 'a').length && cands.filter(c => c.side === 'b').length) continue;
    const c = cands.sort((x, y) => x.gapEnd - y.gapEnd)[0];
    const gap = { kind: r.role, a: { ...ra }, b: { ...rb }, w: Math.round(r.w * 100) / 100, fromRect: true };
    if (c) { const ext = c.side === 'a' ? c.lo : c.hi, P = { x: c.w.a.x + c.u.x * ext, y: c.w.a.y + c.u.y * ext }; c.w[c.side] = P; c.w.gaps.push(gap); continue; }
    W.push({ a: { ...ra }, b: { ...rb }, t: Math.round(r.t * 100) / 100, gaps: [gap], fromOpening: true });
  }
  return W;
}

/** الخطوط المفردة غير المزدوجة التي يلامس طرفاها جدارين، ولا تكون وجهًا ثانيًا لجدار قائم: { a, b, t, single: true } */
export function bridgingLines(unpaired, walls) {
  const ts = walls.map(w => w.t).sort((x, y) => x - y), t = ts.length ? ts[ts.length >> 1] : .15, out = [];
  const segD = (q, w) => { const d = sub(w.b, w.a), L2 = d.x * d.x + d.y * d.y || 1, k = Math.max(0, Math.min(1, ((q.x - w.a.x) * d.x + (q.y - w.a.y) * d.y) / L2)); return len(sub(q, { x: w.a.x + d.x * k, y: w.a.y + d.y * k })); };
  for (const s of unpaired) {
    const d = sub(s.b, s.a), l = len(d); if (l < .8) continue; const u = { x: d.x / l, y: d.y / l };
    const touches = q => walls.some(w => segD(q, w) <= w.t / 2 + .35);
    if (!touches(s.a) || !touches(s.b)) continue;
    const face = walls.some(w => { const e = sub(w.b, w.a), m = len(e); if (m < 1e-6 || Math.abs((e.x * u.x + e.y * u.y) / m) < .98) return false;
      if (Math.abs((s.a.x - w.a.x) * -e.y / m + (s.a.y - w.a.y) * e.x / m) > IMPORT_LIMITS.maxT) return false;
      const p = q => ((q.x - w.a.x) * e.x + (q.y - w.a.y) * e.y) / m, lo = Math.max(0, Math.min(p(s.a), p(s.b))), hi = Math.min(m, Math.max(p(s.a), p(s.b))); return hi - lo > .3 * l; });
    if (face) continue;
    // وجه جدار قائم على الخط نفسه (امتداد لجدار انقطع وجهه الآخر): يُؤخذ على محور ذلك الجدار وبسماكته لا كجدار جديد مزاح
    const host = walls.map(w => { const e = sub(w.b, w.a), m = len(e); if (m < 1e-6 || Math.abs((e.x * u.x + e.y * u.y) / m) < .98) return null;
      const off = (s.a.x - w.a.x) * -e.y / m + (s.a.y - w.a.y) * e.x / m; return Math.abs(off) <= w.t / 2 + .02 ? { w, off, n: { x: -e.y / m, y: e.x / m } } : null; }).filter(Boolean)[0];
    if (host) { const sh = { x: -host.n.x * host.off, y: -host.n.y * host.off }; out.push({ a: { x: s.a.x + sh.x, y: s.a.y + sh.y }, b: { x: s.b.x + sh.x, y: s.b.y + sh.y }, t: host.w.t, single: true }); }
    else out.push({ a: { ...s.a }, b: { ...s.b }, t, single: true });
  }
  return out;
}

/** يدمج الجدران المتتالية على خط واحد وبالسماكة نفسها (قطع جدار واحد مرسوم على أجزاء). */
export function mergeCollinear(walls, tol = .02, maxGap = 0) {
  const W = walls.map(w => ({ ...w })); let changed = true;
  while (changed) { changed = false;
    outer: for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) {
      const A = W[i], B = W[j]; if (Math.abs(A.t - B.t) > .02) continue;
      const d = sub(A.b, A.a), l = len(d); if (l < 1e-6) continue; const u = { x: d.x / l, y: d.y / l }, n = { x: -u.y, y: u.x };
      const off = q => Math.abs((q.x - A.a.x) * n.x + (q.y - A.a.y) * n.y); if (off(B.a) > tol || off(B.b) > tol) continue;
      const p = q => (q.x - A.a.x) * u.x + (q.y - A.a.y) * u.y, pb = [p(B.a), p(B.b)];
      // فجوة بين قطعتين على خط واحد بعرض فتحة (باب/نافذة) تُجسَر وتُسجَّل فتحة؛ الأبعد من ذلك جداران منفصلان
      const gapLo = Math.max(...pb) < 0 ? Math.max(...pb) : l, gapHi = Math.max(...pb) < 0 ? 0 : Math.min(...pb), gap = gapHi - gapLo;
      if (gap > maxGap) continue;
      const lo = Math.min(0, ...pb), hi = Math.max(l, ...pb);
      const shift = q => q - lo, gaps = [...(A.gaps || []).map(g => ({ ...g, at: shift(g.at) })), ...(B.gaps || []).map(g => ({ ...g, at: shift(g.at + (Math.min(...pb) - (B.a && p(B.a) <= p(B.b) ? 0 : 0))) }))];
      if (gap > .5) gaps.push({ at: shift((gapLo + gapHi) / 2), w: Math.round(gap * 100) / 100, a: { x: A.a.x + u.x * gapLo, y: A.a.y + u.y * gapLo }, b: { x: A.a.x + u.x * gapHi, y: A.a.y + u.y * gapHi } });
      W[i] = { a: { x: A.a.x + u.x * lo, y: A.a.y + u.y * lo }, b: { x: A.a.x + u.x * hi, y: A.a.y + u.y * hi }, t: A.t, gaps, ...(A.single && B.single ? { single: true } : A.single || B.single || A.extended || B.extended ? { extended: true } : {}) }; W.splice(j, 1); changed = true; break outer;
    }
  }
  return W;
}


/**
 * يبني مستند mizan-draw/1 من خطوط ونصوص — نسخة تحتاج مراجعة، لا مخطط معتمد. يعيد { doc, report }.
 * المبادئ: (1) دور كل خط من تصنيف طبقته الموثق (import-standards) وإلا من الهندسة وحدها بثقة أقل؛ (2) الأثاث والأبعاد والأسقف والأسطح
 * والتهشير والموقع مستبعدة؛ (3) الجدار = زوج خطوط متوازية بسماكة جدار؛ (4) الفتحة تُنشأ فقط بدليل (طبقة باب/نافذة/فتحة أو كتلة داخل الفجوة)،
 * والفجوة بلا دليل تبقى «اقتراح فتحة» في التقرير لا عنصرًا؛ (5) لكل عنصر ثقته ومصدره؛ (6) فحص معقولية الوحدة والمقياس.
 */
export function linesToDoc(src, { title = 'مخطط مستورد', knownWidthM = null, originalHash = null } = {}) {
  const { segments, texts = [], units = null, blocks = [], arcs = [], skipped = {}, proxyLayers = {}, measurement = null } = src;
  if (!segments.length) throw Object.assign(new Error('لا خطوط في الملف يمكن تحويلها إلى جدران.'), { code: 'NO_LINES' });
  // 1) تصنيف الطبقات
  const layerInfo = new Map();
  for (const sg of segments) if (!layerInfo.has(sg.layer)) layerInfo.set(sg.layer, { ...classifyLayer(sg.layer), segments: 0 });
  for (const sg of segments) layerInfo.get(sg.layer).segments++;
  const roleOf = sg => layerInfo.get(sg.layer).role;
  const wallSegs = segments.filter(sg => roleOf(sg) === 'wall' && !sg.block), hasWallLayers = wallSegs.length >= 4;
  // بلا طبقات جدران معروفة: الهندسة وحدها على الخطوط غير المصنفة (لا على الأثاث/الأبعاد/الأسقف…)، وخارج الكتل
  const candidates = hasWallLayers ? wallSegs : segments.filter(sg => roleOf(sg) === 'unknown' && !sg.block);
  const excluded = {}; for (const sg of segments) if (!candidates.includes(sg)) { const r = roleOf(sg); excluded[r] = (excluded[r] || 0) + 1; }
  const base = candidates.length ? candidates : segments;
  // 2) المقياس والأصل
  const sc = scaleOf({ segments: base, units }, { knownWidthM });
  const bx = base.flatMap(q => [q.a.x, q.b.x]), by = base.flatMap(q => [q.a.y, q.b.y]), x0 = Math.min(...bx), y0 = Math.min(...by);
  const P = p => ({ x: Math.round((p.x - x0) * sc.k * 1000) / 1000, y: Math.round((p.y - y0) * sc.k * 1000) / 1000 });
  const segM = base.map(sg => ({ a: P(sg.a), b: P(sg.b), layer: sg.layer }));
  // 4) أدلة الفتحات: خطوط طبقات الأبواب/النوافذ/الفتحات (ومنها الكتل المفكوكة) ومواضع الكتل على تلك الطبقات
  const evidence = segments.filter(sg => ['door', 'window', 'opening'].includes(roleOf(sg))).map(sg => ({ a: P(sg.a), b: P(sg.b), role: roleOf(sg), layer: sg.layer }))
    .concat(blocks.map(k => ({ a: P(k.p), b: P(k.p), role: classifyLayer(k.layer).role, layer: k.layer, name: k.name })).filter(k => ['door', 'window', 'opening'].includes(k.role) || /door|dør|tür|porte|باب|window|vindue|fenster|نافذ/i.test(k.name || '')));
  // 3) الجدران من الهندسة، ثم الفتحات المرسومة مستطيلًا في سماكة الجدار عند طرفه (باب/نافذة بين نهاية جدار وجدار متعامد)
  const rects = openingRects(evidence), rectSegs = new Set(rects.flatMap(r => r.segs)), looseEv = evidence.filter(e => !rectSegs.has(e));
  const pw = segmentsToWalls(segM), w0 = extendToOpenings(orthogonalize(pw.walls), rects);
  // خط مفرد على طبقة جدار موثقة يصل بين جدارين (قاطع خفيف أو حد مفتوح مرسوم بخط): جدار بثقة منخفضة يُغلق الحد ويُعلن في التقرير
  const single = hasWallLayers && pw.mode === 'double-line' ? bridgingLines(pw.unpaired || [], w0) : [];
  const walls = snapWalls(mergeCollinear([...w0, ...single], .03, 3.2));
  const extentW = (Math.max(...bx) - Math.min(...bx)) * sc.k, extentD = (Math.max(...by) - Math.min(...by)) * sc.k;
  const ts = walls.map(w => w.t).sort((x, y) => x - y), medT = ts.length ? ts[ts.length >> 1] : null;
  const checks = [
    { id: 'units', ok: !!units || !!knownWidthM, text: units ? `وحدة الملف معلنة ($INSUNITS)${measurement ? '، نظام ' + (measurement === 'metric' ? 'متري' : 'إمبراطوري') : ''}` : knownWidthM ? 'المقياس من العرض الذي أدخلته' : 'الوحدة غير معلنة؛ ' + sc.basis },
    { id: 'extent', ok: extentW >= 3 && extentW <= 300 && extentD >= 3 && extentD <= 300, text: `أبعاد الرسم ${Math.round(extentW * 10) / 10} × ${Math.round(extentD * 10) / 10} م` },
    { id: 'thickness', ok: medT == null ? null : medT >= .07 && medT <= .5, text: medT == null ? 'لا جدران لقياس السماكة' : `وسيط سماكة الجدران ${Math.round(medT * 100)} سم` },
  ];
  const doc = createDoc({ title: `${title} (مستورد — يحتاج مراجعة)` }), level = doc.levels[0].id;
  const els = { walls: [], openings: [], labels: [] }, suggestions = []; let refused = 0;
  const inGap = (e, g) => { const mx = (g.a.x + g.b.x) / 2, my = (g.a.y + g.b.y) / 2; return [e.a, e.b].some(q => Math.hypot(q.x - mx, q.y - my) <= g.w / 2 + .6); };
  const sx0 = Math.min(...segM.flatMap(q => [q.a.x, q.b.x])), sx1 = Math.max(...segM.flatMap(q => [q.a.x, q.b.x])), sy0 = Math.min(...segM.flatMap(q => [q.a.y, q.b.y])), sy1 = Math.max(...segM.flatMap(q => [q.a.y, q.b.y]));
  const onEdge = w => [[w.a.x, w.b.x, sx0], [w.a.x, w.b.x, sx1]].some(([p, q, e]) => Math.abs(p - e) < .4 && Math.abs(q - e) < .4) || [[w.a.y, w.b.y, sy0], [w.a.y, w.b.y, sy1]].some(([p, q, e]) => Math.abs(p - e) < .4 && Math.abs(q - e) < .4);
  for (const w of walls) {
    let id; try { id = applyCommandInPlace(doc, { type: 'add-wall', level, a: w.a, b: w.b, t: Math.min(.5, Math.max(.08, w.t)) }).ids[0]; } catch { refused++; continue; }
    els.walls.push({ id, t: w.t, confidence: pw.mode === 'single-line' || w.single ? 'low' : w.extended ? 'medium' : hasWallLayers ? 'high' : 'medium', source: w.single ? 'خط مفرد على طبقة جدار يصل جدارين: سماكة الوسيط مفترضة' : w.extended ? 'زوج خطوط ممتد بخط مفرد على محوره (وجهه الآخر غير مرسوم)' : pw.mode === 'single-line' ? 'خط واحد: سماكة مفترضة' : hasWallLayers ? 'طبقة جدار موثقة + زوج خطوط' : 'هندسة فقط (زوج خطوط متوازية)' });
    const wl = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const u = { x: (w.b.x - w.a.x) / (wl || 1), y: (w.b.y - w.a.y) / (wl || 1) }, along = q => (q.x - w.a.x) * u.x + (q.y - w.a.y) * u.y, off = q => Math.abs((q.x - w.a.x) * -u.y + (q.y - w.a.y) * u.x);
    for (const g of w.gaps || []) {
      const g0 = along(g.a), g1 = along(g.b), lo = Math.min(g0, g1), hi = Math.max(g0, g1), band = w.t / 2 + 1.3;
      const inG = q => along(q) >= lo - .15 && along(q) <= hi + .15 && off(q) <= band;
      // أدلة الفتحة داخل الفجوة: قوس فتح الباب (نصف قطره = عرض الباب، ومركزه المفصلة)، وخطوط الطبقات المعمارية للأبواب/النوافذ
      const found = [];
      // مستطيل فتحة على طبقة أبواب/نوافذ يملأ سماكة هذا الجدار داخل الفجوة: الفتحة نفسها بعرضها (اتجاه فتح الباب غير مرسوم: ثقة متوسطة).
      // خطوط المستطيل لا تُستعمل دليلًا لجدار آخر (ضلع باب ملاصق لجدار متعامد ليس مصراعًا)
      for (const r of rects) { if (Math.abs(r.u.x * u.x + r.u.y * u.y) < .98 || off(r.c) > w.t / 2 + .1) continue; const h = along(r.c);
        if (h < lo - .15 || h > hi + .15) continue; found.push({ kind: r.role === 'window' ? 'window' : 'door', from: h - r.w / 2, to: h + r.w / 2, conf: r.role === 'window' ? 'high' : 'medium', ev: 'rect:' + r.layer }); }
      for (const ar of arcs.filter(x => ['door', 'opening', 'unknown'].includes(classifyLayer(x.layer).role) || x.block)) {
        const c = P(ar.c), r = ar.r * sc.k; if (r < .5 || r > 1.4 || !inG(c)) continue;
        const h = along(c), dir = (lo + hi) / 2 >= h ? 1 : -1; found.push({ kind: 'door', from: Math.min(h, h + dir * r), to: Math.max(h, h + dir * r), conf: 'high', ev: 'arc:' + ar.layer });
      }
      for (const e of looseEv.filter(e => inG(e.a) && inG(e.b))) {
        const d = { x: e.b.x - e.a.x, y: e.b.y - e.a.y }, L = Math.hypot(d.x, d.y); if (L < .05) continue;
        const par = Math.abs((d.x * u.x + d.y * u.y) / L) > .9, a1 = along(e.a), b1 = along(e.b);
        if (par && Math.abs(b1 - a1) >= .5) found.push({ kind: e.role === 'window' ? 'window' : e.role === 'door' ? 'arch' : 'door', from: Math.min(a1, b1), to: Math.max(a1, b1), conf: e.role === 'opening' ? 'medium' : 'high', ev: e.layer });
        else if (!par && L >= .5 && L <= 1.4 && e.role !== 'window') {
          // مصراع الباب: مفصلته (الطرف الأقرب إلى محور هذا الجدار) على الجدار نفسه وعند حافة الفجوة؛ مصراع باب في جدار مجاور ليس دليلًا هنا
          const hinge = off(e.a) <= off(e.b) ? e.a : e.b, ha = along(hinge);
          if (off(hinge) > w.t / 2 + .15 || ha < lo - .2 || ha > hi + .2) continue;
          const dir = ha - lo <= hi - ha ? 1 : -1; found.push({ kind: 'door', from: dir > 0 ? ha : ha - L, to: dir > 0 ? ha + L : ha, conf: 'medium', ev: 'leaf:' + e.layer, leaf: true }); }
      }
      // دمج الأدلة المتداخلة إلى فتحات؛ الباب (قوس/مصراع) يتقدم على خطوط القوس الموازية
      found.sort((x, y) => x.from - y.from); const ops = [];
      for (const f of found) { const last = ops.at(-1); if (last && (f.from <= last.to - .1 || (f.leaf && last.leaf && f.from <= last.to + .1))) { if (f.kind === 'door' && last.kind !== 'door') { last.kind = 'door'; } last.to = Math.max(last.to, f.to); last.ev.add(f.ev); if (f.conf === 'high') last.conf = 'high'; } else ops.push({ ...f, ev: new Set([f.ev]) }); }
      if (!ops.length) { suggestions.push({ kind: 'opening', wall: id, at: Math.round((lo + hi) / 2 * 100) / 100, w: Math.round((hi - lo) * 100) / 100, guess: onEdge(w) ? 'window' : 'door', reason: 'فجوة في الجدار بلا رمز باب أو نافذة في الملف' }); continue; }
      for (const o of ops) {
        const width = Math.round(Math.min(3, Math.max(.6, Math.min(o.to, hi + .05) - Math.max(o.from, lo - .05))) * 100) / 100, at = Math.round((Math.max(o.from, lo - .05) + Math.min(o.to, hi + .05)) / 2 * 100) / 100;
        try { const oid = applyCommandInPlace(doc, { type: 'add-opening', wall: id, kind: o.kind, at, w: width }).ids?.[0]; els.openings.push({ id: oid, kind: o.kind, wall: id, at, w: width, gapW: Math.round((hi - lo) * 100) / 100, confidence: o.conf, evidence: [...o.ev].slice(0, 3) }); }
        catch { suggestions.push({ kind: 'opening', wall: id, at, w: width, guess: o.kind, reason: 'لم تتسع الفتحة على الجدار' }); }
      }
      const coveredW = ops.reduce((t, o) => t + Math.max(0, Math.min(o.to, hi) - Math.max(o.from, lo)), 0);
      if (hi - lo - coveredW > .6) suggestions.push({ kind: 'opening', wall: id, at: Math.round((lo + hi) / 2 * 100) / 100, w: Math.round((hi - lo - coveredW) * 100) / 100, guess: 'unknown', reason: 'جزء من الفجوة بلا دليل فتحة' });
    }
  }
  // 5) إغلاق فجوات أطراف الجدران بأمر المرسم (لا يضيف فتحات)
  let closed = 0;
  for (let round = 0; round < 3; round++) {
    let gaps = []; try { gaps = analyzeDoc(doc).levels[0].analysis.gaps || []; } catch { break; }
    if (!gaps.length) break; let n = 0;
    for (const g of gaps) {
      // وصلة مائلة بين طرفين غير متحاذيين تخترع جدارًا مائلًا ليس في الملف: تبقى اقتراحًا للمراجعة
      const dx = Math.abs(g.at.x - g.point.x), dy = Math.abs(g.at.y - g.point.y);
      if (dx > .05 && dy > .05) { if (round === 0) suggestions.push({ kind: 'gap', at: g.at, to: g.point, reason: 'طرفا جدارين غير متحاذيين؛ لم يُوصلا بجدار مائل' }); continue; }
      try { applyCommandInPlace(doc, { type: 'close-gap', level, from: g.at, to: g.point }); n++; } catch { /* نهاية لم تعد حرة */ } }
    closed += n; if (!n) break;
  }
  // 6) أسماء الفراغات متعددة اللغات: الثقة المنخفضة اقتراح لا تسمية
  const unknownTexts = [], seen = new Set();
  for (const t of texts) {
    const r = roomTypeOf(t.text); if (!r) { if (!/^[\d.,\s]*(m2|m²|م²)?$/i.test(t.text)) unknownTexts.push(t.text); continue; }
    // النص المكرر في الموضع نفسه (طبقتان أو نسختان) يُؤخذ مرة؛ الاسم نفسه في غرف أخرى (غرف نوم متعددة) يُؤخذ لكلٍّ منها
    const tp = P(t.p); if ([...seen].some(q => q.text === t.text && Math.hypot(q.p.x - tp.x, q.p.y - tp.y) < 1)) continue; seen.add({ text: t.text, p: tp });
    if (r.confidence === 'low') { suggestions.push({ kind: 'label', text: t.text, guess: r.type, reason: 'تطابق جزئي ضعيف' }); continue; }
    try { const lid = applyCommandInPlace(doc, { type: 'add-label', level, roomType: r.type, name: t.text.slice(0, 60), seed: P(t.p) }).ids?.[0]; els.labels.push({ id: lid, text: t.text, type: r.type, confidence: r.confidence, matched: r.matched }); } catch { /* خارج الحدود */ }
  }
  // تسمية واحدة لكل غرفة مغلقة: تُبقى الأعلى ثقة (ثم الأطول نصًا بلغة الملف) ويُنقل الباقي إلى الاقتراحات
  try {
    const lv = analyzeDoc(doc).levels[0], rank = { high: 2, medium: 1, low: 0 }, drop = [];
    for (const r of lv.rooms) { const ids = r.labelIds || []; if (ids.length < 2) continue;
      const ls = ids.map(id => els.labels.find(l => l.id === id)).filter(Boolean).sort((x, y) => rank[y.confidence] - rank[x.confidence] || /[^\x00-\x7F]/.test(y.text) - /[^\x00-\x7F]/.test(x.text) || y.text.length - x.text.length);
      for (const l of ls.slice(1)) { drop.push(l.id); suggestions.push({ kind: 'label', text: l.text, guess: l.type, reason: `تسمية ثانية في الغرفة نفسها (أُبقي «${ls[0].text}»)` }); } }
    if (drop.length) { applyCommandInPlace(doc, { type: 'delete', ids: drop }); els.labels = els.labels.filter(l => !drop.includes(l.id)); }
  } catch { /* */ }
  let rooms = null; try { const lv = analyzeDoc(doc).levels[0]; rooms = { closed: lv.rooms.length, labelled: lv.rooms.filter(r => !r.unlabelled).length }; } catch { /* */ }
  const proxies = skipped.ACAD_PROXY_ENTITY || 0;
  const report = {
    v: IMPORT_VERSION, review: 'REVIEW_REQUIRED', originalHash, mode: pw.mode, scale: sc.basis, lines: segments.length,
    walls: els.walls.length, doors: els.openings.filter(o => o.kind === 'door' || o.kind === 'arch').length, windows: els.openings.filter(o => o.kind === 'window').length,
    labels: els.labels.length, rooms, gapsClosed: closed, refused, unpaired: pw.unpaired.length, guessedOpenings: els.openings.filter(o => o.confidence !== 'high').length,
    elements: els, suggestions, checks, excluded, skipped, proxyLayers,
    layers: [...layerInfo].map(([name, v]) => ({ name, role: v.role, confidence: v.confidence, source: v.source, segments: v.segments })).sort((x, y) => y.segments - x.segments),
    unknownTexts: unknownTexts.slice(0, 20), inserts: blocks.length,
    notes: [
      hasWallLayers ? `فُهم ${els.walls.length} جدار من طبقات جدران موثقة التصنيف.` : pw.mode === 'single-line' ? 'الجدران مرسومة بخط واحد: أُخذت محاور بسماكة 20 سم افتراضًا (ثقة منخفضة).' : `لا طبقة جدران معروفة: فُهم ${els.walls.length} جدار من الهندسة وحدها (ثقة متوسطة).`,
      single.length ? `${single.length} خط مفرد على طبقة الجدران يصل بين جدارين أُخذ جدارًا أو امتدادًا لجدار بثقة أقل (قد يكون حاجزًا أو حدًا مفتوحًا): راجعه.` : null,
      Object.keys(excluded).length ? `استُبعدت خطوط غير معمارية: ${Object.entries(excluded).map(([k, v]) => `${ROLE_AR[k] || k} ${v}`).join('، ')}.` : null,
      els.openings.length ? `${els.openings.length} فتحة بدليل من الملف (طبقة أو كتلة)، لكل منها جدارها وموضعها وعرضها.` : 'لا فتحات بدليل في الملف.',
      suggestions.filter(x => x.kind === 'opening').length ? `${suggestions.filter(x => x.kind === 'opening').length} فجوة بلا رمز باب/نافذة: سُدّت بجدار ووُضعت «اقتراح فتحة» للمراجعة، لا فتحة مؤكدة.` : null,
      proxies ? `${proxies} كائن وكيل (ACAD_PROXY_ENTITY) لا يُقرأ هندسيًا (${Object.keys(proxyLayers).join('، ')}): إن كانت جدرانًا من AutoCAD Architecture فصدّر الملف بعد تفكيكها (Export to AutoCAD / Explode AEC).` : null,
      skipped.DIMENSION ? `${skipped.DIMENSION} بُعد مستبعد.` : null,
      ...checks.filter(c => c.ok === false).map(c => 'تحقق: ' + c.text + (c.id === 'units' ? ' — غير مؤكد، راجع أبعادًا معروفة قبل الاعتماد.' : ' — غير معقول، راجع الوحدة/المقياس.')),
      'المستورد نسخة تحتاج مراجعة قبل الاعتماد؛ الملف الأصلي لم يُعدَّل.',
    ].filter(Boolean),
  };
  return { doc, report };
}
const ROLE_AR = { furniture: 'أثاث', dimension: 'أبعاد', annotation: 'نصوص/تعليقات', ceiling: 'أسقف', roof: 'أسطح', site: 'موقع', hatch: 'تهشير', floor: 'أرضيات', stair: 'أدراج', column: 'أعمدة', door: 'أبواب', window: 'نوافذ', opening: 'فتحات', unknown: 'غير مصنف' };

/**
 * مقارنة المستورد بمرجع هندسي صحيح (المستند الأصلي) على دور واحد: الجدران (محور ضمن tol وتداخل ≥ 80٪ وسماكة ضمن 3 سم)،
 * الفتحات (النوع، والجدار المضيف = جدار مطابق، والموضع ضمن 15 سم، والعرض ضمن 10 سم)، والغرف (النوع والمساحة ضمن 5٪ والمركز ضمن 50 سم).
 * يعيد لكل فئة: correct / missing / falsePositive والدقة والاسترجاع. يُعاير الإزاحة بين المرجع والمستورد من أدنى زاوية للجدران.
 */
export function compareToReference(imported, reference, { levelRef = reference.levels[0].id, levelImp = imported.levels[0].id, tol = .06 } = {}) {
  const WR = reference.walls.filter(w => w.level === levelRef), WI = imported.walls.filter(w => w.level === levelImp);
  const off = (ws) => ({ x: Math.min(...ws.flatMap(w => [w.a.x, w.b.x])), y: Math.min(...ws.flatMap(w => [w.a.y, w.b.y])) });
  // معايرة الإزاحة بالتصويت: فروق محاور الجدران الرأسية (x) والأفقية (y) الأكثر تكرارًا — لا تتأثر بخط شارد
  const vote = (axis) => { const h = new Map(), pick = w => (axis === 'x' ? Math.abs(w.a.x - w.b.x) < 1e-6 : Math.abs(w.a.y - w.b.y) < 1e-6);
    for (const r of WR.filter(pick)) for (const i of WI.filter(pick)) { if (Math.abs(r.t - i.t) > .031) continue; const k = Math.round(((axis === 'x' ? i.a.x - r.a.x : i.a.y - r.a.y)) * 100) / 100; h.set(k, (h.get(k) || 0) + 1); }
    let best = 0, n = -1; for (const [k, c] of h) if (c > n) { best = k; n = c; } return best; };
  const oR = { x: 0, y: 0 }, oI = { x: vote('x'), y: vote('y') }, N = (p, o) => ({ x: p.x - o.x, y: p.y - o.y });
  const seg = (w, o) => ({ a: N(w.a, o), b: N(w.b, o), t: w.t, id: w.id });
  const R = WR.map(w => seg(w, oR)), I = WI.map(w => seg(w, oI));
  const dPL = (p, s) => { const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / L2)); return Math.hypot(p.x - s.a.x - t * dx, p.y - s.a.y - t * dy); };
  const covered = (s, o) => { const L = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1; let n = 0; for (let k = 0; k <= 10; k++) { const p = { x: s.a.x + (s.b.x - s.a.x) * k / 10, y: s.a.y + (s.b.y - s.a.y) * k / 10 }; if (dPL(p, o) <= tol) n++; } return n / 11; };
  // جدار المرجع «صحيح» إن غطّاه جدار مستورد أو أكثر بسماكة مطابقة؛ والمستورد «زائف» إن لم يغطِّه أي جدار مرجعي
  const wallMap = new Map();
  const correct = R.filter(r => { const hit = I.filter(i => covered(r, i) >= .3 && Math.abs(i.t - r.t) <= .031); const cov = (() => { let n = 0; for (let k = 0; k <= 20; k++) { const p = { x: r.a.x + (r.b.x - r.a.x) * k / 20, y: r.a.y + (r.b.y - r.a.y) * k / 20 }; if (hit.some(i => dPL(p, i) <= tol)) n++; } return n / 21; })(); if (cov >= .8) { for (const h of hit) wallMap.set(h.id, [...(wallMap.get(h.id) || []), r.id]); return true; } return false; });
  const falseW = I.filter(i => !R.some(r => covered(i, r) >= .8));
  // الفتحات
  const KC = k => (/window/.test(k) ? 'window' : 'door'), opAbs = (o, ws, off0) => { const w = ws.find(x => x.id === o.wall); if (!w) return null; const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); return { kind: KC(o.kind), w: o.w, p: N({ x: w.a.x + (w.b.x - w.a.x) * o.at / L, y: w.a.y + (w.b.y - w.a.y) * o.at / L }, off0), wall: o.wall }; };
  const OR = reference.openings.filter(o => o.level === levelRef || WR.some(w => w.id === o.wall)).map(o => opAbs(o, WR, oR)).filter(Boolean);
  const OI = imported.openings.filter(o => WI.some(w => w.id === o.wall)).map(o => opAbs(o, WI, oI)).filter(Boolean);
  const used = new Set(), opRows = OR.map(r => { const m = OI.find((i, k) => !used.has(k) && i.kind === r.kind && Math.hypot(i.p.x - r.p.x, i.p.y - r.p.y) <= .15 && Math.abs(i.w - r.w) <= .101 && (wallMap.get(i.wall) || []).includes(r.wall) && used.add(k)); return { ok: !!m }; });
  const hostOk = OI.filter(i => (wallMap.get(i.wall) || []).length > 0).length;
  // الغرف
  let RR = [], RI = []; try { RR = analyzeDoc(reference).levelById.get(levelRef).rooms.filter(r => !r.unlabelled); RI = analyzeDoc(imported).levelById.get(levelImp).rooms; } catch { /* */ }
  const cen = (r, o) => { const n = r.net || []; const c = n.reduce((s, p) => ({ x: s.x + p.x / n.length, y: s.y + p.y / n.length }), { x: 0, y: 0 }); return N(c, o); };
  const usedR = new Set(), roomOk = RR.filter(r => { const c = cen(r, oR); const k = RI.findIndex((i, j) => !usedR.has(j) && Math.abs(i.area - r.area) / r.area <= .05 && Math.hypot(cen(i, oI).x - c.x, cen(i, oI).y - c.y) <= .5); if (k < 0) return false; usedR.add(k); return true; });
  const typed = RR.filter(r => { const c = cen(r, oR); return RI.some(i => !i.unlabelled && i.type === r.type && Math.hypot(cen(i, oI).x - c.x, cen(i, oI).y - c.y) <= .5); });
  const pr = (c, n) => (n ? Math.round(c / n * 1000) / 1000 : null);
  return {
    walls: { reference: R.length, imported: I.length, correct: correct.length, missing: R.length - correct.length, falsePositive: falseW.length, recall: pr(correct.length, R.length), precision: pr(I.length - falseW.length, I.length) },
    openings: { reference: OR.length, imported: OI.length, correct: opRows.filter(x => x.ok).length, missing: opRows.filter(x => !x.ok).length, falsePositive: OI.length - used.size, recall: pr(opRows.filter(x => x.ok).length, OR.length), precision: pr(used.size, OI.length), hostOnMatchedWall: pr(hostOk, OI.length) },
    rooms: { reference: RR.length, imported: RI.length, geometryCorrect: roomOk.length, typeCorrect: typed.length, recall: pr(roomOk.length, RR.length) },
  };
}

/** خطوط PDF متجهي: يأخذ قائمة عمليات pdf.js (OPS + fnArray/argsArray) ويعيد المقاطع بإحداثيات الصفحة. */
export function pdfSegments(opList, OPS) {
  const segs = []; let m = [1, 0, 0, 1, 0, 0]; const stack = [];
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const T = (x, y) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i], args = opList.argsArray[i];
    if (fn === OPS.save) stack.push(m.slice()); else if (fn === OPS.restore) m = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) m = mul(m, args);
    else if (fn === OPS.constructPath) {
      // صيغتان: القديمة [ops, coords] (pdf.js ≤4)، والحديثة [paintOp, [Float32Array بأكواد DrawOPS], minMax] (pdf.js ≥5).
      if (Array.isArray(args?.[0])) {
        const [ops, coords] = args; let k = 0, cur = null, start = null;
        for (const op of ops) {
          if (op === OPS.moveTo) { cur = start = T(coords[k], coords[k + 1]); k += 2; }
          else if (op === OPS.lineTo) { const p = T(coords[k], coords[k + 1]); k += 2; if (cur) segs.push({ a: cur, b: p, layer: 'pdf' }); cur = p; }
          else if (op === OPS.rectangle) { const [x, y, w, h] = coords.slice(k, k + 4); k += 4; const q = [T(x, y), T(x + w, y), T(x + w, y + h), T(x, y + h)]; for (let r = 0; r < 4; r++) segs.push({ a: q[r], b: q[(r + 1) % 4], layer: 'pdf' }); }
          else if (op === OPS.curveTo) k += 6; else if (op === OPS.curveTo2 || op === OPS.curveTo3) k += 4;
          else if (op === OPS.closePath) { if (cur && start) segs.push({ a: cur, b: start, layer: 'pdf' }); cur = start; }
        }
      } else {
        const paint = args?.[0], data = args?.[1]?.[0];
        // مسار القص فقط (endPath) غير مرئي: ليس خطًا مرسومًا
        if (!data || typeof data.length !== 'number' || paint === OPS.endPath) continue;
        let k = 0, cur = null, start = null;
        while (k < data.length) {
          const code = data[k++];
          if (code === 0) { cur = start = T(data[k], data[k + 1]); k += 2; }
          else if (code === 1) { const p = T(data[k], data[k + 1]); k += 2; if (cur) segs.push({ a: cur, b: p, layer: 'pdf' }); cur = p; }
          else if (code === 2) { cur = T(data[k + 4], data[k + 5]); k += 6; }
          else if (code === 3) { cur = T(data[k + 2], data[k + 3]); k += 4; }
          else if (code === 4) { if (cur && start && (cur.x !== start.x || cur.y !== start.y)) segs.push({ a: cur, b: start, layer: 'pdf' }); cur = start; }
          else break;
        }
      }
    }
  }
  return segs;
}

export default { IMPORT_VERSION, IMPORT_LIMITS, readDxf, scaleOf, segmentsToWalls, snapWalls, linesToDoc, pdfSegments };
