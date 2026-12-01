// node scripts/orient-matrix.mjs --items docs/orient-completion-evidence/matrix-items.json --out <result.json> [--run <dir with summary.json, tests-node.tap, tests-browser.tap, manifest.json>]
import fs from 'node:fs';
import path from 'node:path';
import {evaluateMatrix, failingFilesFromTap, passedFiles} from './lib/matrix-eval.mjs';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), argv = process.argv.slice(2), opt = (k, d = null) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const items = JSON.parse(fs.readFileSync(path.resolve(root, opt('--items', 'docs/orient-completion-evidence/matrix-items.json')), 'utf8')), out = opt('--out'), run = opt('--run');
if (!out) throw Error('Expected --out');
let passedTests = null, runEligible = false, runInfo = null;
if (run) {
  const summary = JSON.parse(fs.readFileSync(path.join(run, 'summary.json'), 'utf8')), manifest = JSON.parse(fs.readFileSync(path.join(run, 'manifest.json'), 'utf8'));
  const tap = ['tests-node.tap', 'tests-browser.tap'].map(f => fs.existsSync(path.join(run, f)) ? fs.readFileSync(path.join(run, f), 'utf8') : '').join('\n');
  passedTests = passedFiles(manifest.testFiles.map(t => t.file), failingFilesFromTap(tap, root));
  runEligible = !!summary.acceptanceEligible;
  runInfo = {head: summary.sourceAfter?.head, sourceStable: summary.sourceStable, counts: summary.counts, suitePassed: summary.suitePassed, acceptanceEligible: summary.acceptanceEligible, build: summary.build?.code ?? null};
}
const result = {...evaluateMatrix(items, {root, passedTests, runEligible}), run: runInfo, capturedAt: new Date().toISOString()};
fs.mkdirSync(path.dirname(path.resolve(out)), {recursive: true}); fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result.summary));
