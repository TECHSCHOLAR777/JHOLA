// Job lifecycle, storage and TinyFish client behaviour, with fetch mocked (no paid calls).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-jobs-'));
Object.assign(process.env, { JHOLA_DATA_DIR: dataDir, APPROVAL_TIMEOUT_MS: '150', TINYFISH_API_KEY: 'test-key', TINYFISH_STALL_MS: '100' });

// Seed files before the modules load: an old job holding PII, and a corrupt settings file.
fs.writeFileSync(path.join(dataDir, 'jobs.json'), JSON.stringify([
  { id: 'old', type: 'order', title: 't', status: 'running', createdAt: 1, events: [], usage: { agentSteps: 0, browserSeconds: 0 }, input: { text: 'milk', profile: { phone: '9999999999' }, settings: { a: 1 } } },
]));
fs.writeFileSync(path.join(dataDir, 'settings.json'), '{ broken');

const realFetch = globalThis.fetch;
let calls = [];
let handler = () => new Response('{}', { status: 200 });
globalThis.fetch = async (url, init = {}) => { calls.push({ url: String(url), method: init.method || 'GET', body: init.body }); return handler(String(url), init); };
after(() => { globalThis.fetch = realFetch; fs.rmSync(dataDir, { recursive: true, force: true }); });

const jobs = await import('../lib/jobs.js');
const store = await import('../lib/store.js');
const tf = await import('../lib/tinyfish.js');
const accounts = await import('../lib/accounts.js');

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

test('old jobs lose stored PII and become interrupted on load', () => {
  const old = jobs.getJob('old');
  assert.equal(old.status, 'interrupted');
  assert.deepEqual(old.input, { text: 'milk' });
});

test('new jobs never store profile or settings; chore still gets them', async () => {
  let seen;
  const job = jobs.runChore('order', { text: 'atta' }, 't', async (_ctx, input) => { seen = input; return { status: 'done' }; }, { profile: { phone: '1' }, settings: { s: 1 } });
  await tick();
  assert.deepEqual(job.input, { text: 'atta' });
  assert.deepEqual(seen.profile, { phone: '1' });
  assert.equal(job.status, 'done');
});

test('corrupt JSON is moved aside, not silently overwritten', () => {
  assert.deepEqual(store.readJSON('settings.json', { fresh: true }), { fresh: true });
  const aside = fs.readdirSync(dataDir).filter((f) => f.startsWith('settings.json.corrupt-'));
  assert.equal(aside.length, 1);
  assert.equal(fs.readFileSync(path.join(dataDir, aside[0]), 'utf8'), '{ broken');
});

test('an unanswered approval times out as declined', async () => {
  let answer;
  const job = jobs.runChore('price_hunt', {}, 't', async (ctx) => { answer = await ctx.askApproval({ kind: 'x' }); return { status: 'cancelled' }; });
  await tick();
  assert.equal(job.status, 'awaiting_approval');
  assert.ok(job.approval.expiresAt > Date.now());
  await tick(250);
  assert.equal(answer.approved, false);
  assert.equal(job.approval.timedOut, true);
  assert.equal(job.status, 'cancelled');
});

test('busy guard and deleteJob cancels the live job', async () => {
  const job = jobs.runChore('price_hunt', {}, 't', (ctx) => ctx.askApproval({ kind: 'x' }).then(() => ({ status: 'done' })));
  await tick();
  assert.throws(() => jobs.runChore('price_hunt', {}, 't', async () => ({})), (e) => e.code === 'busy' && e.status === 409 && e.jobId === job.id);
  assert.equal(await jobs.deleteJob(job.id), true);
  assert.equal(job.status, 'cancelled');
  assert.equal(jobs.getJob(job.id), undefined);
  assert.equal(jobs.activeJobs().length, 0);
});

