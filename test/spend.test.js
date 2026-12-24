// Paid runs: counted, limited and safe to crash. fetch is a counting fake: no network, no paid call.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-spend-'));
const uid = 'a'.repeat(16);
Object.assign(process.env, { JHOLA_DATA_DIR: dataDir, TINYFISH_API_KEY: 'test-key', NODE_ENV: 'test', JHOLA_LABS: '1' });
const file = (name) => path.join(dataDir, name);
const readFile = (name) => JSON.parse(fs.readFileSync(file(name), 'utf8'));

// Seeded before the modules load: what a crash leaves behind.
const old = (id, extra) => ({ id, type: 'jhola', title: 't', status: 'running', createdAt: 1, events: [], usage: { agentSteps: 0, browserSeconds: 0 }, input: {}, ...extra });
fs.writeFileSync(file('jobs.json'), JSON.stringify([
  old('filling', { runIds: ['run-a', 'run-b'], approval: { kind: 'basket_plan', answered: 'approved' } }),
  old('checking', { runIds: ['run-c'] }),
]));
fs.mkdirSync(file(`users/${uid}`), { recursive: true });
fs.writeFileSync(file(`users/${uid}/jobs.json`), JSON.stringify([old('visitor', { runIds: ['run-secret'] })]));

const calls = [];
const logs = [];
let handler = () => new Response('{}');
const real = { fetch: globalThis.fetch, warn: console.warn, error: console.error };
globalThis.fetch = async (url, init = {}) => { calls.push({ url: String(url), method: init.method || 'GET', key: init.headers?.['X-API-Key'] }); return handler(String(url), init); };
console.warn = (...a) => logs.push(a.join(' '));
console.error = (...a) => logs.push(a.join(' '));
const isPaid = (c) => c.method === 'POST' && /run-sse|api\.browser\.tinyfish|\/setup-session$/.test(c.url);
const paid = () => calls.filter(isPaid).length;

const jobs = await import('../lib/jobs.js');
const tf = await import('../lib/tinyfish.js');
const spending = await import('../lib/spend.js');
const { createApp } = await import('../server.js');

let server;
let ip = 0;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
function req(method, url, body, p = server.address().port) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port: p, path: url, method, headers: { 'X-Forwarded-For': `10.1.0.${++ip}`, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, json }); });
    });
    r.on('error', reject);
    r.end(data ?? undefined);
  });
}
const listen = (app) => new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
const useUp = (runs = 40) => fs.writeFileSync(file('spend.json'), JSON.stringify({ day: spending.today(), runs }));
const reset = () => fs.rmSync(file('spend.json'), { force: true });

before(async () => { server = await listen(createApp()); });
after(() => { server.close(); Object.assign(globalThis, { fetch: real.fetch }); Object.assign(console, { warn: real.warn, error: real.error }); fs.rmSync(dataDir, { recursive: true, force: true }); });

// ---------- after a crash ----------
test('leftover runs of the owner are cancelled; a visitor without a key is only counted in the log', async () => {
  await tick(20);
  const cancelled = calls.filter((c) => c.url.endsWith('/cancel'));
  assert.deepEqual(cancelled.map((c) => c.url.split('/').at(-2)).sort(), ['run-a', 'run-b', 'run-c']);
  assert.ok(cancelled.every((c) => c.key === 'test-key'));
  const line = logs.find((l) => l.includes('could not be stopped'));
  assert.match(line, /1 run/);
  assert.ok(!logs.join(' ').includes('run-secret') && !logs.join(' ').includes(uid));
  assert.equal(jobs.getJob('filling').runIds, undefined);
});

test('a job that was filling tells the user to check the cart; nothing resumes', () => {
  assert.equal(jobs.getJob('filling').status, 'interrupted');
  assert.match(jobs.getJob('filling').result.message, /check your cart before you pay/i);
  assert.doesNotMatch(jobs.getJob('checking').result?.message || '', /cart/i);
  assert.equal(paid(), 0);
});

// ---------- the count ----------
test('count is per India day, limited, and capped by settings between 5 and 200', () => {
  reset();
  assert.equal(spending.today(Date.parse('2026-12-25T18:29:00Z')), '2026-12-25');
  assert.equal(spending.today(Date.parse('2026-12-25T18:30:00Z')), '2026-12-26');
  assert.equal(spending.left(), 40);
  spending.spend('agent');
  assert.equal(readFile('spend.json').runs, 1);
  useUp();
  assert.equal(spending.left(), 0);
  assert.throws(() => spending.spend('agent'), (e) => e.status === 429 && e.code === 'daily_limit' && e.expose);
  assert.equal(readFile('spend.json').runs, 40);
  fs.writeFileSync(file('spend.json'), JSON.stringify({ day: '2000-01-01', runs: 40 }));
  assert.equal(spending.left(), 40);
  for (const [dailyRuns, want] of [[5, 5], [200, 200], [4, 40], [201, 40], ['9', 40]]) {
    fs.writeFileSync(file('settings.json'), JSON.stringify({ dailyRuns }));
    assert.equal(spending.left(), want, String(dailyRuns));
  }
  fs.rmSync(file('settings.json'));
});

