// Control experiment: frozen source, N parallel copies of the flaky tests at concurrency 1/2/4 x repeats; records pass/fail, timings, env.
import {spawn} from 'node:child_process'; import {execSync} from 'node:child_process'; import os from 'node:os'; import fs from 'node:fs';
import {controlMatrix, digest} from './lib/completion03.mjs';
const out = process.argv[2], files = ['tests/narrow-approval.test.mjs', 'tests/narrow-fallback.test.mjs', 'tests/mobile-ui.test.mjs'];
const src = execSync('git rev-parse HEAD').toString().trim(), results = [];
const run = f => new Promise(r => { const t = Date.now(); let o = ''; const p = spawn('node', ['--test', f], {env: {...process.env, CHROMIUM_PATH: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'}}); p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); p.on('close', c => r({file: f, code: c, ms: Date.now() - t, pass: +(o.match(/# pass (\d+)/)?.[1] ?? -1), fail: +(o.match(/# fail (\d+)/)?.[1] ?? -1), todo: +(o.match(/# todo (\d+)/)?.[1] ?? 0)})); });
for (const {repeat, concurrency} of controlMatrix()) {
  const jobs = []; for (let i = 0; i < concurrency; i++) for (const f of files) jobs.push(run(f));
  const rs = await Promise.all(jobs); results.push({repeat, concurrency, runs: rs, semantic: digest(rs.map(r => [r.file, r.code, r.pass, r.fail]).sort())}); console.log(repeat, concurrency, rs.map(r => r.code).join(''));
}
fs.writeFileSync(out, JSON.stringify({source: src, cpus: os.cpus().length, mem: os.totalmem(), node: process.version, results}, null, 1));
