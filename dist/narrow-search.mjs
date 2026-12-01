// Narrow-land search policy (owner decision ORIENT-COMPLETION-02):
//  1. search first for designs that satisfy EVERY requirement at the usual quality limits (the default path in home-flow);
//  2. diagnose a failure with numbers and explore alternatives IN ISOLATION: each alternative is generated and verified on the
//     real engine but is never installed as the result;
//  3. nothing is relaxed unless the client approved that exact relaxation for that exact land and programme.
// A failed search is never reported as proof that a design cannot exist; only the area bound below is a sound lower bound.
import { sha256 } from './integration/browser-crypto.mjs';
import { HALL_RELAX, HALL_LIMITS, buildProgram, DESIGN_TARGETS, planMetrics } from './villa-layout.mjs';
import { SHRINK_MIN } from './fit-ladder.mjs';

const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
export const MAX_HALL_LEVEL = HALL_RELAX.length - 1;
/** Binds an approval to one land and one programme: changing either makes the approval stale. */
export function approvalSignature(land, counts) {
  const l = land || {};
  return sha256(JSON.stringify(stable({ width: Number(l.width), length: Number(l.length), floors: l.floors || 1, streets: [...(l.streets || [])].sort(), entries: [...(l.entries || [])], counts: Object.fromEntries(Object.entries(counts || {}).filter(([, v]) => Number(v) > 0)) }))).slice(0, 24);
}
const fail = (code, message) => Object.assign(new Error(message), { code });
/** Returns {hall: level} or {}. Unknown keys, bad levels and approvals for another land/programme are refused. */
export function readApprovals(approved, { land, counts }) {
  if (approved == null) return {};
  if (typeof approved !== 'object' || Array.isArray(approved)) throw fail('INVALID_APPROVAL', 'صيغة الاعتماد غير صالحة.');
  const allowed = new Set(['hall', 'signature', 'proposal']);
  for (const k of Object.keys(approved)) if (!allowed.has(k)) throw fail('INVALID_APPROVAL', 'تخفيف غير معروف: ' + k);
  if (approved.proposal !== undefined && approved.proposal !== true) throw fail('INVALID_APPROVAL', 'اعتماد التصميم المقترح يكون true فقط.');
  if (approved.proposal && approved.hall !== undefined) throw fail('INVALID_APPROVAL', 'لا يُجمع اعتماد التصميم المقترح مع تخفيف الصالة في طلب واحد.');
  if (approved.hall === undefined && !approved.proposal) return {};
  if (approved.proposal) {
    if (approved.signature !== approvalSignature(land, counts)) throw fail('APPROVAL_STALE', 'اعتمادك السابق كان لأرض أو برنامج آخر؛ أعد الاعتماد للبرنامج الحالي.');
    return { proposal: true };
  }
  if (!Number.isInteger(approved.hall) || approved.hall < 1 || approved.hall > MAX_HALL_LEVEL) throw fail('INVALID_APPROVAL', 'مستوى تخفيف الصالة غير صالح.');
  if (approved.signature !== approvalSignature(land, counts)) throw fail('APPROVAL_STALE', 'اعتمادك السابق كان لأرض أو برنامج آخر؛ أعد الاعتماد للبرنامج الحالي.');
  return { hall: approved.hall };
}
/** Hall numbers measured from the emitted plan, against the limits actually applied. */
export function measureHall(doc, level) {
  const applied = HALL_RELAX[level] ? { ratio: HALL_RELAX[level].ratio, minNetW: HALL_RELAX[level].minNetW } : null;
  let halls = []; try { halls = planMetrics(doc).levels.map((lv, i) => lv.hall ? { level: i, w: lv.hall.w, l: lv.hall.l, ratio: lv.hall.ratio } : null).filter(Boolean); } catch { halls = []; }
  const worst = halls.slice().sort((a, b) => b.ratio - a.ratio)[0] || null;
  return { level, applied, usual: { ...HALL_LIMITS }, halls, worst, withinApplied: !!applied && halls.length > 0 && halls.every(h => h.ratio <= applied.ratio + .01 && h.w >= applied.minNetW - .02) };
}
/**
 * Area lower bound. The programme at the engine's own minimum sizes, before walls and corridors, against the buildable area of
 * all floors. Exceeding it is a sound statement ("cannot fit at the engine's minimum sizes"), not a legal or universal minimum.
 */
