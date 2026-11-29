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
