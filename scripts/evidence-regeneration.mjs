// أدلة «ذكاء إعادة التوليد» قبل/بعد على الهندسة الفعلية: لكل تصميم من 5 أراضٍ × 3 بدائل (بذور المولّد الثابتة)
//   (1) الإصلاح المحلي المركب: فتح الجدار للإضاءة عبر غرفة مجاورة + توسيع الزجاج، والتصحيح الذاتي الكامل.
//   (2) إعادة التوليد بقيود العلاقة (خدمة المجلس، إضاءة الصالة) مع البحث متعدد الجولات وذاكرة الاستراتيجيات.
// المخرجات: summary.json (أرقام خام لكل حالة)، gallery.html (المسقطان قبل/بعد لكل حالة مقبولة)، svg لكل حالة.
// الاستعمال: node scripts/evidence-regeneration.mjs <outDir>
import fs from 'node:fs';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { diagnose, selfCorrect } from '../dist/aziz-diagnose.mjs';
import { regenerate } from '../dist/aziz-regenerate.mjs';
import { runScenario } from '../dist/what-if.mjs';
import { serialize, parseDoc } from '../dist/draw/doc.mjs';
import { planSvg } from '../dist/draw/export-studio.mjs';
import { reviewDesign } from '../dist/design-review.mjs';

const OUT = process.argv[2] || 'docs/master-intelligence/evidence/regeneration';
fs.mkdirSync(OUT, { recursive: true });
const lands = [['r20x30', { width: 20, length: 30 }], ['r25x30', { width: 25, length: 30 }], ['r15x30', { width: 15, length: 30 }], ['r18x28', { width: 18, length: 28 }], ['r30x30', { width: 30, length: 30 }]];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const warn = d => reviewDesign(d).findings.filter(x => x.state === 'violated' && x.severity !== 'info').length;
const cases = [], sections = []; let memory = { v: 1, plans: {} };
const svgOf = (doc, f) => { const d = typeof doc === 'string' ? parseDoc(doc) : doc; fs.writeFileSync(`${OUT}/${f}`, planSvg(d, d.levels[0])); return f; };
for (const [key, l] of lands) {
  const input = { land: { ...l, floors: 1, streets: ['s'], entries: ['s'] }, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {} };
  const ds = generateVillaDesigns({ ...input, keep: 3 }).designs;
  for (let i = 0; i < ds.length; i++) {
    const id = `${key}-${i + 1}`, s = { input, designs: ds.map(d => ({ doc: serialize(d.doc) })), current: i, locks: [] };
    const dx = diagnose(ds[i].doc).items, living = dx.find(x => /NO_WINDOW/.test(x.id)), food = dx.find(x => /daily:food/.test(x.id));
    if (!living && !food) continue;
    const rec = { id, mode: ds[i].mode, problems: { livingDaylight: !!living, majlisService: !!food }, local: [], selfCorrect: null, regeneration: null };
    // (1) محلي: كل اقتراح فتح جدار، بحكم الحارس والميزان
    for (const sp of (living?.specs || [])) {
      const sc = runScenario(s, sp), g = sc.guardian;
      rec.local.push({ spec: sp.title, status: sc.status, desc: sc.desc || sc.reason, score: sc.score, protectedRegressed: g?.protectedRegressed?.map(r => r.label) || [], lost: g?.lost?.map(r => r.label) || [], tradeoffs: g?.tradeoffs?.map(r => `${r.label} ${r.before}→${r.after}`) || [], improved: g?.improved?.map(r => r.label) || [],
        warnings: sc.status === 'ready' ? { before: warn(sc.before), after: warn(sc.after) } : null,
        verdict: sc.status !== 'ready' ? 'FAILED' : (g?.verdict === 'BLOCK' ? 'BLOCKED' : (sc.score?.after ?? 0) < (sc.score?.before ?? 0) ? 'TRADEOFF_SCORE' : 'ACCEPTABLE') });
      if (sc.status === 'ready' && g?.verdict !== 'BLOCK') { const f = `${id}-openwall`; svgOf(sc.before, f + '-before.svg'); svgOf(sc.after, f + '-after.svg'); sections.push({ id: f, title: `${id}: ${sc.desc}`, before: f + '-before.svg', after: f + '-after.svg', note: `الميزان ${sc.score?.before} ← ${sc.score?.after}؛ تحسن: ${(g?.improved || []).map(r => r.label).join('، ')}` }); }
    }
    const sc = selfCorrect(s, { units: 12 });
    rec.selfCorrect = { steps: sc.steps.map(x => x.title || x.op), stop: sc.stop, used: sc.used, score: sc.best?.score || null, rejected: sc.trace.filter(t => !t.ok).map(t => ({ spec: t.spec.title || t.spec.op, reason: t.reason })) };
    // (2) إعادة التوليد
    const targets = [...(food && !food.repairable ? ['majlis-service'] : []), ...(living ? ['living-daylight'] : [])];
    if (targets.length) {
      // ميزانيتان: ميزانية الواجهة (ما يجربه العميل فعلًا) وميزانية أعمق للمقارنة
      const ui = regenerate(s, { targets, keep: 3, rounds: 2, maxCandidates: 8, repairUnits: 2 });
      const r = regenerate(s, { targets, keep: 6, rounds: 3, maxCandidates: 18, repairUnits: 6, memory }); memory = r.memory;
      rec.regenerationUI = { tried: ui.tried, alternatives: ui.alternatives.length, needsApproval: ui.needsApproval.length, top: ui.infeasible?.top?.slice(0, 3) || [], generator: ui.infeasible?.generator || [], ms: ui.ms };
      rec.regeneration = { targets, plans: r.plans, planStats: r.planStats, tried: r.tried, accepted: r.accepted.length, alternatives: r.alternatives.map(a => ({ plan: a.plan, mode: a.mode, post: a.post, sim: a.simToBase, improved: a.guardian.improved, tradeoffs: a.guardian.tradeoffs })),
        needsApproval: r.needsApproval.map(a => ({ plan: a.plan, mode: a.mode, regressions: a.regressions })), rejectedTop: r.infeasible?.top || [], infeasible: r.infeasible ? r.infeasible.reason : null, pareto: r.pareto ? { front: r.pareto.front, options: r.pareto.options, axes: r.pareto.axes, values: r.pareto.values, notApplicable: r.pareto.notApplicable, missing: r.pareto.missing } : null, ms: r.ms };
      for (const [k, a] of [...r.alternatives.map(a => ['alt', a]), ...r.needsApproval.map(a => ['approval', a])].entries()) { const f = `${id}-regen-${k + 1}`; svgOf(s.designs[i].doc, `${id}-base.svg`); svgOf(a[1].doc, f + '.svg'); sections.push({ id: f, title: `${id}: بديل معاد توليده (${a[0] === 'alt' ? 'متوافق' : 'يحتاج موافقتك'}) — ${a[1].plan}`, before: `${id}-base.svg`, after: f + '.svg', note: a[0] === 'alt' ? `تحسن ${a[1].guardian.improved.length} علاقة؛ مفاضلات: ${a[1].guardian.tradeoffs.map(t => `${t.label} ${t.before}→${t.after}`).join('، ') || 'لا'}` : `يُضعف: ${a[1].regressions.map(x => x.label).join('، ')}` }); }
    }
    cases.push(rec); console.log(id, JSON.stringify({ local: rec.local.map(x => x.verdict), sc: rec.selfCorrect.steps.length, regen: rec.regeneration && { tried: rec.regeneration.tried, ok: rec.regeneration.alternatives.length, approval: rec.regeneration.needsApproval.length } }));
  }
}
const sum = { generatedAt: new Date().toISOString(), seeds: 'generateVillaDesigns بذوره الثابتة: 5 أراضٍ × 3 بدائل، 4 غرف نوم، دور واحد، شارع جنوبي', cases, memory,
  byTarget: Object.fromEntries(['majlis-service', 'living-daylight'].map(t => [t, { cases: cases.filter(c => c.regeneration?.targets.includes(t)).length, tried: cases.filter(c => c.regeneration?.targets.includes(t)).reduce((a, c) => a + c.regeneration.tried, 0), alternatives: cases.filter(c => c.regeneration?.targets.includes(t)).reduce((a, c) => a + c.regeneration.alternatives.length, 0), needsApproval: cases.filter(c => c.regeneration?.targets.includes(t)).reduce((a, c) => a + c.regeneration.needsApproval.length, 0) }])),
  uiBudget: { tried: cases.reduce((a, c) => a + (c.regenerationUI?.tried || 0), 0), alternatives: cases.reduce((a, c) => a + (c.regenerationUI?.alternatives || 0), 0), needsApproval: cases.reduce((a, c) => a + (c.regenerationUI?.needsApproval || 0), 0), msMax: Math.max(0, ...cases.map(c => c.regenerationUI?.ms || 0)) },
  totals: { living: cases.filter(c => c.problems.livingDaylight).length, livingLocalOk: cases.filter(c => c.local.some(x => x.verdict === 'ACCEPTABLE')).length, livingLocalTradeoff: cases.filter(c => !c.local.some(x => x.verdict === 'ACCEPTABLE') && c.local.some(x => x.verdict === 'TRADEOFF_SCORE')).length,
    food: cases.filter(c => c.problems.majlisService).length, regenAlternatives: cases.reduce((t, c) => t + (c.regeneration?.alternatives.length || 0), 0), regenApproval: cases.reduce((t, c) => t + (c.regeneration?.needsApproval.length || 0), 0) } };
