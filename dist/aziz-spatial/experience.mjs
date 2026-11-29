// Observable spatial experience, independent of cost, style, land value or total area.
import {analyzeDesign} from '../sharaa-v3/relations.mjs';
import {evidenceFromDesign} from '../sharaa-v3/design-quality.mjs';
export function spatialExperience(doc){
  const model=analyzeDesign(doc), evidence=evidenceFromDesign(model);
  const ground=model.rooms.filter(r=>r.level===doc.levels[0].id && r.labeled);
  const living=ground.find(r=>r.type==='living');
  const foyer=ground.find(r=>r.type==='entrance');
  const circulation=ground.filter(r=>['corridor','entrance'].includes(r.type)).reduce((a,r)=>a+r.area,0);
  const area=ground.filter(r=>r.type!=='courtyard').reduce((a,r)=>a+r.area,0);
  const reception=ground.filter(r=>r.type==='majlis').map(r=>{
    const doors=model.doors.filter(d=>d.rooms.includes(r.id));
    return {id:r.id,exteriorDoors:doors.filter(d=>d.exterior).map(d=>d.id),
      opensOntoBedrooms:doors.some(d=>d.rooms.some(id=>['bedroom','master'].includes(model.byId.get(id)?.type)))};
  });
  const glazing=living?model.windows.filter(w=>w.room===living.id).reduce((s,w)=>s+w.widthM*w.heightM,0):null;
  const hall=evidence.rooms.find(r=>r.id===living?.id);
  const hallRatio=hall?.rectangular?Math.max(hall.clearWidthM,hall.clearDepthM)/Math.min(hall.clearWidthM,hall.clearDepthM):null;
  const note=[];
  if(Number.isFinite(hallRatio))note.push('أبعاد الصالة الصافية '+hall.clearWidthM+' × '+hall.clearDepthM+' م');
  if(evidence.paths.kitchenDining?.verified)note.push('مسار تقديم الطعام '+evidence.paths.kitchenDining.lengthM+' م');
  if(area)note.push('المداخل والممرات '+Math.round(100*circulation/area)+'٪ من صافي الأرضي المسقوف');
  return {foyerArea:foyer?.area??null,hallRatio,livingGlassM2:glazing,paths:evidence.paths,reception,
    circulationShare:area?circulation/area:null,note:note.join('، '),views:'unverified',daylightSimulation:'unverified'};
}
