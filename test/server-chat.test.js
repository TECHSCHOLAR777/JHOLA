// Chat routes and demo mode. Nothing here reaches the network: global fetch is faked.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-chat-'));
const PEPPER = 'test-pepper';
Object.assign(process.env, { JHOLA_DATA_DIR: dataDir, NODE_ENV: 'test', ANTHROPIC_API_KEY: 'sk-test-owner' });
delete process.env.TINYFISH_API_KEY;
delete process.env.JHOLA_DEMO;

const realFetch = globalThis.fetch;
const fetched = [];
let onModelCall = null; // set by a test to hold a Claude reply open
globalThis.fetch = async (url) => {
  fetched.push(String(url));
  if (onModelCall) await onModelCall();
  return new Response(JSON.stringify({ content: [{ type: 'text', text: 'Namaste.' }], stop_reason: 'end_turn' }), { status: 200 });
};

const { createApp } = await import('../server.js');
const jobs = await import('../lib/jobs.js');

const ALICE = 'tf_alice_key_0001';
const BOB = 'tf_bob_key_000002';
const uidOf = (k) => crypto.createHmac('sha256', PEPPER).update(k).digest('hex').slice(0, 16);

const listen = (env, opts) => new Promise((resolve) => { const s = createApp(env, opts).listen(0, '127.0.0.1', () => resolve(s)); });
let demo; // byok + demo
let home; // one household, Claude engine

