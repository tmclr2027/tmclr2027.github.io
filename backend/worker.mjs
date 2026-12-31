const encoder = new TextEncoder();
const hour = 60 * 60 * 1000;
const cookieName = 'tmclr_admin';
const stateCookie = 'tmclr_oauth_state';

function response(body, status = 200, headers = {}) {
  return new Response(body, { status, headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow', ...headers } });
}
function json(value, status = 200, headers = {}) {
  return response(JSON.stringify(value), status, { 'content-type': 'application/json; charset=utf-8', ...headers });
}
function redirect(url, headers = {}) { return response(null, 302, { location: url, ...headers }); }
function cookies(request) {
  return Object.fromEntries((request.headers.get('cookie') || '').split(';').map(s => s.trim().split(/=(.*)/s)).filter(x => x[0]));
}
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64url(value) {
  const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function hmac(value, secret) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return base64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))));
}
async function digest(value) { return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))); }
function random() { return base64url(crypto.getRandomValues(new Uint8Array(32))); }
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function cookie(name, value, age) { return `${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`; }
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function cors(request, env) {
  return request.headers.get('origin') === env.SITE_ORIGIN ? { 'access-control-allow-origin': env.SITE_ORIGIN, vary: 'Origin' } : {};
}
async function session(request, env) {
  const token = cookies(request)[cookieName];
  if (!token) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig || !safeEqual(sig, await hmac(data, env.SESSION_SECRET))) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64url(data)));
    if (parsed.id !== String(env.ADMIN_GITHUB_ID) || parsed.exp < Date.now()) return null;
    return parsed;
  } catch { return null; }
}
async function verifyTurnstile(token, env) {
  if (!token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  if (!result.ok) return false;
  const data = await result.json();
  return data.success === true && data.hostname === new URL(env.SITE_ORIGIN).hostname;
}
async function postMessage(request, env) {
  const headers = cors(request, env);
  if (request.headers.get('origin') !== env.SITE_ORIGIN) return json({ error: 'Invalid origin' }, 403, headers);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'Invalid request' }, 415, headers);
  if (Number(request.headers.get('content-length') || 0) > 8192) return json({ error: 'Message too long' }, 413, headers);
  let input;
  try {
    const raw = await request.text();
    if (encoder.encode(raw).length > 8192) return json({ error: 'Message too long' }, 413, headers);
    input = JSON.parse(raw);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid input');
  } catch { return json({ error: 'Invalid JSON' }, 400, headers); }
  const name = String(input.name || '').trim();
  const body = String(input.message || '').trim();
  if (input.website || input.consent !== true || name.length < 2 || name.length > 80 || body.length < 10 || body.length > 2000) return json({ error: 'Please check the name, message length, and consent' }, 400, headers);
  if (!(await verifyTurnstile(String(input.turnstile || ''), env))) return json({ error: 'Verification failed. Please try again.' }, 400, headers);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const ipHash = await digest(`${env.IP_HASH_SECRET}:${ip}`);
  const now = Date.now();
  const recent = await env.DB.prepare('SELECT COUNT(*) AS total FROM messages WHERE ip_hash = ? AND created_at > ?').bind(ipHash, now - hour).first();
  if (recent.total >= 3) return json({ error: 'Too many submissions. Please try again later.' }, 429, headers);
  await env.DB.prepare('INSERT INTO messages (id,display_name,body,status,ip_hash,created_at) VALUES (?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), name, body, 'pending', ipHash, now).run();
  return json({ ok: true, message: 'Thank you. Your message is awaiting review.' }, 201, headers);
}
async function publicMessages(request, env) {
  const result = await env.DB.prepare("SELECT display_name,body,created_at FROM messages WHERE status = 'approved' ORDER BY created_at DESC LIMIT 100").all();
  return json({ messages: result.results }, 200, cors(request, env));
}
async function login(request, env) {
  const state = random();
  const callback = `${new URL(request.url).origin}/admin/callback`;
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  url.searchParams.set('redirect_uri', callback);
  url.searchParams.set('scope', 'read:user');
  url.searchParams.set('state', state);
  return redirect(url.toString(), { 'set-cookie': cookie(stateCookie, state, 600) });
}
async function callback(request, env) {
  const url = new URL(request.url);
  const state = url.searchParams.get('state');
  const saved = cookies(request)[stateCookie];
  if (!state || !safeEqual(state, saved)) return response('Invalid sign-in state', 403);
  const code = url.searchParams.get('code');
  if (!code) return response('Missing sign-in code', 400);
  const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/admin/callback` })
  });
  const token = await tokenResponse.json();
  if (!tokenResponse.ok || !token.access_token) return response('GitHub sign-in failed', 403);
  const userResponse = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${token.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'tmclr-message-board' } });
  const user = await userResponse.json();
  if (!userResponse.ok || String(user.id) !== String(env.ADMIN_GITHUB_ID)) return response('This account is not an administrator', 403);
  const data = base64url(encoder.encode(JSON.stringify({ id: String(user.id), exp: Date.now() + 12 * hour, csrf: random() })));
  const signature = await hmac(data, env.SESSION_SECRET);
  return redirect(`${url.origin}/admin`, { 'set-cookie': cookie(cookieName, `${data}.${signature}`, 12 * 3600) });
}
async function dashboard(request, env) {
  const admin = await session(request, env);
  if (!admin) return redirect(`${new URL(request.url).origin}/admin/login`);
  const result = await env.DB.prepare('SELECT id,display_name,body,status,created_at FROM messages ORDER BY created_at DESC LIMIT 200').all();
  const rows = result.results.map(m => `<article><h2>${escapeHtml(m.display_name)} <small>${escapeHtml(m.status)}</small></h2><time>${new Date(m.created_at).toISOString()}</time><p>${escapeHtml(m.body)}</p><form method="post" action="/admin/message/${encodeURIComponent(m.id)}"><input type="hidden" name="csrf" value="${escapeHtml(admin.csrf)}"><button name="action" value="approved">Approve</button><button name="action" value="rejected">Reject</button><button name="action" value="delete">Delete</button></form></article>`).join('');
  return response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TMCLR messages</title><style>body{font:18px system-ui;max-width:900px;margin:2rem auto;padding:0 1rem;color:#172b44}article{border:1px solid #ccd8e5;padding:1rem;margin:1rem 0}p{white-space:pre-wrap}button{padding:.55rem;margin:.3rem}small,time{color:#52647a}</style><h1>Message moderation</h1><p>Only this authenticated GitHub administrator can view pending messages.</p>${rows || '<p>No messages yet.</p>'}<form method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${escapeHtml(admin.csrf)}"><button>Sign out</button></form></html>`, 200, { 'content-type': 'text/html; charset=utf-8',
    // Native form POSTs need the dashboard's own Origin. Other responses keep no-referrer.
    'referrer-policy': 'same-origin',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff' });
}
async function moderate(request, env, id) {
  const admin = await session(request, env);
  if (!admin) return response('Not signed in', 401);
  if (request.headers.get('origin') !== new URL(request.url).origin) return response('Invalid origin', 403);
  const form = await request.formData();
  if (!safeEqual(String(form.get('csrf') || ''), admin.csrf)) return response('Invalid request token', 403);
  const action = String(form.get('action') || '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return response('Invalid message', 400);
  if (action === 'delete') await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(id).run();
  else if (action === 'approved' || action === 'rejected') await env.DB.prepare('UPDATE messages SET status = ?, reviewed_at = ? WHERE id = ?').bind(action, Date.now(), id).run();
  else return response('Invalid action', 400);
  return redirect(`${new URL(request.url).origin}/admin`, { 'set-cookie': cookie(cookieName, cookies(request)[cookieName], 12 * 3600) });
}
export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
        if (request.headers.get('origin') !== env.SITE_ORIGIN) return response(null, 403);
        return response(null, 204, { ...cors(request, env), 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'Content-Type' });
      }
      if (request.method === 'GET' && url.pathname === '/api/messages') return publicMessages(request, env);
      if (request.method === 'POST' && url.pathname === '/api/messages') return postMessage(request, env);
      if (request.method === 'GET' && url.pathname === '/admin/login') return login(request, env);
      if (request.method === 'GET' && url.pathname === '/admin/callback') return callback(request, env);
      if (request.method === 'GET' && url.pathname === '/admin') return dashboard(request, env);
      if (request.method === 'POST' && url.pathname.startsWith('/admin/message/')) return moderate(request, env, url.pathname.split('/').pop());
      if (request.method === 'POST' && url.pathname === '/admin/logout') {
        const admin = await session(request, env);
        const form = await request.formData();
        if (!admin || !safeEqual(String(form.get('csrf') || ''), admin.csrf)) return response('Invalid request', 403);
        return redirect(`${url.origin}/admin`, { 'set-cookie': cookie(cookieName, '', 0) });
      }
      return response('Not found', 404);
    } catch (error) {
      console.error(error);
      return json({ error: 'Service temporarily unavailable' }, 500);
    }
  }
};
