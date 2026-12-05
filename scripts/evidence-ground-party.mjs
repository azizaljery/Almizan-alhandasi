// أدلة ربط سيناريو «الدور الأرضي على حد الجار» بالتوليد الأول: الحالة المرجعية 25×50، واجهة جنوب، صامت غرب، أمام 4 وخلف 2.
// قبل: الشيفرة المرجعية (مسار آخر لـ dist عبر --before <dir>) على الأرض والطلب نفسيهما. بعد: الشيفرة الحالية.
// المخرجات في --out: summary.json (القيم الخام)، plan-before.svg وplan-after.svg (حد الملكية والمسافات الفعلية على كل جهة)،
// alt-N.svg لكل بديل اجتاز البوابة، وgallery.html.
// الاستعمال: node scripts/evidence-ground-party.mjs --before /path/to/old/checkout --out docs/master-intelligence/evidence/ground-party
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', 'docs/master-intelligence/evidence/ground-party')), BEFORE = arg('--before', null);
fs.mkdirSync(OUT, { recursive: true });
const here = p => pathToFileURL(path.resolve(p)).href;
const { generateVillaDesigns } = await import(here('dist/villa-layout.mjs'));
const { groundScenario } = await import(here('dist/project-design-quality.mjs'));
const { clearanceReport, alternativesGate, planSignature, glazeForDaylight, SIDE_AR } = await import(here('dist/ground-party.mjs'));
const { wallRect } = await import(here('dist/draw/review.mjs'));
const { analyzeDoc } = await import(here('dist/draw/digest.mjs'));
const { serialize } = await import(here('dist/draw/doc.mjs'));

