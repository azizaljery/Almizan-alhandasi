// «مشاريعي» في التطبيق: المشروع الحالي، ومكتبة المشاريع على الجهاز (ملفات دائمة لا يمسحها النظام كما قد يمسح تخزين المتصفح)،
// وفتح ملف مشروع ومشاركته، والمزامنة المشفّرة بين الموقع والتطبيقين. كل منطق المشروع من الوحدات المشتركة مع الموقع.
import N from './native.mjs';
import { toast } from './app-shell.mjs';
import { hasProject, startNewProject, listPast, deletePast } from '../project-lifecycle.mjs';
import { bundleCurrent, parseBundle, openBundle, bundleText, bundleFileName, projectId } from '../project-library.mjs';
import { syncStatus, newSyncKey, formatKey, normalizeKey, push, pull, remove } from '../project-sync.mjs';
import { listPhotos, addPhoto, pickPhoto, PHOTO_LIMITS } from '../site-photos.mjs';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtDate = t => { try { return new Date(t).toLocaleDateString('ar-SA-u-nu-latn-ca-gregory', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } };
const summaryLine = s => [s?.land ? `أرض ${s.land.width} × ${s.land.length} م` : null, s?.designs ? `${s.designs} ${s.designs === 1 ? 'تصميم' : s.designs === 2 ? 'تصميمان' : 'تصاميم'}` : null, s?.approved ? 'معتمد' : null].filter(Boolean).join(' · ');

// ------------------------------------------------------------------------------------------- المكتبة على الجهاز
// في التطبيق: ملفات في مجلد بيانات التطبيق (projects/index.json + projects/<id>.json). في المعاينة: localStorage.
const LIB = {
  async index() {
    if (N.isNative()) { try { return (await N.exists('projects/index.json')) ? JSON.parse(await N.readText('projects/index.json')) || [] : []; } catch { return []; } }
    try { return JSON.parse(localStorage.getItem('mz.lib.index') || '[]'); } catch { return []; }
  },
  async writeIndex(list) { const t = JSON.stringify(list); if (N.isNative()) await N.writeFile('projects/index.json', t); else localStorage.setItem('mz.lib.index', t); },
  async save(bundle) {
    const text = bundleText(bundle);
    if (N.isNative()) await N.writeFile(`projects/${bundle.id}.json`, text); else localStorage.setItem('mz.lib.p.' + bundle.id, text);
    const list = (await LIB.index()).filter(x => x.id !== bundle.id);
    list.unshift({ id: bundle.id, title: bundle.title, savedAt: bundle.savedAt, summary: bundle.summary, bytes: text.length });
    await LIB.writeIndex(list); return list;
  },
  async read(id) { return N.isNative() ? N.readText(`projects/${id}.json`) : localStorage.getItem('mz.lib.p.' + id); },
  async remove(id) {
    if (N.isNative()) { try { await N.removeFile(`projects/${id}.json`); } catch { /* غير موجود */ } } else localStorage.removeItem('mz.lib.p.' + id);
    await LIB.writeIndex((await LIB.index()).filter(x => x.id !== id));
  },
};
async function withPhotos(bundle) { const pid = projectId(localStorage) || bundle.id; const ph = await listPhotos(pid); return ph.length ? { ...bundle, photos: ph.slice(0, PHOTO_LIMITS.perProject).map(p => ({ image: p.image, at: p.at, note: p.note })) } : bundle; }
async function importPhotos(raw) {
  let photos = []; try { photos = (JSON.parse(raw).photos || []).filter(p => /^data:image\/(?:jpeg|png|webp);base64,/.test(p?.image || '')); } catch { photos = []; }
  const pid = projectId(localStorage); if (!pid) return 0; let n = 0;
  for (const p of photos.slice(0, PHOTO_LIMITS.perProject)) { try { await addPhoto(pid, p.image, { note: p.note || '' }); n++; } catch { break; } }
  return n;
}
/** يحفظ المشروع الحالي في المكتبة (قبل أي استبدال)؛ يعيد اللقطة أو null. */
async function saveCurrent() { const b = bundleCurrent(localStorage); if (!b) return null; await LIB.save(await withPhotos(b)); return b; }
async function openText(raw, { from = 'file' } = {}) {
  const b = parseBundle(raw);
  await saveCurrent().catch(() => null);
  const r = openBundle(localStorage, sessionStorage, b, { archive: false });
  if (!r.ok) throw new Error('مساحة التخزين ممتلئة؛ لم يُفتح المشروع وبقي الحالي كما كان.');
  const n = await importPhotos(raw);
  toast(`فُتح «${b.title}»${n ? ` مع ${n} صورة` : ''}${from === 'sync' ? ' من المزامنة' : ''}.`);
  setTimeout(() => { location.href = localStorage.getItem('mizan.design.session.v1') ? './design.html' : './home.html'; }, 700);
}

// ------------------------------------------------------------------------------------------- المشروع الحالي
async function renderCurrent() {
  const box = $('ahCurBody'), b = bundleCurrent(localStorage);
  if (!b) { box.innerHTML = '<p class="ah-muted">لا مشروع مفتوح. ابدأ «مشروعًا جديدًا» أو افتح ملفًا محفوظًا.</p>'; return; }
  const pid = projectId(localStorage), photos = await listPhotos(pid);
  box.innerHTML = `<p class="ah-title">${esc(b.title)}</p><p class="ah-muted">${esc(summaryLine(b.summary) || 'مشروع قيد العمل')}</p>
    <div class="ah-row">
      <a class="mz-btn" href="${localStorage.getItem('mizan.design.session.v1') ? './design.html' : './home.html'}">متابعة</a>
      <button class="mz-btn ghost" type="button" id="ahSave">حفظ نسخة</button>
      <button class="mz-btn ghost" type="button" id="ahShare">مشاركة الملف</button>
      <button class="mz-btn ghost" type="button" id="ahPhoto">${photos.length ? `صور الأرض (${photos.length})` : 'التقط صورة للأرض'}</button>
    </div>`;
  $('ahSave').onclick = async () => { await saveCurrent(); N.haptic('MEDIUM'); toast('حُفظت نسخة من المشروع على الجهاز.'); renderList(); };
  $('ahShare').onclick = async () => { const full = await withPhotos(bundleCurrent(localStorage)); await N.saveAndShare(bundleFileName(full), new Blob([bundleText(full)], { type: 'application/json' }), { title: full.title }); };
  $('ahPhoto').onclick = async () => {
    try { const blob = await pickPhoto(); if (!blob) return; await addPhoto(pid, blob); toast('أُضيفت الصورة؛ تظهر في المخرجات وكتاب المشروع.'); renderCurrent(); }
    catch (e) { toast(e.message || 'تعذّرت إضافة الصورة.', { error: true }); }
  };
}

// ------------------------------------------------------------------------------------------- المكتبة
async function renderList() {
  const ul = $('ahList'), items = await LIB.index(), past = listPast(localStorage);
  const rows = [...items.map(x => ({ ...x, kind: 'lib' })), ...past.filter(p => !items.some(x => x.id === p.id)).map(p => ({ id: p.id, title: 'مشروع سابق', savedAt: p.savedAt, summary: p.summary, kind: 'past' }))];
  if (!rows.length) { ul.innerHTML = '<li class="ah-muted">لا مشاريع محفوظة بعد. «حفظ نسخة» يحفظ المشروع الحالي هنا.</li>'; return; }
  ul.innerHTML = rows.map(r => `<li><div><b>${esc(r.title)}</b><small>${esc([summaryLine(r.summary), fmtDate(r.savedAt)].filter(Boolean).join(' · '))}</small></div>
    <div class="ah-row"><button class="mz-btn" type="button" data-open="${esc(r.id)}" data-kind="${r.kind}">فتح</button>${r.kind === 'lib' ? `<button class="mz-btn ghost" type="button" data-share="${esc(r.id)}">مشاركة</button>` : ''}<button class="mz-btn ghost" type="button" data-del="${esc(r.id)}" data-kind="${r.kind}">حذف</button></div></li>`).join('');
  ul.querySelectorAll('[data-open]').forEach(b => b.onclick = async () => {
    try {
      if (b.dataset.kind === 'past') { const p = listPast(localStorage).find(x => x.id === b.dataset.open); await openText(JSON.stringify({ format: 'mizan-project/1', id: p.id, data: p.data })); deletePast(localStorage, p.id); }
      else await openText(await LIB.read(b.dataset.open));
    } catch (e) { toast(e.message, { error: true }); }
  });
  ul.querySelectorAll('[data-share]').forEach(b => b.onclick = async () => { const raw = await LIB.read(b.dataset.share), x = parseBundle(raw); await N.saveAndShare(bundleFileName(x), new Blob([raw], { type: 'application/json' }), { title: x.title }); });
  ul.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('حذف هذا المشروع من الجهاز نهائيًا؟ لا يمكن التراجع.')) return;
    if (b.dataset.kind === 'past') deletePast(localStorage, b.dataset.del); else await LIB.remove(b.dataset.del);
    toast('حُذف المشروع من الجهاز.'); renderList();
  });
}