function req(server, method, url, { body, cookie } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const r = http.request({
      host: '127.0.0.1', port: server.address().port, path: url, method,
      headers: {
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
    }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, json }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

async function signIn(apiKey) {
  const r = await new Promise((resolve, reject) => {
    const data = JSON.stringify({ apiKey });
    const q = http.request({ host: '127.0.0.1', port: demo.address().port, path: '/api/session', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': data.length } }, resolve);
    q.on('error', reject);
    q.end(data);
  });
  r.resume();
  assert.equal(r.statusCode, 204);
  return r.headers['set-cookie'][0].split(';')[0];
}

const say = (server, text, cookie) => req(server, 'POST', '/api/chat', { body: { text }, cookie });

let alice;
let bob;
before(async () => {
  demo = await listen({ AUTH_MODE: 'byok', JHOLA_DEMO: '1', JHOLA_LABS: '1', SERVER_PEPPER: PEPPER }, { validateKey: async () => {} });
  home = await listen({ AUTH_MODE: 'none' });
  alice = await signIn(ALICE);
  bob = await signIn(BOB);
});
after(async () => {
  for (const j of jobs.activeJobs()) await jobs.cancelJob(j.id);
  demo.close();
  home.close();
  jobs.flushJobs();
  globalThis.fetch = realFetch;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('demo chat: two turns start exactly one job, none in the first; byok stays on rules', async () => {
  assert.equal((await say(demo, '   ', alice)).status, 400);
  assert.equal((await req(demo, 'GET', '/api/chat', { cookie: alice })).json.engine, 'rules');

  const first = await say(demo, 'sugar 2 kg, atta 5kg', alice);
  assert.equal(first.status, 200);
  assert.equal(first.json.jobId, null);
  assert.ok(first.json.items.length >= 2);
  assert.equal(jobs.listJobs(uidOf(ALICE)).length, 0);

  const second = await say(demo, 'haan', alice);
  assert.equal(second.status, 200);
  assert.ok(second.json.jobId);
  assert.equal(second.json.items, null);
  assert.equal(jobs.listJobs(uidOf(ALICE)).length, 1);
  assert.equal(jobs.getJob(second.json.jobId).owner, uidOf(ALICE));
});

test('byok users cannot see each other\'s chat or job', async () => {
  const mine = (await req(demo, 'GET', '/api/chat', { cookie: alice })).json;
  const theirs = (await req(demo, 'GET', '/api/chat', { cookie: bob })).json;
  assert.equal(mine.messages.length, 4);
  assert.deepEqual([theirs.messages, theirs.items, theirs.jobId], [[], null, null]);
  assert.equal((await req(demo, 'GET', `/api/jobs/${mine.jobId}`, { cookie: bob })).status, 404);

  assert.equal((await req(demo, 'DELETE', '/api/chat', { cookie: bob })).status, 200);
  assert.equal((await req(demo, 'GET', '/api/chat', { cookie: alice })).json.messages.length, 4);
});

test('a pasted OTP is never written to chat.json, and the log is capped', async () => {
  const refused = await req(demo, 'POST', '/api/chat', { cookie: bob, body: { text: 'my otp is 482913' } });
  assert.deepEqual([refused.status, refused.json.code], [400, 'secret']);
  const file = path.join(dataDir, 'users', uidOf(BOB), 'chat.json');
  assert.doesNotMatch(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '', /482913/);
  assert.deepEqual((await req(demo, 'GET', '/api/chat', { cookie: bob })).json.messages, []);
  for (let i = 0; i < 22; i++) await say(demo, 'namaste', bob);
  assert.equal((await req(demo, 'GET', '/api/chat', { cookie: bob })).json.messages.length, 40);
  await req(demo, 'DELETE', '/api/chat', { cookie: bob });
  assert.deepEqual((await req(demo, 'GET', '/api/chat', { cookie: bob })).json.messages, []);
});

test('demo: no key needed, blocked routes, and no fetch at all', async () => {
  const get = async (u) => (await req(demo, 'GET', u, { cookie: alice })).json;
  assert.deepEqual(await get('/api/status'), { ready: true, keyValid: true, wallet: null, demo: true });
  assert.equal((await get('/api/settings')).demo, true);
  assert.equal((await get('/api/accounts')).length, 3);
  assert.equal((await req(home, 'GET', '/api/settings')).json.demo, false);
  for (const [m, u, body] of [
    ['POST', '/api/accounts/zepto/open', {}],
    ['GET', '/api/accounts/window/abc/frame'],
    ['POST', '/api/accounts/window/abc/input', {}],
    ['POST', '/api/accounts/window/abc/close', {}],
    ['DELETE', '/api/accounts/zepto'],
    ['POST', '/api/order', { text: 'doodh' }],
    ['POST', '/api/price-hunt', { product: 'atta' }],
    ['POST', '/api/form-fill', { url: 'https://example.com' }],
  ]) {
    const r = await req(demo, m, u, { cookie: alice, body });
    assert.equal(r.status, 403, `${m} ${u}`);
    assert.equal(r.json.code, 'demo');
  }
  assert.deepEqual(fetched, []);
});

test('Claude engine: an overlapping message gets 409 busy', async () => {
  assert.equal((await req(home, 'GET', '/api/chat')).json.engine, 'claude');
  let release;
  const gate = new Promise((r) => { release = r; });
  const reached = new Promise((r) => { onModelCall = () => { r(); return gate; }; });
  const first = say(home, 'aaj khane mein kya banau');
  await reached;
  const second = await say(home, 'hello again');
  assert.equal(second.status, 409);
  assert.equal(second.json.code, 'busy');
  assert.equal((await req(home, 'DELETE', '/api/chat')).status, 409);
  onModelCall = null;
  release();
  assert.equal((await first).json.reply, 'Namaste.');
  assert.equal((await say(home, 'aur kya')).status, 200);
  assert.ok(fetched.every((u) => u.startsWith('https://api.anthropic.com/')));
});

test('asked for a stream, the chat sends status, pieces of text and the whole answer', async () => {
  await req(demo, 'DELETE', '/api/chat', { cookie: bob });
  const { status, type, text } = await new Promise((resolve, reject) => {
    const data = JSON.stringify({ text: 'sugar 2 kg' });
    const q = http.request({ host: '127.0.0.1', port: demo.address().port, path: '/api/chat', method: 'POST', headers: { Cookie: bob, Accept: 'text/event-stream', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], text: body }));
    });
    q.on('error', reject);
    q.end(data);
  });
  assert.equal(status, 200);
  assert.match(type, /^text\/event-stream/);
  const events = text.split('\n\n').filter(Boolean).map((e) => JSON.parse(e.replace(/^data: /, '')));
  const done = events.at(-1);
  assert.equal(done.kind, 'done');
  assert.equal(events[0].kind, 'status');
  assert.ok(events.filter((e) => e.kind === 'text').length > 3);
  assert.equal(events.filter((e) => e.kind === 'text').map((e) => e.delta).join(''), done.reply);
  assert.equal(done.items[0].name, 'sugar');
});
