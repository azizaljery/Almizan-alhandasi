import { architecturalExperienceCard } from './design-experience-ui.mjs';
import { REVIEW_PLAN_THEME } from './review-plan-theme.mjs';
// صفحة عرض التصميم على العميل: المخطط بأبعاده ومناطقه، المواصفات، جدول الغرف، ما طُبّق من طلبه،
// ثم: اعتماد ← العرض ثلاثي الأبعاد، أو «اطلب تصميمًا آخر» (شرعاء تسأل عمّا لم يعجبه)، أو التعديل في المرسم.
import './visit-touch.mjs';
import { deliveryClientKey, deliveryRequest } from './delivery-ui.mjs';
import { azizPanelModel, azizPanelCard, PANEL_TITLE, PANEL_DISCLAIMER } from './aziz-panel.mjs';
import { loadSession, saveSession, redesign, mergeDesigns, approve, approveReviewed, FEEDBACK, ZONES, zoneOf, summarizeDoc, currentDoc, ledgerFor, fitFor, scoreDesign, rankedIndexes, MAX_DESIGNS, exhaustedMessage, cappedMessage, softEndMessage } from './design-session.mjs';
import { redesignInWorker, fixInWorker, mergeInWorker, extendInWorker, refineInWorker, warm as warmGenerator, ticking, pending } from './design-client.mjs';
import { analyzeDoc, SIDE_AR } from './draw/digest.mjs';
import { reviewDesign, planVersion as reviewPlanVersion, ctxOfSession as reviewCtx, reviewEnforced } from './design-review.mjs';
import { reviewCard, drawFindingOverlay } from './design-review-ui.mjs';
import { lockCard, impactCard } from './design-lock-ui.mjs';
import {verifyLocks} from './design-lock.mjs';
import {sha256} from './integration/browser-crypto.mjs';
import { lockParts, unlockPart, proposeChange, approveProposal } from './design-lock-edit.mjs';
import { impactReport } from './design-impact.mjs';
import { renderPlan, fitView, docBounds, toScreen } from './draw/editor/render2d.mjs';
import { exteriorWallIds } from './draw/topology.mjs';
import { writeHandoff, STUDIO_KEY } from './draw/handoff.mjs';
import { serialize } from './draw/doc.mjs';
import { requestBrief } from './assistant.mjs';
import { normalizeLand } from './home-flow.mjs';
import { displayOr } from './field-guards.mjs';
import { compareDesigns } from './compare-designs.mjs';
import { parseDoc } from './draw/doc.mjs';
import { fixProposals, applyFix, applyFitDecision } from './design-fixes.mjs';
import { applyRefinement, REFINE_LIMITS } from './design-refine.mjs';
import { municipalCard, sunCard, orientationBadges, siteOf } from './regs-sun-ui.mjs';
import { runScenario, approveScenario, discardScenario, keepScenario, quickScenarios, parseEditRequest } from './what-if.mjs';
import { whatIfCard, memoryCard } from './what-if-ui.mjs';
import { diagnose, selfCorrect } from './aziz-diagnose.mjs';
import { recordDecision } from './home-memory.mjs';
import { profileOf, critique, paretoFront, PARETO_AXES_FULL } from './architect-critic.mjs';
import { regenerate, adoptAlternative, REGEN_TARGETS } from './aziz-regenerate.mjs';
import { clearanceReport, landForDesign } from './ground-party.mjs';
import { siteModel } from './draw/site-sheet.mjs';
import { buildEnvelope } from './municipal-rules.mjs';
import { lifeScenarios } from './daily-life.mjs';
import { aestheticMetrics } from './architect/aesthetic.mjs';
import { exteriorQuestions, answerLabel, describeExterior, setExterior, normalizeExterior, parseExteriorText, storeExterior, readExterior } from './exterior-brief.mjs';

const $ = id => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c !== null && c !== undefined) n.append(c instanceof Node ? c : document.createTextNode(String(c))); return n; };
const fmt = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const toast = t => { const n = el('div', { class: 'toast', role: 'status' }, t); document.body.append(n); setTimeout(() => n.remove(), 3200); };

let session = loadSession(localStorage), doc = null, levelId = 'L1', zonesOn = true, view = null, model = null, focus = null, trueNorth = null;
const northDoc = () => (trueNorth === null ? doc : { ...doc, north: ((trueNorth % 360) + 360) % 360 });

function init() {
  if (!session) {
    $('main').replaceChildren(el('div', { class: 'empty card' }, el('h2', {}, 'لا يوجد تصميم بعد'), el('p', {}, 'ابدأ من الأرض ثم تحدّث مع شرعاء لنصمّم لك منزلك.'), el('a', { class: 'btn primary', href: './home.html' }, 'ابدأ رحلة التصميم')));
    return;
  }
  show(session.current);
  if (location.hash === '#exterior') onApprove(); // رابط مرحلة «الشكل الخارجي»: يعتمد التصميم المعروض ويفتح حوار شرعاء
}
// الرابط يحكم حوار الشكل الخارجي: ‎#exterior‎ يفتحه، وغيابه يغلقه — فيعمل زر رجوع/تقدم المتصفح وشريط الخطوات بلا إعادة تحميل
function syncHash() { if (!session) return; const want = location.hash === '#exterior', ext = $('extShara'); if (want && ext.hidden) onApprove(); else if (!want && !ext.hidden) { ext.hidden = true; extPushed = false; } }
addEventListener('hashchange', syncHash); addEventListener('popstate', syncHash);
addEventListener('pageshow', e => { if (e.persisted) { const s2 = loadSession(localStorage); if (s2) { session = s2; try { show(session.current); } catch { /* تبقى الصفحة كما هي */ } } syncHash(); } });

// ------------------------------------------------------------------------------------------ التنقل بين التصاميم (بطلب العميل وحده)
// يُعرض أول تصميم عند البدء، وكل ضغطة «تصميم آخر» تولّد تصميمًا واحدًا مختلفًا جذريًا (هيكلًا لا تبديل غرفتين)؛ والسابقة تبقى للتنقل. لا توليد في الخلفية.
// وإن لم يبقَ توزيع يختلف عمّا عُرض تُعلَن الجلسة منتهية بعددها الحقيقي (session.exhausted) ولا يُختلق عدد.
const thumbCache = new Map();
/** مسقط مصغّر: جدران الدور الأول وحدها (SVG)، يُحفظ بنص المستند. */
function thumbHTML(d) {
  const key = d.doc; if (thumbCache.has(key)) return thumbCache.get(key);
  let html = '';
  try {
    const dc = JSON.parse(d.doc), lv = dc.levels?.[0]?.id, ws = (dc.walls || []).filter(w => w.level === lv && w.kind !== 'fence');
    if (ws.length) {
      const xs = ws.flatMap(w => [w.a.x, w.b.x]), ys = ws.flatMap(w => [w.a.y, w.b.y]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const pad = Math.max(x1 - x0, y1 - y0) * .05, r = v => Math.round(v * 10) / 10;
      html = `<svg viewBox="${r(x0 - pad)} ${r(y0 - pad)} ${r(x1 - x0 + 2 * pad)} ${r(y1 - y0 + 2 * pad)}" aria-hidden="true" focusable="false"><path d="${ws.map(w => `M${r(w.a.x)} ${r(w.a.y)}L${r(w.b.x)} ${r(w.b.y)}`).join('')}" fill="none" stroke="currentColor" stroke-width="${r(Math.max(x1 - x0, y1 - y0) * .022)}" stroke-linecap="square"/></svg>`;
    }
  } catch { html = ''; }
  thumbCache.set(key, html); if (thumbCache.size > 64) thumbCache.delete(thumbCache.keys().next().value);
  return html;
}
function navStatusText() {
  const n = session.designs.length;
  if (session.exhausted) return exhaustedMessage(n, session.exhausted.twoFloors, session.exhausted);
  if (n >= MAX_DESIGNS) return cappedMessage(n);
  if (session.softEnd) return softEndMessage(n, session.softEnd.count);
  return '';
}
/** شريط التنقل: «تصميم 7 من 20»، السابق/التالي، وشريط مصغّرات مرقّمة (الأعلى درجة ★) يلتف في الصفوف فلا تمرير أفقي. */
function navBlock(index, badges = []) {
  const n = session.designs.length, top = n > 1 ? rankedIndexes(session)[0] : -1;
  const thumbs = session.designs.map((x, i) => {
    const v = x.score, th = el('span', { class: 'th' }); th.innerHTML = thumbHTML(x);
    return el('button', { type: 'button', class: 'dn' + (i === index ? ' on' : '') + (i === top ? ' best' : ''), 'data-design': String(i), title: (x.summary || '') + (v ? ` — درجة المطابقة ${v.total}/100` : ''), 'aria-label': `التصميم ${i + 1}${v ? ` درجة ${v.total}` : ''}${i === top ? ' (الأعلى درجة)' : ''}`, 'aria-current': i === index ? 'true' : null, onclick: () => { show(i); scrollTo({ top: 0, behavior: 'smooth' }); } },
      th, el('b', {}, String(i + 1)), v ? el('span', { class: 'ori sc-b' + (i === top ? ' best' : ''), title: 'درجة المطابقة' }, (i === top ? '★ ' : '') + v.total) : null);
  });
  return el('section', { class: 'dnav card', id: 'dnav', 'aria-label': 'التنقل بين التصاميم' },
    el('div', { class: 'dbar' },
      el('div', { class: 'dcount', id: 'dCount', 'aria-live': 'polite' }, `تصميم ${index + 1} من ${n}`),
      el('div', { class: 'dbtns' },
        el('button', { type: 'button', class: 'btn', id: 'btnPrev', disabled: index === 0 ? '' : null, onclick: () => { show(index - 1); scrollTo({ top: 0, behavior: 'smooth' }); } }, '→ السابق'),
        el('button', { type: 'button', class: 'btn primary', id: 'btnNext', onclick: onNext }, 'تصميم آخر ←'))),
    n > 1 ? el('div', { class: 'dstrip', role: 'group', 'aria-label': 'مصغّرات التصاميم مرقّمة' }, thumbs) : null,
    el('p', { class: 'dstatus' + (session.exhausted || n >= MAX_DESIGNS || session.softEnd ? ' end' : ''), id: 'dStatus', 'aria-live': 'polite', role: 'status' }, navStatusText()));
}
/** يحدّث شريط التنقل وحده (دون إعادة رسم الصفحة). */
function refreshNav() {
  const old = $('dnav'); if (!old || !session) return;
  const cur = session.current, next = navBlock(cur); old.replaceWith(next);
  if (document.body.dataset.busy) next.querySelectorAll('button').forEach(b => { b.disabled = true; });
}
/** يشغّل طلبًا للعميل. لا توليد تلقائي في الخلفية: لا يُولَّد إلا ما يطلبه العميل (الأول عند البدء، وتصميم واحد لكل ضغطة «تصميم آخر»). */
async function withBg(fn) { return fn(); }
/** «تصميم آخر»: التالي الجاهز فورًا، وإلا يُولَّد الآن، وبعد النفاد تظهر الرسالة الصادقة بالعدد الحقيقي. */
async function onNext() {
  const i = session.current;
  if (i + 1 < session.designs.length) { show(i + 1); scrollTo({ top: 0, behavior: 'smooth' }); return; }
  if (session.exhausted || session.designs.length >= MAX_DESIGNS) { const n = $('dStatus'); if (n) { n.textContent = session.exhausted ? exhaustedMessage(session.designs.length, session.exhausted.twoFloors, session.exhausted) : cappedMessage(session.designs.length); n.classList.add('end'); n.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); } return; }
  const st = $('dStatus'), done = busy(true, st, 'أبحث لك عن توزيع مختلف عمّا عُرض…');
  try {
    let out = await extendInWorker(session, session.designs.length + 1, !!session.softEnd);
    if (out.softEnd && !out.added) { session = out.session; out = await extendInWorker(session, session.designs.length + 1, true); } // لا يختلف بوضوح غيرها: الأقرب بإعلانه
    done();
    if (out.error) { toast(out.error.message || 'تعذّر تصميم بديل.'); return; }
    const cur = session.current; session = out.session; session.current = cur; saveSession(localStorage, session);
    if (out.added) { show(session.designs.length - 1); scrollTo({ top: 0, behavior: 'smooth' }); }
    else { refreshNav(); const n = $('dStatus'); if (n) n.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }
  } catch (err) { done(); toast(err.message || 'تعذّر تصميم بديل.'); }
  finally { refreshNav(); }
}


