import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import { generateVillaDesigns } from '../dist/villa-layout.mjs';
import { serialize, parseDoc, validateDoc, drawingRevision } from '../dist/draw/doc.mjs';
import { analyzeDoc } from '../dist/draw/digest.mjs';
import { parityReport } from '../dist/draw/parity-report.mjs';
import { lockParts, unlockPart } from '../dist/design-lock-edit.mjs';
import { runScenario, approveScenario, discardScenario, parseEditRequest } from '../dist/what-if.mjs';
import { recordDecision, memoryView, originalIntact } from '../dist/home-memory.mjs';

// إعادة تشغيل جلسة عميل على المحركات الأصلية: قفل ← طلب محادثي ← معاينة ← اعتماد ← فك قفل ← طلب ثانٍ يُستبعد ← حفظ/فتح.
// بعد كل خطوة مغيِّرة: مخرجات CAD/SVG/3D من النموذج الواحد متطابقة ضمن النطاق المعلن، والمستند سليم، والأصل محفوظ.
const land = { width: 20, length: 30, floors: 1, streets: ['s'], entries: ['s'] };
const doc0 = generateVillaDesigns({ land, counts: { bedrooms: 4, majlis: 1, baths: 4, kitchens: 1, halls: 1, dining: 1 }, requirements: {}, keep: 1 }).designs[0].doc;
const parity = d => parityReport(d, { THREE, interior: true }).overall;
const rooms = d => analyzeDoc(d).levels.flatMap(l => l.rooms.filter(r => !r.unlabelled).map(r => ({ id: r.id, name: r.name, type: r.type })));

test('جلسة عميل كاملة: كل خطوة تحفظ سلامة المستند وتطابق المخرجات والأصل', () => {
  let s = { input: { land, requirements: {} }, designs: [{ doc: serialize(doc0) }], current: 0, locks: [] };
  const R = rooms(doc0), majlis = R.find(r => r.type === 'majlis'), kitchen = R.find(r => r.type === 'kitchen');
  assert.equal(parity(doc0), 'MATCHED_WITHIN_DECLARED_SCOPE');
  s = recordDecision(lockParts(s, [majlis.id]), { kind: 'lock', text: 'اعتماد المجلس' });
  const q = parseEditRequest(`وسّع ${kitchen.name} 3 م²`, R); assert.equal(q.status, 'PREVIEW');
  const sc = runScenario(s, q.spec);
  assert.equal(s.designs.length, 1, 'المعاينة لا تغيّر الجلسة');
  if (sc.status === 'ready' || sc.status === 'needsApproval') {
    s = approveScenario(s, sc, { confirm: true, acceptLocked: sc.status === 'needsApproval' });
    const d1 = parseDoc(s.designs[s.current].doc);
    assert.equal(validateDoc(d1).filter(i => i.severity === 'error').length, 0);
    assert.equal(parity(d1), 'MATCHED_WITHIN_DECLARED_SCOPE', 'المخرجات بعد الاعتماد');
    assert.ok(rooms(d1).some(r => r.id === majlis.id), 'المجلس المعتمد باقٍ');
  }
  s = unlockPart(s, s.locks[0]?.key);
  const sc2 = runScenario(s, { op: 'enlarge', target: R.find(r => r.type === 'living').id, gain: 2 });
  if (sc2.status !== 'failed') s = discardScenario(s, sc2);
  const reopened = JSON.parse(JSON.stringify(s)), last = parseDoc(reopened.designs[reopened.current].doc);
  assert.equal(drawingRevision(last), drawingRevision(parseDoc(s.designs[s.current].doc)), 'حفظ/فتح بلا تغيير');
  assert.equal(originalIntact(reopened), true, 'المخطط الأصلي محفوظ');
  const v = memoryView(reopened); for (const k of ['original', 'lock', 'scenario-run']) assert.ok(v.decisions.some(d => d.kind === k), 'سجل: ' + k);
});
