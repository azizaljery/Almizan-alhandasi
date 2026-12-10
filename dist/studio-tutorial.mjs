// الدرس التفاعلي في المرسم: يتعلم المستخدم الرسم بيده على لوحة تمرين منفصلة، من الجدار الأول إلى المجسم.
// كل درس يعرف شرط إتمامه من حالة المستند الفعلية (لا من نقرة «التالي»)، ويضع نقاطًا نابضة على اللوحة تدل على مكان النقر.
// الجزء الأول (LESSONS وما يخدمها) دوال صرفة تُختبر في Node، والجزء الثاني يربطها بالصفحة.

export const WALL_TARGET = 3.5;
const DOOR_KINDS = new Set(['door', 'door2', 'slider', 'arch', 'garage']);
const WINDOW_KINDS = new Set(['window', 'window2']);
const len = w => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
const mid = w => ({ x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 });
const r2 = n => Math.round(n * 100) / 100;

export function snapshot(doc, stats) {
  return {
    walls: doc.walls.length,
    rooms: stats?.rooms || 0,
    doors: doc.openings.filter(o => DOOR_KINDS.has(o.kind)).length,
    windows: doc.openings.filter(o => WINDOW_KINDS.has(o.kind)).length,
    labels: doc.labels.length,
    fixtures: doc.fixtures.length,
    dimensions: doc.dimensions.length,
    wallSig: doc.walls.map(w => [w.a.x, w.a.y, w.b.x, w.b.y].map(n => n.toFixed(3)).join(',')).join('|'),
  };
}

/** نقاط الإرشاد العالمية لمستطيل يُبنى على أول جدار: B ثم C ثم D ثم العودة إلى A. */
export function roomGuide(first, side = 1, depth = 3) {
  const L = len(first) || 1, ux = (first.b.x - first.a.x) / L, uy = (first.b.y - first.a.y) / L;
  const nx = -uy * side, ny = ux * side;
  const B = first.b, A = first.a, C = { x: B.x + nx * depth, y: B.y + ny * depth }, D = { x: A.x + nx * depth, y: A.y + ny * depth };
  return [{ p: B, label: '١' }, { p: C, label: '٢' }, { p: D, label: '٣' }, { p: A, label: '٤ (للإغلاق)' }];
}

const firstWall = doc => doc.walls[0] || null;
const center = doc => { const pts = doc.walls.flatMap(w => [w.a, w.b]); if (!pts.length) return { x: 2, y: 2 }; return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length }; };
/** الجهة (±1) التي تُرسم إليها الغرفة: الأقرب لمركز اللوحة الحالية لتبقى النقاط داخل الشاشة. */
const roomSide = (doc, view) => { const w = firstWall(doc); if (!w) return 1; const L = len(w) || 1, nx = -(w.b.y - w.a.y) / L, ny = (w.b.x - w.a.x) / L, m = mid(w); const c = view ? { x: view.cx, y: view.cy } : { x: m.x, y: m.y + 1 }; return ((c.x - m.x) * nx + (c.y - m.y) * ny) >= 0 ? 1 : -1; };

