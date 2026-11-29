const labels={L:'جناح بزاوية مفتوحة', U:'جناحان حول فناء مفتوح', courtyard:'كتلة حول فناء داخلي'};

// Select a design strategy to study from the available building envelope and the
// confirmed brief. Build and review still decide whether the strategy fits.
export function conceptStudy(requirements,frontage,depth,floors){
  if(requirements?.tweaks?.spatial!==true || requirements.tweaks.engine==='reference') return null;
  const {prefs={},counts={}}=requirements;
  const requested=prefs.shape || (prefs.courtyard===true?'courtyard':null);
  if(requested){
    return {shape:requested,label:labels[requested] || requested,reason:'الفكرة التي اخترتها في طلب التصميم.',requested:true};
  }
  if(floors===1 && frontage>=16 && depth>frontage*1.3)
    return {shape:'courtyard',label:labels.courtyard,reason:'عمق المسطح يسمح بدراسة فناء تتجه إليه بعض الفراغات.'};
  if(floors===1 && frontage>=18 && depth>=16 && counts.majlis>=2)
    return {shape:'U',label:labels.U,reason:'اتساع الواجهة ووجود مجلسين يدعوان لدراسة توزيع الضيافة على جناحين.'};
  return {shape:'L',label:labels.L,reason:floors>1?
    'تتيح الفكرة دراسة اتصال الدورين عند قلب المبنى مع ترك زاوية مفتوحة.':
    'تتيح الفكرة دراسة فصل الضيافة عن الجناح الخاص مع إبقاء زاوية مفتوحة.'};
}

export function describeSpatialFailure(trace){
  const entry=Array.isArray(trace)?trace[0]?.ground:trace;
  if(!entry?.available) return '';
  const {width,depth}=entry.available;
  const dimensions=Number(width.toFixed(2))+' × '+Number(depth.toFixed(2))+' م';
  if(Array.isArray(trace) && trace.some(item=>item.ground?.returned) && !trace.some(item=>item.pairs))
    return 'وجد البحث توزيعات أرضية ضمن '+dimensions+'، وتعذّر ربطها بدور علوي يستوعب البرنامج والدرج.';
  const opening=entry.rejections?.['GEOMETRY_CONSTRAINT/longitudinal-arm-width']?.example;
  if(opening) return 'المتاح '+dimensions+'، ويحتاج هذا التكوين إلى '+Number(opening.required.toFixed(2))+' م عرضًا لاحتواء الجناح والممر والركن المفتوح.';
  return 'جرّب عزيز الفكرة ضمن '+dimensions+' وانتهى البحث من دون بديل يحققها ويجتاز الفحص.';
}
