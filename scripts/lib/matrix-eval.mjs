// Evaluates the 22-item acceptance matrix against a real run. Nothing here grants acceptance by itself:
//  - evidence must exist and say something (evidence-check.mjs); a rejected artifact makes the row REJECTED;
//  - a row that claims EVIDENCE_PRESENT_SCOPED only keeps that status when every listed test file was in a run with no failing test;
//  - PARTIAL and OPEN rows stay as claimed, with their gaps; ACCEPTED is only kept when the whole suite run is eligible and no gap is listed.
import {checkEvidence} from './evidence-check.mjs';
const CLAIMS = new Set(['ACCEPTED', 'EVIDENCE_PRESENT_SCOPED', 'PARTIAL', 'OPEN']);
/** Files with at least one failing or TODO/SKIP test in a TAP stream (location lines of `not ok` blocks, relative to root). */
export function failingFilesFromTap(tap, root = '') {
  const failed = new Set(), lines = String(tap).split('\n'); let inNotOk = false;
  for (const line of lines) {
    if (/^\s*not ok\b/.test(line)) inNotOk = true; else if (/^\s*ok\b/.test(line)) inNotOk = false;
    const m = inNotOk && line.match(/^\s*location:\s*'([^']+?\.(?:mjs|js|cjs)):\d+:\d+'/);
    if (m) failed.add(root && m[1].startsWith(root + '/') ? m[1].slice(root.length + 1) : m[1]);
  }
  return failed;
}
export function passedFiles(manifestFiles, failed) { return new Set(manifestFiles.filter(f => !failed.has(f))); }
export function evaluateMatrix(items, {root = '.', passedTests = null, runEligible = false} = {}) {
  if (!Array.isArray(items) || items.length !== 22) throw Error('MATRIX_NEEDS_22_ITEMS');
  const ids = items.map(i => i.id); if (new Set(ids).size !== 22 || !ids.every((id, n) => id === n + 1)) throw Error('MATRIX_IDS_1_TO_22');
  const rows = items.map(item => {
    const problems = [];
    if (!CLAIMS.has(item.claim)) problems.push('BAD_CLAIM:' + item.claim);
    if (!item.title || !item.scope) problems.push('NO_TITLE_OR_SCOPE');
    const ev = checkEvidence({id: item.id, evidence: item.evidence || [], tests: item.tests || []}, {root, passedTests});
    problems.push(...ev.problems);
    const gaps = item.gaps || [];
    let status;
    if (problems.length) status = 'REJECTED';
    else if (item.claim === 'ACCEPTED') status = runEligible && !gaps.length ? 'ACCEPTED' : 'NOT_ACCEPTED_' + (gaps.length ? 'GAPS_LISTED' : 'RUN_NOT_ELIGIBLE');
    else if (item.claim === 'EVIDENCE_PRESENT_SCOPED') status = passedTests ? 'EVIDENCE_PRESENT_SCOPED' : 'UNVERIFIED_RUN';
    else status = item.claim;
    return {id: item.id, title: item.title, claim: item.claim, status, scope: item.scope, evidence: item.evidence || [], tests: item.tests || [], gaps, problems};
  });
  const count = s => rows.filter(r => r.status === s).length;
  return {schema: 'orient-matrix/1', rows, summary: {items: 22, ACCEPTED: count('ACCEPTED'), EVIDENCE_PRESENT_SCOPED: count('EVIDENCE_PRESENT_SCOPED'), PARTIAL: count('PARTIAL'), OPEN: count('OPEN'),
    REJECTED: count('REJECTED'), UNVERIFIED_RUN: count('UNVERIFIED_RUN'), matrixComplete: rows.every(r => r.status === 'ACCEPTED'), runEligible}};
}
