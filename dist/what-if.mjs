// «ماذا لو؟»: سيناريو تعديل معزول على نسخة من التصميم المعروض؛ لا يمس المخطط الأصلي ولا الجلسة حتى يعتمده العميل صراحةً.
// لا محرك جديد: المرشحات من مخطِّطي المحرر (planEnlargeRoom، shiftWall) وأوامر الرسم (applyCommand)، والأثر من المدقق المستقل
// (impactReport: الإلزامي والتفضيلات والمؤشرات والأقفال)، ومراجعة عزيز (reviewDesign)، ودرجة الميزان (scoreDesign)،
// والكميات (computeDocQuantities) والتكلفة بأسعار العميل الموثقة فقط (computeCost)؛ ما لا سعر له يظهر «غير معروف».
// العمليات: توسعة، تصغير، نقل جدار، دمج، تقسيم، وصل (باب بين غرفتين)، فصل (إزالة الباب بينهما).
import { parseDoc, serialize, applyCommandInPlace } from './draw/doc.mjs';
import { analyzeDoc, isWindowKind } from './draw/digest.mjs';
import { planEnlargeRoom, commitCandidate } from './design-lock-edit.mjs';
import { protectedIds } from './design-lock.mjs';
import { impactReport } from './design-impact.mjs';
import { shiftWall } from './design-refine.mjs';
import { fixWindowJunctions } from './villa-layout.mjs';
import { reviewDesign } from './design-review.mjs';
import { scoreDesign } from './design-session.mjs';
import { computeDocQuantities } from './draw/quantities-doc.mjs';
import { computeCost, BILLABLE } from './final-outputs.mjs';
import { ensureMemory, rememberScenario, setScenarioStatus } from './home-memory.mjs';
import { guardDocs } from './relationship-guardian.mjs';
import { snugFixtures, fixSwingBlocked } from './fixture-snug.mjs';
import { analyzeDailyLife } from './daily-life.mjs';
import { reviewDoc } from './draw/review.mjs';
import { docToLegacy } from './draw/export-legacy.mjs';
import { assessOpenings } from './opening-aware.mjs';
import { daylightOf } from './relationship-guardian.mjs';
import { CODE_RULES } from './code-rules.mjs';
import { aestheticMetrics } from './architect/aesthetic.mjs';

export const WHATIF_VERSION = 'what-if/1';
export const OPS = Object.freeze({
  enlarge: 'توسعة', shrink: 'تصغير', move: 'نقل جدار', merge: 'دمج', split: 'تقسيم', connect: 'وصل بباب', disconnect: 'فصل',
  relocate: 'نقل باب', window: 'نافذة', resnug: 'إعادة ترتيب الأثاث', 'move-fixture': 'إبعاد قطعة عن باب',
  'reorient-window': 'إعادة توجيه نافذة',
  'open-wall': 'فتح جدار لإضاءة عبر غرفة مجاورة',
  glaze: 'توسيع زجاج غرفة',
  'align-windows': 'محاذاة رؤوس النوافذ',
});
// نوافذ غرفة النوم المكشوفة (على شارع أو حد جار عند الارتداد) بفحص opening-aware الأصلي نفسه الذي تقرأ منه المراجعة
const exposedWindows = (doc, levelId, roomId) => {
  const ax = assessOpenings(docToLegacy(doc, { level: levelId }).model).axes.bedroomWindowExposure;
  return (ax?.evidence || []).filter(e => e.roomId === roomId && (e.kind === 'window-street' || (e.kind === 'window-neighbour' && e.near !== false)));
};
const clone = v => JSON.parse(JSON.stringify(v));
/** يوسّع زجاج غرفة على جدرانها الخارجية (الأطول أولًا) حتى يسد عجزًا بالمتر المربع؛ يستبدل نوافذ الضلع بنافذة كبيرة واحدة، ولا يمس ضلعًا عليه باب.
 * العرض حتى 3.6 م بارتفاع 1.5 م، فإن ضاق الضلع يرتفع الزجاج حتى 2.0 م (جلسة 0.6 م). يعدّل d في مكانه ويعيد عدد الأضلاع المعدلة. */
function glazeRoom(d, room, deficit, avoid = null) {
  let added = 0;
  for (const e of room.edges.filter(e => e.exterior && e.length >= 1.6).sort((x, y) => y.length - x.length)) for (const wid of e.wallIds || []) {
    if (deficit <= 0) break;
    if (avoid?.has(wid)) continue; // جدار صامت على حد الجار: لا فتحة عليه
    const w = d.walls.find(x => x.id === wid); if (!w) continue;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, pp = q => (q.x - w.a.x) * ux + (q.y - w.a.y) * uy;
    const lo2 = Math.max(.3, Math.min(pp(e.a), pp(e.b)) + .3), hi2 = Math.min(L - .3, Math.max(pp(e.a), pp(e.b)) - .3);
    const here = d.openings.filter(o => o.wall === wid && o.at >= lo2 - .3 && o.at <= hi2 + .3);
    if (here.some(o => !isWindowKind(o.kind))) continue;
    const have = here.reduce((t, o) => t + o.w * o.h, 0), want = have + deficit, ww = Math.min(3.6, Math.floor((hi2 - lo2) * 100) / 100, Math.max(1.2, want / 1.5));
    const hh = Math.min(2, Math.max(1.5, Math.ceil(want / ww * 100) / 100)), sill = hh > 1.5 ? .6 : .8; if (ww < 1.2 || ww * hh <= have + 1e-6) continue;
    const trial = clone(d);
    try { if (here.length) applyCommandInPlace(trial, { type: 'delete', ids: here.map(o => o.id) }); applyCommandInPlace(trial, { type: 'add-opening', wall: wid, kind: 'window2', at: (lo2 + hi2) / 2, w: ww, h: hh, sill }); } catch { continue; }
    Object.assign(d, trial); deficit -= ww * hh - have; added++;
  }
  return added;
}

const r2 = v => Math.round(v * 100) / 100;
const num = v => new Intl.NumberFormat('ar-SA-u-nu-latn', { maximumFractionDigits: 2 }).format(v);
const fail = (code, message) => Object.assign(new Error(message), { code });

function findRoom(model, ref) {
  for (const lv of model.levels) for (const r of lv.rooms) if (!r.unlabelled && (r.id === ref || r.name === ref)) return { lv, room: r };
  return null;
}
/** الجدران الفاصلة بين غرفتين (من حواف الفراغ)، وما يخصهما وحدهما منها. */
function sharedWalls(lv, a, b) {
  const ids = new Set(); let len = 0, edge = null;
  for (const e of a.edges) if (e.space === b.spaceId) { for (const w of e.wallIds || []) ids.add(w); len += e.length; if (!edge || e.length > edge.length) edge = e; }
  const owners = new Map();
  for (const r of lv.rooms) for (const e of r.edges) for (const w of e.wallIds || []) { if (!owners.has(w)) owners.set(w, new Set()); owners.get(w).add(r.id); }
  const exclusive = [...ids].filter(w => [...(owners.get(w) || [])].every(id => id === a.id || id === b.id));
  return { ids: [...ids], exclusive, length: len, edge };
}

