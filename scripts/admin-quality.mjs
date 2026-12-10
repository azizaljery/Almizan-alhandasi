// لقطة «التطوير والجودة» للإدارة (قراءة فقط) تُبنى وقت البناء من ملفات المستودع نفسه.
// القاعدة: لا رقم بلا مصدر. كل قيمة تحمل مسار ملفها وتاريخ إيداعه وإيداعه؛ وما لا ملف له يُعلن «غير موجود» ولا يُقدَّر.
// لا تقرأ أسرارًا ولا شبكة ولا D1. تُكتب إلى dist/client/admin/quality.json، والوركر يمنع وصول العموم إليها
// (المسار /admin/* يمر بالوركر أولًا ويرجع 404)، وتُقرأ فقط عبر /api/admin/quality بجلسة المالك.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ACCEPT = 'orient-acceptance/1';
const git = (root, args) => { try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const sha16 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const walk = (dir, out = []) => { let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; } for (const e of list) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, out); else out.push(p); } return out; };

/** مصدر الملف: مساره النسبي، وآخر إيداع غيّره وتاريخه (من git). */
function sourceOf(root, abs) {
  const rel = path.relative(root, abs).split(path.sep).join('/');
  const [commit = '', at = ''] = git(root, ['log', '-1', '--format=%H%n%cI', '--', rel]).split('\n');
  return { path: rel, commit: commit ? commit.slice(0, 8) : null, committedAt: at || null };
}

// مستخرجات الأدلة المعروفة: كل واحد يقرأ ملفًا محددًا ويعيد أرقامه كما هي، بلا حساب جديد.
const EXTRACTORS = [
  { id: 'regeneration', label: 'إعادة التوليد (5 أراضٍ × 3 بدائل)', file: 'docs/master-intelligence/evidence/regeneration/summary.json',
    pick: d => d?.totals && [
      ['حالات فيها مشكلة إضاءة الصالة', d.totals.living], ['حالات فيها مشكلة خدمة المجلس', d.totals.food],
      ['بدائل متوافقة من إعادة التوليد', d.totals.regenAlternatives], ['بدائل تحتاج موافقة', d.totals.regenApproval]] },
  { id: 'self-correct', label: 'التصحيح الذاتي', file: 'docs/master-intelligence/evidence/self-correct/summary.json',
    pick: d => d?.tally && [['تصاميم مفحوصة', d.tally.designs], ['تصاميم تحسّنت', d.tally.improved],
      ...Object.entries(d.tally.notRepairable || {}).map(([k, v]) => [`لم يُصلَح: ${k}`, v])] },
  { id: 'ground-party', label: 'بوابة البدائل (الجدار المشترك)', file: 'docs/master-intelligence/evidence/ground-party/summary.json',
    pick: d => d?.gate && [['بدائل اجتازت', d.gate.passed], ['المطلوب', d.gate.limit]] },
];

/** آخر قياس للمجموعة المجمّدة إن وُجد (docs/frozen-clients/measure-*.json). */
function frozenSet(root) {
  const dir = path.join(root, 'docs/frozen-clients');
  const files = walk(dir).filter(f => /measure-.*\.json$/.test(f)).map(f => ({ f, d: readJson(f) })).filter(x => Array.isArray(x.d?.rows));
  if (!files.length) return null;
  files.sort((a, b) => String(b.d.measuredAt).localeCompare(String(a.d.measuredAt)));
  const { f, d } = files[0], rows = d.rows.filter(r => !r.error);
  const sum = k => rows.reduce((s, r) => s + (Number.isFinite(r[k]) ? r[k] : 0), 0);
  const values = [['حالات مقيسة', d.rows.length], ['حالات فيها خطأ توليد', d.rows.length - rows.length], ['طلبات منفذة', sum('met')], ['طلبات مقيسة', sum('requested')]];
  if (rows.some(r => Array.isArray(r.reviewWarnings))) values.push(['تصاميم أولى بلا تحذير مراجعة', rows.filter(r => r.reviewWarnings && !r.reviewWarnings.length).length]);
  if (rows.some(r => r.regeneration)) values.push(['بدائل متوافقة من إعادة التوليد', rows.reduce((s, r) => s + (r.regeneration?.compliant || 0), 0)]);
  return { id: 'frozen-set', label: 'المجموعة المجمّدة (أول تصميم لكل حالة)', ...sourceOf(root, f), measuredAt: d.measuredAt || null, values };
}

