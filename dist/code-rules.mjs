// سجل القواعد المرجعية: كل عتبة يستعملها الحارس أو التصحيح الذاتي تُربط هنا بجهتها وإصدارها ومصدرها ونطاقها وحالة التحقق.
// لا يُوصف أي قياس بأنه «مطابقة للكود السعودي» إلا إذا كانت حالته VERIFIED_CURRENT. الحالات:
//  VERIFIED_CURRENT   نص رسمي بالإصدار الساري اطُّلع عليه مباشرة.
//  SECONDARY_COPY     نص الكود اطُّلع عليه في نسخة مستضافة لدى طرف ثالث؛ الإصدار مذكور، والساري غير متحقق منه.
//  INTERNATIONAL      مرجع دولي (IRC/IBC) بلا نص سعودي متحقق منه.
//  DESIGN_ASSUMPTION  افتراض تصميمي للتطبيق، ليس اشتراطًا نظاميًا.

export const RULES_VERSION = 'code-rules/1';
export const RULE_STATUS = Object.freeze({ VERIFIED_CURRENT: 'VERIFIED_CURRENT', SECONDARY_COPY: 'SECONDARY_COPY', INTERNATIONAL: 'INTERNATIONAL', DESIGN_ASSUMPTION: 'DESIGN_ASSUMPTION' });

const SBC201_2007 = { jurisdiction: 'SA', code: 'SBC 201 (Architectural Requirements)', edition: '2007 (الإصدار الأول — قد يكون حلّ محله إصدار أحدث)',
  source: 'https://fkec.com.sa/website/uploads/Architectural_Requirements.pdf', host: 'نسخة PDF مستضافة لدى مكتب استشاري (fkec.com.sa)، لا موقع الجهة الرسمية',
  conflict: 'فحص الدرج في المشروع (draw/stair-check.mjs) يعتمد SBC 201 إصدار 2018؛ نص الإضاءة والتهوية من إصدار 2018 لم يُطّلع عليه، فقد يختلف رقم القسم أو الشرط.' };

export const CODE_RULES = Object.freeze({
  'daylight-glazing-8pct': Object.freeze({
    title: 'الإضاءة الطبيعية: صافي مساحة الزجاج ≥ 8٪ من أرضية الغرفة', threshold: { ratio: .08 },
    assumption: 'تُحسب مساحة فتحة النافذة (العرض × الارتفاع) لا صافي الزجاج: الإطار غير مرسوم فلا يُخصم — قد يبالغ القياس قليلًا.',
    applies: ['bedroom', 'master', 'living', 'majlis', 'dining', 'kitchen'],
    refs: [
      { ...SBC201_2007, section: '7.5.2', status: RULE_STATUS.SECONDARY_COPY },
      { jurisdiction: 'US (ICC)', code: 'IRC', edition: '2021', section: 'R303.1', source: 'https://codes.iccsafe.org/s/IRC2021P2/part-iii-building-planning-and-construction/IRC2021P2-Pt03-Ch03-SecR303.1', status: RULE_STATUS.INTERNATIONAL },
    ],
  }),
  'daylight-borrowed': Object.freeze({
    title: 'الإضاءة عبر غرفة مجاورة: نصف مساحة الجدار المشترك مفتوح، والفتحة ≥ عُشر أرضية الغرفة الداخلية أو 2.33 م² (الأكبر)، والزجاج ≥ 8٪ من المساحتين معًا',
    threshold: { wallOpenShare: .5, openingShare: .1, openingMinM2: 2.33, ratio: .08 },
    applies: ['living', 'dining', 'kitchen', 'majlis'],
    assumption: 'قيد الأنواع (applies) اختيار تصميمي للتطبيق لا نص الكود: غرف النوم لا تُعدّ مضاءة بالاستعارة. «غير معاقة» = لا قطعة أثاث في حيّز الفتحة حتى 0.3 م من وجه الجدار.',
    refs: [{ ...SBC201_2007, section: '7.5.2.1', status: RULE_STATUS.SECONDARY_COPY }],
  }),
  'ventilation-openable-4pct': Object.freeze({
    title: 'التهوية الطبيعية: المساحة القابلة للفتح ≥ 4٪ من الأرضية', threshold: { ratio: .04 }, applies: [],
    refs: [{ ...SBC201_2007, section: '7.3.4.1', status: RULE_STATUS.SECONDARY_COPY }],
    note: 'مسجّلة للمرجع فقط: المخطط لا يحدد المساحة القابلة للفتح لكل نافذة، فلا تُقاس.',
  }),
  'food-path-15m': Object.freeze({ title: 'نقل الطعام ≤ 15 م و≤ 3 أبواب دون عبور المناطق الخاصة', threshold: { metres: 15, doors: 3 }, applies: ['kitchen', 'dining', 'majlis'],
    refs: [{ jurisdiction: '—', code: 'DAILY_LIMITS (daily-life.mjs)', status: RULE_STATUS.DESIGN_ASSUMPTION }] }),
  'saudi-serving-8m': Object.freeze({ title: 'خدمة المطبخ للطعام ≤ 8 م، ووصول الضيف للطعام ≤ 10 م', threshold: { servingMetres: 8, guestDiningMetres: 10 }, applies: ['kitchen', 'dining', 'majlis'],
    refs: [{ jurisdiction: '—', code: 'SAUDI_TARGETS (architect/saudi-quality.mjs)', status: RULE_STATUS.DESIGN_ASSUMPTION }] }),
  'room-min-area-width': Object.freeze({ title: 'الحد الأدنى لمساحة الغرفة وعرضها حسب نوعها', applies: ['*'],
    refs: [{ jurisdiction: '—', code: 'كتالوج التطبيق (draw/catalog.mjs)', status: RULE_STATUS.DESIGN_ASSUMPTION }], note: 'إرشاد من كتالوج التطبيق، ليس اشتراطًا نظاميًا.' }),
});

/** وصف قاعدة للعرض: أقوى مرجع وحالته، ولا يُدّعى الامتثال إلا لمرجع VERIFIED_CURRENT. */
export function ruleInfo(id) {
  const r = CODE_RULES[id]; if (!r) return null;
  const order = Object.values(RULE_STATUS), best = [...r.refs].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))[0];
  return { id, title: r.title, threshold: r.threshold || null, best, refs: r.refs, compliance: best.status === RULE_STATUS.VERIFIED_CURRENT,
    label: best.status === RULE_STATUS.VERIFIED_CURRENT ? `${best.code} ${best.section || ''}` : best.status === RULE_STATUS.SECONDARY_COPY ? `${best.code} ${best.section} — ${best.edition}، نسخة ثانوية، الإصدار الساري غير متحقق` : best.status === RULE_STATUS.INTERNATIONAL ? `${best.code} ${best.section || ''} — مرجع دولي، لا نص سعودي متحقق` : 'افتراض تصميمي للتطبيق' };
}

export default { RULES_VERSION, RULE_STATUS, CODE_RULES, ruleInfo };
