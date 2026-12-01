// Replays an edit sequence on the REAL geometry session and checks invariants against an independent shadow history.
// The shadow stacks are built here from the digests the session returned, never read back from the session's own stacks.
// Hooks (all optional): reopen(model) -> model (save/decode), outputs(model) -> {ok, detail} (CAD/2D/3D agreement).
import {createHash} from 'node:crypto';
import {createGeometrySession} from '../../dist/geometry-session.mjs';
import {validateModel} from '../../dist/planner.mjs';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const modelDigest=model=>{const {geometryRevision,...rest}=structuredClone(model);return createHash('sha256').update(JSON.stringify(canonical(rest))).digest('hex').slice(0,16);};
/** steps: {op:'edit',command:(state)=>cmd,confirm?:bool} | {op:'undo'|'redo'|'cancel'} | {op:'stale-commit'} | {op:'detach-check'} */
export function replayGeometrySequence(initialModel,steps,{landSurvey=null,reopen=null,outputs=null,sessionFactory=createGeometrySession}={}){
  const session=sessionFactory(initialModel,{landSurvey}),trace=[],violations=[];
  const shadow={undo:[],redo:[]},signatures=new Map();let lastRevision=session.getState().revision,lastSignature=null;
  const note=(i,code,detail)=>violations.push({step:i,code,detail});
  if(outputs){try{const r=outputs(structuredClone(initialModel));if(r.signature){signatures.set(modelDigest(initialModel),r.signature);lastSignature=r.signature;}}catch{/* reported per step */}}
  const record=(i,op,before,after,step={})=>{
   const row={step:i,op,revision:after.revision,digest:modelDigest(after.model),undoDepth:after.undoDepth,redoDepth:after.redoDepth};
   if(after.revision<lastRevision)note(i,'REVISION_DECREASED',`${lastRevision}->${after.revision}`);
   if(['edit','undo','redo'].includes(op)&&after.revision<=before.revision)note(i,'REVISION_NOT_ADVANCED',op);
   lastRevision=Math.max(lastRevision,after.revision);
   const errors=validateModel(after.model);if(errors.length)note(i,'MODEL_INVALID',errors.slice(0,3).join(' | '));
   if(after.pending)note(i,'PENDING_LEFT_OPEN',op);
   if(reopen){try{const back=reopen(structuredClone(after.model));if(modelDigest(back)!==row.digest)note(i,'REOPEN_DIFFERS',`${row.digest} vs ${modelDigest(back)}`);row.reopened=true;}catch(e){note(i,'REOPEN_FAILED',e.code||e.message);}}
   if(outputs){try{const r=outputs(structuredClone(after.model));row.outputs=r.ok?'AGREE':'DISAGREE';if(!r.ok)note(i,'OUTPUTS_DISAGREE',r.detail);
    if(r.signature){row.outputSignature=r.signature;
     if(signatures.has(row.digest)&&signatures.get(row.digest)!==r.signature)note(i,'OUTPUT_SIGNATURE_UNSTABLE','same model produced different output geometry');
     signatures.set(row.digest,r.signature);
     if(step.affectsRooms&&lastSignature!==null&&lastSignature===r.signature)note(i,'OUTPUT_NOT_UPDATED','model room geometry changed but emitted CAD rooms did not');
     lastSignature=r.signature;}}catch(e){note(i,'OUTPUTS_FAILED',e.code||e.message);}}
   trace.push(row);
  };
  steps.forEach((step,i)=>{
   const before=session.getState(),beforeDigest=modelDigest(before.model);
   try{
    if(step.op==='edit'){
     const preview=session.preview(step.command(before));
     const after=session.commit({previewId:preview.previewId,confirmProgramChange:step.confirm===true});
     const afterDigest=modelDigest(after.model);
     if(afterDigest===beforeDigest)note(i,'EDIT_NO_CHANGE','commit did not change geometry');
     shadow.undo.push(beforeDigest);shadow.redo.length=0;
     if(after.undoDepth!==shadow.undo.length&&shadow.undo.length<=50)note(i,'UNDO_DEPTH_MISMATCH',`${after.undoDepth} vs ${shadow.undo.length}`);
     if(after.redoDepth!==0)note(i,'REDO_NOT_CLEARED',String(after.redoDepth));
     record(i,'edit',before,after,step);
    }else if(step.op==='undo'){
     const after=session.undo(),expected=shadow.undo.pop();
     if(expected===undefined){if(modelDigest(after.model)!==beforeDigest)note(i,'EMPTY_UNDO_CHANGED_MODEL','');}
     else{shadow.redo.push(beforeDigest);if(modelDigest(after.model)!==expected)note(i,'UNDO_DIGEST_MISMATCH',`${modelDigest(after.model)} vs ${expected}`);}
     if(expected!==undefined)record(i,'undo',before,after);else trace.push({step:i,op:'undo',noop:true,digest:beforeDigest,revision:after.revision});
    }else if(step.op==='redo'){
     const after=session.redo(),expected=shadow.redo.pop();
     if(expected===undefined){if(modelDigest(after.model)!==beforeDigest)note(i,'EMPTY_REDO_CHANGED_MODEL','');}
     else{shadow.undo.push(beforeDigest);if(modelDigest(after.model)!==expected)note(i,'REDO_DIGEST_MISMATCH',`${modelDigest(after.model)} vs ${expected}`);}
     if(expected!==undefined)record(i,'redo',before,after);else trace.push({step:i,op:'redo',noop:true,digest:beforeDigest,revision:after.revision});
    }else if(step.op==='cancel'){
     session.preview(step.command(before));const after=session.cancel();
     if(modelDigest(after.model)!==beforeDigest||after.pending)note(i,'CANCEL_CHANGED_STATE','');
     trace.push({step:i,op:'cancel',digest:modelDigest(after.model),revision:after.revision});
    }else if(step.op==='stale-commit'){
     const preview=session.preview(step.command(before));session.cancel();
     let rejected=false;try{session.commit({previewId:preview.previewId,confirmProgramChange:true});}catch(e){rejected=e.code==='STALE_PREVIEW';}
     if(!rejected)note(i,'STALE_COMMIT_ACCEPTED','');
     if(modelDigest(session.getState().model)!==beforeDigest)note(i,'STALE_COMMIT_CHANGED_MODEL','');
     trace.push({step:i,op:'stale-commit',rejected});
    }else if(step.op==='detach-check'){
     const state=session.getState();state.model.rooms[0].name='MUTATED-BY-CALLER';state.model.walls.length=0;
     const again=session.getState();if(modelDigest(again.model)!==beforeDigest)note(i,'SNAPSHOT_NOT_DETACHED','');
     trace.push({step:i,op:'detach-check'});
    }else throw Error('UNKNOWN_STEP');
   }catch(e){
    if(step.expectError&&e.code===step.expectError){trace.push({step:i,op:step.op,rejectedWith:e.code});if(modelDigest(session.getState().model)!==beforeDigest)note(i,'REJECTED_BUT_CHANGED','');}
    else note(i,'STEP_THREW',`${e.code||''} ${String(e.message).slice(0,120)}`);
   }
  });
  return {status:violations.length?'VIOLATIONS':'VERIFIED',steps:steps.length,trace,violations,finalDigest:modelDigest(session.getState().model),finalRevision:session.getState().revision};
}
