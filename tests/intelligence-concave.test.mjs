import test from 'node:test';
import assert from 'node:assert/strict';
import { createDoc, applyCommand } from '../dist/draw/doc.mjs';
import { usabilityFromEvidence } from '../dist/sharaa-v3/design-quality.mjs';

function concaveRoom() {
  let doc = createDoc();
  // A north-facing courtyard notch: its interior is not part of this room.
  const points = [[0, 0], [10, 0], [10, 10], [6, 10], [6, 4], [4, 4], [4, 10], [0, 10]];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    doc = applyCommand(doc, { type: 'add-wall', level: 'L1',
      a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, t: .2 }).doc;
  }
  doc = applyCommand(doc, { type: 'add-label', level: 'L1',
    name: 'صالة', roomType: 'living', seed: { x: 5, y: 2 } }).doc;
  return doc;
}

test('corners inside a concave room cannot prove the whole furniture footprint fits', () => {
  const doc = concaveRoom();
  // Center and all four corners are inside, but the top edge crosses the notch
  // and its walls between x=4 and x=6. Corner-only containment is insufficient.
  doc.fixtures = [{ id: 'f1', level: 'L1', kind: 'sofa-3', x: 5, y: 3, w: 6, d: 4, rot: 0 }];
  const before = JSON.stringify(doc);
  const result = usabilityFromEvidence(doc);
  assert.equal(result.score, null);
  assert.ok(result.fields.furnitureFit?.verified !== true || result.fields.furnitureFit.value === 0,
    'crossing the courtyard must be unknown or a measured failure, never verified fit');
  assert.equal(JSON.stringify(doc), before);
});

test('a measured furniture failure remains visible in a concave room', () => {
  const doc = concaveRoom();
  doc.fixtures = [{ id: 'f1', level: 'L1', kind: 'sofa-3', x: 30, y: 30, w: 2, d: 1, rot: 0 }];
  const result = usabilityFromEvidence(doc);
  assert.equal(result.fields.furnitureFit?.verified, true);
  assert.equal(result.fields.furnitureFit.value, 0);
  assert.equal(result.score, null);
});
