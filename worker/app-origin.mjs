// تطبيقا الميزان (iOS وAndroid) يحملان الواجهة نفسها محليًا (أصلها capacitor://localhost أو https://localhost) ويستدعيان /api هنا.
// هذه البوابة تسمح لهذين الأصلين فقط، وبلا ملفات تعريف ارتباط وبلا لوحة الإدارة:
//   - طلب التحقق المسبق (OPTIONS) يُجاب برؤوس CORS دون أن يصل إلى أي معالج.
//   - الطلب الفعلي يمر إلى المعالج نفسه كما يمر طلب الموقع (فحوص «المصدر نفسه» تبقى كما هي)، بعد حذف رؤوس الكوكيز،
//     ويُوسم برأس x-mizan-app بالأصل الأصلي للتتبع. الرد يحمل Access-Control-Allow-Origin للأصل نفسه فقط (بلا Credentials).
//   - /api/admin مرفوض من التطبيق دائمًا (الإدارة من الموقع فقط).
// الأصول قابلة للضبط بالمتغير APP_ORIGINS (مفصولة بفاصلة) دون نشر كود.
export const DEFAULT_APP_ORIGINS = Object.freeze(['capacitor://localhost', 'https://localhost']);
const ALLOW_HEADERS = 'content-type, x-request-key, x-mizan-access-code, x-mizan-app-version';
const ALLOW_METHODS = 'GET, POST, PUT, DELETE, OPTIONS';

export function appOrigins(env = {}) {
  const raw = typeof env.APP_ORIGINS === 'string' ? env.APP_ORIGINS.trim() : '';
  if (raw === 'off') return [];
  return raw ? raw.split(',').map(x => x.trim().replace(/\/$/, '')).filter(Boolean) : [...DEFAULT_APP_ORIGINS];
}
const cors = origin => ({ 'access-control-allow-origin': origin, 'access-control-allow-methods': ALLOW_METHODS, 'access-control-allow-headers': ALLOW_HEADERS, 'access-control-max-age': '600', vary: 'Origin' });

/** null = ليس طلبًا من التطبيق (يمر كما هو). وإلا { preflight: Response } أو { request, finish(response) }. */
export function appGate(request, env = {}) {
  const origin = request.headers.get('origin');
  if (!origin) return null;
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/') || !appOrigins(env).includes(origin)) return null;
  if (url.pathname === '/api/admin' || url.pathname.startsWith('/api/admin/')) {
    return { preflight: new Response(JSON.stringify({ error: 'لوحة الإدارة من الموقع فقط.' }), { status: 403, headers: { 'content-type': 'application/json; charset=utf-8', ...cors(origin) } }) };
  }
  if (request.method === 'OPTIONS') return { preflight: new Response(null, { status: 204, headers: cors(origin) }) };
  const headers = new Headers(request.headers);
  headers.delete('cookie'); headers.set('origin', url.origin); headers.set('x-mizan-app', origin);
  const forwarded = new Request(request.url, { method: request.method, headers, body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body, redirect: 'manual', duplex: 'half' });
  return {
    request: forwarded,
    finish(response) {
      const h = new Headers(response.headers);
      for (const [k, v] of Object.entries(cors(origin))) h.set(k, v);
      h.delete('set-cookie');
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers: h });
    },
  };
}
export default { appGate, appOrigins, DEFAULT_APP_ORIGINS };
