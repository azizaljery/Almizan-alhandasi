// استيراد مخطط قائم (DXF من أي برنامج رسم، أو خطوط PDF متجهي) وتحويله إلى هندسة قابلة للتحرير في المرسم (mizan-draw/1).
// الطريقة: خطوط ← أزواج متوازية متقاربة (وجها جدار) ← جدار بمحور وسماكة؛ النصوص التي تحمل أسماء غرف ← تسميات.
// تحويل أولي يُعرض تقريره بصدق: ما فُهم جدارًا، وما بقي خطوطًا لم تُفهم، والوحدة المفترضة. لا يُخترع شيء غير مرسوم.
// الصورة النقطية (JPG/PNG/PDF ممسوح) لا تُحوَّل هنا: تحتاج تعرّفًا على الصورة لم يُبنَ بعد.
import { createDoc, applyCommandInPlace } from './doc.mjs';
import { analyzeDoc } from './digest.mjs';

export const IMPORT_VERSION = 'plan-import/1';
export const IMPORT_LIMITS = Object.freeze({ minT: .07, maxT: .5, minLen: .2, angleDeg: 2, overlap: .5, snap: .12, maxSegments: 20000 });

// ------------------------------------------------------------------------------------------ قراءة DXF
const UNITS = { 1: .0254, 2: .3048, 4: .001, 5: .01, 6: 1 }; // $INSUNITS → متر
/** يقرأ ملف DXF نصيًا: الخطوط (LINE، LWPOLYLINE، POLYLINE/VERTEX) والنصوص (TEXT، MTEXT) ووحدة الرسم. الكتل (INSERT) غير مفكوكة وتُعدّ. */
export function readDxf(text) {
  const lines = String(text).split(/\r?\n/), pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([parseInt(lines[i], 10), lines[i + 1].trim()]);
  let units = null; const segs = [], texts = [], blocks = []; let inserts = 0, section = null;
  for (let i = 0; i < pairs.length; i++) if (pairs[i][0] === 9 && pairs[i][1] === '$INSUNITS') { const v = pairs[i + 1]; if (v && v[0] === 70) units = UNITS[+v[1]] ?? null; }
  // تقطيع الكيانات داخل ENTITIES
  let ent = null; const ents = [];
  for (let i = 0; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 0 && v === 'SECTION') { section = pairs[i + 1]?.[1]; continue; }
    if (c === 0 && v === 'ENDSEC') { if (ent) ents.push(ent); ent = null; section = null; continue; }
    if (section !== 'ENTITIES') continue;
    if (c === 0) { if (ent) ents.push(ent); ent = { type: v, g: [] }; continue; }
    if (ent) ent.g.push([c, v]);
  }
  const get = (e, c) => { const x = e.g.find(p => p[0] === c); return x ? x[1] : null; };
  let poly = null;
  const flushPoly = () => { if (poly && poly.pts.length > 1) for (let k = 0; k < poly.pts.length - (poly.closed ? 0 : 1); k++) segs.push({ a: poly.pts[k], b: poly.pts[(k + 1) % poly.pts.length], layer: poly.layer }); poly = null; };
  for (const e of ents) {
    const layer = get(e, 8) || '0';
    if (e.type === 'LINE') segs.push({ a: { x: +get(e, 10), y: +get(e, 20) }, b: { x: +get(e, 11), y: +get(e, 21) }, layer });
    else if (e.type === 'LWPOLYLINE') {
      const pts = []; let cur = null;
      for (const [c, v] of e.g) { if (c === 10) { cur = { x: +v, y: 0 }; pts.push(cur); } else if (c === 20 && cur) cur.y = +v; }
      const closed = (+get(e, 70) & 1) === 1;
      for (let k = 0; k < pts.length - (closed ? 0 : 1); k++) segs.push({ a: pts[k], b: pts[(k + 1) % pts.length], layer });
    } else if (e.type === 'POLYLINE') { flushPoly(); poly = { pts: [], closed: (+get(e, 70) & 1) === 1, layer }; }
    else if (e.type === 'VERTEX' && poly) poly.pts.push({ x: +get(e, 10), y: +get(e, 20) });
    else if (e.type === 'SEQEND') flushPoly();
    else if (e.type === 'TEXT' || e.type === 'MTEXT') { const t = (e.g.filter(p => p[0] === 1 || p[0] === 3).map(p => p[1]).join('') || '').replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\P/g, ' ').replace(/\{\\[^;]*;|\}/g, '').trim(); if (t) texts.push({ p: { x: +get(e, 10), y: +get(e, 20) }, text: t }); }
    else if (e.type === 'INSERT') { inserts++; blocks.push({ p: { x: +get(e, 10), y: +get(e, 20) }, name: get(e, 2) || '', layer }); }
  }
  flushPoly();
  return { segments: segs.filter(s => [s.a.x, s.a.y, s.b.x, s.b.y].every(Number.isFinite)), texts, units, inserts, blocks };
}

