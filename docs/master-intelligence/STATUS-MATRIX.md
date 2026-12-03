<div dir="rtl">

# مصفوفة حالة MASTER INTELLIGENCE V1 — فرع `orient/master-intelligence`

المصدر: `c02fbe39` (المنشور) + دفعة هذا الفرع. الحالات: **INTEGRATED_TESTED** (دُمج في المحرك الأصلي هذه الدفعة وله اختبار ودليل) · **EXISTING_VERIFIED** (موجود ومختبر سابقًا، أُعيد استعماله) · **EXISTING_PARTIAL** (موجود جزئيًا) · **MISSING** · **REVIEW_REQUIRED** (يحتاج مراجعة مختص). جرد الملفات وحده ليس إثباتًا. لم تُنسخ وحدات الحزمة كمحركات موازية: أُعيدت كتابة ما يلزم داخل الملفات الأصلية.

## المرحلة 1 — إغلاق AX
| القدرة | الحالة | الملف | الاختبار/الدليل |
|---|---|---|---|
| حماية السيناريو من التقادم والتلاعب | INTEGRATED_TESTED | `dist/what-if.mjs` (scenarioBinding، verifyScenario) | `tests/what-if.test.mjs` (المتقادم، المعدَّل، المغلق) |
| منع فقدان الأدلة / بوابة الإلزامي | INTEGRATED_TESTED | `what-if.mjs` (mandatoryDelta، reviewDelta) | نفس الاختبار: VERIFICATION_LOST، EVIDENCE_REMOVED |
| إعادة القياس عند الاعتماد | INTEGRATED_TESTED | `approveScenario` | نفس الاختبار |
| تصحيح نقل الجدار (واجهة) | INTEGRATED_TESTED | `what-if-ui.mjs`، `design.mjs` (أسماء الجدران بالغرف) | اختبار نقل + فحص يدوي |
| ربط شرعاء بالمعاينة (لغة محدودة) | INTEGRATED_TESTED | `parseEditRequest` + `design.mjs` (fbGo) | `tests/what-if.test.mjs`؛ الغامض يُسأل عنه |
| إصلاح PRIVACY_BLOCKED بالتوزيع | INTEGRATED_TESTED / REVIEW_REQUIRED | `service-route.mjs` (repairServing) + قيد صلب في `villa-layout.mjs` | البوابة المكانية: 5 إخفاقات قبل ← 2 بعد (3 صُححت، 2 تراجع مسبَّب)؛ `evidence/gallery.html` |
| اختبار DXF خارجي | INTEGRATED_TESTED | `draw/plan-import.mjs` | `tests/plan-import.test.mjs`: AutoCAD مم بلا وحدة، كتل INSERT، نص مكرر، أبعاد — الجدران والفتحات والغرف فعليًا |
| PDF متجهي خارجي | EXISTING_PARTIAL | `pdfSegments` + المرسم | ملف `fixtures/import/external-vector-1to100.pdf`؛ اختبار التحويل وحدة فقط؛ pdf.js لا يعمل في Node دون DOMMatrix — يُختبر في المتصفح |
| جلسة المرسم/العميل | INTEGRATED_TESTED | — | `tests/studio-edit-parity.test.mjs` + `tests/session-replay.test.mjs` (قفل، طلب محادثي، اعتماد، فك، استبعاد، حفظ/فتح، تطابق المخرجات بعد كل خطوة) |
| تكافؤ قياس التطابق | EXISTING_VERIFIED | `orient-axis-gate.mjs` (comparable classes) | دفعة Engineering Close |
| مصفوفة 22 | EXISTING_PARTIAL | `matrix-items.json` | الصف 22 يبقى OPEN (D1 TODO) |

## المرحلة 2 — الذكاء الهندسي والتوزيع التكيفي
| القدرة | الحالة | ملاحظة |
|---|---|---|
| Geometry Transaction Engine | INTEGRATED_TESTED | نسخ معزولة + ختم + اعتماد بخطوتين (`what-if.mjs`) |
| Architectural Impact Analyzer | EXISTING_VERIFIED | `design-impact.mjs` + mandatoryDelta |
| Spatial Redistribution (محدود) | INTEGRATED_TESTED | توسعة/تصغير/نقل/دمج/تقسيم/وصل/فصل/نقل باب/نافذة |
| Functional Zoning — علاقة المطبخ↔الطعام | INTEGRATED_TESTED | قيد صلب اختياري `serviceAdjacent` في المولّد الأصلي |
| Geometry Repair (فتحات، تأرجح باب) | EXISTING_VERIFIED | `opening-clear.mjs`، `fixSwingBlocked` |
| Proportion Optimizer | EXISTING_PARTIAL | عقوبات النسب في المولّد؛ لا محسّن بعدي |
| Circulation Optimizer | EXISTING_PARTIAL | قياس المسارات (doorRoutes/roomLeg)؛ لا تحسين آلي |
| Vertical / Multi-Floor Coordination | EXISTING_PARTIAL | تكديس السلم والمناطق الرطبة في المولّد |
| Irregular Land، Adaptive Core، Envelope، Negative Space، Shape Intelligence | MISSING | لا تطبيق في الحزمة ولا في المصدر |
| Furniture Intelligence | EXISTING_PARTIAL | فحص الملاءمة (daily-life) + تخصيص الغرفة |

