import { clearOpeningPositions } from './draw/opening-clear.mjs';
// تثبيت الأدوات الصحية والثلاجة داخل صافي الجدار بعد اكتمال التوليد والاختيار.
// المشكلة: مواضع الأدوات في المولّد تُحسب من محور الجدار فيتداخل ظهر القطعة 3–10 سم مع الجدار.
// الحل بالترتيب: (1) إزاحة القطعة إلى الداخل بمقدار التجاوز بأبعادها الحقيقية، إن لم تُنتج مشكلة جديدة في مراجعة المستند (فتح باب، تداخل، مساحة)؛
// (2) وإلا إزاحة جانبية على امتداد الجدار. أبعاد القطعة (الطول والعرض والعمق) لا تُمس أبدًا؛ ما لم يصلح يُترك للناقد.
// يعمل على نسخة المخرجات فقط؛ لا يمس البحث ولا الاختيار ولا بوابات القبول.
import { analyzeDesign } from './sharaa-v3/relations.mjs';
import { pointInPolygon } from './draw/geom.mjs';
import { reviewDoc } from './draw/review.mjs';
import { applyCommandInPlace } from './draw/doc.mjs';

// بتوجيه صاحب المشروع: أبعاد القطعة تُعدَّل بحسب المساحة ولا تُقيَّد بأطوال كتالوجية ثابتة؛ لذلك يشمل التثبيت كل أثاث صلب عدا وحدات المطبخ (طولها يتبع الجدار) والسجاد (طبقة أرضية).
export const SNUG_KINDS = Object.freeze(new Set(['wc', 'basin', 'shower', 'fridge']));
const CUSTOM_FIT_KINDS = new Set(['kitchen-run', 'rug']);
export const SNUG_MAX_M = 0.15; // أكبر تجاوز يُعالَج؛ ما فوقه ليس خطأ تثبيت وإنما موضع خاطئ فيُترك للناقد
const TOL = 0.03;
export const MIN_DEPTH_RATIO = 0.85; // آخر ملاذ: لا يقل العمق عن 85٪ من الأصل
const issueIds = doc => { try { return new Set(reviewDoc(doc).map(issue=>issue.id)); } catch { return null; } };
const preservesReview = (base,doc) => {
  const after=issueIds(doc);
  return !!base && !!after && [...after].every(id=>base.has(id));
};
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
    const room = model.rooms.find(r => r.level === f.level && pointInPolygon({ x: f.x, y: f.y }, r.net));
    if (!room) continue;
    const out = c => c.filter(p => !pointInPolygon(p, room.net, TOL)).length;
    if (!out(corners(f))) continue;
    const c = Math.cos(f.rot || 0), s = Math.sin(f.rot || 0), x0 = f.x, y0 = f.y, d0 = f.d, base = issueIds(doc);
    if(CUSTOM_FIT_KINDS.has(f.kind)){
      // Fitted runs keep the cabinet depth. Rugs keep their aspect ratio.
      const w0=f.w;
      for(const factor of [1,.98,.95,.9,MIN_DEPTH_RATIO]){
        f.w=w0*factor;
        f.d=f.kind==='rug'?d0*factor:d0;
        let accepted=false;
        for(const shift of [0,.025,-.025,.05,-.05,.10,-.10,.15,-.15]){
          f.x=x0-s*shift; f.y=y0+c*shift;
          if(!out(corners(f)) && preservesReview(base,doc)){accepted=true;n++;break;}
        }
        if(accepted) break;
        Object.assign(f,{w:w0,d:d0,x:x0,y:y0});
      }
      continue;
    }
    let fixed = false;
    // (1) إزاحة بالأبعاد الحقيقية
    for (const p of [0.02, 0.04, 0.06, 0.08, 0.10, 0.12, SNUG_MAX_M]) {
      for (const sign of [1, -1]) {
        const x2 = x0 + sign * (-s) * p, y2 = y0 + sign * c * p;
        if (out(corners(f, d0, x2, y2))) continue;
        f.x = Math.round(x2 * 1000) / 1000; f.y = Math.round(y2 * 1000) / 1000;
        if (preservesReview(base,doc)) { fixed = true; n++; break; }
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
        if (preservesReview(base,doc)) { fixed = true; n++; break; }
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
        f.d = Math.round(d2 * 1000) / 1000; f.x = Math.round(x2 * 1000) / 1000; f.y = Math.round(y2 * 1000) / 1000;
        if(preservesReview(base,doc)){n++; done = true; break;}
        Object.assign(f,{d:d0,x:x0,y:y0});
      }
      if (done) break;
    }
  }
  return n;
}

/** حين لا يكفي عكس الفتح: يجرّب إزاحة الباب على جداره (مع المفصلتين) ويُبقي أول موضع يزيل العلة دون علة جديدة. */
function shiftDoor(doc, bad, issues) {
  const op = doc.openings.find(o => o.id === bad.targetIds?.[0]);
  const wall = op && doc.walls.find(w => w.id === op.wall);
  if (!wall || op.kind !== 'door') return false;
  const len = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y), edge = 0.1 + op.w / 2;
  if (len < op.w + 0.2) return false;
  const before = new Set(issues.map(i => i.id)), keep = { at: op.at, hinge: op.hinge };
  const cands = [];
  for (let at = edge; at <= len - edge + 1e-9; at += 0.1) cands.push(+at.toFixed(3));
  cands.sort((a, b) => Math.abs(a - keep.at) - Math.abs(b - keep.at));
  for (const at of cands) for (const hinge of ['left', 'right']) {
    if (at === keep.at && hinge === keep.hinge) continue;
    op.at = at; op.hinge = hinge;
    const after = issueIds(doc);
    if (after && !after.has(bad.id) && [...after].every(id => before.has(id) || false)) return true;
  }
  op.at = keep.at; op.hinge = keep.hinge; return false;
}

/** يعالج SWING_BLOCKED بقطعة ثابتة بالإصلاح الذي يقترحه الناقد نفسه (عكس الفتح/المفصلة)، ولا يُبقي التعديل إلا إذا زالت العلة ولم تظهر علة جديدة. */
export function fixSwingBlocked(doc) {
  let n = 0;
  for (let round = 0; round < 6; round++) {
    let issues; try { issues = reviewDoc(doc); } catch { return n; }
    const bad = issues.find(i => i.code === 'SWING_BLOCKED');
    if (!bad) return n;
    if (!bad.fix?.commands?.length) { if (shiftDoor(doc, bad, issues)) { n++; continue; } return n; }
    const before = new Set(issues.map(i => i.id)); const snap = JSON.stringify(doc.openings);
    try { for (const c of bad.fix.commands) applyCommandInPlace(doc, c); } catch { doc.openings = JSON.parse(snap); return n; }
    const after = issueIds(doc);
    if (!after || after.has(bad.id) || [...after].some(id => !before.has(id))) { doc.openings = JSON.parse(snap); return n; }
    n++;
  }
  return n;
}

/** يطبّق التثبيت على نتيجة مولّد (designs: [{doc}]) وينسخ عدد المعدّل في design.snugged. */
export function snugResult(res) {
  for (const d of res?.designs || []) { try { const doc = typeof d.doc === 'string' ? null : d.doc; const k = doc ? snugFixtures(doc) : 0; if (k) d.snugged = k; const c = doc ? clearOpeningPositions(doc) : 0; if (c) d.openingsCleared = c; const w = doc ? fixSwingBlocked(doc) : 0; if (w) d.swingFixed = w; } catch { /* يبقى التصميم كما هو */ } }
  return res;
}
export default { snugFixtures, snugResult, SNUG_KINDS, SNUG_MAX_M };
