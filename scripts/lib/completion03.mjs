// Adapted from the independent ORIENT-COMPLETION-03 kit (reference, not native acceptance). Only capabilities the native tree lacked:
// canonical digests, matched-run comparison, the control-experiment schedule, rejection histograms by stage, honest case classification,
// frozen-direction axis comparison and the two-run acceptance rule. Search/worker/area-bound already exist natively
// (narrow-search.mjs work units, design-client.mjs worker termination, areaBound) and are NOT duplicated.
import {createHash} from 'node:crypto';
export function canonical(v) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return JSON.stringify(v);
  if (typeof v === 'number' && Number.isFinite(v)) return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)) return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  throw Error('Non-JSON evidence');
}
export const digest = v => createHash('sha256').update(canonical(v)).digest('hex');
export function ids(items) { const s = new Set(); for (const i of items) { if (typeof i.id !== 'string' || !i.id || s.has(i.id)) throw Error('Invalid or duplicate id'); s.add(i.id); } return s; }
/** Matched comparison of semantic results only; timings are recorded elsewhere and never excuse a divergence. */
export function compareRuns(a, b) {
  for (const x of [a, b]) ids(x.cases);
  const mismatched = ['sourceHash', 'fixtureHash', 'configHash', 'seed', 'workBudget'].filter(k => a[k] === undefined || b[k] === undefined || digest(a[k]) !== digest(b[k]));
  if (mismatched.length) return {status: 'INCOMPARABLE', mismatched};
  const left = new Map(a.cases.map(x => [x.id, x])), right = new Map(b.cases.map(x => [x.id, x])), diffs = [];
  for (const id of new Set([...left.keys(), ...right.keys()])) { const x = left.get(id), y = right.get(id); if (!x || !y || x.semantic === undefined || y.semantic === undefined || digest(x.semantic) !== digest(y.semantic)) diffs.push(id); }
  return {status: diffs.length ? 'DIVERGENT' : 'MATCH', diffs};
}
export function controlMatrix({repeats = 3, concurrencies = [1, 2, 4]} = {}) {
  if (!Number.isSafeInteger(repeats) || repeats < 2 || repeats > 20) throw Error('Invalid repeats');
  return Array.from({length: repeats}, (_, repeat) => concurrencies.map(concurrency => ({repeat, concurrency}))).flat();
}
/** Rejections grouped by (stage, cause) with the count and up to five example ids: the root-cause histogram. */
export function rejectionSummary(log) {
  const groups = new Map();
  for (const r of log) { if (r.eligible) continue; const k = canonical([r.stage ?? 'UNKNOWN', r.cause ?? null]); const g = groups.get(k) ?? {stage: r.stage ?? 'UNKNOWN', cause: r.cause ?? null, count: 0, examples: []}; g.count++; if (g.examples.length < 5) g.examples.push(r.id); groups.set(k, g); }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}
/** A failed search is never an infeasibility proof; a proof needs independent review. */
export function classifyCase({originalSolved, originalValidated, proposalValidated, proofVerified}) {
  if (originalSolved === true && originalValidated === true) return 'ORIGINAL_SOLVED';
  if (proofVerified === true) return 'PROOF_REVIEW_REQUIRED';
  if (proposalValidated === true) return 'RELAXED_PROPOSAL_ONLY';
  return 'SEARCH_INCOMPLETE';
}
/** Frozen-direction axis comparison; an unknown or unmeasured axis is never a win. */
export function compareAxes(before, after, policy) {
  ids(before); ids(after); ids(policy);
  const b = new Map(before.map(x => [x.id, x])), a = new Map(after.map(x => [x.id, x])), issues = [], wins = [];
  if (!policy.length) issues.push('EMPTY_POLICY');
  for (const p of policy) {
    const x = b.get(p.id), y = a.get(p.id);
    if (!['min', 'max'].includes(p.direction) || !Number.isFinite(p.tolerance) || p.tolerance < 0 || !x || !y || x.status !== 'MEASURED' || y.status !== 'MEASURED' || !Number.isFinite(x.value) || !Number.isFinite(y.value) || !x.evidenceHash || !y.evidenceHash || x.unit !== y.unit || x.unit !== p.unit) { issues.push('UNKNOWN:' + p.id); continue; }
    const delta = (y.value - x.value) * (p.direction === 'max' ? 1 : -1);
    if (delta < -p.tolerance) issues.push('REGRESSION:' + p.id); else if (delta > p.tolerance) wins.push(p.id);
  }
  return {status: issues.length ? 'REVIEW_REQUIRED' : wins.length ? 'IMPROVED' : 'UNCHANGED', issues, wins, engineeringApproval: false};
}
/** Row evidence is ready when its own frozen checks pass on this source and review is verified; global eligibility also needs two distinct stable full runs. */
export function acceptance(rows, {sourceHash, fullRuns, independentReview}) {
  ids(rows);
  const map = new Map(rows.map(r => [r.id, r])), statuses = Array.from({length: 22}, (_, i) => String(i + 1)).map(id => {
    const r = map.get(id);
    const ok = r && r.sourceHash === sourceHash && r.requiredChecks?.length > 0 && r.requiredChecks.every(k => r.checks?.some(c => c.id === k && c.status === 'PASS' && c.evidenceHash && c.sourceHash === sourceHash)) && r.review === 'VERIFIED';
    return {id, status: ok ? 'EVIDENCE_READY' : 'OPEN'};
  });
  const runsOK = Array.isArray(fullRuns) && fullRuns.length >= 2 && new Set(fullRuns.map(r => r.runId)).size === fullRuns.length && fullRuns.every(r => r.runId && r.sourceHash === sourceHash && r.total > 0 && r.pass === r.total && r.fail === 0 && r.todo === 0 && r.skip === 0 && r.cancelled === 0 && r.build === 'PASS' && r.browser === 'PASS' && r.inventoryComplete === true && r.manifestHash);
  return {rows: statuses, softwareAcceptanceEligible: !!sourceHash && rows.length === 22 && statuses.every(r => r.status === 'EVIDENCE_READY') && runsOK && independentReview?.sourceHash === sourceHash && independentReview?.status === 'VERIFIED', engineeringApproval: false};
}
