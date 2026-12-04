// عزيز — التشخيص السببي وخطة الإصلاح: يقرأ نتائج المراجعة الأصلية (reviewDesign) ويحدد لكل مشكلة سببها الهندسي
// ويقترح عمليات «ماذا لو؟» الأصلية التي قد تعالجها. لا يطبق شيئًا: كل اقتراح يُقاس على نسخة معزولة بالبوابات نفسها،
// والتصحيح الذاتي (selfCorrect) يجرب الخطة ضمن ميزانية محددة ويُبقي ما تحسّن فعلًا دون ضرر، ثم يعرضه على العميل للاعتماد.
import { analyzeDoc } from './draw/digest.mjs';
import { reviewDesign } from './design-review.mjs';
import { runScenario } from './what-if.mjs';
import { parseDoc } from './draw/doc.mjs';
import { evaluateSaudiQuality, doorRoutes } from './architect/saudi-quality.mjs';

export const DIAGNOSE_VERSION = 'aziz-diagnose/1';
// فراغ مجاور للمجلس يصلح لباب خدمة: من جهة الخدمة، وله مسار أبواب إلى المطبخ لا يعبر غرف الأسرة الخاصة ولا المجلس نفسه (doorRoutes الأصلي)
function serveVia(lv, majlis, kitchen) {
  if (!kitchen) return [];
  let R; try { R = doorRoutes(lv); } catch { return []; }
  const ban = lv.rooms.filter(r => ['bedroom', 'master', 'bath', 'living'].includes(r.type) || r.id === majlis.id).map(r => r.id);
  return [...new Set(majlis.edges.filter(e => e.space && !e.exterior).map(e => lv.rooms.find(x => x.spaceId === e.space)).filter(Boolean))]
    .filter(n => SERVE_VIA.has(n.type) && (n.id === kitchen.id || R.between(n.id, kitchen.id, ban)));
}
const PUBLIC = new Set(['majlis', 'living', 'dining', 'entrance', 'kitchen']);
// باب دورة المياه يُنقل إلى ممر فقط: نقله إلى غرفة نوم يحوّل المشتركة إلى خاصة ويحرم بقية الغرف منها
const PRIVATE_OK = new Set(['corridor', 'lobby']);
const BORROW_FROM = new Set(['dining', 'living', 'kitchen', 'lobby', 'entrance']), SERVE_VIA = new Set(['dining', 'kitchen', 'corridor', 'lobby']);