// ------------------------------------------------------------------------------------------ خطوط ← جدران
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y }), len = v => Math.hypot(v.x, v.y);
/** يحدد معامل التحويل إلى متر: من وحدة الملف، أو من عرض معروف يدخله العميل، أو تخمين من حجم الرسم (يُعلن). */
export function scaleOf({ segments, units }, { knownWidthM = null } = {}) {
  const xs = segments.flatMap(s => [s.a.x, s.b.x]), w = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  if (knownWidthM > 0 && w > 0) return { k: knownWidthM / w, basis: `من العرض الذي أدخلته (${knownWidthM} م)` };
  if (units) return { k: units, basis: 'من وحدة الملف' };
  if (w > 2000) return { k: .001, basis: 'تخمين: مليمتر (الرسم كبير)؛ راجع الأبعاد' };
  if (w > 200) return { k: .01, basis: 'تخمين: سنتيمتر؛ راجع الأبعاد' };
  return { k: 1, basis: 'تخمين: متر؛ راجع الأبعاد' };
}

/** يزاوج الخطوط المتوازية المتقاربة إلى جدران. يعيد { walls:[{a,b,t}], unpaired, mode }. */
export function segmentsToWalls(segments, L = IMPORT_LIMITS) {
  const S = segments.map(s => { const d = sub(s.b, s.a), l = len(d); return { ...s, l, u: { x: d.x / (l || 1), y: d.y / (l || 1) } }; }).filter(s => s.l >= L.minLen).slice(0, L.maxSegments);
  const used = new Set(), walls = [], cos = Math.cos(L.angleDeg * Math.PI / 180);
  const order = S.map((s, i) => i).sort((i, j) => S[j].l - S[i].l);
  for (const i of order) {
    if (used.has(i)) continue; const A = S[i]; let best = null;
    for (let j = 0; j < S.length; j++) {
      if (j === i || used.has(j)) continue; const B = S[j];
      if (Math.abs(A.u.x * B.u.x + A.u.y * B.u.y) < cos) continue;
      const n = { x: -A.u.y, y: A.u.x }, dist = Math.abs((B.a.x - A.a.x) * n.x + (B.a.y - A.a.y) * n.y);
      if (dist < L.minT || dist > L.maxT) continue;
      const p = q => (q.x - A.a.x) * A.u.x + (q.y - A.a.y) * A.u.y;
      const lo = Math.max(0, Math.min(p(B.a), p(B.b))), hi = Math.min(A.l, Math.max(p(B.a), p(B.b))), ov = hi - lo;
      if (ov < L.overlap * Math.min(A.l, B.l)) continue;
      const score = ov - dist; if (!best || score > best.score) best = { j, dist, lo, hi, score, n, sign: Math.sign((B.a.x - A.a.x) * n.x + (B.a.y - A.a.y) * n.y) || 1 };
    }
    if (!best) continue;
    used.add(i); used.add(best.j);
    const off = { x: best.n.x * best.sign * best.dist / 2, y: best.n.y * best.sign * best.dist / 2 };
    walls.push({ a: { x: A.a.x + A.u.x * best.lo + off.x, y: A.a.y + A.u.y * best.lo + off.y }, b: { x: A.a.x + A.u.x * best.hi + off.x, y: A.a.y + A.u.y * best.hi + off.y }, t: Math.round(best.dist * 100) / 100 });
  }
  const unpaired = S.filter((s, i) => !used.has(i));
  // رسم بخط واحد للجدار (بلا وجهين): الخطوط نفسها محاور جدران بسماكة افتراضية معلنة
  if (walls.length < .2 * S.length / 2 && S.length >= 4) return { walls: S.map(s => ({ a: s.a, b: s.b, t: .2 })), unpaired: [], mode: 'single-line' };
  return { walls, unpaired, mode: 'double-line' };
}

