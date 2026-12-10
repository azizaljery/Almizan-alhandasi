// المساقط ثلاثية الأبعاد لكل دور (البيت المفتوح من أعلى): تُلتقط من المجسّم المبني من المخطط المعتمد نفسه، دورًا دورًا،
// وتُحفظ مربوطة ببصمة المستند (لا تظهر لتصميم آخر) لتعرضها صفحة المخرجات وكتاب المشروع ولوحة العرض.
// الالتقاط يعيد العارض إلى حاله (الدور الظاهر والوضع والكاميرا) بعده.
import { documentHash } from './delivery-ui.mjs';

export const PLAN3D_KEY = 'mizan.studio.plan3d.bound.v1';
export const PLAN3D_LIMITS = Object.freeze({ maxSide: 1600, quality: .86, maxImage: 1500000, elevationDeg: 58, zoom: .8 });
const IMG = /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/;

/** يحفظ لقطات الأدوار مربوطة بالمستند. items: [{ levelId, name, image }] */
export async function savePlan3d(storage, doc, items) {
  const ok = (items || []).filter(x => x && typeof x.levelId === 'string' && IMG.test(x.image || '') && x.image.length <= PLAN3D_LIMITS.maxImage)
    .map(x => ({ levelId: x.levelId, name: String(x.name || '').slice(0, 60), image: x.image }));
  if (!ok.length) return false;
  storage.setItem(PLAN3D_KEY, JSON.stringify({ documentHash: await documentHash(doc), items: ok, at: new Date().toISOString() }));
  return true;
}

/** لقطات هذا المستند فقط، بترتيب أدواره؛ null إن لم تُلتقط له أو تغيّر المخطط بعدها. */
export async function loadPlan3d(storage, doc) {
  try {
    const s = JSON.parse(storage.getItem(PLAN3D_KEY) || 'null');
    if (!s || s.documentHash !== await documentHash(doc)) return null;
    const order = new Map((doc.levels || []).map((l, i) => [l.id, i]));
    const items = (s.items || []).filter(x => IMG.test(x.image || '') && order.has(x.levelId)).sort((a, b) => order.get(a.levelId) - order.get(b.levelId));
    return items.length ? items : null;
  } catch { return null; }
}

/** PNG ← JPEG مصغّر (أصغر حجمًا لتخزين المتصفح). يعمل في المتصفح فقط. */
export async function toJpegDataUrl(blob, { maxSide = PLAN3D_LIMITS.maxSide, quality = PLAN3D_LIMITS.quality } = {}) {
  const bmp = await createImageBitmap(blob), k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return c.toDataURL('image/jpeg', quality);
}

/**
 * يلتقط مسقطًا ثلاثي الأبعاد لكل دور: الدور وحده ظاهرًا، مفتوحًا من أعلى (بلا سقف)، بزاوية ثابتة على منسوب أرضيته.
 * يعيد [{ levelId, name, image }] ويعيد العارض إلى حاله. viewer: DrawViewer مبني (built).
 */
export async function capturePlan3d(viewer, { onProgress = null, encode = toJpegDataUrl } = {}) {
  if (!viewer?.built) throw new Error('المجسّم غير جاهز');
  const levels = viewer.built.levels, prev = { mode: viewer.mode, visible: viewer.visibleLevels ? new Set(viewer.visibleLevels) : null, pose: viewer.currentPose(), orbit: { ...viewer.orbit, target: viewer.orbit.target.clone() } };
  const out = [];
  try {
    for (const [i, lv] of levels.entries()) {
      onProgress?.(i, levels.length, lv.name);
      viewer.isolateLevel(lv.id);
      viewer.setMode('dollhouse', { animate: false });
      // الكاميرا على منسوب هذا الدور (لا الأرضي) وبزاوية أعلى قليلًا من البيت المفتوح المعتاد ليظهر المسقط كاملًا
      viewer.orbit.target.y = (lv.elevation ?? 0) + 1.0;
      viewer.orbit.el = PLAN3D_LIMITS.elevationDeg * Math.PI / 180;
      viewer.orbit.dist *= PLAN3D_LIMITS.zoom; // البيت يملأ اللقطة أكثر من البيت المفتوح المعتاد (الحوش يبقى ظاهرًا)
      viewer.applyOrbitCamera();
      const blob = await viewer.capturePNG(1.5);
      out.push({ levelId: lv.id, name: lv.name, image: await encode(blob) });
    }
  } finally {
    viewer.visibleLevels = prev.visible; viewer.setMode(prev.mode, { animate: false });
    Object.assign(viewer.orbit, prev.orbit); viewer.applyPose(prev.pose); viewer.applyVisibility(); viewer.requestRender();
  }
  return out;
}

export default { PLAN3D_KEY, PLAN3D_LIMITS, savePlan3d, loadPlan3d, capturePlan3d };
