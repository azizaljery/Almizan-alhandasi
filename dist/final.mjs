// صفحة مخرجات التصميم: تقرأ المشروع المحفوظ من المرسم وتعرض المخرجات وتولّد كتاب المشروع.
import './visit-touch.mjs';
import { parseDoc } from './draw/doc.mjs';
import { STUDIO_KEY, loadSavedDNA } from './draw/handoff.mjs';
import { buildFinalData, projectBookHtml, designReasons, sheetNote, NEXT_STAGES, areaSchedule } from './final-outputs.mjs';
import { GRADES } from './draw/quantities-doc.mjs';
import { structureCsv } from './draw/structure-sheet.mjs';
import { drawingSetFiles } from './draw/drawing-set.mjs';
import { stairCheckLines } from './draw/stair-check.mjs';
import { privacyIndex } from './intel/privacy-index.mjs';
import { climateZoning } from './intel/climate-zoning.mjs';
import { optimizeVariants } from './intel/variant-optimizer.mjs';
import { mepSummaryHtml, mepQuantityRow, applyMepRow, mepQuantitiesHtml, quantityTables, NOT_COMPUTED_AR } from './final-outputs.mjs';
import { serialize } from './draw/doc.mjs';
import { isCostUnpriced, UNPRICED_TOTAL_AR } from './field-guards.mjs';
import { packCardHtml, mountEngineerPack } from './pack/engineer-pack-ui.mjs';
import { mountConsent } from './archive-consent.mjs';
import { mountDelivery } from './delivery-ui.mjs';
import { loadBoundSnapshot } from './bound-snapshot.mjs';
import { loadPlan3d } from './plan3d-shots.mjs';
import { loadFacadeViews } from './facade-views.mjs';
import { listPhotos, addPhoto, removePhoto, pickPhoto, PHOTO_LIMITS } from './site-photos.mjs';
import { projectId } from './project-library.mjs';
import { sessionForDocument } from './project-context.mjs';

const RATES_KEY = 'mizan.final.rates.v1', SNAP_KEY = 'mizan.studio.snap3d.v1', SESSION_KEY = 'mizan.design.session.v1';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const AR_LINK = '<p class="muted"><a href="./view3d.html#ar">اعرضه في أرضي بالواقع المعزز</a> — العرض تقريبي لتصور الحجم، وليس مخططًا تنفيذيًا.</p>';
const fmt = v => (v === null || v === undefined ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* التخزين غير متاح */ } };
let state = { rates: {}, reservePct: '', vatPct: '' }, doc = null, dna = null, data = null, mep = null, proPhoto = null;
let boundSnapshot = null, delivery = null, plan3d = null, facadeViews = null, sitePhotos = [];
try { Object.assign(state, JSON.parse(get(RATES_KEY) || '{}')); } catch { /* ... */ }

function load() {
  const raw = get(STUDIO_KEY);
  if (!raw) return null;
  try { return parseDoc(raw); } catch { return null; }
}
const sec = (id, title, body) => `<section class="sec" id="${id}"><h2>${esc(title)}</h2>${body}</section>`;
const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;