function show(index) {
  // الجلسة (عدة ميغابايت نصًّا) تُكتب فقط إن تغيّر التصميم المعروض؛ من ولّد أو عدّل يحفظها قبل العرض
  if (session.current !== index) { session.current = index; saveSession(localStorage, session); }
  doc = currentDoc(session); model = analyzeDoc(doc); levelId = doc.levels[0].id;
  // الشمال الحقيقي (إن حُدّدت الأرض على الخريطة): لبوصلة المسقط ولما يُسلَّم للمجسم والمرسم؛ مستند الجلسة نفسه لا يُمسّ
  { const st = siteOf(session); trueNorth = st.source === 'map' ? st.north : null; } view = null; goal = null; inertia = null; focus = null;
  const d = session.designs[index], S = summarizeDoc(doc), req = session.input.requirements || {};
  const specs = [
    ['غرف النوم', displayOr(S.specs.bedrooms)], ['دورات المياه', displayOr(S.specs.baths)], ['المجالس', displayOr(S.specs.majlis)], ['الأدوار', displayOr(S.specs.floors)],
    ['مسطح البناء', fmt(S.specs.built) + ' م²'], ['أبعاد المبنى', `${fmt(S.specs.width)} × ${fmt(S.specs.depth)} م`], ['المداخل', displayOr(S.specs.entries)],
  ];
  const levels = doc.levels.length > 1 ? el('div', { class: 'seg', role: 'tablist' }, doc.levels.map(l => el('button', { 'data-level': l.id, class: l.id === levelId ? 'on' : '', onclick: () => { levelId = l.id; view = null; goal = null; inertia = null; document.querySelectorAll('[data-level]').forEach(b => b.classList.toggle('on', b.dataset.level === levelId)); paint(); } }, l.name))) : null;
  const zoneToggle = el('label', {}, el('input', { type: 'checkbox', id: 'zonesOn', checked: zonesOn, onchange: e => { zonesOn = e.target.checked; paint(); legend(); } }), 'تلوين المناطق');
  const siteToggle = el('label', {}, el('input', { type: 'checkbox', id: 'siteOn', checked: siteOn, onchange: e => { siteOn = e.target.checked; view = null; goal = null; inertia = null; paint(); paintSiteFacts(); } }), 'الأرض والارتدادات');
  const plan = el('div', { class: 'card plancard' },
    el('div', { class: 'planbar' }, levels, zoneToggle, siteToggle, el('div', { class: 'tools' }, el('button', { title: 'تكبير', 'aria-label': 'تكبير', onclick: () => zoom(1.25) }, '+'), el('button', { title: 'تصغير', 'aria-label': 'تصغير', onclick: () => zoom(.8) }, '−'), el('button', { title: 'ملاءمة', 'aria-label': 'ملاءمة', onclick: () => { goal = null; inertia = null; view = null; paint(); } }, '⤢'))),
    el('div', { class: 'focusbar', id: 'focusBar', hidden: true }, el('span', { id: 'focusText' }), el('button', { type: 'button', class: 'btn', onclick: () => setFocus(null) }, 'إلغاء الإضاءة')),
    el('div', { class: 'planwrap', id: 'planWrap' }, el('canvas', { id: 'plan', 'aria-label': 'مسقط التصميم' })),
    el('div', { class: 'legend', id: 'legend' }), el('p', { class: 'site-facts hint', id: 'siteFacts', hidden: true }));
  const ledger = ledgerFor(session, doc), done = ledger.filter(x => x.ok), miss = ledger.filter(x => !x.ok);
  const side = el('div', { class: 'actions card' },
    el('h2', {}, 'ما رأيك في هذا التصميم؟'),
    el('button', { class: 'btn gold', id: 'btnApprove', onclick: onApprove }, 'أعجبني — اعتمده واختر شكله الخارجي ←'),
    el('button', { class: 'btn', id: 'btnAnother', onclick: openShara }, 'لم يعجبني — أخبر شرعاء بما تريد تغييره'),
    session.designs.length >= 2 ? el('button', { class: 'btn', id: 'btnCompare', onclick: openCompare }, 'قارن بين تصميمين جنبًا إلى جنب') : null,
    session.designs.length >= 2 ? el('button', { class: 'btn', id: 'btnMerge', onclick: openMerge }, 'ادمج تصميمين في تصميم واحد') : null,
    el('button', { class: 'btn', id: 'btnRefine', onclick: onRefine }, 'حسّن هذا التصميم'),
    el('button', { class: 'btn', id: 'btnStudio', onclick: onStudio }, 'عدّل عليه بيدك في المرسم'),
    el('small', {}, 'بعد الاعتماد تسألك شرعاء عن الشكل الخارجي الذي تحبه، ثم يفتح العرض ثلاثي الأبعاد على واجهة بيتك، ومنه المخرجات (الإنشائي والكميات والتكلفة وكتاب المشروع).'));
  // سجل التنفيذ: كل بند من طلبك مقيس من المخطط نفسه، لا من نية المولّد
  const reqCard = el('div', { class: 'card ledger', id: 'ledger' }, el('h2', {}, 'هل نُفّذ طلبك؟'),
    ledger.length ? el('p', { class: 'score ' + (miss.length ? 'part' : 'full') }, miss.length ? `نُفّذ ${done.length} من ${ledger.length} بنود، وبقي ${miss.length}` : `نُفّذت كل البنود (${ledger.length})`) : el('p', { class: 'sub' }, 'لم تذكر طلبات مكانية أو مقاسات؛ طُبّقت الأعداد التي حددتها.'),
    ledger.length ? el('p', { class: 'sub hint' }, 'اضغط أي بند لترى موضعه في المسقط.') : null,
    miss.length ? el('ul', { class: 'tick' }, miss.map(x => el('li', ledgerAttrs(x, 'bad'), el('b', {}, x.text), x.why ? el('span', { class: 'why' }, x.why) : null))) : null,
    done.length ? el('ul', { class: 'tick' }, done.map(x => el('li', ledgerAttrs(x, 'good'), x.text, x.why ? el('span', { class: 'why' }, x.why) : null))) : null,
    miss.length ? el('p', { class: 'sub' }, 'اطلب تصميمًا آخر وسأبحث عن توزيع ينفّذ البنود الباقية، أو اكتب تعديلك لشرعاء.') : null,
    (req.unsupported || []).length ? el('ul', { class: 'tick' }, req.unsupported.map(t => el('li', { class: 'no' }, t))) : null);
  // مقترحات الإصلاح: كل ملاحظة بزر «نفّذ»؛ الموقع يعالجها بنفسه (ولو غيّر التوزيع كله) دون إسقاط رغبة للعميل، ويشرح ما تعذّر
  const props = fixProposals(session, doc), KIND = { request: 'من طلبك', custom: 'عرف سعودي افتراضي', review: 'ملاحظة الفحص' };
  const fixCard = props.length ? el('div', { class: 'card fixes', id: 'fixes' }, el('h2', {}, 'مقترحات لتحسين هذا التصميم'),
    el('p', { class: 'sub' }, `وجدت ${props.length} ${props.length === 1 ? 'ملاحظة' : 'ملاحظات'} يمكن علاجها. اضغط «نفّذ» وسأعالجها بنفسي — في موضعها إن أمكن، أو بتوزيع آخر إن لزم — دون أن أُسقط شيئًا مما طلبته، وأخبرك بما تعذّر وسببه.`),
    el('ul', { class: 'fixlist' }, props.map(p => el('li', { class: p.severity === 'error' ? 'bad' : 'warn' }, el('div', {}, el('span', { class: 'tag' }, KIND[p.kind]), el('b', {}, p.text), p.why ? el('span', { class: 'why' }, p.why) : null, el('span', { class: 'why' }, p.how === 'patch' ? 'يُعالَج في موضعه دون تغيير التوزيع.' : 'قد يحتاج توزيعًا آخر للغرف.')),
      el('button', { type: 'button', class: 'btn', 'data-fix': p.id, onclick: () => runFix(p.id) }, 'نفّذ')))),
    props.length > 1 ? el('button', { type: 'button', class: 'btn primary', id: 'fixAll', onclick: () => runFix('all') }, 'نفّذ كل المقترحات') : null,
    el('p', { class: 'sub', id: 'fixStatus', 'aria-live': 'polite' })) : null;
  // بيان ما تغيّر عن الطلب (أرض لم تتسع للبرنامج كاملًا): ما استُبعد وما دُمج وما صُغّر وسببه بالأرقام، وقرارات يضغطها العميل.
  // كله مقيس من المخطط المعروض وطلب العميل الأصلي؛ لا يُعرض إن طابق التصميم الطلب.
  const fitCard = renderFit(fitFor(session, doc));
  const concept=d.search?.conceptStudy;
  const conceptNote=concept?el('p',{class:'sub'},(concept.result==='matched'?'الفكرة المعمارية · ':'الفكرة التي دُرست · ')+concept.label+'. '+concept.reason+
    (concept.result==='fallback'?' البديل المعروض من مسار عزيز الحالي.':'')):null;
  const notes = el('div', { class: 'card' }, el('h2', {}, 'ملاحظات التصميم'),conceptNote, el('ul', { class: 'notes' }, [d.summary, ...(d.notes || [])].filter(Boolean).map(t => el('li', {}, t))),
    d.feedback?.changes?.length ? el('p', { class: 'sub' }, (d.feedback.merge ? '' : 'عدّلتُ هذا التصميم بناءً على: ') + d.feedback.changes.join('، ')) : null);
  const table = el('table', { class: 'rooms' }, el('thead', {}, el('tr', {}, el('th', {}, 'الفراغ'), doc.levels.length > 1 ? el('th', {}, 'الدور') : null, el('th', {}, 'الأبعاد (م)'), el('th', {}, 'المساحة (م²)'), el('th', {}, 'المنطقة'))),
    el('tbody', {}, S.rooms.filter(r => r.area >= 2).map(r => el('tr', {}, el('td', {}, el('span', { class: 'z', style: `background:${ZONES[r.zone].color}` }), r.name), doc.levels.length > 1 ? el('td', {}, r.level) : null, el('td', { class: 'num' }, `${fmt(r.l)} × ${fmt(r.w)}`), el('td', { class: 'num' }, fmt(r.area)), el('td', {}, ZONES[r.zone].label)))),
    el('tfoot', {}, el('tr', {}, el('th', {}, 'إجمالي المساحات الصافية'), doc.levels.length > 1 ? el('th', {}) : null, el('th', {}), el('th', { class: 'num' }, fmt(S.specs.net)), el('th', {}))));
  // الشمس والتوجيه: درجة كل تصميم في الجلسة (شارة على أزراره، والأعلى «الأفضل توجيهًا»)، وبطاقتا الاشتراطات والشمس للتصميم المعروض
  let badges = []; try { badges = orientationBadges(session); } catch { badges = []; }
  const bd = badges[index] || null, orient = b => (b && b.score !== null ? el('span', { class: 'ori' + (b.best ? ' best' : ''), title: (b.best ? 'الأفضل توجيهًا بين تصاميمك. ' : '') + b.lines.join(' ') }, (b.best ? '★ ' : '') + 'توجيه ' + b.score) : null);
  // درجة المطابقة المفسَّرة: تُقرأ من سجل التصميم (حُسبت في عامل التوليد)، وما فاتته الدرجة تُحسب لاحقًا وقت الفراغ فلا يتأخر العرض
  const scoreOf = i => session.designs[i]?.score || null, top = rankedIndexes(session)[0];
  const sc = scoreOf(index) || (() => { const v = scoreDesign(session, d); if (v) d.score = v; return v; })();
  const scBadge = i => { const v = scoreOf(i); return v ? el('span', { class: 'ori sc-b' + (i === top && session.designs.length > 1 ? ' best' : ''), title: 'درجة المطابقة: ' + v.total + '/100 — ' + v.grade }, (i === top && session.designs.length > 1 ? '★ ' : '') + v.total) : null; };
  const nav = navBlock(index, badges);
  const fbCard = d.fallback ? el('div', { class: 'card fallback-note', id: 'fallbackNote', role: 'note' }, el('h2', {}, 'بديل بصالة أضيق من المعتاد'), el('p', {}, d.fallback.text)) : null;
  const scoreBox = scoreCard(sc, index === top && session.designs.length > 1);
  if (session.designs.some(x => !x.score)) { const idle = globalThis.requestIdleCallback || (f => setTimeout(f, 300)); idle(() => { let changed = false; for (const x of session.designs) if (!x.score) { x.score = scoreDesign(session, x); changed = changed || !!x.score; } if (changed && session.current === index) { const h = document.querySelector('.dnav'); if (h) { [...h.querySelectorAll('button[data-design]')].forEach(b => { const i = +b.dataset.design, v = session.designs[i].score; if (v && !b.querySelector('.sc-b')) b.insertBefore(Object.assign(document.createElement('span'), { className: 'ori sc-b', textContent: String(v.total) }), b.querySelector('.ori')); }); } } }); }
  const best = badges.find(b => b.best && b.index !== index) || null;
  const orientLine = bd && bd.score !== null ? el('div', { class: 'orient', id: 'orientBadge' }, el('a', { class: 'ori-badge ' + (bd.score >= 75 ? 'good' : bd.score >= 55 ? 'mid' : 'low'), href: '#sunCard' }, `التوجيه: ${bd.score}/100`), el('span', {}, bd.lines.join(' ')),
    bd.best ? el('span', { class: 'tag' }, 'الأفضل توجيهًا بين تصاميمك') : best ? el('button', { type: 'button', class: 'btn', id: 'bestOrient', onclick: () => { show(best.index); scrollTo({ top: 0, behavior: 'smooth' }); } }, `اعرض الأفضل توجيهًا: التصميم ${best.index + 1} (${best.score})`) : null) : null;
  let regsCard = null, sunBox = null;
  try { regsCard = municipalCard(session, doc); } catch { regsCard = null; }
  try { sunBox = sunCard(session, doc, { onShow: i => { show(i); scrollTo({ top: 0, behavior: 'smooth' }); }, onAsk: t => { openShara(); $('fbText').value = t; $('fbText').focus(); } }); } catch { sunBox = null; }
  const replyCard = sharaReply(d.feedback);
  // replaceChildren يحوّل null إلى النص «null»؛ بطاقة الرد تُمرَّر فقط إن وُجدت
  $('main').replaceChildren(
    ...(replyCard ? [replyCard] : []),
    el('div', { class: 'titlebar' }, el('div', {}, el('h1', {}, index === 0 ? 'تصميمك الأولي' : 'التصميم ' + (index + 1)), el('div', { class: 'sub' }, 'مسقط مبدئي قابل للتعديل؛ الأبعاد بين محاور الجدران والمساحات صافية من داخل الجدران.'), orientLine)),
    nav,
    ...(fbCard ? [fbCard] : []),
    el('section', { class: 'specs', 'aria-label': 'المواصفات' }, specs.map(([k, v]) => el('div', { class: 'spec' }, el('b', {}, v), el('span', {}, k)))),
    el('div', { class: 'grid' }, plan, el('div', { id: 'azizHost', class: 'az-host' }), el('div', { class: 'actions', style: 'gap:16px' }, side, ...(scoreBox ? [scoreBox] : []), ...(fixCard ? [fixCard] : []), reqCard, el('div', { id: 'reviewHost' }), el('div', { id: 'lockHost' }), el('div', { id: 'whatIfHost' }))),
    ...(fitCard ? [fitCard] : []),
    ...(sunBox ? [sunBox] : []), ...(regsCard ? [regsCard] : []),
    architecturalExperienceCard(session, i => { show(i); document.getElementById('architectureExperience')?.scrollIntoView({block:'nearest'}); }),
    el('div', { class: 'cols' }, el('div', { class: 'card' }, el('h2', {}, 'جدول الفراغات'), table), notes));
  legend(); bindPlan(); paint(); paintSiteFacts(); reviewFocus = null; reviewDecided = new Set(); paintReview(); paintLocks(); paintWhatIf(); paintAziz(); watchReviewVisibility();
}

/** بطاقة «درجة المطابقة»: الدرجة، «لماذا؟» بجملتين من القياسات نفسها، وأشرطة المؤشرات السبعة (كل مؤشر يشرح نفسه عند المرور عليه). */
function scoreCard(sc, isTop) {
  if (!sc) return null;
  const band = v => (v >= 75 ? 'good' : v >= 55 ? 'mid' : 'low');
  return el('div', { class: 'card scorecard', id: 'scoreCard' },
    el('h2', {}, 'درجة مطابقة هذا التصميم'),
    el('div', { class: 'sc-total ' + band(sc.total) }, el('b', {}, sc.total + '/100'), el('span', {}, sc.grade), isTop ? el('span', { class: 'tag' }, 'الأعلى بين بدائلك') : null),
    el('div', { class: 'sc-why', id: 'scoreWhy' }, el('b', {}, 'لماذا؟'), el('p', {}, sc.why[0]), el('p', {}, sc.why[1])),
    el('ul', { class: 'sc-parts' }, sc.parts.map(p => el('li', { title: p.score >= 70 ? p.good : p.bad, 'data-part': p.id }, el('span', { class: 'sc-l' }, p.label), el('span', { class: 'sc-bar' }, el('i', { class: band(p.score), style: `width:${p.score}%` })), el('span', { class: 'sc-n' }, String(p.score))))),
    el('p', { class: 'sub' }, 'مركّبة من مؤشرات تُقاس من المخطط المرسوم نفسه؛ الأوزان افتراض تصميمي من الميزان، والدرجة للمقارنة بين بدائلك لا حكم مطلق على العمارة.'));
}

