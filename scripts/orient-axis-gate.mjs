// OC4 owner decision 2026-12-01: L24 (documented 24 inputs), not L26; two original cases remain unverified. node scripts/orient-axis-gate.mjs freeze|run BASE_CHECKOUT CANDIDATE_CHECKOUT L_CASES_JSON OUT_DIR
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
import {read,write,fileSha,cleanHead,git,validatePolicy,compareDetailed,sha} from './lib/oc4-core.mjs';import {native} from './lib/oc4-native.mjs';
const [mode,base0,cand0,l0,out0]=process.argv.slice(2);if(!['freeze','run'].includes(mode)||!out0)throw Error('usage: freeze|run BASE CAND L_JSON OUT');
const [base,cand,l,out]=[base0,cand0,l0,out0].map(x=>path.resolve(x));const dir=path.join(cand,'docs/orient-completion-evidence/oc4');
if([base,cand].some(r=>out===r||out.startsWith(r+path.sep)))throw Error('OUTPUT_MUST_BE_EXTERNAL');
const qa=path.join(cand,'tests/fixtures/qa-cases.json'),hold=path.join(dir,'holdout.json'),pol=path.join(dir,'axis-policy.json');
const heads={base:cleanHead(base),candidate:cleanHead(cand)};if(!heads.base.startsWith('56b9c857'))throw Error('WRONG_BASE');
const cases0=read(qa).cases,L=read(l),H=read(hold),policy=validatePolicy(read(pol));if(cases0.length!==30||L.length!==24||H.length<8||H.length>11)throw Error('CASE_COUNTS');
const cases=[...cases0.map(c=>({...c,id:'qa/'+c.id})),...L.map(c=>({...c,id:'L/'+c.id,prefs:{...c.prefs,shape:'L'}})),...H.map(c=>({...c,id:'holdout/'+c.id}))];if(new Set(cases.map(c=>c.id)).size!==cases.length||cases.some(c=>!c.land||!c.text))throw Error('CASE_SCHEMA');
const input={heads,qa:fileSha(qa),L:fileSha(l),holdout:fileSha(hold),policy:fileSha(pol),cases:sha(JSON.stringify(cases)),config:{keep:3,spatial:true,matching:'native rank index; missing ranks block'}};
const lock=path.join(out,'freeze.json');if(mode==='freeze'){write(lock,input);console.log(input);process.exit(0);}if(JSON.stringify(read(lock))!==JSON.stringify(input))throw Error('FROZEN_INPUT_CHANGED');
const {compareAxes}=await import(pathToFileURL(path.join(cand,'scripts/lib/completion03.mjs')).href);const a=await native(base),b=await native(cand);const report=[];
for(const c of cases){const before=await a.run(c),after=await b.run(c),comparisons=[];for(let i=0;i<Math.max(1,before.designs.length,after.designs.length);i++)comparisons.push(compareDetailed(before.designs[i]?.axes||[],after.designs[i]?.axes||[],policy,compareAxes));const row={id:c.id,before,after,comparisons,status:comparisons.every(x=>['IMPROVED','UNCHANGED'].includes(x.gate.status))?'AXES_NON_REGRESSING':'REVIEW_REQUIRED'}; // Original-program validation remains a separate mandatory gate.
write(path.join(out,'cases',encodeURIComponent(c.id)+'.json'),row);report.push({id:c.id,status:row.status,issues:comparisons.flatMap(x=>x.gate.issues)});}
if(cleanHead(base)!==heads.base||cleanHead(cand)!==heads.candidate||fileSha(pol)!==input.policy||fileSha(hold)!==input.holdout||fileSha(l)!==input.L||fileSha(qa)!==input.qa)throw Error('SOURCE_CHANGED');write(path.join(out,'axis-result.json'),{input,report,axisEligible:report.every(r=>r.status==='AXES_NON_REGRESSING'),eligible:false,engineeringApproval:false});process.exitCode=2;
