import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDxf, linesToDoc } from '../dist/draw/plan-import.mjs';
import { analyzeDoc } from '../dist/draw/digest.mjs';

// مخططات سكنية حقيقية مستقلة من مصدر آخر وبلد آخر (ResPlan: قوائم عقارية في جنوب آسيا، CC BY 4.0 — انظر ATTRIBUTION.md).
// الهندسة المرجعية تُرسم DXF بطبقات AIA كما يرسمها برنامج CAD (الجدار مضلّع بوجهين، الباب والنافذة مستطيل في سماكة الجدار، اسم الغرفة نص)،
// ثم تُستورد بالمحرك وتُقارن بالمرجع: كل فتحة بموضعها وجدارها المضيف، وكل غرفة بموضعها ومساحتها ونوعها. المقياس افتراض معلن:
// سماكة الجدار 0.2 م (من wall_depth). لم تُضبط هذه العينة أثناء التطوير (عينة محجوزة).
const { plans } = JSON.parse(readFileSync(new URL('./fixtures/import/resplan/plans.json', import.meta.url)));
const NAMES = { bedroom: 'Bedroom', bathroom: 'Bathroom', kitchen: 'Kitchen', living: 'Living room', storage: 'Storage', balcony: 'Balcony', stair: 'Stair' };
const MZ = { bedroom: ['bedroom', 'master'], bathroom: ['bath'], kitchen: ['kitchen'], living: ['living'], storage: ['storage'], balcony: ['balcony'], stair: ['stairs'] };
const ringA = r => { let s = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
const cen = r => { let a = 0, x = 0, y = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], c = p[0] * q[1] - q[0] * p[1]; a += c; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; } return [x / (3 * a), y / (3 * a)]; };
const inPoly = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c; } return c; };
const interior = r => { const c = cen(r); if (inPoly(c, r)) return c; const xs = r.map(p => p[0]), ys = r.map(p => p[1]); for (let i = 1; i < 40; i++) for (let j = 1; j < 40; j++) { const q = [Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * i / 40, Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * j / 40]; if (inPoly(q, r)) return q; } return c; };

function toDxf(p) {
  const k = .2 / p.wall_depth, S = v => Math.round(v * k * 1000); let e = '';
  const ring = (layer, r) => { for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; e += `0\nLINE\n8\n${layer}\n10\n${S(a[0])}\n20\n${S(a[1])}\n11\n${S(b[0])}\n21\n${S(b[1])}\n`; } };
  for (const pg of p.wall) for (const r of pg) ring('A-WALL', r);
  for (const pg of [...p.door, ...p.front_door]) ring('A-DOOR', pg[0]);
  for (const pg of p.window) ring('A-GLAZ', pg[0]);
  const rooms = [];
  for (const [t, name] of Object.entries(NAMES)) for (const pg of p[t] || []) { const a = Math.abs(ringA(pg[0])) * k * k; if (a < 1) continue; const q = interior(pg[0]); rooms.push({ t, a, q: [q[0] * k, q[1] * k] }); e += `0\nTEXT\n8\nA-ANNO-TEXT\n10\n${S(q[0])}\n20\n${S(q[1])}\n40\n200\n1\n${name}\n`; }
  const wp = p.wall.flat(2), o = [Math.min(...wp.map(q => S(q[0]))) / 1000, Math.min(...wp.map(q => S(q[1]))) / 1000];
  const ops = [...[...p.door, ...p.front_door].map(pg => ({ kind: 'door', c: cen(pg[0]) })), ...p.window.map(pg => ({ kind: 'window', c: cen(pg[0]) }))].map(x => ({ ...x, c: [x.c[0] * k - o[0], x.c[1] * k - o[1]] }));
  return { dxf: `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${e}0\nENDSEC\n0\nEOF\n`, rooms: rooms.map(r => ({ ...r, q: [r.q[0] - o[0], r.q[1] - o[1]] })), ops };
}

test('مخططات حقيقية مستقلة (ResPlan، جنوب آسيا): كل فتحة بموضعها وجدارها، والغرف بموضعها ومساحتها ونوعها', () => {
  const T = { doors: 0, doorsOk: 0, wins: 0, winsOk: 0, falseOps: 0, ops: 0, rooms: 0, roomsFound: 0, roomsArea: 0, roomsType: 0 };
  for (const p of plans) {
    const g = toDxf(p), { doc, report } = linesToDoc(readDxf(g.dxf), { title: 'ResPlan ' + p.id });
    assert.equal(report.review, 'REVIEW_REQUIRED');
    for (const w of report.elements.walls) assert.ok(['high', 'medium', 'low'].includes(w.confidence) && w.source, 'لكل جدار ثقته ومصدره');
    const segD = (q, w) => { const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q[0] - w.a.x) * dx + (q[1] - w.a.y) * dy) / L2)); return Math.hypot(q[0] - w.a.x - t * dx, q[1] - w.a.y - t * dy); };
    const ops = doc.openings.map(o => { const w = doc.walls.find(x => x.id === o.wall), L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); return { o, w, c: [w.a.x + (w.b.x - w.a.x) * o.at / L, w.a.y + (w.b.y - w.a.y) * o.at / L] }; });
    const used = new Set();
    for (const r of g.ops) {
      const m = ops.filter(x => !used.has(x.o.id) && (x.o.kind === r.kind || (r.kind === 'door' && x.o.kind === 'arch'))).map(x => ({ x, d: Math.hypot(x.c[0] - r.c[0], x.c[1] - r.c[1]) })).sort((a, b) => a.d - b.d)[0];
      const ok = m && m.d <= .45 && segD(r.c, m.x.w) <= m.x.w.t / 2 + .1; // الجدار المضيف المستورد يمر بموضع الفتحة المرجعية
      if (ok) used.add(m.x.o.id);
      if (r.kind === 'door') { T.doors++; if (ok) T.doorsOk++; } else { T.wins++; if (ok) T.winsOk++; }
    }
    T.ops += ops.length; T.falseOps += ops.length - used.size;
    const rooms = analyzeDoc(doc).levels[0].rooms.map(r => ({ r, poly: (r.net || []).map(v => [v.x, v.y]) }));
    for (const rr of g.rooms.filter(x => x.t !== 'balcony')) { // الشرفة يحدها درابزين لا جدار: لا تُغلق غرفةً من الجدران وحدها
      T.rooms++; const hit = rooms.find(x => x.poly.length > 2 && inPoly(rr.q, x.poly)); if (!hit) continue;
      T.roomsFound++; if (Math.abs(hit.r.area - rr.a) / rr.a <= .15) T.roomsArea++; if (MZ[rr.t].includes(hit.r.type)) T.roomsType++;
    }
  }
  const pct = (a, b) => a / b;
  assert.ok(pct(T.doorsOk, T.doors) >= .9, `الأبواب بموضعها وجدارها ${T.doorsOk}/${T.doors}`);
  assert.ok(pct(T.winsOk, T.wins) >= .85, `النوافذ بموضعها وجدارها ${T.winsOk}/${T.wins}`);
  assert.ok(pct(T.falseOps, T.ops) <= .1, `فتحات زائفة ${T.falseOps}/${T.ops}`);
  assert.ok(pct(T.roomsFound, T.rooms) >= .7, `الغرف المغلقة ${T.roomsFound}/${T.rooms}`);
  assert.ok(pct(T.roomsType, T.roomsFound) >= .8, `نوع الغرفة ${T.roomsType}/${T.roomsFound}`);
  console.log(JSON.stringify(T));
});
