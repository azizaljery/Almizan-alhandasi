<div dir="rtl">

# مصفوفة MASTER INTELLIGENCE V1 — قائمة التنفيذ (فرع `orient/master-intelligence`)

الأساس: `c02fbe39` (المنشور). الحالات: **INTEGRATED_TESTED** دُمج في المحرك الأصلي في هذا الفرع وله اختبار ودليل · **EXISTING_VERIFIED** موجود ومختبر سابقًا وأُعيد استعماله · **EXISTING_PARTIAL** موجود جزئيًا · **MISSING** غير موجود · **REVIEW_REQUIRED** يحتاج حكم مهندس مختص. لا محركات موازية: كل قدرة كُتبت داخل الملفات الأصلية أو وحدة تستدعيها المحركات الأصلية. جرد الملفات ليس إثباتًا؛ العمود «الدليل» هو الإثبات.

## المرحلة 1 — إغلاق AX

| القدرة | الحالة | الملف | الاختبار | الدليل/الواجهة |
|---|---|---|---|---|
| ختم السيناريو ضد التقادم والتلاعب | INTEGRATED_TESTED | `dist/what-if.mjs` (scenarioBinding، verifyScenario) | `tests/what-if.test.mjs` | ماذا لو؟ في صفحة التصميم: رفض الاعتماد بعد تغيّر الأصل |
| بوابة الإلزامي وفقد الأدلة | INTEGRATED_TESTED | `what-if.mjs` (mandatoryDelta، reviewDelta) | نفس الملف | VERIFICATION_LOST / EVIDENCE_REMOVED |
| إعادة القياس عند الاعتماد واعتماد بخطوتين | INTEGRATED_TESTED | `approveScenario` | نفس الملف + `tests/session-replay.test.mjs` | زر «اعتمد» ثم «تأكيد» |
| نقل الجدار بأسماء الغرف | INTEGRATED_TESTED | `what-if-ui.mjs`، `design.mjs` | `what-if.test.mjs` | «جدار بين X وY» |
| طلبات شرعاء الموضعية معاينةً | INTEGRATED_TESTED | `parseEditRequest` + `design.mjs` | `what-if.test.mjs` (الغامض يُسأل عنه) | محادثة شرعاء ← معاينة ماذا لو |
| استيراد DXF خارجي | INTEGRATED_TESTED | `draw/plan-import.mjs` v2، `draw/import-standards.mjs` | `tests/plan-import.test.mjs` | المرسم: «استيراد مخطط» وتقرير الثقة |
| استيراد PDF متجهي | INTEGRATED_TESTED | `pdfSegments` (صيغة pdf.js القديمة والحديثة DrawOPS) | `plan-import.test.mjs`: وحدة + تشغيل pdf.js الفعلي على ملف 1:100 (5 جدران، غرفتان) | فحص متصفح: تقرير الاستيراد يظهر |
| مصفوفة 22 | EXISTING_PARTIAL | `matrix-items.json` | — | الصف 22 OPEN (D1 TODO بقرارك) |

## المرحلة 2 — الذكاء الهندسي والتوزيع التكيفي

