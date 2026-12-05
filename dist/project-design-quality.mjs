// Front is the primary entry street. Coordinates use the project's north-positive Y.
const opposite = { n: 's', s: 'n', e: 'w', w: 'e' };

export function groundScenario(land, silentSide, frontM = 4) {
  const front = land.entries?.[0] ?? land.entry;
  if (!Array.isArray(land.streets) || !land.streets.includes(front) ||
      !Object.hasOwn(opposite, front) || !Object.hasOwn(opposite, silentSide) ||
      silentSide === front || silentSide === opposite[front] || land.streets.includes(silentSide)) {
    throw Error('اختر حد جار جانبيًا وحدد شارع الواجهة.');
  }
  if (!Number.isFinite(frontM) || frontM <= 0 || frontM > 4) throw Error('راجع الارتداد الأمامي المطلوب.');
  return { mode: 'EXPLORATORY', placement: 'ground-party-wall', silentSide,
    sides: { [front]: frontM, [opposite[front]]: 2, [silentSide]: 0 } };
}

// Only called for the named ground-floor scenario; retain the other edge's native setback.
export function anchoredFace(land, front, sb, coverage) {
  const side = land.setbackScenario.silentSide;
  const expected = groundScenario(land, side, sb[front]);
  if (!Object.entries(expected.sides).every(([key, value]) => value === sb[key])) throw Error('تعارض في ارتدادات السيناريو.');
  const width = Number(land.width), length = Number(land.length);
  const w = width - sb.e - sb.w, h = length - sb.n - sb.s;
  if (![w, h, coverage].every(v => Number.isFinite(v) && v > 0) || coverage > 1) throw Error('تعذر احتواء المسقط.');
  const cap = Math.min(w * h, width * length * coverage);
  const horizontal = side === 'e' || side === 'w';
  const fw = horizontal ? cap / h : w;
  const fh = horizontal ? h : cap / w;
  return { x: side === 'e' ? width - fw : sb.w, y: side === 'n' ? length - fh : sb.s, w: fw, h: fh };
}

// evaluate() must run the existing guardian, plan checks, and brief verifier on the finished document.
// signature() describes spatial adjacency and zone placement, independent of IDs and finishes.
export function shortlist(candidates, { evaluate, signature, limit = 4 }) {
  if (!Number.isInteger(limit) || limit < 1) throw Error('Invalid shortlist size');
  const accepted = [], rejected = [];
  for (const plan of candidates) {
    const check = evaluate(plan);
    if (check?.pass !== true || check?.complete !== true || !Number.isFinite(check.score)) {
      rejected.push({ plan, reason: check?.reason || 'فشل الفحص أو فقد دليل' });
      continue;
    }
    const key = signature(plan);
    if (typeof key !== 'string' || !key.trim()) {
      rejected.push({ plan, reason: 'تعذر قياس اختلاف التوزيع' });
      continue;
    }
    accepted.push({ plan, key, score: check.score });
  }
  accepted.sort((a, b) => b.score - a.score);
  const unique = new Map();
  for (const item of accepted) if (!unique.has(item.key)) unique.set(item.key, item);
  return { alternatives: [...unique.values()].slice(0, limit), rejected, missing: Math.max(0, limit - unique.size) };
}

export function frameDistance(radius, verticalFov, aspect) {
  if (!(radius > 0 && verticalFov > 0 && verticalFov < 180 && aspect > 0)) throw Error('Invalid camera bounds');
  const half = verticalFov * Math.PI / 360;
  const narrow = Math.atan(Math.tan(half) * Math.min(1, aspect));
  return 1.1 * radius / Math.sin(narrow);
}

// Inspect actual opening hosts on the rectangular ground-floor document.
export function inspectSilentWall(doc, land) {
  const side = land.setbackScenario?.silentSide;
  if (!Object.hasOwn(opposite, side) || !doc?.walls?.length || !Array.isArray(doc.openings)) {
    return { pass: false, reason: 'تعذر قياس الجدار الصامت' };
  }
  const axis = ['w', 'e'].includes(side) ? 'x' : 'y';
  const size = Number(axis === 'x' ? land.width : land.length);
  const offset = n => ['w','s'].includes(side) ? n : size - n;
  const walls = doc.walls.filter(w => w.kind !== 'fence');
  const touching = walls.filter(w => [w.a, w.b].every(p => Math.abs(offset(p[axis]) - w.t/2) <= .051));
  const ids = new Set(touching.map(w => w.id));
  const openings = doc.openings.filter(o => ids.has(o.wall)).map(o => o.id);
  return { pass: touching.length > 0 && !openings.length, openings, wallIds: [...ids] };
}

// Dimension strings for a plan overlay or a before/after card; measure built exterior faces.
export function wallClearances(doc, land, groundLevelId) {
  const walls = doc.walls.filter(w => w.level === groundLevelId && w.kind !== 'fence');
  if (!walls.length) throw Error('لا يوجد جدار قابل للقياس في الدور المختار.');
  const bounds = { w: Infinity, e: Infinity, s: Infinity, n: Infinity };
  for (const wall of walls) {
    const dx = wall.b.x - wall.a.x, dy = wall.b.y - wall.a.y;
    const length = Math.hypot(dx, dy);
    if (!Number.isFinite(length) || !length || !(wall.t > 0) || !Number.isFinite(wall.t)) throw Error('جدار غير قابل للقياس.');
    const rx = Math.abs(dy / length) * wall.t / 2;
    const ry = Math.abs(dx / length) * wall.t / 2;
    for (const p of [wall.a, wall.b]) {
      bounds.w = Math.min(bounds.w, p.x - rx);
      bounds.e = Math.min(bounds.e, land.width - p.x - rx);
      bounds.s = Math.min(bounds.s, p.y - ry);
      bounds.n = Math.min(bounds.n, land.length - p.y - ry);
    }
  }
  return bounds;
}