export function areaBound(req, { netArea, floors = 1 }) {
  const sum = r => { try { const p = buildProgram(r.counts || {}, r); return Math.round(p.blocks.reduce((a, b) => a + b.area, 0) + DESIGN_TARGETS.foyer + (p.hall ? p.hallArea : 14)); } catch { return null; } };
  const scaled = { ...req, tweaks: { ...(req.tweaks || {}), ...Object.fromEntries(Object.entries(SHRINK_MIN).map(([k, v]) => [k + 'Scale', v])) } };
  const atDefault = sum(req), atMinimum = sum(scaled), available = Math.round(netArea * floors);
  const status = atMinimum == null || !(available > 0) ? 'UNKNOWN' : atMinimum > available ? 'EXCEEDS_AT_ENGINE_MINIMUM' : 'NOT_EXCLUDED_BY_AREA';
  return { status, atDefault, atMinimum, available, floors, note: 'قبل الجدران والممرات؛ حدّ أدنى بمقاسات المحرك لا حدّ نظامي.' };
}
/**
 * Explore hall relaxation levels in isolation, least relaxation first. generate(level) must return the verified design or
 * throw/return null; the first level that yields one stops the search. Each try is traced with its measured time. A try that
 * started inside the budget is allowed to finish (synchronous generation cannot be preempted here; the worker can be
 * terminated by the caller), and no new try starts after the budget.
 */
/**
 * Wall-clock deadlines are a responsiveness safety net only. Results are defined by WORK UNITS (native generation attempts); a run that
 * stopped on a deadline is reported as such and is never comparable with one that stopped on work or exhaustion.
 * globalThis.__mizanNoDeadline = true (tests and labs) removes every deadline so a result cannot depend on machine speed.
 */
export const deadlineMs = ms => (globalThis.__mizanNoDeadline ? Infinity : ms);
export async function searchHallRelax({ generate, levels = Array.from({ length: MAX_HALL_LEVEL }, (_, i) => i + 1), workUnits = levels.length, budgetMs = 9000, attemptBudgetMs = 4000, now = () => Date.now() }) {
  const t0 = now(), trace = [], deadline = deadlineMs(budgetMs), attemptLimit = deadlineMs(attemptBudgetMs); let units = 0, stop = 'CANDIDATES_EXHAUSTED';
  for (const level of levels) {
    if (units >= workUnits) { trace.push({ level, state: 'NOT_TRIED_WORK_BUDGET' }); stop = 'WORK_BUDGET'; break; }
    if (now() - t0 > deadline) { trace.push({ level, state: 'NOT_TRIED_DEADLINE' }); stop = 'DEADLINE'; break; }
    const s = now(); units++;
    let out = null, error = null, detail = null;
    try { out = await generate(level); } catch (e) { error = e.code || 'ERR'; if (e.measured) detail = { ratio: e.measured.ratio, w: e.measured.w, l: e.measured.l, appliedRatio: e.applied?.ratio ?? null }; }
    const ms = now() - s, over = ms > attemptLimit;
    if (out) { trace.push({ level, state: 'FOUND', ms, ...(over ? { overAttemptBudget: true } : {}) }); return { found: { level, out }, trace, budgetMs, workUnits: units, stop: 'FOUND', deterministic: true, exhausted: false }; }
    trace.push({ level, state: 'NONE', ms, ...(error ? { code: error } : {}), ...(detail ? { measured: detail } : {}), ...(over ? { overAttemptBudget: true } : {}) });
    // An attempt that overran the safety deadline ends the search (synchronous work cannot be preempted here; the caller owns the worker).
    if (over) { const next = levels[levels.indexOf(level) + 1]; if (next !== undefined) trace.push({ level: next, state: 'NOT_TRIED_ATTEMPT_OVERRAN' }); stop = 'DEADLINE'; break; }
  }
  return { found: null, trace, budgetMs, workUnits: units, stop, deterministic: stop !== 'DEADLINE', exhausted: stop === 'CANDIDATES_EXHAUSTED' && trace.every(t => t.state === 'NONE') };
}
