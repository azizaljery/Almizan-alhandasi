// Native, known-direction sensor calibration. This is not a luxury grade,
// training corpus or alteration of the Mizan Score weights.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createDoc,applyCommand,serialize} from '../dist/draw/doc.mjs';
import {sampleVilla} from '../dist/draw/samples.mjs';
import {analyzeDesign} from '../dist/sharaa-v3/relations.mjs';
import {architecturalExperience} from '../dist/design-experience.mjs';
import {planSheet} from '../dist/draw/plan-sheet.mjs';
const clone=structuredClone;
const sha=x=>createHash('sha256').update(x).digest('hex');
function builder(title){let doc=createDoc({title});return {get doc(){return doc;},exec(c){doc=applyCommand(doc,c).doc;return doc;}};}
function shell(b,points){b.exec({type:'add-walls',level:'L1',points:points.map(([x,y])=>({x,y})),closed:true,t:.2});}
function label(b,x,y,name,roomType){b.exec({type:'add-label',level:'L1',name,roomType,seed:{x,y}});}
function opening(b,wall,at,kind='door',extra={}){b.exec({type:'add-opening',wall,at,kind,...extra});}
function hall(w,h){const b=builder('معايرة تناسب الصالة');shell(b,[[0,0],[w,0],[w,h],[0,h]]);label(b,w/2,h/2,'صالة المعيشة','living');return b.doc;}
function hospitality(direct=false){const b=builder('معايرة فصل الضيافة والنوم');shell(b,[[0,0],[8,0],[8,6],[0,6]]);const outer=b.doc.walls[0].id;b.exec({type:'add-wall',level:'L1',a:{x:4,y:0},b:{x:4,y:6},t:.2,kind:'wall'});const partition=b.doc.walls.at(-1).id;label(b,2,3,'مجلس الرجال','majlis');label(b,6,3,'غرفة النوم','bedroom');opening(b,outer,2,'door',{entry:true});if(direct)opening(b,partition,3);return b.doc;}
function serving(extraCorridor=false){const b=builder('معايرة مسار تقديم الطعام');const width=extraCorridor?12:8;shell(b,[[0,0],[width,0],[width,6],[0,6]]);b.exec({type:'add-wall',level:'L1',a:{x:4,y:0},b:{x:4,y:6},t:.2,kind:'wall'});const first=b.doc.walls.at(-1).id;label(b,2,3,'المطبخ','kitchen');opening(b,first,3);
 if(extraCorridor){b.exec({type:'add-wall',level:'L1',a:{x:8,y:0},b:{x:8,y:6},t:.2,kind:'wall'});opening(b,b.doc.walls.at(-1).id,3);label(b,6,3,'ممر الخدمة','corridor');}label(b,width-2,3,'غرفة الطعام','dining');return b.doc;}
