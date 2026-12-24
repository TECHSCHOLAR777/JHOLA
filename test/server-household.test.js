// Family limits, price reuse and household routes, over HTTP in demo mode.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-household-'));
const PEPPER = 'test-pepper';
Object.assign(process.env, { JHOLA_DATA_DIR: dataDir, NODE_ENV: 'test' });
delete process.env.TINYFISH_API_KEY;
delete process.env.JHOLA_DEMO;

const { createApp } = await import('../server.js');
const jobs = await import('../lib/jobs.js');
const { setDemoDelay } = await import('../lib/demo.js');
setDemoDelay(0);

const PIN = '907531';
const ITEMS = [{ id: 'a', name: 'milk', quantity: 2, unit: 'pc' }, { id: 'b', name: 'atta', quantity: 5000, unit: 'g' }];
const uidOf = (k) => crypto.createHmac('sha256', PEPPER).update(k).digest('hex').slice(0, 16);

let server;
let base;
let alice;
let bob;
const logged = [];
const real = { log: console.log, warn: console.warn, error: console.error };

async function call(cookie, method, url, body) {
  const r = await fetch(base + url, { method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
}
async function signIn(apiKey) {
  const r = await fetch(`${base}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey }) });
  assert.equal(r.status, 204);
  return r.headers.get('set-cookie').split(';')[0];
}
async function until(id, status) {
  for (let i = 0; i < 500; i++) {
    const job = jobs.getJob(id);
    if (job.status === status) return job;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error(`job never became ${status}`);
}
async function start(cookie, extra = {}) {
  const r = await call(cookie, 'POST', '/api/jhola', { items: ITEMS, answers: { a: 'milk:toned' }, ...extra });
  assert.equal(r.status, 200);
  return until(r.json.id, 'awaiting_approval');
}
const cancel = (cookie, job) => call(cookie, 'POST', `/api/jobs/${job.id}/cancel`, {});
const planOf = (job) => ({
  lines: job.approval.items.map((i) => {
    const o = job.approval.offers[i.id].blinkit[0];
    return { itemId: i.id, app: 'blinkit', productName: o.productName, packLabel: o.packLabel, packs: o.packs };
  }),
});
const approve = (cookie, job, extra = {}) => call(cookie, 'POST', `/api/jobs/${job.id}/approve`, { approved: true, data: { plan: planOf(job) }, ...extra });
const sources = (job) => Object.values(job.basket.status).map((s) => s.source);

before(async () => {
  for (const k of Object.keys(real)) console[k] = (...a) => logged.push(a.join(' '));
  const app = createApp({ AUTH_MODE: 'byok', JHOLA_DEMO: '1', SERVER_PEPPER: PEPPER, JOB_RATE_LIMIT: '500' }, { validateKey: async () => {} });
  server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
  alice = await signIn('tf_alice_key_0001');
  bob = await signIn('tf_bob_key_000002');
  for (const c of [alice, bob]) await call(c, 'PUT', '/api/profile', { pincode: '110085' });
});
after(async () => {
  for (const j of jobs.activeJobs()) await jobs.cancelJob(j.id);
  server.close();
  jobs.flushJobs();
  Object.assign(console, real);
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('limits are saved through settings and textSize alone leaves them', async () => {
  const set = await call(alice, 'PUT', '/api/settings', { limits: { maxTotal: 100, avoid: ['Beer'] } });
  assert.deepEqual(set.json.limits, { maxTotal: 100, avoid: ['beer'] });
  const size = await call(alice, 'PUT', '/api/settings', { textSize: 'large' });
  assert.deepEqual([size.json.textSize, size.json.limits.maxTotal], ['large', 100]);
  assert.deepEqual((await call(bob, 'GET', '/api/settings')).json.limits, { maxTotal: null, avoid: [] });
});

test('over the limit: waits, ignores client fees, no override without a PIN, declining works', async () => {
  const job = await start(alice);
  const cheap = { plan: { ...planOf(job), total: 1 }, fees: { blinkit: { deliveryFee: 0, handlingFee: 0 } } };
  for (const extra of [{}, { data: cheap }, { pin: PIN }]) {
    const r = await approve(alice, job, extra);
    assert.equal(r.status, 403);
    assert.equal(r.json.code, 'over_limit');
    assert.match(r.json.error, /limit of ₹100\./);
  }
  assert.equal(job.status, 'awaiting_approval');
  assert.equal((await call(alice, 'POST', `/api/jobs/${job.id}/approve`, { approved: false })).status, 200);
  await until(job.id, 'cancelled');
});

test('with a PIN: wrong is refused, right passes once, and the PIN is never stored or logged', async () => {
  await call(alice, 'PUT', '/api/settings', { newPin: PIN });
  const job = await start(alice);
  assert.equal((await approve(alice, job)).json.code, 'over_limit');
  const wrong = await approve(alice, job, { pin: '000000' });
  assert.deepEqual([wrong.status, wrong.json.code], [403, 'bad_pin']);
  assert.equal(job.status, 'awaiting_approval');
  assert.equal((await approve(alice, job, { pin: PIN })).status, 200);
  await until(job.id, 'done');
  jobs.flushJobs();
  const stored = fs.readFileSync(path.join(dataDir, 'users', uidOf('tf_alice_key_0001'), 'jobs.json'), 'utf8');
  assert.ok(stored.includes(job.id));
  assert.ok(!stored.includes(PIN));
  assert.ok(!logged.join('\n').includes(PIN));
  await call(alice, 'PUT', '/api/settings', { pin: PIN, limits: { maxTotal: null, avoid: [] } });
});

test('prices are reused per user and PIN code, unless fresh is asked for', async () => {
  const again = await start(alice);
  assert.equal(again.usage.agentRuns, 0);
  assert.deepEqual(sources(again), ['reused', 'reused', 'reused']);
  assert.ok(again.basket.status.blinkit.seenAt <= Date.now());
  assert.ok(again.approval.offers.a.blinkit[0].seenAt);
  await cancel(alice, again);

  const rerun = await call(alice, 'POST', `/api/jobs/${again.id}/rerun`, {});
  assert.equal((await until(rerun.json.id, 'awaiting_approval')).usage.agentRuns, 0);
  await cancel(alice, jobs.getJob(rerun.json.id));

  const fresh = await start(alice, { fresh: true });
  assert.equal(fresh.usage.agentRuns, 3);
  await cancel(alice, fresh);

  const other = await start(bob);
  assert.equal(other.usage.agentRuns, 3);
  await cancel(bob, other);

  await call(alice, 'PUT', '/api/profile', { pincode: '560001' });
  const moved = await start(alice);
  assert.equal(moved.usage.agentRuns, 3);
  await cancel(alice, moved);
});

test('no price check starts while a question is open, and confirmed words are kept', async () => {
  const count = () => jobs.listJobs(uidOf('tf_bob_key_000002')).length;
  const before = count();
  const forged = { id: 'z', name: 'atta', quantity: 500000, unit: 'g', need: 'atta', spec: { type: 'wheat' }, sure: 'sure', ask: null };
  for (const [body, about] of [[{ items: [forged] }, 'amount'], [{ items: [{ name: 'zorbex' }] }, 'name'], [{ text: 'dolo 650', items: null }, 'exact']]) {
    const r = await call(bob, 'POST', '/api/jhola', body);
    assert.deepEqual([r.status, r.json.code, r.json.questions[0].about], [422, 'needs_answers', about]);
  }
  assert.equal(count(), before);

  const parsed = (await call(bob, 'POST', '/api/jhola/parse', { text: 'milok 1' })).json;
  assert.equal(parsed.ready, false);
  const { id } = parsed.items[0];
  const started = await call(bob, 'POST', '/api/jhola', { text: 'milok 1', items: parsed.items, answers: { [id]: 'milk:toned' } });
  assert.equal(started.status, 200);
  const job = await until(started.json.id, 'awaiting_approval');
  assert.deepEqual([job.approval.items[0].need, job.approval.items[0].spec.type], ['milk', 'toned']);
  await cancel(bob, job);
  assert.equal((await call(bob, 'POST', '/api/jhola/parse', { text: 'milok 1' })).json.items[0].ask.about, 'detail');

  const rerun = await call(bob, 'POST', `/api/jobs/${job.id}/rerun`, {});
  assert.equal(rerun.status, 200);
  await cancel(bob, await until(rerun.json.id, 'awaiting_approval'));
  const old = jobs.getJob(job.id);
  old.input.source.answers = {};
  const again = await call(bob, 'POST', `/api/jobs/${job.id}/rerun`, {});
  assert.deepEqual([again.status, again.json.code], [422, 'needs_answers']);
});

test('household and usual prices show only the user\'s own history', async () => {
  const DAY = 86400e3;
  for (const daysAgo of [6, 4, 2]) {
    const past = await start(alice, { fresh: true });
    await cancel(alice, past);
    past.createdAt -= daysAgo * DAY;
  }
  const job = await start(alice);
  const mine = (await call(alice, 'GET', `/api/jobs/${job.id}/usual-prices`)).json.prices;
  const o = job.approval.offers.a.blinkit[0];
  assert.equal(mine[`blinkit|${o.productName}|${o.packLabel}`], o.price);
  assert.equal((await call(bob, 'GET', `/api/jobs/${job.id}/usual-prices`)).status, 404);

  const home = (await call(alice, 'GET', '/api/household')).json;
  assert.equal(home.savings.baskets, 0); // nothing is saved until the person says they ordered
  const past = (await call(alice, 'GET', '/api/jobs')).json.find((j) => j.result?.carts?.some((c) => c.state === 'filled'));
  const filled = past.result.carts.find((c) => c.state === 'filled');
  assert.equal((await call(alice, 'POST', `/api/jobs/${past.id}/ordered`, { app: filled.app, answer: 'yes' })).status, 200);
  assert.equal((await call(alice, 'GET', '/api/household')).json.savings.baskets, 1);
  assert.deepEqual(home.usuals.map((u) => u.name).sort(), ['atta', 'milk']);
  const theirs = (await call(bob, 'GET', '/api/household')).json;
  assert.deepEqual([theirs.usuals, theirs.savings.baskets], [[], 0]);
});