/** مرشحو السيناريو: [{ doc, desc }] أو { reasons }. لا يعدّل doc الممرَّر. */
export function scenarioCandidates(doc, spec, { locks = [] } = {}) {
  const m = analyzeDoc(doc), prot = protectedIds(doc, locks), out = [], reasons = [];
  const need = ref => { const f = findRoom(m, ref); if (!f) throw fail('NO_ROOM', `الغرفة «${ref}» غير موجودة.`); return f; };
  const guardLocked = (...rooms) => { const hit = rooms.filter(r => prot.rooms.has(r.id)); if (hit.length) reasons.push(`مسّ جزء معتمد: ${hit.map(r => `«${r.name}»`).join('، ')} (يحتاج موافقتك).`); return hit.length > 0; };
  switch (spec.op) {
    case 'enlarge': {
      const p = planEnlargeRoom(doc, { target: spec.target, gain: spec.gain ?? 3, locks });
      const q = p.candidates.length ? p : planEnlargeRoom(doc, { target: spec.target, gain: spec.gain ?? 3, locks, includeProtected: true });
      return { candidates: q.candidates.map(c => ({ doc: c.doc, desc: c.desc, neighbour: c.neighbour })), reasons: [...p.reasons, ...(q === p ? [] : ['لا مرشح يحفظ الأجزاء المعتمدة؛ المعروض يمسها.'])] };
    }
    case 'shrink': {
      const { lv, room } = need(spec.target), gain = spec.gain ?? 3;
      const nbs = [...new Set(room.edges.filter(e => e.space && !e.exterior).map(e => lv.rooms.find(r => r.spaceId === e.space)).filter(r => r && !r.unlabelled && !['stairs'].includes(r.type)))];
      for (const nb of nbs) {
        const p = planEnlargeRoom(doc, { target: nb.id, gain, locks });
        for (const c of p.candidates) if (c.neighbour === room.name) out.push({ doc: c.doc, desc: `صُغّرت «${room.name}» نحو ${num(gain)} م² لصالح «${nb.name}» — ${c.desc}`, neighbour: nb.name });
      }
      if (!out.length) reasons.push(`لا جدار فاصل يصلح لتصغير «${room.name}» بـ${num(gain)} م² دون كسر حدود الغرف المجاورة.`);
      return { candidates: out.slice(0, 12), reasons };
    }
    case 'move': {
      const w = doc.walls.find(x => x.id === spec.wall); if (!w) throw fail('NO_WALL', 'الجدار غير موجود.');
      const d = clone(doc); if (!shiftWall(d, w.id, spec.offset ?? .3)) return { candidates: [], reasons: ['الإزاحة تكسر الجدران المتصلة أو تخرج عن المبنى.'] };
      fixWindowJunctions(d); return { candidates: [{ doc: d, desc: `نُقل الجدار ${num(Math.abs(spec.offset ?? .3))} م` }], reasons };
    }
    case 'merge': {
      const A = need(spec.a), B = need(spec.b); if (A.lv !== B.lv) throw fail('LEVELS', 'الغرفتان في دورين مختلفين.');
      guardLocked(A.room, B.room);
      const s = sharedWalls(A.lv, A.room, B.room);
      if (!s.ids.length) return { candidates: [], reasons: [`«${A.room.name}» و«${B.room.name}» غير متجاورتين.`] };
      if (!s.exclusive.length) return { candidates: [], reasons: ['الجدار الفاصل يمتد إلى غرف أخرى؛ إزالته تفتح غرفًا لم تطلبها.'] };
      const d = clone(doc); applyCommandInPlace(d, { type: 'delete', ids: [...s.exclusive, ...B.room.labelIds] });
      return { candidates: [{ doc: d, desc: `دُمجت «${B.room.name}» في «${A.room.name}» (أزيل ${s.exclusive.length} جدار فاصل)` }], reasons };
    }
    case 'split': {
      const { lv, room } = need(spec.target); guardLocked(room);
      if (room.net.length !== 4) return { candidates: [], reasons: [`«${room.name}» ليست مستطيلة؛ التقسيم الآلي للمستطيل فقط.`] };
      const xs = room.net.map(p => p.x), ys = room.net.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const alongX = (x1 - x0) >= (y1 - y0), f = Math.min(.8, Math.max(.2, spec.ratio ?? .5));
      const cut = alongX ? x0 + (x1 - x0) * f : y0 + (y1 - y0) * f;
      // صافي الغرفة على وجه الجدار؛ طرفا الجدار الجديد يُلصقان بمحور الجدار المحيط المقابل لكل طرف (لا امتداد تقديري)
      const snap = (p, axis) => { let best = null; for (const w of doc.walls.filter(w => w.level === lv.level.id)) {
        const vert = Math.abs(w.a.x - w.b.x) < 1e-6, hor = Math.abs(w.a.y - w.b.y) < 1e-6;
        if (axis === 'y' && hor && Math.min(w.a.x, w.b.x) - 1e-6 <= p.x && p.x <= Math.max(w.a.x, w.b.x) + 1e-6) { const dd = Math.abs(w.a.y - p.y); if (dd <= .4 && (!best || dd < best.d)) best = { d: dd, v: w.a.y }; }
        if (axis === 'x' && vert && Math.min(w.a.y, w.b.y) - 1e-6 <= p.y && p.y <= Math.max(w.a.y, w.b.y) + 1e-6) { const dd = Math.abs(w.a.x - p.x); if (dd <= .4 && (!best || dd < best.d)) best = { d: dd, v: w.a.x }; } }
        return best ? (axis === 'y' ? { x: p.x, y: best.v } : { x: best.v, y: p.y }) : null; };
      const a = alongX ? snap({ x: cut, y: y0 }, 'y') : snap({ x: x0, y: cut }, 'x'), b = alongX ? snap({ x: cut, y: y1 }, 'y') : snap({ x: x1, y: cut }, 'x');
      if (!a || !b) return { candidates: [], reasons: ['لم أجد الجدارين المقابلين لطرفي القاطع الجديد.'] };
      const d = clone(doc), lvl = lv.level.id;
      try {
        const { ids } = applyCommandInPlace(d, { type: 'add-wall', level: lvl, a, b, t: .12 });
        applyCommandInPlace(d, { type: 'add-opening', wall: ids[0], kind: 'door', w: .9 });
        const seed = alongX ? { x: (cut + x1) / 2, y: (y0 + y1) / 2 } : { x: (x0 + x1) / 2, y: (cut + y1) / 2 };
        applyCommandInPlace(d, { type: 'add-label', level: lvl, roomType: spec.newType || room.type, name: spec.newName || `${room.name} (2)`, seed });
        // تسمية الجزء الأول تبقى في جانبها
        const lab = d.labels.find(l => l.id === room.id); if (lab) lab.seed = alongX ? { x: (x0 + cut) / 2, y: (y0 + y1) / 2 } : { x: (x0 + x1) / 2, y: (y0 + cut) / 2 };
      } catch (e) { return { candidates: [], reasons: ['تعذّر التقسيم: ' + e.message] }; }
      return { candidates: [{ doc: d, desc: `قُسّمت «${room.name}» إلى غرفتين بجدار وباب` }], reasons };
    }
    case 'connect': {
      const A = need(spec.a), B = need(spec.b); if (A.lv !== B.lv) throw fail('LEVELS', 'الغرفتان في دورين مختلفين.');
      const s = sharedWalls(A.lv, A.room, B.room);
      if (!s.edge || s.edge.length < 1.1) return { candidates: [], reasons: [`لا جدار مشترك كافٍ لباب بين «${A.room.name}» و«${B.room.name}».`] };
      const mid = { x: (s.edge.a.x + s.edge.b.x) / 2, y: (s.edge.a.y + s.edge.b.y) / 2 };
      for (const wid of s.edge.wallIds || []) {
        const w = doc.walls.find(x => x.id === wid); if (!w) continue;
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, at = (mid.x - w.a.x) * ux + (mid.y - w.a.y) * uy;
        if (at < .6 || at > L - .6) continue;
        const d = clone(doc);
        try { applyCommandInPlace(d, { type: 'add-opening', wall: wid, kind: 'door', at, w: .9 }); } catch { continue; }
        return { candidates: [{ doc: d, desc: `باب جديد بين «${A.room.name}» و«${B.room.name}»` }], reasons };
      }
      return { candidates: [], reasons: ['لا موضع صالح للباب على الجدار المشترك.'] };
    }
    case 'open-wall': { // إضاءة عبر غرفة مجاورة (SBC 201-2007 §7.5.2.1 — نسخة ثانوية): فتحة مفتوحة على الجدار المشترك بنصف مساحته على الأقل
      const A = need(spec.a), B = need(spec.b); if (A.lv !== B.lv) throw fail('LEVELS', 'الغرفتان في دورين مختلفين.');
      guardLocked(A.room); guardLocked(B.room);
      const BR = CODE_RULES['daylight-borrowed'].threshold, H = (doc.levels.find(l => l.id === A.lv.level.id) || {}).height || 3.2;
      const edges = A.room.edges.filter(e => e.space === B.room.spaceId).sort((x, y) => y.length - x.length);
      if (!edges.length) return { candidates: [], reasons: [`«${A.room.name}» و«${B.room.name}» لا تتشاركان جدارًا.`] };
      const common = edges.reduce((t, e) => t + e.length, 0), needA = Math.max(BR.wallOpenShare * common * H, BR.openingShare * A.room.area, BR.openingMinM2);
      // الفتحات الحالية على الجدار المشترك تُستبدل (الباب يُعيق «المفتوح»؛ الفتحة الجديدة تحمل الحركة نفسها)
      const old = A.lv.openings.filter(o => o.door && [o.left?.id, o.right?.id].includes(A.room.id) && [o.left?.id, o.right?.id].includes(B.room.id));
      const out = [];
      for (const h of [H - .3, H - .1]) {
        const d = clone(doc); if (old.length) applyCommandInPlace(d, { type: 'delete', ids: old.map(o => o.id) });
        let area = 0;
        for (const e of edges) { if (area >= needA - 1e-6) break;
          for (const wid of e.wallIds || []) {
            const w = d.walls.find(x => x.id === wid); if (!w) continue;
            const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
            const p = q => (q.x - w.a.x) * ux + (q.y - w.a.y) * uy, lo = Math.max(.15, Math.min(p(e.a), p(e.b)) + .15), hi = Math.min(L - .15, Math.max(p(e.a), p(e.b)) - .15);
            const wd = Math.min(8, hi - lo, Math.max(.8, (needA - area) / h)); if (wd < .8) continue;
            const wr = Math.min(Math.floor((hi - lo) * 100) / 100, Math.ceil(wd * 100) / 100); try { applyCommandInPlace(d, { type: 'add-opening', wall: wid, kind: 'arch', at: lo + wr / 2, w: wr, h: Math.round(h * 100) / 100, sill: 0 }); area += wr * Math.round(h * 100) / 100; } catch { /* موضع غير صالح */ }
            if (area >= needA - 1e-6) break;
          } }
        let lvD = analyzeDoc(d).levels.find(l => l.level.id === A.lv.level.id), dl = daylightOf(lvD, d).get(A.room.id);
        // قطعة أثاث تقف في حيّز الفتحة: تُزاح داخل غرفتها (موازاة الجدار أو بعيدًا عنه) ويُقبل أول موضع لا يزيد مشكلات الأثاث في المراجعة
        let moved = 0;
        for (const fid of (dl?.all || []).find(x => x.via === B.room.id)?.blockers || []) {
          const f = d.fixtures.find(x => x.id === fid), op = lvD.openings.filter(o => o.kind === 'arch' && o.sides.some(sd => sd.room?.id === A.room.id) && o.sides.some(sd => sd.room?.id === B.room.id))[0]; if (!f || !op) continue;
          const bad = x => { try { return reviewDoc(x).filter(i => ['FIXTURE_OUTSIDE', 'FIXTURE_OVERLAP', 'SWING_BLOCKED'].includes(i.code)).length; } catch { return Infinity; } }, b0 = bad(d);
          let done = false;
          for (const [du, dn] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const k of [.5, 1, 1.5, 2.2]) {
            if (done) break; const t = clone(d), g = t.fixtures.find(x => x.id === fid), side = Math.sign((f.x - op.p.x) * op.n.x + (f.y - op.p.y) * op.n.y) || 1;
            g.x = Math.round((f.x + op.u.x * du * k + op.n.x * dn * side * k) * 100) / 100; g.y = Math.round((f.y + op.u.y * du * k + op.n.y * dn * side * k) * 100) / 100;
            const lt = analyzeDoc(t).levels.find(l => l.level.id === A.lv.level.id), still = (daylightOf(lt, t).get(A.room.id)?.all || []).find(x => x.via === B.room.id)?.blockers || [];
            if (!still.includes(fid) && bad(t) <= b0) { Object.assign(d, t); done = true; moved++; }
          }
        }
        if (moved) { lvD = analyzeDoc(d).levels.find(l => l.level.id === A.lv.level.id); dl = daylightOf(lvD, d).get(A.room.id); }
        // عملية مركّبة ذرّية: إن كان زجاج الغرفة المجاورة دون 8٪ من مساحتي الغرفتين معًا تُضاف نوافذ على جدرانها الخارجية الخالية حتى يكفي
        let added = 0;
        if (!dl?.pass && spec.glaze !== false) {
          const mine0 = (dl?.all || []).find(x => x.via === B.room.id);
          // العجز يشمل كل من يستعير من الغرفة نفسها (needGlazingM2 من حساب المجموعة)، وإلا الغرفتان وحدهما
          const needG = mine0?.needGlazingM2 ?? (BR.ratio * (A.room.area + B.room.area) - (dl?.ratio || 0) * A.room.area);
          if (mine0 && mine0.opensOk && needG > mine0.glazingM2) {
            let deficit = needG - mine0.glazingM2 + .15; // هامش فوق الحد: النسبة عند الحد تمامًا لا تُعد نجاحًا بعد التقريب
            added = glazeRoom(d, B.room, deficit);
            if (added) { lvD = analyzeDoc(d).levels.find(l => l.level.id === A.lv.level.id); dl = daylightOf(lvD, d).get(A.room.id); }
          }
        }
        if (dl?.pass) { out.push({ doc: d, desc: `فُتح الجدار بين «${A.room.name}» و«${B.room.name}» (${num(dl.borrow?.openM2 ?? area)} م² من ${num(dl.borrow?.wallM2 ?? common * H)} م²)${added ? ` ووُسّعت نوافذ «${B.room.name}» على ${added === 1 ? 'جدار' : added + ' جدران'}` : ''}${moved ? ` وأُزيحت ${moved} قطعة أثاث عن الفتحة` : ''} لتُضاء «${A.room.name}» عبرها` }); break; }
        const mine = (dl?.all || []).find(x => x.via === B.room.id);
        if (h === H - .1) reasons.push(mine ? `الإضاءة عبر «${B.room.name}» لا تكفي: الفتحة غير المعاقة ${num(mine.openM2)} م² من ${num(mine.needM2)} م² مطلوبة${mine.obstructedM2 > 0 ? ` (${num(mine.obstructedM2)} م² يعيقها أثاث)` : ''}، وزجاج «${B.room.name}» ${num(mine.glazingM2)} م²${mine.needGlazingM2 > mine.glazingM2 ? ` والمطلوب ${num(mine.needGlazingM2)} م² (8٪ من مساحتي الغرفتين)` : ''}.` : 'لا موضع لفتحة كافية على الجدار المشترك.');
      }
      return { candidates: out, reasons };
    }
    case 'align-windows': { // جمالي: رؤوس نوافذ الواجهة على خط واحد (الارتفاع الأكثر تكرارًا)، بتعديل الجلسة فقط — المساحة والعرض لا يتغيران
      const lvA = analyzeDoc(doc).levels[0], side = spec.side || null, d = clone(doc); let n = 0;
      const ws = lvA.openings.filter(o => o.window && o.sides.some(sd => sd.exterior && (!side || sd.compass === side)));
      const bySide = new Map(); for (const o of ws) { const sd = o.sides.find(x => x.exterior).compass; if (!bySide.has(sd)) bySide.set(sd, []); bySide.get(sd).push(o); }
      const H = doc.levels[0]?.height || 3.2;
      for (const [, os] of bySide) {
        if (os.length < 2) continue;
        const heads = os.map(o => Math.round(((o.o.sill ?? 0) + o.h) * 100) / 100), mode = [...heads].sort((a, b) => heads.filter(h => Math.abs(h - b) < .05).length - heads.filter(h => Math.abs(h - a) < .05).length)[0];
        for (const o of os) { const sill = Math.round((mode - o.h) * 100) / 100; if (Math.abs((o.o.sill ?? 0) - sill) < .01 || sill < .3 || sill + o.h > H - .2) continue;
          try { applyCommandInPlace(d, { type: 'update', id: o.id, patch: { sill } }); n++; } catch { /* حقل غير قابل */ } }
      }
      if (!n) return { candidates: [], reasons: ['رؤوس النوافذ على خط واحد أصلًا، أو لا يمكن محاذاتها دون تجاوز ارتفاع الجدار.'] };
      const before = aestheticMetrics(doc).facades, after = aestheticMetrics(d).facades, avg = fs => { const xs = fs.map(f => f.headAligned).filter(v => v != null); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; };
      return { candidates: [{ doc: d, desc: `محاذاة رؤوس ${n} نافذة على واجهاتها (المحاذاة ${Math.round(avg(before) * 100)}٪ ← ${Math.round(avg(after) * 100)}٪)` }], reasons };
    }
    case 'glaze': { // الإضاءة المباشرة: توسيع زجاج الغرفة على جدرانها الخارجية حتى 8٪ من أرضيتها (daylight-glazing-8pct)
      const { lv, room } = need(spec.target); guardLocked(room);
      const DLr = CODE_RULES['daylight-glazing-8pct'].threshold.ratio, cur0 = daylightOf(lv, doc).get(room.id);
      if (cur0?.mode === 'direct' && cur0.pass) return { candidates: [], reasons: [`«${room.name}» زجاجها كافٍ (${Math.round(cur0.ratio * 100)}٪).`] };
      if (!room.edges.some(e => e.exterior && e.length >= 1.6)) return { candidates: [], reasons: [`«${room.name}» بلا جدار خارجي يتسع لنافذة.`] };
      const d = clone(doc), deficit = DLr * room.area - (cur0?.ratio || 0) * room.area + .15, added = glazeRoom(d, room, deficit, spec.avoidWalls?.length ? new Set(spec.avoidWalls) : null);
      const dl = daylightOf(analyzeDoc(d).levels.find(l => l.level.id === lv.level.id), d).get(room.id);
      if (added && dl?.pass) return { candidates: [{ doc: d, desc: `وُسّع زجاج «${room.name}» إلى ${Math.round(dl.ratio * 100)}٪ من أرضيتها` }], reasons };
      return { candidates: [], reasons: [`جدران «${room.name}» الخارجية لا تتسع لزجاج 8٪ (بلغ ${Math.round((dl?.ratio || 0) * 100)}٪).`] };
    }
    case 'relocate': { // يُغلق باب a على from ويفتح بابًا بين a وto (نقل مدخل غرفة إلى جهة أخرى)
      const A = need(spec.a), F = need(spec.from), T = need(spec.to); if (A.lv !== F.lv || A.lv !== T.lv) throw fail('LEVELS', 'الغرف في أدوار مختلفة.');
      guardLocked(A.room);
      const ops = A.lv.openings.filter(o => o.door && [o.left?.id, o.right?.id].includes(A.room.id) && [o.left?.id, o.right?.id].includes(F.room.id));
      if (!ops.length) return { candidates: [], reasons: [`لا باب بين «${A.room.name}» و«${F.room.name}».`] };
      const cut = clone(doc); applyCommandInPlace(cut, { type: 'delete', ids: ops.map(o => o.id) });
      const con = scenarioCandidates(cut, { op: 'connect', a: spec.a, b: spec.to }, { locks });
      return { candidates: con.candidates.map(c => ({ doc: c.doc, desc: `نُقل باب «${A.room.name}» من «${F.room.name}» إلى «${T.room.name}»` })), reasons: [...reasons, ...con.reasons] };
    }
    case 'window': { // نافذة على أطول جدار خارجي حر للغرفة
      const { lv, room } = need(spec.target);
      const edges = room.edges.filter(e => e.exterior && e.length >= 1.2).sort((x, y) => y.length - x.length);
      for (const e of edges) for (const wid of e.wallIds || []) {
        const w = doc.walls.find(x => x.id === wid); if (!w) continue;
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
        const at = (mid.x - w.a.x) * ux + (mid.y - w.a.y) * uy, wd = Math.min(1.5, Math.max(.8, e.length - .6));
        if (at < wd / 2 + .2 || at > L - wd / 2 - .2) continue;
        const d = clone(doc);
        try { applyCommandInPlace(d, { type: 'add-opening', wall: wid, kind: 'window', at, w: wd }); } catch { continue; }
        return { candidates: [{ doc: d, desc: `نافذة ${num(wd)} م في «${room.name}» على جدارها الخارجي` }], reasons };
      }
      return { candidates: [], reasons: [`«${room.name}» بلا جدار خارجي يتسع لنافذة؛ يحتاج إعادة توزيع.`] };
    }
    case 'reorient-window': { // خصوصية النوافذ: تُغلق النافذة المكشوفة على الشارع/الجار وتُنقل إلى جدار خارجي آخر غير مكشوف، أو تُكتفى بنافذة الغرفة الأخرى غير المكشوفة
      const { lv, room } = need(spec.target); guardLocked(room);
      const lid = lv.level.id, exp = exposedWindows(doc, lid, room.id);
      if (!exp.length) return { candidates: [], reasons: [`لا نافذة مكشوفة في «${room.name}».`] };
      const expIds = exp.map(e => e.openingId), hosts = new Set(doc.openings.filter(o => expIds.includes(o.id)).map(o => o.wall));
      const sideAr = { street: 'الشارع', neighbour: 'حد الجار' }, from = sideAr[exp[0].kind.replace('window-', '')] || 'الخارج';
      const cut = clone(doc); applyCommandInPlace(cut, { type: 'delete', ids: expIds });
      const out = [], ok = d => { try { return !exposedWindows(d, lid, room.id).length; } catch { return false; } };
      const remaining = doc.openings.filter(o => o.kind === 'window' && !expIds.includes(o.id) && lv.openings.some(x => x.id === o.id && [x.left?.id, x.right?.id].includes(room.id)));
      // 1) نقل إلى جدار خارجي آخر بلا نافذة
      for (const e of room.edges.filter(e => e.exterior && e.length >= 1.4 && !(e.wallIds || []).some(w => hosts.has(w))).sort((x, y) => y.length - x.length)) for (const wid of e.wallIds || []) {
        if (remaining.some(o => o.wall === wid)) continue;
        const w = cut.walls.find(x => x.id === wid); if (!w) continue;
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
        const at = (mid.x - w.a.x) * ux + (mid.y - w.a.y) * uy, wd = Math.min(1.5, Math.max(.8, e.length - .6));
        if (at < wd / 2 + .2 || at > L - wd / 2 - .2) continue;
        const d = clone(cut); try { applyCommandInPlace(d, { type: 'add-opening', wall: wid, kind: 'window', at, w: wd }); } catch { continue; }
        if (ok(d)) out.push({ doc: d, desc: `نُقلت نافذة «${room.name}» من جهة ${from} إلى جدار خارجي غير مكشوف (${num(wd)} م)` });
      }
      // 2) للغرفة نافذة أخرى غير مكشوفة: تُغلق المكشوفة فقط
      if (remaining.length && ok(cut)) out.push({ doc: cut, desc: `أُغلقت نافذة «${room.name}» المطلة على ${from}؛ بقيت نافذتها الأخرى غير المكشوفة` });
      if (!out.length) return { candidates: [], reasons: [`«${room.name}» لا جدار خارجيًا آخر غير مكشوف لها؛ الحل إعادة توزيع أو نافذة بجلسة مرتفعة بقرار المختص (لا يحتسبها الفحص).`] };
      return { candidates: out.slice(0, 4), reasons };
    }
    case 'resnug': { // إعادة ترتيب القطع داخل غرفها بمحرك التثبيت الأصلي (تعارضات الأثاث والأبواب)
      const d = clone(doc); let n = 0;
      try { n = (snugFixtures(d) || 0) + (fixSwingBlocked(d) || 0); } catch (e) { return { candidates: [], reasons: ['تعذّر: ' + e.message] }; }
      if (!n && JSON.stringify(d.fixtures) === JSON.stringify(doc.fixtures) && JSON.stringify(d.openings) === JSON.stringify(doc.openings)) return { candidates: [], reasons: ['لا قطعة تحتاج إعادة ترتيب بمحرك التثبيت.'] };
      return { candidates: [{ doc: d, desc: 'أُعيد ترتيب القطع داخل غرفها واتجاه الأبواب المتعارضة' }], reasons };
    }
    case 'move-fixture': { // يُبعد قطعة عن منطقة الحركة أمام باب: إزاحات صغيرة داخل غرفتها، ويُقبل أول موضع يزيل التعارض دون تعارض جديد
      const f = doc.fixtures.find(x => x.id === spec.fixture); if (!f) throw fail('NO_FIXTURE', 'القطعة غير موجودة.');
      const hitOf = d => { try { return (analyzeDailyLife(d).items.find(i => i.code === 'furniture-doorzone')?.evidence?.hits || []).some(h => h.piece === f.id); } catch { return true; } };
      const bad = d => { try { return reviewDoc(d).filter(i => ['FIXTURE_OUTSIDE', 'FIXTURE_OVERLAP', 'SWING_BLOCKED'].includes(i.code)).length; } catch { return Infinity; } };
      const base = bad(doc); let tries = 0;
      for (const r of [.3, .5, .8, 1.1, 1.5]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (++tries > 20) break;
        const d = clone(doc), g = d.fixtures.find(x => x.id === f.id); g.x = Math.round((g.x + dx * r) * 1000) / 1000; g.y = Math.round((g.y + dy * r) * 1000) / 1000;
        if (bad(d) > base || hitOf(d)) continue;
        return { candidates: [{ doc: d, desc: `أُزيحت «${f.kind}» ${num(r)} م بعيدًا عن الباب` }], reasons };
      }
      return { candidates: [], reasons: ['لا موضع قريب داخل الغرفة يُبعد القطعة عن الباب دون تعارض جديد.'] };
    }
    case 'composite': { // سلسلة عمليات أصلية تُطبَّق بالترتيب على نسخة واحدة (نتاج حلقة التصحيح الذاتي)
      let d = doc; const descs = [];
      for (const st of spec.steps || []) { const r = scenarioCandidates(d, st, { locks }); if (!r.candidates.length) return { candidates: [], reasons: [`تعذّرت خطوة: ${st.title || st.op}`, ...r.reasons] }; d = r.candidates[0].doc; descs.push(r.candidates[0].desc); }
      return { candidates: [{ doc: d, desc: descs.join('؛ ') }], reasons };
    }
    case 'disconnect': {
      const A = need(spec.a), B = need(spec.b);
      const ops = A.lv.openings.filter(o => o.door && [o.left?.id, o.right?.id].includes(A.room.id) && [o.left?.id, o.right?.id].includes(B.room.id));
      if (!ops.length) return { candidates: [], reasons: [`لا باب مباشر بين «${A.room.name}» و«${B.room.name}».`] };
      const d = clone(doc); applyCommandInPlace(d, { type: 'delete', ids: ops.map(o => o.id) });
      return { candidates: [{ doc: d, desc: `أزيل الباب بين «${A.room.name}» و«${B.room.name}»` }], reasons };
    }
    default: throw fail('BAD_OP', 'عملية غير معروفة: ' + spec.op);
  }
}