/** بطاقة «بيان ما تغيّر عن طلبك»: تظهر فقط إن اختلف المخطط عن الطلب. */
function renderFit(st) {
  if (!st || !st.items.length) return null;
  const f = st.facts, GROUPS = [['floors', 'عدد الأدوار'], ['drop', 'استُبعد'], ['merge', 'دُمج'], ['shrink', 'صُغّر']];
  const factLine = f ? `أرضك ${fmt(f.plotW)} × ${fmt(f.plotD)} م. بعد الارتدادات (${fmt(f.sideSetbacks[0])} + ${fmt(f.sideSetbacks[1])} م على الجانبين، و${fmt(f.depthSetbacks[0])} + ${fmt(f.depthSetbacks[1])} م أمامًا وخلفًا) يبقى للبناء ${fmt(f.W)} × ${fmt(f.D)} م = ${fmt(f.area)} م² للدور${st.need ? `، وبرنامجك بالمقاسات المعتادة يحتاج نحو ${fmt(st.need)} م²` : ''}.` : null;
  const item = i => el('li', { class: 'fit-' + i.kind, 'data-fit': i.id },
    el('div', {}, el('span', { class: 'tag' }, i.asked ? 'من طلبك' : 'افتراض لم تطلبه'), el('b', {}, i.text),
      i.kind === 'shrink' ? el('span', { class: 'num' }, `من ${fmt(i.from)} إلى ${fmt(i.to)} م²`) : i.kind !== 'floors' && i.from !== i.to && i.unit ? el('span', { class: 'num' }, `طلبك ${fmt(i.from)} ← في التصميم ${fmt(i.to)}`) : null,
      i.why ? el('span', { class: 'why' }, i.why) : null),
    i.actions?.length ? el('div', { class: 'fit-acts' }, i.actions.map(a => el('button', { type: 'button', class: 'btn', 'data-decision': a.id, onclick: () => runDecision(a.id) }, a.label))) : null);
  return el('section', { class: 'card fit', id: 'fitCard', 'aria-label': 'بيان ما تغيّر عن طلبك' },
    el('h2', {}, 'بيان ما تغيّر عن طلبك'),
    el('p', { class: 'sub' }, 'صمّمت لك بيتًا سليمًا على أرضك، لكن لم أجد توزيعًا يضم كل ما طلبته كما هو. هذا ما تغيّر وسببه، والقرار لك: اضغط أي خيار وأعيد التصميم حوله.'),
    factLine ? el('p', { class: 'fit-facts' }, factLine) : null,
    GROUPS.map(([k, title]) => { const list = st.items.filter(i => i.kind === k); return list.length ? el('div', { class: 'fit-group' }, el('h3', {}, `${title} (${list.length})`), el('ul', { class: 'fitlist' }, list.map(item))) : null; }),
    st.decisions.length ? el('div', { class: 'fit-decide' }, el('h3', {}, 'أو قرّر أنت ما يُخفَّف'), el('div', { class: 'fit-acts' }, st.decisions.map(a => el('button', { type: 'button', class: 'btn primary', 'data-decision': a.id, onclick: () => runDecision(a.id) }, a.label)))) : null,
    el('p', { class: 'sub', id: 'fitStatus', 'aria-live': 'polite' }),
    el('p', { class: 'sub hint' }, 'كل بند هنا مقيس من المخطط المعروض نفسه. «لم أجد توزيعًا» تعني أن مولّد الميزان لم يجد، لا أن أرضك لا تصلح؛ ويمكنك دائمًا التعديل بيدك في المرسم.'));
}
/** قرار العميل: يعيد الموقع التوليد حوله ويحدّث البيان؛ إن تعذّر لا يتغير التصميم ويُذكر السبب. */
async function runDecision(id, approve = false) {
  const st = $('fitStatus'), btns = [...document.querySelectorAll('#fitCard button')];
  btns.forEach(b => { b.disabled = true; }); if (st) st.textContent = 'أعيد التصميم حول قرارك…';
  await new Promise(r => setTimeout(r, 30));
  try {
    const out = await applyFitDecision(session, id, { approveProposal: approve });
    if (!out.changed) {
      if (st) {
        st.textContent = 'لم أغيّر تصميمك: ' + out.reply.failed.map(f => `${f.text} — ${f.why}`).join(' ');
        const pr = out.reply.proposal;
        if (pr?.needsApproval) {
          st.append(' ', el('span', {}, 'هذا القرار لا يتسع مع بقية طلباتك إلا بتخفيف: ' + [...(pr.relaxedAsked || []), ...(pr.floorsChanged ? [`عدد الأدوار من ${pr.floorsAsked} إلى ${pr.floors}`] : [])].join('، ') + '.'),
            el('button', { type: 'button', class: 'btn gold', 'data-proposal-approve': id, onclick: () => runDecision(id, true) }, 'أعتمد هذا التخفيف وأعِد التصميم'));
        }
      }
      btns.forEach(b => { b.disabled = false; }); return;
    }
    session = out.session; saveSession(localStorage, session); show(session.current);
    toast('نفّذت قرارك — التفاصيل أعلى الصفحة'); scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) { if (st) st.textContent = 'تعذّر تنفيذ القرار: ' + (e.message || 'خطأ غير معروف') + ' لم أغيّر تصميمك.'; btns.forEach(b => { b.disabled = false; }); }
}

// ------------------------------------------------------------------------------------------ «حسّن هذا التصميم»
// المحسِّن (design-refine.mjs) يجرّب تعديلات صغيرة آمنة في العامل، ويعرض النتيجة قبل/بعد بالأرقام؛ العميل يقرر: «اعتمد التحسين» يضيفه تصميمًا جديدًا، و«أبقِ الأصل» يتركه كما هو. لا استبدال صامت.
const signed = v => (v > 0 ? '+' + v : v < 0 ? '−' + Math.abs(v) : '0');
/** جدول قبل/بعد لكل مؤشر مع المجموع (RTL). */
function refineTable(table, total) {
  return el('table', { class: 'rooms rf-table' }, el('thead', {}, el('tr', {}, el('th', {}, 'المؤشر'), el('th', {}, 'قبل'), el('th', {}, 'بعد'), el('th', {}, 'الفرق'))),
    el('tbody', {}, table.map(r => el('tr', { 'data-part': r.id }, el('td', {}, r.label), el('td', { class: 'num' }, String(r.before)), el('td', { class: 'num' }, String(r.after)), el('td', { class: 'num ' + (r.diff > 0 ? 'rf-up' : 'rf-same') }, signed(r.diff))))),
    el('tfoot', {}, el('tr', {}, el('th', {}, 'المجموع من 100'), el('th', { class: 'num' }, String(total.before)), el('th', { class: 'num' }, String(total.after)), el('th', { class: 'num rf-up' }, signed(total.after - total.before)))));
}
function refineBody(res) {
  return [refineTable(res.table, res.total),
    el('p', { class: 'sub' }, 'ما تغيّر:'), el('ul', { class: 'tick' }, res.changes.map(c => el('li', { class: 'good' }, c.text))),
    res.rooms?.length ? el('p', { class: 'sub' }, 'المساحات المتغيرة: ' + res.rooms.map(r => `«${r.name}» ${fmt(r.before)} ← ${fmt(r.after)} م²`).join('؛ ')) : null];
}
function refineReply(r) {
  const f = r.refine;
  return el('section', { class: 'card shara-reply', id: 'sharaReply', 'aria-live': 'polite' },
    el('div', { class: 'who' }, el('div', { class: 'av' }, 'ش'), el('div', {}, el('b', {}, 'شرعاء: '), `هذا التصميم محسَّن عن التصميم ${f.from} بتعديلات صغيرة آمنة (تشابه بصري ${Math.round(f.sim * 100)}٪، والتصميم ${f.from} باقٍ كما هو). لم تُكسر مطابقة بلدية ولا بند من طلبك ولم ينخفض أي مؤشر.`)),
    ...refineBody(f));
}
async function onRefine() {
  if (pending()) { toast('ما زلت أنفّذ طلبك السابق؛ انتظر حتى ينتهي.'); return; }
  const idx = session.current, snap = session;
  $('refineCard')?.remove();
  const st = el('p', { class: 'sub', id: 'refineStatus', role: 'status', 'aria-live': 'polite' }), card = el('section', { class: 'card shara-reply', id: 'refineCard', 'aria-live': 'polite', 'aria-label': 'تحسين التصميم' },
    el('div', { class: 'who' }, el('div', { class: 'av' }, 'ش'), el('div', {}, el('b', {}, 'شرعاء: '), `أجرّب على التصميم ${idx + 1} تعديلات صغيرة (حتى ${REFINE_LIMITS.maxCandidates} تعديلًا) وأقبل ما يرفع درجته ${REFINE_LIMITS.minGain} نقطة على الأقل دون أن ينخفض أي مؤشر أو تتأثر البلدية أو طلبك.`)), st);
  $('main').prepend(card); card.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  const done = busy(true, st, 'أبحث عن تعديلات صغيرة آمنة…');
  try {
    const res = await withBg(() => refineInWorker(session, idx)); done();
    if (session.designs[idx]?.doc !== snap.designs[idx]?.doc || session.current !== idx) { card.remove(); return; }
    if (res.status !== 'improved') {
      st.replaceWith(el('p', { id: 'refineNone', class: 'refine-none' }, res.reason), el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', id: 'refineKeep', onclick: () => card.remove() }, 'حسنًا')));
      return;
    }
    st.replaceWith(...refineBody(res), el('p', { class: 'sub hint' }, `الاعتماد يضيف التحسين تصميمًا جديدًا (رقم ${session.designs.length + 1}) إلى قائمتك؛ الأصل (رقم ${idx + 1}) لا يُستبدل ولا يُمسّ.`),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn gold', id: 'refineApply', onclick: () => { const before = parseDoc(session.designs[idx].doc); session = applyRefinement(session, idx, res, { maxDesigns: MAX_DESIGNS }); saveSession(localStorage, session); try { lastImpact = { design: session.current, result: { status: 'applied', report: impactReport(before, parseDoc(session.designs[session.current].doc), { requirementsBefore: session.input.requirements || {}, land: session.input.land || {}, locks: session.locks || [] }) } }; } catch { lastImpact = null; } show(session.current); toast('أُضيف التصميم المحسَّن — التفاصيل أعلى الصفحة'); scrollTo({ top: 0, behavior: 'smooth' }); } }, 'اعتمد التحسين'),
        el('button', { type: 'button', class: 'btn ghost', id: 'refineKeep', onclick: () => card.remove() }, 'أبقِ الأصل')));
  } catch (e) { done(); st.textContent = 'تعذّر التحسين: ' + (e.message || 'خطأ غير معروف') + ' لم أغيّر تصميمك.'; }
}

/** تنفيذ مقترح إصلاح (أو كلها): النتيجة تصميم جديد يُعرض مع رد شرعاء بما عولج وما تعذّر وسببه. */
async function runFix(id) {
  if (pending()) { toast('ما زلت أنفّذ طلبك السابق؛ انتظر حتى ينتهي.'); return; }
  const st = $('fixStatus'), btns = [...document.querySelectorAll('#fixes button')], mine = btns.find(b => (id === 'all' ? b.id === 'fixAll' : b.dataset.fix === id)), label = mine?.textContent;
  // التنفيذ في عامل خارج الخيط الرئيسي: الصفحة تبقى تستجيب (تمرير، تكبير المسقط) والمؤشر يعدّ الثواني الفعلية
  const done = busy(true, st, 'أعالج الملاحظات… قد أجرّب عدة توزيعات.'); if (mine) mine.textContent = 'جارٍ التنفيذ…';
  const restore = () => { done(); if (mine) mine.textContent = label; };
  try {
    const out = await withBg(() => fixInWorker(session, id));
    if (!out.changed) { restore(); if (st) st.textContent = out.reply.failed.length ? 'لم أجد علاجًا: ' + out.reply.failed.map(f => `«${f.text}» — ${f.why}`).join(' ') : 'لا شيء يحتاج علاجًا.'; return; }
    done();
    session = out.session; saveSession(localStorage, session); show(session.current);
    toast(out.reply.failed.length ? `عالجت ${out.reply.fixed.length} وتعذّر ${out.reply.failed.length} — التفاصيل أعلى الصفحة` : 'عالجت الملاحظات — التفاصيل أعلى الصفحة'); scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) { restore(); if (st) st.textContent = 'تعذّر تنفيذ المقترح: ' + (e.message || 'خطأ غير معروف') + ' لم أغيّر تصميمك.'; }
}
/**
 * حالة «جارٍ التنفيذ» للصفحة: تُعطَّل أزرار الأفعال (حتى لا يبدأ طلبان على الجلسة نفسها) ويظهر نص الحالة مع الثواني المنقضية.
 * تعيد دالة الإنهاء (تعيد الأزرار كما كانت).
 */
function busy(on, statusNode, text) {
  const btns = [...document.querySelectorAll('.actions button, #fixes button, .history button, .dnav button, #fbGo, #mgGo')].filter(b => !b.disabled);
  btns.forEach(b => { b.disabled = true; }); document.body.dataset.busy = '1';
  const stop = ticking(statusNode, text);
  return () => { stop(); btns.forEach(b => { b.disabled = false; }); delete document.body.dataset.busy; };
}