/** آخر تشغيل قبول كامل موثّق (schema orient-acceptance/1). */
function lastAcceptance(root, commit) {
  const runs = walk(path.join(root, 'docs')).filter(f => f.endsWith('.json')).map(f => ({ f, d: readJson(f) }))
    .filter(x => x.d?.schema === ACCEPT && x.d.counts && x.d.finishedAt);
  if (!runs.length) return { runs: 0, last: null };
  runs.sort((a, b) => String(b.d.finishedAt).localeCompare(String(a.d.finishedAt)));
  const { f, d } = runs[0], head = d.sourceAfter?.head || null;
  return { runs: runs.length, last: { ...sourceOf(root, f), finishedAt: d.finishedAt, counts: d.counts, suitePassed: d.suitePassed === true, sourceCommit: head ? head.slice(0, 8) : null, forThisBuild: !!head && head === commit } };
}

/** البنود المفتوحة المعلنة في الاختبارات (todo). */
function declaredTodos(root) {
  const out = [];
  for (const f of walk(path.join(root, 'tests')).filter(f => f.endsWith('.test.mjs'))) {
    const t = fs.readFileSync(f, 'utf8');
    for (const m of t.matchAll(/todo:\s*(['"`])((?:(?!\1).){1,600})\1/g)) out.push({ text: m[2].slice(0, 200), ...sourceOf(root, f) });
  }
  return out;
}

export async function qualitySnapshot({ root = '.', now = new Date(), env = process.env } = {}) {
  root = path.resolve(root);
  const commit = git(root, ['rev-parse', 'HEAD']) || null;
  const ci = env.GITHUB_ACTIONS === 'true' && env.GITHUB_RUN_ID
    ? { run: `${env.GITHUB_SERVER_URL || 'https://github.com'}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`, workflow: env.GITHUB_WORKFLOW || null, ref: env.GITHUB_REF_NAME || null }
    : null;
  const scoreFile = path.join(root, 'dist/plan-score.mjs');
  const { SCORE_WEIGHTS, SCORE_LABELS } = await import(pathToFileURL(scoreFile).href);
  const tests = walk(path.join(root, 'tests')).filter(f => f.endsWith('.test.mjs')).length;
  const evidence = EXTRACTORS.map(x => {
    const abs = path.join(root, x.file); if (!fs.existsSync(abs)) return { id: x.id, label: x.label, path: x.file, absent: true };
    const d = readJson(abs), values = x.pick(d);
    return values ? { id: x.id, label: x.label, ...sourceOf(root, abs), generatedAt: d.generatedAt || null, values: values.filter(([, v]) => Number.isFinite(v)) } : { id: x.id, label: x.label, path: x.file, unreadable: true };
  });
  const frozen = frozenSet(root); if (frozen) evidence.unshift(frozen);
  const capFile = path.join(root, 'docs/capabilities.json'), caps = fs.existsSync(capFile) ? readJson(capFile) : null;
  return {
    schema: 'mizan-admin-quality/1',
    build: { commit, builtAt: now.toISOString(), ci, gate: ci ? 'سير النشر يشغّل npm test قبل النشر؛ وجود هذا البناء منشورًا يعني نجاحها في هذا التشغيل.' : null },
    score: { weights: Object.entries(SCORE_WEIGHTS).map(([id, w]) => ({ id, label: SCORE_LABELS[id] || id, weight: w })), total: Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0), fingerprint: sha16(scoreFile), source: 'dist/plan-score.mjs' },
    tests: { files: tests, todos: declaredTodos(root) },
    acceptance: lastAcceptance(root, commit),
    evidence,
    capabilities: caps ? { available: true, ...sourceOf(root, capFile), data: caps } : { available: false, note: 'لا يوجد سجل للمراحل والقدرات في المستودع (docs/capabilities.json).' },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const snap = await qualitySnapshot();
  const out = process.argv[2]; if (out) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(snap)); }
  else console.log(JSON.stringify(snap, null, 1));
}