export function calibrationFixtures(){
 const furnished=sampleVilla(),bare=clone(furnished);bare.fixtures=[];
 const collision=clone(furnished),bed=collision.fixtures.find(f=>f.kind==='bed-double');collision.fixtures.push({...clone(bed),id:'calibration-overlap-bed'});
 const noGlass=clone(furnished),m=analyzeDesign(furnished),living=new Set(m.rooms.filter(r=>r.type==='living').map(r=>r.id));const removed=new Set(m.windows.filter(w=>living.has(w.room)).map(w=>w.id));noGlass.openings=noGlass.openings.filter(o=>!removed.has(o.id));
 const concave=builder('صالة غير مستطيلة');shell(concave,[[0,0],[8,0],[8,3],[4,3],[4,8],[0,8]]);label(concave,2,2,'صالة L','living');
 return [
  {id:'functional-furnishing-removal',axis:'furnishing',expected:'higher',good:furnished,bad:bare,meaning:'وجود الأثاث الوظيفي الملائم؛ لا يثبت فراغ الحركة الكامل.'},
  {id:'furniture-collision',axis:'furnishing',expected:'higher',good:furnished,bad:collision,meaning:'سريران متطابقان مكانيًا في غرفة واحدة؛ يجب أن يفقد الفراغ أهلية التأثيث.'},
  {id:'direct-guest-bedroom-door',axis:'guest-privacy',expected:'lower',good:hospitality(),bad:hospitality(true),meaning:'عدد الأبواب المباشرة إلى النوم؛ لا يثبت استقلال مسارات الضيافة الكامل.'},
  {id:'hall-proportion',axis:'hall-aspect',expected:'lower',good:hall(6,6),bad:hall(3,12),meaning:'صالة مربعة مقابل شريطية بغلاف اسمي متساوي المساحة؛ يعتمد القياس على الصافي.'},
  {id:'hall-clear-width',axis:'hall-width',expected:'higher',good:hall(6,6),bad:hall(3,12),meaning:'العرض الصافي الفعلي، وليس المساحة وحدها.'},
  {id:'food-service-distance',axis:'service-route',expected:'lower',good:serving(),bad:serving(true),meaning:'المسار الأصلي عبر الأبواب، بين نقاط داخل الفراغات، دون محاكاة الجسم والأثاث.'},
  {id:'living-glass-quantity',axis:'living-glass',expected:'higher',good:furnished,bad:noGlass,meaning:'استجابة حساس مساحة الزجاج فقط؛ ليست أفضلية ضوئية أو حرارية ولا محور Pareto.'},
  {id:'concave-hall-unknown',axis:'hall-aspect',expected:'unknown',good:concave.doc,bad:concave.doc,meaning:'لا تُمنح نسبة ملاءمة مستطيلة لصالة L غير مستطيلة.'},
  {id:'missing-service-route-unknown',axis:'service-route',expected:'unknown',good:furnished,bad:bare,meaning:'المثال الأصلي لا يملك غرفة طعام موثقة؛ لا يُخترع مسار.'},
 ];
}
export function runCalibration(out=null){
 const results=calibrationFixtures().map(pair=>{
  const profiles=[architecturalExperience(pair.good),architecturalExperience(pair.bad)];
  const values=profiles.map(p=>p.axes.find(a=>a.id===pair.axis));const [good,bad]=values.map(a=>a.value);
  const status=pair.expected==='unknown'?(good===null&&bad===null?'EXPECTED_UNKNOWN':'INVESTIGATE'):(!Number.isFinite(good)||!Number.isFinite(bad)?'UNKNOWN':(pair.expected==='higher'?good>bad:good<bad)?'DISCRIMINATES':'INVESTIGATE');
  const row={id:pair.id,axis:pair.axis,expected:pair.expected,status,good,bad,delta:good===null||bad===null?null:good-bad,meaning:pair.meaning,documents:[pair.good,pair.bad].map(doc=>({sha256:sha(serialize(doc)),geometryId:architecturalExperience(doc).geometryId})),affectsMizanScore:false,engineeringApproval:false};
  if(out){for(const [i,label]of ['good','bad'].entries()){const doc=i?pair.bad:pair.good;fs.writeFileSync(path.join(out,`${pair.id}-${label}.json`),serialize(doc));fs.writeFileSync(path.join(out,`${pair.id}-${label}.svg`),planSheet(doc,{levelId:doc.levels[0].id}).svg);fs.writeFileSync(path.join(out,`${pair.id}-${label}-profile.json`),JSON.stringify(profiles[i],null,2));}}
  return row;
 });
 const summary={schema:'orient-quality-calibration/1',scope:'CONTROLLED_NATIVE_MEASUREMENT_PAIRS',independentArchitecturalReview:false,compositeLuxuryScore:null,affectsMizanScore:false,engineeringApproval:false,counts:{pairs:results.length,discriminates:results.filter(r=>r.status==='DISCRIMINATES').length,expectedUnknown:results.filter(r=>r.status==='EXPECTED_UNKNOWN').length,investigate:results.filter(r=>r.status==='INVESTIGATE').length,unknown:results.filter(r=>r.status==='UNKNOWN').length},results};
 if(out)fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(summary,null,2)+'\n');return summary;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){const out=path.resolve(process.argv[2]||'docs/orient-quality-calibration/evidence');fs.mkdirSync(out,{recursive:true});console.log(JSON.stringify(runCalibration(out).counts));}
