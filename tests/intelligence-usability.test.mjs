import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleVilla } from '../dist/draw/samples.mjs';
import { blockedSwing } from './fixtures/draw-cases.mjs';
import { architecturalCritic, usabilityFromEvidence } from '../dist/sharaa-v3/design-quality.mjs';
import { evidenceIndex } from '../dist/intelligence/evidence-index.mjs';

test('empty furniture never produces a complete usability score', () => {
  const doc = sampleVilla(); doc.fixtures = [];
  const result = usabilityFromEvidence(doc);
  assert.equal(result.score, null);
  assert.ok(result.missing.includes('furnitureFit'));
  assert.ok(result.missing.includes('walkability'));
  assert.equal(result.affectsMizanScore, false);
});
test('real door swing conflict lowers evidence rather than disappearing into score', () => {
  const doc = blockedSwing(), snapshot = JSON.stringify(doc);
  const result = architecturalCritic(doc).functionalUsability;
  assert.equal(result.fields.doorClearance.value, 0);
  assert.ok(result.fields.doorClearance.evidence[0].targets.length > 1);
  assert.equal(result.score, null);
  assert.equal(JSON.stringify(doc), snapshot);
});
test('missing measurements cannot be disguised by partial score', () => {
  const result = evidenceIndex({ a: { value: 1, verified: true, evidence: ['native'] } }, { a: 1, b: 1 });
  assert.equal(result.partialScore, 100);
  assert.equal(result.score, null);
  assert.equal(result.coverage, .5);
  assert.deepEqual(result.missing, ['b']);
});
