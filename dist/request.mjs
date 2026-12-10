// صفحة «طلباتك» (دور المستخدم): إنشاء طلب برفع التصميم، ثم متابعته برقمه ومفتاحه الخاص. كل النصوص عبر textContent.
import { STUDIO_KEY } from './draw/handoff.mjs';

const $ = id => document.getElementById(id);
const MINE = 'mizan.requests.mine.v1';
const fmtDate = v => { const d = new Date(v); return Number.isNaN(+d) ? '—' : d.toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }); };
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn); else e.setAttribute(k, v); } for (const c of kids.flat()) if (c !== null && c !== undefined) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e; };
const loadMine = () => { try { return JSON.parse(localStorage.getItem(MINE) || '[]').filter(x => x && x.number && x.key).slice(0, 20); } catch { return []; } };
const saveMine = list => { try { localStorage.setItem(MINE, JSON.stringify(list.slice(0, 20))); } catch { /* التخزين غير متاح */ } };
const savedDesign = () => { try { const t = localStorage.getItem(STUDIO_KEY); if (!t) return null; const d = JSON.parse(t); return d && Array.isArray(d.levels) && Array.isArray(d.walls) ? { text: t, title: d.title || 'تصميمي', levels: d.levels.length } : null; } catch { return null; } };

async function call(path, { method = 'GET', body, key } = {}) {
  const headers = { accept: 'application/json' }; if (body) headers['content-type'] = 'application/json'; if (key) headers['x-request-key'] = key;
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin', cache: 'no-store' });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.message || 'تعذّر تنفيذ الطلب.'), { status: r.status });
  return data;
}

// --------------------------------------------------------------- طلب جديد
const saved = savedDesign();
if (saved) { $('rqUseSaved').checked = true; $('rqSavedInfo').textContent = `(«${saved.title}»، ${saved.levels === 1 ? 'دور واحد' : saved.levels + ' أدوار'})`; }
else { $('rqUseSaved').disabled = true; $('rqSavedInfo').textContent = '(لا يوجد تصميم محفوظ على هذا الجهاز)'; }
let fileDesign = null;
$('rqFile').addEventListener('change', async e => { fileDesign = null; const f = e.target.files?.[0]; if (!f) return; if (f.size > 600_000) { $('newErr').textContent = 'الملف أكبر من 600 كيلوبايت.'; return; } try { const t = await f.text(); JSON.parse(t); fileDesign = t; $('newErr').textContent = ''; $('rqUseSaved').checked = false; } catch { $('newErr').textContent = 'الملف ليس ملف تصميم صالحًا.'; } });
$('newForm').addEventListener('submit', async e => {
  e.preventDefault(); const err = $('newErr'), btn = $('newBtn'); err.textContent = '';
  const kind = new FormData(e.target).get('kind'), design = fileDesign || ($('rqUseSaved').checked && saved ? saved.text : null);
  if ($('rqTitle').value.trim().length < 3) { err.textContent = 'اكتب عنوانًا للطلب.'; return; }
  if (kind !== 'design' && !design) { err.textContent = 'أرفق تصميمك لطلب المراجعة أو التعديل.'; return; }
  btn.disabled = true; btn.textContent = 'جارٍ الإرسال…';
  try {
    const r = await call('/api/requests', { method: 'POST', body: { kind, title: $('rqTitle').value, message: $('rqMsg').value, contact_name: $('rqName').value, contact: $('rqContact').value, design: design ? JSON.parse(design) : undefined } });
    $('isNum').textContent = r.number; $('isKey').textContent = r.key; $('issued').hidden = false; e.target.hidden = true;
    saveMine([{ number: r.number, key: r.key, title: $('rqTitle').value, at: new Date().toISOString() }, ...loadMine()]); renderMine();
    $('isCopy').onclick = async () => { try { await navigator.clipboard.writeText(`رقم الطلب: ${r.number}\nالمفتاح: ${r.key}`); $('isCopy').textContent = 'نُسخ'; } catch { $('isCopy').textContent = 'انسخهما يدويًا'; } };
  } catch (x) { err.textContent = x.message; } finally { btn.disabled = false; btn.textContent = 'أرسل الطلب'; }
});

// --------------------------------------------------------------- المتابعة
function renderMine() {
  const list = loadMine(), host = $('mine'); host.replaceChildren();
  if (!list.length) return;
  host.append(el('p', { class: 'note' }, 'طلباتك المحفوظة في هذا المتصفح:'), el('ul', { class: 'mine' }, ...list.map(x => el('li', {}, el('button', { class: 'linkish', type: 'button', on: { click: () => show(x.number, x.key) } }, `${x.number} — ${x.title || ''}`)))));
}
async function show(number, key) {
  const out = $('trOut'), err = $('trErr'); err.textContent = ''; out.replaceChildren(el('p', { class: 'note' }, 'جارٍ التحميل…'));
  try {
    const r = await call('/api/requests/' + encodeURIComponent(number.trim()), { key: key.trim() });
    const note = el('textarea', { rows: '3', maxlength: '2000', placeholder: 'أضف ملاحظة للمراجع' }), noteErr = el('p', { class: 'err', role: 'alert' });
    const send = el('button', { class: 'btn', type: 'button', on: { click: async () => { noteErr.textContent = ''; try { await call(`/api/requests/${r.number}/notes`, { method: 'POST', key, body: { note: note.value } }); show(number, key); } catch (x) { noteErr.textContent = x.message; } } } }, 'أرسل الملاحظة');
    out.replaceChildren(el('div', { class: 'status' },
      el('h3', {}, `${r.number} — ${r.title}`),
      el('p', {}, el('span', { class: 'pill s-' + r.status }, r.statusAr), ' · ', r.kindAr, ' · آخر تحديث ', fmtDate(r.updated_at)),
      r.verdict ? el('p', { class: 'verdict' }, el('b', {}, 'حكم المراجع: '), r.verdict === 'approved' ? 'معتمد' : 'يحتاج تعديلًا', r.verdict_note ? ' — ' + r.verdict_note : '') : null,
      el('ol', { class: 'events' }, ...r.events.map(e => el('li', {}, el('time', {}, fmtDate(e.at)), ' ', el('b', {}, e.who + ': '), e.note))),
      r.status !== 'closed' ? el('div', { class: 'add' }, note, noteErr, send) : null));
  } catch (x) { out.replaceChildren(); err.textContent = x.message; }
}
$('trackForm').addEventListener('submit', e => { e.preventDefault(); show($('trNum').value, $('trKey').value); });
renderMine();
call('/api/requests/status').then(s => { if (!s.open) { $('rqClosed').hidden = false; $('rqClosed').textContent = 'استقبال الطلبات الجديدة مغلق مؤقتًا؛ متابعة الطلبات القائمة متاحة.'; $('newBtn').disabled = true; } }).catch(() => { $('rqClosed').hidden = false; $('rqClosed').textContent = 'خدمة الطلبات غير متاحة الآن.'; $('newBtn').disabled = true; });