| القدرة | الحالة | الملف | الاختبار | الدليل/الواجهة |
|---|---|---|---|---|
| معاملات هندسية معزولة (نسخة، ختم، اعتماد) | INTEGRATED_TESTED | `what-if.mjs` | `what-if.test.mjs` | ماذا لو؟ |
| تحليل الأثر | EXISTING_VERIFIED | `design-impact.mjs` | اختبارات الأثر | بطاقة الأثر |
| إعادة توزيع موضعية | INTEGRATED_TESTED | `what-if.mjs`: توسعة، تصغير، نقل جدار، دمج، تقسيم، وصل، فصل، نقل باب، نافذة، **إعادة توجيه نافذة** | `what-if.test.mjs`، `aziz-diagnose.test.mjs` | ماذا لو؟ + عزيز |
| علاقة المطبخ↔الطعام (إعادة توزيع بالمولّد) | INTEGRATED_TESTED / REVIEW_REQUIRED | `service-route.mjs` + قيد `serviceAdjacent` في `villa-layout.mjs` | `tests/service-route*.test.mjs` | `evidence/gallery.html`: 5 حالات بوابة؛ مع الحارس كلها تراجع مسبَّب |
| خصوصية النوافذ (إعادة توجيه) | INTEGRATED_TESTED | `what-if.mjs` op `reorient-window` (يتحقق بـ`opening-aware` نفسه) | `aziz-diagnose.test.mjs` | `evidence/self-correct/gallery.html` |
| إصلاح الفتحات وتأرجح الأبواب | EXISTING_VERIFIED | `opening-clear.mjs`، `fixture-snug.mjs` (fixSwingBlocked) | `tests/swing-fix.test.mjs` | — |
| تعارضات الأثاث | INTEGRATED_TESTED | `what-if.mjs` (resnug، move-fixture) | `aziz-diagnose.test.mjs` | عزيز «جرّب الإصلاحات» |
| نسب الصالات | INTEGRATED_TESTED (تقصير الطويلة) / EXISTING_PARTIAL | `aziz-diagnose.mjs` (shrink بنسبة الجودة السعودية) | نفس الملف | — |
| الحركة والاتصال | EXISTING_PARTIAL | قياس doorRoutes/roomLeg؛ إصلاح: وصل/نقل باب | `day-in-home.test.mjs` | يوم في منزلك |
| التنسيق الرأسي | EXISTING_PARTIAL | تكديس السلم والمناطق الرطبة في المولّد | اختبارات المولّد | — |
| الأرض غير المنتظمة، النواة التكيفية، الغلاف، الفراغ السالب | MISSING | — | — | خارج هذه الدفعة (لا D1 ولا L بقرارك) |

## المرحلة 3 — التفكير السببي والتصحيح الذاتي

| القدرة | الحالة | الملف | الاختبار | الدليل/الواجهة |
|---|---|---|---|---|
| حارس شبكة العلاقات | INTEGRATED_TESTED | `relationship-guardian.mjs`: مسارات الحياة اليومية، الجودة السعودية، الضيف↔الطعام دون خاص الأسرة، ملاحظات المسقط، **خصوصية الفتحات لكل دور، إمكانية الإضاءة لكل غرفة (≥ 8٪ زجاج، مرجع IRC R303.1 معلن)** | `relationship-guardian.test.mjs` | ماذا لو؟: «تحسن/تراجع/فُقد»؛ التراجع يمنع الإصلاح الآلي |
| التشخيص السببي | INTEGRATED_TESTED | `aziz-diagnose.mjs` diagnose | `aziz-diagnose.test.mjs` | بطاقة عزيز |
| التصحيح الذاتي التكراري | INTEGRATED_TESTED | `selfCorrect` (≤4 جولات، سلاسل composite، قبول بلا ضرر ولا تراجع علاقة ولا نقص درجة) | نفس الملف | `evidence/self-correct/` |
| Pareto على البدائل الفعلية | INTEGRATED_TESTED | `architect-critic.mjs` paretoFront (سبب التفوق، التنازل، التفوق على المهيمَن عليهم، الواجهة ذات العضو الواحد) | `architect-critic.test.mjs` | لوحة المقارنة |
| ماذا لو (Counterfactual) | INTEGRATED_TESTED | `what-if.mjs` | `what-if.test.mjs` | — |
| الناقد متعدد الوكلاء | EXISTING_PARTIAL | عزيز + المدقق المستقل + الميزان + الناقد | — | لا وكلاء تخصصيين منفصلين |
| عدم اليقين | EXISTING_PARTIAL | UNKNOWN/«غير متحقق» في المراجعة والحارس (فقد القياس يمنع) | الحارس | — |
| ذاكرة الاستراتيجيات / البحث التكيفي | MISSING | — | — | يحتاج بيانات استعمال بإذن (قرار المرحلة 13) |

## المراحل 4–15 — قائمة تنفيذ

