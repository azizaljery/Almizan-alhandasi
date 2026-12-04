// واجهة «ماذا لو؟» و«ذاكرة المنزل» في صفحة التصميم. RTL، تعمل على الجوال. لا منطق هندسي هنا: كله من what-if.mjs وhome-memory.mjs.
import { OPS } from './what-if.mjs';
import { memoryView } from './home-memory.mjs';
import { explainScenario } from './architect-critic.mjs';

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return n;
};
const fmt = v => (v == null ? '—' : new Intl.NumberFormat('ar-SA-u-nu-latn', { maximumFractionDigits: 2 }).format(v));
const signed = v => (v == null ? 'غير معروف' : (v > 0 ? '+' : '') + fmt(v));
// أسماء عربية لرموز ملاحظات الجودة القادمة من المدقق المستقل (review.mjs)؛ الرمز المجهول يبقى كما هو.
const CODE_AR = { BATH_PRIVACY: 'خصوصية دورة المياه', BEDROOM_FROM_ENTRY: 'غرفة نوم من المدخل مباشرة', CORRIDOR_NARROW: 'ممر ضيق', DUPLICATE_LABEL: 'تسمية مكررة', ELEVATOR_ALIGN: 'محاذاة المصعد', ENTRY_UNFLAGGED: 'مدخل غير معلَّم', EXTERIOR_THIN: 'جدار خارجي رقيق', FIXTURE_OUTSIDE: 'قطعة خارج غرفتها', FIXTURE_OVERLAP: 'تداخل قطع', GAP: 'فجوة في الجدران', GARDEN_PLACEMENT: 'موضع الحديقة', MIN_AREA: 'مساحة أقل من الحد', MIN_WIDTH: 'عرض أقل من الحد', NO_ENTRY: 'لا مدخل', NO_WINDOW: 'غرفة بلا نافذة', OPENING_NEAR_END: 'فتحة قرب طرف الجدار', ORPHAN_LABEL: 'تسمية بلا غرفة', STAIR_NARROW: 'درج ضيق', STAIR_STEPS: 'درجات الدرج', STUB: 'جدار معلّق', SWING_BLOCKED: 'باب يعترضه أثاث', UNLABELLED_ROOM: 'غرفة بلا تسمية', UNREACHABLE_ROOM: 'غرفة لا يوصل إليها', WINDOW_RATIO: 'نسبة النوافذ' };
const human = t => String(t).replace(/ملاحظة جودة: ([A-Z_]+)/g, (m, c) => 'ملاحظة جودة: ' + (CODE_AR[c] || c));
const VERDICT = { ready: ['ok', 'جاهز للاعتماد إن أردته'], needsApproval: ['warn', 'يمس جزءًا اعتمدته — يحتاج موافقتك'], rejected: ['bad', 'مرفوض: يكسر شرطًا إلزاميًا كان متحققًا'], failed: ['bad', 'تعذّر'] };

/**
 * opts: { session, rooms:[{id,name,levelName}], quick:[spec+title], busy, scenario, message, confirmArmed,
 *         onRun(spec), onApprove(), onArm(), onDiscard(), drawPair(beforeCanvas, afterCanvas, scenario) }
 */
