// Refinement identity is separate from ownership and diversity signatures.
// Native IDs remain stable within an edit; names/styles/metadata are not geometry.
import { fingerprint } from '../design-dna.mjs';
const fields = {
  levels: ['elevation','height'], walls: ['level','a','b','t','h','kind'],
  openings: ['wall','at','w','h','sill','kind','swing','hinge','entry'],
  fixtures: ['level','kind','x','y','rot','w','d','h'],
  stairs: ['level','kind','x','y','rot','w','run','flip','steps'],
  labels: ['level','type','seed'], zones: ['level','type','polygon'],
  columns: ['level','x','y','size','round'],
};
export function refinementGeometry(doc) {
  const geometry = { plot: doc.plot, north: doc.north, entry: doc.entry,
    roof: doc.roof && { parapet: doc.roof.parapet, overhang: doc.roof.overhang } };
  for (const [key, keys] of Object.entries(fields)) {
    geometry[key] = (doc[key] || []).map(row => Object.fromEntries(['id', ...keys]
      .filter(k => row[k] !== undefined).map(k => [k,row[k]])))
      .sort((a,b) => String(a.id).localeCompare(String(b.id)));
  }
  return fingerprint(geometry);
}