test('a broken or wrong-shaped spend file fails closed and is left in place', () => {
  for (const bad of ['{ broken', '[]', 'null', '{"day":1,"runs":0}', `{"day":"${spending.today()}","runs":-3}`]) {
    fs.writeFileSync(file('spend.json'), bad);
    assert.equal(spending.left(), 0, bad);
    assert.throws(() => spending.spend('agent'), (e) => e.code === 'daily_limit', bad);
    assert.equal(fs.readFileSync(file('spend.json'), 'utf8'), bad);
  }
  reset();
});

test('deleting jobs does not change the count', async () => {
  useUp(3);
  await jobs.deleteJob('checking');
  assert.equal(spending.left(), 37);
});

test('paid POSTs are counted once, and retried only after 429', async () => {
  reset();
  const start = paid();
  handler = () => new Response('{}', { status: 500 });
  await assert.rejects(tf.createBrowser({}), { status: 500 });
  handler = () => { throw new Error('socket hang up'); };
  await assert.rejects(tf.createBrowser({}), { code: 'NETWORK' });
  await assert.rejects(tf.startProfileSetup('p', {}), { code: 'NETWORK' });
  await assert.rejects(tf.runAgent({}), { code: 'NETWORK' });
  assert.equal(paid() - start, 4);
  assert.equal(readFile('spend.json').runs, 4);
  let n = 0;
  handler = () => (++n === 1 ? new Response('{}', { status: 429, headers: { 'retry-after': '0.01' } }) : new Response('{"session_id":"s"}'));
  assert.equal((await tf.createBrowser({})).session_id, 's');
  assert.equal(paid() - start, 6);
  assert.equal(readFile('spend.json').runs, 5);
  handler = () => new Response('{}');
});

test('over the limit no paid call leaves; free calls are not counted', async () => {
  useUp();
  const start = paid();
  await assert.rejects(tf.createBrowser({}), { code: 'daily_limit' });
  await assert.rejects(tf.runAgent({}), { code: 'daily_limit' });
  await assert.rejects(tf.startProfileSetup('p', {}), { code: 'daily_limit' });
  await tf.search('atta');
  await tf.fetchPages(['https://example.com']);
  await tf.getWallet();
  assert.equal(paid(), start);
  assert.equal(readFile('spend.json').runs, 40);
  reset();
});

