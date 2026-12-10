// لوحة عرض التصميم المعتمد (A3 أفقية، صفحة واحدة) لصفحة المخرجات: الصورة الرئيسية من مجسّم التصميم نفسه، والمسقط لكل دور
// (ثلاثي الأبعاد إن التُقط، وإلا المسقط ثنائي الأبعاد)، وأرقام التصميم المقيسة، وما يميزه. وحدة نقية بلا DOM.
// لا تُعرض صورة لا تخص هذا المخطط (اللقطات مربوطة ببصمته قبل وصولها هنا)، والصورة المحسّنة بالذكاء الاصطناعي بوسمها دائمًا.
// (لوحة المسقط التصوري في الصفحة الرئيسية لها وحدتها: presentation-board.mjs.)

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = v => (v === null || v === undefined || !Number.isFinite(+v) ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 }));
const IMG = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export const BOARD_NOTE = 'لوحة عرض أولية من المخطط نفسه؛ ليست مخططًا معتمدًا للترخيص أو التنفيذ.';
export const AI_PHOTO_NOTE = 'الصورة الرئيسية محسّنة بالذكاء الاصطناعي من مجسّم التصميم؛ المرجع هو المخططات.';

/** الصورة الرئيسية بالأولوية: المحسّنة (بوسمها) ← منظور من الواجهة الواقعية (الزاوية ثم الأمامية) ← لقطة المجسّم ← أول مسقط ثلاثي الأبعاد. */
export function heroOf(data, plan3d = null, facadeViews = null) {
  if (IMG.test(data.proPhoto?.image || '')) return { src: data.proPhoto.image, kind: 'ai', caption: AI_PHOTO_NOTE };
  const fv = ['corner', 'front'].map(id => (facadeViews || []).find(x => x.id === id && IMG.test(x.image || ''))).find(Boolean);
  if (fv) return { src: fv.image, kind: 'facade', caption: `${fv.name} — من الواجهة الواقعية لتصميمك (منظور للعرض لا رسم بمقياس).` };
  if (IMG.test(data.snapshot3d || '')) return { src: data.snapshot3d, kind: 'model', caption: 'لقطة من المجسّم ثلاثي الأبعاد المبني من المخطط نفسه.' };
  const p = (plan3d || []).find(x => IMG.test(x.image || ''));
  if (p) return { src: p.image, kind: 'plan3d', caption: `المسقط ثلاثي الأبعاد — ${p.name}` };
  return null;
}

/**
 * HTML لوحة العرض. data: من buildFinalData (title, date, fingerprint, summary, levels[{id,name,planSimple}], score, proPhoto, snapshot3d)
 * opts: { plan3d: [{levelId,name,image}], facadeViews: [{id,name,image}], styleName: 'سلماني' | null, strengths: string[] }
 */