/** يلحم الأطراف: كل طرف قريب من محور جدار غير موازٍ يُنقل إلى نقطة تقاطع المحورين (زاوية L أو التقاء T)، بلا متوسطات تقديرية. */
export function snapWalls(walls, tol = IMPORT_LIMITS.snap) {
  const W = walls.map(w => ({ ...w, a: { ...w.a }, b: { ...w.b } }));
  const dir = w => { const d = sub(w.b, w.a), l = len(d); return { x: d.x / (l || 1), y: d.y / (l || 1), l }; };
  const cross = (u, v) => u.x * v.y - u.y * v.x;
  for (const w of W) for (const end of ['a', 'b']) {
    const p = w[end], u = dir(w); let best = null;
    for (const o of W) {
      if (o === w) continue; const v = dir(o), den = cross(u, v); if (Math.abs(den) < .2) continue;
      const q = sub(o.a, w.a), t = cross(q, v) / den, X = { x: w.a.x + u.x * t, y: w.a.y + u.y * t };
      const along = (X.x - o.a.x) * v.x + (X.y - o.a.y) * v.y, reach = w.t / 2 + o.t / 2 + tol;
      if (along < -reach || along > v.l + reach) continue;
      const d = len(sub(p, X)); if (d <= reach && (!best || d < best.d)) best = { d, X, o, along, v };
    }
    if (best) { w[end] = best.X; const o = best.o; // الطرف المقابل للجدار الآخر يُمد إلى الزاوية إن كان قريبًا
      for (const e2 of ['a', 'b']) if (len(sub(o[e2], best.X)) <= o.t / 2 + w.t / 2 + tol) o[e2] = { ...best.X }; }
  }
  return W.filter(w => len(sub(w.b, w.a)) >= .05);
}

/** الجدار شبه الأفقي/الرأسي (ميل ≤ 2°) يُعدَّل أفقيًا/رأسيًا تمامًا حول منتصفه (أطراف مشطوفة في الرسم الأصلي تميل المحور). */
export function orthogonalize(walls, deg = 2) {
  const k = Math.tan(deg * Math.PI / 180);
  return walls.map(w => { const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y;
    if (Math.abs(dy) <= Math.abs(dx) * k) { const y = (w.a.y + w.b.y) / 2; return { ...w, a: { x: w.a.x, y }, b: { x: w.b.x, y } }; }
    if (Math.abs(dx) <= Math.abs(dy) * k) { const x = (w.a.x + w.b.x) / 2; return { ...w, a: { x, y: w.a.y }, b: { x, y: w.b.y } }; }
    return w; });
}