/** مقارنة مراجعة عزيز قبل/بعد: ما تحقق، وما تضرر، وما يحتاج مراجعة. */
export function reviewDelta(before, after) {
  const key = f => f.id, A = new Map(before.findings.map(f => [key(f), f])), B = new Map(after.findings.map(f => [key(f), f]));
  const fixed = [], harmed = [], review = [];
  for (const [k, b] of B) {
    const a = A.get(k);
    if (b.state === 'violated' && (!a || a.state !== 'violated')) harmed.push(b);
    else if (b.state === 'verified' && a && a.state === 'violated') fixed.push(b);
    else if (b.state === 'unverified' && (!a || a.state !== 'unverified')) review.push(b);
  }
  // اختفاء دليل الفحص ليس إصلاحًا: البند الذي كان مقيسًا ثم غاب يحتاج مراجعة
  // اختفاء الدليل ليس إصلاحًا بذاته؛ إلا مخالفة مرتبطة بعنصر حُذف/استُبدل (معرّفها يحمل رقم العنصر) ولم تعد من النوع نفسه على الغرف نفسها
  const fam = id => String(id).split(':').slice(0, 2).join(':'), rooms = f => new Set(f.location?.roomIds || []);
  for (const [k, a] of A) {
    if (B.has(k) || a.state === 'unverified') continue;
    const ra = rooms(a), again = [...B.values()].some(b => b.state === 'violated' && fam(b.id) === fam(a.id) && [...rooms(b)].some(r => ra.has(r)));
    if (a.state === 'violated' && fam(a.id) !== a.id && ra.size && !again) fixed.push({ ...a, reason: 'زالت المخالفة عن الغرف نفسها بعد تغيير العنصر المسبب.' });
    else review.push({ ...a, reason: 'اختفى دليل الفحص بعد التعديل؛ لا يُعدّ إصلاحًا.' });
  }
  const pick = f => ({ id: f.id, title: f.title, severity: f.severity, severityAr: f.severityAr, reason: f.reason });
  return { fixed: fixed.map(pick), harmed: harmed.map(pick), review: review.map(pick), verdictBefore: before.verdict ?? null, verdictAfter: after.verdict ?? null };
}

