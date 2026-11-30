import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBrief } from '../dist/shara/brief-engine.mjs';
import { auditRequirements, ablationPlans, auditProgram } from '../dist/shara/requirement-integrity.mjs';

test('actual brief distinguishes assumed dining from explicit dining without deleting rooms', () => {
  const assumed = buildBrief('أريد مجلس و3 غرف نوم');
  const item = assumed.integrity.items.find(r => r.id === 'dining');
  assert.equal(item.source, 'design_default');
  assert.equal(item.confirmed, false);
  assert.equal(assumed.counts.dining, 1);
  assert.ok(assumed.integrity.proposals.some(p => p.id === 'without:dining' && p.nativeRequestRebuilt === false));
  const explicit = buildBrief('أريد مجلس وغرفة طعام و3 غرف نوم');
  assert.equal(explicit.integrity.items.find(r => r.id === 'dining').confirmed, true);
  assert.ok(!explicit.integrity.proposals.some(p => p.removed.includes('dining')));
  assert.equal(explicit.counts.dining, 1);
});
test('a manually confirmed assumption becomes protected', () => {
  const b = buildBrief('أريد مجلس', { edits: [{ op: 'set', id: 'dining', count: 1 }] });
  const item = b.integrity.items.find(r => r.id === 'dining');
  assert.equal(item.nativeSource, 'edit');
  assert.equal(item.priority, 'mandatory');
  assert.ok(!b.integrity.proposals.some(p => p.removed.includes('dining')));
});
test('default master within explicitly requested bedroom total is not removable', () => {
  const b = buildBrief('أريد 3 غرف نوم');
  assert.equal(b.counts.bedrooms, 3);
  assert.equal(b.integrity.items.find(r => r.id === 'master').protectedByExplicitCount, true);
  assert.ok(!b.integrity.proposals.some(p => p.removed.includes('master')));
});
test('family, derived and unknown provenance never become removable defaults', () => {
  for (const source of ['family', 'derived', 'future-source']) {
    const result = auditProgram([{ id: 'elderly_room', source, count: 1, area: 18, reason: 'inference' }]);
    assert.equal(result.items[0].confirmed, false);
    assert.equal(result.proposals.length, 0);
    if (source === 'future-source') assert.equal(result.ready, false);
  }
});
test('audit never labels catalog areas or whole-request compliance confirmed', () => {
  const b = buildBrief('أريد غرفة طعام');
  assert.equal(b.integrity.scope, 'PROGRAM_ROWS_ONLY');
  assert.equal(b.integrity.regulatoryCompliance, 'NOT_EVALUATED');
  assert.equal(b.integrity.items.find(r => r.id === 'dining').areaConfirmed, false);
});
test('ablation snapshots do not mutate input and unverified regulation is flagged', () => {
  const items = [{ id: 'bed', source: 'client', priority: 'mandatory', confirmed: true }, { id: 'dining', source: 'design_default', priority: 'flexible', confirmed: false }];
  const before = structuredClone(items), plans = ablationPlans(items);
  plans[0].requirements[0].id = 'changed';
  assert.deepEqual(items, before);
  assert.equal(plans[0].requiresClientApproval, true);
  assert.equal(auditRequirements([{ id: 'law', source: 'regulation', priority: 'mandatory', confirmed: true, evidence: 'not-an-evidence-array' }]).ready, false);
  assert.throws(() => auditRequirements([items[0], items[0]]));
});
