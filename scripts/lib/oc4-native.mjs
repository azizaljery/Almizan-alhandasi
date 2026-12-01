import path from 'node:path';import {pathToFileURL} from 'node:url';import {measure} from './oc4-core.mjs';
export async function native(root){
 const load=p=>import(pathToFileURL(path.join(root,p)).href);
 const [brief,villa,review,experience,digest,relations,quality]=await Promise.all(['dist/shara/brief-engine.mjs','dist/villa-layout.mjs','dist/design-review.mjs','dist/design-experience.mjs','dist/draw/digest.mjs','dist/sharaa-v3/relations.mjs','dist/sharaa-v3/design-quality.mjs'].map(load));
 async function parity(doc){
  let built;try{
   const [THREE,ps,dx,scene,r,e]=await Promise.all(['dist/vendor/three.module.js','dist/draw/plan-sheet.mjs','dist/draw/dxf-pro.mjs','dist/draw/scene3d.mjs','dist/draw/output-parity.mjs','dist/draw/output-elements.mjs'].map(load));
   built=scene.buildBuildingScene(doc,THREE,{textures:false,interior:true});
   const sheets=doc.levels.map(l=>({id:l.id,svg:ps.planSheet(doc,{levelId:l.id}).svg,dxf:dx.planDxf(doc,{levelId:l.id}).text}));
   const extract=(d,s,t)=>({CAD:sheets.flatMap(l=>d(l.dxf,l.id)),SVG:sheets.flatMap(l=>s(l.svg).map(x=>({...x,level:l.id}))),rendered:t(built.group)});
   const rooms=extract(r.roomsFromDxf,r.roomsFromSvg,r.roomsFromScene),walls=extract(e.wallsFromDxf,e.wallsFromSvg,e.wallsFromScene),openings=extract(e.openingsFromDxf,e.openingsFromSvg,e.openingsFromScene),stairs=extract(e.stairsFromDxf,e.stairsFromSvg,e.stairsFromScene);
   const boxes=new Map(walls.CAD.map(w=>[w.level+':'+w.id,w.box]));
   const hostAngle=(id,level)=>boxes.get(level+':'+doc.openings.find(o=>o.id===id&&o.level===level)?.wall)?.angle;
   const results={rooms:r.compareRoomOutputs(rooms),walls:e.compareWallOutputs(walls),openings:e.compareOpeningOutputs(openings,{hostAngle})};
   if(doc.stairs.length)results.stairs=e.compareRingOutputs(stairs,{kind:'stair'});
   const fail=Object.values(results).some(x=>x.status==='FAIL');
   // Complete parity includes vertical geometry and fixtures; these are not certified by this extraction alone.
   return {value:fail?0:null,evidence:{results,scope:'room boundaries, walls, openings, stair outlines; full vertical/fixture parity not certified'}};
  }catch(error){return {value:null,evidence:{error:String(error)}};}finally{built?.dispose();}
 }
 async function run(c){
  villa.clearVillaPools();const b=brief.buildBrief(c.text,{land:c.land});const requirements={...b.requirements,prefs:{...b.requirements.prefs,...(c.prefs||{})},tweaks:{...b.requirements.tweaks,spatial:true}};
  let result;try{result=(c.land.floors===2?villa.generateVillaTwoFloors:villa.generateVillaDesigns)({land:c.land,counts:b.counts,requirements,keep:3});}catch(e){return {id:c.id,error:{code:e.code||'IMPLEMENTATION_ERROR',message:e.message},designs:[]};}
  const designs=[];for(const d of result.designs){try{
   const doc=d.doc,profile=experience.architecturalExperience(doc),m=digest.analyzeDoc(doc),rel=relations.analyzeDesign(doc),critic=quality.architecturalCritic(doc),rv=review.reviewDesign(doc,{land:c.land,requirements,entry:c.land.entries[0]});
   const mandatory=rv.findings.filter(f=>f.severity==='mandatory').map(f=>({id:f.id,state:f.state}));
   const a=id=>profile.axes.find(x=>x.id===id),rooms=m.levels.flatMap(l=>l.rooms),usable=rooms.filter(r=>!r.unlabelled&&['bedroom','master','living','majlis','dining','kitchen','bath','wc','maid','driver','office'].includes(r.type));
   const hab=rel.rooms.filter(r=>['bedroom','master','living','majlis','dining'].includes(r.type)),windowless=hab.filter(r=>!rel.windows.some(w=>w.room===r.id));
   const p=await parity(doc),fit=critic.functionalUsability?.fields?.furnitureFit;
   const axes=[measure('service-route','m',a('service-route')?.value,a('service-route')?.evidence),measure('guest-privacy','count',a('guest-privacy')?.value,a('guest-privacy')?.evidence),measure('useful-net','m2',usable.length&&usable.every(r=>Number.isFinite(r.area))?usable.reduce((s,r)=>s+r.area,0):null,usable.map(r=>({id:r.id,type:r.type,area:r.area}))),measure('furnishing','percent',fit?.verified?a('furnishing')?.value:null,{fit:fit??null,profile:a('furnishing')??null}),measure('windowless-habitable','count',hab.length?windowless.length:null,{rooms:hab.map(r=>r.id),windowless:windowless.map(r=>r.id),scope:'exterior window presence only, not daylight simulation'}),measure('ventilation','verified',null,quality.environmentalPerformance(rel)),measure('output-parity','verified',p.value,p.evidence)];
   designs.push({pattern:d.pat??null,geometryId:profile.geometryId,mandatory,originalValidation:'REVIEW_REQUIRED',axes,doc});
  }catch(e){designs.push({error:String(e),axes:[]});}}
  let diversity;try{diversity=quality.diversityReport(result.designs.map(d=>d.doc));}catch{}
  const dm=measure('semantic-diversity','ratio',diversity?.pairs?.length?Math.min(...diversity.pairs.map(p=>p.distance)):null,diversity??null);
  for(const d of designs)d.axes.push(dm);
  return {id:c.id,designs,search:result.search??null};
 }
 return {run};
}
