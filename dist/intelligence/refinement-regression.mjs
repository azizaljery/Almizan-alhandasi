import { architecturalRegression } from './causal-controls.mjs';

// Compare the same native critic checks, rather than letting an aggregate gain
// hide a newly damaged room. Unknown evidence never becomes a measured pass.
export function refinementRegression(before, after, contextId) {
  const axes = ['proportion', 'hospitality', 'furniture'];
  const snapshot = assessment => ({ contextId, metrics: Object.fromEntries(axes.map(id => {
    const notes = assessment.critic.notes.filter(note => note.area === id);
    return [id, { value: notes.filter(note => note.status === 'REVIEW_REQUIRED').length,
      verified: notes.length > 0 && notes.every(note => note.status !== 'NOT_EVALUATED'),
      evidence: [{ geometryId: assessment.coverage.geometryId, checks: notes.map(note => note.id) }] }];
  })) });
  const regression = architecturalRegression(snapshot(before), snapshot(after),
    axes.map(id => ({ id, direction: 'min', tolerance: 0 })));
  const next = new Map(after.critic.notes.map(note => [note.area + '|' + note.id, note]));
  const lostChecks = before.critic.notes.filter(note => note.status === 'PASS' &&
    next.get(note.area + '|' + note.id)?.status !== 'PASS').map(note => note.area + '|' + note.id);
  const mandatory = new Map((after.coverage.checks || []).map(check => [check.id, check.status]));
  const lostMandatory = (before.coverage.checks || []).filter(check => !mandatory.has(check.id) ||
    (check.status === 'PASS' && mandatory.get(check.id) !== 'PASS') ||
    (check.status === 'FAIL' && mandatory.get(check.id) === 'UNKNOWN')).map(check => check.id);
  return { ...regression, lostChecks, lostMandatory,
    accepted: regression.status === 'NO_DETECTED_REGRESSION' && lostChecks.length === 0 && lostMandatory.length === 0 };
}