/** تشخيص: [{ id, problem, cause, specs:[spec], repairable, severity }] */
export function diagnose(doc, { reviewCtx = {} } = {}) {
  const m = analyzeDoc(doc), rv = reviewDesign(doc, reviewCtx), out = [];
  const room = id => { for (const lv of m.levels) { const r = lv.rooms.find(x => x.id === id); if (r) return { lv, r }; } return null; };
  const nbrs = (lv, r) => [...new Set(r.edges.filter(e => e.space && !e.exterior).map(e => lv.rooms.find(x => x.spaceId === e.space)).filter(x => x && !x.unlabelled))];
  for (const f of rv.findings.filter(x => x.state === 'violated' && (x.severity !== 'info' || /^daily:furniture-/.test(x.id)))) {
    const ids = f.location?.roomIds || [];
    if (/^drawing:BATH_PRIVACY/.test(f.id) && ids.length >= 2) {
      const a = room(ids[0]), pub = room(ids[1]); if (!a || !pub) continue;
      const alt = nbrs(a.lv, a.r).filter(n => PRIVATE_OK.has(n.type) && n.id !== pub.r.id);
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: `باب «${a.r.name}» يفتح مباشرة على «${pub.r.name}» (فراغ عام).`,
        specs: alt.map(n => ({ op: 'relocate', a: a.r.id, from: pub.r.id, to: n.id, title: `انقل باب «${a.r.name}» إلى «${n.name}»` })),
        repairable: alt.length > 0, needs: alt.length ? null : 'لا فراغ خاص مجاور لنقل الباب إليه؛ يحتاج إعادة توزيع.' });
    } else if (/^drawing:NO_WINDOW/.test(f.id) && ids[0]) {
      const a = room(ids[0]); if (!a) continue;
      const ext = a.r.edges.filter(e => e.exterior && e.length >= 1.2);
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: ext.length ? `«${a.r.name}» يلامس جدارًا خارجيًا (${ext.map(e => e.length.toFixed(1)).join('، ')} م) بلا نافذة.` : `«${a.r.name}» لا يلامس أي جدار خارجي.`,
        // بلا جدار خارجي: الإضاءة عبر غرفة مجاورة من فراغات الأسرة لها زجاج خارجي (لا مجلس ولا نوم ولا خدمة) — SBC 201-2007 §7.5.2.1 (نسخة ثانوية)
        specs: ext.length ? [{ op: 'window', target: a.r.id, title: `أضف نافذة في «${a.r.name}»` }]
          : nbrs(a.lv, a.r).filter(n => BORROW_FROM.has(n.type) && n.edges.some(e => e.exterior)).map(n => ({ op: 'open-wall', a: a.r.id, b: n.id, title: `افتح الجدار بين «${a.r.name}» و«${n.name}» لتُضاء عبرها` })),
        repairable: true, needs: ext.length ? null : 'لا جدار خارجي: الإضاءة عبر غرفة مجاورة إن تحققت شروطها، وإلا إعادة توزيع.' });
      out.at(-1).repairable = out.at(-1).specs.length > 0;
    } else if (/^daily:food/.test(f.id)) {
      const p = (f.evidence?.paths || [])[0], k = m.levels.flatMap(l => l.rooms).find(r => r.type === 'kitchen');
      const via = (p?.via || p?.rooms || []).filter(Boolean);
      const tgt = ids.map(room).find(x => x && x.r.type !== 'kitchen');
      const share = k && tgt && k.edges.some(e => e.space === tgt.r.spaceId);
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: `المسار ${p?.lengthM ?? '؟'} م${via.length ? ' عبر ' + via.join(' ← ') : ''}.`,
        // باب خدمة: مباشر من المطبخ إن تجاورا، وإلا من المجلس إلى فراغ مجاور من جهة الخدمة (طعام/مطبخ/ممر/ردهة) — الحارس يحكم على خصوصية الضيف
        specs: share ? [{ op: 'connect', a: k.id, b: tgt.r.id, title: `باب مباشر بين «${k.name}» و«${tgt.r.name}»` }]
          : tgt?.r.type === 'majlis' ? serveVia(tgt.lv, tgt.r, k).map(n => ({ op: 'connect', a: tgt.r.id, b: n.id, title: `باب خدمة بين «${tgt.r.name}» و«${n.name}»` })) : [],
        repairable: false, needs: 'المطبخ لا يجاور الوجهة ولا فراغ خدمة مجاورًا للمجلس؛ يحتاج إعادة توزيع.' });
      out.at(-1).repairable = out.at(-1).specs.length > 0; if (out.at(-1).repairable) out.at(-1).needs = null;
    } else if (/^daily:furniture-doorzone/.test(f.id)) {
      const hits = (f.evidence?.hits || []).slice(0, 3);
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: hits.length ? hits.map(h => `${h.kind} في «${h.room}» أمام باب`).join('؛ ') : (f.reason || null),
        specs: hits.map(h => ({ op: 'move-fixture', fixture: h.piece, title: `أبعد ${h.kind} في «${h.room}» عن الباب` })), repairable: hits.length > 0, needs: hits.length ? null : 'لا قطعة محددة.' });
    } else if (/^daily:furniture-clearance/.test(f.id)) {
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: f.reason || 'قطعة أثاث تعترض الحركة أو منطقة باب.', specs: [{ op: 'resnug', title: 'أعد ترتيب الأثاث بمحرك التثبيت' }], repairable: true, needs: null });
    } else if (/^openings:bedroomWindowExposure/.test(f.id) && ids.length) {
      // خصوصية النوافذ: لكل غرفة مكشوفة تُجرَّب إعادة توجيه نافذتها؛ العملية نفسها تتحقق بالفحص الأصلي ولا تقترح ما لا يزيل الانكشاف
      const rs = ids.map(room).filter(Boolean), multi = rs.filter(x => x.r.edges.filter(e => e.exterior && e.length >= 1.4).length >= 2);
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: f.reason || `نوافذ ${rs.map(x => `«${x.r.name}»`).join('، ')} على شارع أو حد جار.`,
        specs: multi.map(x => ({ op: 'reorient-window', target: x.r.id, title: `وجّه نافذة «${x.r.name}» بعيدًا عن الشارع/الجار` })),
        repairable: multi.length > 0, needs: multi.length === rs.length ? null : `${rs.filter(x => !multi.includes(x)).map(x => `«${x.r.name}»`).join('، ')} لها جدار خارجي واحد: إعادة توزيع أو نافذة بجلسة مرتفعة بقرار المختص.` });
    } else if (/^daily:exposure-entry/.test(f.id) && ids.length) {
      // انكشاف غرفة خاصة من مدخل الضيوف: يُنقل بابها إلى فراغ مجاور آخر من فراغات التوزيع (ممر/ردهة/صالة)
      const specs = [];
      for (const rid of ids) { const a = room(rid); if (!a || !['bedroom', 'master'].includes(a.r.type)) continue;
        const dist = id => ['corridor', 'lobby', 'living', 'entrance', 'dining', 'majlis'].includes(a.lv.rooms.find(x => x.id === id)?.type);
        const doorTo = [...new Set(a.lv.openings.filter(o => o.door && [o.left?.id, o.right?.id].includes(a.r.id)).map(o => (o.left?.id === a.r.id ? o.right?.id : o.left?.id)).filter(id => id && dist(id)))];
        const alt = nbrs(a.lv, a.r).filter(n => ['corridor', 'lobby', 'living'].includes(n.type) && !doorTo.includes(n.id));
        for (const fr of doorTo) for (const n of alt) specs.push({ op: 'relocate', a: a.r.id, from: fr, to: n.id, title: `انقل باب «${a.r.name}» إلى «${n.name}»` }); }
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: f.reason || null, specs: specs.slice(0, 4), repairable: specs.length > 0, needs: specs.length ? null : 'لا فراغ توزيع مجاور آخر لنقل الباب إليه؛ يحتاج إعادة توزيع أو حاجزًا بصريًا عند المدخل.' });
    } else if (/^daily:furniture-chairs/.test(f.id)) {
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: f.reason || null, specs: [{ op: 'resnug', title: 'أعد ترتيب الأثاث بمحرك التثبيت' }], repairable: true, needs: null });
    } else if (/MIN_AREA|MIN_WIDTH/.test(f.id) && ids[0]) {
      const a = room(ids[0]); if (!a) continue;
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: f.reason || `«${a.r.name}» دون الحد.`, specs: [{ op: 'enlarge', target: a.r.id, gain: 2, title: `وسّع «${a.r.name}» 2 م²` }], repairable: true, needs: null });
    } else {
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: f.reason || null, specs: [], repairable: false, needs: 'لا إصلاح موضعي آلي لهذا البند بعد.' });
    }
  }
  // نسب الصالات (الجودة السعودية): الصالة الطويلة تُقصَّر بنقل جدارها لصالح المجاور حتى تقترب من النسبة المستهدفة
  try {
    for (const c of evaluateSaudiQuality(doc, {}).checks.filter(x => /^hall:/.test(x.id) && x.state === 'fail')) {
      const e = c.evidence || {}, lim = e.limits || {}, over = e.aspect && lim.hallAspect && e.aspect > lim.hallAspect ? (e.length - lim.hallAspect * e.width) * e.width : 0;
      const gain = Math.round(Math.max(0, over) * 2) / 2, rid = (c.roomIds || [])[0];
      out.push({ id: 'saudi:' + c.id, severity: 'warning', problem: c.title, cause: c.reason, specs: gain >= .5 && rid ? [{ op: 'shrink', target: rid, gain: Math.min(12, gain), title: `قصّر الصالة ${Math.min(12, gain)} م² لتقترب نسبتها من ${lim.hallAspect}` }] : [], repairable: gain >= .5 && !!rid, needs: gain >= .5 ? null : 'المشكلة في العرض أو المساحة لا الطول؛ تحتاج إعادة توزيع.' });
    }
  } catch { /* بلا جودة سعودية */ }
  return { v: DIAGNOSE_VERSION, items: out, counts: { total: out.length, repairable: out.filter(x => x.repairable).length } };
}

