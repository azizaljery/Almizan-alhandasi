// Independent extraction of non-room elements from the emitted CAD, 2D and rendered 3D outputs.
// Identity comes only from tags written by each exporter; coordinates always come from the artifact
// itself (DXF entities, SVG polygons, rendered triangles after the real world matrix), never from the
// source document. Every class declares its own tolerance and its own scope; unmeasured classes stay
// NOT_EVALUATED in the caller's summary.
import {cleanRing, sameRing, toNumber as num, parseAttrs, pointKey, ringIssue} from './output-parity.mjs';
import {analyzeDoc} from './digest.mjs';
import {isOutdoorKind} from './catalog.mjs';

export const ELEMENT_TOLERANCE_M = Object.freeze({
  stair: .004,      // tread/landing rectangles are emitted from one layout: same export tolerance as rooms
  fixture: .004     // 2D symbol outline pose; the rendered footprint is compared separately (see compareFixtureOutputs)
});
/** Rendered furniture is a modelled object, not the 2D symbol rectangle. Measured on flow-30x20 and flow-court
 *  (39-41 fixtures, 11 kinds): the mesh never undershoots its outline (min -0.000 m); its centre moves at most
 *  0.055 m (basin tap/bowl) and it overshoots at most 0.769 m (dining chairs). These bounds are therefore
 *  empirical class tolerances for pose-level parity, not a code or manufacturing tolerance. */
/** Walls are compared as oriented rectangles (centre, length, thickness, direction) because each output cuts
 *  them differently: DXF at openings, SVG as one mitred quad, 3D as room-facing faces trimmed at joints.
 *  Measured on flow-30x20 (19 walls, 2 thicknesses): DXF and SVG agree to 0.001 m in every quantity; the
 *  rendered faces keep thickness and cross-axis position exactly but are shorter along the axis by up to
 *  0.185 m (the width of the joint they stop at) and never longer. */
export const WALL_LIMITS_M = Object.freeze({plan: .004, renderedCrossAxis: .004, renderedAngleDeg: .2, renderedEndTrim: .3, renderedLonger: .004});
/** Openings are compared as intervals along their host wall axis. Measured on flow-30x20 (35 openings, 5 kinds):
 *  DXF and SVG agree to 0.0000 m; the rendered frame/trim extends each end by 0.07 (doors) to 0.09 m (windows)
 *  symmetrically, never less. Cross-wall position and thickness are not evaluated for openings: the host wall
 *  comparison covers them. */
export const OPENING_LIMITS_M = Object.freeze({plan: .004, renderedUndershoot: .004, renderedCentre: .01, renderedOvershoot: .12, renderedBelow: .05, renderedAbove: .12});
// partialCover: the rendered WC mesh is a generic model whose footprint sits up to 1.9 cm short of the plan's tank rectangle on two
// orientations (measured on flow-30x20-doc); 3 cm is that measurement plus margin, not a design tolerance.
export const RENDERED_FIXTURE_LIMITS_M = Object.freeze({undershoot: .004, centre: .08, overshoot: 1, partialCover: .03});

/** Parse every LWPOLYLINE of a DXF text with its layer, closed flag and Mizan source ids (XDATA 1000). */
export function dxfPolylines(text) {
  const lines = String(text).split(/\r?\n/), pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i].trim(), lines[i + 1].trim()]);
  const origin = pairs.find(([c, v]) => c === '999' && v.startsWith('MIZAN-ORIGIN '))?.[1].split(' ').slice(1).map(num);
  if (!origin || origin.length !== 2 || !origin.every(Number.isFinite)) throw Error('DXF_ORIGIN_UNAVAILABLE');
  const out = []; let entity = [];
  const finish = () => {
    if (entity[0]?.[1] !== 'LWPOLYLINE') return;
    const points = [];
    for (let i = 0; i < entity.length; i++) if (entity[i][0] === '10') {
      if (entity[i + 1]?.[0] !== '20') throw Error('INVALID_DXF_POLYLINE');
      points.push([num(entity[i][1]) + origin[0], num(entity[i + 1][1]) + origin[1]]);
    }
    if (points.some(p => !p.every(Number.isFinite))) throw Error('INVALID_DXF_POLYLINE');
    out.push({layer: entity.find(([c]) => c === '8')?.[1], closed: !!(num(entity.find(([c]) => c === '70')?.[1]) & 1),
      ids: entity.filter(([c]) => c === '1000').map(([, v]) => v), points});
  };
  for (const pair of pairs) { if (pair[0] === '0') { finish(); entity = []; } entity.push(pair); }
  finish();
  return out;
}