fs.writeFileSync(`${OUT}/summary.json`, JSON.stringify(sum, null, 1));
fs.writeFileSync(`${OUT}/gallery.html`, `<!doctype html><html dir=rtl lang=ar><meta charset=utf-8><title>إعادة التوليد — قبل/بعد</title><style>body{font-family:system-ui,sans-serif;margin:16px;background:#fbf8f2;color:#222}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}figure{margin:0;background:#fff;border:1px solid #ddd}figure img{width:100%;height:auto;max-height:520px}figcaption{text-align:center;padding:4px}section{margin-bottom:28px}pre{white-space:pre-wrap;background:#fff;border:1px solid #ddd;padding:8px}</style>
<h1>ذكاء إعادة التوليد — أدلة قبل/بعد</h1><pre>${esc(JSON.stringify(sum.totals, null, 1))}</pre>${sections.map(x => `<section><h2>${esc(x.title)}</h2><p>${esc(x.note)}</p><div class=pair><figure><img src="${x.before}"><figcaption>قبل</figcaption></figure><figure><img src="${x.after}"><figcaption>بعد (مقترح يحتاج اعتماد العميل)</figcaption></figure></div></section>`).join('')}`);
console.log(JSON.stringify({ totals: sum.totals, byTarget: sum.byTarget, uiBudget: sum.uiBudget }));