/** يدمج الجدران المتتالية على خط واحد وبالسماكة نفسها (قطع جدار واحد مرسوم على أجزاء). */
export function mergeCollinear(walls, tol = .02, maxGap = 0) {
  const W = walls.map(w => ({ ...w })); let changed = true;
  while (changed) { changed = false;
    outer: for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) {
      const A = W[i], B = W[j]; if (Math.abs(A.t - B.t) > .02) continue;
      const d = sub(A.b, A.a), l = len(d); if (l < 1e-6) continue; const u = { x: d.x / l, y: d.y / l }, n = { x: -u.y, y: u.x };
      const off = q => Math.abs((q.x - A.a.x) * n.x + (q.y - A.a.y) * n.y); if (off(B.a) > tol || off(B.b) > tol) continue;
      const p = q => (q.x - A.a.x) * u.x + (q.y - A.a.y) * u.y, pb = [p(B.a), p(B.b)];
      // فجوة بين قطعتين على خط واحد بعرض فتحة (باب/نافذة) تُجسَر وتُسجَّل فتحة؛ الأبعد من ذلك جداران منفصلان
      const gapLo = Math.max(...pb) < 0 ? Math.max(...pb) : l, gapHi = Math.max(...pb) < 0 ? 0 : Math.min(...pb), gap = gapHi - gapLo;
      if (gap > maxGap) continue;
      const lo = Math.min(0, ...pb), hi = Math.max(l, ...pb);
      const shift = q => q - lo, gaps = [...(A.gaps || []).map(g => ({ ...g, at: shift(g.at) })), ...(B.gaps || []).map(g => ({ ...g, at: shift(g.at + (Math.min(...pb) - (B.a && p(B.a) <= p(B.b) ? 0 : 0))) }))];
      if (gap > .5) gaps.push({ at: shift((gapLo + gapHi) / 2), w: Math.round(gap * 100) / 100, a: { x: A.a.x + u.x * gapLo, y: A.a.y + u.y * gapLo }, b: { x: A.a.x + u.x * gapHi, y: A.a.y + u.y * gapHi } });
      W[i] = { a: { x: A.a.x + u.x * lo, y: A.a.y + u.y * lo }, b: { x: A.a.x + u.x * hi, y: A.a.y + u.y * hi }, t: A.t, gaps }; W.splice(j, 1); changed = true; break outer;
    }
  }
  return W;
}

const ROOM_WORDS = [[/مجلس|majlis/i, 'majlis'], [/نوم|bed/i, 'bedroom'], [/ماستر|رئيسي|master/i, 'master'], [/مطبخ|kitchen/i, 'kitchen'], [/طعام|dining/i, 'dining'], [/صالة|معيشة|living|hall/i, 'living'], [/حمام|دورة|wc|toilet|bath/i, 'bath'], [/مدخل|entr/i, 'entrance'], [/درج|سلم|stair/i, 'stairs'], [/غسيل|laundry/i, 'laundry'], [/مستودع|مخزن|ملابس|خزانة|store|closet/i, 'storage'], [/ممر|corridor/i, 'corridor'], [/خادمة|maid/i, 'service']];
const roomTypeOf = t => (ROOM_WORDS.find(([re]) => re.test(t)) || [])[1] || null;