function groupRings(items, level, prefix, layer) {
  const byId = new Map();
  for (const item of items) {
    if (layer && item.layer !== layer) continue;
    const id = item.ids.find(v => v.startsWith(prefix));
    if (!id) continue;
    if (!item.closed) throw Error('OPEN_DXF_' + prefix.toUpperCase().replace(':', ''));
    const key = id.slice(prefix.length);
    if (!byId.has(key)) byId.set(key, {id: key, level, rings: []});
    byId.get(key).rings.push(cleanRing(item.points));
  }
  return [...byId.values()];
}
export const stairsFromDxf = (text, level) => groupRings(dxfPolylines(text), level, 'stair:', 'A-FLOR-STRS');
export const fixturesFromDxf = (text, level) => groupRings(dxfPolylines(text), level, 'fixture:', 'A-FURN');

/** SVG polygons carrying `data-<attribute>`; refuses transformed ancestors exactly like the room extractor. */
export function svgGroups(svg, attribute) {
  const source = String(svg), ancestry = [];
  if (/<style\b[^>]*>[\s\S]*?\btransform\s*:/i.test(source)) throw Error('SVG_TRANSFORM_NOT_SUPPORTED');
  for (const match of source.matchAll(/<\/?(?:svg|g|polygon)\b[^>]*>/gi)) {
    const tag = match[0], name = tag.match(/^<\/?(\w+)/)[1].toLowerCase();
    if (tag.startsWith('</')) { if (name !== 'polygon') ancestry.pop(); continue; }
    const transformed = ancestry.some(Boolean) || /\btransform\s*=|\bstyle\s*=\s*["'][^"']*transform\s*:/i.test(tag);
    if (name === 'polygon' && tag.includes(attribute) && transformed) throw Error('SVG_TRANSFORM_NOT_SUPPORTED');
    if (name !== 'polygon' && !tag.endsWith('/>')) ancestry.push(transformed);
  }
  const root = parseAttrs(source.match(/<svg\b[^>]*>/)?.[0] || ''), frame = root['data-plan-frame']?.split(',').map(num);
  if (!frame || frame.length !== 3 || !frame.every(Number.isFinite) || frame[2] <= 0) throw Error('SVG_FRAME_UNAVAILABLE');
  const byId = new Map();
  for (const match of source.matchAll(/<polygon\b[^>]*>/g)) {
    const a = parseAttrs(match[0]); if (!a[attribute]) continue;
    const ring = a.points.trim().split(/\s+/).map(p => p.split(',').map(num)).map(([x, y]) => [(x - frame[0]) / frame[2], (frame[1] - y) / frame[2]]);
    if (ring.length < 3 || ring.some(p => !p.every(Number.isFinite))) throw Error('INVALID_SVG_POLYGON');
    if (!byId.has(a[attribute])) byId.set(a[attribute], {id: a[attribute], level: root['data-level'], rings: []});
    byId.get(a[attribute]).rings.push(cleanRing(ring));
  }
  return [...byId.values()];
}
export const stairsFromSvg = svg => svgGroups(svg, 'data-stair-id');
export const fixturesFromSvg = svg => svgGroups(svg, 'data-fixture-id');

/** Rendered triangles traced by tag range. `select` picks (mesh,tag,faces) and returns world-space [x,y,z]. */
function taggedTriangles(scene, kind, onlyKey) {
  const result = new Map();
  scene.updateMatrixWorld(true);
  scene.traverse(mesh => {
    const tags = mesh.userData?.tags, geometry = mesh.geometry, position = geometry?.attributes?.position;
    if (!tags?.length || !position) return;
    const index = geometry.index, triangles = (index ? index.count : position.count) / 3, e = mesh.matrixWorld.elements;
    for (let t = 0; t < tags.length; t++) {
      const tag = tags[t].tag; if (!tag || tag.kind !== kind || (onlyKey && tag.key !== onlyKey)) continue;
      const end = t + 1 < tags.length ? tags[t + 1].at : triangles;
      for (let face = tags[t].at; face < end; face++) {
        const corners = [];
        for (let j = 0; j < 3; j++) {
          const n = index ? index.getX(face * 3 + j) : face * 3 + j, x = position.getX(n), y = position.getY(n), z = position.getZ(n);
          corners.push([e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]);
        }
        const k = tag.level + ':' + tag.id;
        if (!result.has(k)) result.set(k, {id: tag.id, level: tag.level, triangles: []});
        result.get(k).triangles.push(corners);
      }
    }
  });
  return [...result.values()];
}

function boundaryRings(triangles) {
  const edges = new Map(), points = new Map();
  for (const tri of triangles) {
    const keys = tri.map(([x, , z]) => { const p = [x, -z], k = pointKey(p); points.set(k, p); return k; });
    for (let j = 0; j < 3; j++) {
      const pair = [keys[j], keys[(j + 1) % 3]].sort(), k = pair.join('|'), row = edges.get(k);
      if (row) row.count++; else edges.set(k, {a: pair[0], b: pair[1], count: 1});
    }
  }
  const adj = new Map();
  for (const e of edges.values()) if (e.count === 1) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b); }
  if ([...adj.values()].some(list => list.length !== 2)) throw Error('NON_MANIFOLD_RENDERED_ELEMENT');
  const remaining = new Set(adj.keys()), rings = [];
  while (remaining.size) {
    const start = remaining.values().next().value, ring = []; let previous = null, current = start;
    do { ring.push(points.get(current)); remaining.delete(current); const next = adj.get(current).find(n => n !== previous); previous = current; current = next; if (ring.length > adj.size) throw Error('OPEN_RENDERED_ELEMENT'); } while (current !== start);
    rings.push(cleanRing(ring));
  }
  return rings;
}

