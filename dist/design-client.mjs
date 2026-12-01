// واجهة عامل التوليد من الصفحات: run(op, args) ينفّذ في Web Worker (design-worker.mjs) فلا تتجمّد الواجهة،
// وإن لم يتوفر العامل (متصفح قديم، أو تعذّر تحميله) يُنفَّذ في الخيط الرئيسي بالدوال نفسها — النتيجة واحدة.
let worker = null, dead = false, seq = 0;
const waiting = new Map();

function failAll(reason) { for (const w of waiting.values()) w.fallback(reason); waiting.clear(); }
function boot() {
  if (worker || dead) return worker;
  try {
    if (typeof Worker !== 'function') throw Error('no Worker');
    worker = new Worker(new URL('./design-worker.mjs', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ev => {
      const w = waiting.get(ev.data?.id); if (!w) return; waiting.delete(ev.data.id);
      if (ev.data.ok) w.resolve(ev.data.result);
      else { const e = Error(ev.data.error?.message || 'خطأ غير معروف'); if (ev.data.error?.code) e.code = ev.data.error.code; if (ev.data.error?.unclear) e.unclear = ev.data.error.unclear; if (Array.isArray(ev.data.error?.v3Findings)) e.v3Findings = ev.data.error.v3Findings; if (ev.data.error?.spatial) e.spatial = ev.data.error.spatial; if (ev.data.error?.proposal) e.proposal = ev.data.error.proposal; w.reject(e); }
    });
    // تعذّر تحميل العامل أو تعطّل: ما كان ينتظر يُنفَّذ في الخيط الرئيسي، وما بعده كذلك
    const down = () => { dead = true; try { worker?.terminate(); } catch { /* انتهى */ } worker = null; failAll('worker-error'); };
    worker.addEventListener('error', down); worker.addEventListener('messageerror', down);
  } catch { dead = true; worker = null; }
  return worker;
}

let local = null, localRunning = 0;
async function runLocal(op, args) {
  const counted = op !== 'extend'; // الإكمال في الخلفية لا يُعدّ انشغالًا يمنع طلب العميل
  if (counted) localRunning++;
  try {
    local ||= import('./design-worker.mjs');
    const { OPS, plain } = await local;
    await new Promise(r => setTimeout(r, 30)); // يُرسم مؤشر الانتظار قبل أن ينشغل الخيط
    return plain(await OPS[op](args || {}));
  } finally { if (counted) localRunning--; }
}
/** هل يوجد توليد جارٍ الآن؟ (لا يُبدأ طلب ثانٍ يعدّل الجلسة نفسها قبل انتهاء الأول) */
export const pending = () => [...waiting.values()].filter(w => w.op !== 'ping' && w.op !== 'extend').length + localRunning > 0;

/** هل يعمل التوليد خارج الخيط الرئيسي الآن؟ (للاختبارات والقياس) */
export const offMainThread = () => !!worker && !dead;
/** تحميل العامل ووحدات المولّد مسبقًا (والمتصفح خامل) حتى لا ينتظرها أول طلب. */
export function warm() { if (boot()) run('ping').catch(() => {}); }
/** Cancellation is real: a running worker cannot be interrupted from inside, so it is terminated and a fresh one is
 *  started. Other queued jobs are pure calls (same inputs, same outputs) and are re-posted; the caller's saved session
 *  is never touched by a cancelled job because its result is discarded. Without a Worker the synchronous fallback
 *  cannot be preempted: it is only prevented from starting and its late result is ignored (cancellable() reports it). */
export const cancelError = (code, message) => Object.assign(Error(message), { name: 'AbortError', code });
export const cancellable = () => !!worker && !dead;
function restartWorker() {
  const queued = [...waiting.entries()];
  try { worker?.terminate(); } catch { /* already gone */ }
  worker = null; waiting.clear();
  const next = boot();
  for (const [id, job] of queued) {
    waiting.set(id, job);
    if (!next) { waiting.delete(id); job.fallback('worker-restart'); continue; }
    try { next.postMessage({ id, op: job.op, args: job.args }); } catch { waiting.delete(id); job.fallback('worker-restart'); }
  }
}
export function run(op, args, { signal, timeoutMs } = {}) {
  if (timeoutMs != null && !(Number.isFinite(timeoutMs) && timeoutMs > 0)) return Promise.reject(Error('INVALID_GENERATION_DEADLINE'));
  if (signal?.aborted) return Promise.reject(cancelError('GENERATION_CANCELLED', 'أُلغي التوليد قبل أن يبدأ.'));
  return new Promise((resolve, reject) => {
    let settled = false, timer = null, id = null;
    const finish = (fn, value) => { if (settled) return false; settled = true; clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); fn(value); return true; };
    const stop = error => {
      if (settled) return;
      const hosted = id != null && waiting.has(id);
      if (hosted) { waiting.delete(id); restartWorker(); }   // the busy worker is the only way to stop the search
      finish(reject, error);
    };
    const onAbort = () => stop(cancelError('GENERATION_CANCELLED', 'أُلغي التوليد بطلبك؛ لم يتغيّر شيء من مشروعك.'));
    signal?.addEventListener?.('abort', onAbort, { once: true });
    if (timeoutMs != null) timer = setTimeout(() => stop(cancelError('GENERATION_TIMEOUT', 'انتهت مهلة التوليد المحددة؛ هذا لا يثبت استحالة التصميم.')), timeoutMs);
    const ok = v => finish(resolve, v), bad = e => finish(reject, e);
    const w = boot();
    if (!w) { runLocal(op, args).then(ok, bad); return; }
    id = ++seq;
    waiting.set(id, { op, args, resolve: ok, reject: bad, fallback: () => runLocal(op, args).then(ok, bad) });
    try { w.postMessage({ id, op, args }); } catch { waiting.delete(id); runLocal(op, args).then(ok, bad); }
  });
}
export const generateInWorker = (input, sessionArgs, options) => run('generate', { input, sessionArgs }, options);
export const redesignInWorker = (session, ask, options) => run('redesign', { session, ask }, options);
export const fixInWorker = (session, id, options) => run('fix', { session, id }, options);
export const extendInWorker = (session, target, relaxed = false) => run('extend', { session, target, relaxed });
export const refineInWorker = (session, index, options) => run('refine', { session, index }, options);
export const mergeInWorker = (session, a, b, options) => run('merge', { session, a, b }, options);
export const diagnoseInWorker = (input, options) => run('diagnose', { input }, options);

/**
 * مؤشر انتظار صادق: نص الحالة + الثواني المنقضية فعلًا (لا نسبة مخترعة)، يتحدث كل ثانية ما دام العمل جاريًا.
 * يعيد دالة الإيقاف.
 */
export function ticking(node, text, { every = 1000 } = {}) {
  if (!node) return () => {};
  const t0 = Date.now(); node.dataset.busy = '1';
  const paint = () => { const s = Math.round((Date.now() - t0) / 1000); node.textContent = text + (s >= 2 ? ` (${s} ث)` : ''); };
  paint(); const h = setInterval(paint, every);
  return () => { clearInterval(h); delete node.dataset.busy; };
}
export default { run, warm, ticking, offMainThread, pending, cancellable, cancelError };