export const LESSONS = [
  {
    id: 'wall', title: 'الجدار الأول', tool: 'wall', focus: ['#rail [data-tool="wall"]'],
    say: 'انقر على النقطة ١ لتبدأ الجدار، ثم انقر على النقطة ٢ لتنتهي منه.',
    tip: 'لمس الشاشة أو الفأرة سواء. الجدار يلتقط النقاط تلقائيًا فلا تقلق من الدقة.',
    guide: ({ doc }) => doc.walls.length ? [] : [{ p: { x: 1, y: 1 }, label: '١' }, { p: { x: 4, y: 1 }, label: '٢' }],
    done: ({ s }) => s.walls >= 1,
    ok: 'ممتاز، هذا أول جدار.',
  },
  {
    id: 'length', title: 'طول دقيق', tool: 'select', focus: ['#rail [data-tool="select"]', '#side', '#studioPanelToggle'], keepPanel: true,
    say: `حدّد الجدار بالنقر عليه، ثم اكتب في خانة «الطول» بلوحة التفاصيل الرقم ${WALL_TARGET} واضغط Enter.`,
    sayTouch: `المس الجدار لتحديده، ثم اضغط «تعديل العنصر المحدد» أسفل الشاشة، واكتب ${WALL_TARGET} في خانة «الطول».`, short: `اكتب ${WALL_TARGET} في خانة «الطول»`,
    tip: 'القياسات كلها بالمتر. وأثناء رسم الجدار يمكنك كتابة الطول مباشرة ثم Enter (على الحاسوب).',
    guide: ({ doc }) => { const w = firstWall(doc); return w ? [{ p: mid(w), label: 'انقر هنا' }] : []; },
    done: ({ doc }) => doc.walls.some(w => Math.abs(len(w) - WALL_TARGET) < .006),
    ok: `الجدار الآن ${WALL_TARGET} م بالضبط.`,
  },
  {
    id: 'room', title: 'أغلق غرفة', tool: 'wall', focus: ['#rail [data-tool="wall"]'], clean: true,
    say: 'أكمل الجدران بالنقر على النقاط بالترتيب ١ ثم ٢ ثم ٣ ثم ٤. عند عودتك للنقطة ٤ تُغلق الغرفة وتتلوّن.',
    tip: 'الغرفة لا تُعدّ غرفة حتى تُغلقها الجدران من كل جهة. إن بقيت فجوة اضغط «إغلاق الفجوة» أسفل الشاشة.',
    guide: ({ doc, view }) => { const w = firstWall(doc); return w ? roomGuide(w, roomSide(doc, view), 3) : []; },
    done: ({ s }) => s.rooms >= 1,
    ok: 'أحسنت، أصبح لديك غرفة مغلقة.',
  },
  {
    id: 'door', title: 'ضع بابًا', tool: 'opening', opts: { openingKind: 'door' }, focus: ['#rail [data-tool="opening"]'],
    say: 'مرّر المؤشر على أحد الجدران ثم انقر لوضع الباب. جهة المؤشر تحدد جهة فتحه.',
    tip: 'على الجوال: المس الجدار حيث تريد الباب. تستطيع لاحقًا سحب الباب على الجدار ليغيّر مكانه.',
    guide: ({ doc }) => { const w = longestWall(doc); return w ? [{ p: mid(w), label: 'هنا' }] : []; },
    done: ({ s, base }) => s.doors > base.doors,
    ok: 'الباب في مكانه.',
  },
  {
    id: 'window', title: 'ضع نافذة', tool: 'opening', opts: { openingKind: 'window' }, focus: ['#rail [data-tool="opening"]', '#optbar'],
    say: 'النافذة تُوضع بنفس طريقة الباب. اختر جدارًا مقابلًا للباب وانقر عليه.',
    tip: 'نوع الفتحة يتغير من الشريط أعلى اللوحة (باب، نافذة، باب منزلق…).',
    guide: ({ doc }) => { const w = windowWall(doc); return w ? [{ p: mid(w), label: 'هنا' }] : []; },
    done: ({ s, base }) => s.windows > base.windows,
    ok: 'النافذة تدخل الضوء والهواء.',
  },
  {
    id: 'name', title: 'سمِّ الغرفة', tool: 'room', focus: ['#rail [data-tool="room"]'],
    say: 'انقر داخل الغرفة، ثم اختر نوعها من النافذة التي تظهر (مثلًا غرفة نوم أو مجلس).',
    tip: 'الأسماء تدخل في المراجعة والكميات والمجسم، فتسميتها مفيدة.',
    guide: ({ doc }) => doc.walls.length ? [{ p: center(doc), label: 'داخل الغرفة' }] : [],
    done: ({ s, base }) => s.labels > base.labels,
    ok: 'الغرفة صار لها اسم.',
  },
  {
    id: 'fixture', title: 'أضف أثاثًا', tool: 'fixture', opts: { fixtureKind: 'bed-double' }, focus: ['#rail [data-tool="fixture"]', '#side'],
    say: 'انقر داخل الغرفة لتضع السرير. إن أردت قطعة أخرى فاخترها من تبويب «الأثاث» ثم انقر.',
    tip: 'قرب الأثاث من جدار فيلتصق به ويدور تلقائيًا. اضغط R لتدويره.',
    guide: ({ doc }) => doc.walls.length ? [{ p: center(doc), label: 'هنا' }] : [],
    done: ({ s, base }) => s.fixtures > base.fixtures,
    ok: 'وصلت أول قطعة أثاث.',
  },
  {
    id: 'dimension', title: 'قِس بُعدًا', tool: 'dimension', focus: ['#rail [data-tool="dimension"]'],
    say: 'انقر على طرفي جدار (١ ثم ٢)، ثم حرّك المؤشر لجهة وضع القياس وانقر.',
    tip: 'قياس أداة «القياس السريع» لا يُحفظ، أما «البعد» فيبقى على المخطط.',
    guide: ({ doc }) => { const w = firstWall(doc); return w ? [{ p: w.a, label: '١' }, { p: w.b, label: '٢' }] : []; },
    done: ({ s, base }) => s.dimensions > base.dimensions,
    ok: 'البعد مسجل على المخطط.',
  },
  {
    id: 'move', title: 'حرّك جدارًا', tool: 'select', focus: ['#rail [data-tool="select"]'],
    say: 'اسحب أي جدار بإصبعك أو بالفأرة إلى مكان جديد وأفلته.',
    tip: 'اسحب طرف الجدار المحدد لتغيير طوله، أو اسحب منتصفه لنقله كله.',
    guide: ({ doc }) => { const w = bareWall(doc); return w ? [{ p: mid(w), label: 'اسحب' }] : []; },
    done: ({ s, base }) => s.wallSig !== base.wallSig,
    ok: 'تحرك الجدار. لا مشكلة لو لم يعجبك المكان.',
  },
  {
    id: 'undo', title: 'تراجع عن خطأ', tool: 'select', focus: ['#undo'],
    say: 'اضغط زر التراجع ↶ في الأعلى لتعيد الجدار إلى مكانه.',
    tip: 'اختصار الحاسوب: Ctrl+Z، وللإعادة Ctrl+Shift+Z. كل تعديل في المرسم يمكن التراجع عنه.',
    guide: () => [],
    done: ({ editor, s, base, mem }) => (mem.preMove != null && s.wallSig === mem.preMove) || (editor.history.canRedo && !base.redo),
    ok: 'رجع كل شيء كما كان. جرّب بلا خوف.',
  },
  {
    id: '3d', title: 'شاهده مجسمًا', tool: 'select', focus: ['.studio-view [data-view="3d"]'],
    say: 'اضغط «المجسم» في الأعلى لترى ما رسمته بثلاثة أبعاد.',
    tip: 'اسحب لتدور حول المبنى. وتستطيع العودة للمخطط من الزر نفسه.',
    guide: () => [],
    done: ({ view }) => view !== 'plan',
    ok: 'هذا بيتك بثلاثة أبعاد.',
  },
];

