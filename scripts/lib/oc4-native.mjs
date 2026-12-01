import path from 'node:path';import {pathToFileURL} from 'node:url';import {measure} from './oc4-core.mjs';
export async function native(root,{measureRoot=null,parityRoot=null}={}){
 const load=p=>import(pathToFileURL(path.join(root,p)).href);
 // قياس التهوية دالة على المستند وحده: تُطبَّق بأداة واحدة على الأساس والمرشّح كليهما، فلا يُنسب الفرق إلى اختلاف أداة القياس.
 const ventTool=measureRoot?await import(pathToFileURL(path.join(measureRoot,'dist/sharaa-v3/relations.mjs')).href):null;
 const [brief,villa,review,experience,digest,relations,quality]=await Promise.all(['dist/shara/brief-engine.mjs','dist/villa-layout.mjs','dist/design-review.mjs','dist/design-experience.mjs','dist/draw/digest.mjs','dist/sharaa-v3/relations.mjs','dist/sharaa-v3/design-quality.mjs'].map(load));
 async function parity(doc){
  try{
   // أداة القياس واحدة للأساس والمرشّح (parityRoot = نسخة الأساس مغطّاة بوحدات القياس نفسها)؛ فيُقاس مخرج كل منهما بالأداة ذاتها.
   const loadP=q=>import(pathToFileURL(path.join(parityRoot||root,q)).href);
   const [THREE,pr]=await Promise.all(['dist/vendor/three.module.js','dist/draw/parity-report.mjs'].map(loadP));
   const r=pr.parityReport(doc,{THREE,interior:true,source:'design'});
   // فئات قابلة للمقارنة على مخرجات الأساس: غرف، جدران، ارتفاعات جدران (وسوم الفتحات والأثاث غير موجودة في مجسم الأساس فلا يُقارَن بها)
   const COMPARABLE=['room','wall','wallHeight'],cmp=COMPARABLE.map(k=>r.classes[k]?.status),cmpValue=cmp.includes('FAIL')?0:cmp.includes('UNKNOWN')||cmp.some(x=>x==null)?null:1;
   if(parityRoot)return {value:cmpValue,evidence:{definition:'comparable-classes(room,wall,wallHeight) by one extractor over each side\'s own outputs',overall:r.overall,classes:Object.fromEntries(COMPARABLE.map(k=>[k,{status:r.classes[k]?.status,errors:(r.classes[k]?.errors||[]).slice(0,10)}]))}};
   const all=[...Object.values(r.classes),r.manifest,r.independence],fail=all.some(c=>c.status==='FAIL'),unknown=all.some(c=>c.status==='UNKNOWN');
   // 1 = every evaluated class (room, wall, wall height, opening, opening height, stair, fixture) matched and the manifest/independence checks passed; 0 = a discrepancy; null = a class could not be evaluated. notEvaluated lists what stays outside the scope.
   return {value:cmpValue,evidence:{definition:'comparable-classes(room,wall,wallHeight) by one extractor over each side\'s own outputs',fullValue:fail?0:unknown?null:1,overall:r.overall,classes:Object.fromEntries(Object.entries(r.classes).map(([k,v])=>[k,{status:v.status,errors:(v.errors||[]).slice(0,10)}])),manifest:r.manifest.status,independence:r.independence.status,declaredDropped:r.declaredDropped,notEvaluated:r.notEvaluated,scope:'declared scope only; see notEvaluated'}};
  }catch(error){return {value:null,evidence:{error:String(error)}};}
 }
 async function run(c){
  villa.clearVillaPools();const b=brief.buildBrief(c.text,{land:c.land});const requirements={...b.requirements,prefs:{...b.requirements.prefs,...(c.prefs||{})},tweaks:{...b.requirements.tweaks,spatial:true}};
  let result;try{result=(c.land.floors===2?villa.generateVillaTwoFloors:villa.generateVillaDesigns)({land:c.land,counts:b.counts,requirements,keep:3});}catch(e){return {id:c.id,error:{code:e.code||'IMPLEMENTATION_ERROR',message:e.message},designs:[]};}
  const designs=[];for(const d of result.designs){try{
   const doc=d.doc,profile=experience.architecturalExperience(doc),m=digest.analyzeDoc(doc),rel=relations.analyzeDesign(doc),critic=quality.architecturalCritic(doc),rv=review.reviewDesign(doc,{land:c.land,requirements,entry:c.land.entries[0]});
   const mandatory=rv.findings.filter(f=>f.severity==='mandatory').map(f=>({id:f.id,state:f.state}));
   const a=id=>profile.axes.find(x=>x.id===id),rooms=m.levels.flatMap(l=>l.rooms),usable=rooms.filter(r=>!r.unlabelled&&['bedroom','master','living','majlis','dining','kitchen','bath','wc','maid','driver','office'].includes(r.type));
   const hab=rel.rooms.filter(r=>['bedroom','master','living','majlis','dining'].includes(r.type)),windowless=hab.filter(r=>!rel.windows.some(w=>w.room===r.id));
   const p=await parity(doc),vent=(ventTool||relations).ventilationPossibility(rel),fit=critic.functionalUsability?.fields?.furnitureFit;
   const axes=[measure('service-route','m',a('service-route')?.value,a('service-route')?.evidence),measure('guest-privacy','count',a('guest-privacy')?.value,a('guest-privacy')?.evidence),measure('useful-net','m2',usable.length&&usable.every(r=>Number.isFinite(r.area))?usable.reduce((s,r)=>s+r.area,0):null,usable.map(r=>({id:r.id,type:r.type,area:r.area}))),measure('furnishing','percent',fit?.verified?a('furnishing')?.value:null,{fit:fit??null,profile:a('furnishing')??null}),measure('windowless-habitable','count',hab.length?windowless.length:null,{rooms:hab.map(r=>r.id),windowless:windowless.map(r=>r.id),scope:'exterior window presence only, not daylight simulation'}),measure('ventilation','verified',vent.unknown?null:vent.share,{vent,environmental:quality.environmentalPerformance(rel)}),measure('output-parity','verified',p.value,p.evidence)];
   designs.push({pattern:d.pat??null,geometryId:profile.geometryId,mandatory,originalValidation:'REVIEW_REQUIRED',axes,doc});
  }catch(e){designs.push({error:String(e),axes:[]});}}
  let diversity;try{diversity=quality.diversityReport(result.designs.map(d=>d.doc));}catch{}
  const dm=measure('semantic-diversity','ratio',diversity?.pairs?.length?Math.min(...diversity.pairs.map(p=>p.distance)):null,diversity??null);
  for(const d of designs)d.axes.push(dm);
  return {id:c.id,designs,search:result.search??null};
 }
 return {run};
}