export function whatIfCard(opts) {
  const { rooms = [], walls = [], quick = [], busy = false, scenario = null, message = '', confirmArmed = false, onRun, onApprove, onArm, onDiscard, drawPair } = opts;
  const card = el('div', { class: 'card wi', id: 'whatIfCard' }, el('h2', {}, 'ماذا لو؟'),
    el('p', { class: 'hint' }, 'جرّب قرارًا على نسخة منفصلة وشاهد أثره قبل أن تلتزم به. المخطط الأصلي محفوظ دون تغيير.'));
  card.append(el('div', { class: 'wi-quick' }, quick.map(q => el('button', { type: 'button', class: 'ghost', disabled: busy || null, onclick: () => onRun(q) }, q.title))));
  // تجربة مخصصة
  const opSel = el('select', { id: 'wiOp', 'aria-label': 'نوع التعديل' }, Object.entries(OPS).filter(([k]) => !['relocate', 'composite', 'move-fixture'].includes(k)).map(([k, v]) => el('option', { value: k }, v)));
  const roomSel = id => el('select', { id, 'aria-label': 'الغرفة' }, rooms.map(r => el('option', { value: r.id }, r.levelName ? `${r.name} — ${r.levelName}` : r.name)));
  const a = roomSel('wiA'), b = roomSel('wiB'), gain = el('input', { id: 'wiGain', type: 'number', min: '0.5', max: '20', step: '0.5', value: '3', inputmode: 'decimal', 'aria-label': 'المساحة م²' });
  const wall = el('select', { id: 'wiWall', 'aria-label': 'الجدار' }, walls.map(w => el('option', { value: w.id }, w.name)));
  const offset = el('input', { id: 'wiOffset', type: 'number', value: '0.3', step: '0.1', min: '-2', max: '2', inputmode: 'decimal', 'aria-label': 'إزاحة الجدار بالمتر (سالب = الاتجاه المعاكس)' });
  const sync = () => { const op = opSel.value; b.hidden = !['merge', 'connect', 'disconnect', 'open-wall'].includes(op); gain.hidden = !['enlarge', 'shrink'].includes(op); a.hidden = op === 'move'; wall.hidden = offset.hidden = op !== 'move'; };
  opSel.addEventListener('change', sync); sync();
  card.append(el('details', { class: 'wi-custom' }, el('summary', {}, 'تعديل آخر (دمج، تقسيم، وصل، فصل…)'),
    el('div', { class: 'wi-form' }, opSel, a, b, gain, wall, offset, el('button', { type: 'button', disabled: busy || null, onclick: () => {
      const op = opSel.value, spec = { op };
      if (op === 'move') { spec.wall = wall.value; spec.offset = Number(offset.value); if (!spec.wall || !Number.isFinite(spec.offset) || spec.offset === 0 || Math.abs(spec.offset) > 2) return; }
      else if (['merge', 'connect', 'disconnect', 'open-wall'].includes(op)) { spec.a = a.value; spec.b = b.value; } else spec.target = a.value;
      if (['enlarge', 'shrink'].includes(op)) spec.gain = Math.max(.5, Math.min(20, Number(gain.value) || 3));
      onRun(spec);
    } }, 'جرّب'))));
  if (busy) card.append(el('p', { class: 'hint', role: 'status' }, 'أقيس الأثر على نسخة منفصلة…'));
  if (message) card.append(el('p', { class: 'hint', role: 'status' }, message));
  if (!scenario) return card;

  const sc = scenario, lostN = sc.guardian?.lost?.length || 0, [cls, text0] = VERDICT[sc.status] || VERDICT.failed;
  const text = sc.status === 'rejected' && lostN && !sc.hard?.issues?.length ? `مرفوض: فُقد قياس ${lostN} علاقة — لا اعتماد دون دليلها` : text0;
  const res = el('div', { class: 'wi-result', id: 'wiResult' }, el('h3', {}, sc.label), el('p', { class: 'wi-verdict ' + cls }, text));
  if (sc.status === 'failed') { res.append(el('p', {}, sc.reason || '')); card.append(res); return card; }
  if (lostN) res.append(el('div', { class: 'wi-confirm-list' }, el('p', {}, el('b', {}, `العلاقات التي فُقد قياسها (${lostN}):`)), el('ul', {}, sc.guardian.lost.map(r => el('li', {}, `${r.label}: ${r.before ?? '—'} ← غير مقيس`)))));
  if (sc.area && sc.area.before != null && (sc.area.after == null || Math.abs(sc.area.after - sc.area.before) >= .05)) { // عملية لا تغيّر المساحة (فتح جدار، نوافذ) لا تُعرض لها مساحة
    const d = sc.area.after != null ? sc.area.after - sc.area.before : null;
    res.append(el('div', { class: 'wi-area' },
      el('div', {}, el('small', {}, 'المساحة الحالية'), el('b', {}, `${fmt(sc.area.before)} م²`)),
      el('div', {}, el('small', {}, 'المساحة المقترحة'), el('b', {}, `${fmt(sc.area.after)} م²`)),
      el('p', {}, `${sc.area.name}: ${d == null ? '' : d >= 0 ? 'زيادة ' + fmt(d) : 'نقص ' + fmt(-d)} م²`)));
  }
  res.append(el('p', { class: 'hint' }, sc.desc || ''));
  res.append(el('div', { class: 'wi-critic' }, el('b', {}, 'رأي الناقد المعماري'), el('ul', {}, explainScenario(sc).lines.map(t => el('li', {}, t)))));
  // قبل/بعد
  const cb = el('canvas', { class: 'wi-cv', 'aria-label': 'قبل' }), ca = el('canvas', { class: 'wi-cv', 'aria-label': 'بعد' });
  res.append(el('div', { class: 'wi-pair' }, el('figure', {}, cb, el('figcaption', {}, 'الأصل')), el('figure', {}, ca, el('figcaption', {}, 'بعد التعديل'))));
  if (drawPair) requestAnimationFrame(() => drawPair(cb, ca, sc));
  // ما تحقق وما تضرر وما يحتاج مراجعة
  const rv = sc.review && !sc.review.error ? sc.review : null, imp = sc.impact;
  const list = (title, items, k) => items.length ? el('div', { class: 'wi-list ' + k }, el('b', {}, `${title} (${items.length})`), el('ul', {}, items.slice(0, 8).map(x => el('li', {}, human(x))))) : '';
  const improved = [...(imp?.improvements || []).map(r => r.requirement), ...(rv?.fixed || []).map(f => f.title)];
  const harmed = [...(imp?.regressions || []).map(r => r.requirement), ...(rv?.harmed || []).map(f => f.title)];
  res.append(list('ما تحسّن', [...new Set(improved)], 'good'), list('ما تضرر', [...new Set(harmed)], 'bad'), list('يحتاج مراجعة', (rv?.review || []).map(f => f.title), 'warn'));
  if (!improved.length && !harmed.length) res.append(el('p', { class: 'hint' }, 'لم يتغير أي بند في المراجعة.'));
  // حارس العلاقات: كل علاقة بقيمتها قبل وبعد؛ لا تعويض بالدرجة
  const g = sc.guardian;
  if (g) {
    const nf = new Set((g.newFailed || []).map(r => r.id)), ch = g.rows.filter(r => ['REGRESSED', 'LOST', 'ABSENT', 'IMPROVED'].includes(r.change) || nf.has(r.id));
    res.append(el('div', { class: 'wi-guard', id: 'wiGuard' }, el('b', {}, g.verdict === 'BLOCK' ? 'تنبيه: هذا التعديل يُضعف علاقات معمارية' : 'العلاقات المعمارية'),
      ch.length ? el('ul', {}, ch.slice(0, 10).map(r => el('li', { class: r.change === 'IMPROVED' ? 'good' : 'bad' }, `${r.change === 'IMPROVED' ? 'تحسّن' : r.change === 'LOST' ? 'لم يعد مقيسًا' : r.change === 'ABSENT' ? 'غاب مع غرفته' : nf.has(r.id) ? 'ظهر فاشلًا' : 'تراجع'}: ${r.label}${r.unit === 'm' && r.before != null && r.after != null ? ` (${fmt(r.before)} ← ${fmt(r.after)} م)` : ''}`))) : el('p', { class: 'hint' }, 'لم تتغير أي علاقة مقيسة.'),
      g.note ? el('p', { class: 'hint' }, g.note) : ''));
  }
  // الميزان والاقتصاد
  const s = sc.score || {}, e = sc.economy || {};
  res.append(el('table', { class: 'wi-tab' },
    el('tr', {}, el('th', {}, 'البند'), el('th', {}, 'قبل'), el('th', {}, 'بعد')),
    el('tr', {}, el('td', {}, 'درجة الميزان'), el('td', {}, fmt(s.before)), el('td', {}, fmt(s.after))),
    e.built ? el('tr', {}, el('td', {}, 'مسطح البناء م²'), el('td', {}, fmt(e.built.before)), el('td', {}, fmt(e.built.after))) : null,
    ...(e.items || []).filter(i => i.delta).map(i => el('tr', {}, el('td', {}, `${i.label} (${i.unit})`), el('td', {}, fmt(i.before)), el('td', {}, fmt(i.after)))),
    el('tr', {}, el('td', {}, 'فرق التكلفة'), el('td', { colspan: '2' }, e.cost?.status === 'documented' ? `${signed(e.cost.delta)} ريال` : 'غير معروف'))));
  if (e.note) res.append(el('p', { class: 'hint' }, e.note));
  // القرار: لا اعتماد إلا بخطوتين صريحتين
  const can = sc.status === 'ready' || sc.status === 'needsApproval';
  const acts = el('div', { class: 'wi-acts' });
  if (can && !confirmArmed) acts.append(el('button', { type: 'button', onclick: onArm }, 'أريد اعتماد هذا التعديل'));
  if (can && confirmArmed) {
    // شاشة التأكيد: كل تراجع يتجاوز السماحية مذكور باسمه وقيمتيه؛ الفروق داخل السماحية تُعدّ فقط
    const g = sc.guardian || {}, beyond = [...(g.protectedRegressed || []), ...(g.newFailed || []), ...(g.tradeoffs || [])], small = (g.withinTol || []).length;
    if (beyond.length) acts.append(el('div', { class: 'wi-confirm-list' }, el('p', {}, el('b', {}, `ستقبل ${beyond.length} تراجعًا يتجاوز السماحية:`)), el('ul', {}, beyond.map(r => el('li', {}, `${r.label}: ${r.before ?? '—'} ← ${r.after ?? '—'}${r.unit && r.unit !== 'pass' && r.unit !== 'count' ? ' ' + r.unit : ''}`)))));
    if (small) acts.append(el('p', { class: 'hint' }, `${small} فرقًا صغيرًا داخل سماحية القياس (لا يُعد تراجعًا).`));
    acts.append(el('p', { class: 'wi-verdict warn' }, [sc.status === 'needsApproval' ? 'سيتغير جزء اعتمدته سابقًا.' : '', sc.guardian?.verdict === 'BLOCK' ? 'وتقبل تراجع العلاقات المذكورة أعلاه.' : '', 'سيُضاف تصميم معدّل ويبقى الأصل محفوظًا. هل تؤكد؟'].filter(Boolean).join(' ')),
    el('button', { type: 'button', id: 'wiConfirm', onclick: onApprove }, 'نعم، اعتمده'));
  }
  acts.append(el('button', { type: 'button', class: 'ghost', onclick: onDiscard }, 'استبعد'));
  res.append(acts);
  card.append(res);
  return card;
}

/** بطاقة ذاكرة المنزل: الأصل، والأجزاء المعتمدة، وسجل القرارات. */
export function memoryCard(session) {
  const v = memoryView(session);
  const card = el('details', { class: 'card wi-mem', id: 'memoryCard' }, el('summary', {}, el('b', {}, 'ذاكرة المنزل'), ` · ${v.decisions.length} قرار`));
  card.append(el('p', {}, v.original ? `المخطط الأصلي: التصميم ${v.original.design + 1} — ${v.original.intact ? 'محفوظ دون تغيير' : 'تعذّر التحقق من سلامته'}` : 'لم يُحفظ أصل بعد (يُحفظ عند أول تجربة).'));
  card.append(el('p', {}, v.approvedParts.length ? 'الأجزاء المعتمدة: ' + v.approvedParts.map(p => p.name).join('، ') : 'لا أجزاء معتمدة بعد.'));
  if (v.decisions.length) card.append(el('ol', { class: 'wi-log' }, v.decisions.slice(-20).reverse().map(d => el('li', {}, el('small', {}, d.kindAr), ' ', d.text))));
  return card;
}

export default { whatIfCard, memoryCard };