/** بوابة الإلزامي: بند إلزامي خولف، أو فقد تحققه، أو اختفى دليله، أو صار مجهولًا = يمنع الاعتماد (لا يعوّضه مجموع درجات). */
export function mandatoryDelta(before, after) {
  const isM = f => f && (f.severity === 'mandatory' || f.tier === 'mandatory');
  const A = new Map(before.map(f => [f.id, f])), B = new Map(after.map(f => [f.id, f])), issues = [];
  for (const id of new Set([...A.keys(), ...B.keys()])) {
    const a = A.get(id), b = B.get(id); if (!isM(a) && !isM(b)) continue;
    if (!b) issues.push({ id, reason: 'EVIDENCE_REMOVED', title: a.title });
    else if (b.state === 'violated' && a?.state !== 'violated') issues.push({ id, reason: 'MANDATORY_VIOLATED', title: b.title });
    else if (a?.state === 'verified' && b.state !== 'verified') issues.push({ id, reason: 'VERIFICATION_LOST', title: b.title });
  }
  return { status: issues.length ? 'BLOCK' : 'PASS_DELTA_ONLY', issues };
}

/** ختم السيناريو: يربطه بالتصميم والمتطلبات والأقفال التي قيس عليها؛ أي تغيّر بعده يجعله متقادمًا لا يُعتمد. */
const canonical = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x));
export const scenarioBinding = (session, index) => canonical({ index, doc: session.designs?.[index]?.doc ?? null, input: session.input ?? null, locks: session.locks ?? [] });
export function verifyScenario(session, sc) {
  if (!sc.binding || sc.binding !== scenarioBinding(session, sc.base)) throw fail('STALE', 'تغيّر التصميم أو المتطلبات أو الأجزاء المعتمدة بعد التجربة؛ أعد تجربة السيناريو.');
  if (!sc.seal || sc.seal !== canonical(sc.after)) throw fail('CHANGED', 'تغيّرت نسخة السيناريو بعد قياسها؛ لا تُعتمد.');
  if (session.memory?.scenarios?.some(x => x.id === sc.id && ['approved', 'discarded'].includes(x.status))) throw fail('CLOSED', 'هذا السيناريو أُغلق سابقًا.');
  return true;
}

