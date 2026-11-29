import { snapshotPart, verifyLocks } from './design-lock.mjs';
import { planEnlargeRoom, planAddBedroom } from './design-lock-edit.mjs';
import { impactReport } from './design-impact.mjs';
import { planSheet } from './draw/plan-sheet.mjs';
import { reviewDoc } from './draw/review.mjs';
const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
const localLocks=doc=>Array.isArray(doc.settings?.studioRoomLocks)?doc.settings.studioRoomLocks:[];
const sourceLocks=doc=>Array.isArray(doc.settings?.studioDesignLocks)?doc.settings.studioDesignLocks:[];
const locked=doc=>[...localLocks(doc),...sourceLocks(doc)];
const existingGeometryEdits=new Set(['update','delete','translate','move-node','flip-opening']);
const blockingIssues=new Set(['GAP','ORPHAN_LABEL','NO_ENTRY','UNREACHABLE_ROOM','SWING_BLOCKED','FIXTURE_OVERLAP','FIXTURE_OUTSIDE']);
export function guardStudioChange(before,after,command=null) {
  const locks=locked(before);
  if(locks.length && !verifyLocks(after,locks).ok)
    return 'يمس التعديل غرفة مثبتة. راجع أثره أو ألغِ تثبيت الغرفة أولًا.';
  const protectedItems=[...before.columns,...before.walls.filter(w=>w.loadBearing===true || w.structural===true)];
  for(const old of protectedItems){
    const current=after.columns.find(i=>i.id===old.id) || after.walls.find(i=>i.id===old.id);
    if(!current || JSON.stringify(old)!==JSON.stringify(current))
      return 'يمس التعديل عنصرًا إنشائيًا. يلزم أن يراجعه مهندس إنشائي.';
  }
  if(before.labels.length && existingGeometryEdits.has(command?.type)){
    const previous=new Set(reviewDoc(before).map(issue=>issue.id));
    const regression=reviewDoc(after).find(issue=>blockingIssues.has(issue.code) && !previous.has(issue.id));
    if(regression) return 'تعذّر اعتماد التعديل. '+regression.message;
  }
  return null;
}
export function roomEditActions(editor,{ask,context,hint}){
  function toggleLock(room){
    if(sourceLocks(editor.doc).some(l=>l.labelId===room.id)){
      hint('هذه الغرفة مثبّتة في صفحة التصميم. يمكنك تغيير التثبيت من المشروع الأصلي.');
      return;
    }
    const locks=localLocks(editor.doc), on=locks.some(l=>l.labelId===room.id);
    const next=on?locks.filter(l=>l.labelId!==room.id):[...locks,snapshotPart(editor.doc,room.id)];
    editor.exec({type:'set-meta',settings:{studioRoomLocks:next}},on?'إلغاء تثبيت الغرفة':'تثبيت الغرفة');
  }
  async function propose(room,split){
    const source=editor.doc, locks=locked(source), ctx=context() || {};
    let gain;
    if(!split){
      const answer=await ask('توسيع '+room.name,[{key:'gain',label:'الزيادة المطلوبة بالمتر المربع',type:'number',value:3}]);
      if(!answer)return;
      gain=Number(answer.gain);
      if(!Number.isFinite(gain)||gain<=0)return hint('أدخل مساحة إضافية أكبر من صفر.');
    }
    if(editor.doc!==source)return hint('تغيّر المخطط. اختر الغرفة من جديد.');
    const level=source.levels.findIndex(l=>l.id===room.levelId);
    const plan=split?planAddBedroom(source,{locks,requirements:ctx.requirements||{},level}):planEnlargeRoom(source,{target:room.id,gain,locks});
    const candidates=split?plan.candidates.filter(c=>c.key.startsWith(level+':'+room.id+':')&&!c.key.endsWith(':convert')):plan.candidates;
    if(!candidates.length)return hint(plan.reasons[0] || 'لم يتّسع هذا الفراغ لتقسيم صالح.');
    const oldIssues=new Set(reviewDoc(source).map(i=>i.id));
    let firstReason;
    for(const proposal of candidates){
      const guard=guardStudioChange(source,proposal.doc);
      const issues=reviewDoc(proposal.doc).filter(i=>!oldIssues.has(i.id) && (i.severity==='error' || ['UNREACHABLE_ROOM','NO_WINDOW','SWING_BLOCKED','FIXTURE_OUTSIDE','FIXTURE_OVERLAP'].includes(i.code)));
      const impact=impactReport(source,proposal.doc,{locks,land:ctx.land||{},requirementsBefore:ctx.requirements||{},requirementsAfter:ctx.requirements||{}});
      if(guard || issues.length || impact.verdict!=='accepted'){firstReason??=guard || issues[0]?.message || impact.mandatoryRegressions?.[0]?.requirement;continue;}
      const dialog=el('dialog');dialog.className='studio-impact';
      dialog.append(el('h2','معاينة تعديل الغرفة'),el('p',proposal.desc));
      const sheets=el('div');sheets.className='studio-impact-plans';
      for(const [title,doc] of [['قبل التعديل',source],['بعد التعديل',proposal.doc]]){
        const figure=el('figure');figure.append(el('figcaption',title));
        const image=el('img');image.alt=title;image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(planSheet(doc,{levelId:room.levelId}).svg);
        figure.append(image);sheets.append(figure);
      }
      dialog.append(sheets);
      for(const row of impact.table.filter(r=>['regressed','improved','new_fail','fixed'].includes(r.status)).slice(0,8))
        dialog.append(el('p',row.requirement+' · '+row.before+' ← '+row.after));
      dialog.append(el('p','التعديل على المسقط المعماري. يلزم التحقق من وظيفة الجدار الإنشائية قبل أعمال الموقع.'));
      const approve=el('button','اعتماد التعديل في المرسم'),cancel=el('button','إبقاء المخطط الحالي');
      approve.onclick=()=>{
        if(editor.doc===source) editor.commitReviewed(proposal.doc,'تعديل '+room.name);
        else hint('تغيّر المخطط منذ المعاينة. أعد طلب التعديل.');
        dialog.close();
      };
      cancel.onclick=()=>dialog.close();dialog.append(approve,cancel);document.body.append(dialog);
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();cancel.focus();return;
    }
    hint(firstReason || 'تأثّر شرط معتمد في هذا التعديل. بقي المخطط على نسخته السابقة.');
  }
  return {toggleLock,propose,
    isLocked:room=>locked(editor.doc).some(l=>l.labelId===room.id),
    isSourceLocked:room=>sourceLocks(editor.doc).some(l=>l.labelId===room.id),
  };
}
