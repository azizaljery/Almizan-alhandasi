// Refinement identity is intentionally separate from the ownership fingerprint.
// Preserve all native geometric fields; ignore presentation names only.
import { fingerprint } from '../design-dna.mjs';
export function refinementGeometry(doc) {
  const rows = key => (doc[key] || []).map(({ name, title, ...row }) => row)
    .sort((a,b) => String(a.id).localeCompare(String(b.id)));
  return fingerprint({ plot: doc.plot, levels: rows('levels'), walls: rows('walls'),
    openings: rows('openings'), fixtures: rows('fixtures'), stairs: rows('stairs'), labels: rows('labels') });
}
