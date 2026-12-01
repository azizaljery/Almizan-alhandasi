// Output navigation takes one optional still. Supersampled photos remain an
// explicit action; a slow optional image must not hold the project outputs.
// onTiming (optional) receives {view,status,elapsedMs,timeoutMs}: a measurement of the real wait, never a result field,
// so the returned shape is unchanged. A main-thread render that blocks cannot be preempted by this deadline: the timer
// only fires once the thread is free, which is why elapsedMs can exceed timeoutMs (recorded, not hidden).
export async function captureForOutputs({viewer,frame,exterior=false,timeoutMs=8000,onTiming,now=()=>globalThis.performance?.now?.()??Date.now()}) {
 if(!Number.isFinite(timeoutMs)||timeoutMs<=0)throw Error('INVALID_CAPTURE_DEADLINE');
 const started=now();
 let timer;
 const deadline=new Promise(resolve=>{timer=setTimeout(()=>resolve({status:'timeout',blob:null}),timeoutMs);});
 const shot=Promise.resolve().then(async()=>{
  if(exterior&&frame?.contentWindow?.__facadeHQ){
   const result=await frame.contentWindow.__facadeHQ({scale:1,samples:1});
   return result?.blob?{status:'captured',blob:result.blob,view:'facade'}:{status:'unavailable',blob:null};
  }
  if(viewer?.built){const blob=await viewer.capturePNG(1);return blob?{status:'captured',blob,view:'model'}:{status:'unavailable',blob:null};}
  return {status:'unavailable',blob:null};
 }).catch(()=>({status:'unavailable',blob:null}));
 try{
  const result=await Promise.race([shot,deadline]);
  if(typeof onTiming==='function'){try{onTiming({view:result.view||null,status:result.status,elapsedMs:now()-started,timeoutMs});}catch{/* a recorder must never change the result */}}
  return result;
 }finally{clearTimeout(timer);}
}
