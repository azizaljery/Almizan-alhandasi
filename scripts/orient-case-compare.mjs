// node scripts/orient-case-compare.mjs <baseRoot> <baseResults.json> <candRoot> <candResults.json> <out.json>
// baseRoot/candRoot are the checkouts that produced each results.json (qa-cases-run.mjs). The case definition digest
// (text, land, extras) must be identical in both fixtures or the case is UNMATCHED.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {compareCaseRuns, caseDigest} from './lib/case-compare.mjs';
const [baseRoot, baseResults, candRoot, candResults, out] = process.argv.slice(2);
if (!out) throw Error('Expected <baseRoot> <baseResults> <candRoot> <candResults> <out>');
const load = (root, results) => {
  const fixture = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/qa-cases.json'), 'utf8'));
  return {results: JSON.parse(fs.readFileSync(results, 'utf8')), digests: Object.fromEntries(fixture.cases.map(c => [c.id, caseDigest({text: c.text, land: c.land, extras: c.extras, conflict: !!c.conflict})]))};
};
const report = compareCaseRuns(load(baseRoot, baseResults), load(candRoot, candResults));
fs.mkdirSync(path.dirname(path.resolve(out)), {recursive: true});
fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
console.log(report.status, JSON.stringify(report.summary));