/** الأثر الاقتصادي: الكميات قبل/بعد، والتكلفة بأسعار العميل الموثقة فقط؛ البند بلا سعر «غير معروف». */
export function economyDelta(docBefore, docAfter, rates = {}) {
  const qa = computeDocQuantities(docBefore), qb = computeDocQuantities(docAfter);
  const ca = computeCost(qa.rows, rates), cb = computeCost(qb.rows, rates);
  const items = BILLABLE.map(b => {
    const ia = ca.items.find(i => i.id === b.id), ib = cb.items.find(i => i.id === b.id);
    const dq = ia.qty != null && ib.qty != null ? r2(ib.qty - ia.qty) : null;
    return { id: b.id, label: b.label, unit: b.unit, before: ia.qty, after: ib.qty, delta: dq, rate: ib.rate, costDelta: ia.cost != null && ib.cost != null ? r2(ib.cost - ia.cost) : null };
  });
  const area = id => ({ before: qa.rows.find(r => r.id === id)?.value ?? null, after: qb.rows.find(r => r.id === id)?.value ?? null });
  const priced = items.filter(i => i.costDelta != null), unknown = items.filter(i => i.costDelta == null && i.delta !== 0);
  return {
    items, built: area('footprint'), roomsArea: area('rooms'),
    cost: priced.length ? { status: 'documented', delta: r2(priced.reduce((s, i) => s + i.costDelta, 0)), priced: priced.length, of: items.length } : { status: 'unknown', delta: null },
    unknown: unknown.map(i => i.label),
    note: priced.length ? `فرق التكلفة من أسعار الوحدة التي أدخلتها فقط (${priced.length} من ${items.length} بنود)؛ ${unknown.length ? 'بلا سعر: ' + unknown.map(i => i.label).join('، ') : 'كل البنود المتغيرة مسعّرة'}.` : 'التكلفة غير معروفة: لم تُدخل أسعار وحدة في صفحة الكميات؛ تظهر الكميات فقط.',
  };
}

