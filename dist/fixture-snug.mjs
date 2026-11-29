// تثبيت الأدوات الصحية والثلاجة داخل صافي الجدار بعد اكتمال التوليد والاختيار.
// المشكلة: مواضع الأدوات في المولّد تُحسب من محور الجدار فيتداخل ظهر القطعة 3–10 سم مع الجدار.
// الحل بالترتيب: (1) إزاحة القطعة إلى الداخل بمقدار التجاوز بأبعادها الحقيقية، إن لم تُنتج مشكلة جديدة في مراجعة المستند (فتح باب، تداخل، مساحة)؛
// (2) وإلا إزاحة جانبية على امتداد الجدار. أبعاد القطعة (الطول والعرض والعمق) لا تُمس أبدًا؛ ما لم يصلح يُترك للناقد.
// يعمل على نسخة المخرجات فقط؛ لا يمس البحث ولا الاختيار ولا بوابات القبول.
import { analyzeDesign } from './sharaa-v3/relations.mjs';
import { pointInPolygon } from './draw/geom.mjs';
import { reviewDoc } from './draw/review.mjs';

// بتوجيه صاحب المشروع: أبعاد القطعة تُعدَّل بحسب المساحة ولا تُقيَّد بأطوال كتالوجية ثابتة؛ لذلك يشمل التثبيت كل أثاث صلب عدا وحدات المطبخ (طولها يتبع الجدار) والسجاد (طبقة أرضية).
export const SNUG_KINDS = Object.freeze(new Set(['wc', 'basin', 'shower', 'fridge']));
const SKIP_KINDS = new Set(['kitchen-run', 'rug']);
export const SNUG_MAX_M = 0.15; // أكبر تجاوز يُعالَج؛ ما فوقه ليس خطأ تثبيت وإنما موضع خاطئ فيُترك للناقد
const TOL = 0.03;
export const MIN_DEPTH_RATIO = 0.85; // آخر ملاذ: لا يقل العمق عن 85٪ من الأصل
const issueCount = doc => { try { return reviewDoc(doc).length; } catch { return null; } };
const corners = (f, d = f.d, x = f.x, y = f.y) => { const c = Math.cos(f.rot || 0), s = Math.sin(f.rot || 0), hw = f.w / 2, hd = d / 2; return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => ({ x: x + a * c - b * s, y: y + a * s + b * c })); };

/** يعدّل fixtures المستند في مكانه ويعيد عدد القطع المعدّلة. لا يلمس غير الأدوات المعرّفة ولا ما تجاوز SNUG_MAX_M. */
export function snugFixtures(doc) {
  // الإزاحة قد تعتمد على قطعة مجاورة لم تُعالَج بعد؛ تُعاد المحاولة حتى الثبات (3 مرات كحد أقصى)
  let total = 0;
  for (let pass = 0; pass < 3; pass++) { const k = snugPass(doc); total += k; if (!k) break; }
  return total;
}
function snugPass(doc) {
  if (!doc || !Array.isArray(doc.fixtures) || !doc.fixtures.length) return 0;
  let model; try { model = analyzeDesign(doc); } catch { return 0; }
  let n = 0;
  for (const f of doc.fixtures) {
    if (SKIP_KINDS.has(f.kind)) continue;
    const room = model.rooms.find(r => r.level === f.level && pointInPolygon({ x: f.x, y: f.y }, r.net));
    if (!room) continue;
    const out = c => c.filter(p => !pointInPolygon(p, room.net, TOL)).length;
    if (!out(corners(f))) continue;
    const c = Math.cos(f.rot || 0), s = Math.sin(f.rot || 0), x0 = f.x, y0 = f.y, d0 = f.d, base = issueCount(doc);
    let fixed = false;
    // (1) إزاحة بالأبعاد الحقيقية
    for (const p of [0.02, 0.04, 0.06, 0.08, 0.10, 0.12, SNUG_MAX_M]) {
      for (const sign of [1, -1]) {
        const x2 = x0 + sign * (-s) * p, y2 = y0 + sign * c * p;
        if (out(corners(f, d0, x2, y2))) continue;
        f.x = Math.round(x2 * 1000) / 1000; f.y = Math.round(y2 * 1000) / 1000;
        const after = issueCount(doc);
        if (base !== null && after !== null && after <= base) { fixed = true; n++; break; }
        f.x = x0; f.y = y0;
      }
      if (fixed) break;
    }
    if (fixed) continue;
    // (2) إزاحة إلى الداخل مع تحريك جانبي على امتداد الجدار (بالأبعاد الحقيقية نفسها) لتفادي فتح باب أو قطعة مجاورة
    for (const p of [0.02, 0.04, 0.06, 0.08, 0.10, 0.12, SNUG_MAX_M]) {
      for (const lat of [0.05, -0.05, 0.1, -0.1, 0.15, -0.15, 0.2, -0.2]) for (const sign of [1, -1]) {
        if (fixed) break;
        const x2 = x0 + sign * (-s) * p + lat * c, y2 = y0 + sign * c * p + lat * s;
        if (out(corners(f, d0, x2, y2))) continue;
        f.x = Math.round(x2 * 1000) / 1000; f.y = Math.round(y2 * 1000) / 1000;
        const after = issueCount(doc);
        if (base !== null && after !== null && after <= base) { fixed = true; n++; break; }
        f.x = x0; f.y = y0;
      }
      if (fixed) break;
    }
    if (fixed) continue;
    // (3) بتوجيه صاحب المشروع (2026-11-29): أبعاد القطعة تُعدَّل بحسب المساحة؛ فيبقى وجهها الأمامي ويُنقص عمقها بحد أدنى MIN_DEPTH_RATIO
    for (const p of [0.02, 0.04, 0.06, 0.08, 0.10, 0.12, SNUG_MAX_M]) {
      if (d0 - p < d0 * MIN_DEPTH_RATIO) break;
      let done = false;
      for (const sign of [1, -1]) {
        const d2 = d0 - p, x2 = x0 + sign * (-s) * p / 2, y2 = y0 + sign * c * p / 2;
        if (out(corners(f, d2, x2, y2))) continue;
        f.d = Math.round(d2 * 1000) / 1000; f.x = Math.round(x2 * 1000) / 1000; f.y = Math.round(y2 * 1000) / 1000; n++; done = true; break;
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
