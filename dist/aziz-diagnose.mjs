// عزيز — التشخيص السببي وخطة الإصلاح: يقرأ نتائج المراجعة الأصلية (reviewDesign) ويحدد لكل مشكلة سببها الهندسي
// ويقترح عمليات «ماذا لو؟» الأصلية التي قد تعالجها. لا يطبق شيئًا: كل اقتراح يُقاس على نسخة معزولة بالبوابات نفسها،
// والتصحيح الذاتي (selfCorrect) يجرب الخطة ضمن ميزانية محددة ويُبقي ما تحسّن فعلًا دون ضرر، ثم يعرضه على العميل للاعتماد.
import { analyzeDoc } from './draw/digest.mjs';
import { reviewDesign } from './design-review.mjs';
import { runScenario } from './what-if.mjs';
import { parseDoc } from './draw/doc.mjs';

export const DIAGNOSE_VERSION = 'aziz-diagnose/1';
const PUBLIC = new Set(['majlis', 'living', 'dining', 'entrance', 'kitchen']);
// باب دورة المياه يُنقل إلى ممر فقط: نقله إلى غرفة نوم يحوّل المشتركة إلى خاصة ويحرم بقية الغرف منها
const PRIVATE_OK = new Set(['corridor', 'lobby']);

/** تشخيص: [{ id, problem, cause, specs:[spec], repairable, severity }] */
export function diagnose(doc, { reviewCtx = {} } = {}) {
  const m = analyzeDoc(doc), rv = reviewDesign(doc, reviewCtx), out = [];
  const room = id => { for (const lv of m.levels) { const r = lv.rooms.find(x => x.id === id); if (r) return { lv, r }; } return null; };
  const nbrs = (lv, r) => [...new Set(r.edges.filter(e => e.space && !e.exterior).map(e => lv.rooms.find(x => x.spaceId === e.space)).filter(x => x && !x.unlabelled))];
  for (const f of rv.findings.filter(x => x.state === 'violated' && x.severity !== 'info')) {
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
        specs: ext.length ? [{ op: 'window', target: a.r.id, title: `أضف نافذة في «${a.r.name}»` }] : [], repairable: ext.length > 0, needs: ext.length ? null : 'تحتاج الغرفة موضعًا على الواجهة: إعادة توزيع.' });
    } else if (/^daily:food/.test(f.id)) {
      const p = (f.evidence?.paths || [])[0], k = m.levels.flatMap(l => l.rooms).find(r => r.type === 'kitchen');
      const via = (p?.via || p?.rooms || []).filter(Boolean);
      const tgt = ids.map(room).find(x => x && x.r.type !== 'kitchen');
      const share = k && tgt && k.edges.some(e => e.space === tgt.r.spaceId);
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: `المسار ${p?.lengthM ?? '؟'} م${via.length ? ' عبر ' + via.join(' ← ') : ''}.`,
        specs: share ? [{ op: 'connect', a: k.id, b: tgt.r.id, title: `باب مباشر بين «${k.name}» و«${tgt.r.name}»` }] : [], repairable: !!share, needs: share ? null : 'المطبخ لا يجاور الوجهة؛ التصحيح بإعادة التوزيع (عزيز يجربه عند التوليد).' });
    } else if (/MIN_AREA|MIN_WIDTH/.test(f.id) && ids[0]) {
      const a = room(ids[0]); if (!a) continue;
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: f.reason || `«${a.r.name}» دون الحد.`, specs: [{ op: 'enlarge', target: a.r.id, gain: 2, title: `وسّع «${a.r.name}» 2 م²` }], repairable: true, needs: null });
    } else {
      out.push({ id: f.id, severity: f.severity, problem: f.title, cause: f.reason || null, specs: [], repairable: false, needs: 'لا إصلاح موضعي آلي لهذا البند بعد.' });
    }
  }
  return { v: DIAGNOSE_VERSION, items: out, counts: { total: out.length, repairable: out.filter(x => x.repairable).length } };
}

/**
 * حلقة تصحيح ذاتي محدودة: تجرب مقترحات التشخيص واحدًا واحدًا على نسخ معزولة (runScenario: المدقق، بوابة الإلزامي، الميزان)،
 * وتقبل المرشح فقط إن عالج مشكلة دون أي ضرر ولم تنخفض درجة الميزان. units = حد المحاولات. لا يعتمد شيئًا: يعيد أفضل سيناريو للعميل.
 */
export function selfCorrect(session, { units = 8, rates = {}, reviewCtx = {} } = {}) {
  const doc = parseDoc(session.designs[session.current].doc), dx = diagnose(doc, { reviewCtx }), trace = [];
  let used = 0, best = null;
  for (const item of dx.items) for (const spec of item.specs) {
    if (used >= units) break; used++;
    const sc = runScenario(session, spec, { rates, reviewCtx });
    const fixed = sc.review?.fixed?.length || 0, harmed = sc.review?.harmed?.length || 0, dScore = (sc.score?.after ?? -1) - (sc.score?.before ?? 0);
    const gBlock = sc.guardian?.verdict === 'BLOCK';
    const ok = sc.status === 'ready' && fixed > 0 && harmed === 0 && dScore >= 0 && !gBlock;
    trace.push({ problem: item.problem, spec, status: sc.status, fixed, harmed, dScore, accepted: ok, reason: ok ? 'تحسّن بلا ضرر' : sc.status !== 'ready' ? (sc.reason || sc.status) : gBlock ? 'أضعف علاقة معمارية: ' + [...sc.guardian.regressed, ...sc.guardian.lost].slice(0, 2).map(r => r.label).join('، ') : harmed ? 'أضرّ ببنود أخرى' : fixed === 0 ? 'لم يعالج شيئًا' : 'خفض درجة الميزان' });
    if (ok && (!best || fixed - harmed > best.fixed - best.harmed || (fixed === best.fixed && dScore > best.dScore))) best = { sc, fixed, harmed, dScore };
  }
  return { diagnosis: dx, trace, used, stop: used >= units ? 'WORK_BUDGET' : 'COMPLETE', best: best?.sc || null, engineeringApproval: false };
}

export default { DIAGNOSE_VERSION, diagnose, selfCorrect };