export function boardHtml(data, { plan3d = null, facadeViews = null, styleName = null, strengths = [] } = {}) {
  const S = data.summary || {}, hero = heroOf(data, plan3d, facadeViews), by3d = new Map((plan3d || []).filter(x => IMG.test(x.image || '')).map(x => [x.levelId, x]));
  const facts = [
    ['الأرض', S.plot ? `${fmt(S.plot.width)} × ${fmt(S.plot.length)} م` : '—'],
    ['الأدوار', fmt(S.levels)],
    ['مساحة المسقط', S.builtArea == null ? '—' : `${fmt(S.builtArea)} م²`],
    ['مساحة الغرف', S.roomsArea == null ? '—' : `${fmt(S.roomsArea)} م²`],
    ['الفراغات', fmt(S.rooms)],
    ...(styleName ? [['المعالجة المعمارية', styleName]] : []),
    ...(data.score?.score != null ? [['تقييم المسقط', `${fmt(data.score.score)} من 1000`]] : []),
  ];
  const program = (S.byType || []).slice(0, 10).map(t => `<li><b>${fmt(t.count)}</b> ${esc(t.name)}</li>`).join('');
  // خلايا المساقط: لكل دور مسقطه ثلاثي الأبعاد إن التُقط وإلا ثنائي الأبعاد؛ ولدور واحد يُضاف ثنائي الأبعاد بجانب ثلاثيها
  const cell = (l, kind) => kind === '3d'
    ? `<figure class="bd-plan is3d"><figcaption>${esc(l.name)} · ثلاثي الأبعاد</figcaption><img alt="المسقط ثلاثي الأبعاد — ${esc(l.name)}" src="${by3d.get(l.id).image}"></figure>`
    : `<figure class="bd-plan"><figcaption>${esc(l.name)} · المسقط</figcaption>${l.planSimple ? `<div class="bd-svg">${l.planSimple}</div>` : '<p class="bd-muted">لا مسقط لهذا الدور.</p>'}</figure>`;
  const L = data.levels || [], cells = L.map(l => cell(l, by3d.has(l.id) ? '3d' : '2d'));
  if (L.length === 1 && by3d.has(L[0].id) && L[0].planSimple) cells.push(cell(L[0], '2d'));
  const plans = cells.join('');
  const heroHtml = hero ? `<figure class="bd-hero"><img alt="الصورة الرئيسية للتصميم" src="${hero.src}"><figcaption>${esc(hero.caption)}</figcaption></figure>`
    : '<div class="bd-hero bd-empty"><p>لا لقطة ثلاثية الأبعاد لهذا التصميم بعد.</p><p class="bd-muted">افتح العرض ثلاثي الأبعاد والتقط صورة أو «مسقط ثلاثي الأبعاد لكل دور»، ثم ارجع إلى المخرجات.</p></div>';
  const notes = [BOARD_NOTE, ...(hero?.kind === 'ai' ? [AI_PHOTO_NOTE] : [])];
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>لوحة العرض — ${esc(data.title)}</title><style>${BOARD_CSS}</style></head>
<body class="bd"><main class="bd-page">
<header class="bd-head"><div><p class="bd-kicker">لوحة عرض التصميم</p><h1>${esc(data.title)}</h1></div><div class="bd-meta"><b>الميزان الهندسي</b><span>${esc(data.date || '')}</span><span>بصمة ${esc(String(data.fingerprint || '').slice(0, 12))}</span></div></header>
<section class="bd-body"><div class="bd-visual">${heroHtml}<section class="bd-plans" style="--n:${Math.max(1, cells.length)}">${plans}</section></div><aside class="bd-side"><h2>التصميم بالأرقام</h2><table class="bd-facts"><tbody>${facts.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
${program ? `<h2>البرنامج</h2><ul class="bd-program">${program}</ul>` : ''}
${strengths.length ? `<h2>ما يميز التصميم</h2><ul class="bd-why">${strengths.slice(0, 4).map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}</aside></section>
<footer class="bd-foot">${notes.map(n => `<span>${esc(n)}</span>`).join('')}</footer>
</main></body></html>`;
}

export const BOARD_CSS = `@page{size:A3 landscape;margin:0}
*{box-sizing:border-box}html,body{margin:0;background:#e9e4da}
body{font-family:"IBM Plex Sans Arabic","Noto Naskh Arabic","Segoe UI",Tahoma,sans-serif;color:#2b211b;direction:rtl}
.bd-page{width:420mm;height:297mm;margin:0 auto;background:#faf8f4;padding:12mm 14mm 9mm;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:6mm;overflow:hidden}
.bd-head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.2mm solid #b8893f;padding-bottom:4mm}
.bd-kicker{margin:0;color:#8a6a35;font-size:4.2mm}.bd-head h1{margin:1mm 0 0;font-size:11mm;line-height:1.2;color:#2a1d16}
.bd-meta{display:grid;gap:1mm;text-align:left;font-size:3.4mm;color:#5d5246}.bd-meta b{font-size:4.6mm;color:#2a1d16}
.bd-body{display:grid;grid-template-columns:minmax(0,1fr) 88mm;gap:7mm;min-height:0}.bd-visual{display:grid;grid-template-rows:minmax(0,1.1fr) minmax(0,1fr);gap:5mm;min-height:0}
.bd-hero{margin:0;display:grid;grid-template-rows:minmax(0,1fr) auto;min-height:0;background:#efe9de;border:.3mm solid #d9cfbf;border-radius:2mm;overflow:hidden}
.bd-hero img{width:100%;height:100%;object-fit:cover;display:block;min-height:0}.bd-hero figcaption{font-size:3mm;color:#5d5246;padding:1.6mm 3mm;background:#faf8f4}
.bd-empty{display:grid;place-content:center;text-align:center;padding:10mm;font-size:4.4mm}
.bd-side h2{margin:0 0 2mm;font-size:4.6mm;color:#2a1d16;border-bottom:.3mm solid #d9cfbf;padding-bottom:1mm}.bd-side h2+*{margin-bottom:5mm}
.bd-facts{width:100%;border-collapse:collapse;font-size:3.7mm}.bd-facts th{text-align:right;font-weight:500;color:#5d5246;padding:1.2mm 0;width:42%}.bd-facts td{font-weight:700;padding:1.2mm 0}
.bd-facts tr+tr{border-top:.2mm solid #e9e2d7}
.bd-program{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:1mm 4mm;font-size:3.5mm}.bd-program b{color:#8a6a35;margin-left:1mm}
.bd-why{margin:0;padding:0 4mm 0 0;font-size:3.4mm;line-height:1.6}
.bd-plans{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:5mm;min-height:0}
.bd-plan{margin:0;display:grid;grid-template-rows:auto minmax(0,1fr);min-height:0;background:#fff;border:.3mm solid #d9cfbf;border-radius:2mm;overflow:hidden}
.bd-plan figcaption{font-size:3.6mm;font-weight:700;padding:1.4mm 3mm;background:#f3ede2;color:#2a1d16}
.bd-plan img,.bd-svg{width:100%;height:100%;min-height:0;object-fit:contain;display:block}.bd-plan.is3d{background:#d8cdb6}.bd-svg svg{width:100%;height:100%}
.bd-muted{color:#7a6e60}.bd-foot{display:flex;gap:6mm;justify-content:space-between;font-size:3mm;color:#7a6e60;border-top:.3mm solid #d9cfbf;padding-top:2mm}
@media screen{body{padding:8mm 0}.bd-page{box-shadow:0 2mm 8mm rgba(0,0,0,.12)}}
@media screen and (max-width:900px){body{padding:3mm 0}.bd-page{width:auto;height:auto;margin:0 3mm;padding:6mm 5mm}.bd-head h1{font-size:8mm}.bd-body{grid-template-columns:1fr}.bd-visual{grid-template-rows:auto auto}.bd-plans{grid-template-columns:1fr}.bd-plan{height:90mm}.bd-hero{height:110mm}.bd-head{flex-wrap:wrap;gap:3mm}}
@media print{html,body{background:#fff}body{padding:0}.bd-page{box-shadow:none}}`;

export default { boardHtml, heroOf, BOARD_CSS, BOARD_NOTE, AI_PHOTO_NOTE };