test('stored events are capped and saved asynchronously', async () => {
  const job = jobs.runChore('price_hunt', {}, 't', async (ctx) => { for (let i = 0; i < 1000; i++) ctx.log(`line ${i}`); return { status: 'done' }; });
  await tick(3500);
  assert.ok(job.events.length <= 800);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'jobs.json'), 'utf8')).find((j) => j.id === job.id);
  assert.ok(saved, 'job was written');
  assert.ok(saved.events.length <= 400);
  assert.equal(saved.events.at(-1).kind, 'done');
});

test('409 is not retried on POST, but is on GET', async () => {
  handler = () => new Response(JSON.stringify({ error: { message: 'conflict' } }), { status: 409 });
  calls = [];
  await assert.rejects(tf.createProfile({ name: 'x' }), (e) => e.status === 409);
  assert.equal(calls.length, 1);
  calls = [];
  handler = (_u, init) => (calls.length === 1 ? new Response('{}', { status: 409 }) : new Response(JSON.stringify({ id: 'r', status: 'COMPLETED' }), { status: 200 }));
  assert.equal((await tf.getRun('r')).status, 'COMPLETED');
  assert.equal(calls.length, 2);
});

test('ensureProfile creates one profile per app even when called in parallel', async () => {
  calls = [];
  let n = 0;
  handler = async () => { const id = `p-${++n}`; await tick(20); return new Response(JSON.stringify({ id }), { status: 200 }); };
  const [a, b, c] = await Promise.all([accounts.ensureProfile('zepto'), accounts.ensureProfile('zepto'), accounts.ensureProfile('blinkit')]);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(calls.filter((x) => x.url.endsWith('/v1/profiles')).length, 2);
  assert.equal(accounts.accountFor('zepto').profileId, a);
  assert.equal(accounts.accountFor('blinkit').profileId, c);
});

function sseResponse(lines, { hang = false } = {}) {
  const enc = new TextEncoder();
  return (init) => new Response(new ReadableStream({
    start(ctrl) {
      for (const l of lines) ctrl.enqueue(enc.encode(`data: ${JSON.stringify(l)}\n\n`));
      if (!hang) ctrl.close();
      init.signal?.addEventListener('abort', () => { try { ctrl.error(init.signal.reason); } catch {} });
    },
  }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

test('a stalled agent stream falls back to polling the run', async () => {
  const stream = sseResponse([{ type: 'STARTED', run_id: 'run-1' }], { hang: true });
  handler = (u, init) => {
    if (u.endsWith('/run-sse')) return stream(init);
    if (u.endsWith('/v1/runs/run-1')) return new Response(JSON.stringify({ status: 'COMPLETED', result: { ok: 1 }, num_of_steps: 3 }), { status: 200 });
    return new Response('{}', { status: 404 });
  };
  const out = await tf.runAgent({ goal: 'x' });
  assert.equal(out.run_id, 'run-1');
  assert.equal(out.status, 'COMPLETED');
  assert.deepEqual(out.result, { ok: 1 });
  assert.equal(out.steps, 3);
});

test('cancelJob aborts the agent stream and cancels its TinyFish run', async () => {
  const stream = sseResponse([{ type: 'STARTED', run_id: 'run-2' }], { hang: true });
  calls = [];
  handler = (u, init) => {
    if (u.endsWith('/run-sse')) return stream(init);
    return new Response('{}', { status: 200 });
  };
  process.env.TINYFISH_STALL_MS = '100000';
  let thrown;
  const job = jobs.runChore('price_hunt', {}, 't', async () => {
    try { await tf.runAgent({ goal: 'x' }, { stallMs: 100000 }); } catch (e) { thrown = e; }
    // Further paid calls from the cancelled job are refused locally.
    await assert.rejects(tf.createBrowser({ url: 'https://x' }), (e) => e.code === 'CANCELLED');
    return { status: 'done' };
  });
  await tick(30);
  await jobs.cancelJob(job.id);
  await tick(30);
  assert.equal(job.status, 'cancelled');
  assert.equal(thrown?.code, 'CANCELLED');
  assert.ok(calls.some((c) => c.url.endsWith('/v1/runs/run-2/cancel') && c.method === 'POST'));
  assert.ok(!calls.some((c) => c.url.includes('api.browser')));
});