/** يبني مستند mizan-draw/1 من خطوط ونصوص. يعيد { doc, report }. */
export function linesToDoc({ segments, texts = [], units = null, inserts = 0, blocks = [] }, { title = 'مخطط مستورد', knownWidthM = null } = {}) {
  if (!segments.length) throw Object.assign(new Error('لا خطوط في الملف يمكن تحويلها إلى جدران.'), { code: 'NO_LINES' });
  const sc = scaleOf({ segments, units }, { knownWidthM }), xs = segments.flatMap(s => [s.a.x, s.b.x]), ys = segments.flatMap(s => [s.a.y, s.b.y]);
  let x0 = Math.min(...xs), y0 = Math.min(...ys); const P = p => ({ x: Math.round((p.x - x0) * sc.k * 1000) / 1000, y: Math.round((p.y - y0) * sc.k * 1000) / 1000 });
  // طبقات الجدران إن وُجدت (A-WALL، WALLS، جدار…) تُفضَّل؛ وإلا كل الخطوط عدا الأبعاد والشبكات والأثاث المعروفة
  const WALL = /wall|جدار|حائط|mur/i, NOISE = /dim|anno|grid|furn|text|hatch|area|glaz|door|window|tree|plant|أبعاد|أثاث|نص/i;
  const wallLayers = new Set(segments.map(s => s.layer).filter(l => WALL.test(l || '')));
  const picked = segments.filter(s => wallLayers.size ? wallLayers.has(s.layer) : !NOISE.test(s.layer || ''));
  const base = picked.length ? picked : segments;
  { const bx = base.flatMap(q => [q.a.x, q.b.x]), by = base.flatMap(q => [q.a.y, q.b.y]); x0 = Math.min(...bx); y0 = Math.min(...by); }
  const segM = base.map(s => ({ a: P(s.a), b: P(s.b), layer: s.layer }));
  const pw = segmentsToWalls(segM), walls = snapWalls(mergeCollinear(orthogonalize(pw.walls), .03, 3.2));
  const doc = createDoc({ title }), level = doc.levels[0].id; let made = 0, refused = 0;
  // نوع الفتحة المستنتجة من فجوة: خطوط طبقة الأبواب/النوافذ داخل الفجوة إن وُجدت، وإلا باب داخلي ونافذة في الجدار الخارجي (تقدير معلن)
  const DOOR = /door|باب/i, WIN = /glaz|window|نافذ|شباك/i, near = (seg, g) => [seg.a, seg.b].some(q => { const mx = (g.a.x + g.b.x) / 2, my = (g.a.y + g.b.y) / 2; return Math.hypot(q.x - mx, q.y - my) <= g.w / 2 + .6; });
  const others = segments.map(s => ({ a: P(s.a), b: P(s.b), layer: s.layer || '' }));
  const bx0 = Math.min(...segM.flatMap(s => [s.a.x, s.b.x])), bx1 = Math.max(...segM.flatMap(s => [s.a.x, s.b.x])), by0 = Math.min(...segM.flatMap(s => [s.a.y, s.b.y])), by1 = Math.max(...segM.flatMap(s => [s.a.y, s.b.y]));
  const onEdge = w => [w.a, w.b].every(q => Math.abs(q.x - bx0) < .4) || [w.a, w.b].every(q => Math.abs(q.x - bx1) < .4) || [w.a, w.b].every(q => Math.abs(q.y - by0) < .4) || [w.a, w.b].every(q => Math.abs(q.y - by1) < .4);
  let doors = 0, windows = 0, guessed = 0;
  for (const w of walls) {
    let id; try { id = applyCommandInPlace(doc, { type: 'add-wall', level, a: w.a, b: w.b, t: Math.min(.5, Math.max(.08, w.t)) }).ids[0]; made++; } catch { refused++; continue; }
    for (const g of w.gaps || []) {
      const lay = [...others.filter(o => near(o, g)).map(o => o.layer), ...blocks.map(k => ({ a: P(k.p), b: P(k.p), layer: `${k.layer} ${k.name}` })).filter(o => near(o, g)).map(o => o.layer)];
      let kind = lay.some(l => DOOR.test(l)) ? 'door' : lay.some(l => WIN.test(l)) ? 'window' : null;
      if (!kind) { kind = onEdge(w) ? 'window' : 'door'; guessed++; }
      const wl = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), mid = { x: (g.a.x + g.b.x) / 2, y: (g.a.y + g.b.y) / 2 }, at = ((mid.x - w.a.x) * (w.b.x - w.a.x) + (mid.y - w.a.y) * (w.b.y - w.a.y)) / (wl || 1);
      try { applyCommandInPlace(doc, { type: 'add-opening', wall: id, kind, at, w: Math.min(kind === 'door' ? 1.8 : 3, Math.max(.6, g.w)) }); kind === 'door' ? doors++ : windows++; } catch { /* لا تتسع */ }
    }
  }
  // إغلاق الفجوات بالأمر نفسه الذي يستعمله المرسم (close-gap على فجوات التحليل)، حتى ثلاث جولات
  let closed = 0;
  for (let round = 0; round < 3; round++) {
    let gaps = []; try { gaps = analyzeDoc(doc).levels[0].analysis.gaps || []; } catch { break; }
    if (!gaps.length) break; let n = 0;
    for (const g of gaps) { try { applyCommandInPlace(doc, { type: 'close-gap', level, from: g.at, to: g.point }); n++; } catch { /* نهاية لم تعد حرة */ } }
    closed += n; if (!n) break;
  }
  let labels = 0; const unknownTexts = [], seenNames = new Set(), hasArabic = texts.some(t => /[\u0600-\u06FF]/.test(t.text));
  for (const t of texts) { if (/^\s*[\d.,]+\s*(m2|م²|m²)?\s*$/i.test(t.text) || (hasArabic && /^[A-Z0-9 _-]+$/.test(t.text))) continue; const type = roomTypeOf(t.text); if (!type) { unknownTexts.push(t.text); continue; } if (seenNames.has(t.text)) continue; seenNames.add(t.text); try { applyCommandInPlace(doc, { type: 'add-label', level, roomType: type, name: t.text.slice(0, 60), seed: P(t.p) }); labels++; } catch { /* خارج الحدود */ } }
  const report = {
    v: IMPORT_VERSION, mode: pw.mode, scale: sc.basis, lines: segments.length, walls: made, doors, windows, guessedOpenings: guessed, gapsClosed: closed, refused, unpaired: pw.unpaired.length, labels, unknownTexts: unknownTexts.slice(0, 20), inserts,
    notes: [
      pw.mode === 'single-line' ? 'الجدران مرسومة بخط واحد: أُخذت محاور بسماكة 20 سم افتراضًا؛ عدّل السماكات.' : `فُهم ${made} جدار من أزواج خطوط متوازية.`,
      pw.unpaired.length ? `${pw.unpaired.length} خط لم يُفهم جدارًا (أثاث، أبعاد، فتحات…) ولم يُستورد.` : null,
      inserts ? `${inserts} كتلة (رموز أبواب/أثاث) لم تُفك هندسيًا؛ استُعمل موضعها واسمها فقط لتمييز نوع الفتحة.` : null,
      doors + windows ? `استُنتجت ${doors} باب و${windows} نافذة من فجوات الجدران${guessed ? ` (${guessed} منها بالتقدير: داخلي=باب، خارجي=نافذة)` : ''}.` : 'لم تُستنتج فتحات؛ أضفها في المرسم.',
      'راجع إغلاق الغرف والفتحات قبل الاعتماد. هذا تحويل أولي وليس مخططًا معتمدًا.',
    ].filter(Boolean),
  };
  return { doc, report };
}