test('a live run id is on disk as soon as it is known, and removed when the run ends', async () => {
  reset();
  let push;
  let end;
  handler = (url) => (url.includes('run-sse')
    ? new Response(new ReadableStream({ start(c) { push = (e) => c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(e)}\n`)); end = () => c.close(); } }))
    : new Response('{}'));
  const job = jobs.runChore('jhola', {}, 't', async () => { await tf.runAgent({}); return { status: 'done' }; });
  await tick(10);
  push({ type: 'STARTED', run_id: 'live-1' });
  await tick(10);
  assert.deepEqual(readFile('jobs.json').find((j) => j.id === job.id).runIds, ['live-1']);
  push({ type: 'COMPLETE', status: 'COMPLETED', run_id: 'live-1' });
  end();
  await tick(30);
  assert.equal(job.status, 'done');
  assert.equal(job.runIds, undefined);
  assert.equal(readFile('jobs.json').find((j) => j.id === job.id).runIds, undefined);
  handler = () => new Response('{}');
});

// ---------- routes ----------
const SPENDS = [
  'POST /api/price-hunt', 'POST /api/form-fill', 'POST /api/jhola', 'POST /api/chat', 'POST /api/order',
  'POST /api/jobs/:id/rerun', 'POST /api/jobs/:id/approve', 'POST /api/accounts/:app/open',
];
const FREE = [
  'POST /api/login', 'POST /api/session', 'DELETE /api/session', 'POST /api/logout', 'POST /api/jhola/parse',
  'POST /api/accounts/window/:sid/input', 'POST /api/accounts/window/:sid/close', 'DELETE /api/accounts/:app',
  'POST /api/order/parse', 'DELETE /api/chat', 'PUT /api/settings', 'POST /api/settings/unlock',
  'POST /api/jobs/:id/cancel', 'DELETE /api/jobs/:id', 'POST /api/jobs/:id/ordered', 'PUT /api/profile', 'POST /api/export', 'POST /api/delete-everything',
];

test('every POST, PUT and DELETE route is marked "spends" or "free"', () => {
  const found = createApp().router.stack.filter((l) => l.route)
    .flatMap((l) => Object.keys(l.route.methods).filter((m) => ['post', 'put', 'delete', '_all'].includes(m)).map((m) => `${m.toUpperCase()} ${l.route.path}`));
  assert.deepEqual(found.sort(), [...SPENDS, ...FREE].sort());
});

test('"spends" routes with a used-up limit make no paid call', async () => {
  useUp();
  const start = paid();
  const prior = jobs.runChore('jhola', { items: [{ name: 'sugar' }], apps: ['zepto'] }, 't', async () => ({ status: 'done' }));
  await tick();
  const send = {
    'POST /api/price-hunt': ['/api/price-hunt', { product: 'atta' }],
    'POST /api/form-fill': ['/api/form-fill', { url: 'https://example.com' }],
    'POST /api/jhola': ['/api/jhola', { items: [{ name: 'sugar' }] }],
    'POST /api/order': ['/api/order', { text: 'doodh' }],
    'POST /api/jobs/:id/rerun': [`/api/jobs/${prior.id}/rerun`, {}],
    'POST /api/accounts/:app/open': ['/api/accounts/zepto/open', {}],
  };
  handler = (url) => new Response(url.endsWith('/v1/profiles') ? '{"id":"prof"}' : '{}');
  for (const [route, [url, body]] of Object.entries(send)) {
    const r = await req('POST', url, body);
    assert.deepEqual([r.status, r.json.code], [429, 'daily_limit'], route);
    assert.match(r.json.error, /today/i);
  }
  // An open question is answered before the limit is even looked at.
  const asked = await req('POST', '/api/jhola', { items: [{ name: 'milk' }] });
  assert.deepEqual([asked.status, asked.json.code], [422, 'needs_answers']);
  await req('POST', '/api/chat', { text: 'doodh' });
  await req('POST', '/api/chat', { text: 'yes' });

  // Approving starts the fill: the refusal comes from the client itself.
  const job = jobs.runChore('jhola', {}, 't', async (ctx) => { await ctx.askApproval({ kind: 'x' }); await tf.runAgent({}); return { status: 'done' }; });
  await tick();
  assert.equal((await req('POST', `/api/jobs/${job.id}/approve`, { approved: true })).status, 200);
  await tick(20);
  assert.equal(job.status, 'failed');
  assert.match(job.result.error, /today/i);
  assert.deepEqual(Object.keys(send).concat('POST /api/chat', 'POST /api/jobs/:id/approve').sort(), [...SPENDS].sort());
  assert.equal(paid(), start);
  handler = () => new Response('{}');
  reset();
});

test('Order, Compare and Forms are off without JHOLA_LABS, also through rerun', async () => {
  const off = await listen(createApp({ NODE_ENV: 'test' }));
  const p = off.address().port;
  const kept = jobs.runChore('order', { text: 'doodh' }, 't', async () => ({ status: 'done' }));
  await tick();
  try {
    for (const [url, body] of [['/api/price-hunt', { product: 'atta' }], ['/api/form-fill', { url: 'https://example.com' }], ['/api/order', { text: 'doodh' }], ['/api/order/parse', { text: 'doodh' }], [`/api/jobs/${kept.id}/rerun`, {}]]) {
      const r = await req('POST', url, body, p);
      assert.deepEqual([r.status, r.json.code], [404, 'off'], url);
    }
    assert.equal((await req('GET', '/api/settings', undefined, p)).json.labs, false);
    assert.equal((await req('GET', '/api/settings')).json.labs, true);
  } finally { off.close(); }
});

test('Order refuses an avoided item before spending', async () => {
  reset();
  const start = calls.length;
  assert.equal((await req('PUT', '/api/settings', { limits: { avoid: ['chips'] }, dailyRuns: 12 })).json.dailyRuns, 12);
  assert.equal((await req('PUT', '/api/settings', { dailyRuns: 3 })).json.dailyRuns, 12);
  const r = await req('POST', '/api/order', { text: '2 chips and doodh from amazon' });
  assert.deepEqual([r.status, r.json.code], [403, 'avoid_item']);
  assert.equal(calls.length, start);
  fs.rmSync(file('settings.json'));
});

test('the demo is not limited', async () => {
  useUp();
  const start = calls.length;
  const demo = await listen(createApp({ NODE_ENV: 'test', JHOLA_DEMO: '1' }));
  try {
    const r = await req('POST', '/api/jhola', { items: [{ name: 'sugar' }] }, demo.address().port);
    assert.equal(r.status, 200);
    await jobs.cancelJob(r.json.id);
    assert.equal(calls.length, start);
  } finally { demo.close(); reset(); }
});