/** رد شرعاء على آخر طلب: ما نفّذته، وما لم أستطع وسببه، وما لم أفهمه — بلا ادّعاء. */
function sharaReply(fb) {
  const r = fb?.reply; if (!r) return null;
  if (r.refine) return refineReply(r);
  if (r.merge) return mergeReply(r);
  if (r.decision) return decisionReply(r);
  const head = r.fixRun ? (r.relayout ? 'غيّرت توزيع الغرف لأعالج الملاحظات، وأبقيت كل ما طلبته محققًا.' : 'عالجت الملاحظات على توزيعك نفسه دون تغييره.') : r.unchanged ? 'التصميم الحالي يحقق طلبك أصلًا، فلم أغيّر فيه شيئًا.' : r.kept ? 'أبقيت توزيعك نفسه وطبّقت التعديل عليه.' : r.altAsk || fb.picks?.includes('layout') || (!fb.text && !fb.picks?.length) ? 'هذا توزيع مختلف كما طلبت، وليس تكرارًا لأي تصميم عرضته عليك.' : 'لم يكن ممكنًا تنفيذ طلبك على التوزيع نفسه، فغيّرت التوزيع لأحققه.';
  const li = (cls, t, why) => el('li', { class: cls }, t, why ? el('span', { class: 'why' }, why) : null);
  return el('section', { class: 'card shara-reply', id: 'sharaReply', 'aria-live': 'polite' },
    el('div', { class: 'who' }, el('div', { class: 'av' }, 'ش'), el('div', {}, el('b', {}, 'شرعاء: '), head)),
    (r.done.length || r.picks.length) ? el('ul', { class: 'tick' }, [...r.picks.map(t => li('good', t)), ...r.done.map(t => li('good', t))]) : null,
    r.failed.length ? el('div', {}, el('p', { class: 'sub' }, 'لم أستطع تنفيذه في هذه الأرض مع بقية طلباتك:'), el('ul', { class: 'tick' }, r.failed.map(x => li('bad', x.text, x.why)))) : null,
    r.unclear.length ? el('div', {}, el('p', { class: 'sub' }, 'لم أفهم هذه العبارات فلم أطبّقها؛ اكتبها بصيغة مباشرة (مثل: «المطبخ في الخلف»):'), el('ul', { class: 'tick' }, r.unclear.map(t => li('no', '«' + t + '»')))) : null,
    r.unsupported.length ? el('ul', { class: 'tick' }, r.unsupported.map(t => li('no', t))) : null);
}

/** رد شرعاء على قرار العميل في بيان الاتساع: ما عاد، وما خُفّف في المقابل، مقيسًا من المخططين. */
function decisionReply(r) {
  const li = (cls, t, why) => el('li', { class: cls }, t, why ? el('span', { class: 'why' }, why) : null);
  return el('section', { class: 'card shara-reply', id: 'sharaReply', 'aria-live': 'polite' },
    el('div', { class: 'who' }, el('div', { class: 'av' }, 'ش'), el('div', {}, el('b', {}, 'شرعاء: '), `نفّذت قرارك «${r.decision}» وأعدت التصميم حوله.${r.left ? ' البيان المحدَّث أسفل المواصفات.' : ' التصميم الآن يطابق طلبك؛ لم يبقَ في البيان شيء.'}`)),
    r.back?.length ? el('div', {}, el('p', { class: 'sub' }, 'عاد إلى التصميم:'), el('ul', { class: 'tick' }, r.back.map(t => li('good', t)))) : null,
    r.undone?.length ? el('p', { class: 'sub' }, `قرارك هذا يتعارض مع تثبيتك السابق لـ${r.undone.map(t => '«' + t + '»').join(' و')} على هذه الأرض؛ قدّمتُ قرارك الأحدث وتراجعت عن ذاك التثبيت.`) : null,
    r.cost?.length ? el('div', {}, el('p', { class: 'sub' }, 'وتغيّر معه في البيان:'), el('ul', { class: 'tick' }, r.cost.map(t => li('no', t)))) : null,
    r.failed?.length ? el('ul', { class: 'tick' }, r.failed.map(x => li('bad', x.text, x.why))) : null);
}

/** رد شرعاء على الدمج: ما بقي في موضعه من كل تصميم، مقيسًا من المخطط الناتج. */
function mergeReply(r) {
  const [a, b] = r.merge, list = (title, items) => items.length ? el('div', {}, el('p', { class: 'sub' }, title), el('ul', { class: 'tick' }, items.map(t => el('li', { class: 'good' }, t)))) : null;
  return el('section', { class: 'card shara-reply', id: 'sharaReply', 'aria-live': 'polite' },
    el('div', { class: 'who' }, el('div', { class: 'av' }, 'ش'), el('div', {}, el('b', {}, 'شرعاء: '), `دمجت التصميم ${a} والتصميم ${b} في توزيع سليم جديد؛ يشبه الأول بنسبة ${r.simA}٪ والثاني بنسبة ${r.simB}٪.`)),
    list(`من التصميم ${a} وحده (في موضعه هناك):`, r.fromA),
    list(`من التصميم ${b} وحده (في موضعه هناك):`, r.fromB),
    r.both.length ? el('p', { class: 'sub' }, `وبقي في موضعه المشترك بين التصميمين ${r.both.length} فراغًا.`) : null,
    !r.fromA.length || !r.fromB.length ? el('p', { class: 'sub' }, `لم أجد توزيعًا سليمًا يأخذ من التصميم ${!r.fromA.length ? a : b} شيئًا لا يشترك فيه مع الآخر؛ أخذت منه مواضعه المشتركة.`) : null,
    r.fresh.length ? el('p', { class: 'sub' }, 'فراغات في مواضع جديدة لتستقيم الحركة: ' + r.fresh.join('، ')) : null);
}
function openMerge() {
  const box = $('mgList'); box.replaceChildren(...session.designs.map((x, i) => el('label', { class: 'mg-item' }, el('input', { type: 'checkbox', value: String(i), onchange: () => { const on = [...box.querySelectorAll('input:checked')]; if (on.length > 2) on.find(c => c.value !== String(i)).checked = false; $('mgGo').disabled = box.querySelectorAll('input:checked').length !== 2; } }),
    el('span', {}, el('b', {}, 'التصميم ' + (i + 1)), ' — ', x.summary || 'تصميم'))));
  const cur = box.querySelector(`input[value="${session.current}"]`); if (cur) cur.checked = true;
  $('mgGo').disabled = true; $('mgStatus').textContent = ''; $('merge').hidden = false;
}
$('mgClose').addEventListener('click', () => { $('merge').hidden = true; });
$('mgGo').addEventListener('click', async () => {
  const [a, b] = [...document.querySelectorAll('#mgList input:checked')].map(c => Number(c.value));
  if (pending()) { $('mgStatus').textContent = 'ما زلت أنفّذ طلبك السابق؛ انتظر حتى ينتهي.'; return; }
  const done = busy(true, $('mgStatus'), 'أدمج التصميمين… أبحث عن توزيع سليم يأخذ من كليهما.'); $('mgGo').textContent = 'جارٍ الدمج…';
  const end = () => { done(); $('mgGo').textContent = 'ادمج التصميمين'; };
  try {
    const out = await withBg(() => mergeInWorker(session, a, b)); end();
    session = out.session; saveSession(localStorage, session);
    $('merge').hidden = true; show(session.current); toast('تم الدمج — التفاصيل أعلى الصفحة'); scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) { end(); $('mgStatus').textContent = err.message || 'تعذّر الدمج.'; $('mgGo').disabled = false; }
});

/** مقارنة تصميمين جنبًا إلى جنب: المسقطان مع تظليل ما تغيّر موضعه، وأهم الفروق، وجدول المواصفات. */
function openCompare() {
  const opts = session.designs.map((x, i) => el('option', { value: String(i) }, 'التصميم ' + (i + 1)));
  const sa = $('cmpA'), sb = $('cmpB');
  sa.replaceChildren(...opts.map(o => o.cloneNode(true))); sb.replaceChildren(...opts.map(o => o.cloneNode(true)));
  const cur = session.current, other = cur === 0 ? 1 : cur - 1;
  sa.value = String(Math.min(cur, other)); sb.value = String(Math.max(cur, other));
  $('compare').hidden = false; renderCompare();
}
const cmpCell = (v, u) => (typeof v === 'number' ? `${fmt(v)}${u ? ' ' + u : ''}` : `${v ?? '—'}${u && v ? ' ' + u : ''}`);
function compareLevelOf(d) { return d.levels[0].id; }
function drawMini(canvas, d, highlight) {
  const r = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), W = Math.max(10, r.width), H = Math.max(10, r.height);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const lid = $('cmpLevel').value && d.levels.some(l => l.id === $('cmpLevel').value) ? $('cmpLevel').value : compareLevelOf(d);
  const m = analyzeDoc(d), lv = m.levelById.get(lid), b = docBounds(d, lid);
  renderPlan(ctx, { theme: REVIEW_PLAN_THEME, doc: d, levelId: lid, view: fitView({ x0: b.x0 - 1.5, y0: b.y0 - 1.5, x1: b.x1 + 1.5, y1: b.y1 + 1 }, W, H, 14), W, H,
    analysis: lv ? { rooms: lv.rooms, gaps: [], exteriorWallIds: exteriorWallIds(lv.analysis) } : null,
    flags: { grid: false, dims: false, areas: true, fixtures: false, underlay: false, roomDims: false, compass: false, scaleBar: false, floors: false },
    roomFill: rm => (highlight.has(rm.label?.name) ? '#e2b27e' : '#f3efe8') });
}
function renderCompare() {
  const ia = Number($('cmpA').value), ib = Number($('cmpB').value);
  if (ia === ib) { $('cmpBody').hidden = true; $('cmpMsg').textContent = 'اختر تصميمين مختلفين.'; return; }
  $('cmpBody').hidden = false; $('cmpMsg').textContent = '';
  const A = parseDoc(session.designs[ia].doc), B = parseDoc(session.designs[ib].doc);
  const mkLedger = i => { try { return ledgerFor({ ...session, current: i }, parseDoc(session.designs[i].doc)); } catch { return []; } };
  const c = compareDesigns(A, B, { ledgerA: mkLedger(ia), ledgerB: mkLedger(ib), nameA: String(ia + 1), nameB: String(ib + 1) });
  const lvSel = $('cmpLevel'), levels = A.levels.length > 1 || B.levels.length > 1 ? (A.levels.length >= B.levels.length ? A : B).levels : [];
  if (levels.length) { if (!lvSel.options.length) lvSel.replaceChildren(...levels.map(l => el('option', { value: l.id }, l.name))); lvSel.parentElement.hidden = false; } else { lvSel.replaceChildren(); lvSel.parentElement.hidden = true; }
  $('cmpTitleA').textContent = `التصميم ${ia + 1}`; $('cmpTitleB').textContent = `التصميم ${ib + 1}`;
  $('cmpThA').textContent = `التصميم ${ia + 1}`; $('cmpThB').textContent = `التصميم ${ib + 1}`; $('cmpPick').textContent = `اعرض التصميم ${ib + 1}`;
  $('cmpSim').textContent = `يتشابهان بنسبة ${c.sim}٪ في مواضع الفراغات. المظلل: ما تغيّر موضعه بين التصميمين.`;
  $('cmpHead').replaceChildren(...c.headlines.map(t => el('li', {}, t)));
  $('cmpRows').replaceChildren(...c.rows.map(r => el('tr', {}, el('td', {}, r.label), el('td', { class: 'num' }, cmpCell(r.a, r.unit)), el('td', { class: 'num' }, cmpCell(r.b, r.unit)),
    el('td', { class: 'num ' + (r.diff > 0 ? 'up' : r.diff < 0 ? 'down' : '') }, r.diff === null || r.diff === 0 ? '—' : `${r.diff > 0 ? '+' : ''}${fmt(r.diff)}`))));
  requestAnimationFrame(() => { drawMini($('cmpCanA'), A, new Set(c.moved.a)); drawMini($('cmpCanB'), B, new Set(c.moved.b)); });
  // الناقد المعماري: حكم مسبَّب من المقاييس نفسها (الإلزامي أولًا ثم درجة الميزان)، ومفاضلات كل تصميم
  const host = $('cmpCritic'); host.replaceChildren(el('p', { class: 'hint' }, 'أقارن بالمقاييس…'));
  setTimeout(() => { try {
    const ctx = reviewContext(), na = `التصميم ${ia + 1}`, nb = `التصميم ${ib + 1}`;
    const k = critique(profileOf(session, session.designs[ia].doc, { reviewCtx: ctx }), profileOf(session, session.designs[ib].doc, { reviewCtx: ctx }), { a: na, b: nb });
    host.replaceChildren(el('h3', {}, 'رأي الناقد المعماري'), el('p', { class: 'cmp-verdict' }, k.headline), k.note ? el('p', { class: 'hint' }, k.note) : '',
      el('div', { class: 'cmp-strengths' }, el('div', {}, el('b', {}, `ما يتميز به ${na}`), el('ul', {}, (k.strengths.a.length ? k.strengths.a : ['لا تفوّق مقيس']).map(t => el('li', {}, t)))),
        el('div', {}, el('b', {}, `ما يتميز به ${nb}`), el('ul', {}, (k.strengths.b.length ? k.strengths.b : ['لا تفوّق مقيس']).map(t => el('li', {}, t))))),
      k.unmeasured.length ? el('p', { class: 'hint' }, 'غير متحقق: ' + k.unmeasured.join('، ')) : '');
    // المفاضلات بين كل البدائل المعروضة (لا وزن جديد): من لا يتفوق عليه بديل آخر في كل المحاور
    if (session.designs.length >= 3) {
      // المحاور الموسعة: إضاءة كل غرفة، فصل الضيف والأسرة، الطعام، المطبخ، الحركة، الكفاءة، البحر الإنشائي التقريبي، طلبات العميل؛
      // المحور الذي لا قيمة له في أي بديل غير منطبق ويُعلن
      const profs = session.designs.map((d, i) => ({ index: i, profile: profileOf(session, d.doc, { reviewCtx: ctx }) }));
      const axes = PARETO_AXES_FULL.filter(ax => profs.some(p => ax.get(p.profile) != null)), na = PARETO_AXES_FULL.filter(ax => !axes.includes(ax)).map(ax => ax.label);
      const pf = { ...paretoFront(profs, axes), notApplicable: na };
      const nm = i => `التصميم ${i + 1}`;
      host.append(el('div', { class: 'cmp-pareto', id: 'cmpPareto' }, el('b', {}, 'أفضل المفاضلات بين كل البدائل'),
        el('p', {}, pf.front.length ? `لا يتفوق عليها غيرها في ${pf.axes.join('، ')}: ${pf.front.map(nm).join('، ')}.` : 'لا بديل مكتمل القياس.'),
        el('ul', {}, pf.explain.map(x => el('li', {}, el('b', {}, nm(x.index) + ': '), x.wins.length ? 'يتفوق في ' + x.wins.join('، ') : x.sole ? 'الوحيد الذي لم يتفوق عليه بديل آخر' : 'لا يتصدر محورًا بعينه، ولا يتفوق عليه غيره في كل المحاور', x.dominates?.length ? ' — ' + x.dominates.map(d => `أفضل من ${nm(d.index)} في ${d.axes.join('، ')}`).join('؛ ') : '', x.concedes.length ? ' — ويتنازل عن ' + x.concedes.map(c => `${c.axis} (${c.mine} مقابل ${c.theirs} في ${nm(c.other)})`).join('، ') : ''))),
        pf.dominated.length ? el('p', { class: 'hint' }, pf.dominated.map(x => `${nm(x.index)}: يساويه أو يتفوق عليه ${x.by.map(nm).join(' و')} في كل المحاور (ويتفوق في واحد على الأقل)`).join(' · ')) : '',
        pf.rejected.length ? el('p', { class: 'hint' }, 'مستبعد لمخالفة إلزامية: ' + pf.rejected.map(nm).join('، ')) : '',
        pf.review.length ? el('p', { class: 'hint' }, 'يحتاج مراجعة (محور غير مقيس، لا يُعدّ ناجحًا): ' + pf.missing.map(x => `${nm(x.index)} (${x.axes.join('، ')})`).join('؛ ')) : '',
        pf.notApplicable.length ? el('p', { class: 'hint' }, 'غير منطبق على هذه البدائل: ' + pf.notApplicable.join('، ')) : ''));
    }
  } catch (e) { host.replaceChildren(el('p', { class: 'hint' }, 'تعذّرت المقارنة: ' + String(e?.message || e).slice(0, 120))); } }, 30);
  $('cmpPick').onclick = () => { $('compare').hidden = true; show(ib); scrollTo({ top: 0, behavior: 'smooth' }); };
}
for (const id of ['cmpA', 'cmpB', 'cmpLevel']) $(id).addEventListener('change', renderCompare);
$('cmpClose').addEventListener('click', () => { $('compare').hidden = true; });
addEventListener('resize', () => { if (!$('compare').hidden) renderCompare(); });

