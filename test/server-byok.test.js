// Bring-your-own-key mode: sessions, isolation between two keys, key never on disk.
// TinyFish is mocked (global fetch); nothing here makes a paid call.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-byok-'));
const PEPPER = 'test-pepper';
const ENV_KEY = 'env-key-must-not-be-used';
Object.assign(process.env, { JHOLA_DATA_DIR: dataDir, AUTH_MODE: 'byok', JHOLA_LABS: '1', SERVER_PEPPER: PEPPER, SESSION_SECRET: 's', NODE_ENV: 'test', TINYFISH_API_KEY: ENV_KEY });

const ALICE = 'tf_alice_key_0001';
const BOB = 'tf_bob_key_000002';
const uidOf = (k) => crypto.createHmac('sha256', PEPPER).update(k).digest('hex').slice(0, 16);

const realFetch = globalThis.fetch;
const keysSeen = [];
globalThis.fetch = async (url, init = {}) => {
  const key = init.headers?.['X-API-Key'];
  keysSeen.push(key);
  if (String(url).endsWith('/v1/wallet')) {
    if (key === ALICE) return new Response(JSON.stringify({ available_balance: 11, currency: 'USD' }), { status: 200 });
    if (key === BOB) return new Response(JSON.stringify({ available_balance: 22, currency: 'USD' }), { status: 200 });
    return new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401 });
  }
  return new Response(JSON.stringify({ results: [] }), { status: 200 });
};

const { createApp } = await import('../server.js');
const jobs = await import('../lib/jobs.js');
const { runAs } = await import('../lib/context.js');
const store = await import('../lib/store.js');

let server;
let port;
let ipSeq = 0;

