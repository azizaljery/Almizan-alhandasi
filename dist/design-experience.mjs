// Orient V0.4: measured architectural comparisons using the native polygon,
// door-route and furniture evaluators. No composite luxury score or score weights.
import {analyzeDoc} from './draw/digest.mjs';
import {analyzeDesign} from './sharaa-v3/relations.mjs';
import {furnitureFit} from './sharaa-v3/design-quality.mjs';
import {evaluateSaudiQuality,SAUDI_TARGETS} from './architect/saudi-quality.mjs';
import {rankPreferenceCandidates} from './preference-evidence.mjs';
import {refinementGeometry} from './aziz-spatial/revision.mjs';
import {pointInPolygon} from './draw/geom.mjs';

export function architecturalExperience(doc) {
 const model=analyzeDoc(doc),relations=analyzeDesign(doc),quality=evaluateSaudiQuality(doc,{}, {model});
 const furnishing=furnitureFit(doc,relations),halls=quality.checks.filter(c=>c.id.startsWith('hall:'));
 const rectangular=halls.length>0&&halls.every(c=>c.evidence.shape==='rectangle');
 const width=rectangular?Math.min(...halls.map(c=>c.evidence.width)):null;
 const aspect=rectangular?Math.max(...halls.map(c=>c.evidence.aspect)):null;
 const service=quality.checks.find(c=>c.id==='kitchen-dining');
 const route=service?.evidence?.route?.metres;
 const roles={bedroom:/^bed/,master:/^bed/,living:/sofa|chair/,majlis:/sofa|chair/,dining:/table/};
 const rooms=model.levels.flatMap(l=>l.rooms.filter(r=>Object.hasOwn(roles,r.type)));
 const furnished=rooms.filter(r=>r.shape==='rectangle'&&!furnishing.some(f=>f.room===r.id&&f.status==='REVIEW_REQUIRED')&&
  (doc.fixtures||[]).some(f=>f.level===r.levelId&&roles[r.type].test(f.kind)&&pointInPolygon({x:f.x,y:f.y},r.net))).length;
 const furnishingPercent=rooms.length&&rooms.every(r=>r.shape==='rectangle')?100*furnished/rooms.length:null;
 const guestPrivateLinks=relations.doors.filter(d=>{
  const types=d.rooms.map(id=>relations.byId.get(id)?.type);
  return types.includes('majlis')&&types.some(type=>['bedroom','master'].includes(type));
 }).length;
 const living=relations.rooms.filter(r=>r.type==='living');
 const glass=relations.windows.filter(w=>living.some(r=>r.id===w.room)).reduce((sum,w)=>sum+w.widthM*w.heightM,0);
 const measure=(id,label,value,unit,objective,direction,evidence)=>({id,label,value:Number.isFinite(value)?value:null,unit,
  objective:Number.isFinite(objective)?objective:null,direction,evidence,geometryId:refinementGeometry(doc)});
 const axes=[
  measure('hall-width','عرض الصالة',width,'م',width===null?null:Math.max(0,SAUDI_TARGETS.hallWidth-width),'minimize',halls),
  measure('hall-aspect','استطالة الصالة',aspect,':1',aspect===null?null:Math.max(0,aspect-SAUDI_TARGETS.hallAspect),'minimize',halls),
  measure('service-route','مسار خدمة الطعام',route,'م',route,'minimize',service?[service]:[]),
  measure('furnishing','فراغات بأثاث وظيفي صالح',furnishingPercent,'٪',furnishingPercent,'maximize',[{rooms:rooms.map(r=>r.id),furnished,findings:furnishing}]),
  measure('guest-privacy','أبواب ضيوف مباشرة إلى النوم',guestPrivateLinks,'',guestPrivateLinks,'minimize',relations.doors.map(d=>({id:d.id,rooms:d.rooms}))),
  measure('living-glass','زجاج الصالات إلى الخارج',living.length?glass:null,'م²',null,null,relations.windows),
 ];
 return {geometryId:refinementGeometry(doc),axes,engineeringApproval:false,affectsMizanScore:false,
  limitations:['قياسات هندسية للمقارنة؛ لا تحاكي الإضاءة أو الخصوصية البصرية أو الحركة الكاملة حول الأثاث.',
   'مقاييس الصالة تستخدم أهداف الجودة القائمة؛ الزجاج ليس محور تفوق تلقائيًا.']};
}

export function compareArchitecturalExperience(documents,current=0) {
 const profiles=documents.map(architecturalExperience);
 const entries=profiles.map((profile,index)=>({candidateId:String(index),evaluations:profile.axes.filter(axis=>axis.direction).map(axis=>({
  id:axis.id,status:axis.objective===null?'NOT_EVALUATED':'ESTIMATE',objective:axis.objective,direction:axis.direction,
  data:{geometryId:profile.geometryId,evidence:axis.evidence},weight:1}))}));
 const result=rankPreferenceCandidates(entries,String(current));
 return {profiles,pareto:result.paretoFrontCandidateIds.map(Number),comparisons:result.comparisons,
  selectedIndex:current,engineeringApproval:false};
}
