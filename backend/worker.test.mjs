import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';

const origin = 'https://tmclr2027.github.io';
const host = 'https://tmclr-messages.example.workers.dev';
const rows = [];
const env = {
  SITE_ORIGIN: origin,
  TURNSTILE_SECRET: 'test-secret',
  SESSION_SECRET: 'session-secret-for-tests',
  IP_HASH_SECRET: 'ip-secret-for-tests',
  GITHUB_CLIENT_ID: 'test-client',
  GITHUB_CLIENT_SECRET: 'test-client-secret',
  ADMIN_GITHUB_ID: '1234',
  DB: { prepare(sql) { return {
    bind(...args) { this.args = args; return this; },
    async first() { return { total: rows.filter(row => row.ip_hash === this.args[0] && row.created_at > this.args[1]).length }; },
    async all() {
      if (sql.includes("status = 'approved'")) return { results: rows.filter(row => row.status === 'approved').map(({ display_name, body, created_at }) => ({ display_name, body, created_at })) };
      return { results: [...rows] };
    },
    async run() {
      if (sql.startsWith('INSERT')) rows.push(Object.fromEntries(['id', 'display_name', 'body', 'status', 'ip_hash', 'created_at'].map((key, i) => [key, this.args[i]])));
      if (sql.startsWith('UPDATE')) { const row = rows.find(row => row.id === this.args[2]); if (row) row.status = this.args[0]; }
      if (sql.startsWith('DELETE')) { const index = rows.findIndex(row => row.id === this.args[0]); if (index >= 0) rows.splice(index, 1); }
    }
  }; } }
};

const originalFetch = globalThis.fetch;
let githubUserId = 1234;
globalThis.fetch = async url => {
  if (String(url).includes('siteverify')) return Response.json({ success: true, hostname: 'tmclr2027.github.io' });
  if (String(url).includes('access_token')) return Response.json({ access_token: 'test-access-token' });
  if (String(url).includes('/user')) return Response.json({ id: githubUserId });
  throw Error(`Unexpected outbound request: ${url}`);
};
test.after(() => { globalThis.fetch = originalFetch; });

const message = { name: 'Test Visitor', message: 'A lovely symposium memory.', consent: true, turnstile: 'valid-test-token' };
const submit = (body, requestOrigin = origin) => worker.fetch(new Request(`${host}/api/messages`, { method: 'POST', headers: { origin: requestOrigin, 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' }, body: JSON.stringify(body) }), env);

test('moderation requires a signed-in, same-origin form with a valid CSRF token', async () => {
  let response = await submit(message);
  assert.equal(response.status, 201);
  assert.equal(rows[0].status, 'pending');
  response = await worker.fetch(new Request(`${host}/api/messages`), env);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.deepEqual((await response.json()).messages, []);
  assert.equal((await worker.fetch(new Request(`${host}/admin`), env)).status, 302);

  const login = await worker.fetch(new Request(`${host}/admin/login`), env);
  assert.equal(login.headers.get('referrer-policy'), 'no-referrer');
  const stateCookie = login.headers.get('set-cookie').split(';')[0];
  const state = new URL(login.headers.get('location')).searchParams.get('state');
  const callback = await worker.fetch(new Request(`${host}/admin/callback?code=test&state=${state}`, { headers: { cookie: stateCookie } }), env);
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get('referrer-policy'), 'no-referrer');
  const adminCookie = callback.headers.get('set-cookie').split(';')[0];
  const dashboard = await worker.fetch(new Request(`${host}/admin`, { headers: { cookie: adminCookie } }), env);
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.headers.get('referrer-policy'), 'same-origin');
  const html = await dashboard.text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)[1];
  const path = html.match(/action="(\/admin\/message\/[^"]+)"/)[1];
  const post = (action, headers = {}, token = csrf) => worker.fetch(new Request(host + path, {
    method: 'POST', headers: { origin: host, cookie: adminCookie, ...headers },
    body: new URLSearchParams({ csrf: token, action })
  }), env);
  const visible = async () => (await (await worker.fetch(new Request(`${host}/api/messages`), env)).json()).messages;
  assert.equal((await post('approved', { cookie: '' })).status, 401);
  for (const invalidOrigin of ['null', '', origin]) {
    assert.equal((await post('approved', { origin: invalidOrigin })).status, 403);
  }
  assert.equal((await post('approved', {}, 'wrong')).status, 403);
  assert.equal(rows[0].status, 'pending');
  for (const action of ['approved', 'rejected', 'delete']) {
    assert.ok(html.includes(`name="action" value="${action}"`));
    response = await post(action);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), host + '/admin');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    if (action === 'delete') assert.equal(rows.length, 0);
    else assert.equal(rows[0].status, action);
    assert.equal((await visible()).length, action === 'approved' ? 1 : 0);
  }
});

test('submissions require correct origin, consent, size, and rate limit', async () => {
  rows.length = 0;
  assert.equal((await submit(message, 'https://evil.example')).status, 403);
  assert.equal((await submit({ ...message, consent: false })).status, 400);
  assert.equal((await submit({ ...message, message: 'x'.repeat(9000) })).status, 413);
  assert.equal((await submit(message)).status, 201);
  assert.equal((await submit(message)).status, 201);
  assert.equal((await submit(message)).status, 201);
  assert.equal((await submit(message)).status, 429);
});

test('a different GitHub user cannot access moderation', async () => {
  const login = await worker.fetch(new Request(`${host}/admin/login`), env);
  const stateCookie = login.headers.get('set-cookie').split(';')[0];
  const state = new URL(login.headers.get('location')).searchParams.get('state');
  githubUserId = 4321;
  const callback = await worker.fetch(new Request(`${host}/admin/callback?code=test&state=${state}`, { headers: { cookie: stateCookie } }), env);
  githubUserId = 1234;
  assert.equal(callback.status, 403);
  assert.equal(callback.headers.get('set-cookie'), null);
});
