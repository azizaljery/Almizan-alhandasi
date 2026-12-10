// غلاف التطبيق (iOS وAndroid): ما يجعل الواجهة تطبيقًا لا موقعًا داخل إطار. يُحقن في نسخة التطبيق فقط (scripts/build-app.mjs).
// - شريط تبويب أصلي أسفل الجوال، وشريط جانبي في التابلت: مشاريعي، شرعاء، المرسم، ثلاثي الأبعاد، المخرجات.
// - زر الرجوع في Android، وشريط «بلا اتصال»، وإخفاء شاشة الافتتاح بعد أول رسم، ولمسة اهتزاز خفيفة على التبويب.
// - التنزيلات تُحفظ وتُشارك (app-boot يلتقطها)، والطباعة تُستبدل ببديل صادق.
// لا منطق تصميم هنا: المحركات وشرعاء وعزيز وMizan Score هي نفسها في الموقع.
import N from './native.mjs';
import { routeLink, LINK_PAGES } from './app-links.mjs';

const APP = globalThis.MIZAN_APP || {};
globalThis.MizanNative = N; // تستعمله الصفحات المشتركة (الكاميرا لصور الموقع) إن وُجد، ولها بديل ويب
const ROOT = new URL('../', import.meta.url); // جذر نسخة التطبيق (الصفحات المتداخلة مثل mep/systems.html تصل إليه أيضًا)
const page = (location.pathname.split('/').pop() || 'app-home.html').replace(/\.html$/, '') || 'app-home';
const TABS = [
  ['app-home', 'مشاريعي', 'M3 7h7l2 2h9v11H3zM3 7V4h7l2 3'],
  ['home', 'شرعاء', 'M4 5h16v11H8l-4 4zM8 9h8M8 12h5'],
  ['studio', 'المرسم', 'M3 21l4-1 11-11-3-3L4 17zM14 6l3 3M3 3h8M3 3v8'],
  ['view3d', 'ثلاثي الأبعاد', 'm12 2 10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10'],
  ['final', 'المخرجات', 'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h8'],
];
const OWNER = { design: 'home', request: 'app-home', tools: 'app-home', delivery: 'final', systems: 'final', 'app-selftest': 'app-home', index: 'app-home', planner: 'home' };

function el(tag, attrs = {}, ...kids) { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined) e.setAttribute(k, v); } for (const k of kids.flat()) e.append(k?.nodeType ? k : document.createTextNode(String(k ?? ''))); return e; }
function icon(d) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; }

