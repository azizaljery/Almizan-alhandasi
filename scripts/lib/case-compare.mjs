// Matched baseline/candidate comparison of qa-cases runs. Generation (did the engine return designs at all?) is
// reported separately from the quality of the alternatives it returned. A case that fails in both runs stays
// UNRESOLVED and visible with its error code; it is never counted as unchanged-good. Missing measurements are
// UNKNOWN, never a win. No composite score and no weights are involved.
import {createHash} from 'node:crypto';
export const ENGINES = ['legacy', 'hybrid', 'reference'];
const canonical = v => Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}' : JSON.stringify(v);
export const caseDigest = definition => createHash('sha256').update(canonical(definition)).digest('hex');

/** Quality facts of one engine run, taken only from measured design fields. */
export function summarizeRun(run) {
  if (!run || typeof run !== 'object') return {state: 'UNKNOWN'};
  const designs = Array.isArray(run.designs) ? run.designs : [];
  if (run.err || !(run.n > 0)) return {state: 'NONE', error: run.err?.code || 'NO_DESIGNS', message: run.err?.message || null};
  const measured = designs.filter(d => Array.isArray(d.mandViolated) && !d.reviewError);
  const sum = d => Object.values(d.defects || {}).reduce((a, b) => a + b, 0);
  return {state: 'GENERATED', designs: run.n, reviewed: measured.length,
    anyMandatoryMet: measured.length ? measured.some(d => d.allMandatoryMet) : null,
    anyRequestMet: measured.length ? measured.some(d => d.requestMet) : null,
    fewestMandatoryUnverified: measured.length ? Math.min(...measured.map(d => d.mandUnverified?.length ?? Infinity)) : null,
    fewestDefects: measured.length && measured.every(d => d.defects) ? Math.min(...measured.map(sum)) : null,
    distinctSig: Number.isFinite(run.distinctSig) ? run.distinctSig : null, distinctMacro: Number.isFinite(run.distinctMacro) ? run.distinctMacro : null, ms: run.ms ?? null};
}
const compareFact = (name, before, after, higherBetter, issues) => {
  if (before == null || after == null || !Number.isFinite(before) && typeof before !== 'boolean' || !Number.isFinite(after) && typeof after !== 'boolean') { issues.push({fact: name, status: 'UNKNOWN'}); return; }
  const a = Number(before), b = Number(after), delta = (higherBetter ? 1 : -1) * (b - a);
  if (delta < 0) issues.push({fact: name, status: 'REGRESSION', before, after}); else if (delta > 0) issues.push({fact: name, status: 'GAIN', before, after});
};
export function compareCaseRuns(before, after) {
  const rows = [], issues = (id, engine, facts) => ({id, engine, facts});
  const index = (run, label) => { const m = new Map(); for (const r of run.rows || []) { if (m.has(r.id)) throw Error('DUPLICATE_CASE:' + label + ':' + r.id); m.set(r.id, r); } return m; };
  const b = index(before.results, 'baseline'), a = index(after.results, 'candidate');
  const ids = [...new Set([...b.keys(), ...a.keys()])].sort();
  for (const id of ids) {
    const x = b.get(id), y = a.get(id);
    const matched = x && y && before.digests?.[id] && before.digests[id] === after.digests?.[id];
    for (const engine of ENGINES) {
      if (!matched) { rows.push({id, engine, group: (x || y)?.group, status: 'UNMATCHED', reason: !x || !y ? 'CASE_MISSING_IN_ONE_RUN' : 'INPUT_DIGEST_DIFFERS_OR_MISSING'}); continue; }
      const p = summarizeRun(x.engines?.[engine]), q = summarizeRun(y.engines?.[engine]), row = {id, engine, group: x.group, before: p, after: q};
      if (p.state === 'UNKNOWN' || q.state === 'UNKNOWN') row.status = 'UNKNOWN';
      else if (p.state === 'NONE' && q.state === 'NONE') { row.status = 'UNRESOLVED'; row.errors = [p.error, q.error]; }
      else if (p.state === 'GENERATED' && q.state === 'NONE') { row.status = 'LOST_SOLUTION'; row.error = q.error; }
      else if (p.state === 'NONE' && q.state === 'GENERATED') row.status = 'GAINED_SOLUTION';
      else {
        const facts = [];
        compareFact('anyMandatoryMet', p.anyMandatoryMet, q.anyMandatoryMet, true, facts); compareFact('anyRequestMet', p.anyRequestMet, q.anyRequestMet, true, facts);
        compareFact('fewestMandatoryUnverified', p.fewestMandatoryUnverified, q.fewestMandatoryUnverified, false, facts); compareFact('fewestDefects', p.fewestDefects, q.fewestDefects, false, facts);
        compareFact('distinctSig', p.distinctSig, q.distinctSig, true, facts); compareFact('distinctMacro', p.distinctMacro, q.distinctMacro, true, facts);
        row.facts = facts;
        row.status = facts.some(f => f.status === 'REGRESSION') ? 'REGRESSION' : facts.some(f => f.status === 'UNKNOWN') ? 'UNKNOWN' : facts.some(f => f.status === 'GAIN') ? 'GAIN' : 'SAME';
      }
      rows.push(row);
    }
  }
  const count = (engine, status) => rows.filter(r => r.engine === engine && r.status === status).length;
  const summary = Object.fromEntries(ENGINES.map(e => [e, {
    cases: rows.filter(r => r.engine === e).length,
    generatedBefore: rows.filter(r => r.engine === e && r.before?.state === 'GENERATED').length, generatedAfter: rows.filter(r => r.engine === e && r.after?.state === 'GENERATED').length,
    designsBefore: rows.filter(r => r.engine === e).reduce((s, r) => s + (r.before?.designs || 0), 0), designsAfter: rows.filter(r => r.engine === e).reduce((s, r) => s + (r.after?.designs || 0), 0),
    ...Object.fromEntries(['SAME', 'GAIN', 'REGRESSION', 'GAINED_SOLUTION', 'LOST_SOLUTION', 'UNRESOLVED', 'UNKNOWN', 'UNMATCHED'].map(s => [s, count(e, s)]))}]));
  const blocking = rows.filter(r => ['REGRESSION', 'LOST_SOLUTION', 'UNKNOWN', 'UNMATCHED'].includes(r.status));
  return {schema: 'orient-case-compare/1', summary, rows, status: blocking.length ? 'REVIEW_REQUIRED' : 'COMPARED_NO_REGRESSION',
    unresolvedKept: rows.filter(r => r.status === 'UNRESOLVED').map(r => ({id: r.id, engine: r.engine, errors: r.errors})),
    note: 'UNRESOLVED means the case fails in both runs; it is not a pass. Generation and alternative quality are separate rows. No weights or gates are involved.'};
}