const roomArea = (doc, name) => { for (const lv of analyzeDoc(doc).levels) for (const r of lv.rooms) if (!r.unlabelled && (r.id === name || r.name === name)) return r2(r.area); return null; };
const specLabel = (spec, doc) => {
  const nm = ref => findRoom(analyzeDoc(doc), ref)?.room.name || ref;
  if (spec.op === 'enlarge' || spec.op === 'shrink') return `${OPS[spec.op]} «${nm(spec.target)}» ${num(spec.gain ?? 3)} م²`;
  if (spec.op === 'split') return `تقسيم «${nm(spec.target)}»`;
  if (spec.op === 'window') return `نافذة في «${nm(spec.target)}»`;
  if (spec.op === 'resnug') return 'إعادة ترتيب الأثاث';
  if (spec.op === 'align-windows') return 'محاذاة رؤوس النوافذ';
  if (spec.op === 'glaze') return `توسيع زجاج «${nm(spec.target)}»`;
  if (spec.op === 'open-wall') return `فتح الجدار بين «${nm(spec.a)}» و«${nm(spec.b)}» لإضاءة «${nm(spec.a)}»`;
  if (spec.op === 'reorient-window') return `إعادة توجيه نافذة «${nm(spec.target)}» بعيدًا عن الشارع/الجار`;
  if (spec.op === 'move-fixture') return 'إبعاد قطعة أثاث عن باب';
  if (spec.op === 'composite') return 'إصلاحات عزيز: ' + (spec.steps || []).map(x => x.title || x.op).join('، ');
  if (spec.op === 'relocate') return `نقل باب «${nm(spec.a)}» من «${nm(spec.from)}» إلى «${nm(spec.to)}»`;
  if (spec.op === 'move') return `نقل جدار ${num(spec.offset ?? .3)} م`;
  return `${OPS[spec.op]} «${nm(spec.a)}» و«${nm(spec.b)}»`;
};

/**
 * يجرّب سيناريو على التصميم المعروض دون أن يمسه. ctx: { rates (أسعار العميل)، reviewCtx (سياق مراجعة عزيز) }.
 * يعيد { id, label, spec, base, status: 'ready'|'needsApproval'|'rejected'|'failed', verdict, before, after(doc), impact, review, score, economy, focus, summary }.
 */
