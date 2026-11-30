// Native adapters inspired by the owner-supplied ALMIZAN Intelligence Kit V0.2.
// These functions audit existing Sharaa/Aziz evidence. They do not replace the
// generator, Mizan Score, municipal rules, or an engineering approval.

const fail = message => { throw new TypeError(message); };
const requireThat = (condition, message) => { if (!condition) fail(message); };
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const evidencePresent = value => Array.isArray(value)
  ? value.length > 0 && value.every(item => nonempty(item) || (item && typeof item === 'object' && Object.keys(item).length > 0))
  : value && typeof value === 'object' && Object.keys(value).length > 0;

export function requirementProvenanceGraph(items) {
  requireThat(Array.isArray(items), 'requirements array required');
  const byId = new Map();
  for (const item of items) {
    requireThat(nonempty(item?.id) && !byId.has(item.id), 'unique requirement IDs required');
    requireThat(['client', 'sharaa', 'design_default', 'regulation', 'derived'].includes(item.source), 'invalid requirement source');
    requireThat(['mandatory', 'preferred', 'flexible'].includes(item.priority), 'invalid requirement priority');
    requireThat(typeof item.confirmed === 'boolean' && Array.isArray(item.parents), 'invalid requirement provenance');
    byId.set(item.id, item);
  }
  const children = new Map(items.map(item => [item.id, []]));
  for (const item of items) for (const parent of item.parents) {
    requireThat(byId.has(parent), `unknown requirement parent: ${parent}`);
    children.get(parent).push(item.id);
  }
  const memo = new Map(), visiting = new Set();
  function inspect(id) {
    if (memo.has(id)) return memo.get(id);
    requireThat(!visiting.has(id), 'requirement provenance cycle');
    visiting.add(id);
    const item = byId.get(id);
    const ancestors = new Set(item.parents.flatMap(parent => [parent, ...inspect(parent).ancestors]));
    const protectedNode = item.source === 'client' || item.source === 'regulation' || item.confirmed || item.priority === 'mandatory';
    const protectedLineage = protectedNode || [...ancestors].some(parent => inspect(parent).protectedNode);
    const result = { id, ancestors: [...ancestors].sort(), protectedNode, protectedLineage };
    visiting.delete(id); memo.set(id, result); return result;
  }
  function descendants(id) {
    const found = new Set(), queue = [...children.get(id)];
    while (queue.length) { const next = queue.pop(); if (found.has(next)) continue; found.add(next); queue.push(...children.get(next)); }
    return [...found].sort();
  }
  return items.map(item => {
    const base = inspect(item.id), downstream = descendants(item.id);
    const experimentalRemovalAllowed = ['sharaa', 'design_default'].includes(item.source) && item.priority === 'flexible' && !base.protectedLineage && downstream.length === 0;
    return { ...base, descendants: downstream, experimentalRemovalAllowed,
      reason: experimentalRemovalAllowed ? 'UNCONFIRMED_LEAF_ASSUMPTION' : 'PROTECTED_OR_DEPENDENT' };
  });
}

// Complete coverage is evaluated against every mandatory check emitted by the
// unified review for this exact geometry. A failed check is measured, not passed.
export function reviewEvidenceCoverage(report) {
  requireThat(nonempty(report?.geometryHash) && Array.isArray(report.findings), 'complete review report required');
  const mandatory = report.findings.filter(finding => finding.severity === 'mandatory');
  const checks = mandatory.map(finding => {
    let status = finding.state === 'verified' ? 'PASS' : finding.state === 'violated' ? 'FAIL' : 'UNKNOWN';
    const hasEvidence = evidencePresent(finding.evidence);
    if (!hasEvidence) status = 'UNKNOWN';
    return { id: finding.id, status, reason: !hasEvidence ? 'NO_EVIDENCE' : status === 'UNKNOWN' ? 'UNRESOLVED' : 'MEASURED' };
  });
  const measured = checks.filter(check => check.status !== 'UNKNOWN').length;
  return { geometryId: report.geometryHash, contextId: report.requirementsHash || report.planVersion,
    coverage: checks.length ? measured / checks.length : null, checks,
    mandatoryStatus: !checks.length ? 'UNKNOWN' : checks.some(c => c.status === 'FAIL') ? 'FAIL' : checks.some(c => c.status === 'UNKNOWN') ? 'UNKNOWN' : 'PASS',
    engineeringApproval: false };
}

