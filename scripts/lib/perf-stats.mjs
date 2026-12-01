// Performance statistics with explicit contracts. No universal budget is asserted: budgets and minimum sample counts
// are supplied per metric, units are never mixed, and a metric without enough samples is INSUFFICIENT, not a pass.
export const percentileNearestRank = (values, p) => {
  if (!Array.isArray(values) || !values.length || !values.every(v => Number.isFinite(v) && v >= 0) || !(p > 0 && p <= 1)) throw Error('INVALID_SAMPLE');
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(p * sorted.length) - 1];
};
export function summarize(values) {
  const n = values.length;
  return {n, min: Math.min(...values), p50: percentileNearestRank(values, .5), p95: percentileNearestRank(values, .95), max: Math.max(...values)};
}
/** budgets: {metric: {unit, p95, minSamples}}; samples: {metric: {unit, values}}. Units must match exactly. */
export function evaluate(samples, budgets = {}) {
  const metrics = {}, issues = [];
  for (const [name, s] of Object.entries(samples)) {
    if (!s || typeof s.unit !== 'string' || !Array.isArray(s.values)) { issues.push({metric: name, reason: 'INVALID_METRIC'}); continue; }
    const b = budgets[name];
    if (b && b.unit !== s.unit) { issues.push({metric: name, reason: 'UNIT_MISMATCH', expected: b.unit, actual: s.unit}); continue; }
    if (!s.values.length || !s.values.every(v => Number.isFinite(v) && v >= 0)) { metrics[name] = {unit: s.unit, status: 'INSUFFICIENT', n: s.values.length}; issues.push({metric: name, reason: 'INSUFFICIENT_SAMPLES'}); continue; }
    const stats = summarize(s.values);
    if (!b) { metrics[name] = {unit: s.unit, ...stats, status: 'MEASURED_NO_BUDGET'}; continue; }
    if (!Number.isInteger(b.minSamples) || b.minSamples < 1 || !(b.p95 > 0)) { issues.push({metric: name, reason: 'INVALID_BUDGET'}); continue; }
    const status = stats.n < b.minSamples ? 'INSUFFICIENT' : stats.p95 <= b.p95 ? 'WITHIN_BUDGET' : 'OVER_BUDGET';
    metrics[name] = {unit: s.unit, ...stats, budgetP95: b.p95, minSamples: b.minSamples, status};
    if (status !== 'WITHIN_BUDGET') issues.push({metric: name, reason: status});
  }
  for (const name of Object.keys(budgets)) if (!(name in samples)) { metrics[name] = {status: 'NOT_MEASURED'}; issues.push({metric: name, reason: 'NOT_MEASURED'}); }
  return {metrics, issues, status: issues.length ? 'REVIEW_REQUIRED' : 'WITHIN_BUDGET'};
}
/** Compare two runs of the same metric on the same profile. A different profile is refused. */
export function compareRuns(before, after, {profileKeys = ['node', 'platform', 'arch', 'cpuModel', 'cores'], maxRatio} = {}) {
  if (!(maxRatio > 1)) throw Error('RATIO_REQUIRED');
  for (const k of profileKeys) if (before.profile?.[k] !== after.profile?.[k]) return {status: 'PROFILE_MISMATCH', key: k, before: before.profile?.[k], after: after.profile?.[k]};
  const rows = [];
  for (const name of Object.keys(before.metrics)) {
    const a = before.metrics[name], b = after.metrics?.[name];
    if (!b || !Number.isFinite(a.p95) || !Number.isFinite(b.p95) || a.unit !== b.unit) { rows.push({metric: name, status: 'UNKNOWN'}); continue; }
    rows.push({metric: name, unit: a.unit, before: a.p95, after: b.p95, ratio: a.p95 > 0 ? b.p95 / a.p95 : null, status: a.p95 > 0 && b.p95 / a.p95 > maxRatio ? 'REGRESSION' : 'OK'});
  }
  return {status: rows.some(r => r.status !== 'OK') ? 'REVIEW_REQUIRED' : 'NO_REGRESSION', maxRatio, rows};
}