const base = { width: 25, length: 50, floors: 1, streets: ['s'], entries: ['s'] };
const land = { ...base, partyWall: 'w', frontSetback: 4, setbackScenario: groundScenario(base, 'w', 4) };
const counts = { bedrooms: 4, majlis: 1, baths: 5, kitchens: 1, halls: 1, dining: 1 };
const brief = { counts, requirements: {} };

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n2 = v => Math.round(v * 100) / 100;
/** مسقط على إطار الأرض كاملة: حد الملكية، الجدران والفتحات والأسماء، وخط قياس لكل جهة من وجه الجدار إلى الحد. */
function sitePlanSvg(doc, rep, title) {
  const W = land.width, L = land.length, pad = 3.2, S = 16, X = x => (x + pad) * S, Y = y => (L - y + pad) * S;
  const lv = doc.levels[0].id, out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${(W + 2 * pad) * S} ${(L + 2 * pad) * S}" direction="rtl" font-family="Tahoma,Arial,sans-serif">`,
    `<title>${esc(title)}</title><rect width="100%" height="100%" fill="#fbf9f4"/>`,
    `<rect x="${X(0)}" y="${Y(L)}" width="${W * S}" height="${L * S}" fill="none" stroke="#2f6b3a" stroke-width="2.5" stroke-dasharray="10 6"/>`,
    `<text x="${X(W / 2)}" y="${Y(0) + 2.2 * S}" font-size="${.8 * S}" text-anchor="middle" fill="#555">الشارع (جنوب)</text>`];
  for (const w of doc.walls) if (w.level === lv) out.push(`<polygon points="${wallRect(w).map(p => X(p.x) + ',' + Y(p.y)).join(' ')}" fill="${w.kind === 'fence' ? '#9a9a9a' : '#2a2a2e'}"/>`);
  for (const o of doc.openings) { if (o.level !== lv) continue; const w = doc.walls.find(x => x.id === o.wall); if (!w) continue; const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, u = { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len }, p = k => ({ x: w.a.x + u.x * (o.at + k * o.w / 2), y: w.a.y + u.y * (o.at + k * o.w / 2) }), a = p(-1), c = p(1), win = String(o.kind).startsWith('window');
    out.push(`<line x1="${X(a.x)}" y1="${Y(a.y)}" x2="${X(c.x)}" y2="${Y(c.y)}" stroke="${win ? '#3c8dbc' : '#c6a15b'}" stroke-width="${Math.max(w.t * .7, .08) * S}"/>`); }
  for (const l of doc.labels) if (l.level === lv && l.seed) out.push(`<text x="${X(l.seed.x)}" y="${Y(l.seed.y)}" font-size="${.42 * S}" text-anchor="middle" fill="#3a3631">${esc(l.name)}</text>`);
  const fx0 = rep.w.metres, fx1 = W - rep.e.metres, fy0 = rep.s.metres, fy1 = L - rep.n.metres, cx = (fx0 + fx1) / 2, cy = (fy0 + fy1) / 2;
  const seg = { w: [[0, cy], [fx0, cy]], e: [[fx1, cy], [W, cy]], s: [[cx, 0], [cx, fy0]], n: [[cx, fy1], [cx, L]] };
  for (const [k, [[ax, ay], [bx, by]]] of Object.entries(seg)) {
    const c = rep[k], col = c.ok === false ? '#b3261e' : '#a0620f', mx = (X(ax) + X(bx)) / 2, my = (Y(ay) + Y(by)) / 2;
    out.push(`<line x1="${X(ax)}" y1="${Y(ay)}" x2="${X(bx)}" y2="${Y(by)}" stroke="${col}" stroke-width="2.2"/>`, `<circle cx="${X(ax)}" cy="${Y(ay)}" r="4" fill="${col}"/><circle cx="${X(bx)}" cy="${Y(by)}" r="4" fill="${col}"/>`);
    const t = `${SIDE_AR[k]}: ${c.metres.toFixed(2)} م`, tx = k === 'w' ? Math.max(mx, X(0) + 3.4 * S) : k === 'e' ? Math.min(mx, X(W) - 3.4 * S) : mx + 3.6 * S, ty = k === 'w' || k === 'e' ? my - .9 * S : my;
    out.push(`<rect x="${tx - 3.3 * S}" y="${ty - .62 * S}" width="${6.6 * S}" height="${1.24 * S}" rx="4" fill="#fffdf8" stroke="${col}"/><text x="${tx}" y="${ty + .3 * S}" font-size="${.78 * S}" font-weight="700" text-anchor="middle" fill="${col}">${esc(t)}</text>`);
  }
  out.push(`<text x="${X(W / 2)}" y="${Y(L) - 1.4 * S}" font-size="${.75 * S}" text-anchor="middle" fill="#2f6b3a">حد الملكية 25 × 50 م (متقطع)</text>`, '</svg>');
  return out.join('\n');
}

async function run(distRoot) {
  const vl = await import(pathToFileURL(path.join(distRoot, 'villa-layout.mjs')).href);
  const t = Date.now(), out = vl.generateVillaDesigns({ land, ...brief, keep: 5 });
  return { out, ms: Date.now() - t };
}
const before = BEFORE ? await run(path.resolve(BEFORE, 'dist')) : null;
const after = await run(path.resolve('dist'));
// كما في التوليد الأول (home-flow villaDesign): علاج الفتحات على الجدران المفتوحة فقط
for (const d of after.out.designs) { const g = glazeForDaylight(d.doc, land); d.doc = g.doc; d.glazed = g.steps; }
// للمقارنة: الأرض نفسها بالارتدادات النظامية (بلا سيناريو) وبالشيفرة الحالية
const nativeOut = generateVillaDesigns({ land: base, ...brief, keep: 5 }), nativeGate = alternativesGate(nativeOut.designs, base, { requirements: {} });