/** أطول جدار بلا فتحات: الدرس يطلب سحب الجدار نفسه لا سحب باب عليه. */
function bareWall(doc) { const bare = doc.walls.filter(w => !doc.openings.some(o => o.wall === w.id)); return [...(bare.length ? bare : doc.walls)].sort((a, b) => len(b) - len(a))[0] || null; }
function longestWall(doc) { return [...doc.walls].sort((a, b) => len(b) - len(a))[0] || null; }
function windowWall(doc) {
  const door = doc.openings.find(o => DOOR_KINDS.has(o.kind)), dw = door && doc.walls.find(w => w.id === door.wall), dm = dw ? mid(dw) : null;
  if (!dm) return longestWall(doc);
  return [...doc.walls].sort((a, b) => { const da = Math.hypot(mid(a).x - dm.x, mid(a).y - dm.y), db = Math.hypot(mid(b).x - dm.x, mid(b).y - dm.y); return db - da; })[0] || null;
}

/** يضمن ما تحتاجه الدروس اللاحقة إن تخطّاه المستخدم: جدار، ثم غرفة مغلقة. */
export function ensurePrereqs(index, editor) {
  const at = id => LESSONS.findIndex(l => l.id === id), quiet = { silent: true }, t = editor.opts.thickness;
  if (index > at('length') && !editor.doc.walls.length) editor.exec({ type: 'add-wall', level: editor.levelId, a: { x: 1, y: 1 }, b: { x: 1 + WALL_TARGET, y: 1 }, t, kind: 'wall' }, 'جدار', quiet);
  if (index > at('room') && !editor.stats().rooms) {
    const w = firstWall(editor.doc); if (!w) return; const g = roomGuide(w, 1, 3);
    for (let i = 0; i < 4; i++) editor.exec({ type: 'add-wall', level: editor.levelId, a: g[(i + 3) % 4].p, b: g[i].p, t, kind: 'wall' }, 'جدار', quiet);
  }
}

