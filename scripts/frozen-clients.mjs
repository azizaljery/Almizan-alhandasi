// المجموعة المجمّدة (تحديث 2026-12-08 §6): ملخصات عملاء لم تُستخدم في ضبط المحركات. تُجمَّد مع بصمات المحركات قبل القياس.
// الاستعمال: node scripts/frozen-clients.mjs --freeze | --measure [--out docs/frozen-clients]
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { execSync } from 'node:child_process'; import { pathToFileURL } from 'node:url';
const arg = k => process.argv.includes(k), val = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(val('--out', 'docs/frozen-clients')); fs.mkdirSync(OUT, { recursive: true });
const imp = p => import(pathToFileURL(path.resolve(p)).href);
const L = (width, length, floors, e = 's', extra = {}) => ({ width, length, floors, streets: [e], entries: [e], ...extra });
export const CASES = [
  { id: 'C01', land: L(20, 25, 2), text: 'عائلة من ستة أفراد، أبغى أربع غرف نوم ومجلس رجال ومجلس نساء ومطبخ ومقلط' },
  { id: 'C02', land: L(15, 30, 2), text: 'عندنا ضيوف كثير كل أسبوع، ابغى مجلس رجال كبير بمدخل مستقل ودورة مياه للضيوف وثلاث غرف نوم' },
  { id: 'C03', land: L(25, 30, 2, 'n'), text: 'والدتي تسكن معنا وعندي ثلاثة عيال صغار، ابي غرفة للوالدة في الدور الأرضي وصالة عائلية' },
  { id: 'C04', land: L(12.5, 25, 2), text: 'اسرة صغيرة، غرفتين نوم ومجلس واحد ومطبخ مفتوح على الصالة' },
  { id: 'C05', land: L(30, 30, 2, 'e'), text: 'أبغى مسبح وحديقة كبيرة ومجلسين وخمس غرف نوم وغرفة سائق وغرفة خادمة' },
  { id: 'C06', land: L(20, 20, 1), text: 'بيت دور واحد، ثلاث غرف نوم ومجلس رجال ومطبخ مغلق ومستودع' },
  { id: 'C07', land: L(18, 35, 2, 'w'), text: 'ابي مكتب بمدخل مستقل ومصلى قرب المجلس وأربع غرف نوم ومصعد' },
  { id: 'C08', land: L(22, 28, 2), text: 'عندنا مناسبات عائلية كبيرة، ابغى صالتين ومجلسين وصالة طعام واسعة وست غرف نوم' },
  { id: 'C09', land: L(16, 24, 2, 's'), text: 'ما ابي مجلس نساء، مجلس رجال بس ومقلط وثلاث غرف نوم وغرفة غسيل' },
  { id: 'C10', land: L(25, 40, 2, 'n'), text: 'اسرة كبيرة سبعة أفراد والداي معنا، ابغى خمس غرف نوم ومجلسين ومطبخين وغرفة خادمة' },
  { id: 'C11', land: L(14, 28, 1), text: 'زوجين بدون عيال، غرفتين نوم ومكتب ومجلس ومطبخ مفتوح' },
  { id: 'C12', land: L(24, 24, 2, 'e'), text: 'ابغى بيت فيه فناء داخلي وأربع غرف نوم ومجلس رجال ومجلس نساء ومطبخ وصالة وحديقة' },
];
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 16);
const ENGINES = ['dist/villa-layout.mjs', 'dist/home-flow.mjs', 'dist/aziz-regenerate.mjs', 'dist/rules.mjs', 'dist/shara/brief-engine.mjs', 'dist/ground-party.mjs', 'dist/draw/digest.mjs', 'dist/fit-ladder.mjs'];
const stamp = () => ({ commit: execSync('git rev-parse HEAD').toString().trim(), engines: Object.fromEntries(ENGINES.map(f => [f, sha(f)])) });
if (import.meta.url === pathToFileURL(process.argv[1]).href && arg("--freeze")) { const f = path.join(OUT, 'frozen.json'); if (fs.existsSync(f)) { console.error('المجموعة مجمّدة مسبقًا: لا إعادة تجميد.'); process.exit(2); } fs.writeFileSync(f, JSON.stringify({ frozenAt: new Date().toISOString(), ...stamp(), cases: CASES }, null, 1)); console.log('frozen', CASES.length); }
if (import.meta.url === pathToFileURL(process.argv[1]).href && arg("--measure")) {
  const frozen = JSON.parse(fs.readFileSync(path.join(OUT, 'frozen.json'), 'utf8')), now = stamp();
  const { reviewDesign } = await imp('dist/design-review.mjs'), { diagnose } = await imp('dist/aziz-diagnose.mjs'), { regenerate } = await imp('dist/aziz-regenerate.mjs'), { generateVillaDesigns, visualSig, visualSim } = await imp('dist/villa-layout.mjs'), { serialize } = await imp('dist/draw/doc.mjs'), { buildBrief } = await imp('dist/shara/brief-engine.mjs'), { generateInitialDesign } = await imp('dist/home-flow.mjs'), { verifyRequest } = await imp('dist/rules.mjs'), { createSession, currentDoc } = await imp('dist/design-session.mjs');
  const rows = [];
  for (const c of frozen.cases) {
    const row = { id: c.id, text: c.text, land: `${c.land.width}×${c.land.length} م، ${c.land.floors} دور، مدخل ${c.land.entries[0]}` };
    try {
      const b = buildBrief(c.text, { land: c.land });
      const r = await generateInitialDesign({ land: c.land, rooms: [], discovery: b.discovery, idea: c.text, counts: b.counts, requirements: b.requirements });
      const s = createSession({ land: c.land, counts: b.counts, requirements: b.requirements, discovery: b.discovery, idea: c.text, result: r });
      const items = verifyRequest(currentDoc(s), b.requirements, { entry: c.land.entries[0] });
      row.items = items.map(x => ({ text: x.text, ok: x.ok, why: x.why })); row.designs = s.designs.length; row.requested = items.length; row.met = items.filter(x => x.ok).length; row.unmet = items.filter(x => !x.ok).map(x => x.text);
      const doc0 = currentDoc(s), warn = reviewDesign(doc0).findings.filter(x => x.state === 'violated' && x.severity !== 'info');
      row.reviewWarnings = warn.map(x => ({ id: x.id.replace(/:[rL]\d+$/, ''), title: x.title || '', severity: x.severity }));
      const dx = diagnose(doc0).items; row.diagnose = dx.map(x => x.id);
      const targets = [...(dx.some(x => /daily:food/.test(x.id)) ? ['majlis-service'] : []), ...(dx.some(x => /NO_WINDOW/.test(x.id)) ? ['living-daylight'] : [])];
      if (targets.length) { const sx = { input: { land: c.land, counts: b.counts, requirements: b.requirements }, designs: s.designs.map(d => ({ doc: d.doc })), current: 0, locks: [] }; const ui = regenerate(sx, { targets, keep: 3, rounds: 2, maxCandidates: 8, repairUnits: 2 }); row.regeneration = { targets, tried: ui.tried, compliant: ui.alternatives.length, needsApproval: ui.needsApproval.length, top: ui.infeasible?.top?.slice(0, 3) || [] }; } else row.regeneration = { targets: [], note: 'لا مانع مشخّص يستدعي إعادة التوليد' };
      const alts = generateVillaDesigns({ land: c.land, counts: b.counts, requirements: b.requirements, keep: 4 }).designs, sigs = alts.map(d => visualSig(d.doc)); let mx = 0, sm = 0, n = 0;
      for (let i = 0; i < sigs.length; i++) for (let j = i + 1; j < sigs.length; j++) { const v = visualSim(sigs[i], sigs[j]); mx = Math.max(mx, v); sm += v; n++; }
      row.diversity = { alternatives: alts.length, modes: alts.map(d => d.mode), maxPairSim: +mx.toFixed(3), meanPairSim: n ? +(sm / n).toFixed(3) : null };
      row.notes = (r.notes || []).length; row.gate = r.gate ? { passed: r.gate.passed, limit: r.gate.limit } : null;
    } catch (e) { row.error = String(e.message || e).slice(0, 200); }
    rows.push(row);
  }
  const drift = Object.keys(now.engines).filter(k => now.engines[k] !== frozen.engines[k]);
  const rep = { measuredAt: new Date().toISOString(), frozenCommit: frozen.commit, atCommit: now.commit, enginesChangedSinceFreeze: drift, rows };
  fs.writeFileSync(path.join(OUT, `measure-${now.commit.slice(0, 8)}.json`), JSON.stringify(rep, null, 1));
  console.log(JSON.stringify({ drift, rows: rows.map(r => ({ id: r.id, designs: r.designs, met: `${r.met}/${r.requested}`, unmet: r.unmet?.length, err: r.error })) }, null, 1));
}