function compute() {
  const snap = boundSnapshot?.image || null;
  data = buildFinalData(doc, { dna, rates: state.rates, reservePct: state.reservePct, vatPct: state.vatPct, snapshot3d: snap });
  data.mep = mep; // نتيجة الأنظمة تبقى عبر إعادة الحساب (التكلفة، وكتاب المشروع)
  data.proPhoto = proPhoto;
  data.plan3d = plan3d;
  data.facadeViews = facadeViews?.items || null;
  data.sitePhotos = sitePhotos.slice(0, PHOTO_LIMITS.bookMax).map(p => ({ image: p.image, at: p.at, note: p.note }));
}
// الصورة المعمارية الاحترافية: إن وُلّدت في العرض ثلاثي الأبعاد لهذا التصميم نفسه (بصمة الهندسة) تظهر في قسم المنظور وفي كتاب المشروع، بوسمها دائمًا.
async function attachProPhoto() {
  try {
    const [{ loadLastPhoto, DISCLAIMER }, { designHash }] = await Promise.all([import('./photo-pro.mjs'), import('./facade-j/facade-realism/variation.mjs')]);
    const rec = await loadLastPhoto();
    if (!rec?.key || rec.key !== String(designHash(doc)) || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rec.image || '')) return;
    proPhoto = { image: rec.image, ok: rec.ok }; if (data) data.proPhoto = proPhoto;
    const s = $('view3d'); if (!s || s.querySelector('.pro-photo')) return;
    const fig = document.createElement('figure'), img = document.createElement('img'), cap = document.createElement('figcaption');
    fig.className = 'shot pro-photo'; fig.style.margin = '0 0 14px'; img.alt = 'صورة معمارية محسّنة بالذكاء الاصطناعي من مجسم تصميمك'; img.src = rec.image;
    cap.className = 'muted'; cap.textContent = DISCLAIMER + '.' + (rec.ok === false ? ' قد تختلف عن تصميمك في بعض التفاصيل.' : '') + ' المرجع هو المخططات.';
    fig.append(img, cap); s.querySelector('h2').after(fig);
  } catch { /* الصورة اختيارية */ }
}
function renderCost() {
  const c = data.cost;
  const rows = c.items.map(i => `<tr><td>${esc(i.label)}</td><td class="num">${i.qty === null ? '—' : fmt(i.qty) + ' ' + esc(i.unit)}</td><td><span class="pill ${i.grade === 'measured' ? '' : 'plan'}">${esc(GRADES[i.grade])}</span></td><td><input class="rate" data-rate="${i.id}" inputmode="decimal" placeholder="سعر ${esc(i.unit)}" value="${esc(state.rates[i.id] ?? '')}" aria-label="سعر وحدة ${esc(i.label)}"></td><td class="num">${i.cost === null ? 'غير مسعّر' : fmt(i.cost)}</td></tr>`);
  return table(['البند', 'الكمية', 'الدرجة', 'سعر الوحدة (يدخله العميل)', 'التكلفة = الكمية × السعر'], rows)
    + `<p>احتياط % <input class="pct" id="resPct" inputmode="decimal" value="${esc(state.reservePct)}" placeholder="غير مُضمَّن"> &nbsp; ضريبة % <input class="pct" id="vatPct" inputmode="decimal" value="${esc(state.vatPct)}" placeholder="غير مُضمَّن"></p>`
    + `<div class="total" id="costTotal"></div><p class="muted">لا توجد أسعار سوق افتراضية: لا يُعرض رقم بلا مصدر. أسعار المقاول والأسعار المرجعية غير متاحة بعد؛ المتاح الآن أسعارك أنت. الحديد والكهرباء والسباكة والتكييف غير قابلة للحساب من الرسم الحالي فلا تدخل في الإجمالي.</p>`;
}
function renderTotals() {
  const c = data.cost;
  if (isCostUnpriced(c)) { $('costTotal').innerHTML = `<b>${UNPRICED_TOTAL_AR}</b>`; return; } // لا إجمالي صفر قبل إدخال أي سعر
  $('costTotal').innerHTML = `المجموع الجزئي (${c.pricedCount} من ${c.totalCount} بندًا مسعّرًا): <b>${fmt(c.subtotal)}</b>`
    + (c.reserve !== null ? ` · احتياط ${c.reservePct}%: ${fmt(c.reserve)}` : '') + (c.vat !== null ? ` · ضريبة ${c.vatPct}%: ${fmt(c.vat)}` : '')
    + `<br>الإجمالي: <b>${fmt(c.total)}</b> ${c.complete ? '' : '<span class="muted" style="color:#e9e3d3">(جزئي: يخص البنود المسعّرة فقط)</span>'}`;
}
// تقييم الخصوصية والمناخ والبدائل: خوارزميات dist/intel (نقية). البدائل تُحسب بعد العرض كي لا تؤخر الصفحة.
const pill = c => `<span class="pill ${c.status === 'ok' ? '' : 'plan'}">${c.status === 'ok' ? 'محقق' : c.status === 'na' ? 'غير منطبق' : 'مخالفة'}</span>`;
const scoreCell = c => (c.earned === null ? '—' : `${fmt(c.earned)} / ${c.weight}`);
function renderIntel() {
  let P, C;
  try { P = privacyIndex(doc); C = climateZoning(doc); } catch (e) { return `<p class="muted">تعذّر حساب التقييم: ${esc(e.message)}</p>`; }
  const score = v => (v === null || v === undefined ? '—' : v + ' / 100');
  const head = `<div class="stats"><div class="stat"><b>${score(P.score)}</b>مؤشر الخصوصية السعودي</div><div class="stat"><b>${score(C.score)}</b>المنطقة المناخية للفراغات</div><div class="stat"><b>${P.score === null || C.score === null ? '—' : (P.score + C.score) + ' / 200'}</b>المجموع (هدف البدائل)</div></div>`
    + `<p class="muted">${esc(P.note)} ${esc(C.note)}</p>`;
  const privacy = '<h3>مؤشر الخصوصية السعودي</h3>' + table(['المعيار', 'الدرجة', 'الحالة', 'التفاصيل'], P.criteria.map(c => `<tr><td>${esc(c.label)}</td><td class="num">${scoreCell(c)}</td><td>${pill(c)}</td><td>${esc(c.details)}</td></tr>`))
    + (P.roles.menMajlis || P.roles.womenMajlis || P.roles.maid ? `<p class="muted">الأدوار المكتشفة من الأسماء: ${esc([P.roles.menMajlis && 'مجلس الرجال = ' + P.roles.menMajlis, P.roles.womenMajlis && 'مجلس النساء = ' + P.roles.womenMajlis, P.roles.guestWc && 'دورة مياه الضيوف = ' + P.roles.guestWc, P.roles.maid && 'الخادمة = ' + P.roles.maid, P.roles.mainEntry && 'المدخل الرئيسي = ' + P.roles.mainEntry].filter(Boolean).join('، '))}.</p>` : '')
    + '<h3>المخالفات والإصلاح المقترح</h3>' + (P.violations.length ? table(['ما المشكلة', 'أين (الفراغات)', 'الإصلاح المقترح'], P.violations.map(v => `<tr><td>${esc(v.problem)}</td><td>${esc(v.where.join(' ← '))}</td><td>${esc(v.fix)}</td></tr>`)) : '<p class="muted">لا مخالفات في المعايير المنطبقة.</p>');
  const STATUS = { ok: 'مناسب', hot: 'مكشوف للغرب', warm: 'يحتاج تظليلًا', buffer: 'حاجز حراري' };
  const climate = '<h3>المنطقة المناخية للفراغات</h3>' + table(['المعيار', 'الدرجة', 'الحالة', 'التفاصيل'], C.criteria.map(c => `<tr><td>${esc(c.label)}</td><td class="num">${scoreCell(c)}</td><td>${pill(c)}</td><td>${esc(c.details)}</td></tr>`))
    + (C.rooms.length ? table(['الفراغ', 'النوع', 'الجهة الأشد حرارة', 'زجاج حار م²', 'نسبته إلى الأرضية', 'الحالة'], C.rooms.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.typeName)}</td><td>${esc(r.worst || 'بلا جدار خارجي')}</td><td class="num">${fmt(r.glassHot)}</td><td class="num">${Math.round(r.hotGlassRatio * 100)}%</td><td><span class="pill ${r.status === 'hot' || r.status === 'warm' ? 'plan' : ''}">${STATUS[r.status]}</span></td></tr>`)) : '')
    + (C.recommendations.length ? `<h3>توصيات مناخية</h3><ul>${C.recommendations.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>` : '');
  const variants = '<h3>بدائل بالتحسين (أفضل ثلاثة)</h3><div id="intelVariants"><p class="muted">جارٍ البحث عن بدائل تحسّن الخصوصية والمناخ…</p></div>';
  return head + privacy + climate + variants;
}
/** الأنظمة الأولية بالأرقام: تُحسب من مخطط المرسم المعروض في هذه الصفحة نفسه (المصدر ذاته لصفحة الأنظمة). */
function readSession() { try { return sessionForDocument(doc, JSON.parse(get(SESSION_KEY) || 'null')); } catch { return null; } }
const qtyRow = r => `<tr${r.id === 'mep' ? ' data-qty="mep"' : ''}><td>${esc(r.label)}</td><td class="num">${r.value === null ? '—' : fmt(r.value) + ' ' + esc(r.unit)}</td><td>${esc(GRADES[r.grade])}</td><td>${esc(r.basis)}</td></tr>`;
async function renderMep() {
  try {
    const { computeOutputsMep } = await import('./mep/outputs-mep.mjs');
    mep = await computeOutputsMep({ session: readSession(), studioRaw: get(STUDIO_KEY), store: { getItem: k => get(k) } });
  } catch (e) { mep = { notComputed: true, reasonAr: 'تعذّر الحساب: ' + String(e.message || e).slice(0, 160) }; }
  if (data) data.mep = mep;
  const box = $('mepQty'); if (box) box.innerHTML = mepQuantitiesHtml(mep);
}
function renderVariants() {
  const box = $('intelVariants'); if (!box) return;
  let R; try { R = optimizeVariants(doc); } catch (e) { box.innerHTML = `<p class="muted">تعذّر البحث عن بدائل: ${esc(e.message)}</p>`; return; }
  if (!R.variants.length) { box.innerHTML = `<p class="muted">${esc(R.note)}</p>`; return; }
  box.innerHTML = R.variants.map(v => `<div style="background:#f6f1e4;border-radius:10px;padding:10px 12px;margin:8px 0"><h3 style="margin:0">البديل ${v.rank}: ${fmt(v.total)} / 200 (+${fmt(v.gain)})</h3>`
    + `<p>الخصوصية ${v.before.privacy ?? '—'} ← <b>${v.privacy ?? '—'}</b> · المناخ ${v.before.climate ?? '—'} ← <b>${v.climate ?? '—'}</b> · المخالفات ${v.violationsBefore} ← ${v.violationsAfter}</p>`
    + `<ul>${v.ops.map(o => `<li>${esc(o.text)}</li>`).join('')}</ul><p class="muted">لماذا: ${esc(v.why)}</p>`
    + `<button class="btn" data-variant="${v.rank}">تنزيل البديل ${v.rank} كملف مرسم (.mizan.json)</button></div>`).join('')
    + `<p class="muted">${esc(R.note)} لا يُرسم مسقط لكل بديل هنا لأن رسمه يعيد بناء المخطط والمجسم؛ نزّل الملف وافتحه في المرسم (زر «فتح») لتراه مرسومًا.</p>`;
  box.querySelectorAll('button[data-variant]').forEach(b => b.addEventListener('click', () => { const v = R.variants[Number(b.dataset.variant) - 1]; download(`mizan-variant-${v.rank}-${data.fingerprint.slice(0, 8).replace(/[^a-z0-9]/gi, '')}.mizan.json`, serialize({ ...v.doc, title: `${doc.title || 'مشروع'} — البديل ${v.rank}` }), 'application/json'); }));
}
// صور الأرض: إضافة من الكاميرا أو ملف، وحذف؛ تُحدَّث بيانات الكتاب مباشرة
function renderPhotos() {
  const box = $('sitePhotos'); if (!box) return;
  const pid = projectId(localStorage);
  box.innerHTML = sitePhotos.map(p => `<figure class="photo"><img alt="صورة من الموقع" src="${esc(p.image)}"><button class="btn small" type="button" data-photo-del="${esc(p.id)}" aria-label="حذف الصورة">حذف</button></figure>`).join('')
    + (sitePhotos.length < PHOTO_LIMITS.perProject ? `<button class="btn photo-add" type="button" id="photoAdd"${pid ? '' : ' disabled title="ابدأ مشروعًا أولًا"'}>＋ صورة من الكاميرا أو ملف</button>` : '');
  $('photoAdd')?.addEventListener('click', async () => {
    try { const blob = await pickPhoto(); if (!blob) return; await addPhoto(pid, blob); sitePhotos = await listPhotos(pid); compute(); renderPhotos(); }
    catch (e) { alert(e.message || 'تعذّرت إضافة الصورة.'); }
  });
  box.querySelectorAll('[data-photo-del]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('حذف هذه الصورة من المشروع؟')) return;
    await removePhoto(b.dataset.photoDel); sitePhotos = await listPhotos(pid); compute(); renderPhotos();
  }));
}
function render() {
  const R = designReasons(data), S = data.summary, d = data;
  const parts = [packCardHtml()]; // «حزمة المهندس» أعلى الصفحة
  parts.push(sec('summary', 'ملخص التصميم', `<p class="lead">${esc(d.title)}</p><div class="stats"><div class="stat"><b>${S.levels}</b>أدوار</div><div class="stat"><b>${S.rooms}</b>فراغات</div><div class="stat"><b>${fmt(S.builtArea)} م²</b>مساحة المسقط</div><div class="stat"><b>${fmt(S.roomsArea)} م²</b>مساحة الغرف</div><div class="stat"><b>${fmt(S.doors)}</b>أبواب</div><div class="stat"><b>${fmt(S.windows)}</b>نوافذ</div></div>`
    + (S.byType.length ? table(['الفراغ', 'العدد'], S.byType.map(t => `<tr><td>${esc(t.name)}</td><td class="num">${t.count}</td></tr>`)) : '')
    + `<p class="muted">${S.plot ? `الأرض ${S.plot.width} × ${S.plot.length} م · ` : ''}بصمة الهندسة <code>${esc(d.fingerprint)}</code> · ${esc(d.date)}</p>`));
  parts.push(sec('photos', 'صور الأرض والموقع', '<div id="sitePhotos" class="photo-grid"></div><p class="muted">من كاميرا جوالك أو من ملف؛ تبقى على جهازك وتظهر في كتاب المشروع. حتى ' + PHOTO_LIMITS.perProject + ' صورة.</p>'));
  { const a = areaSchedule(d, { cls: 'area-table' }); if (a) parts.push(sec('areas', 'جدول المساحات', a)); }
  d.levels.forEach((l, i) => parts.push(sec('plan' + i, 'المخطط — ' + l.name, `<div class="svgbox sheet">${l.plan}</div>` + sheetNote(l))));
  // اللوحات المعمارية: الموقع العام والواجهات والقطاع وجدول الفتحات — من المخطط نفسه
  const DS = d.drawings;
  if (DS && DS.sheets?.length) {
    const st = DS.stairCheck && !DS.stairCheck.error ? stairCheckLines(DS.stairCheck) : [];
    parts.push(sec('sheets', 'اللوحات المعمارية: الموقع والواجهات والقطاع والفتحات', DS.sheets.map(x => `<figure class="dsheet" id="sheet-${esc(x.id)}"><figcaption><b>${esc(x.no)}</b> ${esc(x.title)} <button class="btn small" type="button" data-sheet="${esc(x.id)}">تنزيل SVG</button></figcaption><div class="svgbox sheet">${x.svg}</div></figure>`).join('')
      + (st.length ? `<h3>فحص الدرج مقابل SBC 201</h3><ul>${st.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '')
      + (DS.errors?.length ? `<p class="muted">تعذّر إنشاء بعض اللوحات: ${esc(DS.errors.join('، '))}</p>` : '')
      + `<p class="muted">لوحات أولية للتصميم والتسعير بمناسيب افتراضية معلنة (الأرض الطبيعية −0.45، البلاطة 0.20 م)، وليست مخططات معتمدة للترخيص أو التنفيذ.</p>`));
  }
  parts.push(sec('view3d', 'العرض ثلاثي الأبعاد', d.snapshot3d ? `<div class="shot"><img alt="لقطة ثلاثية الأبعاد من المرسم" src="${esc(d.snapshot3d)}"></div><p class="muted">اللقطة من المجسم المبني من المخطط نفسه. للتجوّل والشمس والجولة افتح <a href="./studio.html">المرسم</a>.</p>${AR_LINK}` : `<p>لا توجد لقطة لهذا التصميم بعد. افتح <a href="./view3d.html">العرض ثلاثي الأبعاد</a>، ثم ارجع إلى المخرجات من أي رابط فيه، فتُحفظ لقطة المجسّم وتظهر هنا وفي كتاب المشروع.</p>${AR_LINK}`));
  if (d.facadeViews?.length) parts.push(sec('facades', 'الواجهات من الواجهة الواقعية', `<div class="plan3d-grid">${d.facadeViews.map(v => `<figure class="shot"><img alt="${esc(v.name)}" src="${esc(v.image)}"><figcaption class="muted">${esc(v.name)}</figcaption></figure>`).join('')}</div><p class="muted">مناظير للعرض من الواجهة الواقعية لتصميمك (الطراز والخامات)، لا رسومات بمقياس؛ الواجهات المرسومة بالمقياس في لوحتي A-E1 وA-E2.</p>`));
  parts.push(sec('plan3d', 'المساقط ثلاثية الأبعاد', d.plan3d?.length
    ? `<div class="plan3d-grid">${d.plan3d.map(p => `<figure class="shot"><img alt="المسقط ثلاثي الأبعاد — ${esc(p.name)}" src="${esc(p.image)}"><figcaption class="muted">${esc(p.name)} — من المجسّم المبني من المخطط نفسه، بلا سقف.</figcaption></figure>`).join('')}</div>`
    : '<p class="muted">لم تُلتقط بعد لهذا التصميم. افتح <a href="./view3d.html">العرض ثلاثي الأبعاد</a> واضغط «مسقط ثلاثي الأبعاد لكل دور»، أو ارجع إلى المخرجات من هناك فتُلتقط تلقائيًا.</p>'));
  d.levels.forEach((l, i) => l.structure && parts.push(sec('str' + i, 'المخطط الإنشائي المبدئي — ' + l.name, `<div class="svgbox">${l.structure}</div><p class="muted">تحجيم أولي بجداول ACI 318؛ مطابقة الكود السعودي SBC 304 غير متحققة. ليس تصميمًا إنشائيًا معتمدًا ويراجعه مهندس إنشائي.</p>`)));
  // الأنظمة الهندسية ضمن التصاميم: وصف ورابط المخططات فقط؛ أرقامها في «جداول الكميات» آخر الصفحة
  parts.push(sec('mep', 'الأنظمة الهندسية: الكهرباء والتكييف والسباكة والحريق', `<p>تُبنى من التصميم المعتمد نفسه بافتراضات معلنة تعدّلها في صفحة الأنظمة: مواقع الإنارة والمقابس واللوحات والدوائر، والتكييف والتهوية، والمياه والصرف، والحريق والتيار الخفيف والطاقة الشمسية، مع تصدير SVG وDXF وجداول CSV.</p><p>كمياتها بالأرقام في <a href="#qty">جداول الكميات</a> آخر الصفحة.</p><p><a class="btn primary" href="./mep/systems.html">فتح المخططات الكهربائية والميكانيكية ←</a></p><p class="muted">تصميم أولي يحتاج مراجعة مهندس مختص، وليس مخططًا تنفيذيًا معتمدًا.</p>`));

  parts.push(sec('why', 'لماذا هذا التصميم', (d.score ? `<p>${esc(d.score.grade)}${d.score.score !== null ? ` — الدرجة ${d.score.score} من 1000 (${esc(d.scoreLevel)})` : ''}</p>` : '<p>الدرجة غير متاحة لهذا المخطط.</p>')
    + (R.strengths.length ? `<h3>نقاط القوة</h3><ul>${R.strengths.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '')
    + (R.improvements.length ? `<h3>ما يحتاج تحسينًا</h3><ul>${R.improvements.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '')
    + (R.unmeasured.length ? `<p class="muted">غير مُقيَّم: ${esc(R.unmeasured.join('، '))}</p>` : '')
    + (R.notes.length ? `<h3>ملاحظات المراجعة</h3><ul>${R.notes.map(n => `<li>${esc(n.message)}</li>`).join('')}</ul>` : '<p class="muted">لا ملاحظات من المراجعة الآلية.</p>')
    + (d.dnaAxes ? '<h3>بصمتك التصميمية</h3>' + table(['المحور', 'القيمة'], d.dnaAxes.map(a => `<tr><td>${esc(a.label)}</td><td class="num">${Math.round(a.value * 100)}%</td></tr>`)) : '')));
  parts.push(sec('intel', 'تقييم الخصوصية والمناخ والبدائل', renderIntel()));
  parts.push(sec('next', 'ما بعد التصميم', `<p><a class="btn" href="./request.html">أرسل تصميمك للمراجعة الهندسية أو اطلب تعديلًا</a> — يأخذ طلبك رقمًا ومفتاحًا خاصًا، ويراجعه مراجع من فريق الميزان.</p>` + table(['المرحلة', 'الحالة', 'ملاحظة'], NEXT_STAGES.map(s => `<tr><td>${s.href ? `<a href="${esc(s.href)}">${esc(s.title)}</a>` : esc(s.title)}</td><td><span class="pill ${s.status === 'available' ? '' : 'plan'}">${s.status === 'available' ? 'متاح' : 'قادم'}</span></td><td>${esc(s.note)}</td></tr>`))));
  parts.push(sec('consent', 'حفظ نسخة في أرشيف الميزان (اختياري)', '<div id="archiveConsent"></div>'));
  // جداول الكميات كلها مجمعة في الآخر، منفصلة عن التصاميم، بالعربية
  parts.push(sec('qty', 'جداول الكميات', quantityTables(d, { costHtml: renderCost(), mepId: 'mepQty' })));
  $('fmain').innerHTML = parts.join('');
  mountConsent($('archiveConsent'));
  renderPhotos();
  let deliveryRoot = $('delivery');
  if (!deliveryRoot) { deliveryRoot = document.createElement('section'); deliveryRoot.id = 'delivery'; deliveryRoot.className = 'sec'; $('fmain').prepend(deliveryRoot); }
  delivery = mountDelivery(deliveryRoot, { doc, project: readSession()?.createdAt || 'manual-' + data.fingerprint });
  attachProPhoto();
  mountEngineerPack($('engpack'), () => ({ doc, data, session: readSession(), mep, proPhoto, deliveryReceipt: delivery?.receipt() }));
  $('fnav').innerHTML = [['engpack', 'حزمة المهندس'], ['summary', 'الملخص'], ['photos', 'الصور'], ...(d.rooms?.length ? [['areas', 'المساحات']] : []), ['plan0', 'المخطط'], ...(d.drawings?.sheets?.length ? [['sheets', 'الواجهات والقطاع']] : []), ['view3d', 'ثلاثي الأبعاد'], ...(d.facadeViews?.length ? [['facades', 'الواجهات المصيّرة']] : []), ['plan3d', 'المساقط 3D'], ['str0', 'الإنشائي'], ['mep', 'الأنظمة'], ['why', 'الأسباب'], ['intel', 'الخصوصية والمناخ'], ['next', 'التالي'], ['qty', 'جداول الكميات']].map(([id, t]) => `<a href="#${id}">${t}</a>`).join('');
  renderTotals();
  $('fmain').querySelectorAll('input[data-rate]').forEach(i => i.addEventListener('input', () => { state.rates[i.dataset.rate] = i.value; update(); }));
  $('resPct').addEventListener('input', e => { state.reservePct = e.target.value; update(); });
  $('vatPct').addEventListener('input', e => { state.vatPct = e.target.value; update(); });
  $('fmain').querySelectorAll('button[data-sheet]').forEach(b => b.addEventListener('click', () => { const f = drawingSetFiles(d.drawings).find(x => x.name.endsWith('-' + b.dataset.sheet + '.svg')); if (f) download(f.name, f.content, f.mime); }));
  setTimeout(renderVariants, 0);
  if (!mep) setTimeout(renderMep, 0);
}
// تحديث التكلفة دون إعادة بناء الصفحة (يحفظ مكان الكتابة)
function update() {
  set(RATES_KEY, JSON.stringify(state)); compute();
  data.cost.items.forEach(i => { const row = document.querySelector(`input[data-rate="${i.id}"]`)?.closest('tr'); if (row) row.lastElementChild.textContent = i.cost === null ? 'غير مسعّر' : fmt(i.cost); });
  renderTotals();
}
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
async function bookCss() { try { return await (await fetch('./final.css')).text(); } catch { return ''; } }

