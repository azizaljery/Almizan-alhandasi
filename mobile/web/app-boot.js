/* الميزان الهندسي — إقلاع التطبيق (iOS وAndroid).
 * نص كلاسيكي متزامن يُحقن أول <head> في كل صفحة من نسخة التطبيق فقط (scripts/build-app.mjs)؛ الموقع لا يحمّله.
 * يعمل قبل أي نص للصفحة فيضبط ما يختلف بين المتصفح والتطبيق دون نسخة ثانية من أي محرك:
 *   1) مسارات /api تُوجَّه إلى خادم الميزان نفسه (لا أسرار هنا: المفاتيح كلها في الخادم كما في الموقع)، بلا ملفات تعريف الارتباط.
 *   2) المشروع الحالي يُستأنف عند فتح التطبيق (لا «دخول جديد» يبدأ مشروعًا فارغًا كما في تبويب متصفح جديد).
 *   3) التنزيلات (الكتاب، اللوحة، DXF، ZIP، Excel) تُحفظ في ملفات الجهاز وتُشارك بدل رابط تنزيل لا يعمل داخل التطبيق.
 *   4) الطباعة: لا طباعة مباشرة من عارض الويب داخل التطبيق؛ تُعرض بدائلها (الكتاب أو اللوحة ملفًا يُشارك ويُطبع).
 */
(function () {
  'use strict';
  var C = window.MIZAN_APP || {};
  var cap = window.Capacitor;
  var native = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  var platform = native && typeof cap.getPlatform === 'function' ? cap.getPlatform() : (C.preview || 'preview');
  var root = document.documentElement;
  var shortSide = Math.min(screen.width || 0, screen.height || 0);
  root.classList.add('mz-app', 'mz-' + platform, shortSide >= 600 ? 'mz-tablet' : 'mz-phone');
  root.dataset.mzPlatform = platform;
  window.MIZAN_APP = Object.assign({}, C, { native: native, platform: platform, tablet: shortSide >= 600 });

  // ---- 1) /api ← خادم الميزان. الصفحات تستدعي '/api/...' نسبةً إلى أصلها؛ أصل التطبيق محلي (capacitor://localhost أو https://localhost).
  var API = String(C.apiOrigin || '').replace(/\/+$/, '');
  function toApi(u) {
    if (!API) return null;
    try { var url = new URL(u, location.href); if (url.origin === location.origin && url.pathname.indexOf('/api/') === 0) return API + url.pathname + url.search; } catch (e) { /* ليس رابطًا */ }
    return null;
  }
  window.MIZAN_APP.apiUrl = function (path) { return toApi(path) || path; };
  var fetch0 = window.fetch && window.fetch.bind(window);
  if (fetch0) window.fetch = function (input, init) {
    var raw = typeof input === 'string' ? input : (input && typeof input.href === 'string' && !(input instanceof Request)) ? input.href : (input && input.url);
    var to = raw && toApi(raw);
    if (!to) return fetch0(input, init);
    var opts = Object.assign({}, init || {}, { credentials: 'omit', mode: 'cors' });
    if (typeof Request !== 'undefined' && input instanceof Request) return fetch0(new Request(to, input), opts);
    return fetch0(to, opts);
  };
  var open0 = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    var to = toApi(url); if (to) { arguments[1] = to; this.withCredentials = false; }
    return open0.apply(this, arguments);
  };
  if (navigator.sendBeacon) { var beacon0 = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = function (url, data) { return beacon0(toApi(url) || url, data); }; }

  // ---- 2) استئناف المشروع: علامة الجلسة النشطة (انظر dist/project-lifecycle.mjs) تُضبط قبل أن تقرأها الصفحة الرئيسية.
  //      المشروع الجديد في التطبيق قرار صريح من «مشاريعي» يحفظ الحالي أولًا.
  try { sessionStorage.setItem('mizan.tab.active.v1', '1'); sessionStorage.setItem('mizan.tab.seen.v1', String(Date.now())); } catch (e) { /* بلا تخزين جلسة */ }

  // ---- 3) التنزيلات ← ملفات الجهاز ومشاركتها. الحفظ الفعلي في app-shell (يُحمَّل بعد قليل)؛ ما يصل قبله ينتظر في طابور.
  var pending = window.__mizanPendingSaves = window.__mizanPendingSaves || [];
  function save(name, href) {
    // الرابط يُقرأ فورًا: الصفحات تُلغي blob: بعد نصف ثانية من النقر
    var data = fetch0 ? fetch0(href).then(function (r) { if (!r.ok && r.status !== 0) throw new Error('تعذّر قراءة الملف'); return r.blob(); }) : Promise.reject(new Error('لا قراءة'));
    var job = { name: name || 'mizan-file', blob: data };
    if (typeof window.__mizanSave === 'function') window.__mizanSave(job); else pending.push(job);
  }
  function grab(a) {
    if (!native || !a || a.getAttribute('download') === null) return false;
    var href = a.href || '';
    if (!/^(blob:|data:)/.test(href) && href.indexOf(location.origin + '/') !== 0) return false;
    save(a.getAttribute('download') || decodeURIComponent(href.split('/').pop() || ''), href);
    return true;
  }
  var click0 = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (grab(this)) return undefined; return click0.apply(this, arguments); };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (a && !e.defaultPrevented && grab(a)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // ---- 4) الطباعة داخل التطبيق
  if (native) window.print = function () { if (typeof window.__mizanPrint === 'function') window.__mizanPrint(); else (window.__mizanPendingPrint = true); };

  // ---- 5) أخطاء مقروءة في سجل الجهاز: جسر Capacitor يحوّل كائن Error إلى {} فيضيع سببه.
  if (native) {
    try {
      var err = console.error.bind(console);
      var show = function (x) { return x instanceof Error ? x.name + ': ' + x.message + (x.stack ? ' | ' + String(x.stack).split('\n').slice(0, 3).join(' | ') : '') : x; };
      console.error = function () { return err.apply(null, Array.prototype.map.call(arguments, show)); };
      window.addEventListener('unhandledrejection', function (e) { err('MZ_REJECT', show(e.reason)); });
    } catch (e) { /* السجل الأصلي يبقى كما هو */ }
  }
})();