// ------------------------------------------------------------------------------------------- المزامنة
const SYNC_PREF = 'mizan.sync.v1';
const syncState = async () => { try { return JSON.parse(await N.prefs.get(SYNC_PREF) || '{}'); } catch { return {}; } };
const saveSync = async s => N.prefs.set(SYNC_PREF, JSON.stringify(s));
async function renderSync() {
  const box = $('ahSync'), st = await syncStatus();
  if (!st.enabled) {
    box.innerHTML = `<p class="ah-muted">${st.offline ? 'بلا اتصال الآن.' : 'المزامنة غير مفعّلة في خادم الميزان بعد.'} حين تُفعَّل: لكل مشروع «رمز مزامنة» يبقى عندك وحدك، والمشروع يُشفَّر في جهازك قبل رفعه فلا يقرؤه الخادم. وتستطيع الآن نقل المشروع بين أجهزتك بـ«مشاركة الملف».</p>`;
    return;
  }
  const pid = projectId(localStorage), all = await syncState(), mine = pid ? all[pid] : null;
  box.innerHTML = `${mine ? `<p>رمز مزامنة هذا المشروع:</p><p class="ah-key" dir="ltr">${esc(formatKey(mine.key))}</p><p class="ah-muted">احتفظ به: من يملكه يفتح المشروع، ومن دونه لا يمكن استعادة النسخة السحابية.</p>` : '<p class="ah-muted">المشروع الحالي غير مُزامَن.</p>'}
    <div class="ah-row">
      ${pid ? `<button class="mz-btn acc" type="button" id="ahSyncNow">${mine ? 'مزامنة الآن' : 'ابدأ المزامنة'}</button>` : ''}
      ${mine ? '<button class="mz-btn ghost" type="button" id="ahSyncShare">مشاركة الرمز</button><button class="mz-btn ghost" type="button" id="ahSyncDel">حذف النسخة السحابية</button>' : ''}
    </div>
    <label class="ah-field">فتح مشروع من جهاز آخر برمزه<input id="ahSyncKey" dir="ltr" inputmode="text" autocomplete="off" placeholder="xxxx-xxxx-…"></label>
    <button class="mz-btn ghost" type="button" id="ahSyncPull">فتح بالرمز</button>`;
  $('ahSyncNow')?.addEventListener('click', async () => {
    const b = await withPhotos(bundleCurrent(localStorage)); if (!b) return;
    const cur = (await syncState())[pid] || { key: newSyncKey(), rev: null };
    try { const r = await push(cur.key, bundleText(b), { base: cur.rev }); await saveSync({ ...(await syncState()), [pid]: { key: cur.key, rev: r.rev } }); toast('تمت المزامنة.'); }
    catch (e) {
      if (e.status !== 409) { toast(e.message, { error: true }); return; }
      if (confirm('تغيّر هذا المشروع في جهاز آخر بعد آخر مزامنة هنا. موافق = احفظ نسختي هنا في «المحفوظة» ثم افتح الأحدث من السحابة. إلغاء = لا تغيير.')) {
        const got = await pull(cur.key); await saveCurrent(); await saveSync({ ...(await syncState()), [pid]: { key: cur.key, rev: got.rev } }); await openText(got.text, { from: 'sync' });
      }
    }
    renderSync();
  });
  $('ahSyncShare')?.addEventListener('click', async () => {
    const text = `رمز مزامنة مشروعي في الميزان الهندسي:\n${formatKey(mine.key)}`;
    if (N.isNative()) await N.call('Share', 'share', { title: 'رمز المزامنة', text }).catch(() => {}); else { try { await navigator.clipboard.writeText(text); toast('نُسخ الرمز.'); } catch { prompt('انسخ الرمز:', formatKey(mine.key)); } }
  });
  $('ahSyncDel')?.addEventListener('click', async () => {
    if (!confirm('حذف النسخة السحابية لهذا المشروع نهائيًا؟ تبقى نسخة جهازك.')) return;
    await remove(mine.key).catch(e => toast(e.message, { error: true })); const s = await syncState(); delete s[pid]; await saveSync(s); renderSync();
  });
  $('ahSyncPull').addEventListener('click', async () => {
    try { const key = normalizeKey($('ahSyncKey').value); const got = await pull(key); if (!got) { toast('لا توجد نسخة سحابية لهذا الرمز.', { error: true }); return; }
      await openText(got.text, { from: 'sync' }); const newPid = projectId(localStorage); if (newPid) await saveSync({ ...(await syncState()), [newPid]: { key, rev: got.rev } }); }
    catch (e) { toast(e.message, { error: true }); }
  });
}

// ------------------------------------------------------------------------------------------- الإجراءات
$('ahNew').onclick = async () => {
  if (hasProject(localStorage)) { if (!confirm('سيُحفظ المشروع الحالي في «المحفوظة» ثم يبدأ مشروع جديد. متابعة؟')) return; await saveCurrent(); }
  startNewProject(localStorage, sessionStorage); N.haptic('MEDIUM'); location.href = './home.html';
};
$('ahOpenFile').onclick = () => $('ahFile').click();
$('ahFile').onchange = async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { await openText(await f.text()); } catch (err) { toast(err.message, { error: true }); } };

(async () => {
  const info = await N.appInfo(), A = globalThis.MIZAN_APP || {};
  $('ahAbout').textContent = `الإصدار ${info?.version || A.version || '—'}${info?.build ? ` (${info.build})` : ''} · ${A.native ? (A.platform === 'ios' ? 'iOS' : 'Android') : 'معاينة'} · بصمة البناء ${String(A.commit || '').slice(0, 8) || '—'}`;
  await Promise.all([renderCurrent(), renderList(), renderSync()]);
})();
