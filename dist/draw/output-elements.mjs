// Independent extraction of non-room elements from the emitted CAD, 2D and rendered 3D outputs.
// Identity comes only from tags written by each exporter; coordinates always come from the artifact
// itself (DXF entities, SVG polygons, rendered triangles after the real world matrix), never from the
// source document. Every class declares its own tolerance and its own scope; unmeasured classes stay
// NOT_EVALUATED in the caller's summary.
import {cleanRing, sameRing, toNumber as num, parseAttrs, pointKey} from './output-parity.mjs';

export const ELEMENT_TOLERANCE_M = Object.freeze({
  stair: .004,      // tread/landing rectangles are emitted from one layout: same export tolerance as rooms
  fixture: .004     // 2D symbol outline pose; the rendered footprint is compared separately (see compareFixtureOutputs)
});
/** Rendered furniture is a modelled object, not the 2D symbol rectangle. Measured on flow-30x20 and flow-court
 *  (39-41 fixtures, 11 kinds): the mesh never undershoots its outline (min -0.000 m); its centre moves at most
 *  0.055 m (basin tap/bowl) and it overshoots at most 0.769 m (dining chairs). These bounds are therefore
 *  empirical class tolerances for pose-level parity, not a code or manufacturing tolerance. */
export const RENDERED_FIXTURE_LIMITS_M = Object.freeze({undershoot: .004, centre: .08, overshoot: 1});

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
export function compareFixtureOutputs({CAD, SVG, rendered}, {tolerance = ELEMENT_TOLERANCE_M.fixture, limits = RENDERED_FIXTURE_LIMITS_M} = {}) {
  if (!Array.isArray(CAD) || !Array.isArray(SVG) || !Array.isArray(rendered) || !CAD.length) return {status: 'UNKNOWN', kind: 'fixture', errors: ['NO_EXTRACTED_GEOMETRY']};
  const planCheck = compareRingOutputs({CAD, SVG}, {kind: 'fixture', tolerance}), errors = [...planCheck.errors];
  const found = keyed(rendered, errors);
  for (const item of CAD) {
    const k = item.level + ':' + item.id, r = found.get(k);
    if (!r) { errors.push('rendered:MISSING:' + k); continue; }
    if (item.rings.length !== 1 || item.rings[0].length !== 4) { errors.push('CAD:NOT_A_POSE_RECTANGLE:' + k); continue; }
    const ring = item.rings[0], axis = [ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]], width = Math.hypot(...axis);
    const u = [axis[0] / width, axis[1] / width], v = [-u[1], u[0]], depth = Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]), c = centreOf(ring);
    if (!r.points?.length) { errors.push('rendered:EMPTY:' + k); continue; }
    const a = r.points.map(p => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1]), b = r.points.map(p => (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1]);
    const w = Math.max(...a) - Math.min(...a), d = Math.max(...b) - Math.min(...b), shift = Math.hypot((Math.max(...a) + Math.min(...a)) / 2, (Math.max(...b) + Math.min(...b)) / 2);
    if (w < width - limits.undershoot || d < depth - limits.undershoot) errors.push('rendered:UNDERSHOOT:' + k);
    if (shift > limits.centre) errors.push('rendered:CENTRE:' + k);
    if (w > width + limits.overshoot || d > depth + limits.overshoot) errors.push('rendered:OVERSHOOT:' + k);
  }
  const ids = new Set(CAD.map(x => x.level + ':' + x.id));
  return {status: errors.length ? 'FAIL' : 'MATCHED', kind: 'fixture', elements: ids.size, toleranceM: tolerance, renderedLimitsM: limits, errors,
    renderedOnly: [...found.keys()].filter(k => !ids.has(k))};
}
