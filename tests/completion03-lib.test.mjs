import test from 'node:test';
import assert from 'node:assert/strict';
import {canonical, digest, ids, compareRuns, controlMatrix, rejectionSummary, classifyCase, compareAxes, acceptance} from '../scripts/lib/completion03.mjs';
const run = {sourceHash: 's', fixtureHash: 'f', configHash: 'c', seed: 1, workBudget: 3, cases: [{id: 'D1', semantic: {status: 'x'}}]};
test('canonical digest is key-order independent, array-order dependent, and rejects non-JSON', () => {
  assert.equal(digest({a: 1, b: 2}), digest({b: 2, a: 1})); assert.notEqual(digest([1, 2]), digest([2, 1]));
  for (const bad of [NaN, undefined, () => 1]) assert.throws(() => digest(bad)); assert.throws(() => ids([{id: 'a'}, {id: 'a'}]));
});
test('matched runs compare semantics only; any frozen difference is INCOMPARABLE; a missing case diverges', () => {
  assert.equal(compareRuns(run, structuredClone(run)).status, 'MATCH');
  for (const k of ['seed', 'workBudget', 'sourceHash', 'fixtureHash', 'configHash']) assert.equal(compareRuns(run, {...run, [k]: 'other'}).status, 'INCOMPARABLE', k);
  assert.deepEqual(compareRuns(run, {...run, cases: []}), {status: 'DIVERGENT', diffs: ['D1']});
  assert.equal(compareRuns(run, {...run, cases: [{id: 'D1', semantic: {status: 'y'}}]}).status, 'DIVERGENT');
});
test('control schedule is 3 repeats x concurrency 1/2/4 by default and bounded', () => {
  assert.equal(controlMatrix().length, 9); assert.deepEqual(controlMatrix({repeats: 2}).map(x => x.concurrency), [1, 2, 4, 1, 2, 4]); assert.throws(() => controlMatrix({repeats: 1}));
});
test('rejections are grouped by stage and cause, most frequent first, with bounded examples', () => {
  const log = [...Array.from({length: 7}, (_, i) => ({id: 'a' + i, eligible: false, stage: 'HALL', cause: 'RATIO'})), {id: 'b', eligible: false, stage: 'ROUTE', cause: null}, {id: 'ok', eligible: true}];
  const s = rejectionSummary(log); assert.equal(s[0].count, 7); assert.equal(s[0].examples.length, 5); assert.equal(s[1].stage, 'ROUTE'); assert.equal(s.reduce((n, g) => n + g.count, 0), 8);
});
test('classification never turns a failed search into a proof', () => {
  assert.equal(classifyCase({originalSolved: true, originalValidated: true}), 'ORIGINAL_SOLVED'); assert.equal(classifyCase({originalSolved: true}), 'SEARCH_INCOMPLETE');
  assert.equal(classifyCase({proposalValidated: true}), 'RELAXED_PROPOSAL_ONLY'); assert.equal(classifyCase({}), 'SEARCH_INCOMPLETE'); assert.equal(classifyCase({proofVerified: true}), 'PROOF_REVIEW_REQUIRED');
});
test('axes: regression beyond tolerance blocks, unknown is not a win, direction is frozen', () => {
  const ax = (value, extra = {}) => ({id: 'route', status: 'MEASURED', value, unit: 'm', evidenceHash: 'e', ...extra}), pol = [{id: 'route', direction: 'min', tolerance: 0, unit: 'm'}];
  assert.equal(compareAxes([ax(10)], [ax(9)], pol).status, 'IMPROVED'); assert.equal(compareAxes([ax(10)], [ax(11)], pol).issues[0], 'REGRESSION:route');
  assert.equal(compareAxes([ax(10)], [ax(9, {status: 'UNKNOWN'})], pol).issues[0], 'UNKNOWN:route'); assert.equal(compareAxes([ax(10)], [ax(10)], pol).status, 'UNCHANGED');
  assert.equal(compareAxes([ax(10)], [ax(9, {unit: 'cm'})], pol).issues[0], 'UNKNOWN:route'); assert.equal(compareAxes([], [], []).issues[0], 'EMPTY_POLICY');
});
test('acceptance needs 22 ready rows, two distinct stable full runs with zero fail/todo/skip, and a verified review on the same source', () => {
  const rows = Array.from({length: 22}, (_, i) => ({id: String(i + 1), sourceHash: 's', requiredChecks: ['x'], checks: [{id: 'x', status: 'PASS', evidenceHash: 'e', sourceHash: 's'}], review: 'VERIFIED'}));
  const full = {sourceHash: 's', total: 10, pass: 10, fail: 0, todo: 0, skip: 0, cancelled: 0, build: 'PASS', browser: 'PASS', inventoryComplete: true, manifestHash: 'm'}, ctx = {sourceHash: 's', fullRuns: [{...full, runId: '1'}, {...full, runId: '2'}], independentReview: {sourceHash: 's', status: 'VERIFIED'}};
  assert.equal(acceptance(rows, ctx).softwareAcceptanceEligible, true);
  assert.equal(acceptance(rows, {...ctx, fullRuns: [{...full, runId: '1'}]}).softwareAcceptanceEligible, false, 'one run is not enough');
  assert.equal(acceptance(rows, {...ctx, fullRuns: [{...full, runId: '1'}, {...full, runId: '1'}]}).softwareAcceptanceEligible, false, 'the same run twice is not two runs');
  assert.equal(acceptance(rows, {...ctx, fullRuns: [{...full, runId: '1'}, {...full, runId: '2', todo: 1}]}).softwareAcceptanceEligible, false);
  const open = structuredClone(rows); open[3].review = 'CLAIMED'; assert.equal(acceptance(open, ctx).rows[3].status, 'OPEN'); assert.equal(acceptance(open, ctx).softwareAcceptanceEligible, false);
  assert.equal(acceptance(rows, {...ctx, independentReview: {sourceHash: 'other', status: 'VERIFIED'}}).softwareAcceptanceEligible, false);
});