/** Stairs: upward-facing tread/landing tops, one ring per step height (world matrix applied). */
export function stairsFromScene(scene) {
  return taggedTriangles(scene, 'stair', 'stairTread').map(item => {
    const levels = new Map();
    for (const tri of item.triangles) {
      const u = [tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]], v = [tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]];
      const ny = u[2] * v[0] - u[0] * v[2], length = Math.hypot(u[1] * v[2] - u[2] * v[1], ny, u[0] * v[1] - u[1] * v[0]);
      if (!(length > 1e-12) || ny / length < .999) continue;   // keep only horizontal faces looking up
      const height = Math.round(((tri[0][1] + tri[1][1] + tri[2][1]) / 3) * 1000);
      if (!levels.has(height)) levels.set(height, []);
      levels.get(height).push(tri);
    }
    return {id: item.id, level: item.level, rings: [...levels.values()].flatMap(boundaryRings),
      renderedTreadHeights: [...levels.keys()].sort((a, b) => a - b).map(v => v / 1000)};
  });
}

/** Fixtures as rendered: every tagged vertex projected to plan (world matrix applied). */
export function fixturesFromScene(scene) {
  return taggedTriangles(scene, 'fixture').map(item => {
    const points = new Map();
    for (const tri of item.triangles) for (const [x, , z] of tri) points.set(pointKey([x, -z]), [x, -z]);
    return {id: item.id, level: item.level, points: [...points.values()]};
  });
}

function keyed(rows, errors) { const map = new Map(); for (const r of rows) { const k = r.level + ':' + r.id; if (map.has(k)) errors.push('DUPLICATE:' + k); map.set(k, r); } return map; }
function ringSetsMatch(a, b, tolerance) {
  if (a.length !== b.length) return false;
  const used = new Set();
  return !a.some(ring => { const i = b.findIndex((r, n) => !used.has(n) && sameRing(ring, r, tolerance)); if (i < 0) return true; used.add(i); return false; });
}

/** Compare element classes made of ring sets (stairs). Identity = level + id; geometry decides. */
export function compareRingOutputs(outputs, {kind, tolerance = ELEMENT_TOLERANCE_M[kind]} = {}) {
  if (!kind || !Number.isFinite(tolerance) || tolerance <= 0 || tolerance > .01) throw Error('INVALID_PARITY_TOLERANCE');
  const entries = Object.entries(outputs), errors = [];
  if (entries.length < 2 || !entries[0][1].length) return {status: 'UNKNOWN', kind, errors: ['NO_EXTRACTED_GEOMETRY']};
  for (const [name, rows] of entries) for (const item of rows) for (const ring of item.rings || []) { const issue = ringIssue(ring); if (issue) errors.push(name + ':INVALID_RING:' + issue + ':' + item.id); }
  const base = keyed(entries[0][1], errors);
  for (const [name, rows] of entries.slice(1)) {
    const actual = keyed(rows, errors);
    for (const [id, item] of base) { const match = actual.get(id); if (!match) { errors.push(name + ':MISSING:' + id); continue; } if (!ringSetsMatch(item.rings, match.rings, tolerance)) errors.push(name + ':GEOMETRY:' + id); }
    for (const id of actual.keys()) if (!base.has(id)) errors.push(name + ':EXTRA:' + id);
  }
  return {status: errors.length ? 'FAIL' : 'MATCHED', kind, elements: base.size, toleranceM: tolerance, errors};
}

const centreOf = ring => [ring.reduce((a, p) => a + p[0], 0) / ring.length, ring.reduce((a, p) => a + p[1], 0) / ring.length];

