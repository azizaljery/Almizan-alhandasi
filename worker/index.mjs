// مدخل واحد على Cloudflare: الموقع الثابت + وكيل Claude + أرشيف الحسابات (D1) + الإدارة من أصل واحد.
// /api/archive/* → site-archive، /api/archive-consent/* → أرشيف تصاميم العملاء بموافقتهم، /admin و/api/admin/* → الإدارة،
// /api/geo/* → تحديد موقع الأرض، /api/shara* → عقل شرعاء (Claude بأدوات وبحث ويب؛ يرجع source:'local' عند غياب المفتاح أو الحد)، /api/photo* → الصورة المعمارية الاحترافية (Workers AI)، /api/site/notice → رسالة الصيانة،
// وبقية /api/* → وكيل التحليل، وما سواها → ملفات الموقع (ASSETS).
// مفاتيح التحكم من الإدارة (site_settings) تُطبَّق على photo/geo عبر env فعّال: الإعداد أو المتغير أيهما يوقف يوقف.
import assistant from './server.mjs';
import archive from './site-archive.mjs';
import photo from './photo.mjs';
import geo from './geo.mjs';
import shara from './shara.mjs';
import admin from './admin.mjs';
import clientArchive from './client-archive.mjs';
import { readSettings, effectiveEnv } from './site-settings.mjs';
import delivery from './delivery-registry.mjs';
import clientTools from './client-tools.mjs';
import sync from './sync.mjs';
import { appGate } from './app-origin.mjs';

async function route(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/client-tools/')) return clientTools.fetch(request, env);
    if (pathname.startsWith('/api/delivery/')) return delivery.fetch(request, env);
    // /admin/* كله للإدارة: لا يُخدَّم منه ملف ثابت للعموم (لقطة الجودة تُقرأ عبر /api/admin/quality بجلسة المالك فقط)
    if (pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/admin.html' || pathname === '/api/admin' || pathname.startsWith('/api/admin/')) return admin.fetch(request, env);
    if (pathname === '/api/requests' || pathname.startsWith('/api/requests/')) return admin.requests(request, env); // طلبات المستخدمين (رقم ومفتاح)
    if (pathname === '/api/archive-consent' || pathname.startsWith('/api/archive-consent/')) return clientArchive.fetch(request, env);
    if (pathname === '/api/site/notice' && request.method === 'GET') {
      const { values } = await readSettings(env);
      return new Response(JSON.stringify({ message: values.maintenance_message || '' }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=30', 'x-content-type-options': 'nosniff' } });
    }
    if (pathname === '/api/archive' || pathname.startsWith('/api/archive/')) return archive.fetch(request, env, ctx);
    if (pathname === '/api/photo' || pathname.startsWith('/api/photo/')) return photo.fetch(request, effectiveEnv(env, (await readSettings(env)).values));
    if (pathname === '/api/geo' || pathname.startsWith('/api/geo/')) return geo.fetch(request, effectiveEnv(env, (await readSettings(env)).values));
    if (pathname === '/api/shara' || pathname.startsWith('/api/shara/')) return shara.fetch(request, effectiveEnv(env, (await readSettings(env)).values));
    if (pathname === '/api/sync' || pathname.startsWith('/api/sync/')) return sync.fetch(request, env); // مزامنة المشاريع المشفّرة (معطّلة افتراضيًا)
    if (pathname.startsWith('/api/')) return assistant.fetch(request, env);
    if (pathname === '/' && !new URL(request.url).searchParams.has('legacy') && env?.ASSETS?.fetch && ['GET', 'HEAD'].includes(request.method)) {
      const u = new URL(request.url); u.pathname = '/home.html';
      return env.ASSETS.fetch(new Request(u, request));
    }
    if (env?.ASSETS?.fetch) return env.ASSETS.fetch(request);
    return new Response('Not found', { status: 404 });
}

export default {
  // تطبيقا iOS وAndroid (أصل محلي) يمرّان عبر بوابة الأصل (worker/app-origin.mjs)؛ طلبات الموقع تمر كما كانت حرفيًا.
  async fetch(request, env, ctx) {
    const gate = appGate(request, env);
    if (!gate) return route(request, env, ctx);
    if (gate.preflight) return gate.preflight;
    return gate.finish(await route(gate.request, env, ctx));
  },
};