export function toast(text, { error = false, ms = 3200 } = {}) {
  let t = document.querySelector('.mz-app-toast');
  if (!t) { t = el('div', { class: 'mz-app-toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = text; t.classList.toggle('err', !!error); t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, ms);
}

function tabbar() {
  if (document.querySelector('.mz-apptabs')) return;
  const current = TABS.some(([id]) => id === page) ? page : (OWNER[page] || null);
  const nav = el('nav', { class: 'mz-apptabs', 'aria-label': 'أقسام التطبيق' });
  for (const [id, label, d] of TABS) {
    const a = el('a', { href: new URL(id + '.html', ROOT).href, ...(id === current ? { 'aria-current': 'page' } : {}) }, icon(d), el('span', {}, label));
    a.addEventListener('click', () => { N.haptic('LIGHT'); });
    nav.append(a);
  }
  document.body.append(nav);
  document.documentElement.classList.add('mz-has-tabs');
}

async function offlineBanner() {
  const bar = el('div', { class: 'mz-offline', role: 'status', hidden: '' }, 'بلا اتصال: التصميم والمرسم و3D والمخرجات تعمل على جهازك؛ شرعاء الذكية والصورة الاحترافية وحجز التسليم والطلبات تحتاج اتصالًا.');
  document.body.append(bar);
  const set = s => { bar.hidden = s?.connected !== false; document.documentElement.classList.toggle('mz-offline-on', s?.connected === false); };
  set(await N.networkStatus()); N.onNetwork(set);
}

function backButton() {
  N.onBack(() => {
    const open = document.querySelector('dialog[open]'); if (open) { open.close?.(); return; }
    const sheet = document.querySelector('.mz-sheet:not([hidden])'); if (sheet) { sheet.hidden = true; return; }
    if (page !== 'app-home' && history.length > 1) { history.back(); return; }
    if (page !== 'app-home') { location.href = new URL('app-home.html', ROOT).href; return; }
    N.exitApp();
  });
}

// ---- التنزيلات: كل ملف تنزّله الصفحات (الكتاب، اللوحة، DXF، ZIP، Excel، الصور) يُحفظ ويُفتح له خيار المشاركة/الحفظ
async function saveJob(job) {
  try {
    const blob = await job.blob, r = await N.saveAndShare(job.name, blob, { title: job.name });
    if (N.isNative()) toast(r.shared ? `«${job.name}» جاهز: اختر «حفظ في الملفات» أو المشاركة.` : `حُفظ «${job.name}» في ملفات التطبيق.`);
  } catch (e) { toast('تعذّر حفظ الملف: ' + (e?.message || e), { error: true, ms: 5000 }); }
}
globalThis.__mizanSave = saveJob;
for (const job of (globalThis.__mizanPendingSaves || []).splice(0)) saveJob(job);

// ---- الطباعة: عارض الويب داخل التطبيق لا يطبع مباشرة. البديل الصادق: ملف يُشارك ويُطبع من تطبيق آخر.
function printSheet() {
  let s = document.querySelector('.mz-sheet.print');
  if (!s) {
    const btn = (label, sel) => el('button', { type: 'button', class: 'mz-btn', onclick: () => { s.hidden = true; document.querySelector(sel)?.click(); } }, label);
    s = el('div', { class: 'mz-sheet print', role: 'dialog', 'aria-label': 'الطباعة' },
      el('div', { class: 'mz-sheet-box' },
        el('h2', {}, 'الطباعة من التطبيق'),
        el('p', {}, 'الطباعة المباشرة غير متاحة داخل التطبيق بعد. نزّل الملف، ثم افتحه من «الملفات» أو المتصفح واطبعه أو احفظه PDF.'),
        document.getElementById('btnBoard') ? btn('لوحة العرض A3', '#btnBoard') : '',
        document.getElementById('btnBook') ? btn('كتاب المشروع', '#btnBook') : '',
        el('button', { type: 'button', class: 'mz-btn ghost', onclick: () => { s.hidden = true; } }, 'إغلاق')));
    document.body.append(s);
  }
  s.hidden = false;
}
globalThis.__mizanPrint = printSheet;
if (globalThis.__mizanPendingPrint) { globalThis.__mizanPendingPrint = false; setTimeout(printSheet, 0); }

async function deepLinks() {
  const go = url => { const to = routeLink(url, ROOT); if (to && to !== location.href) location.href = to; };
  N.listen('App', 'appUrlOpen', e => go(e?.url));
  const launch = await N.call('App', 'getLaunchUrl').catch(() => null);
  if (launch?.url && !sessionStorage.getItem('mz.launch.handled')) { sessionStorage.setItem('mz.launch.handled', '1'); go(launch.url); }
}

// فحص آلي على المحاكيات فقط: سكربت الفحص يكتب mizan-ci.json في مجلد التطبيق الخاص قبل التشغيل، ويُحذف الملف فور قراءته.
// {"open":"<صفحة>"} يفتح صفحة واحدة. {"tour":[صفحات],"dwell":ms} يتنقّل بينها في تشغيل واحد ويكتب في السجل لكل صفحة
// سطر MZ_TOUR بمقاسات العرض ومناطق الأمان (ليلتقط السكربت لقطة في وقتها ويكشف أي خلل في الارتفاع أو الحواف).
// لا يكتبه إلا من يصل إلى حاوية التطبيق (محاكي أو بناء تطوير)، ولا يفتح إلا صفحات القائمة البيضاء نفسها لروابط almizan://.
const CI_FILE = 'mizan-ci.json', CI_TOUR = 'mz.ci.tour';
const openPage = p => { const to = routeLink(p === 'app-selftest' ? 'almizan://selftest' : 'almizan://open/' + encodeURIComponent(p), ROOT); if (to && to !== location.href) { location.replace(to); return true; } return false; };
function ciMetrics() {
  const cs = getComputedStyle(document.documentElement), vv = globalThis.visualViewport;
  const inset = k => cs.getPropertyValue('--safe-area-inset-' + k).trim() || null;
  const bar = document.querySelector('.mz-apptabs')?.getBoundingClientRect();
  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.append(probe); const ps = getComputedStyle(probe), env = [ps.paddingTop, ps.paddingRight, ps.paddingBottom, ps.paddingLeft].map(v => parseFloat(v) || 0); probe.remove();
  return { page, iw: innerWidth, ih: innerHeight, vh: vv ? Math.round(vv.height) : null, ch: document.documentElement.clientHeight, sw: screen.width, sh: screen.height, dpr: devicePixelRatio,
    css: [inset('top'), inset('right'), inset('bottom'), inset('left')], env, bar: bar ? [Math.round(bar.top), Math.round(bar.bottom)] : null };
}
function ciTourStep() {
  let t = null; try { t = JSON.parse(sessionStorage.getItem(CI_TOUR) || 'null'); } catch { t = null; }
  if (!t || !Array.isArray(t.pages)) return false;
  N.listen('Keyboard', 'keyboardWillShow', e => console.log('MZ_KB ' + JSON.stringify({ page, ...e })));
  const step = t.i;
  console.log('MZ_TOUR ' + JSON.stringify({ step, want: t.pages[step], ...ciMetrics() }));
  setTimeout(() => console.log('MZ_TOUR_LATE ' + JSON.stringify({ step, ...ciMetrics() })), 5000);
  setTimeout(() => {
    t.i += 1;
    if (t.i >= t.pages.length) { sessionStorage.removeItem(CI_TOUR); console.log('MZ_TOUR_DONE'); return; }
    sessionStorage.setItem(CI_TOUR, JSON.stringify(t));
    if (!openPage(t.pages[t.i])) ciTourStep();
  }, t.dwell);
  return true;
}
async function ciOpen() {
  if (ciTourStep()) return;
  if (sessionStorage.getItem('mz.ci.checked')) return; sessionStorage.setItem('mz.ci.checked', '1');
  if (!(await N.exists(CI_FILE))) return;
  let cfg = {}; try { cfg = JSON.parse(await N.readText(CI_FILE)) || {}; } catch { /* ملف تالف: يُحذف فقط */ }
  try { await N.removeFile(CI_FILE); } catch { /* حُذف */ }
  if (Array.isArray(cfg.tour)) {
    const pages = cfg.tour.map(String).filter(p => LINK_PAGES.includes(p)).slice(0, 12);
    if (!pages.length) return;
    sessionStorage.setItem(CI_TOUR, JSON.stringify({ pages, i: 0, dwell: Math.min(60000, Math.max(3000, Number(cfg.dwell) || 15000)) }));
    if (!openPage(pages[0])) ciTourStep();
    return;
  }
  openPage(String(cfg.open || ''));
}

function ready() {
  tabbar();
  offlineBanner();
  if (N.isNative()) { backButton(); N.setBars('LIGHT'); deepLinks(); ciOpen(); }
  // شاشة الافتتاح تبقى حتى يُرسم أول إطار للصفحة الأولى
  requestAnimationFrame(() => requestAnimationFrame(() => N.hideSplash()));
  document.documentElement.dataset.mzReady = '1';
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true }); else ready();

export default { toast, APP };