export function runScenario(session, spec, { rates = {}, reviewCtx = {}, index = session.current, id = null } = {}) {
  const base = session.designs[index]; if (!base) throw fail('NO_DESIGN', 'التصميم غير موجود.');
  const before = parseDoc(base.doc), locks = session.locks || [], land = session.input?.land || {}, req = session.input?.requirements || {};
  const label = specLabel(spec, before), sid = id || `sc-${(session.memory?.scenarios?.length || 0) + 1}`;
  let cands, reasons;
  try { ({ candidates: cands, reasons } = scenarioCandidates(before, spec, { locks })); }
  catch (e) { return { id: sid, label, spec, base: index, status: 'failed', reason: e?.message || (e?.code ? 'تعذّر التعديل: ' + e.code : 'تعذّر التعديل: اختر الغرفتين أو العنصر المطلوب.'), reasons: [] }; }
  if (!cands.length) return { id: sid, label, spec, base: index, status: 'failed', reason: reasons.join(' | ') || 'لا مرشح ممكن.', reasons };
  // يختار المرشح الأقل ضررًا بالمدقق المستقل (كما في proposeChange): المقبول أولًا ثم الأقل تراجعًا
  const rank = { accepted: 0, needsApproval: 1, rejected: 2 };
  const measured = cands.slice(0, 8).map((c, i) => ({ c, i, impact: impactReport(before, c.doc, { requirementsBefore: req, land, locks }) }))
    .sort((a, b) => rank[a.impact.verdict] - rank[b.impact.verdict] || a.impact.summary.counts.regressed - b.impact.summary.counts.regressed || a.i - b.i);
  const { c, impact } = measured[0], after = c.doc;
  let review = null; try { review = reviewDelta(reviewDesign(before, reviewCtx), reviewDesign(after, reviewCtx)); } catch (e) { review = { error: String(e.message || e) }; }
  const sb = scoreDesign(session, { doc: base.doc }), sa = scoreDesign(session, { doc: serialize(after) });
  const score = { before: sb?.total ?? null, after: sa?.total ?? null };
  let economy; try { economy = economyDelta(before, after, rates); } catch (e) { economy = { error: String(e.message || e), cost: { status: 'unknown' } }; }
  const target = spec.target || spec.a, area = target ? { name: findRoom(analyzeDoc(before), target)?.room.name || target, before: roomArea(before, target), after: roomArea(after, target) } : null;
  let hard = { status: 'UNKNOWN', issues: [] };
  try { hard = mandatoryDelta(reviewDesign(before, reviewCtx).findings, reviewDesign(after, reviewCtx).findings); } catch { /* المراجعة تعذّرت: يبقى حكم المدقق */ }
  // حارس العلاقات: كل علاقة على حدة؛ التراجع أو فقد القياس يُعرض ولا يُعتمد إلا بقبول صريح للمفاضلة
  let guardian = null; try { guardian = guardDocs(before, after); } catch { guardian = null; }
  // فقد دليل علاقة يُرفض من أول معاينة كالمخالفة الإلزامية (نفس شرط approveScenario)
  const lostN = guardian?.lost?.length || 0;
  const verdict = hard.issues.length || lostN ? 'rejected' : impact.verdict;
  const status = verdict === 'accepted' ? 'ready' : verdict;
  if (lostN) reasons.unshift(`فُقد قياس ${lostN} علاقة (${guardian.lost.slice(0, 3).map(r => r.label).join('، ')}${lostN > 3 ? '…' : ''})؛ لا اعتماد دون دليلها.`);
  return {
    binding: scenarioBinding(session, index), seal: canonical(after), hard, guardian,
    v: WHATIF_VERSION, id: sid, label, spec, base: index, status, verdict, desc: c.desc, reasons,
    before, after, impact, review, score, economy, area,
    summary: { text: impact.summary.text, counts: impact.summary.counts, area, score, cost: economy.cost },
  };
}

/** يحفظ السيناريو في ذاكرة المنزل دون تطبيقه (الأصل والتصميم المعروض لا يتغيران). */
export function keepScenario(session, sc) { return rememberScenario(ensureMemory(session), sc); }

/**
 * يعتمد السيناريو بقرار صريح فقط (confirm === true): يضيف التصميم المعدَّل تصميمًا جديدًا في الجلسة؛ المخطط الأصلي يبقى محفوظًا في الذاكرة.
 * المرفوض (تراجع إلزامي) لا يُعتمد. ما يمس جزءًا معتمدًا يحتاج acceptLocked === true.
 */
export function approveScenario(session, sc, { confirm = false, acceptLocked = false, acceptTradeoffs = false, reviewCtx = {} } = {}) {
  if (confirm !== true) throw fail('NEEDS_CONFIRM', 'لا يُعتمد التعديل إلا بقرار صريح منك.');
  if (!sc || !sc.after) throw fail('NO_SCENARIO', 'لا سيناريو قابل للاعتماد.');
  verifyScenario(session, sc);
  // إعادة القياس لحظة الاعتماد على الجلسة الحالية (لا يُعتمد على حكم محفوظ)
  const before = parseDoc(session.designs[sc.base].doc), req = session.input?.requirements || {}, land = session.input?.land || {}, locks = session.locks || [];
  const fresh = impactReport(before, sc.after, { requirementsBefore: req, land, locks });
  let hard = { issues: [] }; try { hard = mandatoryDelta(reviewDesign(before, reviewCtx).findings, reviewDesign(sc.after, reviewCtx).findings); } catch { /* يبقى حكم المدقق */ }
  if (hard.issues.length || fresh.verdict === 'rejected' || sc.verdict === 'rejected') throw fail('REJECTED', 'السيناريو يكسر شرطًا إلزاميًا أو يُفقد دليله؛ لا يُعتمد.');
  if (fresh.verdict === 'needsApproval' && acceptLocked !== true) throw fail('LOCKED', 'السيناريو يغيّر جزءًا اعتمدته؛ وافق على ذلك صراحةً أولًا.');
  // عند اعتماد العميل: المفاضلات المترية (مشي أطول قليلًا…) معروضة في السيناريو ولا تحتاج موافقة إضافية؛ العلاقة المحمية المتراجعة
  // أو الجديدة الفاشلة أو المفقودة تحتاج acceptTradeoffs صريحًا. الإصلاح الآلي (selfCorrect) يبقى صارمًا: يرفض أي تراجع مترّي أيضًا.
  const g = guardDocs(before, sc.after, { strict: false });
  // فقد دليل علاقة لا يُقبل ولو وافق العميل (قرار المالك): يوقف الاعتماد كالمخالفة الإلزامية
  if (g.lost.length) throw fail('LOST', `فُقد قياس ${g.lost.length} علاقة (${g.lost.slice(0, 3).map(r => r.label).join('، ')})؛ لا اعتماد دون دليلها.`);
  if (g.verdict === 'BLOCK' && acceptTradeoffs !== true) { const w = [...g.protectedRegressed, ...g.newFailed]; throw fail('TRADEOFF', `يُضعف ${w.length} علاقة معمارية محمية (${w.slice(0, 3).map(r => r.label).join('، ')})؛ وافق على المفاضلة صراحةً أولًا.`); }
  let s = ensureMemory(session);
  s = commitCandidate(s, sc.base, { doc: sc.after, desc: `ماذا لو؟ ${sc.label}`, requirementsAfter: null }, { type: 'commands', label: sc.label }, fresh, { applied: true });
  if (!s.memory?.scenarios?.some(x => x.id === sc.id)) s = rememberScenario(s, sc);
  return setScenarioStatus(s, sc.id, 'approved', { text: `اعتُمد: ${sc.label} (تصميم ${s.current + 1})` });
}
export function discardScenario(session, sc) {
  if (session.memory?.scenarios?.some(x => x.id === sc.id && ['approved', 'discarded'].includes(x.status))) throw fail('CLOSED', 'هذا السيناريو أُغلق سابقًا.');
  let s = ensureMemory(session); if (!s.memory.scenarios.some(x => x.id === sc.id)) s = rememberScenario(s, sc);
  return setScenarioStatus(s, sc.id, 'discarded');
}

