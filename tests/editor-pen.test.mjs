// المرسم باللمس والقلم (iPad + Apple Pencil، Samsung + S Pen، والهواتف): راحة اليد لا ترسم، والإصبع يحرّك مع القلم، والالتقاط أعرض للإصبع.
import test from 'node:test'; import assert from 'node:assert/strict';
import { createDoc } from '../dist/draw/doc.mjs';
import { Editor, SNAP_PX, PEN_GRACE_MS } from '../dist/draw/editor/editor.mjs';

globalThis.performance ??= { now: () => Date.now() };
function fakeCanvas() {
  return { style: {}, width: 800, height: 600, listeners: {}, addEventListener(t, f) { this.listeners[t] = f; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), focus() {}, setPointerCapture() {}, releasePointerCapture() {},
    getContext: () => new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: () => true }) };
}
function make() {
  const events = [], ed = new Editor(fakeCanvas(), { doc: createDoc(), onEvent: e => events.push(e) });
  ed.view = { cx: 3, cy: 2, scale: 50 }; ed.W = 800; ed.H = 600; ed.setTool('wall');
  let t = 1000;
  const ev = (x, y, type, id, extra = {}) => { const s = ed.screen({ x, y }); t += 40; return { clientX: s.x, clientY: s.y, pointerId: id, pointerType: type, button: 0, shiftKey: false, altKey: false, timeStamp: t, ...extra }; };
  const tap = (x, y, type, id) => { const e = ev(x, y, type, id); ed.onDown(e); ed.onUp({ ...e, timeStamp: e.timeStamp + 30 }); };
  return { ed, events, ev, tap, advance: ms => { t += ms; } };
}

test('الإصبع وحده يرسم كما كان قبل أي قلم', () => {
  const { ed, tap } = make();
  tap(0, 0, 'touch', 1); tap(4, 0, 'touch', 2);
  assert.equal(ed.doc.walls.length, 1, 'جدار بإصبعين متتاليين (نقرتان)');
});

test('راحة اليد أثناء ضغط القلم تُتجاهل، والقلم يكمل الجدار دون أن يُلغيه «تكبير بإصبعين»', () => {
  const { ed, ev, events } = make();
  const p0 = ev(0, 0, 'pen', 7); ed.onDown(p0); ed.onUp(p0);
  assert.ok(events.some(e => e.type === 'input' && e.kind === 'pen'), 'إعلان وضع القلم مرة');
  const pen = ev(4, 0, 'pen', 7); ed.onDown(pen);
  const palm = ev(6, 3, 'touch', 3); ed.onDown(palm); ed.onMove({ ...palm, clientX: palm.clientX + 30 }); ed.onUp(palm);
  assert.equal(ed.pinch, null, 'لا تكبير من راحة اليد');
  ed.onUp(pen);
  assert.equal(ed.doc.walls.length, 1, 'الجدار من القلم وحده');
  assert.ok(Math.abs(ed.doc.walls[0].b.x - 4) < .05);
});

test('بعد استعمال القلم: الإصبع يحرّك اللوحة ولا يضع نقطة جدار، وإصبعان يكبّران', () => {
  const { ed, ev, tap, advance } = make();
  tap(0, 0, 'pen', 7); ed.draft = null; // القلم استُعمل
  advance(PEN_GRACE_MS + 5000);
  const before = { ...ed.view };
  const f = ev(2, 2, 'touch', 4); ed.onDown(f); ed.onMove({ ...f, clientX: f.clientX + 60, timeStamp: f.timeStamp + 16 }); ed.onUp(f);
  assert.equal(ed.doc.walls.length, 0); assert.equal(ed.draft, null, 'لا نقطة جدار من الإصبع');
  assert.notEqual(ed.view.cx, before.cx, 'اللوحة تحركت');
  const a = ev(1, 1, 'touch', 5), b = ev(4, 1, 'touch', 6); ed.onDown(a); ed.onDown(b);
  assert.ok(ed.pinch, 'إصبعان = تكبير');
  ed.onUp(a); ed.onUp(b);
  ed.opts.fingerDraws = true; tap(0, 0, 'touch', 8); tap(3, 0, 'touch', 9);
  assert.equal(ed.doc.walls.length, 1, 'خيار «الرسم بالإصبع» يعيد الرسم');
});

test('مسافة الالتقاط: الإصبع أعرض من القلم والفأرة', () => {
  assert.ok(SNAP_PX.touch > SNAP_PX.mouse && SNAP_PX.mouse >= SNAP_PX.pen);
  const { ed, tap, ev } = make();
  tap(0, 0, 'mouse', 1); tap(4, 0, 'mouse', 2); ed.draft = null;
  // 0.3 م من نهاية الجدار = 15 بكسل على مقياس 50: الإصبع يلتقط النهاية، والفأرة لا
  const touch = ed.pointerPoint(ev(4.3, 0, 'touch', 3)), mouse = ed.pointerPoint(ev(4.3, 0, 'mouse', 4));
  assert.equal(touch.snap.kind, 'node'); assert.notEqual(mouse.snap.kind, 'node');
});