const describe = d => {
  const lv = analyzeDoc(d.doc).levels[0], area = t => n2(lv.rooms.filter(r => r.type === t).reduce((s, r) => s + r.area, 0));
  return { pattern: d.pat?.split('|')[0], mode: d.mode, glazed: d.glazed || [], signature: planSignature(d.doc), rooms: lv.rooms.filter(r => !r.unlabelled).length, majlisM2: area('majlis'), livingM2: area('living'), notes: (d.notes || []).slice(0, 4) };
};
const summary = { land, brief, generatedAt: new Date().toISOString(), before: null, after: null, gate: null };
const files = {};
if (before) {
  const d = before.out.designs[0], rep = clearanceReport(d.doc, land);
  fs.writeFileSync(path.join(OUT, 'plan-before.svg'), sitePlanSvg(d.doc, rep, 'قبل الربط: التصميم الأول')); files.before = 'plan-before.svg';
  summary.before = { ms: before.ms, designs: before.out.designs.length, first: { clearances: rep, ...describe(d) } };
}
{
  const d = after.out.designs[0], rep = clearanceReport(d.doc, land);
  fs.writeFileSync(path.join(OUT, 'plan-after.svg'), sitePlanSvg(d.doc, rep, 'بعد الربط: التصميم الأول')); files.after = 'plan-after.svg';
  fs.writeFileSync(path.join(OUT, 'after-first.json'), serialize(d.doc));
  summary.after = { ms: after.ms, designs: after.out.designs.length, first: { clearances: rep, ...describe(d) } };
}
const gate = alternativesGate(after.out.designs, land, { requirements: {} });
summary.native = { passed: nativeGate.passed, topReasons: nativeGate.topReasons, first: clearanceReport(nativeOut.designs[0].doc, base) };
summary.gate = { passed: gate.passed, limit: gate.limit, missing: gate.missing, duplicates: gate.duplicates, topReasons: gate.topReasons,
  alternatives: gate.alternatives.map((a, i) => { const f = `alt-${i + 1}.svg`; fs.writeFileSync(path.join(OUT, f), sitePlanSvg(a.design.doc, a.eval.clearances, `بديل مجتاز ${i + 1}`)); return { file: f, score: a.score, clearances: a.eval.clearances, ...describe(a.design) }; }),
  rejected: gate.rejected.map(r => ({ ...describe(r.design), reasons: r.eval?.reasons || [], missing: r.eval?.missing || [], score: r.eval?.score ?? null, clearances: r.eval?.clearances })) };
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
const fig = (f, cap) => `<figure><img src="${f}" alt="${esc(cap)}"><figcaption>${esc(cap)}</figcaption></figure>`;
fs.writeFileSync(path.join(OUT, 'gallery.html'), `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>الجدار الصامت — قبل وبعد</title>
<style>body{font-family:Tahoma,Arial,sans-serif;background:#f6f3ec;color:#222;margin:16px}.row{display:flex;flex-wrap:wrap;gap:16px}figure{margin:0;flex:1 1 320px;background:#fff;border:1px solid #ddd;padding:8px}img{width:100%}</style>
<h1>أرض 25 × 50 م، واجهة جنوب، جدار صامت غرب، أمام 4 م وخلف 2 م</h1><div class="row">${files.before ? fig(files.before, 'قبل الربط') : ''}${fig(files.after, 'بعد الربط')}</div>
<h2>البدائل المجتازة: ${gate.passed} من ${gate.limit}</h2><div class="row">${summary.gate.alternatives.map((a, i) => fig(a.file, `بديل ${i + 1}: ${a.pattern} — ميزان ${a.score}`)).join('')}</div></html>`);
console.log(JSON.stringify({ before: summary.before && { clear: Object.fromEntries(Object.entries(summary.before.first.clearances).map(([k, v]) => [k, v.metres])), pattern: summary.before.first.pattern },
  after: { clear: Object.fromEntries(Object.entries(summary.after.first.clearances).map(([k, v]) => [k, v.metres + (v.ok === false ? '!' : '')])), pattern: summary.after.first.pattern, ms: after.ms },
  native: { passed: nativeGate.passed, top: nativeGate.topReasons.slice(0, 4) },
  gate: { passed: gate.passed, top: gate.topReasons.slice(0, 6), rejected: summary.gate.rejected.map(r => r.pattern + ': ' + [...r.reasons, ...r.missing.map(m => '?' + m)].slice(0, 4).join(' / ')) } }, null, 1));
