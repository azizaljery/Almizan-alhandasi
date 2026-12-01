// Inventory by default. Use --run only after all development tracks are ready.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (key, fallback) => { const i = argv.indexOf(key); return i < 0 ? fallback : argv[i + 1]; };
const preflightOnly = argv.includes('--preflight');
const running = argv.includes('--run') || preflightOnly;
const concurrency = Number(option('--concurrency', '4'));
const minutes = Number(option('--timeout-minutes', '60'));
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16 || !Number.isFinite(minutes) || minutes <= 0) throw Error('Invalid concurrency/deadline');
const out = path.resolve(option('--out', path.join(root, '..', 'verification', 'orient-acceptance-' + new Date().toISOString().replace(/[:.]/g, '-'))));
fs.mkdirSync(out, { recursive: true });
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const all = walk(path.join(root, 'tests')).filter(p => /\.test\.(?:mjs|js|cjs)$/.test(p)).map(p => path.relative(root, p)).sort();
const requested = option('--tests', null)?.split(',').filter(Boolean);
if (requested?.some(p => !all.includes(p))) throw Error('Unknown test file in --tests');
const tests = requested || all;
const browserDependencies = (file, seen = new Set()) => {
  const absolute = path.resolve(root, file);
  if (seen.has(absolute) || !fs.existsSync(absolute)) return [];
  seen.add(absolute);
  const source = fs.readFileSync(absolute, 'utf8');
  const direct = /playwright|puppeteer|chromium/i.test(source) ? [path.relative(root, absolute)] : [];
  for (const match of source.matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.[^'"]+)['"]/g)) {
    const dependency = path.resolve(path.dirname(absolute), match[1]);
    if (/\.(?:mjs|js|cjs)$/.test(dependency)) direct.push(...browserDependencies(dependency, seen));
  }
  return [...new Set(direct)];
};
const browserReasons = Object.fromEntries(tests.map(file => [file, browserDependencies(file)]).filter(([, reasons]) => reasons.length));
const browserTests = tests.filter(file => browserReasons[file]);
const nodeTests = tests.filter(file => !browserReasons[file]);
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).trim();
const sha = value => createHash('sha256').update(value).digest('hex');
function sourceState() {
  const files = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n')
    .filter(p => /^(dist|worker|vendor|scripts|tests)\//.test(p) && /\.(mjs|js|cjs|css|html|json|ts)$/.test(p) && fs.existsSync(path.join(root, p)))
    .sort();
  return { head: git('rev-parse', 'HEAD'), status: git('status', '--short'),
    digest: sha(files.map(p => p + ':' + sha(fs.readFileSync(path.join(root, p)))).join('\n')) };
}
const before = sourceState();
// --installed-browsers <dir>: use browsers that Playwright already installed there (no binding, nothing written); otherwise bind the real browser inside /workspace.
const installedBrowsers = option('--installed-browsers', null);
const browserCache = path.resolve(installedBrowsers || option('--browser-cache', path.join(root, '..', 'verification', 'pw-browsers')));
if (!installedBrowsers && path.relative('/workspace', browserCache).startsWith('..')) throw Error('Browser cache must stay inside /workspace');
if (installedBrowsers && !fs.existsSync(browserCache)) throw Error('Installed browsers directory not found');
const preload = path.join(root, 'scripts', 'orient-acceptance-preload.mjs');
const env = { ...process.env, CHROMIUM_PATH: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  PLAYWRIGHT_BROWSERS_PATH: browserCache, MIZAN_REQUIRE_BROWSER_TESTS: '1', FORCE_COLOR: '0', NO_COLOR: '1',
  NODE_OPTIONS: [process.env.NODE_OPTIONS || '', '--import=' + preload].filter(Boolean).join(' '),
  ORIENT_BROWSER_REPORT: path.join(out, 'browser-launches.json'), ORIENT_PREFLIGHT_IMAGE: path.join(out, 'browser-preflight.png') };
const command = (files, workers) => [process.execPath, '--test', '--test-reporter=tap', '--test-concurrency=' + workers, ...files];
const manifest = { schema: 'orient-acceptance/1', startedAt: new Date().toISOString(), running,
  mode: preflightOnly ? 'BROWSER_PREFLIGHT_ONLY' : running ? 'BUILD_AND_TEST' : 'INVENTORY_ONLY',
  scope: requested ? 'SELECTED_FILES_ONLY' : 'RECURSIVE_FULL_SUITE', node: process.version,
  browserPath: env.CHROMIUM_PATH, browserCache, frameworkAlias: '/opt/npm-tools/node_modules/playwright/index.mjs -> project node_modules/playwright/index.mjs',
  sourceBefore: before, testFiles: tests.map(file => ({ file, sha256: sha(fs.readFileSync(path.join(root, file))) })),
  discoveredFileCount: all.length, selectedFileCount: tests.length,
  groups: { node: nodeTests, browser: browserTests, browserReasons },
  commands: { browserPreflight: [process.execPath, path.join(root, 'scripts', 'orient-acceptance-browser-check.mjs')],
    build: ['npm', 'run', 'build'], nodeTests: command(nodeTests, concurrency), browserTests: command(browserTests, 1) } };
const write = (name, data) => fs.writeFileSync(path.join(out, name), JSON.stringify(data, null, 2) + '\n');
write('manifest.json', manifest);
console.log(JSON.stringify({ output: out, scope: manifest.scope, selected: tests.length, discovered: all.length, nodeFiles: nodeTests.length, browserFiles: browserTests.length, running }));
if (!running) process.exit(0);

let active = null;
let interrupted = false;
let timedOut = false;
let deadline;
const signalChild = (child, signal) => {
  if (!child?.pid) return;
  try { if (process.platform === 'win32') child.kill(signal); else process.kill(-child.pid, signal); }
  catch (error) { if (error.code !== 'ESRCH') throw error; }
};
const terminate = () => { const child = active; signalChild(child, 'SIGTERM'); const h = setTimeout(() => signalChild(child, 'SIGKILL'), 5000); h.unref(); };
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { interrupted = true; terminate(); });
const run = (command, args, name) => new Promise(resolve => {
  const stream = fs.createWriteStream(path.join(out, name));
  active = spawn(command, args, { cwd: root, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
  active.stdout.pipe(stream, { end: false }); active.stderr.pipe(stream, { end: false });
  active.on('error', error => { stream.write(String(error.stack || error) + '\n'); });
  active.on('close', (code, signal) => { active = null; stream.end(() => resolve({ code, signal })); });
});
const summary = { schema: manifest.schema, mode: manifest.mode, scope: manifest.scope, startedAt: manifest.startedAt, acceptanceEligible: false };
try {
  // Bind both Playwright's Chromium and headless-shell expected locations to
  // the existing real browser. Never download or write outside the workspace.
  summary.browserLinks = [];
  if (installedBrowsers) summary.browserLinks.push({ installed: browserCache });
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/playwright-core/browsers.json')));
  for (const browser of installedBrowsers ? [] : registry.browsers.filter(b => ['chromium', 'chromium-headless-shell'].includes(b.name))) {
    const file = path.join(browserCache, browser.name.replace(/-/g, '_') + '-' + browser.revision, 'chrome-linux', browser.name === 'chromium' ? 'chrome' : 'headless_shell');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file) || fs.lstatSync(path.dirname(file)).isSymbolicLink()) {
      if (fs.realpathSync(file) !== fs.realpathSync(env.CHROMIUM_PATH)) throw Error('Existing browser path points to a different executable: ' + file);
    } else fs.symlinkSync(env.CHROMIUM_PATH, file);
    summary.browserLinks.push({ path: file, target: fs.realpathSync(file) });
  }
  summary.browserPreflight = await run(process.execPath, manifest.commands.browserPreflight.slice(1), 'browser-preflight.log');
  if (summary.browserPreflight.code !== 0) throw Error('One or more real browser launch paths failed; see browser-preflight.log');
  summary.browser = JSON.parse(fs.readFileSync(env.ORIENT_BROWSER_REPORT));
  deadline = setTimeout(() => { timedOut = true; terminate(); }, minutes * 60000);
  if (!preflightOnly) summary.build = await run('npm', ['run', 'build'], 'build.log');
  summary.testGroups = {};
  for (const [name, files] of [['node', nodeTests], ['browser', browserTests]]) {
    if (interrupted || timedOut || summary.build?.code !== 0) break;
    const result = files.length ? await run(process.execPath, manifest.commands[name + 'Tests'].slice(1), 'tests-' + name + '.tap') : { code: 0, signal: null, empty: true };
    const tap = result.empty ? '' : fs.readFileSync(path.join(out, 'tests-' + name + '.tap'), 'utf8');
    const count = name => { const matches = [...tap.matchAll(new RegExp('^# ' + name + ' (\\d+)\\s*$', 'gm'))]; return matches.length ? Number(matches.at(-1)[1]) : null; };
    summary.testGroups[name] = { ...result, fileCount: files.length,
      counts: Object.fromEntries(['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'].map(key => [key, result.empty ? 0 : count(key)])),
      incompleteTests: tap.split('\n').filter(line => /^\s*(?:not ok|ok)\b.*#\s*(?:SKIP|TODO)\b/i.test(line)) };
  }
  if (Object.keys(summary.testGroups).length) summary.counts = Object.fromEntries(['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'].map(key =>
    [key, Object.keys(summary.testGroups).length !== 2 || Object.values(summary.testGroups).some(group => group.counts[key] === null) ? null : Object.values(summary.testGroups).reduce((sum, group) => sum + group.counts[key], 0)]));
} catch (error) { summary.error = String(error.stack || error); }
finally {
  clearTimeout(deadline);
  summary.finishedAt = new Date().toISOString(); summary.interrupted = interrupted; summary.timedOut = timedOut;
  summary.sourceAfter = sourceState(); summary.sourceStable = before.digest === summary.sourceAfter.digest && before.head === summary.sourceAfter.head;
  const c = summary.counts;
  summary.suitePassed = Object.keys(summary.testGroups || {}).length === 2 && Object.values(summary.testGroups).every(group => group.code === 0) && c?.fail === 0 && c?.cancelled === 0;
  summary.acceptanceEligible = manifest.scope === 'RECURSIVE_FULL_SUITE' && summary.build?.code === 0 && summary.suitePassed &&
    c?.tests > 0 && c?.skipped === 0 && c?.todo === 0 && summary.sourceStable && !interrupted && !timedOut;
  write('summary.json', summary);
  console.log(JSON.stringify(summary));
  process.exitCode = interrupted ? 130 : preflightOnly && summary.browser?.launches?.every(launch => launch.launch === 'PASS') && !summary.error ? 0 : summary.acceptanceEligible ? 0 : summary.suitePassed ? 2 : 1;
}
