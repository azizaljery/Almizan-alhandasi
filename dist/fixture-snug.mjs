// تثبيت الأدوات الصحية والثلاجة داخل صافي الجدار بعد اكتمال التوليد والاختيار.
// المشكلة: مواضع الأدوات في المولّد تُحسب من محور الجدار فيتداخل ظهر القطعة 3–10 سم مع الجدار.
// الحل: يبقى وجه القطعة الأمامي حيث هو (فلا يتغيّر مجال فتح الأبواب ولا ترتيب بحث المولّد) ويُنقص عمقها بمقدار التجاوز.
// يعمل على نسخة المخرجات فقط؛ لا يمس البحث ولا الاختيار ولا بوابات القبول.
import { analyzeDesign } from './sharaa-v3/relations.mjs';
import { pointInPolygon } from './draw/geom.mjs';

export const SNUG_KINDS = Object.freeze(new Set(['wc', 'basin', 'shower', 'fridge']));
export const SNUG_MAX_M = 0.15; // أكبر تجاوز يُعالَج؛ ما فوقه ليس خطأ تثبيت وإنما موضع خاطئ فيُترك للناقد
const TOL = 0.03;
const corners = (f, d = f.d, x = f.x, y = f.y) => { const c = Math.cos(f.rot || 0), s = Math.sin(f.rot || 0), hw = f.w / 2, hd = d / 2; return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => ({ x: x + a * c - b * s, y: y + a * s + b * c })); };

/** يعدّل fixtures المستند في مكانه ويعيد عدد القطع المعدّلة. لا يلمس غير الأدوات المعرّفة ولا ما تجاوز SNUG_MAX_M. */
export function snugFixtures(doc) {
  if (!doc || !Array.isArray(doc.fixtures) || !doc.fixtures.length) return 0;
  let model; try { model = analyzeDesign(doc); } catch { return 0; }
  let n = 0;
  for (const f of doc.fixtures) {
    if (!SNUG_KINDS.has(f.kind)) continue;
    const room = model.rooms.find(r => r.level === f.level && pointInPolygon({ x: f.x, y: f.y }, r.net));
    if (!room) continue;
    const out = c => c.filter(p => !pointInPolygon(p, room.net, TOL)).length;
    if (!out(corners(f))) continue;
    for (const p of [0.02, 0.04, 0.06, 0.08, 0.10, 0.12, SNUG_MAX_M]) {
      if (f.d - p < f.d * 0.7) break;
      const c = Math.cos(f.rot || 0), s = Math.sin(f.rot || 0);
      let done = false;
      for (const sign of [1, -1]) {
        const d2 = f.d - p, x2 = f.x + sign * (-s) * p / 2, y2 = f.y + sign * c * p / 2;
        if (!out(corners(f, d2, x2, y2))) { f.d = Math.round(d2 * 1000) / 1000; f.x = Math.round(x2 * 1000) / 1000; f.y = Math.round(y2 * 1000) / 1000; n++; done = true; break; }
      }
      if (done) break;
    }
  }
  return n;
}

/** يطبّق التثبيت على نتيجة مولّد (designs: [{doc}]) وينسخ عدد المعدّل في design.snugged. */
export function snugResult(res) {
  for (const d of res?.designs || []) { try { const doc = typeof d.doc === 'string' ? null : d.doc; const k = doc ? snugFixtures(doc) : 0; if (k) d.snugged = k; } catch { /* يبقى التصميم كما هو */ } }
  return res;
}
export default { snugFixtures, snugResult, SNUG_KINDS, SNUG_MAX_M };
