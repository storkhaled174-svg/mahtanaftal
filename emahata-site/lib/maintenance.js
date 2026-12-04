const {createHmac, randomBytes, timingSafeEqual, createHash} = require('node:crypto');
const COOKIE = '__Host-maintenance_session';
const SESSION_SECONDS = 12 * 60 * 60;
const message = 'نقوم حالياً ببعض التحديثات، سيتم إعادة فتح المنصة واستقبال الطلبات قريباً. جميع بياناتكم وطلباتكم محفوظة بأمان.';
const page = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><meta name="theme-color" content="#07111f"><title>الموقع متوقف مؤقتاً</title>
<style>
@font-face{font-family:Cairo;src:url('/fonts/cairo-arabic-400-normal.woff2') format('woff2');font-weight:400;font-display:swap}@font-face{font-family:Cairo;src:url('/fonts/cairo-arabic-700-normal.woff2') format('woff2');font-weight:700;font-display:swap}*{box-sizing:border-box}html{min-height:100%;background:#07111f}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;color:#f5f7fa;font-family:Cairo,Tahoma,Arial,sans-serif;background:radial-gradient(ellipse at 50% 0,rgba(250,204,21,.08),transparent 60%),#07111f}main{width:100%;max-width:640px;padding:clamp(30px,7vw,62px) clamp(22px,5vw,48px);text-align:center;background:linear-gradient(155deg,#111f31,#0a1524);border:1px solid #334051;border-top:3px solid #facc15;border-radius:24px;box-shadow:0 24px 90px #0005}.brand{font-family:Arial,sans-serif;font-size:14px;font-weight:700;letter-spacing:4px;color:#facc15;margin:0 0 38px}.icon{display:grid;place-items:center;width:84px;height:84px;margin:0 auto 28px;border:1px solid #facc1544;background:#facc1510;border-radius:24px;color:#facc15}svg{width:42px;height:42px}h1{font-size:clamp(25px,6vw,36px);line-height:1.6;margin:0 0 20px}p{margin:0;color:#c5cedb;font-size:clamp(16px,4vw,18px);line-height:2.1}.rule{width:48px;height:3px;background:#facc15;border-radius:3px;margin:30px auto 0}@media(max-width:360px){body{padding:16px}main{padding:30px 18px}}
</style></head><body><main aria-labelledby="title"><div class="brand" dir="ltr">E-MAHATA</div><div class="icon" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><rect x="10" y="21" width="28" height="22" rx="5"/><path d="M16 21v-7a8 8 0 0 1 16 0v7M24 30v5"/></svg></div><h1 id="title">الموقع متوقف مؤقتاً</h1><p>${message}</p><div class="rule" aria-hidden="true"></div></main></body></html>`;
const privateHeaders = {
  'Cache-Control':'private, no-store, max-age=0',
  'CDN-Cache-Control':'no-store',
  'Vercel-CDN-Cache-Control':'no-store',
  'Referrer-Policy':'no-referrer',
  'Vary':'Cookie',
};
function equal(a, b) {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}
function signature(payload, secret) {
  return createHmac('sha256', secret).update('maintenance-v1:' + payload).digest('base64url');
}
function validSession(request, secret, now) {
  if (!secret) return false;
  const cookie = (request.headers.get('cookie') || '').split(';').map(x => x.trim()).find(x => x.startsWith(COOKIE + '='));
  if (!cookie) return false;
  const token = cookie.slice(COOKIE.length + 1);
  if (token.length > 512) return false;
  const [expires, nonce, mac, extra] = token.split('.');
  if (extra !== undefined || !/^\d+$/.test(expires || '') || !/^[a-f0-9]{32}$/.test(nonce || '') || !mac) return false;
  const expiry = Number(expires);
  if (expiry <= now || expiry > now + SESSION_SECONDS) return false;
  return equal(signature(`${expires}.${nonce}`, secret), mac);
}
// No database, Formcarry, order or admin settings are read or changed here.
function maintenanceGate(request, env = process.env, now = Math.floor(Date.now() / 1000)) {
  const url = new URL(request.url);
  const active = env.MAINTENANCE_MODE === 'true';
  const secret = env.MAINTENANCE_UNLOCK_SECRET || '';
  const unlock = url.searchParams.getAll('unlock');
  if (unlock.length) {
    url.searchParams.delete('unlock');
    const headers = {...privateHeaders, Location:url.pathname + url.search};
    if (active && request.method === 'GET' && secret && unlock.length === 1 && equal(unlock[0], secret)) {
      const payload = `${now + SESSION_SECONDS}.${randomBytes(16).toString('hex')}`;
      // A browser-session cookie, never the unlock secret. Rotation revokes all sessions.
      headers['Set-Cookie'] = `${COOKIE}=${payload}.${signature(payload, secret)}; Path=/; HttpOnly; Secure; SameSite=Strict`;
    }
    return new Response(null, {status:303, headers});
  }
  if (!active || validSession(request, secret, now)) return null;
  // Only the two local Arabic fonts used by this screen are public during closure.
  if (['GET','HEAD'].includes(request.method) && /^\/fonts\/cairo-arabic-(400|700)-normal\.woff2$/.test(url.pathname)) return null;
  const headers = {...privateHeaders, 'Retry-After':'3600', 'X-Robots-Tag':'noindex, nofollow, noarchive', 'X-Content-Type-Options':'nosniff'};
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    return new Response(request.method === 'HEAD' ? null : JSON.stringify({error:'الموقع متوقف مؤقتاً',code:'MAINTENANCE_MODE',message}), {status:503, headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
  }
  return new Response(request.method === 'HEAD' ? null : page, {status:503, headers:{...headers,
    'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':"default-src 'none'; font-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  }});
}
module.exports = {maintenanceGate, privateHeaders};
