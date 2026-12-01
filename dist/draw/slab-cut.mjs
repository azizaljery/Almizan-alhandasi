// قصّ بلاطة الغرفة حول فتحة بئر الدرج — مصدر واحد لتشكيل الأرضية/السقف/السطح في المجسم ولتوقّع المقارنة في تقرير التطابق.
// الغرفة المستطيلة المحاذية للمحاور وفتحة مستطيلة محاذية: قطع هندسي دقيق. غير ذلك: تُعاد الفتحة كما هي إن كانت داخل الحدّ، وتُسجَّل `unresolved` إن عبرته.
const EPS = 1e-6, xs = ps => ps.map(p => p.x ?? p[0]), ys = ps => ps.map(p => p.y ?? p[1]);
const pt = (x, y, asObj) => asObj ? {x, y} : [x, y];
function rectOf(poly) {
  if (!Array.isArray(poly) || poly.length < 4) return null;
  const X = xs(poly), Y = ys(poly), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y);
  const onEdge = (x, y) => (Math.abs(x - x0) < EPS || Math.abs(x - x1) < EPS) && (Math.abs(y - y0) < EPS || Math.abs(y - y1) < EPS);
  const uniq = new Set(poly.map(p => (p.x ?? p[0]).toFixed(6) + ',' + (p.y ?? p[1]).toFixed(6)));
  return uniq.size === 4 && poly.every(p => onEdge(p.x ?? p[0], p.y ?? p[1])) ? {x0, x1, y0, y1} : null;
}
const area2 = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
function ringsOfCells(cells) {
  const edges = new Map(), key = p => p[0].toFixed(6) + ',' + p[1].toFixed(6);
  for (const [a, b, c, d] of cells) for (const [p, q] of [[[a, b], [c, b]], [[c, b], [c, d]], [[c, d], [a, d]], [[a, d], [a, b]]]) {
    const back = key(q) + '>' + key(p);
    if (edges.has(back)) edges.delete(back); else edges.set(key(p) + '>' + key(q), [p, q]);
  }
  const next = new Map(); for (const [p, q] of edges.values()) next.set(key(p), [p, q]);
  const rings = [], seen = new Set();
  for (const [p] of edges.values()) {
    if (seen.has(key(p))) continue; const ring = []; let cur = p;
    do { seen.add(key(cur)); ring.push(cur); const e = next.get(key(cur)); if (!e) break; cur = e[1]; } while (key(cur) !== key(p) && ring.length < 64);
    if (ring.length >= 3) rings.push(ring);
  }
  return rings.map(r => r.filter((p, i) => { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length]; return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > EPS; }));
}
/** @returns {{pieces: Array<{poly: object[]|number[][], holes: Array}>, unresolved: Array}} */
export function cutHoles(net, holes, {asObjects = Array.isArray(net) && net.length && !Array.isArray(net[0])} = {}) {
  const R = rectOf(net), pieces = [], unresolved = [], inside = [];
  if (!holes?.length) return {pieces: [{poly: net, holes: []}], unresolved};
  const cuts = [];
  for (const h of holes) {
    const H = rectOf(h);
    if (!R || !H) {   // شكل عام: تبقى الفتحة ثقبًا إن كانت كلها داخل الحدّ، وإلا فهي غير محلولة (تُعلن ولا تُخفى)
      const P = h.map(p => [p.x ?? p[0], p.y ?? p[1]]);
      const ok = R ? P.every(([x, y]) => x > R.x0 + EPS && x < R.x1 - EPS && y > R.y0 + EPS && y < R.y1 - EPS) : true;
      (ok ? inside : unresolved).push(h); continue;
    }
    const c = {x0: Math.max(H.x0, R.x0), x1: Math.min(H.x1, R.x1), y0: Math.max(H.y0, R.y0), y1: Math.min(H.y1, R.y1)};
    if (c.x1 - c.x0 < EPS || c.y1 - c.y0 < EPS) continue;
    const strict = c.x0 > R.x0 + EPS && c.x1 < R.x1 - EPS && c.y0 > R.y0 + EPS && c.y1 < R.y1 - EPS;
    if (strict) inside.push(h); else cuts.push(c);
  }
  if (!cuts.length) return {pieces: [{poly: net, holes: inside}], unresolved};
  const X = [...new Set([R.x0, R.x1, ...cuts.flatMap(c => [c.x0, c.x1])])].sort((a, b) => a - b), Y = [...new Set([R.y0, R.y1, ...cuts.flatMap(c => [c.y0, c.y1])])].sort((a, b) => a - b), kept = [];
  for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Y.length; j++) {
    const mx = (X[i] + X[i + 1]) / 2, my = (Y[j] + Y[j + 1]) / 2;
    if (!cuts.some(c => mx > c.x0 && mx < c.x1 && my > c.y0 && my < c.y1)) kept.push([X[i], Y[j], X[i + 1], Y[j + 1]]);
  }
  const sign = Math.sign(area2(net.map(p => [p.x ?? p[0], p.y ?? p[1]]))) || 1;
  for (let ring of ringsOfCells(kept)) {
    if (Math.sign(area2(ring)) !== sign) ring = ring.reverse();
    pieces.push({poly: ring.map(([x, y]) => pt(x, y, asObjects)), holes: inside.filter(h => { const P = h[0]; const x = P.x ?? P[0], y = P.y ?? P[1]; return ringContains(ring, x, y); })});
  }
  return {pieces, unresolved};
}
function ringContains(ring, x, y) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > y) !== (ring[j][1] > y) && x < (ring[j][0] - ring[i][0]) * (y - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c; return c; }
/** حلقات التوقّع في المقارنة: الحدّ الخارجي لكل قطعة ثم ثقوبها، بإحداثيات [x,y]. */
export function expectedRings(net, holes) {
  const {pieces, unresolved} = cutHoles(net, holes, {asObjects: false});
  return {rings: pieces.flatMap(p => [p.poly, ...p.holes].map(r => r.map(q => [q.x ?? q[0], q.y ?? q[1]]))), unresolved};
}