| المرحلة | الحالة | الموجود (ملف) | الخطوة التالية القابلة للتنفيذ | قيد |
|---|---|---|---|---|
| 4 الجمالي | EXISTING_PARTIAL | `facade-j/*`، `sun-analysis.mjs` | قياس المحاور البصرية والإيقاع كبنود مراجعة «غير متحقق» حتى يُعتمد مرجع | لا محور جديد في الميزان دون قرارك |
| 5 شرعاء والذاكرة | INTEGRATED_TESTED جزئيًا | `home-memory.mjs`، `parseEditRequest` | توسيع قواعد اللغة المحدودة (نقل/تبديل غرف) | الغامض يُسأل عنه |
| 6 المرسم | INTEGRATED_TESTED جزئيًا | `studio.mjs` (تكلفة لحظية، استيراد) | سجل إصدارات مرئي | — |
| 7 Mizan Score | EXISTING_VERIFIED | `plan-score.mjs` | لا تغيير | أوزانه واستقلاله محفوظان |
| 8 الحياة والبيئة | EXISTING_PARTIAL | `daily-life.mjs`، `sun-analysis.mjs`، الإضاءة في الحارس | سيناريوهات كبار السن/المناسبات من doorRoutes | — |
| 9 البصري | EXISTING_PARTIAL | 3D، تخصيص الغرف | — | VR/AR خارج النطاق |
| 10 التكامل الهندسي | REVIEW_REQUIRED | ورقة إنشائية وMEP مبدئية | — | يحتاج مهندسًا مختصًا |
| 11 الاقتصاد | EXISTING_PARTIAL | الكميات، أسعار العميل، الأثر اللحظي | — | لا أسعار غير موثقة |
| 12 الاستيراد | INTEGRATED_TESTED (DXF، PDF متجهي، مخططات ResPlan حقيقية) / MISSING (نقطي، OCR) | `plan-import.mjs` v2، `tests/import-resplan.test.mjs` | ملفات CAD أصلية مرخّصة من برامج مختلفة، ومخططات سعودية بإذنك | لا إدراج ملفات بلا ترخيص |
| 13 المعرفة والتعلم | MISSING | — | — | لا تدريب على بيانات العملاء دون إذن |
| 14 رحلة العميل | EXISTING_PARTIAL | الرحلة إلى كتاب المشروع | مراجعة المختص داخل الرحلة | — |
| 15 الاعتماد | REVIEW_REQUIRED | الاختبارات والبوابة | مراجعة مهندس معماري سعودي مرخص | قبل أي إطلاق تجاري |

## نتائج مقيسة

- **الاستيراد على مخططات حقيقية مستقلة (ResPlan، 40 مخططًا محجوزًا، CC BY 4.0):** أبواب بموضعها وجدارها 298/307، نوافذ 246/264، زائف 16، غرف مغلقة 225/270 (دون الشرفات)، نوعها صحيح 206. قبل هذه الدفعة: 129، 163، 33، 64، 27. التفاصيل: `evidence/import-benchmark.md`.
- **الاستيراد على مخططات الميزان المصدَّرة (10 تصاميم):** الجدران 193/207 (زائف 0)، الفتحات 288/368 (زائف 78)، الغرف 130/179 والنوع 115. ملف AutoCAD خارجي مطابق؛ PDF 1:100: 5 جدران وغرفتان.
- **ملفات DXF دنماركية حقيقية (بلا ترخيص — محلي فقط، لم تُدرج):** الجدران كائنات ACAD_PROXY_ENTITY أو شظايا؛ النتيجة ضعيفة ويعلن المستورد الكائنات الوكيلة. يلزم ملفات مرخّصة، ومخططات سعودية بإذنك.
- **التصحيح الذاتي:** انظر `evidence/self-correct/summary.json`.

## موانع القبول

- لا اعتماد هندسي: كل المخرجات مقترحات أولية (`engineeringApproval=false`).
- إصلاح مسار الخدمة بالمولّد: مع الحارس تراجعت حالات البوابة الخمس (كل مرشح أضعف علاقة أخرى) — معلن في المعرض.
- غرف النوم ذات الجدار الخارجي الواحد على حد الجار: لا إصلاح موضعي؛ الجلسة المرتفعة لا يحتسبها الفحص وتحتاج قرار مختص.
- مرجع الإضاءة 8٪ دولي (IRC/IBC)، لا نص سعودي متحقق منه.
- D1 مؤجل (TODO) بقرارك. لا قناة تواصل مع Codex من هذه الجلسة.

</div>
