// Owner rule: «يُصمَّم دائمًا، ثم بيان صادق» together with 845abfb9: the automatic search never relaxes what the client asked for.
// A programme that does not fit therefore reaches the client as an isolated proposal (FIT_IMPOSSIBLE + err.proposal) and is installed only
// after the client approves exactly that proposal. Tests that check the designed result and its honest statement follow the same two steps.
import {generateInitialDesign} from '../../dist/home-flow.mjs';
export async function designWithApproval(args){
 try{
  const out=await generateInitialDesign(args);
  const asked=(out.fit?.applied||[]).filter(x=>x.asked);
  if(asked.length)throw Error('relaxed what the client asked for without approval: '+asked.map(x=>x.label).join('، '));
  return Object.assign(out,{approvedByClient:false});
 }catch(e){
  if(e.code!=='FIT_IMPOSSIBLE'||!e.proposal)throw e;
  const out=await generateInitialDesign({...args,approvedRelaxations:{proposal:true,signature:e.proposal.signature}});
  if(!out.fit?.proposalApproved)throw Error('the approved proposal was not marked approved');
  return Object.assign(out,{approvedByClient:true,proposal:{relaxedAsked:e.proposal.relaxedAsked,floorsChanged:e.proposal.floorsChanged}});
 }
}