function req(method, url, { body, headers = {}, cookie } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const r = http.request({
      host: '127.0.0.1', port, path: url, method,
      headers: {
        'X-Forwarded-For': `10.1.0.${++ipSeq % 250}`,
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
    }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, headers: res.headers, text, json }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

async function signIn(apiKey) {
  const r = await req('POST', '/api/session', { body: { apiKey } });
  assert.equal(r.status, 204);
  return r.headers['set-cookie'][0].split(';')[0];
}

let alice;
let bob;
before(async () => {
  server = await new Promise((resolve) => { const s = createApp().listen(0, '127.0.0.1', () => resolve(s)); });
  port = server.address().port;
  alice = await signIn(ALICE);
  bob = await signIn(BOB);
});
after(() => { server.close(); globalThis.fetch = realFetch; fs.rmSync(dataDir, { recursive: true, force: true }); });

test('me, wrong key, password route absent', async () => {
  assert.deepEqual((await req('GET', '/api/me')).json, { authed: false, authMode: 'byok', authRequired: true });
  assert.deepEqual((await req('GET', '/api/me', { cookie: alice })).json, { authed: true, authMode: 'byok', authRequired: true });
  const bad = await req('POST', '/api/session', { body: { apiKey: 'tf_wrong_key_99' } });
  assert.equal(bad.status, 401);
  assert.deepEqual(bad.json, { error: 'That key did not work', code: 'bad_key' });
  assert.equal((await req('POST', '/api/session', { body: { apiKey: 'x' } })).json.code, 'bad_key');
  assert.equal((await req('POST', '/api/login', { body: { password: 'x' } })).status, 404);
  assert.equal((await req('GET', '/api/jobs')).status, 401);
});

test('key check is throttled per IP', async () => {
  const ip = '10.77.0.1';
  for (let i = 0; i < 5; i++) await req('POST', '/api/session', { body: { apiKey: 'tf_wrong_key_99' }, headers: { 'X-Forwarded-For': ip } });
  const r = await req('POST', '/api/session', { body: { apiKey: ALICE }, headers: { 'X-Forwarded-For': ip } });
  assert.equal(r.status, 429);
  assert.equal(r.json.code, 'rate_limited');
});

test('status is per user, from their own wallet', async () => {
  assert.equal((await req('GET', '/api/status', { cookie: alice })).json.balance, 11);
  assert.equal((await req('GET', '/api/status', { cookie: bob })).json.balance, 22);
});

test('jobs are private to their owner, and the busy guard is per user', async () => {
  const job = runAs({ uid: uidOf(ALICE), key: ALICE }, () => jobs.runChore('price_hunt', { product: 'atta' }, 'alice job', (ctx) => ctx.askApproval({ kind: 'x' }).then(() => ({ status: 'done' }))));
  await new Promise((r) => setImmediate(r));
  assert.equal(job.owner, uidOf(ALICE));

  assert.equal((await req('GET', '/api/jobs', { cookie: alice })).json.length, 1);
  assert.equal((await req('GET', '/api/jobs', { cookie: bob })).json.length, 0);
  for (const [m, u] of [['GET', `/api/jobs/${job.id}`], ['GET', `/api/jobs/${job.id}/stream`], ['POST', `/api/jobs/${job.id}/cancel`], ['POST', `/api/jobs/${job.id}/rerun`]]) {
    assert.equal((await req(m, u, { cookie: bob })).status, 404, `${m} ${u}`);
  }
  assert.equal((await req('POST', `/api/jobs/${job.id}/approve`, { cookie: bob, body: { approved: true } })).json.ok, false);
  assert.equal((await req('DELETE', `/api/jobs/${job.id}`, { cookie: bob })).json.ok, false);
  assert.equal(job.status, 'awaiting_approval');

  const busy = await req('POST', '/api/price-hunt', { cookie: alice, body: { product: 'dal' } });
  assert.equal(busy.status, 409);
  assert.equal(busy.json.jobId, job.id);

  // Bob is not blocked by Alice, and his job uses his own key.
  keysSeen.length = 0;
  const started = await req('POST', '/api/price-hunt', { cookie: bob, body: { product: 'dal' } });
  assert.equal(started.status, 200);
  const bobJob = jobs.getJob(started.json.id);
  assert.equal(bobJob.owner, uidOf(BOB));
  for (let i = 0; i < 50 && !bobJob.finishedAt; i++) await new Promise((r) => setTimeout(r, 20));
  await req('POST', `/api/jobs/${bobJob.id}/cancel`, { cookie: bob });
  assert.ok(keysSeen.length > 0, 'bob job called TinyFish');
  assert.ok(keysSeen.every((k) => k === BOB), `keys used: ${[...new Set(keysSeen)].join(',')}`);

  assert.equal((await req('POST', `/api/jobs/${job.id}/cancel`, { cookie: alice })).json.status, 'cancelled');
});

test('profile, accounts and screenshots are per user', async () => {
  await req('PUT', '/api/profile', { cookie: alice, body: { full_name: 'Alice', pincode: '110001' } });
  assert.equal((await req('GET', '/api/profile', { cookie: alice })).json.full_name, 'Alice');
  assert.deepEqual((await req('GET', '/api/profile', { cookie: bob })).json, {});

  store.writeJSON('accounts.json', { zepto: { profileId: 'p1', connectedAt: 1 } }, uidOf(ALICE));
  const conn = (list) => list.find((a) => a.app === 'zepto').connected;
  assert.equal(conn((await req('GET', '/api/accounts', { cookie: alice })).json), true);
  assert.equal(conn((await req('GET', '/api/accounts', { cookie: bob })).json), false);

  const shot = `${crypto.randomUUID()}.jpg`;
  fs.writeFileSync(path.join(store.shotsDir(uidOf(ALICE)), shot), 'jpg');
  assert.equal((await req('GET', `/shots/${shot}`, { cookie: alice })).status, 200);
  assert.equal((await req('GET', `/shots/${shot}`, { cookie: bob })).status, 404);
  assert.equal((await req('GET', `/shots/${shot}`)).status, 401);
  assert.equal((await req('GET', '/shots/..%2Fprofile.json', { cookie: alice })).status, 404);
});

test('no API key is ever written to disk', async () => {
  jobs.flushJobs();
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = walk(dataDir);
  assert.ok(files.some((f) => f.endsWith('jobs.json')));
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const k of [ALICE, BOB, ENV_KEY]) assert.ok(!text.includes(k), `${k} found in ${path.relative(dataDir, f)}`);
  }
});

test('sign out ends the session', async () => {
  const c = await signIn(ALICE);
  assert.equal((await req('DELETE', '/api/session', { cookie: c })).status, 204);
  assert.equal((await req('GET', '/api/jobs', { cookie: c })).status, 401);
  assert.equal((await req('GET', '/api/jobs', { cookie: alice })).status, 200); // other sessions unaffected
});
