// تخصيص غرفة في العرض ثلاثي الأبعاد: الأرضية ولون الجدران وطراز الأثاث لكل غرفة على حدة، مع فحص «هل يتسع الأثاث والحركة؟»
// من محلل الحياة اليومية نفسه (daily-life). يُكتب الاختيار في finish.roomProducts عبر mergeFinish (لا يغيّر الجدران ولا الفتحات ولا الكميات)
// ويُسجَّل قرارًا في ذاكرة المنزل حين تتوفر جلسة التصميم.
import { mergeFinish } from './draw/doc.mjs';
import { FLOOR_PRESETS, INTERIOR_THEMES } from './draw/interior-themes.mjs';
import { FURNITURE_STYLES } from './draw/interior-furniture.mjs';
import { analyzeDailyLife } from './daily-life.mjs';

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return n;
};

/** تطبيق اختيار غرفة على المستند (نقي): يعيد مستندًا جديدًا. choice: { floor?, paint?, furniture? } — null/'' يعني «تلقائي». */
export function applyRoomChoice(doc, labelId, choice) {
  const cur = doc.finish?.roomProducts?.[labelId] || {}, next = { ...cur };
  for (const [k, key] of [['floor', 'floor'], ['paint', 'paint'], ['furniture', 'furnitureProduct']]) {
    if (!(k in choice)) continue;
    if (choice[k] === null || choice[k] === '') delete next[key]; else next[key] = choice[k];
  }
  if (next.floor && !Object.hasOwn(FLOOR_PRESETS, next.floor)) throw new Error('أرضية غير معروفة.');
  if (next.furnitureProduct && !FURNITURE_STYLES.includes(next.furnitureProduct)) throw new Error('طراز أثاث غير معروف.');
  const finish = mergeFinish(doc.finish || {}, { roomProducts: { [labelId]: Object.keys(next).length ? next : null } });
  return { ...doc, finish };
}

/** فحص ملاءمة الأثاث والحركة في غرفة من محلل الحياة اليومية (بنود furniture-*). */
export function furnitureFit(doc, labelId) {
  let items = []; try { items = analyzeDailyLife(doc).items; } catch { return { state: 'unverified', lines: ['غير متحقق: تعذّر التحليل.'] }; }
  const mine = items.filter(i => /^furniture-/.test(i.code) && (i.loc?.roomIds || []).includes(labelId));
  const bad = mine.filter(i => i.state === 'violated');
  if (bad.length) return { state: 'violated', lines: bad.map(i => i.title) };
  return mine.length ? { state: 'verified', lines: ['الأثاث والحركة في هذه الغرفة ضمن الحدود المعلنة.'] } : { state: 'unverified', lines: ['لا قطع مقيسة في هذه الغرفة.'] };
}

/** يركّب اللوحة. opts: { host, getDoc(), commit(doc, text) } */
export function mountRoomCustom({ host, getDoc, commit }) {
  const render = () => {
    const doc = getDoc(); if (!doc) { host.replaceChildren(); return; }
    const rooms = doc.labels.filter(l => !['stairs', 'court', 'garden', 'parking'].includes(l.type));
    const prev = host.querySelector('#rcRoom')?.value;
    const room = el('select', { id: 'rcRoom', 'aria-label': 'الغرفة' }, rooms.map(l => el('option', { value: l.id, selected: l.id === prev || null }, l.name)));
    const id = () => room.value, cur = () => getDoc().finish?.roomProducts?.[id()] || {};
    const floor = el('select', { id: 'rcFloor', 'aria-label': 'الأرضية' }, el('option', { value: '' }, 'تلقائي'), Object.entries(FLOOR_PRESETS).map(([k, v]) => el('option', { value: k }, v.ar)));
    const furn = el('select', { id: 'rcFurn', 'aria-label': 'طراز الأثاث' }, el('option', { value: '' }, 'طراز المنزل'), FURNITURE_STYLES.map(k => el('option', { value: k }, INTERIOR_THEMES[k]?.ar || k)));
    const paint = el('input', { id: 'rcPaint', type: 'color', 'aria-label': 'لون الجدران', value: '#efe6d8' });
    const paintAuto = el('button', { type: 'button', class: 'ghost' }, 'لون تلقائي');
    const fit = el('ul', { class: 'rc-fit', 'aria-live': 'polite' });
    const sync = () => { const c = cur(); floor.value = c.floor || ''; furn.value = c.furnitureProduct || ''; if (c.paint) paint.value = c.paint; const f = furnitureFit(getDoc(), id()); fit.className = 'rc-fit ' + f.state; fit.replaceChildren(...f.lines.map(t => el('li', {}, t))); };
    const name = () => rooms.find(l => l.id === id())?.name || '';
    const apply = (choice, text) => { try { commit(applyRoomChoice(getDoc(), id(), choice), `«${name()}»: ${text}`); } catch (e) { fit.replaceChildren(el('li', {}, String(e.message || e))); } };
    room.addEventListener('change', sync);
    floor.addEventListener('change', () => apply({ floor: floor.value || null }, floor.value ? 'أرضية ' + FLOOR_PRESETS[floor.value].ar : 'أرضية تلقائية'));
    furn.addEventListener('change', () => apply({ furniture: furn.value || null }, furn.value ? 'أثاث ' + (INTERIOR_THEMES[furn.value]?.ar || furn.value) : 'أثاث بطراز المنزل'));
    paint.addEventListener('change', () => apply({ paint: paint.value }, 'لون جدران ' + paint.value));
    paintAuto.addEventListener('click', () => apply({ paint: null }, 'لون جدران تلقائي'));
    host.replaceChildren(el('h2', {}, 'خصّص غرفة'),
      el('div', { class: 'rc-grid' }, el('label', {}, 'الغرفة', room), el('label', {}, 'الأرضية', floor), el('label', {}, 'طراز الأثاث', furn), el('label', {}, 'لون الجدران', el('span', { class: 'rc-paint' }, paint, paintAuto))),
      el('b', {}, 'هل يتسع الأثاث والحركة؟'), fit,
      el('p', { class: 'muted' }, 'اختيارات بصرية للغرفة؛ لا تغيّر الجدران ولا الفتحات ولا الكميات. تُحفظ في ذاكرة منزلك.'));
    sync();
  };
  render();
  return { refresh: render };
}

export default { applyRoomChoice, furnitureFit, mountRoomCustom };