async function init() {
  doc = load();
  if (!doc || !doc.walls.length) {
    $('fmain').innerHTML = `<div class="sec empty"><h2>لا يوجد تصميم لعرض مخرجاته</h2><p>ارسم مخططًا أو ولّده من الصفحة الرئيسية، ثم عُد إلى هنا.</p><a class="btn primary" href="./studio.html">فتح المرسم</a> <a class="btn" href="./home.html">ابدأ رحلة التصميم</a></div>`;
    $('btnBook').disabled = $('btnPrint').disabled = $('btnBoard').disabled = true; return;
  }
  dna = readSession() ? loadSavedDNA(localStorage) : null;
  boundSnapshot = await loadBoundSnapshot(localStorage, doc);
  plan3d = await loadPlan3d(localStorage, doc);
  facadeViews = await loadFacadeViews(localStorage, doc);
  sitePhotos = await listPhotos(projectId(localStorage));
  compute(); render();
  // Preview stays available; a delivery package is issued only after an explicit
  // server-confirmed reservation for this exact, immutable page document.
  document.addEventListener('click', e => {
    if (e.target.closest('#btnBook, #btnBoard, #btnPrint, #epkGo, #epkDxf, #epkXlsx, #epkDone a, button[data-sheet]') && !delivery?.canExport()) {
      e.preventDefault(); e.stopImmediatePropagation(); delivery?.explain();
      // السبب يظهر حيث يُتخذ الإجراء: قسم حجز التسليم يُعرض أمام العميل بدل رسالة بعيدة عن الزر
      const box = $('delivery'); if (box) { box.scrollIntoView({ behavior: 'smooth', block: 'center' }); box.classList.add('flash'); setTimeout(() => box.classList.remove('flash'), 1600); }
    }
  }, true);
  $('btnPrint').addEventListener('click', () => window.print());
  // لوحة العرض A3: صفحة واحدة تُحفظ وتُطبع (PDF من نافذة الطباعة)
  $('btnBoard').addEventListener('click', async () => {
    compute();
    const [{ boardHtml }, ext] = await Promise.all([import('./design-board.mjs'), import('./exterior-brief.mjs').catch(() => null)]);
    let styleName = null; try { const e = ext?.loadExterior(localStorage); styleName = e && e.style !== 'auto' ? ext.EXTERIOR_STYLES.find(x => x.id === e.style)?.label || null : null; } catch { styleName = null; }
    download('mizan-board-' + data.fingerprint.slice(0, 8).replace(/[^a-z0-9]/gi, '') + '.html', boardHtml(data, { plan3d, facadeViews: facadeViews?.items || null, styleName, strengths: designReasons(data).strengths }), 'text/html;charset=utf-8');
  });
  $('btnBook').addEventListener('click', async () => { compute(); data.deliveryReceipt = delivery?.receipt(); download('mizan-project-book-' + data.fingerprint.slice(0, 8).replace(/[^a-z0-9]/gi, '') + '.html', projectBookHtml(data, { css: await bookCss() }), 'text/html;charset=utf-8'); });
}
init().catch(e => { $('fmain').innerHTML = `<div class="sec empty"><h2>تعذّر تجهيز المخرجات</h2><p>${esc(e.message)}</p><a class="btn" href="./studio.html">العودة إلى المرسم</a></div>`; });
