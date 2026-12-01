// Owner rules reconciled: (1) 845abfb9 — the automatic fit search never relaxes what the client asked for;
// (2) "always design, then explain" — a design IS produced, as an isolated proposal that is never installed without the client's approval.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {approvalSignature,readApprovals} from '../dist/narrow-search.mjs';
import {generateInitialDesign} from '../dist/home-flow.mjs';
import {buildBrief} from '../dist/shara/brief-engine.mjs';
import {checkDoc} from '../dist/villa-layout.mjs';
import {errorData} from '../dist/design-worker.mjs';
const fx=JSON.parse(fs.readFileSync('tests/fixtures/qa-cases.json','utf8'));
const caseOf=id=>{const c=fx.cases.find(x=>x.id===id),b=buildBrief(c.text,{land:c.land});return {land:c.land,counts:b.counts,requirements:b.requirements,idea:c.text,rooms:[]};};
const refused=async a=>{try{await generateInitialDesign(structuredClone(a));}catch(e){return e;}return null;};
const ID='n10x22-f1-b2';
test('proposal: the default path refuses to relax what was asked, and the refusal carries a not-installed proposal with numbers',async()=>{
 const a=caseOf(ID),e=await refused(a);
 assert.equal(e?.code,'FIT_IMPOSSIBLE');assert.ok(e.proposal,'a design was produced as a proposal');
 assert.equal(e.proposal.state,'PROPOSAL_NOT_INSTALLED');assert.equal(e.proposal.signature,approvalSignature(a.land,a.counts));
 assert.ok(e.proposal.relaxedAsked.length>0,'it says exactly which asked items it relaxes');
 assert.ok(checkDoc(e.proposal.design.doc).ok,'the proposal design is a real, valid design');
 assert.ok(e.proposal.statement.items.length>0&&e.proposal.statement.items.every(i=>typeof i.why==='string'));
 assert.equal(e.proposal.fit.proposalApproved,undefined,'a proposal is never marked approved');
});
test('proposal: it crosses to the page without the heavy design, with everything needed to decide',async()=>{
 const e=await refused(caseOf(ID)),d=errorData(e);
 assert.equal(d.code,'FIT_IMPOSSIBLE');assert.ok(d.proposal&&!('design' in d.proposal)&&!('fit' in d.proposal));
 assert.deepEqual(d.proposal.relaxedAsked,e.proposal.relaxedAsked);assert.equal(d.proposal.signature,e.proposal.signature);
 assert.doesNotThrow(()=>JSON.stringify(d));assert.equal(errorData(Error('x')).proposal,null);
});
test('proposal: only the exact approval installs it; a stale or malformed approval installs nothing',async()=>{
 const a=caseOf(ID),e=await refused(a),sig=e.proposal.signature;
 const ok=await generateInitialDesign({...structuredClone(a),approvedRelaxations:{proposal:true,signature:sig}});
 assert.equal(ok.fit.proposalApproved,true);assert.ok(checkDoc(ok.doc).ok);assert.deepEqual(ok.fit.applied.filter(x=>x.asked).map(x=>x.label).sort(),[...e.proposal.relaxedAsked].sort(),'what was approved is what is installed');
 await assert.rejects(()=>generateInitialDesign({...structuredClone(a),approvedRelaxations:{proposal:true,signature:'stale'}}),{code:'APPROVAL_STALE'});
 await assert.rejects(()=>generateInitialDesign({...structuredClone(a),land:{...a.land,width:a.land.width+.5},approvedRelaxations:{proposal:true,signature:sig}}),{code:'APPROVAL_STALE'},'another land');
 await assert.rejects(()=>generateInitialDesign({...structuredClone(a),approvedRelaxations:{proposal:'yes',signature:sig}}),{code:'INVALID_APPROVAL'});
 await assert.rejects(()=>generateInitialDesign({...structuredClone(a),approvedRelaxations:{proposal:true,hall:3,signature:sig}}),{code:'INVALID_APPROVAL'},'two relaxations are never silently combined');
 const again=await refused(a);assert.equal(again?.code,'FIT_IMPOSSIBLE','approval is per request; the default path is unchanged afterwards');
});
test('proposal: a land that fits is untouched — no proposal, no ladder, no approval needed',async()=>{
 const a=caseOf('r20x30-f1-b4m'),o=await generateInitialDesign(structuredClone(a));
 assert.ok(checkDoc(o.doc).ok);assert.equal(o.fit,undefined);
 assert.deepEqual(readApprovals({proposal:true,signature:approvalSignature(a.land,a.counts)},a),{proposal:true});
});

test('proposal: the open narrow cases never end in a silent reduction — each is refused with a proposal that names exactly what it relaxes',{timeout:600000},async()=>{
 for(const id of ['n12.5x25-f1-b3','x12.5x25-f1-b6j','x15x25-f1-b6jmp']){
  const a=caseOf(id),e=await refused(a);
  assert.equal(e?.code,'FIT_IMPOSSIBLE',id+': the default path does not deliver a reduced design');assert.ok(e.proposal?.relaxedAsked.length>0||e.proposal?.floorsChanged,id+': the proposal names what it relaxes');
  const ok=await generateInitialDesign({...structuredClone(a),approvedRelaxations:{proposal:true,signature:e.proposal.signature}});
  assert.ok(checkDoc(ok.doc).ok,id);assert.equal(ok.fit.proposalApproved,true,id);
 }
});
