// روابط التطبيق almizan:// (وحدة نقية): «selftest» يفتح الفحص الذاتي (للاختبار الآلي على المحاكيات)،
// و«open/<صفحة>» يفتح صفحة معروفة فقط؛ أي رابط آخر يُتجاهل.
export const LINK_SCHEME = 'almizan:';
export const LINK_PAGES = Object.freeze(['app-home', 'home', 'design', 'studio', 'view3d', 'final', 'request', 'tools', 'app-selftest']);
export function routeLink(url, root) {
  let u; try { u = new URL(url); } catch { return null; }
  if (u.protocol !== LINK_SCHEME) return null;
  const parts = [u.host, ...u.pathname.split('/')].filter(Boolean);
  const target = parts[0] === 'selftest' ? 'app-selftest' : parts[0] === 'open' ? parts[1] : null;
  return target && LINK_PAGES.includes(target) ? new URL(target + '.html', root).href : null;
}
export default { LINK_SCHEME, LINK_PAGES, routeLink };