/** Fixtures: CAD and SVG outlines must agree exactly; the rendered footprint must cover the outline, stay
 *  centred on it and not overshoot beyond the measured class limit. Rendered-only ids are reported, not failed
 *  (outdoor and site pieces are legitimately absent from plan sheets). */
/** `partial` (Set of 'level:id') names fixtures whose plan symbol has no outline (a WC): CAD and SVG agree on the tagged part, and the
 *  rendered footprint must only COVER that part; centring and overshoot are not evaluated for them and are listed in the result. */
export function compareFixtureOutputs({CAD, SVG, rendered}, {tolerance = ELEMENT_TOLERANCE_M.fixture, limits = RENDERED_FIXTURE_LIMITS_M, partial = new Set()} = {}) {
  if (!Array.isArray(CAD) || !Array.isArray(SVG) || !Array.isArray(rendered) || !CAD.length) return {status: 'UNKNOWN', kind: 'fixture', errors: ['NO_EXTRACTED_GEOMETRY']};
  const planCheck = compareRingOutputs({CAD, SVG}, {kind: 'fixture', tolerance}), errors = [...planCheck.errors];
  const found = keyed(rendered, errors);
  let partialShortfall = 0;
  for (const item of CAD) {
    const k = item.level + ':' + item.id, r = found.get(k);
    if (!r) { errors.push('rendered:MISSING:' + k); continue; }
    if (item.rings.length !== 1 || item.rings[0].length !== 4) { errors.push('CAD:NOT_A_POSE_RECTANGLE:' + k); continue; }
    const ring = item.rings[0], axis = [ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]], width = Math.hypot(...axis);
    const u = [axis[0] / width, axis[1] / width], v = [-u[1], u[0]], depth = Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]), c = centreOf(ring);
    if (!r.points?.length) { errors.push('rendered:EMPTY:' + k); continue; }
    const a = r.points.map(p => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1]), b = r.points.map(p => (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1]);
    const w = Math.max(...a) - Math.min(...a), d = Math.max(...b) - Math.min(...b), shift = Math.hypot((Math.max(...a) + Math.min(...a)) / 2, (Math.max(...b) + Math.min(...b)) / 2);
    if (partial.has(k)) {
      const shortfall = Math.max(0, Math.min(...a) + width / 2, width / 2 - Math.max(...a), Math.min(...b) + depth / 2, depth / 2 - Math.max(...b));
      partialShortfall = Math.max(partialShortfall, shortfall);
      if (shortfall > limits.partialCover) errors.push('rendered:DOES_NOT_COVER_PART:' + k);
      continue;
    }
    if (w < width - limits.undershoot || d < depth - limits.undershoot) errors.push('rendered:UNDERSHOOT:' + k);
    if (shift > limits.centre) errors.push('rendered:CENTRE:' + k);
    if (w > width + limits.overshoot || d > depth + limits.overshoot) errors.push('rendered:OVERSHOOT:' + k);
  }
  const ids = new Set(CAD.map(x => x.level + ':' + x.id));
  return {status: errors.length ? 'FAIL' : 'MATCHED', kind: 'fixture', elements: ids.size, toleranceM: tolerance, renderedLimitsM: limits, errors,
    renderedOnly: [...found.keys()].filter(k => !ids.has(k)), partialIds: [...partial].filter(k => ids.has(k)), partialNotEvaluated: partial.size ? ['centre', 'overshoot', 'full footprint'] : [], partialMaxShortfallM: Math.round(partialShortfall * 1000) / 1000};
}