/** خطوط PDF متجهي: يأخذ قائمة عمليات pdf.js (OPS + fnArray/argsArray) ويعيد المقاطع بإحداثيات الصفحة. */
export function pdfSegments(opList, OPS) {
  const segs = []; let m = [1, 0, 0, 1, 0, 0]; const stack = [];
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const T = (x, y) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i], args = opList.argsArray[i];
    if (fn === OPS.save) stack.push(m.slice()); else if (fn === OPS.restore) m = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) m = mul(m, args);
    else if (fn === OPS.constructPath) {
      const [ops, coords] = args; let k = 0, cur = null, start = null;
      for (const op of ops) {
        if (op === OPS.moveTo) { cur = start = T(coords[k], coords[k + 1]); k += 2; }
        else if (op === OPS.lineTo) { const p = T(coords[k], coords[k + 1]); k += 2; if (cur) segs.push({ a: cur, b: p, layer: 'pdf' }); cur = p; }
        else if (op === OPS.rectangle) { const [x, y, w, h] = coords.slice(k, k + 4); k += 4; const q = [T(x, y), T(x + w, y), T(x + w, y + h), T(x, y + h)]; for (let r = 0; r < 4; r++) segs.push({ a: q[r], b: q[(r + 1) % 4], layer: 'pdf' }); }
        else if (op === OPS.curveTo) k += 6; else if (op === OPS.curveTo2 || op === OPS.curveTo3) k += 4;
        else if (op === OPS.closePath) { if (cur && start) segs.push({ a: cur, b: start, layer: 'pdf' }); cur = start; }
      }
    }
  }
  return segs;
}

export default { IMPORT_VERSION, IMPORT_LIMITS, readDxf, scaleOf, segmentsToWalls, snapWalls, linesToDoc, pdfSegments };