export function lessonDone(i, ctx) { return !!LESSONS[i]?.done(ctx); }
export const FIRST_SEEN_KEY = 'mizan.studio.tutorial.v1';

// ------------------------------------------------------------------------------------------------ DOM controller
const ar = n => String(n); // الأرقام غربية في الموقع كله (قرار المالك 2026-12-08)

export function mountTutorial({ editor, $, store, createDoc, serialize, parseDoc, loadDoc, getView, setView, toast, closePanel }) {
  const touchLayout = matchMedia('(max-width:860px)');
  const pane = $('planPane');
  let state = null;   // { i, base, stash, hadWork, advancing, practiceTitle }
  const layer = document.createElement('div'); layer.className = 'tut-guides'; layer.setAttribute('aria-hidden', 'true'); pane.append(layer);
  const card = document.createElement('section'); card.className = 'tut-card'; card.hidden = true; card.setAttribute('role', 'region'); card.setAttribute('aria-label', 'الدرس التعليمي'); pane.append(card);
  let raf = 0, lastSig = '', focused = [];

  const ctxNow = () => { const doc = editor.doc; return { editor, doc, s: snapshot(doc, editor.stats()), base: state?.base || snapshot(doc, editor.stats()), mem: state?.mem || {}, view: getView(), viewState: editor.view }; };
  const isPractice = () => !!state;
  const clearFocus = () => { for (const n of focused) n.classList.remove('tut-focus'); focused = []; };
  const setFocus = sels => { clearFocus(); for (const q of sels || []) for (const n of document.querySelectorAll(q)) { n.classList.add('tut-focus'); focused.push(n); } };

  function h(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(text, cls, fn) { const b = h('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  function fitTo(points) {
    const W = editor.W, H = editor.H; if (!W || !H) return;
    const pts = [...points, ...editor.doc.walls.flatMap(w => [w.a, w.b])];
    if (!pts.length) pts.push({ x: 0, y: 0 }, { x: 5.5, y: 4 });
    const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x)), y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
    const w = Math.max(x1 - x0, 3), hh = Math.max(y1 - y0, 3), padX = Math.min(70, W * .12), top = Math.max(84, H * .14) /* شريحة الأدوار وزر «+» العائم أعلى اللوحة: لا نضع النقاط تحتها */, bottom = Math.min(H * .6, (card.hidden ? 0 : card.offsetHeight) + 30);
    const scale = Math.max(14, Math.min((W - padX * 2) / w, (H - top - bottom) / hh)), yc = (top + (H - bottom)) / 2;
    editor.view = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 + (yc - H / 2) / scale, scale };
    editor.markDirty();
  }

  function guides() {
    if (!state) return [];
    const L = LESSONS[state.i]; if (!L?.guide) return [];
    return L.guide({ ...ctxNow(), view: editor.view });
  }
  function drawGuides() {
    raf = 0; if (!state) return;
    const g = state.guides || [], sig = g.map(x => x.label + x.p.x + x.p.y).join('|') + JSON.stringify(editor.view) + editor.W + editor.H;
    if (sig !== lastSig) {
      lastSig = sig; layer.replaceChildren();
      for (const it of g) { const s = editor.screen(it.p); const d = h('span', 'tut-dot'); d.style.left = s.x + 'px'; d.style.top = s.y + 'px'; d.append(h('i', 'tut-ring'), h('b', 'tut-lab', it.label)); layer.append(d); }
    }
    raf = requestAnimationFrame(drawGuides);
  }

  function enterLesson(i) {
    state.i = i; const L = LESSONS[i];
    if (!L) return finish();
    ensurePrereqs(i, editor);
    state.base = { ...snapshot(editor.doc, editor.stats()), redo: editor.history.canRedo }; state.skipped = false; state.advancing = false;
    if (L.clean) editor.cancel();
    editor.setTool(L.tool, L.opts || {}); if (touchLayout.matches && !L.keepPanel) closePanel?.();
    render(); state.guides = guides(); fitTo(state.guides.map(x => x.p)); lastSig = '';
    setFocus(L.focus);
    if (!raf) raf = requestAnimationFrame(drawGuides);
  }

  function render() {
    const L = LESSONS[state.i], n = LESSONS.length; card.replaceChildren(); card.className = 'tut-card lesson';
    const top = h('div', 'tut-top'); top.append(h('span', 'tut-step', `الدرس ${ar(state.i + 1)} من ${ar(n)}`));
    const bar = h('div', 'tut-bar'), fill = h('i'); fill.style.width = Math.round(state.i / n * 100) + '%'; bar.append(fill); top.append(bar);
    top.append(btn('×', 'tut-x', () => askExit()));
    top.lastChild.setAttribute('aria-label', 'إنهاء الدرس');
    card.append(top, h('h3', '', L.title), h('p', 'tut-say', touchLayout.matches && L.sayTouch ? L.sayTouch : L.say), h('p', 'tut-short', `${ar(state.i + 1)}. ${L.short || L.title}`));
    const tip = h('p', 'tut-tip', L.tip); tip.hidden = true; card.append(tip);
    const act = h('div', 'tut-actions');
    if (state.i > 0) act.append(btn('السابق', 'tut-btn', () => { state.skipped = false; enterLesson(state.i - 1); }));
    act.append(btn('تلميح', 'tut-btn', () => { tip.hidden = !tip.hidden; }));
    act.append(btn('تخطَّ هذه الخطوة', 'tut-btn ghost', () => { state.skipped = true; enterLesson(state.i + 1); }));
    card.append(act); card.hidden = false;
  }

  function ok() {
    const L = LESSONS[state.i]; state.advancing = true;
    card.className = 'tut-card done'; card.replaceChildren();
    const done = h('div', 'tut-ok'); done.append(h('b', '', '✓'), h('span', '', L.ok)); card.append(done);
    setTimeout(() => { if (state) enterLesson(state.i + 1); }, 1100);
  }

  /** يُستدعى بعد كل حدث للمحرر أو تبديل العرض. */
  function check() {
    if (!state || !state.ready || state.advancing) return;
    const L = LESSONS[state.i]; if (!L) return;
    const c = ctxNow(); state.guides = L.guide ? L.guide({ ...c, view: editor.view }) : [];
    if (L.done(c)) { if (L.id === 'move') state.mem.preMove = c.base.wallSig; ok(); }
  }

  function finish() {
    setView?.('plan'); cancelAnimationFrame(raf); raf = 0; layer.replaceChildren(); clearFocus();
    card.className = 'tut-card'; card.replaceChildren();
    try { store.set(FIRST_SEEN_KEY, JSON.stringify({ done: true, at: Date.now() })); } catch { /* ... */ }
    card.append(h('h3', '', 'أتممت الدرس 🎉'), h('p', 'tut-say', 'رسمت جدارًا وغرفة وبابًا ونافذة، وسمّيت الغرفة وأثثتها، وقست وحرّكت وتراجعت وشاهدت المجسم. هذه كل أساسيات المرسم.'));
    const act = h('div', 'tut-actions col');
    if (state.hadWork) {
      act.append(btn('العودة إلى مشروعي', 'tut-btn primary', () => exit({ restore: true })));
      act.append(btn('تنزيل نسخة من التمرين', 'tut-btn', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([serialize(editor.doc)], { type: 'application/json' })); a.download = 'تمرين-المرسم.json'; document.body.append(a); a.click(); a.remove(); }));
    } else {
      act.append(btn('أكمل الرسم على هذه اللوحة', 'tut-btn primary', () => exit({ keep: true })));
      act.append(btn('لوحة جديدة فارغة', 'tut-btn', () => exit({ blank: true })));
    }
    card.append(act); card.hidden = false;
  }

  function askExit() {
    if (!state) return;
    card.replaceChildren(h('h3', '', 'إنهاء الدرس؟'), h('p', 'tut-say', state.hadWork ? 'سيعود مشروعك المحفوظ كما كان، وتُحذف لوحة التمرين.' : 'تُحذف لوحة التمرين وتبدأ لوحة فارغة.'));
    const act = h('div', 'tut-actions'); act.append(btn('أنهِ الدرس', 'tut-btn primary', () => exit({ restore: state.hadWork, blank: !state.hadWork })), btn('أكمل الدرس', 'tut-btn', () => render()));
    card.append(act);
  }

  function exit({ restore = false, keep = false, blank = false } = {}) {
    const st = state; state = null; cancelAnimationFrame(raf); raf = 0; layer.replaceChildren(); clearFocus(); card.hidden = true; card.replaceChildren();
    document.body.classList.remove('tutorial-on');
    if (restore && st?.stash) { try { loadDoc(parseDoc ? parseDoc(st.stash) : JSON.parse(st.stash)); } catch { loadDoc(createDoc({ title: 'مشروع جديد' })); } toast?.('عاد مشروعك كما كان'); }
    else if (blank || !keep) { loadDoc(createDoc({ title: 'مشروع جديد' })); editor.setTool('select'); }
    else { editor.setTool('select'); toast?.('تابع الرسم على هذه اللوحة، وهي تُحفظ الآن تلقائيًا'); }
    setView?.('plan');
  }

  function intro() {
    const hadWork = !!(editor.doc.walls.length || editor.doc.fixtures.length);
    card.replaceChildren(); card.className = 'tut-card';
    card.append(h('span', 'tut-step', 'تعلّم الرسم'), h('h3', '', 'ارسم بيتًا صغيرًا بيدك في ثماني دقائق'),
      h('p', 'tut-say', hadWork ? 'ستعمل على لوحة تمرين منفصلة، ومشروعك الحالي محفوظ ولن يُمس، ثم تعود إليه حين تنتهي.' : 'تبدأ من جدار واحد، ثم غرفة، ثم باب ونافذة وأثاث، وكل خطوة تتحقق منها المنصة بنفسها قبل أن تنتقل بك للتي بعدها.'));
    const act = h('div', 'tut-actions col'); act.append(btn('ابدأ الدرس', 'tut-btn primary', () => start(hadWork)), btn('لاحقًا', 'tut-btn ghost', () => { card.hidden = true; }));
    card.append(act); card.hidden = false;
  }

  function start(hadWork) {
    const stash = hadWork ? serialize(editor.doc) : null;
    // الحالة تُنشأ أولًا (غير جاهزة) كي لا يحفظ الحفظ التلقائي لوحة التمرين مكان مشروعه، وكي لا يقرأ الفحص مستندَه القديم على أنه تمرين
    state = { i: 0, base: null, mem: {}, stash, hadWork, advancing: false, skipped: false, guides: [], ready: false };
    document.body.classList.add('tutorial-on');
    setView?.('plan'); loadDoc(createDoc({ title: 'لوحة تمرين' }));
    state.ready = true; enterLesson(0);
  }

  // أزرار العرض تغيّر data-view مباشرة، فنراقبها بدل الاعتماد على نداء من كل مسار
  try { new MutationObserver(() => check()).observe($('app'), { attributes: true, attributeFilter: ['data-view'] }); } catch { /* ... */ }
  return { open: intro, check, isPractice, get active() { return !!state; } };
}