function legend() {
  const box = $('legend'); if (!box) return;
  box.replaceChildren(...(zonesOn ? Object.values(ZONES).map(z => el('span', {}, el('i', { style: `background:${z.color}` }), z.label)) : [el('span', {}, 'ألوان حسب نوع الفراغ')]), el('span', { style: 'margin-inline-start:auto' }, trueNorth === null ? 'الشمال أعلى المسقط' : Math.abs(trueNorth) < 1 ? 'الشمال الحقيقي أعلى المسقط (من الخريطة)' : `الشمال الحقيقي منحرف ${Math.round(Math.abs(trueNorth))}° نحو ${trueNorth > 0 ? 'الشرق' : 'الغرب'} (سهم البوصلة)`));
}

// ------------------------------------------------------------------------------------------ المسقط
// اللمس والفأرة بدقة: إصبع واحد يسحب 1:1، إصبعان تكبير حول منتصفهما مع السحب، والعجلة/لوحة اللمس تكبير حول المؤشر.
// التكبير بالأزرار والعجلة ينساب (تحريك ناعم)، والسحب يستمر قليلًا بعد رفع الإصبع ثم يتوقف تدريجيًا.
let goal = null, raf = 0, lastT = 0, inertia = null;
const MIN_S = 4, MAX_S = 400;
function size() { const r = $('plan').getBoundingClientRect(); return { W: r.width, H: r.height, L: r.left, T: r.top }; }
function zoomAround(v, f, sx, sy) {
  const { W, H } = size(), s = Math.max(MIN_S, Math.min(MAX_S, v.scale * f));
  const wx = (sx - W / 2) / v.scale + v.cx, wy = v.cy - (sy - H / 2) / v.scale;
  return { scale: s, cx: wx - (sx - W / 2) / s, cy: wy + (sy - H / 2) / s };
}
function animate(now) {
  raf = 0; const dt = lastT ? Math.min(.05, (now - lastT) / 1000) : .016; lastT = now;
  let more = false;
  if (inertia && view) {
    view = { ...view, cx: view.cx - inertia.vx * dt / view.scale, cy: view.cy + inertia.vy * dt / view.scale };
    const k = Math.exp(-dt * 6); inertia.vx *= k; inertia.vy *= k;
    if (Math.hypot(inertia.vx, inertia.vy) < 8) inertia = null; else more = true;
  }
  if (goal && view) {
    const a = 1 - Math.exp(-dt * 16);
    view = { scale: view.scale + (goal.scale - view.scale) * a, cx: view.cx + (goal.cx - view.cx) * a, cy: view.cy + (goal.cy - view.cy) * a };
    if (Math.abs(goal.scale - view.scale) / goal.scale < .002 && Math.hypot(goal.cx - view.cx, goal.cy - view.cy) * view.scale < .4) { view = goal; goal = null; } else more = true;
  }
  paint();
  if (more) raf = requestAnimationFrame(animate); else lastT = 0;
}
const run = () => { if (!raf) raf = requestAnimationFrame(animate); };
function bindPlan() {
  const c = $('plan'), pts = new Map(); let pinch = null, samples = [];
  c.addEventListener('pointerdown', e => {
    c.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); goal = null; inertia = null; samples = [];
    if (pts.size === 2) { const [p, q] = [...pts.values()]; pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 }; }
    c.style.cursor = 'grabbing';
  });
  c.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p || !view) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pts.size >= 2 && pinch) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, { L, T } = size();
      view = zoomAround(view, d / Math.max(1, pinch.d), mx - L, my - T);
      view = { ...view, cx: view.cx - (mx - pinch.mx) / view.scale, cy: view.cy + (my - pinch.my) / view.scale };
      pinch = { d, mx, my }; paint(); return;
    }
    if (pts.size !== 1) return;
    view = { ...view, cx: view.cx - dx / view.scale, cy: view.cy + dy / view.scale };
    const t = performance.now(); samples.push({ t, dx, dy }); while (samples.length && t - samples[0].t > 90) samples.shift();
    paint();
  });
  const up = e => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
    if (pts.size === 0) {
      c.style.cursor = 'grab';
      const t = performance.now(), recent = samples.filter(s => t - s.t < 90);
      if (recent.length > 1) { const span = Math.max(16, t - recent[0].t) / 1000, vx = recent.reduce((a, s) => a + s.dx, 0) / span, vy = recent.reduce((a, s) => a + s.dy, 0) / span; if (Math.hypot(vx, vy) > 120) { inertia = { vx: Math.max(-2500, Math.min(2500, vx)), vy: Math.max(-2500, Math.min(2500, vy)) }; run(); } }
      samples = [];
    } else if (pts.size === 1) samples = [];
  };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', e => {
    e.preventDefault(); if (!view) return; inertia = null;
    const { L, T } = size(), base = goal || view;
    // لوحة اللمس/القرص ترسل ctrlKey بقيم صغيرة متتالية؛ الفأرة قيم كبيرة: معاملان مختلفان مع حدّ لكل حدث
    const f = Math.max(.8, Math.min(1.25, Math.exp(-e.deltaY * (e.ctrlKey ? .012 : .0018))));
    goal = zoomAround(base, f, e.clientX - L, e.clientY - T); run();
  }, { passive: false });
  // Safari (آيباد/ماك) يرسل إيماءات قرص خاصة؛ نمنع تكبير الصفحة نفسها فوق المسقط
  for (const g of ['gesturestart', 'gesturechange', 'gestureend']) c.addEventListener(g, e => e.preventDefault());
  new ResizeObserver(() => paint()).observe($('planWrap'));
}
/** «ورّني وين نفّذت طلبي»: يضيء فراغات البند في المسقط ويخفت البقية، وينتقل إلى دورها. */
function ledgerAttrs(x, cls) {
  const has = (x.where || []).length;
  return { class: cls + (has ? ' locatable' : ''), 'data-rule': x.id, tabindex: has ? '0' : null, role: has ? 'button' : null, title: has ? 'اضغط لترى موضعه في المسقط' : null,
    onclick: has ? () => setFocus(x) : null, onkeydown: has ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFocus(x); } } : null };
}
function setFocus(x) {
  document.querySelectorAll('#ledger li.on').forEach(li => li.classList.remove('on'));
  if (!x || (focus && focus.id === x.id)) { focus = null; $('focusBar').hidden = true; paint(); return; }
  const names = new Set(x.where.map(w => w.name)), lv = x.where.find(w => w.level === levelId)?.level || x.where[0].level;
  focus = { id: x.id, names };
  document.querySelector(`#ledger li[data-rule="${CSS.escape(x.id)}"]`)?.classList.add('on');
  if (lv && lv !== levelId) { levelId = lv; view = null; goal = null; inertia = null; document.querySelectorAll('[data-level]').forEach(b => b.classList.toggle('on', b.dataset.level === levelId)); }
  const other = x.where.filter(w => w.level !== levelId).length;
  $('focusText').textContent = `«${x.text}»: ${[...new Set(x.where.filter(w => w.level === levelId).map(w => w.name))].join('، ')}${other ? ` (وفي الدور الآخر ${other})` : ''}`;
  $('focusBar').hidden = false; paint();
  if (matchMedia('(max-width: 900px)').matches) $('planWrap').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function zoom(f) { if (!view) return; const { W, H } = size(); goal = zoomAround(goal || view, f, W / 2, H / 2); run(); }
/** أول عرض: المسقط «يُرسم» — خطوط الجدران تُخطّ بالبرونز فوق اللوحة ثم يظهر الرسم الكامل. خفيف (SVG وCSS فقط) ويُتخطّى عند طلب تقليل الحركة. */
let drewIn = false;
function drawIn(W, H) {
  const wrap = $('planWrap'), c = $('plan'); if (!wrap || !c || !view || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const walls = doc.walls.filter(w => w.level === levelId && w.kind !== 'fence'); if (!walls.length || walls.length > 400) return;
  const ext = model.levelById.get(levelId) ? exteriorWallIds(model.levelById.get(levelId).analysis) : new Set();
  const order = [...walls].sort((a, b) => (ext.has(b.id) ? 1 : 0) - (ext.has(a.id) ? 1 : 0)); // المحيط أولًا ثم الداخل
  const lines = order.map((w, i) => { const a = toScreen(view, W, H, w.a), b = toScreen(view, W, H, w.b); return `<line pathLength="1" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke-width="${Math.max(1.5, w.t * view.scale * .55).toFixed(1)}" style="animation-delay:${(i / order.length * .75).toFixed(2)}s"/>`; }).join('');
  const svg = document.createElement('div'); svg.className = 'plan-drawin'; svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none">${lines}</svg>`;
  wrap.append(svg); c.classList.add('drawing');
  setTimeout(() => c.classList.remove('drawing'), 700); setTimeout(() => svg.classList.add('out'), 1150); setTimeout(() => svg.remove(), 1750);
}
function paint() {
  const c = $('plan'); if (!c) return;
  const lv = model.levelById.get(levelId);
  const r = c.getBoundingClientRect(), dpr = Math.min(2.5, devicePixelRatio || 1); let W = Math.max(10, r.width), H = Math.max(10, r.height);
  if (!view) {
    const b = siteOn ? siteBounds() : docBounds(doc, levelId), narrow = W < 560, pad = narrow ? 1.7 : 2.4, box = { x0: b.x0 - pad, y0: b.y0 - (narrow ? 3.9 : pad), x1: b.x1 + pad, y1: b.y1 + (narrow ? 2.7 : 1) }; // الجوال: هامش علوي لسهم الشمال وسفلي للأبعاد ومقياس الرسم
    // على الجوال: ارتفاع اللوحة يتبع نسبة المسقط فلا يبقى فراغ أبيض فوقه وتحته، والمسقط يملأ العرض
    if (narrow) { const want = Math.round(Math.max(300, Math.min(innerHeight * .72, (W - 12) * (box.y1 - box.y0) / (box.x1 - box.x0) + 44))); if (Math.abs(want - H) > 3) { $('planWrap').style.height = want + 'px'; $('planWrap').style.minHeight = '0'; H = want; } }
    else if ($('planWrap').style.height) { $('planWrap').style.height = ''; $('planWrap').style.minHeight = ''; H = Math.max(10, c.getBoundingClientRect().height); }
    view = fitView(box, W, H, narrow ? 6 : Math.min(40, W * .05));
  }
  if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!drewIn) { drewIn = true; drawIn(W, H); }
  renderPlan(ctx, { theme: REVIEW_PLAN_THEME,
    doc: northDoc(), levelId, view, W, H, analysis: lv ? { rooms: lv.rooms, gaps: [], exteriorWallIds: exteriorWallIds(lv.analysis) } : null,
    flags: { grid: false, dims: true, areas: true, fixtures: true, underlay: false, roomDims: true, scaleBarRight: W < 560 },
    roomFill: focus ? rm => (focus.names.has(rm.label?.name) ? '#e2b27e' : '#f3efe8') : zonesOn ? rm => ZONES[zoneOf(rm.label)].color : null,
  });
  if (reviewFocus) drawFindingOverlay(ctx, reviewFocus, { view, W, H, levelId, toScreen });
  if (siteOn) drawClearances(ctx, W, H);
}
// الأرض والارتدادات: المسافة الفعلية من وجه الجدار الخارجي (الدور الأرضي، بلا أسوار) إلى حد الملكية على كل جهة، مرسومة على أطراف المسقط
let siteOn = false;
function designLand() { const d = session.designs[session.current]; return landForDesign(session.input?.land || {}, { doc, partySide: d?.partySide }); }
function siteBounds() { const L = session.input?.land || {}; return Number(L.width) > 0 && Number(L.length) > 0 ? { x0: 0, y0: 0, x1: Number(L.width), y1: Number(L.length) } : docBounds(doc, levelId); }
function drawClearances(ctx, W, H) {
  if (levelId !== doc.levels[0]?.id) return;
  let rep; try { rep = clearanceReport(doc, designLand()); } catch { return; }
  const L = designLand(), PW = Number(L.width), PL = Number(L.length); if (!(PW > 0 && PL > 0)) return;
  const fx0 = rep.w.metres, fx1 = PW - rep.e.metres, fy0 = rep.s.metres, fy1 = PL - rep.n.metres, cx = (fx0 + fx1) / 2, cy = (fy0 + fy1) / 2;
  const seg = { w: [{ x: 0, y: cy }, { x: fx0, y: cy }], e: [{ x: fx1, y: cy }, { x: PW, y: cy }], s: [{ x: cx, y: 0 }, { x: cx, y: fy0 }], n: [{ x: cx, y: fy1 }, { x: cx, y: PL }] };
  ctx.save(); ctx.font = `600 ${W < 560 ? 12 : 13}px Tahoma, Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [side, [a, b]] of Object.entries(seg)) {
    const c = rep[side], A = toScreen(view, W, H, a), B = toScreen(view, W, H, b), col = c.ok === false ? '#b3261e' : '#8a5a12';
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.4; ctx.setLineDash(c.metres > .05 ? [] : [3, 3]);
    ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke(); ctx.setLineDash([]);
    for (const P of [A, B]) { ctx.beginPath(); ctx.arc(P.x, P.y, 2.4, 0, Math.PI * 2); ctx.fill(); }
    const t = `${c.sideAr}: ${fmt(c.metres)} م`, m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, tw = ctx.measureText(t).width + 10;
    const pos = side === 'w' ? { x: Math.max(tw / 2 + 2, m.x), y: m.y - 14 } : side === 'e' ? { x: Math.min(W - tw / 2 - 2, m.x), y: m.y - 14 } : { x: m.x + tw / 2 + 6, y: m.y };
    ctx.fillStyle = 'rgba(255,253,248,.94)'; ctx.fillRect(pos.x - tw / 2, pos.y - 10, tw, 20); ctx.fillStyle = col; ctx.fillText(t, pos.x, pos.y);
  }
  ctx.restore();
}
function paintSiteFacts() {
  const box = $('siteFacts'); if (!box) return; box.hidden = !siteOn; if (!siteOn) return;
  try {
    const L = designLand(), rep = clearanceReport(doc, L), S = siteModel(doc), env = buildEnvelope({ ...L, entries: L.entries }), plotA = Number(L.width) * Number(L.length);
    const sc = L.setbackScenario ? ` سيناريو تصميمي استكشافي: جدار صامت على حد ${rep[L.setbackScenario.silentSide].sideAr}، ليس إذنًا بلديًا.` : '';
    box.textContent = `مساحة الأرض ${fmt(plotA)} م² · حدود البناء بعد الارتدادات ${fmt(env.face.w * env.face.h)} م² · المساحة المشغولة (أثر الدور الأرضي) ${fmt(S.areas.footprint)} م². المسافات من وجه الجدار الخارجي إلى حد الملكية: ${['n', 's', 'e', 'w'].map(k => `${rep[k].sideAr} ${fmt(rep[k].metres)} م${rep[k].required ? ` (المطلوب ${rep[k].required})` : ''}`).join('، ')}.${sc}`;
  } catch (e) { box.textContent = 'تعذّر قياس الارتدادات: ' + String(e?.message || e).slice(0, 120); }
}

// ------------------------------------------------------------------------------------------ مراجعة الميزان الآلية
// التقرير يُحسب لنسخة المخطط المعروضة فقط (planVersion)؛ أي تعديل هندسي يجعله قديمًا فيُعاد حسابه تلقائيًا.
let reviewObserver = null;
// الأزرار العائمة تغطي البطاقة على الجوال: نُعلّم body ما دامت البطاقة ظاهرة فيخفيها التنسيق (design-review.css).
function watchReviewVisibility() {
  const hosts = [$('reviewHost'), $('azizHost')].filter(Boolean); if (!hosts.length || typeof IntersectionObserver === 'undefined') return;
  if (reviewObserver && hosts.every((h, i) => reviewObserver.hosts[i] === h) && reviewObserver.hosts.length === hosts.length) return; reviewObserver?.io.disconnect();
  // الزران العائمان («إيقاف الحركة» و«اسأل شرعاء») يُخفيان تلقائيًا ما دامت بطاقة المراجعة أو لوحة عزيز ظاهرة فلا يغطيان نصًا
  // لوحة عزيز طويلة وتظهر أعلى الصفحة: لا يُخفيان إلا حين يظهر معظمها (نصف الشاشة أو 80٪ منها إن كانت أقصر) (فيغطيانها فعلًا)؛ أما بطاقة المراجعة فعند ظهورها
  const seen = new Set(), thr = Array.from({ length: 51 }, (_, i) => i / 50), io = new IntersectionObserver(es => { for (const e of es) { const big = e.target.id === 'azizHost' ? e.intersectionRect.height >= Math.min(innerHeight * 0.5, e.boundingClientRect.height * 0.8) : e.isIntersecting; if (big) seen.add(e.target); else seen.delete(e.target); } document.body.classList.toggle('mzr-card-visible', seen.size > 0); }, { threshold: thr });
  document.body.classList.remove('mzr-card-visible'); hosts.forEach(h => io.observe(h)); reviewObserver = { io, hosts };
}
let reviewFocus = null, reviewDecided = new Set(), reviewRunning = false, reviewError = null, reviewTimer = 0;
const reviewMemo = new Map();
function reviewContext() { return { ...reviewCtx(session), route: session.designs[session.current]?.review?.route || null }; }
/** لوحة «قرار المراجعة — محرك عزيز»: تُرسم من الجلسة والمستند المعروض وتقرير المراجعة المحفوظ لنسخة المخطط نفسها، فتتجدد مع كل تغيير. */
function paintAziz() {
  const host = $('azizHost'); if (!host || !doc) return;
  let pv = null, report = null; try { pv = reviewPlanVersion(doc, reviewContext()).planVersion; report = pv ? reviewMemo.get(pv) || null : null; } catch { /* تبقى اللوحة بلا تقرير */ }
  try { host.replaceChildren(azizPanelCard(azizPanelModel(session, doc, { report, currentPv: pv }), el)); }
  catch (e) { host.replaceChildren(el('aside', { class: 'card mz-aziz', id: 'azizPanel' }, el('h2', {}, PANEL_TITLE), el('p', {}, 'تعذّر بناء لوحة القرار: ' + String(e?.message || e).slice(0, 120)), el('p', { class: 'az-disc' }, PANEL_DISCLAIMER))); }
}
function paintReview(force = false) {
  const host = $('reviewHost'); if (!host || !doc) return;
  const ctx = reviewContext(); let pv = null; try { pv = reviewPlanVersion(doc, ctx).planVersion; } catch { /* يظهر خطأ المراجعة أدناه */ }
  if (force && pv) reviewMemo.delete(pv);
  const report = pv ? reviewMemo.get(pv) : null, enforced = reviewEnforced(session.input?.requirements);
  host.replaceChildren(reviewCard({ report, doc, ctx, running: reviewRunning || !report, error: reviewError, enforced, focusId: reviewFocus?.id, decided: reviewDecided,
    onRerun: () => { reviewError = null; paintReview(true); },
    onFocus: f => { reviewFocus = f; const lv = f.location?.levelId; if (lv && lv !== levelId && model.levelById.has(lv)) { levelId = lv; view = null; document.querySelectorAll('[data-level]').forEach(b => b.classList.toggle('on', b.dataset.level === lv)); } paint(); $('plan')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); paintReview(); },
    onDecide: ids => { ids.forEach(id => reviewDecided.add(id)); paintReview(); } }));
  watchReviewVisibility();
  if (session.input?.requirements?.sharaaV3) host.append(el('p', { class: 'hint' }, 'شروط مقابلة شرعاء V3 الإلزامية تمنع الاعتماد إن لم يثبتها المخطط، حتى مع الوضع الإرشادي العام. تعديلها يتم في المقابلة.'));
  if (!report && !reviewError && !reviewRunning) {
    reviewRunning = true; clearTimeout(reviewTimer);
    const snapshot = doc; // يُحسب بعد الرسم الأول كي لا يؤخر ظهور المخطط
    reviewTimer = setTimeout(() => {
      try { const r = reviewDesign(snapshot, ctx); reviewMemo.set(r.planVersion, r); reviewError = null; }
      catch (e) { reviewError = String(e?.message || e).slice(0, 200); }
      reviewRunning = false; if (doc === snapshot) { paintReview(); paintAziz(); }
    }, 30);
  }
}

// ------------------------------------------------------------------------------------------ قفل الأجزاء وتقرير الأثر (design-lock-ui.mjs)
// القفل يحفظ الغرفة حرفيًا؛ التعديل يمرّ بـ proposeChange فيقيس الأثر، والمساس بمقفل لا يُطبَّق إلا بموافقة صريحة.
let lockBusy = false, lockMsg = '', lastImpact = null; // lastImpact: { design, result }
const saveSessionQuiet = () => saveSession(localStorage, session);
function paintLocks() {
  const host = $('lockHost'); if (!host || !doc) return;
  const kids = [lockCard({ session, doc, busy: lockBusy, message: lockMsg,
    onLockGroup: g => { session = recordDecision(lockParts(session, g.ids), { kind: 'lock', text: `اعتُمد: ${g.label}` }); saveSessionQuiet(); lockMsg = `قُفلت ${g.label}.`; paintLocks(); paintReview(); },
    onToggle: r => { const off = r.state === 'locked' || r.state === 'stale'; session = recordDecision(off ? unlockPart(session, r.key) : lockParts(session, [r.id]), { kind: off ? 'unlock' : 'lock', text: `${off ? 'فُكّ اعتماد' : 'اعتُمد'}: «${r.name}»` }); saveSessionQuiet(); lockMsg = r.state === 'locked' || r.state === 'stale' ? 'فُكّ القفل.' : `قُفلت «${r.name}».`; paintLocks(); paintReview(); },
    onEdit: change => runLockEdit(change) })];
  if (lastImpact && lastImpact.design === session.current) kids.push(impactCard({ result: lastImpact.result,
    onApprove: () => approveLockEdit(), onReject: () => { lastImpact = null; lockMsg = 'رفضتَ التعديل؛ لم يتغيّر شيء.'; paintLocks(); }, onClose: () => { lastImpact = null; paintLocks(); } }));
  host.replaceChildren(...kids);
}
async function runLockEdit(change) {
  if (lockBusy) return; lockBusy = true; lockMsg = ''; paintLocks();
  try {
    const res = await proposeChange(session, change);
    if (res.status === 'applied') { session = res.session; saveSessionQuiet(); lastImpact = { design: session.current, result: res }; lockBusy = false; lockMsg = ''; show(session.current); return; }
    lastImpact = { design: session.current, result: res };
  } catch (e) { lastImpact = { design: session.current, result: { status: 'failed', reason: String(e?.message || e).slice(0, 200) } }; }
  lockBusy = false; paintLocks(); $('impactCard')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
}
function approveLockEdit() {
  const res = lastImpact?.result; if (!res || res.status !== 'needsApproval') return;
  try { session = approveProposal(session, res); saveSessionQuiet(); lastImpact = { design: session.current, result: { ...res, status: 'applied' } }; show(session.current); }
  catch (e) { lockMsg = 'تعذّرت الموافقة: ' + (e.message || e); paintLocks(); }
}

// ------------------------------------------------------------------------------------------ ماذا لو؟ وذاكرة المنزل (what-if.mjs، home-memory.mjs)
// السيناريو يُقاس على نسخة منفصلة؛ لا يتغير التصميم المعروض ولا الأصل إلا بخطوتين صريحتين من العميل.
let wiScenario = null, wiBusy = false, wiMsg = '', wiArmed = false;
const wiRates = () => { try { return JSON.parse(localStorage.getItem('mizan.final.rates.v1') || '{}').rates || {}; } catch { return {}; } };
function wiDrawPair(cb, ca, sc) {
  const hl = new Set([sc.area?.name].filter(Boolean));
  for (const [cv, d] of [[cb, sc.before], [ca, sc.after]]) {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), W = Math.max(10, r.width), H = Math.max(10, r.height);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const m = analyzeDoc(d), lid = m.levels.find(l => l.rooms.some(x => hl.has(x.name)))?.level.id || d.levels[0].id, lv = m.levelById.get(lid), b = docBounds(d, lid);
    renderPlan(ctx, { theme: REVIEW_PLAN_THEME, doc: d, levelId: lid, view: fitView({ x0: b.x0 - 1, y0: b.y0 - 1, x1: b.x1 + 1, y1: b.y1 + 1 }, W, H, 8), W, H,
      analysis: lv ? { rooms: lv.rooms, gaps: [], exteriorWallIds: exteriorWallIds(lv.analysis) } : null,
      flags: { grid: false, dims: false, areas: true, fixtures: false, underlay: false, roomDims: false, compass: false, scaleBar: false, floors: false },
      roomFill: rm => (hl.has(rm.label?.name) ? '#e2b27e' : '#f3efe8') });
  }
}
function paintWhatIf() {
  const host = $('whatIfHost'); if (!host || !doc) return;
  if (wiScenario && wiScenario.base !== session.current) { wiScenario = null; wiArmed = false; }
  const m = analyzeDoc(doc), multi = m.levels.length > 1;
  const rooms = m.levels.flatMap(l => l.rooms.filter(r => !r.unlabelled).map(r => ({ id: r.id, name: r.name, levelName: multi ? l.level.name : '' })));
  // الجدران الداخلية القابلة للنقل بأسماء الغرف التي تفصلها
  const walls = [];
  for (const l of m.levels) { const by = new Map(); for (const r of l.rooms) if (!r.unlabelled) for (const e of r.edges) for (const w of e.wallIds || []) { if (!by.has(w)) by.set(w, new Set()); by.get(w).add(r.name); }
    for (const [id, names] of by) if (names.size >= 2) walls.push({ id, name: `جدار بين ${[...names].slice(0, 2).join(' و')}${multi ? ' — ' + l.level.name : ''}` }); }
  host.replaceChildren(whatIfCard({ rooms, walls, quick: quickScenarios(doc), busy: wiBusy, scenario: wiScenario, message: wiMsg, confirmArmed: wiArmed, drawPair: wiDrawPair,
    onRun: spec => { if (wiBusy) return; wiBusy = true; wiMsg = ''; wiArmed = false; paintWhatIf();
      setTimeout(() => { try { wiScenario = runScenario(session, spec, { rates: wiRates(), reviewCtx: reviewContext() }); if (wiScenario.status !== 'failed') { session = keepScenario(session, wiScenario); saveSessionQuiet(); } }
        catch (e) { wiScenario = null; wiMsg = 'تعذّر القياس: ' + String(e?.message || e).slice(0, 160); }
        wiBusy = false; paintWhatIf(); $('wiResult')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, 20); },
    onArm: () => { wiArmed = true; paintWhatIf(); },
    onApprove: () => { try { session = approveScenario(session, wiScenario, { confirm: true, acceptLocked: wiScenario.status === 'needsApproval', acceptTradeoffs: (wiScenario.guardian?.protectedRegressed?.length || 0) + (wiScenario.guardian?.newFailed?.length || 0) > 0, reviewCtx: reviewContext() }); saveSessionQuiet(); wiMsg = `اعتُمد «${wiScenario.label}» تصميمًا جديدًا؛ الأصل محفوظ في ذاكرة المنزل.`; wiScenario = null; wiArmed = false; show(session.current); }
      catch (e) { wiMsg = String(e?.message || e); wiArmed = false; paintWhatIf(); } },
    onDiscard: () => { if (wiScenario) { session = discardScenario(session, wiScenario); saveSessionQuiet(); } wiScenario = null; wiArmed = false; wiMsg = 'استُبعد السيناريو؛ لم يتغير شيء.'; paintWhatIf(); } }),
    memoryCard(session), azizFixCard(), lifeAestheticCard());
}
// عزيز: التشخيص السببي وخطة الإصلاح والتصحيح الذاتي المحدود — يعرض النتيجة في «ماذا لو؟» ولا يعتمد شيئًا
let azizDx = null, azizDxKey = null, azizOpen = false, regenBusy = false, regenReq = 0;
function azizFixCard() {
  const key = session.designs[session.current]?.doc;
  if (azizDxKey !== key) { azizDxKey = key; regenOut = null; try { azizDx = diagnose(doc, { reviewCtx: reviewContext() }); } catch { azizDx = null; } }
  // البطاقة تُعاد رسمها مع كل تحديث: تبقى مفتوحة ما دام العميل فتحها أو الحساب جارٍ أو النتيجة معروضة
  const card = el('details', { class: 'card wi-mem', id: 'azizFix', ...(azizOpen || regenBusy || regenOut ? { open: '' } : {}), ontoggle: e => { azizOpen = e.currentTarget.open; } }, el('summary', {}, el('b', {}, 'عزيز: أسباب الملاحظات وإصلاحها'), azizDx ? ` · ${azizDx.counts.total} ملاحظة، ${azizDx.counts.repairable} قابلة لإصلاح موضعي` : ''));
  if (!azizDx) return card;
  card.append(el('ul', { class: 'wi-log' }, azizDx.items.slice(0, 12).map(it => el('li', {}, el('b', {}, it.problem), it.cause ? ' — ' + it.cause : '',
    ...it.specs.slice(0, 2).map(sp => el('button', { type: 'button', class: 'ghost', onclick: () => runWhatIf(sp) }, sp.title)), it.needs ? el('small', {}, ' ' + it.needs) : ''))));
  // إعادة التوزيع: للمشكلات التي لا يصلحها تعديل موضعي (المجلس بلا خدمة للطعام، الصالة بلا إضاءة)
  const regenTargets = [...(azizDx.items.some(it => /^daily:food/.test(it.id) && !it.repairable) ? ['majlis-service'] : []), ...(azizDx.items.some(it => /^drawing:NO_WINDOW/.test(it.id) && /الصالة|معيشة/.test(it.problem + (it.cause || ''))) ? ['living-daylight'] : [])];
  if (regenTargets.length) {
    const court = el('input', { type: 'checkbox', id: 'regenCourt' });
    card.append(el('div', { class: 'regen-box', id: 'azizRegen' }, el('p', {}, el('b', {}, 'إعادة التوزيع: '), regenTargets.map(t => REGEN_TARGETS[t].title).join('، '), '. عزيز يطلب من المولّد توزيعات جديدة بهذا القيد. المتوافق: يحفظ عدد الغرف وطلبك وهوية التصميم ولا يُضعف علاقة سليمة. وما يُضعف علاقة أو يغيّر الهوية يُعرض مفاضلةً لا تُضاف إلا بموافقتك.'),
      el('label', {}, court, ' أسمح بفناء داخلي'),
      el('button', { type: 'button', id: 'azizRegenRun', disabled: regenBusy || null, onclick: () => {
        // معرّف الطلب: ردٌّ قديم (طلب سابق أو تصميم آخر صار الحالي) لا يستبدل النتيجة ولا يمس الجلسة
        const req = ++regenReq, forDoc = session.designs[session.current]?.doc;
        wiBusy = true; regenBusy = true; azizOpen = true; regenOut = null; wiMsg = 'عزيز يعيد التوزيع ويقيس كل بديل علاقةً علاقة… قد يستغرق دقيقة.'; paintWhatIf();
        const opts = { targets: regenTargets, permit: { courtyard: court.checked }, keep: 3, rounds: 2, maxCandidates: 8, repairUnits: 2, memory: session.regenMemory || null, reviewCtx: reviewContext() };
        const fresh = () => req === regenReq && session.designs[session.current]?.doc === forDoc;
        runRegenOffThread(session, opts).then(r => { if (!fresh()) return; regenOut = r; session = { ...session, regenMemory: r.memory }; saveSessionQuiet(); wiMsg = ''; })
          .catch(e => { if (fresh()) wiMsg = 'تعذّر: ' + String(e?.message || e).slice(0, 140); })
          .finally(() => { if (req !== regenReq) return; wiBusy = false; regenBusy = false; paintWhatIf(); $('azizRegen')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }); } }, regenBusy ? 'يحسب…' : 'أعد التوزيع لهذه المشكلات'),
      regenBusy ? el('p', { class: 'hint', role: 'status', id: 'regenBusy' }, 'عزيز يعيد التوزيع ويقيس كل بديل علاقةً علاقة… البطاقة تبقى مفتوحة حتى تظهر النتيجة.') : '',
      regenOut ? regenResult(regenOut) : ''));
  }
  if (azizDx.counts.repairable) card.append(el('button', { type: 'button', id: 'azizSelfFix', onclick: () => {
    wiBusy = true; wiMsg = 'عزيز يجرب الإصلاحات على نسخ منفصلة ويُبقي ما يتحسن دون ضرر…'; paintWhatIf();
    setTimeout(() => { try { const r = selfCorrect(session, { units: 8, rates: wiRates(), reviewCtx: reviewContext() });
      wiScenario = r.best; wiMsg = r.best ? `عزيز جرّب ${r.used} إصلاحًا؛ هذا أفضل ما تحسّن دون ضرر — لن يُعتمد إلا بقرارك.` : `عزيز جرّب ${r.used} إصلاحًا ولم يجد ما يحسّن دون أن يضر بندًا آخر؛ بقي التصميم كما هو.`;
      if (r.best) { session = keepScenario(session, r.best); saveSessionQuiet(); } }
      catch (e) { wiMsg = 'تعذّر: ' + String(e?.message || e).slice(0, 140); }
      wiBusy = false; paintWhatIf(); $('whatIfCard')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); }, 20); } }, 'دع عزيز يجرب الإصلاحات'));
  return card;
}
// محاكاة الحياة والجمال المقيس (إرشادي، لا يدخل الميزان): سيناريوهات كبير السن والأطفال والمناسبة والمشي اليومي، وإيقاع الواجهات
let lifeKey = null, lifeOut = null;
function lifeAestheticCard() {
  const key = session.designs[session.current]?.doc;
  if (lifeKey !== key) { lifeKey = key; try { lifeOut = { life: lifeScenarios(doc).items, aes: aestheticMetrics(doc) }; } catch { lifeOut = null; } }
  const card = el('details', { class: 'card wi-mem', id: 'lifeAes' }, el('summary', {}, el('b', {}, 'محاكاة الحياة وجمال الواجهات'), ' · إرشادي مقيس من الرسم'));
  if (!lifeOut) return card;
  const mark = st => st === 'verified' ? 'متحقق' : st === 'violated' ? 'لم يتحقق' : 'غير متحقق';
  card.append(el('ul', { class: 'wi-log' }, lifeOut.life.map(it => el('li', {}, el('b', {}, it.title + ': '), mark(it.state), ' — ', it.reason))));
  const a = lifeOut.aes, pct = v => v == null ? 'غير مقيس' : Math.round(v * 100) + '٪';
  card.append(el('ul', { class: 'wi-log' }, a.facades.map(f => el('li', {}, el('b', {}, `الواجهة ${SIDE_AR[f.side] || f.side}: `), `${f.windows} نوافذ، المفتوح ${pct(f.voidRatio)} من المصمت، محاذاة الرؤوس ${pct(f.headAligned)}، تباين التباعد ${f.rhythmCV == null ? 'غير مقيس' : f.rhythmCV}`)),
    a.front ? el('li', {}, el('b', {}, 'الواجهة الأمامية: '), `تناظر ${pct(a.front.symmetry)}، المدخل يبعد ${a.front.entryOffsetFromMidM} م عن منتصفها`) : '',
    a.proportion ? el('li', {}, el('b', {}, 'تناسب الغرف: '), `${a.proportion.within16} من ${a.proportion.rooms} غرفة بنسبة ≤ 1:1.6`) : ''));
  if (a.facades.some(f => f.headAligned != null && f.headAligned < 1)) card.append(el('button', { type: 'button', class: 'ghost', onclick: () => runWhatIf({ op: 'align-windows', title: 'محاذاة رؤوس النوافذ' }) }, 'جرّب محاذاة رؤوس النوافذ'));
  card.append(el('p', { class: 'hint' }, a.note));
  return card;
}
let regenOut = null;
// الحساب في عامل منفصل حتى لا تتجمد الصفحة؛ إن تعذّر العامل يُحسب هنا مباشرة. حد زمني 5 دقائق معلن.
function runRegenOffThread(sess, opts) {
  if (typeof Worker === 'undefined') return Promise.resolve().then(() => regenerate(sess, opts));
  return new Promise((resolve, reject) => {
    let w; try { w = new Worker(new URL('./aziz-worker.mjs', import.meta.url), { type: 'module' }); } catch { resolve(regenerate(sess, opts)); return; }
    const t = setTimeout(() => { w.terminate(); reject(Error('استغرقت إعادة التوزيع أكثر من 5 دقائق؛ أوقفتها دون تغيير شيء.')); }, 300000);
    w.onmessage = e => { clearTimeout(t); w.terminate(); e.data?.ok ? resolve(e.data.result) : reject(Error(e.data?.error || 'تعذّر')); };
    w.onerror = () => { clearTimeout(t); w.terminate(); try { resolve(regenerate(sess, opts)); } catch (e) { reject(e); } };
    w.postMessage({ op: 'regenerate', session: JSON.parse(JSON.stringify(sess)), opts });
  });
}
function regenResult(r) {
  const opt = r.pareto?.options || [], name = i => i === 0 ? 'الحالي' : `بديل ${i}${opt[i]?.kind === 'needs-approval' ? ' (يحتاج موافقتك)' : ''}`;
  const adopt = (a, trade) => el('button', { type: 'button', class: 'ghost', onclick: () => {
    if (!confirm(trade ? `هذا البديل يُضعف أو يغيّر: ${a.regressions.map(x => x.label).join('، ')}. أتقبل ذلك وتضيفه تصميمًا جديدًا؟` : 'يُضاف البديل تصميمًا جديدًا بجانب الحالي؛ لا يتغير الحالي. أتابع؟')) return;
    try { session = adoptAlternative(session, a, { confirm: true, acceptTradeoffs: trade, targets: r.targets, reviewCtx: reviewContext() }); regenOut = null; saveSessionQuiet(); show(session.current); }
    catch (e) { wiMsg = String(e?.message || e); paintWhatIf(); } } }, trade ? 'أقبل المفاضلة وأضفه' : 'أضفه تصميمًا جديدًا');
  const box = el('div', { class: 'regen-out', id: 'regenOut' }, el('p', {}, `جرّب عزيز ${r.tried} توزيعًا جديدًا: ${r.alternatives.length} متوافق${r.needsApproval.length ? `، و${r.needsApproval.length} يحتاج موافقتك على مفاضلة` : ''}.`));
  if (r.infeasible) box.append(el('p', { class: 'hint' }, r.infeasible.reason), el('ul', { class: 'wi-log' }, [...r.infeasible.generator.map(x => el('li', {}, `المولّد (${x.plan}): ${x.text}`)), ...r.infeasible.top.slice(0, 4).map(x => el('li', {}, `${x.text} (${x.n})`))]));
  const unk = a => a.guardian?.unknown?.length ? ` · ${a.guardian.unknown.length} علاقة غير مقيسة في الأصل والبديل (لا تُعد ناجحة)` : '';
  r.alternatives.forEach((a, i) => box.append(el('p', {}, el('b', {}, `بديل ${i + 1}: `), a.plan, a.post?.length ? ` — ثم: ${a.post.join('، ')}` : '', unk(a), ' ', adopt(a, false))));
  r.needsApproval.forEach((a, i) => box.append(el('p', {}, el('b', {}, `بديل ${r.alternatives.length + i + 1} (يحتاج موافقتك): `), 'يُضعف أو يغيّر: ', a.regressions.map(x => x.before == null ? x.label : `${x.label} (${x.before} ← ${x.after})`).join('، '), unk(a), ' ', adopt(a, true))));
  if (r.pareto?.axes) box.append(el('table', { class: 'regen-pareto' }, el('caption', {}, 'المفاضلة بالمحاور الموسعة (★ لا يتفوق عليه غيره)'),
    el('tr', {}, el('th', {}, 'المحور'), ...(r.pareto.values || []).map(v => el('th', {}, name(v.index) + (r.pareto.front.includes(v.index) ? ' ★' : '')))),
    ...r.pareto.axes.map((ax, k) => el('tr', {}, el('td', {}, ax), ...(r.pareto.values || []).map(v => el('td', {}, v.v[k] == null ? 'غير مقيس' : String(v.v[k])))))));
  return box;
}
function runWhatIf(spec) {
  if (wiBusy) return; wiBusy = true; wiMsg = ''; wiArmed = false; paintWhatIf();
  setTimeout(() => { try { wiScenario = runScenario(session, spec, { rates: wiRates(), reviewCtx: reviewContext() }); if (wiScenario.status !== 'failed') { session = keepScenario(session, wiScenario); saveSessionQuiet(); } }
    catch (e) { wiScenario = null; wiMsg = 'تعذّر القياس: ' + String(e?.message || e).slice(0, 160); }
    wiBusy = false; paintWhatIf(); $('wiResult')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, 20);
}

// ------------------------------------------------------------------------------------------ الأفعال
function boundStudioDoc() {
  const source=northDoc();
  const locks=session.locks || [];
  const kept=locks.length?new Set(verifyLocks(source,locks).kept.map(lock=>lock.key)):new Set();
  return {...source,settings:{...source.settings,
    studioSource:{sessionAt:session.createdAt,index:session.current,revision:sha256(session.designs[session.current].doc)},
    studioDesignLocks:locks.filter(lock=>kept.has(lock.key)),
  }};
}
function storeForStudio() { try { localStorage.setItem(STUDIO_KEY, serialize(boundStudioDoc())); } catch { /* التخزين غير متاح */ } }
// طراز العميل («مودرن»، «نجدي»...) يصل إلى اختيار الواجهة في العرض ثلاثي الأبعاد؛ بلا طراز يُمسح الاختيار السابق حتى لا يرث تصميمًا آخر
function storeFacadeWish() { try { const w = session.input.requirements?.prefs?.styleWish; if (w) localStorage.setItem('mizan.facade.wish', w); else localStorage.removeItem('mizan.facade.wish'); } catch { /* التخزين غير متاح: يبقى اقتراح الميزان */ } }
// مرحلة «الشكل الخارجي»: بعد اعتماد المخطط تحاور شرعاء العميل بأسئلة موجّهة (كل سؤال يتبع ما سبقه)، ثم تولّد الواجهة وتعرضها ثلاثية الأبعاد.
// الجواب يُحفظ في الجلسة (prefs.exterior) وتقرؤه صفحة العرض فتفتح على واجهة هذا المخطط وهذا الذوق. الرابط المباشر: design.html#exterior
async function onApprove() {
  const expected = serialize(northDoc()), done = busy(true, $('dStatus'), 'أتحقق أن التوزيع غير محجوز لعميل آخر…');
  try {
    await deliveryRequest(northDoc(), deliveryClientKey(localStorage, session.createdAt));
    if (serialize(northDoc()) !== expected) throw Error('تغيّر المخطط أثناء الفحص؛ راجعه وأعد الاختيار.');
    const gate = approveReviewed(session, { decisions: [...reviewDecided] });
    if (gate.status === 'refused') { paintReview(); $('reviewCard')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); toast('الاعتماد موقوف: ' + gate.result.reasons.map(r => r.message || r.code).join('؛ ')); return; }
    session = recordDecision(gate.session, { kind: 'design-approved', text: `اعتُمد التصميم ${gate.session.current + 1}` }); saveSession(localStorage, session); storeForStudio(); openExterior();
  } catch (e) {
    if (e.code === 'design_reserved') { toast(e.message + ' اضغط «تصميم آخر» أو عدّل توزيع الغرف.'); }
    else { toast('تعذر فحص سجل التسليم الآن. يمكنك معاينة 3D؛ لن يُؤكَّد حجز التسليم حتى يعود السجل.'); storeForStudio(); openExterior(); }
  } finally { done(); }
}
let extAns = {}, extDone = new Set(), extLog = [], extPushed = false;
const extPending = () => exteriorQuestions(extAns).filter(q => !extDone.has(q.id));
function openExterior() {
  extAns = {}; extDone = new Set(); extLog = [];
  // عودة إلى هذه المرحلة: أجوبتك السابقة باقية (لا يبدأ الحوار من الصفر)؛ تولّد بها مباشرة أو تعيد الأسئلة
  const saved = readExterior(session);
  const known = { salmani: 'S', modern: 'modern', hijazi: 'H', najdi: 'N', classic: 'C' }[session.input.requirements?.prefs?.style];
  if (saved) { extAns = { ...saved }; for (const q of exteriorQuestions(extAns)) extDone.add(q.id); extLog.push({ q: { text: 'هذه أجوبتك السابقة عن الشكل الخارجي، وهي محفوظة. ولّد بها مباشرة، أو اكتب ما تريد تغييره، أو اضغط «أعد الأسئلة من البداية».', reason: '' } }); }
  else if (known) { extAns.style = known; extDone.add('style'); extLog.push({ q: { text: 'ذكرتَ لي من قبل أنك تحب المعالجة ال' + answerLabel('style', known) + '؛ سأبني عليه (تستطيع تغييره بالكتابة).', reason: '' } }); }
  $('extShara').hidden = false; if (location.hash !== '#exterior') { history.pushState(null, '', '#exterior'); extPushed = true; } extPaint();
}
function extPaint() {
  const pend = extPending(), q = pend[0], total = exteriorQuestions(extAns).length;
  const bubbles = [el('div', { class: 'q' }, 'اعتمدتَ المخطط. قبل أن أريك بيتك ثلاثي الأبعاد أسألك بضعة أسئلة عن شكله من الخارج، وأبني الواجهة على أجوبتك.')];
  for (const x of extLog) { if (x.q) bubbles.push(el('div', { class: 'q' }, x.q.text)); if (x.a) bubbles.push(el('div', { class: 'a' }, x.a)); }
  if (q) bubbles.push(el('div', { class: 'q', id: 'extQ' }, q.text, el('small', {}, q.reason)));
  else { const d = describeExterior(extAns); bubbles.push(el('div', { class: 'q', id: 'extQ' }, d.length ? 'فهمتُ ما تحب: ' + d.join('، ') + '. أولّد لك الآن واجهة تخص مخططك وهذا الذوق، وتستطيع تغيير أي شيء بعدها.' : 'تركتَ الاختيار لي: سأقترح المعالجة والقالب الأنسب لمخططك، وتستطيع تغيير أي شيء بعدها.')); }
  $('extThread').replaceChildren(...bubbles); $('extThread').scrollTop = $('extThread').scrollHeight;
  $('extStep').textContent = q ? `السؤال ${total - pend.length + 1} من ${total}` : 'اكتملت الأسئلة';
  $('extOpts').replaceChildren(...(q ? q.options.map(o => el('button', { type: 'button', class: 'chip' + (o.suggested ? ' sug' : ''), 'data-id': o.id, title: o.hint || null, onclick: () => extAnswer(q, o.id) }, o.label)) : []));
  $('extOpts').dataset.q = q ? q.id : '';
  $('extGo').hidden = !!q; $('extAll').hidden = !q; $('extBack').hidden = !extLog.some(x => x.id); $('extRestart').hidden = !!q || extLog.some(x => x.id) || !readExterior(session); $('extFree').hidden = false; $('extStatus').textContent = '';
  $('extText').placeholder = q ? 'أو اكتب بكلماتك، مثل: أحب الهيبة، نجدي بحجر فاتح ومدخل غائر' : 'تريد تغيير شيء قبل التوليد؟ اكتبه هنا';
}
function extAnswer(q, id) { extAns[q.id] = id; extDone.add(q.id); extLog.push({ id: q.id, q, a: answerLabel(q.id, id) }); extPaint(); }
function extSay() {
  const text = $('extText').value.trim(); if (!text) return; const r = parseExteriorText(text);
  if (!r.understood.length) { $('extStatus').textContent = 'لم أفهم من كلامك ما يخص الشكل الخارجي. اختر من الخيارات، أو اذكر ما يستهويك أو المعالجة المعمارية أو المواد أو الفتحات أو المدخل.'; return; }
  Object.assign(extAns, r.found); for (const f of Object.keys(r.found)) extDone.add(f);
  extAns.notes = [extAns.notes, text].filter(Boolean).join(' · ');
  extLog.push({ id: Object.keys(r.found)[0], multi: Object.keys(r.found), a: text });
  extLog.push({ q: { text: 'فهمت: ' + r.understood.join('، ') + '.' } }); $('extText').value = ''; extPaint();
}
function extBack() { // يعيد آخر جواب (خيارًا أو كتابة) ويسأل من جديد
  let i = extLog.length - 1; while (i >= 0 && !extLog[i].id) i--; if (i < 0) return;
  for (const f of extLog[i].multi || [extLog[i].id]) { delete extAns[f]; extDone.delete(f); }
  extLog.length = i; extPaint();
}
function extGenerate() {
  const ext = normalizeExterior(extAns);
  session = setExterior(session, ext); saveSession(localStorage, session); storeExterior(localStorage, ext); storeFacadeWish();
  $('extStatus').textContent = 'أولّد الشكل الخارجي…'; location.href = './view3d.html';
}
// الحوار يغطي الصفحة؛ الترويسة وشريط الخطوات يبقيان فوقه قابلين للضغط (الرجوع إلى أي مرحلة من داخل الحوار)
new MutationObserver(() => document.body.classList.toggle('ext-open', !$('extShara').hidden)).observe($('extShara'), { attributes: true, attributeFilter: ['hidden'] });
$('extSend').addEventListener('click', extSay);
$('extText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); extSay(); } });
$('extBack').addEventListener('click', extBack);
$('extAll').addEventListener('click', () => { for (const q of extPending()) extDone.add(q.id); extPaint(); });
$('extGo').addEventListener('click', extGenerate);
$('extRestart').addEventListener('click', () => { extAns = {}; extDone = new Set(); extLog = []; extPaint(); });
// «رجوع للمخطط»: إن فُتح الحوار من هذه الصفحة فالرجوع خطوة في سجل المتصفح (فيبقى «تقدم» يعيد فتحه)، وإلا يُزال ‎#exterior‎ من الرابط
$('extClose').addEventListener('click', () => { if (extPushed) { extPushed = false; history.back(); return; } $('extShara').hidden = true; history.replaceState(null, '', location.pathname + location.search); });
function onStudio() {
  const alternatives = (session.alternatives || []).map(a => { try { return { index: a.index, strategy: a.strategy, doc: JSON.parse(a.doc) }; } catch { return null; } }).filter(Boolean);
  try { writeHandoff(sessionStorage, boundStudioDoc(), { source: 'design-page', note: 'التصميم ' + (session.current + 1) + ' من صفحة العرض؛ عدّل عليه ثم اعتمده.', dna: session.dna, alternatives }); } catch { storeForStudio(); }
  location.href = './studio.html';
}
function openShara() {
  const box = $('fbChips'); box.replaceChildren(...FEEDBACK.map(f => el('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', 'data-id': f.id, onclick: e => { const on = e.currentTarget.getAttribute('aria-pressed') === 'true'; e.currentTarget.setAttribute('aria-pressed', String(!on)); } }, f.label)));
  $('fbText').value = ''; $('fbStatus').textContent = ''; $('shara').hidden = false; $('fbGo').disabled = false;
}
$('fbClose').addEventListener('click', () => { $('shara').hidden = true; });
$('fbGo').addEventListener('click', async () => {
  const picks = [...document.querySelectorAll('#fbChips .chip[aria-pressed=true]')].map(b => b.dataset.id), text = $('fbText').value.trim();
  if (pending()) { $('fbStatus').textContent = 'ما زلت أنفّذ طلبك السابق؛ انتظر حتى ينتهي.'; return; }
  // طلب تعديل موضعي صريح («وسّع المطبخ 3 م²»، «ادمج X مع Y»…) يُعرض معاينةً في «ماذا لو؟» ولا يُعتمد إلا بقرارك
  if (!picks.length && text) {
    const m = analyzeDoc(doc), rooms = m.levels.flatMap(l => l.rooms.filter(r => !r.unlabelled).map(r => ({ id: r.id, name: r.name })));
    const q = parseEditRequest(text, rooms);
    if (q?.status === 'NEEDS_CLARIFICATION' || q?.status === 'NEEDS_REGENERATION') { $('fbStatus').textContent = q.why; if (q.status === 'NEEDS_REGENERATION') { $('shara').hidden = true; const d = $('azizFix'); if (d) { d.open = true; d.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); } } return; }
    if (q?.status === 'PREVIEW') {
      $('shara').hidden = true; wiBusy = true; wiMsg = 'شرعاء: أجرّب طلبك على نسخة منفصلة — لن يتغير شيء حتى تعتمده.'; wiArmed = false; paintWhatIf(); $('whatIfCard')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      setTimeout(() => { try { wiScenario = runScenario(session, q.spec, { rates: wiRates(), reviewCtx: reviewContext() }); if (wiScenario.status !== 'failed') { session = recordDecision(keepScenario(session, wiScenario), { kind: 'request', text: 'طلب من شرعاء: ' + text }); saveSessionQuiet(); } }
        catch (e) { wiScenario = null; wiMsg = 'تعذّر القياس: ' + String(e?.message || e).slice(0, 160); }
        wiBusy = false; paintWhatIf(); }, 20);
      return;
    }
  }
  let done = busy(true, $('fbStatus'), 'أطبّق ملاحظاتك… أبحث عن توزيع يحققها.'); $('fbGo').textContent = 'جارٍ التصميم…';
  const end = () => { done(); $('fbGo').textContent = 'صمّم لي بديلًا'; };
  try {
    // رمز الدخول (إن أُدخل في المحادثة): Claude يفهم الملاحظة أيضًا، ويُدمج فهمه مع الفهم المحلي
    let ai = null, code = ''; try { code = sessionStorage.getItem('mizan.ai.code') || ''; } catch { /* لا تخزين */ }
    if (code && text.length >= 8) {
      // الذكاء المتصل بمهلة 30 ثانية؛ إن تأخر أو فشل تُفهم الملاحظة محليًا ويُكمَل التصميم (ويُقال ذلك)
      done(); done = busy(true, $('fbStatus'), 'أفهم ملاحظتك عبر الذكاء المتصل… (إن تأخر أكملتُ بالفهم المحلي)');
      let aiNote = '';
      try { const { plot } = normalizeLand(session.input.land); ai = (await requestBrief({ prompt: text, plot, previous: { summary: 'ملاحظة تعديل على تصميم معروض؛ استخرج ما تطلبه الملاحظة فقط.', rooms: [] } }, { accessCode: code, signal: AbortSignal.timeout?.(30000) })).brief.requirements || null; }
      catch { ai = null; aiNote = 'تعذّر الذكاء المتصل أو تأخر؛ فهمتُ ملاحظتك محليًا.'; }
      done(); done = busy(true, $('fbStatus'), (aiNote ? aiNote + ' ' : '') + 'أطبّق ملاحظاتك…');
    }
    const out = await withBg(() => redesignInWorker(session, { picks, text, ai })); end();
    session = out.session; saveSession(localStorage, session);
    $('shara').hidden = true; show(session.current); toast(out.reply?.failed?.length ? `نفّذت ${out.reply.done.length} ولم أستطع ${out.reply.failed.length} — التفاصيل أعلى الصفحة` : 'تم — التفاصيل أعلى الصفحة');
    scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) { end(); $('fbStatus').textContent = err.message || 'تعذّر تصميم بديل.'; $('fbGo').disabled = false; }
});

// نافذة شرعاء الجانبية عدّلت الجلسة (طلب نُفّذ): تُعرض النتيجة هنا فورًا
globalThis.addEventListener?.('mizan:session', e => { const s2 = e.detail?.session; if (!s2) return; session = s2; try { show(session.current); } catch { /* تبقى الصفحة كما هي */ } });
// وحدات المولّد تُحمَّل في العامل والمتصفح خامل، فلا ينتظرها أول «تصميم آخر» أو «نفّذ»
(globalThis.requestIdleCallback || (f => setTimeout(f, 600)))(() => {
  if (!session) return; warmGenerator();
  // الصفحة التالية (العرض ثلاثي الأبعاد) ثقيلة التحميل: مكتبتها ووحداتها تُجلب مسبقًا والعميل يتأمل مخططه
  for (const href of ['./vendor/three.module.js', './view3d.mjs', './draw/viewer-draw.mjs', './three-runtime.mjs']) { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = href; document.head.append(l); }
});
try { init(); } catch (e) { $('main').replaceChildren(el('div', { class: 'empty card' }, el('h2', {}, 'تعذّر عرض التصميم'), el('p', {}, e.message), el('a', { class: 'btn', href: './home.html' }, 'العودة'))); }
globalThis.__mizanDesign = { get session() { return session; }, get doc() { return doc; }, get view() { return view; } }; // للاختبارات الحية
