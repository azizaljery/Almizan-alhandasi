import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBrief } from '../dist/shara/brief-engine.mjs';
import { requirementProvenanceGraph, reviewEvidenceCoverage, architecturalRegression, strategyMemory, repairPlan } from '../dist/intelligence/causal-controls.mjs';

test('native Sharaa brief exposes a provenance DAG and protects derived bedroom dependants', () => {
  const brief = buildBrief('أريد مجلس و3 غرف نوم');
  const master = brief.integrity.provenanceGraph.find(node => node.id === 'master');
  const bath = brief.integrity.provenanceGraph.find(node => node.id === 'bath_suite');
  assert.ok(master.ancestors.includes('bedroom'));
  assert.equal(master.protectedLineage, true);
  assert.ok(bath.ancestors.includes('bedroom'));
  assert.ok(!brief.integrity.proposals.some(plan => plan.removed.includes('master') || plan.removed.includes('bath_suite')));
  assert.ok(brief.integrity.proposals.some(plan => plan.removed.includes('dining')));
});

test('provenance DAG rejects cycles instead of silently flattening them', () => {
  assert.throws(() => requirementProvenanceGraph([
    { id: 'a', source: 'derived', priority: 'flexible', confirmed: false, parents: ['b'] },
    { id: 'b', source: 'derived', priority: 'flexible', confirmed: false, parents: ['a'] },
  ]), /cycle/);
});

test('review coverage counts a failure as measured and never turns missing evidence into pass', () => {
  const report = { geometryHash: 'geo:1', requirementsHash: 'req:1', findings: [
    { id: 'closure', severity: 'mandatory', state: 'verified', evidence: { spaces: 4 } },
    { id: 'access', severity: 'mandatory', state: 'violated', evidence: { roomId: 'r1' } },
    { id: 'municipal', severity: 'mandatory', state: 'verified', evidence: {} },
    { id: 'note', severity: 'warning', state: 'verified', evidence: { measured: true } },
  ] };
  const result = reviewEvidenceCoverage(report);
  assert.equal(result.coverage, 2 / 3);
  assert.equal(result.mandatoryStatus, 'FAIL');
  assert.equal(result.checks.find(check => check.id === 'municipal').status, 'UNKNOWN');
  assert.equal(result.engineeringApproval, false);
});

test('axis regression cannot be hidden by an improvement in another axis', () => {
  const metric = value => ({ value, verified: true, evidence: [{ source: 'native-review' }] });
  const result = architecturalRegression(
    { contextId: 'ctx', metrics: { privacy: metric(80), movement: metric(60) } },
    { contextId: 'ctx', metrics: { privacy: metric(70), movement: metric(90) } },
    [{ id: 'privacy', direction: 'max', tolerance: 0 }, { id: 'movement', direction: 'max', tolerance: 0 }],
  );
  assert.equal(result.status, 'REGRESSION');
  assert.equal(result.changes.find(change => change.id === 'privacy').status, 'REGRESSION');
});

test('strategy memory excludes unknown outcomes from its success denominator', () => {
  const rows = [
    { id: 'a', contextKey: 'ctx', strategyId: 'L', elapsedMs: 10, outcome: 'IMPROVED', evidence: [{ geometry: 'g2' }] },
    { id: 'b', contextKey: 'ctx', strategyId: 'L', elapsedMs: 20, outcome: 'UNKNOWN', evidence: [] },
  ];
  const result = strategyMemory(rows, { contextKey: 'ctx', strategyId: 'L' });
  assert.equal(result.estimate, 2 / 3);
  assert.equal(result.unknown, 1);
  assert.equal(result.calibrated, false);
});

test('repair plan rejects changes to protected client requirements and repeated attempts', () => {
  const result = repairPlan({ failureCodes: ['long-hall'], protectedIds: ['bedrooms'], attemptedKeys: ['repeat'], budgetMs: 100, actions: [
    { id: 'protected', key: 'p', addresses: ['long-hall'], changedRequirementIds: ['bedrooms'], hardConflict: false, successEstimate: .9, expectedGain: .8, costMs: 10 },
    { id: 'repeated', key: 'repeat', addresses: ['long-hall'], changedRequirementIds: [], hardConflict: false, successEstimate: .9, expectedGain: .8, costMs: 10 },
    { id: 'reshape', key: 'reshape:1', addresses: ['long-hall'], changedRequirementIds: [], hardConflict: false, successEstimate: .6, expectedGain: .7, costMs: 30 },
  ] });
  assert.deepEqual(result.plan.map(action => action.id), ['reshape']);
  assert.equal(result.rejected.find(row => row.id === 'protected').reason, 'PROTECTED_REQUIREMENT');
  assert.equal(result.rejected.find(row => row.id === 'repeated').reason, 'REPEATED');
});