export function architecturalRegression(before, after, metrics) {
  requireThat(before?.contextId === after?.contextId && nonempty(before?.contextId), 'quality context mismatch');
  requireThat(Array.isArray(metrics), 'metrics required');
  const changes = metrics.map(metric => {
    requireThat(['max', 'min'].includes(metric.direction) && Number.isFinite(metric.tolerance) && metric.tolerance >= 0, 'invalid metric');
    const a = before.metrics?.[metric.id], b = after.metrics?.[metric.id];
    const valid = value => Number.isFinite(value?.value) && value.verified === true && evidencePresent(value.evidence);
    if (!valid(a) || !valid(b)) return { id: metric.id, status: 'UNKNOWN' };
    const delta = (b.value - a.value) * (metric.direction === 'max' ? 1 : -1);
    return { id: metric.id, delta, status: delta < -metric.tolerance ? 'REGRESSION' : delta > metric.tolerance ? 'IMPROVEMENT' : 'STABLE' };
  });
  return { changes, status: changes.some(change => change.status === 'REGRESSION') ? 'REGRESSION'
    : !changes.length || changes.some(change => change.status === 'UNKNOWN') ? 'INCOMPLETE' : 'NO_DETECTED_REGRESSION' };
}

export function strategyMemory(records, { contextKey, strategyId }) {
  requireThat(nonempty(contextKey) && nonempty(strategyId) && Array.isArray(records), 'strategy context required');
  const rows = records.filter(row => row.contextKey === contextKey && row.strategyId === strategyId);
  let successes = 0, failures = 0, unknown = 0, elapsed = 0;
  for (const row of rows) {
    requireThat(Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0, 'invalid strategy duration');
    elapsed += row.elapsedMs;
    if (row.outcome === 'IMPROVED') { requireThat(evidencePresent(row.evidence), 'improvement evidence required'); successes++; }
    else if (row.outcome === 'NO_GAIN') failures++;
    else if (row.outcome === 'UNKNOWN') unknown++;
    else fail('invalid strategy outcome');
  }
  return { samples: rows.length, successes, failures, unknown,
    estimate: (successes + 1) / (successes + failures + 2), meanMs: rows.length ? elapsed / rows.length : null, calibrated: false };
}

export function repairPlan({ failureCodes, actions, protectedIds = [], attemptedKeys = [], budgetMs }) {
  requireThat(Array.isArray(failureCodes) && Array.isArray(actions) && Number.isFinite(budgetMs) && budgetMs >= 0, 'invalid repair request');
  const failures = new Set(failureCodes), protectedSet = new Set(protectedIds), attempted = new Set(attemptedKeys);
  const eligible = [], rejected = [];
  for (const action of actions) {
    requireThat(nonempty(action?.id) && nonempty(action.key) && Number.isFinite(action.costMs) && action.costMs > 0, 'invalid repair action');
    const reason = action.hardConflict !== false ? 'HARD_CONFLICT_OR_UNKNOWN'
      : action.changedRequirementIds?.some(id => protectedSet.has(id)) ? 'PROTECTED_REQUIREMENT'
      : attempted.has(action.key) ? 'REPEATED'
      : !action.addresses?.some(code => failures.has(code)) ? 'UNRELATED'
      : action.costMs > budgetMs ? 'BUDGET' : null;
    if (reason) rejected.push({ id: action.id, reason });
    else eligible.push({ ...action, utility: action.successEstimate * action.expectedGain / action.costMs });
  }
  eligible.sort((a, b) => b.utility - a.utility || a.id.localeCompare(b.id));
  const plan = []; let remainingMs = budgetMs;
  for (const action of eligible) if (!attempted.has(action.key) && action.costMs <= remainingMs) {
    attempted.add(action.key); remainingMs -= action.costMs; plan.push(action);
  }
  return { plan, rejected, remainingMs, estimatedOnly: true };
}