// ---------------------------------------------------------------- walls
function convexHull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = []; for (const p of pts) { while (lower.length >= 2 && cr(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  const upper = []; for (const p of [...pts].reverse()) { while (upper.length >= 2 && cr(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
/** Minimum-area oriented rectangle of a point set: {centre, length, thickness, angle (radians in [0,pi))}. */
export function orientedBox(points) {
  const hull = convexHull(points); if (hull.length < 3) throw Error('DEGENERATE_WALL');
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-9) continue;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v = [-u[1], u[0]], pu = hull.map(p => p[0] * u[0] + p[1] * u[1]), pv = hull.map(p => p[0] * v[0] + p[1] * v[1]);
    const lu = Math.max(...pu) - Math.min(...pu), lv = Math.max(...pv) - Math.min(...pv);
    if (!best || lu * lv < best.area) best = {area: lu * lv, lu, lv, u, v, cu: (Math.max(...pu) + Math.min(...pu)) / 2, cv: (Math.max(...pv) + Math.min(...pv)) / 2};
  }
  const long = best.lu >= best.lv, axis = long ? best.u : best.v, normal = long ? best.v : best.u, cAxis = long ? best.cu : best.cv, cNormal = long ? best.cv : best.cu;
  return {centre: [cAxis * axis[0] + cNormal * normal[0], cAxis * axis[1] + cNormal * normal[1]], length: Math.max(best.lu, best.lv), thickness: Math.min(best.lu, best.lv),
    angle: ((Math.atan2(axis[1], axis[0]) % Math.PI) + Math.PI) % Math.PI};
}
const wallLayerAccepted = layer => /^(?:A-WALL(?:-EXT|-PRHT)?|L-SITE)$/.test(layer || '');
function wallBoxes(pointsById, level) {
  return [...pointsById].map(([id, points]) => ({id, level, box: orientedBox(points)}));
}
export function wallsFromDxf(text, level) {
  const pointsById = new Map();
  for (const item of dxfPolylines(text)) if (wallLayerAccepted(item.layer) && item.closed) for (const id of item.ids) { if (!pointsById.has(id)) pointsById.set(id, []); pointsById.get(id).push(...item.points); }
  return wallBoxes(pointsById, level);
}
export function wallsFromSvg(svg) {
  return svgGroups(svg, 'data-wall-id').map(item => ({id: item.id, level: item.level, box: orientedBox(item.rings.flat())}));
}
/** Rendered walls: every vertex of the room-facing faces traced to a wall id, world matrix applied. Also returns
 *  the measured vertical extent so it can be checked against the source level height by the caller. */
export function wallsFromScene(scene) {
  const result = new Map();
  scene.updateMatrixWorld(true);
  scene.traverse(mesh => {
    const tags = mesh.userData?.tags, geometry = mesh.geometry, position = geometry?.attributes?.position;
    if (!tags?.length || !position) return;
    const index = geometry.index, triangles = (index ? index.count : position.count) / 3, e = mesh.matrixWorld.elements;
    for (let t = 0; t < tags.length; t++) {
      const tag = tags[t].tag; if (!tag || tag.kind !== 'wall' || !tag.wallId) continue;
      const end = t + 1 < tags.length ? tags[t + 1].at : triangles, k = tag.level + ':' + tag.wallId;
      if (!result.has(k)) result.set(k, {id: tag.wallId, level: tag.level, points: new Map(), minY: Infinity, maxY: -Infinity});
      const row = result.get(k);
      for (let face = tags[t].at; face < end; face++) for (let j = 0; j < 3; j++) {
        const n = index ? index.getX(face * 3 + j) : face * 3 + j, x = position.getX(n), y = position.getY(n), z = position.getZ(n);
        const p = [e[0] * x + e[4] * y + e[8] * z + e[12], -(e[2] * x + e[6] * y + e[10] * z + e[14])], height = e[1] * x + e[5] * y + e[9] * z + e[13];
        row.points.set(pointKey(p), p); row.minY = Math.min(row.minY, height); row.maxY = Math.max(row.maxY, height);
      }
    }
  });
  return [...result.values()].map(r => ({id: r.id, level: r.level, box: orientedBox([...r.points.values()]), renderedElevation: {min: r.minY, max: r.maxY}}));
}
const angleGap = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d) * 180 / Math.PI; };
/** CAD and SVG must agree in every quantity; the rendered wall must keep direction, thickness and cross-axis
 *  position, may only be trimmed at its ends, and must not grow beyond the plan wall. */
export function compareWallOutputs({CAD, SVG, rendered}, {limits = WALL_LIMITS_M} = {}) {
  if (![CAD, SVG, rendered].every(Array.isArray) || !CAD.length) return {status: 'UNKNOWN', kind: 'wall', errors: ['NO_EXTRACTED_GEOMETRY']};
  const errors = [], base = keyed(CAD, errors), svg = keyed(SVG, errors), found = keyed(rendered, errors);
  const axisOf = box => [Math.cos(box.angle), Math.sin(box.angle)];
  for (const [k, w] of base) {
    const s = svg.get(k);
    if (!s) errors.push('SVG:MISSING:' + k);
    else if (angleGap(w.box.angle, s.box.angle) > limits.renderedAngleDeg || [Math.abs(w.box.length - s.box.length), Math.abs(w.box.thickness - s.box.thickness), Math.hypot(w.box.centre[0] - s.box.centre[0], w.box.centre[1] - s.box.centre[1])].some(v => v > limits.plan)) errors.push('SVG:GEOMETRY:' + k);
    const r = found.get(k);
    if (!r) { errors.push('rendered:MISSING:' + k); continue; }
    const u = axisOf(w.box), v = [-u[1], u[0]], dc = [r.box.centre[0] - w.box.centre[0], r.box.centre[1] - w.box.centre[1]];
    const along = dc[0] * u[0] + dc[1] * u[1], across = dc[0] * v[0] + dc[1] * v[1];
    // interval of the rendered wall along the plan axis, relative to the plan wall's own interval
    const lo = along - r.box.length / 2 + w.box.length / 2, hi = along + r.box.length / 2 + w.box.length / 2;
    if (angleGap(w.box.angle, r.box.angle) > limits.renderedAngleDeg) errors.push('rendered:ANGLE:' + k);
    if (Math.abs(r.box.thickness - w.box.thickness) > limits.plan) errors.push('rendered:THICKNESS:' + k);
    if (Math.abs(across) > limits.renderedCrossAxis) errors.push('rendered:CROSS_AXIS:' + k);
    if (lo < -limits.renderedLonger || hi > w.box.length + limits.renderedLonger) errors.push('rendered:LONGER:' + k);
    if (lo > limits.renderedEndTrim || w.box.length - hi > limits.renderedEndTrim) errors.push('rendered:TRIMMED_TOO_FAR:' + k);
  }
  for (const k of svg.keys()) if (!base.has(k)) errors.push('SVG:EXTRA:' + k);
  for (const k of found.keys()) if (!base.has(k)) errors.push('rendered:EXTRA:' + k);
  return {status: errors.length ? 'FAIL' : 'MATCHED', kind: 'wall', elements: base.size, limitsM: limits, errors};
}
/** Rendered wall heights against the level extents supplied from the source model (not measured from outputs). */
/** `wallHeights`: ارتفاع الجدار المعلن في الوثيقة (سياج/جدار منخفض) بمفتاح level:id؛ ما بلا ارتفاع معلن يُقارن بارتفاع الدور. */
export function checkWallHeights(rendered, levels, {tolerance = .01, wallHeights = {}} = {}) {
  const errors = [];
  for (const wall of rendered) {
    const level = levels[wall.level];
    if (!level) { errors.push('NO_LEVEL:' + wall.level); continue; }
    if (wall.renderedElevation.min < level.base - (level.belowGrade ?? 0) - tolerance || wall.renderedElevation.max > level.top + tolerance) errors.push('OUTSIDE_LEVEL:' + wall.level + ':' + wall.id);
    const own = wallHeights[wall.level + ':' + wall.id], height = wall.renderedElevation.max - wall.renderedElevation.min;
    // الجدار المنخفض يمتد تحت منسوب الأرض (تأسيس) فتُقارن قمته بارتفاعه المعلن فوق منسوب الدور، لا الامتداد الكلي
    if (Number.isFinite(own)) { if (Math.abs(wall.renderedElevation.max - (level.base + own)) > Math.max(tolerance, .02)) errors.push('WALL_HEIGHT_MISMATCH:' + wall.level + ':' + wall.id); }
    else if (height < (level.top - level.base) * .9) errors.push('SHORT_WALL:' + wall.level + ':' + wall.id);
  }
  return {status: errors.length ? 'FAIL' : 'MATCHED', kind: 'wall-height', walls: rendered.length, errors};
}

// ---------------------------------------------------------------- openings
/** Every LWPOLYLINE, LINE and ARC with its layer and Mizan ids; ARC contributes centre, start and end points. */
export function dxfDrawables(text) {
  const lines = String(text).split(/\r?\n/), pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i].trim(), lines[i + 1].trim()]);
  const origin = pairs.find(([c, v]) => c === '999' && v.startsWith('MIZAN-ORIGIN '))?.[1].split(' ').slice(1).map(num);
  if (!origin || origin.length !== 2 || !origin.every(Number.isFinite)) throw Error('DXF_ORIGIN_UNAVAILABLE');
  const out = [], first = (entity, code) => num(entity.find(([c]) => c === code)?.[1]); let entity = [];
  const finish = () => {
    const type = entity[0]?.[1]; if (!['LWPOLYLINE', 'LINE', 'ARC'].includes(type)) return;
    const ids = entity.filter(([c]) => c === '1000').map(([, v]) => v), layer = entity.find(([c]) => c === '8')?.[1], at = (x, y) => [x + origin[0], y + origin[1]];
    let points = [];
    if (type === 'LINE') points = [at(first(entity, '10'), first(entity, '20')), at(first(entity, '11'), first(entity, '21'))];
    else if (type === 'ARC') {
      const cx = first(entity, '10'), cy = first(entity, '20'), r = first(entity, '40'), a = first(entity, '50') * Math.PI / 180, b = first(entity, '51') * Math.PI / 180;
      points = [at(cx, cy), at(cx + r * Math.cos(a), cy + r * Math.sin(a)), at(cx + r * Math.cos(b), cy + r * Math.sin(b))];
    } else for (let i = 0; i < entity.length; i++) if (entity[i][0] === '10') points.push(at(num(entity[i][1]), num(entity[i + 1]?.[1])));
    if (points.some(p => !p.every(Number.isFinite))) throw Error('INVALID_DXF_ENTITY');
    out.push({type, layer, ids, points});
  };
  for (const pair of pairs) { if (pair[0] === '0') { finish(); entity = []; } entity.push(pair); }
  finish(); return out;
}
export function openingsFromDxf(text, level) {
  const map = new Map();
  for (const item of dxfDrawables(text)) {
    let id = item.ids.find(v => v.startsWith('door:'))?.slice(5);
    if (!id && item.type === 'LWPOLYLINE' && item.layer === 'A-GLAZ') id = item.ids[0];
    if (!id) continue;
    if (!map.has(id)) map.set(id, {id, level, points: []});
    map.get(id).points.push(...item.points);
  }
  return [...map.values()];
}
export const openingsFromSvg = svg => svgGroups(svg, 'data-opening-id').map(item => ({id: item.id, level: item.level, points: item.rings.flat()}));
export function openingsFromScene(scene) {
  return taggedTriangles(scene, 'opening').map(item => {
    const points = new Map(); let minY = Infinity, maxY = -Infinity;
    for (const tri of item.triangles) for (const [x, y, z] of tri) { points.set(pointKey([x, -z]), [x, -z]); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    return {id: item.id, level: item.level, points: [...points.values()], renderedElevation: {min: minY, max: maxY}};
  });
}

const alongInterval = (points, angle) => { const u = [Math.cos(angle), Math.sin(angle)], a = points.map(p => p[0] * u[0] + p[1] * u[1]); return [Math.min(...a), Math.max(...a)]; };
/** `hostAngle(id)` returns the host wall direction (radians) taken from the CAD wall extraction. */
export function compareOpeningOutputs({CAD, SVG, rendered}, {hostAngle, limits = OPENING_LIMITS_M} = {}) {
  if (typeof hostAngle !== 'function') throw Error('HOST_ANGLE_REQUIRED');
  if (![CAD, SVG, rendered].every(Array.isArray) || !CAD.length) return {status: 'UNKNOWN', kind: 'opening', errors: ['NO_EXTRACTED_GEOMETRY']};
  const errors = [], base = keyed(CAD, errors), svg = keyed(SVG, errors), found = keyed(rendered, errors);
  for (const [k, o] of base) {
    const angle = hostAngle(o.id, o.level);
    if (!Number.isFinite(angle)) { errors.push('NO_HOST_WALL:' + k); continue; }
    const [lo, hi] = alongInterval(o.points, angle), s = svg.get(k), r = found.get(k);
    if (!s) errors.push('SVG:MISSING:' + k); else { const [a, b] = alongInterval(s.points, angle); if (Math.abs(a - lo) > limits.plan || Math.abs(b - hi) > limits.plan) errors.push('SVG:GEOMETRY:' + k); }
    if (!r) { errors.push('rendered:MISSING:' + k); continue; }
    const [a, b] = alongInterval(r.points, angle);
    if (a > lo + limits.renderedUndershoot || b < hi - limits.renderedUndershoot) errors.push('rendered:UNDERSHOOT:' + k);
    if (lo - a > limits.renderedOvershoot || b - hi > limits.renderedOvershoot) errors.push('rendered:OVERSHOOT:' + k);
    if (Math.abs((a + b) / 2 - (lo + hi) / 2) > limits.renderedCentre) errors.push('rendered:CENTRE:' + k);
  }
  for (const k of svg.keys()) if (!base.has(k)) errors.push('SVG:EXTRA:' + k);
  for (const k of found.keys()) if (!base.has(k)) errors.push('rendered:EXTRA:' + k);
  return {status: errors.length ? 'FAIL' : 'MATCHED', kind: 'opening', elements: base.size, limitsM: limits, errors};
}
/** Rendered opening heights against sill/head heights supplied from the source building model. */
export function checkOpeningHeights(rendered, expected, {limits = OPENING_LIMITS_M} = {}) {
  const errors = [], notEvaluated = [];
  for (const o of rendered) {
    const e = expected[o.level + ':' + o.id];
    if (!e) { errors.push('NO_SOURCE:' + o.level + ':' + o.id); continue; }
    // An archway is a void in the wall: its emitter draws no head, so the rendered opening meshes cannot show its height.
    if (e.measurable === false) { notEvaluated.push(o.level + ':' + o.id); continue; }
    if (o.renderedElevation.min > e.base + limits.renderedUndershoot || o.renderedElevation.min < e.base - limits.renderedBelow) errors.push('SILL:' + o.level + ':' + o.id);
    if (o.renderedElevation.max < e.top - limits.renderedUndershoot || o.renderedElevation.max > e.top + limits.renderedAbove) errors.push('HEAD:' + o.level + ':' + o.id);
  }
  return {status: errors.length ? 'FAIL' : 'MATCHED', kind: 'opening-height', openings: rendered.length, errors, notEvaluated};
}

/** Source manifest: the ids that MUST appear in every output, read from the document itself, never from the caller's expectation. */
export function sourceManifest(doc) {
  const levels = new Set((doc?.levels || []).map(l => l.id));
  const ids = list => new Set((list || []).filter(x => x && x.id != null).map(x => (x.level ?? [...levels][0]) + ':' + x.id));
  // Rooms are derived by the document analysis (the same one every output is built from), not stored in the document.
  const analysis = analyzeDoc(doc), rooms = new Set();
  for (const l of doc?.levels || []) for (const r of analysis.levelById.get(l.id)?.rooms || []) if (r.net && r.net.length >= 3) rooms.add(l.id + ':' + r.id);
  return {room: rooms, wall: ids(doc?.walls), opening: ids(doc?.openings), stair: ids(doc?.stairs), fixture: ids(doc?.fixtures)};
}
/** Documented, justified absences only: outdoor pieces belong to the site plan, not the floor plan or its sheet. */
export const outdoorFixtureAllowance = doc => {
  const outdoor = new Set((doc?.fixtures || []).filter(f => isOutdoorKind(f.kind)).map(f => (f.level ?? doc.levels[0].id) + ':' + f.id));
  return (cls, output, key) => cls === 'fixture' && (output === 'CAD' || output === 'SVG') && outdoor.has(key);
};
/**
 * Completeness against the source manifest, independent of what the outputs agree on: an element absent from all three outputs
 * is invisible to cross-output comparison, so it is checked here. `allowed(cls, output, key)` lists documented, justified
 * absences (for example outdoor pieces that a plan sheet legitimately omits); everything else is reported.
 */
export function checkManifestCompleteness(manifest, extracted, {allowed = () => false} = {}) {
  const missing = [], extra = [];
  for (const [cls, expected] of Object.entries(manifest)) {
    if (!extracted[cls]) { missing.push({cls, output: '*', key: '*', reason: 'CLASS_NOT_EXTRACTED'}); continue; }
    for (const [output, rows] of Object.entries(extracted[cls])) {
      const got = new Set(rows.map(r => r.level + ':' + r.id));
      for (const key of expected) if (!got.has(key) && !allowed(cls, output, key)) missing.push({cls, output, key});
      for (const key of got) if (!expected.has(key)) extra.push({cls, output, key});
    }
  }
  return {status: missing.length || extra.length ? 'FAIL' : 'MATCHED', missing, extra, expected: Object.fromEntries(Object.entries(manifest).map(([k, v]) => [k, v.size]))};
}

/**
 * Independence is checked on the evidence, never accepted as a flag: every output must come from a different emitted artifact of the
 * format it claims (DXF text has entity sections, SVG text is an <svg> document, the scene is a THREE group), and no two outputs
 * may share the same bytes. `sources`: {CAD:{kind:'dxf',text}, SVG:{kind:'svg',text}, rendered:{kind:'scene',object}}.
 */
export function checkSourceIndependence(sources, hash) {
  const errors = [], seen = new Map(), expected = {CAD: 'dxf', SVG: 'svg', rendered: 'scene'};
  for (const [name, kind] of Object.entries(expected)) {
    const s = sources?.[name];
    if (!s) { errors.push(name + ':SOURCE_MISSING'); continue; }
    if (s.kind !== kind) errors.push(`${name}:WRONG_KIND:${s.kind}`);
    if (kind === 'dxf' && !(typeof s.text === 'string' && /\bSECTION\b/.test(s.text) && /\bENTITIES\b/.test(s.text))) errors.push(name + ':NOT_DXF_CONTENT');
    if (kind === 'svg' && !(typeof s.text === 'string' && /^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(s.text))) errors.push(name + ':NOT_SVG_CONTENT');
    if (kind === 'scene' && !(s.object && typeof s.object.traverse === 'function')) errors.push(name + ':NOT_A_SCENE');
    if (typeof s.text === 'string') { const h = hash(s.text); if (seen.has(h)) errors.push(`${name}:IDENTICAL_TO:${seen.get(h)}`); else seen.set(h, name); }
  }
  return {status: errors.length ? 'FAIL' : 'INDEPENDENT', errors};
}
