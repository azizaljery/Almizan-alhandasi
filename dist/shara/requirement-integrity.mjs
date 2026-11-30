// Adapted from owner-supplied ALMIZAN Intelligence Kit V0.1, src/sharaa.mjs.
// Program provenance only: this is not a regulatory or whole-request validator.
const SOURCES = new Set(['client', 'sharaa', 'design_default', 'regulation']);
const PRIORITIES = new Set(['mandatory', 'preferred', 'flexible']);
function validateItems(items) {
  if (!Array.isArray(items)) throw new TypeError('requirements array required');
  const ids = new Set();
  for (const r of items) {
    if (!r || typeof r.id !== 'string' || !r.id || ids.has(r.id)) throw new TypeError('unique requirement IDs required');
    ids.add(r.id);
    if (!SOURCES.has(r.source) || !PRIORITIES.has(r.priority) || typeof r.confirmed !== 'boolean') throw new TypeError('invalid requirement classification');
  }
}
export function auditRequirements(items) {
  validateItems(items);
  const issues = [];
  for (const r of items) {
    if (r.source === 'regulation' && (!r.confirmed || !Array.isArray(r.evidence) || !r.evidence.length)) issues.push({ id: r.id, code: 'REGULATION_UNVERIFIED' });
    if (r.priority === 'mandatory' && !r.confirmed) issues.push({ id: r.id, code: 'MANDATORY_UNCONFIRMED' });
    if (r.source === 'design_default' && r.priority === 'mandatory') issues.push({ id: r.id, code: 'DEFAULT_PROMOTED' });
    if (r.provenanceKnown === false) issues.push({ id: r.id, code: 'UNKNOWN_PROVENANCE' });
  }
  return { issues, ready: issues.length === 0, items: structuredClone(items) };
}
// A proposal is never an instruction to change the production request. Rebuilding
// related counts, rules and geometry requires a native adapter and client approval.
export function ablationPlans(items) {
  const audit = auditRequirements(items);
  return audit.items.filter(r => r.source === 'design_default' && r.priority === 'flexible' && !r.confirmed && !r.protectedByExplicitCount)
    .map(r => ({ id: `without:${r.id}`, removed: [r.id], requirements: structuredClone(items.filter(x => x.id !== r.id)), status: 'EXPERIMENT_ONLY', requiresClientApproval: true, nativeRequestRebuilt: false }));
}
export function auditProgram(rows, { protectedRowIds = [] } = {}) {
  const protectedIds = new Set(protectedRowIds);
  const items = rows.map(r => {
    const explicit = r.source === 'said' || r.source === 'edit';
    const custom = r.source === 'custom';
    const protectedByExplicitCount = protectedIds.has(r.id);
    return {
      id: r.id, nativeSource: r.source, count: r.count,
      source: explicit ? 'client' : custom ? 'design_default' : 'sharaa',
      priority: explicit ? 'mandatory' : custom && !protectedByExplicitCount ? 'flexible' : 'preferred',
      confirmed: explicit, protectedByExplicitCount,
      provenanceKnown: ['said', 'edit', 'custom', 'family', 'derived'].includes(r.source),
      evidence: typeof r.reason === 'string' && r.reason.trim() ? [{ kind: 'program-provenance', rowId: r.id, reason: r.reason }] : [],
      // The catalog target area is a proposal, even for an explicitly requested room.
      proposedAreaM2: Number.isFinite(r.area) ? r.area * r.count : null,
      areaConfirmed: false,
    };
  });
  const audit = auditRequirements(items);
  return { ...audit, scope: 'PROGRAM_ROWS_ONLY', regulatoryCompliance: 'NOT_EVALUATED',
    readyMeaning: 'CLASSIFICATION_ONLY', proposals: ablationPlans(items),
    unconfirmedIds: items.filter(r => !r.confirmed).map(r => r.id) };
}
