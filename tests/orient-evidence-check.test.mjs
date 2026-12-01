import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {checkEvidence} from '../scripts/lib/evidence-check.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'evidence-'));
const put=(name,text)=>{fs.mkdirSync(path.dirname(path.join(root,name)),{recursive:true});fs.writeFileSync(path.join(root,name),text);};
put('ev/report.json',JSON.stringify({status:'MATCHED',classes:{room:'MATCHED'}}));put('ev/tiny.txt','x');put('ev/bad.json','{not json,,,,,,,,,,,,,,,,,,,,,,,,');put('ev/empty.json','{}   ');put('ev/note.md','# note\nthis file has real content in it');put('tests/a.test.mjs','// test file placeholder content here');
const codes=r=>r.problems.map(p=>p.split(':')[0]);
test('placeholders, free text and missing files are rejected, whatever the run says',()=>{
 for(const e of ['x','TODO','n/a','-','','  ']){const r=checkEvidence({id:'i',evidence:[e]},{root});assert.equal(r.status,'REJECTED');}
 assert.deepEqual(codes(checkEvidence({id:'i',evidence:['ev/none.json']},{root})),['MISSING']);
 assert.deepEqual(codes(checkEvidence({id:'i',evidence:['ev/tiny.txt']},{root})),['TOO_SMALL']);
 assert.deepEqual(codes(checkEvidence({id:'i',evidence:['ev/bad.json']},{root})),['INVALID_JSON']);
 assert.deepEqual(codes(checkEvidence({id:'i',evidence:['ev/empty.json']},{root,minBytes:2})),['EMPTY_JSON']);
 assert.deepEqual(codes(checkEvidence({id:'i',evidence:['../outside.json']},{root})),['OUTSIDE_ROOT']);
 assert.deepEqual(codes(checkEvidence({id:'i',evidence:[42]},{root})),['PLACEHOLDER']);
 assert.deepEqual(codes(checkEvidence({id:'i'},{root})),['NO_EVIDENCE']);assert.deepEqual(codes(checkEvidence({evidence:['ev/note.md']},{root})),['NO_ID']);
});
test('a real file is accepted only as evidence; a test counts only if it is in the passing run',()=>{
 const item={id:'i',evidence:['ev/report.json','ev/note.md'],tests:['tests/a.test.mjs']};
 assert.equal(checkEvidence(item,{root}).status,'UNVERIFIED_RUN','without a run summary nothing is called accepted');
 assert.equal(checkEvidence(item,{root,passedTests:new Set(['tests/a.test.mjs'])}).status,'ACCEPTED');
 assert.deepEqual(codes(checkEvidence(item,{root,passedTests:new Set()})),['TEST_NOT_IN_PASSING_RUN']);
 assert.deepEqual(codes(checkEvidence({id:'i',evidence:['ev/note.md'],tests:['tests/none.test.mjs']},{root})),['TEST_MISSING']);
});
