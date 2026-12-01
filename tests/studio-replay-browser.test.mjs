import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
const chromeCandidates=[process.env.CHROME,process.env.CHROMIUM_PATH,'/opt/pw-browsers/chromium-1243/chrome-linux64/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean);
test('studio edit, save, reopen and 3D update agree on one committed revision at desktop, tablet and phone',{timeout:420000},async t=>{
 try{await import('playwright');}catch(e){if(process.env.MIZAN_REQUIRE_BROWSER_TESTS)throw e;return t.skip('Playwright unavailable');}
 const chrome=chromeCandidates.find(p=>fs.existsSync(p));
 if(!chrome){if(process.env.MIZAN_REQUIRE_BROWSER_TESTS)assert.fail('no Chromium found');return t.skip('Chromium unavailable');}
 const out=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'studio-replay-')),'result.json');
 let failure=null;
 try{await run('node',['scripts/studio-replay-browser.mjs','--out',out],{env:{...process.env,CHROME:chrome},timeout:400000,maxBuffer:8*1024*1024});}catch(e){failure=e;}
 const result=JSON.parse(fs.readFileSync(out,'utf8'));
 assert.deepEqual(result.results.map(r=>r.profile),['desktop','tablet','phone']);
 for(const r of result.results)assert.equal(r.status,'PASS',`${r.profile}: failed at ${r.failedAt}: ${r.error}`);
 assert.equal(result.overall,'PASS');assert.equal(failure,null);
});
