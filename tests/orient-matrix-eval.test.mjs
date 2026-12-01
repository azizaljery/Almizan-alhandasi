import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {evaluateMatrix, failingFilesFromTap, passedFiles} from '../scripts/lib/matrix-eval.mjs';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matrix-'));
fs.writeFileSync(path.join(dir, 'ev.json'), JSON.stringify({ok: true, rows: [1, 2, 3]}));
fs.writeFileSync(path.join(dir, 'a.test.mjs'), '// a test file');
const items = claim => Array.from({length: 22}, (_, i) => ({id: i + 1, title: 't' + i, scope: 's', claim, evidence: ['ev.json'], tests: ['a.test.mjs'], gaps: []}));
test('TAP parsing: only files with a failing or TODO block are failing', () => {
  const tap = "ok 1 - fine\nnot ok 2 - bad\n  ---\n  location: '/r/tests/x.test.mjs:10:3'\n  ...\nok 3 - good\n  location: '/r/tests/y.test.mjs:1:1'\nnot ok 4 - later # TODO d\n  location: '/r/tests/z.test.mjs:5:5'\n";
  assert.deepEqual([...failingFilesFromTap(tap, '/r')].sort(), ['tests/x.test.mjs', 'tests/z.test.mjs']);
  assert.deepEqual([...passedFiles(['tests/x.test.mjs', 'tests/y.test.mjs'], new Set(['tests/x.test.mjs']))], ['tests/y.test.mjs']);
});
test('exactly 22 distinct items 1..22 are required', () => {
  assert.throws(() => evaluateMatrix(items('OPEN').slice(1), {root: dir}), /22/);
  const dup = items('OPEN'); dup[1].id = 1; assert.throws(() => evaluateMatrix(dup, {root: dir}), /IDS/);
});
test('a scoped-evidence claim needs a run with the test passing; without a run it is UNVERIFIED_RUN', () => {
  assert.equal(evaluateMatrix(items('EVIDENCE_PRESENT_SCOPED'), {root: dir}).rows[0].status, 'UNVERIFIED_RUN');
  assert.equal(evaluateMatrix(items('EVIDENCE_PRESENT_SCOPED'), {root: dir, passedTests: new Set(['a.test.mjs'])}).rows[0].status, 'EVIDENCE_PRESENT_SCOPED');
  assert.equal(evaluateMatrix(items('EVIDENCE_PRESENT_SCOPED'), {root: dir, passedTests: new Set()}).rows[0].status, 'REJECTED', 'a test outside the passing run is rejected');
});
test('placeholder, missing or empty evidence is rejected and never counts', () => {
  const it = items('PARTIAL'); it[0].evidence = ['tbd']; it[1].evidence = ['missing.json']; fs.writeFileSync(path.join(dir, 'empty.json'), '{}'); it[2].evidence = ['empty.json'];
  const r = evaluateMatrix(it, {root: dir}).rows; assert.deepEqual(r.slice(0, 3).map(x => x.status), ['REJECTED', 'REJECTED', 'REJECTED']);
});
test('ACCEPTED is kept only for an eligible run and no listed gap; the matrix is complete only if all 22 are accepted', () => {
  const ok = evaluateMatrix(items('ACCEPTED'), {root: dir, passedTests: new Set(['a.test.mjs']), runEligible: true}); assert.equal(ok.summary.matrixComplete, true);
  assert.equal(evaluateMatrix(items('ACCEPTED'), {root: dir, passedTests: new Set(['a.test.mjs']), runEligible: false}).rows[0].status, 'NOT_ACCEPTED_RUN_NOT_ELIGIBLE');
  const gap = items('ACCEPTED'); gap[0].gaps = ['x']; const r = evaluateMatrix(gap, {root: dir, passedTests: new Set(['a.test.mjs']), runEligible: true});
  assert.equal(r.rows[0].status, 'NOT_ACCEPTED_GAPS_LISTED'); assert.equal(r.summary.matrixComplete, false);
  assert.equal(evaluateMatrix(items('PARTIAL'), {root: dir, passedTests: new Set(['a.test.mjs']), runEligible: true}).summary.matrixComplete, false);
});
test('the real matrix: 22 items, every cited artifact and test exists, and nothing is claimed accepted while a gap is listed', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const items = JSON.parse(fs.readFileSync(path.join(root, 'docs/orient-completion-evidence/matrix-items.json'), 'utf8'));
  const r = evaluateMatrix(items, {root});
  assert.equal(r.summary.REJECTED, 0, JSON.stringify(r.rows.filter(x => x.status === 'REJECTED').map(x => [x.id, x.problems])));
  for (const row of r.rows) assert.ok(row.claim !== 'ACCEPTED' || !row.gaps.length, 'item ' + row.id);
  assert.ok(items.every(i => i.gaps.length || i.claim === 'ACCEPTED'), 'every non-accepted item states what is missing');
});