/** فهم محدود لطلب تعديل من محادثة شرعاء إلى سيناريو معاينة فقط (لا يُعتمد شيء من النص وحده).
 * يعيد { status: 'PREVIEW', spec } أو { status: 'NEEDS_CLARIFICATION', why } أو null إن لم يكن طلب تعديل موضعي. */
export function parseEditRequest(text, rooms) {
  const s = String(text || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[ًٌٍَُِّْـ]/g, '').replace(/\s+/g, ' ').trim();
  const norm = t => t.replace(/[ًٌٍَُِّْـ]/g, '').replace(/^ال/, '').replace(/[ةه]$/, 'ه').replace(/[أإآ]/g, 'ا').trim();
  const find = q => { const n = norm(q); const ex = rooms.filter(r => norm(r.name) === n); if (ex.length === 1) return ex[0]; const sub = rooms.filter(r => norm(r.name).includes(n) || n.includes(norm(r.name))); return sub.length === 1 ? sub[0] : { ambiguous: sub.map(r => r.name) }; };
  const one = (q, build) => { const r = find(q); if (!r || r.ambiguous) return { status: 'NEEDS_CLARIFICATION', why: r?.ambiguous?.length ? `أي غرفة تقصد: ${r.ambiguous.join('، ')}؟` : `لم أجد «${q.trim()}» في المخطط.` }; return { status: 'PREVIEW', spec: build(r) }; };
  const two = (qa, qb, op) => { const a = find(qa), b = find(qb); if (!a || a.ambiguous || !b || b.ambiguous) return { status: 'NEEDS_CLARIFICATION', why: 'حدّد الغرفتين باسميهما كما في المخطط.' }; return { status: 'PREVIEW', spec: { op, a: a.id, b: b.id } }; };
  let m;
  const nameWithNum = (q, n) => rooms.some(r => norm(r.name) === norm(`${q} ${n}`));
  if ((m = s.match(/^(?:ماذا لو\s+)?(?:وسع|كبر|صغر|توسعه|توسعة|تصغير)\s+(.+?)\s+(\d+)$/)) && nameWithNum(m[1], m[2])) return { status: 'NEEDS_CLARIFICATION', why: `كم مترًا مربعًا تريد لـ«${m[1]} ${m[2]}»؟` };
  if ((m = s.match(/^(?:ماذا لو\s+)?(وسع|كبر|توسعه|توسعة|زد مساحه|زد مساحة)\s+(.+?)\s+(?:بمقدار\s+|ب)?(\d+(?:\.\d+)?)\s*(?:م²|م2|م\b|متر مربع|مترا مربعا|متر)?$/))) { const g = +m[3]; if (!(g > 0 && g <= 20)) return { status: 'NEEDS_CLARIFICATION', why: 'المساحة المضافة بين 0.5 و20 م².' }; return one(m[2], r => ({ op: 'enlarge', target: r.id, gain: g })); }
  if ((m = s.match(/^(?:ماذا لو\s+)?(صغر|تصغير|قلل مساحه|قلل مساحة)\s+(.+?)\s+(?:بمقدار\s+|ب)?(\d+(?:\.\d+)?)\s*(?:م²|م2|م\b|متر مربع|مترا مربعا|متر)?$/))) { const g = +m[3]; if (!(g > 0 && g <= 20)) return { status: 'NEEDS_CLARIFICATION', why: 'المساحة بين 0.5 و20 م².' }; return one(m[2], r => ({ op: 'shrink', target: r.id, gain: g })); }
  if ((m = s.match(/^(?:ماذا لو\s+)?(?:ادمج|دمج)\s+(.+?)\s+(?:مع|و)\s*(.+)$/))) return two(m[1], m[2], 'merge');
  if ((m = s.match(/^(?:ماذا لو\s+)?(?:افصل)\s+(.+?)\s+عن\s+(.+)$/))) return two(m[1], m[2], 'disconnect');
  if ((m = s.match(/^(?:ماذا لو\s+)?(?:افتح باب|اضف باب|باب|اربط|صل)\s+بين\s+(.+?)\s+و\s*(.+)$/))) return two(m[1], m[2], 'connect');
  if ((m = s.match(/^(?:ماذا لو\s+)?(?:افتح|فتح)\s+(?:الجدار|جدار)\s+بين\s+(.+?)\s+و\s*(.+)$/))) return two(m[1], m[2], 'open-wall');
  if ((m = s.match(/^(?:ماذا لو\s+)?(?:وسع|كبر|زد)\s+(?:نوافذ|نافذه|نافذة|شبابيك|زجاج)\s+(.+)$/))) return one(m[1], r => ({ op: 'glaze', target: r.id }));
  if ((m = s.match(/^(?:ماذا لو\s+)?(?:وجه|انقل)\s+(?:نافذه|نافذة|شباك)\s+(.+?)(?:\s+بعيدا عن (?:الشارع|الجار))?$/))) return one(m[1], r => ({ op: 'reorient-window', target: r.id }));
  if (/^(?:ماذا لو\s+)?(?:حاذ|ساو)\s*(?:رؤوس\s+)?(?:النوافذ|الشبابيك)/.test(s)) return { status: 'PREVIEW', spec: { op: 'align-windows', title: 'محاذاة رؤوس النوافذ' } };
  if (/^(?:ماذا لو\s+)?(?:اعد|أعد)\s+(?:توزيع|التوزيع)/.test(s.replace(/^أ/, 'ا'))) return { status: 'NEEDS_REGENERATION', why: 'إعادة التوزيع الكامل تتم من بطاقة عزيز «أعد التوزيع لهذه المشكلات»: يقيس كل بديل علاقةً علاقة ولا يُطبَّق شيء دون قرارك.' };
  if ((m = s.match(/^(?:ماذا لو\s+)?(?:قسم|تقسيم)\s+(.+)$/))) return one(m[1], r => ({ op: 'split', target: r.id }));
  return null;
}

/** اقتراحات جاهزة من التصميم نفسه (لا أرقام مخترعة: المكسب 3 م² أو ما يحدده العميل). */
export function quickScenarios(doc) {
  const m = analyzeDoc(doc), out = [], rooms = m.levels.flatMap(l => l.rooms.filter(r => !r.unlabelled));
  const pick = t => rooms.filter(r => r.type === t).sort((a, b) => b.area - a.area)[0];
  const living = pick('living'), kitchen = pick('kitchen'), bed = rooms.filter(r => r.type === 'bedroom').sort((a, b) => b.area - a.area)[0];
  if (living) out.push({ op: 'enlarge', target: living.id, gain: 4, title: `توسعة ${living.name}` });
  if (kitchen) out.push({ op: 'enlarge', target: kitchen.id, gain: 3, title: `توسعة ${kitchen.name}` });
  if (bed) out.push({ op: 'shrink', target: bed.id, gain: 2, title: `تصغير ${bed.name}` });
  return out;
}

export default { WHATIF_VERSION, OPS, scenarioCandidates, reviewDelta, economyDelta, runScenario, keepScenario, approveScenario, discardScenario, quickScenarios };