/**
 * حلقة تصحيح ذاتي محدودة: تجرب مقترحات التشخيص واحدًا واحدًا على نسخ معزولة (runScenario: المدقق، بوابة الإلزامي، الميزان)،
 * وتقبل المرشح فقط إن عالج مشكلة دون أي ضرر ولم تنخفض درجة الميزان. units = حد المحاولات. لا يعتمد شيئًا: يعيد أفضل سيناريو للعميل.
 */
export function selfCorrect(session, { units = 8, rates = {}, reviewCtx = {} } = {}) {
  // حلقة تكرارية: كل جولة تشخّص النسخة الحالية، وتجرّب كل اقتراح مضافًا إلى الخطوات المقبولة كسلسلة واحدة على الأصل،
  // وتقبل الأفضل إن تحسّن بلا ضرر ولا تراجع علاقة ولا نقص درجة؛ تتوقف عند نفاد الميزانية أو عدم وجود تحسن.
  const base = parseDoc(session.designs[session.current].doc), trace = [], steps = [], seen = new Set();
  let used = 0, best = null, cur = base, stop = 'COMPLETE';
  const dx0 = diagnose(base, { reviewCtx });
  for (let round = 0; round < 4; round++) {
    const dx = round ? diagnose(cur, { reviewCtx }) : dx0; let roundBest = null;
    for (const item of dx.items) for (const spec of item.specs) {
      const key = JSON.stringify(spec); if (seen.has(key)) continue; seen.add(key);
      if (used >= units) { stop = 'WORK_BUDGET'; break; } used++;
      const chain = steps.length ? { op: 'composite', steps: [...steps, spec] } : spec, sc = runScenario(session, chain, { rates, reviewCtx });
      const fixed = (sc.review?.fixed?.length || 0) + (sc.guardian?.improved?.length || 0), harmed = sc.review?.harmed?.length || 0, dScore = (sc.score?.after ?? -1) - (sc.score?.before ?? 0);
      const gBlock = sc.guardian?.verdict === 'BLOCK', gain = fixed - (best ? best.fixed : 0);
      const ok = sc.status === 'ready' && gain > 0 && harmed === 0 && dScore >= 0 && !gBlock;
      trace.push({ round, problem: item.problem, spec, status: sc.status, fixed, harmed, dScore, accepted: false, ok,
        reason: ok ? 'تحسّن بلا ضرر' : sc.status !== 'ready' ? (sc.reason || sc.status) : gBlock ? 'أضعف علاقة معمارية: ' + [...sc.guardian.regressed, ...sc.guardian.lost].slice(0, 2).map(r => r.label).join('، ') : harmed ? 'أضرّ ببنود أخرى' : gain <= 0 ? 'لم يعالج شيئًا' : 'خفض درجة الميزان' });
      if (ok && (!roundBest || fixed > roundBest.fixed || (fixed === roundBest.fixed && dScore > roundBest.dScore))) roundBest = { sc, fixed, harmed, dScore, spec, t: trace.at(-1) };
    }
    if (!roundBest) break;
    roundBest.t.accepted = true; steps.push(roundBest.spec); best = roundBest; cur = roundBest.sc.after;
    if (used >= units) { stop = 'WORK_BUDGET'; break; }
  }
  return { diagnosis: dx0, trace, used, steps, stop, best: best?.sc || null, engineeringApproval: false };
}

export default { DIAGNOSE_VERSION, diagnose, selfCorrect };