## المرحلة 3 — التفكير والتصحيح الذاتي
| القدرة | الحالة | الملف/الدليل |
|---|---|---|
| Causal Reasoning (سبب كل ملاحظة) | INTEGRATED_TESTED | `aziz-diagnose.mjs` diagnose؛ `tests/aziz-diagnose.test.mjs` |
| Repair Planning | INTEGRATED_TESTED | مقترحات من العمليات الأصلية فقط |
| Self-Correction Loop (محدود الميزانية) | INTEGRATED_TESTED | `selfCorrect` (يقبل التحسن بلا ضرر ولا نقص درجة) + `repairServing` في التوليد |
| Regression / Evidence Guardian | INTEGRATED_TESTED | mandatoryDelta، reviewDelta |
| Pareto Intelligence | INTEGRATED_TESTED | `architect-critic.mjs` paretoFront؛ واجهة المقارنة |
| Counterfactual (ماذا لو) | INTEGRATED_TESTED | `what-if.mjs` |
| Multi-Agent Critic | EXISTING_PARTIAL | عزيز + المدقق المستقل + الميزان + الناقد؛ لا وكلاء تخصصيين منفصلين |
| Uncertainty Intelligence | EXISTING_PARTIAL | «غير متحقق»/UNKNOWN معلنة في المراجعة والسيناريو |
| Strategy Memory / Adaptive Search / Failure Recovery | EXISTING_PARTIAL / MISSING | ميزانيات العمل موجودة؛ لا تعلّم استراتيجيات |
| Constraint Conflict Analysis | EXISTING_PARTIAL | تشخيص FIT في المولّد |

**قيود معلنة في التصحيح الذاتي:** الإصلاح الموضعي غطى 1 من 55 ملاحظة في عينة 18 تصميمًا؛ الأكثر تكرارًا (الصالة الوسطى بلا نافذة 15، نوافذ النوم على الشارع 14، مسار الطعام للمجلس 10) تحتاج إعادة توزيع أو عنصرًا غير مدعوم (منور/فتحة سقفية)، فتُعرض أسبابها دون إصلاح.

## المراحل 4–15 (لم تُطوَّر في هذه الدفعة؛ جرد مختصر)
| المرحلة | الحالة العامة | الموجود | الناقص الأبرز |
|---|---|---|---|
| 4 الجمالي | EXISTING_PARTIAL | الواجهات (قوالب، أنماط)، الخصوصية البصرية جزئيًا | المحاور البصرية، الإيقاع، الكتلة/الفراغ كمقاييس |
| 5 شرعاء والذاكرة | EXISTING_PARTIAL + INTEGRATED_TESTED | ذاكرة المنزل، التحرير المحادثي المحدود، حماية الأقفال | تعلم التفضيلات، كاشف التعارض الموسع |
| 6 المرسم | EXISTING_PARTIAL + INTEGRATED_TESTED | الأقفال، ماذا لو، المقارنة، التراجع، التكلفة اللحظية، الاستيراد | سجل إصدارات مرئي، أوامر نصية داخل المرسم |
| 7 Mizan Score | EXISTING_VERIFIED (بلا تغيير أوزان) | الأجزاء الحالية | محاور جديدة (جمال، فخامة، استدامة…) غير مضافة عمدًا |
| 8 الحياة والبيئة | EXISTING_PARTIAL | يوم في منزلك (مسارات مقيسة)، الشمس، التهوية الاسمية | سيناريوهات كبار السن/الأطفال/المناسبات كمحاكاة؛ صوتيات؛ حرارية |
| 9 البصري | EXISTING_PARTIAL | 3D نهار/ليل، مشي، تخصيص الغرف، مقاطع/واجهات | VR/AR |
| 10 التكامل الهندسي | EXISTING_PARTIAL / REVIEW_REQUIRED | ورقة إنشائية مبدئية، MEP مبدئي | تحليل أحمال، IFC/BIM، كشف تعارضات — ويحتاج مهندسًا مختصًا |
| 11 الاقتصاد | EXISTING_PARTIAL | الكميات، أسعار العميل، الأثر اللحظي | تدفق نقدي، دورة حياة، موردون (لا أسعار غير موثقة) |
| 12 الاستيراد | INTEGRATED_TESTED (DXF) / MISSING (نقطي، OCR) | DXF، PDF متجهي | الصور الممسوحة وOCR |
| 13 المعرفة والتعلم | MISSING | — | لا تدريب تلقائي ولا بيانات عملاء دون إذن (قرار مقصود) |
| 14 رحلة العميل | EXISTING_PARTIAL | الرحلة كاملة إلى كتاب المشروع | مراجعة المختص داخل الرحلة |
| 15 الاعتماد | REVIEW_REQUIRED | اختبارات، بوابة، نسخ احتياطي للنشر | مراجعة مهندس معماري سعودي مرخص قبل أي إطلاق تجاري |

## موانع القبول
- لا اعتماد هندسي: كل المخرجات مقترحات أولية (engineeringApproval=false).
- حالة r25x30 بعد التصحيح: الطعام صار بعيدًا عن المجلس؛ يحتاج حكم مختص.
- D1 مؤجل (TODO) بقرارك.
- لم أتواصل مع Codex: لا قناة متاحة من هذه الجلسة.
</div>
