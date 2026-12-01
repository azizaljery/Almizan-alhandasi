// يكتب في المستند موضع الفتحة بعد إزاحة النموذج الهندسي لها عن العقد، فيتّفق المصدر مع كل المخرجات (CAD/2D/3D).
// يعدّل الموضع `at` فقط ولا يمسّ العرض/الارتفاع/الحافة/النوع؛ وإن لم يُزل التعديل الإزاحة تُعاد القيمة الأصلية ولا يُخفى الأمر.
import { buildingModel } from './building-model.mjs';
export function clearOpeningPositions(doc) {
  const walls = new Map(doc.walls.map(w => [`${w.level}:${w.id}`, w])), src = new Map(doc.openings.map(o => [`${o.level}:${o.id}`, o]));
  const moves = [];
  for (const L of buildingModel(doc).levels) for (const o of L.solids.openings) {
    if (!o.adjusted) continue;
    const s = src.get(`${L.id}:${o.id}`), w = walls.get(`${L.id}:${o.wallId}`);
    if (!s || !w || Math.abs(o.w - s.w) > 1e-6) continue; // العرض المقصوص ليس إزاحة موضع: يبقى معلنًا في مراجعة التصميم
    const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, len = Math.hypot(dx, dy); if (!(len > 0)) continue;
    const at = ((o.center.x - w.a.x) * dx + (o.center.y - w.a.y) * dy) / len;
    if (Number.isFinite(at) && Math.abs(at - s.at) > 1e-9) moves.push({ s, from: s.at, to: Math.round(at * 1e6) / 1e6 });
  }
  for (const m of moves) m.s.at = m.to;
  if (moves.length) { // تحقق: لا إزاحة متبقية على ما حرّكناه، وإلا تُعاد
    const still = new Set(); for (const L of buildingModel(doc).levels) for (const o of L.solids.openings) if (o.adjusted) still.add(`${L.id}:${o.id}`);
    for (const m of moves) if (still.has(`${m.s.level}:${m.s.id}`)) m.s.at = m.from;
  }
  return moves.filter(m => m.s.at !== m.from).length;
}
export default { clearOpeningPositions };
