// Output navigation takes one optional still. Supersampled photos remain an
// explicit action; a slow optional image must not hold the project outputs.
export async function captureForOutputs({viewer,frame,exterior=false,timeoutMs=8000}) {
 if(!Number.isFinite(timeoutMs)||timeoutMs<=0)throw Error('INVALID_CAPTURE_DEADLINE');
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
 try{return await Promise.race([shot,deadline]);}finally{clearTimeout(timer);}
}
