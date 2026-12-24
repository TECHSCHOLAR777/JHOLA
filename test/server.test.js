import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-server-'));
Object.assign(process.env, { JHOLA_DATA_DIR: dataDir, AUTH_MODE: 'password', JHOLA_LABS: '1', APP_PASSWORD: 'open sesame', SESSION_SECRET: 'test-secret', NODE_ENV: 'test' });
delete process.env.TINYFISH_API_KEY;

const { createApp } = await import('../server.js');
const jobs = await import('../lib/jobs.js');

let server;
let port;
let ipSeq = 0;
const freshIp = () => `10.0.0.${++ipSeq}`;

function listen(app) {
  return new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
}

function req(method, url, { body, headers = {}, cookie, p = port } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const r = http.request({
      host: '127.0.0.1', port: p, path: url, method,
      headers: {
        'X-Forwarded-For': headers['X-Forwarded-For'] || freshIp(),
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
    }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

async function login() {
  const r = await req('POST', '/api/login', { body: { password: 'open sesame' } });
  assert.equal(r.status, 204);
  return r.headers['set-cookie'][0].split(';')[0];
}

before(async () => { server = await listen(createApp()); port = server.address().port; });
after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('healthz and static are open, with security headers', async () => {
  const h = await req('GET', '/healthz');
  assert.equal(h.status, 200);
  assert.equal(h.text, 'ok');
  assert.match(h.headers['content-security-policy'], /frame-ancestors 'self'/);
  assert.match(h.headers['content-security-policy'], /frame-src [^;]*tinyfish\.io/);
  assert.match(h.headers['content-security-policy'], /frame-src [^;]*https:\/\/\*\.unikraft\.app/);
  assert.equal(h.headers['x-content-type-options'], 'nosniff');
  assert.ok(h.headers['referrer-policy']);
  assert.equal((await req('GET', '/')).status, 200);
});

test('protected routes need a session', async () => {
  for (const [m, u] of [['GET', '/api/jobs'], ['GET', '/api/status'], ['GET', '/api/profile'], ['POST', '/api/jhola'], ['GET', '/api/jobs/x/stream'], ['GET', '/shots/a.jpg'], ['POST', '/api/accounts/window/abc/input']]) {
    const r = await req(m, u, { body: m === 'POST' ? {} : undefined });
    assert.equal(r.status, 401, `${m} ${u}`);
    assert.deepEqual(r.json, { error: 'Sign in needed', code: 'auth' });
  }
  const me = await req('GET', '/api/me');
  assert.equal(me.status, 200);
  assert.deepEqual(me.json, { authed: false, authMode: 'password', authRequired: true });
});

test('login, session cookie, logout', async () => {
  const wrong = await req('POST', '/api/login', { body: { password: 'nope' } });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.json, { error: 'Wrong password', code: 'bad_password' });

  const ok = await req('POST', '/api/login', { body: { password: 'open sesame' } });
  assert.equal(ok.status, 204);
  const set = ok.headers['set-cookie'][0];
  assert.match(set, /^jhola_sid=/);
  assert.match(set, /HttpOnly/i);
  assert.match(set, /SameSite=Strict/i);
  assert.match(set, /Max-Age=2592000/);
  assert.doesNotMatch(set, /Secure/); // plain http here
  const cookie = set.split(';')[0];

  assert.deepEqual((await req('GET', '/api/me', { cookie })).json, { authed: true, authMode: 'password', authRequired: true });
  assert.equal((await req('GET', '/api/jobs', { cookie })).status, 200);

  const tampered = cookie.slice(0, -2) + (cookie.endsWith('AA') ? 'BB' : 'AA');
  assert.equal((await req('GET', '/api/jobs', { cookie: tampered })).status, 401);

  assert.equal((await req('POST', '/api/logout', { cookie })).status, 204);
  assert.equal((await req('GET', '/api/jobs', { cookie })).status, 401);
});

test('cookie is Secure behind an HTTPS proxy', async () => {
  const r = await req('POST', '/api/login', { body: { password: 'open sesame' }, headers: { 'X-Forwarded-Proto': 'https' } });
  assert.match(r.headers['set-cookie'][0], /Secure/);
  assert.match(r.headers['strict-transport-security'] || '', /max-age/);
});

test('login is throttled per IP after 5 wrong tries', async () => {
  const ip = '10.9.9.9';
  for (let i = 0; i < 5; i++) {
    assert.equal((await req('POST', '/api/login', { body: { password: 'x' }, headers: { 'X-Forwarded-For': ip } })).status, 401);
  }
  const blocked = await req('POST', '/api/login', { body: { password: 'open sesame' }, headers: { 'X-Forwarded-For': ip } });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.json.code, 'rate_limited');
  assert.ok(Number(blocked.headers['retry-after']) > 0);
  // Another IP is unaffected.
  assert.equal((await req('POST', '/api/login', { body: { password: 'open sesame' } })).status, 204);
});

test('cross-site writes are refused', async () => {
  const cookie = await login();
  const evil = await req('POST', '/api/jhola/parse', { cookie, body: { text: 'doodh' }, headers: { Origin: 'https://evil.example' } });
  assert.equal(evil.status, 403);
  assert.equal(evil.json.code, 'bad_origin');
  const same = await req('POST', '/api/jhola/parse', { cookie, body: { text: 'doodh' }, headers: { Origin: `http://127.0.0.1:${port}` } });
  assert.equal(same.status, 200);
});

test('one job at a time, cancel rejects the pending approval', async () => {
  const cookie = await login();
  let answer;
  const job = jobs.runChore('price_hunt', { product: 'test' }, 'test job', async (ctx) => {
    answer = await ctx.askApproval({ kind: 'test' });
    return { status: answer.approved ? 'done' : 'cancelled' };
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(jobs.getJob(job.id).status, 'awaiting_approval');

  const busy = await req('POST', '/api/price-hunt', { cookie, body: { product: 'atta' } });
  assert.equal(busy.status, 409);
  assert.deepEqual(busy.json, { error: 'Another job is running', code: 'busy', jobId: job.id });
  const busyJhola = await req('POST', '/api/jhola', { cookie, body: { items: [{ name: 'sugar' }] } });
  assert.equal(busyJhola.status, 409);

  const cancelled = await req('POST', `/api/jobs/${job.id}/cancel`, { cookie });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.json.id, job.id);
  assert.equal(cancelled.json.status, 'cancelled');
  assert.equal(cancelled.json.ok, true);
  await new Promise((r) => setImmediate(r));
  assert.equal(answer.approved, false);
  assert.equal(jobs.activeJobs().length, 0);

  assert.equal((await req('POST', '/api/jobs/nope/cancel', { cookie })).status, 404);
});

test('status reports keyValid false without a working key', async () => {
  const cookie = await login();
  const r = await req('GET', '/api/status', { cookie });
  assert.equal(r.status, 200);
  assert.equal(r.json.ready, false);
  assert.equal(r.json.keyValid, false);
});

test('errors to clients are short; bad JSON is a 400', async () => {
  const cookie = await login();
  const r = await new Promise((resolve) => {
    const body = '{not json';
    const q = http.request({ host: '127.0.0.1', port, path: '/api/jhola/parse', method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json', 'Content-Length': body.length } }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(t) }));
    });
    q.end(body);
  });
  assert.equal(r.status, 400);
  assert.equal(r.json.code, 'bad_request');
  assert.doesNotMatch(JSON.stringify(r.json), /Unexpected|position|SyntaxError/);
  // Missing body is fine (req.body defaults to {}).
  assert.equal((await req('POST', '/api/jhola/parse', { cookie })).status, 200);
});

test('caretaker PIN: legacy hash verifies once and is upgraded; unlock is throttled', async () => {
  const cookie = await login();
  const legacy = crypto.createHash('sha256').update('errand:1234').digest('hex');
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({ pinHash: legacy }));
  const ok = await req('POST', '/api/settings/unlock', { cookie, body: { pin: '1234' } });
  assert.deepEqual(ok.json, { ok: true });
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
  assert.ok(saved.pinSalt);
  assert.notEqual(saved.pinHash, legacy);
  assert.deepEqual((await req('POST', '/api/settings/unlock', { cookie, body: { pin: '1234' } })).json, { ok: true });

  const ip = '10.8.8.8';
  for (let i = 0; i < 5; i++) {
    const r = await req('POST', '/api/settings/unlock', { cookie, body: { pin: '0000' }, headers: { 'X-Forwarded-For': ip } });
    assert.equal(r.status, 403);
    assert.equal(r.json.ok, false);
  }
  const blocked = await req('POST', '/api/settings/unlock', { cookie, body: { pin: '1234' }, headers: { 'X-Forwarded-For': ip } });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.json.code, 'rate_limited');
});

test('without APP_PASSWORD: auth off, but only localhost may connect', async () => {
  const s = await listen(createApp({ NODE_ENV: 'development' }));
  const p = s.address().port;
  try {
    assert.deepEqual((await req('GET', '/api/me', { p })).json, { authed: true, authMode: 'none', authRequired: false });
    assert.equal((await req('GET', '/api/jobs', { p, headers: { Host: `localhost:${p}` } })).status, 200);
    const lan = await req('GET', '/api/jobs', { p, headers: { Host: 'evil.example' } });
    assert.equal(lan.status, 403);
    assert.equal((await req('GET', '/healthz', { p, headers: { Host: 'evil.example' } })).status, 200);
  } finally { s.close(); }
  assert.throws(() => createApp({ NODE_ENV: 'production' }), /SERVER_PEPPER/); // production defaults to byok
  assert.throws(() => createApp({ NODE_ENV: 'production', AUTH_MODE: 'password' }), /APP_PASSWORD/);
  assert.throws(() => createApp({ NODE_ENV: 'production', AUTH_MODE: 'none' }), /local use only/);
  assert.throws(() => createApp({ AUTH_MODE: 'bogus' }), /AUTH_MODE/);
});
