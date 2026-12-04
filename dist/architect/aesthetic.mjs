// الذكاء الجمالي المقيس (قراءة فقط، إرشادي — لا يدخل Mizan Score ولا يُلزم): إيقاع الواجهات وانتظامها، محاذاة رؤوس النوافذ،
// نسبة المصمت إلى المفتوح لكل واجهة، تناظر الواجهة الأمامية حول منتصفها، محور المدخل، وتناسب الغرف.
// كل رقم يُحسب من النوافذ والجدران المرسومة؛ ما لا يكفي لحسابه (أقل من نافذتين على الواجهة) يبقى null «غير مقيس».
import { analyzeDoc } from '../draw/digest.mjs';

export const AESTHETIC_VERSION = 'aesthetic/1';
const r2 = v => Math.round(v * 100) / 100;
const HABITABLE = new Set(['bedroom', 'master', 'living', 'majlis', 'dining', 'kitchen', 'office']);

export function aestheticMetrics(doc, { model = null } = {}) {
  const m = model || analyzeDoc(doc), lv = m.levels[0], height = doc.levels[0]?.height || 3.2;
  if (!lv) return { v: AESTHETIC_VERSION, facades: [], front: null, entryAxis: null, proportion: null };
  // أطوال الواجهات لكل جهة من أضلاع الغرف الخارجية
  const sideLen = {}; for (const r of lv.rooms) for (const e of r.edges.filter(e => e.exterior)) sideLen[e.side] = (sideLen[e.side] || 0) + e.length;
  const wins = lv.openings.filter(o => o.window).map(o => ({ o, s: o.sides.find(sd => sd.exterior) })).filter(x => x.s);
  const facades = Object.entries(sideLen).map(([side, len]) => {
    const ws = wins.filter(x => x.s.compass === side), area = ws.reduce((t, x) => t + x.o.w * x.o.h, 0);
    const horiz = Math.abs(ws[0]?.u?.x ?? ws[0]?.o.u?.x ?? 1) > .5, pos = ws.map(x => horiz ? x.o.p.x : x.o.p.y).sort((a, b) => a - b);
    const gaps = pos.slice(1).map((v, i) => v - pos[i]).filter(g => g > .05), mean = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
    const cv = gaps.length >= 2 ? Math.sqrt(gaps.reduce((t, g) => t + (g - mean) ** 2, 0) / gaps.length) / mean : null;
    const heads = ws.map(x => r2((x.o.o.sill ?? 0) + x.o.h)), mode = heads.length ? [...heads].sort((a, b) => heads.filter(h => Math.abs(h - b) < .05).length - heads.filter(h => Math.abs(h - a) < .05).length)[0] : null;
    return { side, lengthM: r2(len), windows: ws.length, voidRatio: r2(area / (len * height)), rhythmCV: cv == null ? null : r2(cv), headAligned: heads.length >= 2 ? r2(heads.filter(h => Math.abs(h - mode) < .05).length / heads.length) : null };
  });
  // الواجهة الأمامية = جهة باب المدخل؛ التناظر: نسبة النوافذ التي لها نظير معكوس حول منتصف الواجهة (± 0.3 م)
  const entryOp = lv.openings.find(o => o.door && o.o.entry) || lv.openings.find(o => o.door && o.sides.length === 1);
  let front = null, entryAxis = null;
  if (entryOp) {
    const side = entryOp.sides[0]?.compass, horiz = Math.abs(entryOp.u?.x ?? 1) > .5, coord = p => horiz ? p.x : p.y;
    const edges = lv.rooms.flatMap(r => r.edges.filter(e => e.exterior && e.side === side)), lo = Math.min(...edges.flatMap(e => [coord(e.a), coord(e.b)])), hi = Math.max(...edges.flatMap(e => [coord(e.a), coord(e.b)])), mid = (lo + hi) / 2;
    const xs = wins.filter(x => x.s.compass === side).map(x => coord(x.o.p)), matched = xs.filter(x => xs.some(y => Math.abs((2 * mid - x) - y) < .3)).length;
    front = { side, windows: xs.length, symmetry: xs.length >= 2 ? r2(matched / xs.length) : null, entryOffsetFromMidM: r2(Math.abs(coord(entryOp.p) - mid)) };
    const inner = entryOp.sides[0]?.room; if (inner?.centroid) entryAxis = { room: inner.name, offsetM: r2(Math.abs(coord(entryOp.p) - coord(inner.centroid))) };
  }
  const hab = lv.rooms.filter(r => !r.unlabelled && HABITABLE.has(r.type) && r.rect?.w > 0), good = hab.filter(r => r.rect.l / r.rect.w <= 1.6);
  return { v: AESTHETIC_VERSION, facades, front, entryAxis, proportion: hab.length ? { rooms: hab.length, within16: good.length, share: r2(good.length / hab.length) } : null,
    note: 'إرشادي مقيس من الرسم؛ لا يدخل درجة الميزان ولا يُعد حكمًا جماليًا نهائيًا.' };
}

/** ملخص مقارن لكل تصميم: أقل تباين إيقاع، أعلى محاذاة، أعلى تناظر أمامي، أعلى تناسب. null = غير مقيس. */
export function aestheticSummary(a) {
  const fs = a.facades.filter(f => f.windows >= 3), avg = xs => xs.length ? r2(xs.reduce((s, v) => s + v, 0) / xs.length) : null;
  return { rhythmCV: avg(fs.map(f => f.rhythmCV).filter(v => v != null)), headAligned: avg(a.facades.map(f => f.headAligned).filter(v => v != null)), frontSymmetry: a.front?.symmetry ?? null, proportion: a.proportion?.share ?? null };
}

export default { AESTHETIC_VERSION, aestheticMetrics, aestheticSummary };
