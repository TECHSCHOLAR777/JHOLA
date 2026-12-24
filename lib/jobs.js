// Job registry: every chore run is a Job with a live event log that the UI
// streams over SSE. Jobs can pause for a human approval and resume when the
// user answers. Jobs belong to a user (`owner`, from lib/context.js) and are
// persisted to that user's jobs.json.

import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readJSON, writeJSON, writeJSONAsync, listUids, userDir } from './store.js';
import { OWNER, currentUid, currentUser, runAs } from './context.js';
import { AGENT_COST_PER_STEP, BROWSER_COST_PER_MIN, cancelRun } from './tinyfish.js';
import { createScope, runInScope } from './runScope.js';

const FILE = 'jobs.json';
const MAX_STORED_JOBS = 200;
const MAX_EVENTS = 400; // per job, oldest dropped first (snapshot fields keep the state)
const APPROVAL_TIMEOUT_MS = Number(process.env.APPROVAL_TIMEOUT_MS) || 15 * 60e3;
export const MAX_ACTIVE_JOBS = Math.max(1, Number(process.env.MAX_ACTIVE_JOBS) || 1); // per user
export const MAX_TOTAL_JOBS = Math.max(1, Number(process.env.MAX_TOTAL_JOBS) || 4); // whole server
const ACTIVE = new Set(['running', 'awaiting_approval']);
// Fields that hold personal data or settings: passed to chores by closure, never kept on the job.
const PRIVATE_INPUT = ['profile', 'settings'];

const jobs = new Map();
const bus = new EventEmitter();
bus.setMaxListeners(100);
const pendingApprovals = new Map(); // jobId -> { resolve, timer }
const scopes = new Map(); // jobId -> run scope (abort controller + TinyFish run IDs), live jobs only

const stripPrivate = (input) => {
  if (!input || typeof input !== 'object') return input;
  const clean = { ...input };
  for (const k of PRIVATE_INPUT) delete clean[k];
  return clean;
};

const CHECK_CART = 'Jhola stopped while adding to your cart. Check your cart before you pay.';
const wasFilling = (j) => ['jhola', 'order'].includes(j.type) && j.approval?.answered === 'approved';

const dirtyOwners = new Set();
const leftovers = new Map(); // uid -> agent run IDs still live when the server died
for (const uid of listUids()) {
  const list = readJSON(FILE, [], uid);
  for (const j of Array.isArray(list) ? list : []) {
    if (!j?.id) continue;
    j.owner = uid;
    if (ACTIVE.has(j.status)) {
      j.status = 'interrupted';
      if (wasFilling(j)) {
        j.result = { ...j.result, status: 'interrupted', message: CHECK_CART };
        (j.events ||= []).push({ t: Date.now(), kind: 'log', level: 'warn', msg: CHECK_CART });
      }
      dirtyOwners.add(uid);
    }
    if (Array.isArray(j.runIds)) {
      leftovers.set(uid, [...(leftovers.get(uid) || []), ...j.runIds]);
      delete j.runIds;
      dirtyOwners.add(uid);
    }
    if (j.input && PRIVATE_INPUT.some((k) => k in j.input)) { j.input = stripPrivate(j.input); dirtyOwners.add(uid); }
    jobs.set(j.id, j);
  }
}

const snapshotOf = (uid) => [...jobs.values()].filter((j) => j.owner === uid)
  .sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_STORED_JOBS)
  .map((j) => (j.events.length > MAX_EVENTS ? { ...j, events: j.events.slice(-MAX_EVENTS) } : j));

// Debounced async write: at most one write in flight, coalesced, and never
// more than MAX_WAIT_MS behind.
const DEBOUNCE_MS = 500;
const MAX_WAIT_MS = 3000;
let saveTimer = null;
let firstDirtyAt = 0;
let writing = null;
let dirty = false;

function persist(uid) {
  if (uid) dirtyOwners.add(uid);
  dirty = true;
  const now = Date.now();
  if (!firstDirtyAt) firstDirtyAt = now;
  clearTimeout(saveTimer);
  const wait = Math.max(0, Math.min(DEBOUNCE_MS, firstDirtyAt + MAX_WAIT_MS - now));
  saveTimer = setTimeout(save, wait);
  saveTimer.unref?.();
}

async function save() {
  saveTimer = null;
  if (writing) { await writing; if (dirty && !saveTimer) persist(); return; }
  if (!dirty) return;
  dirty = false;
  firstDirtyAt = 0;
  const owners = [...dirtyOwners];
  dirtyOwners.clear();
  writing = Promise.all(owners.map((uid) => writeJSONAsync(FILE, snapshotOf(uid), uid)
    .catch((err) => { console.error('[jobs] could not save jobs.json:', err.code || err.message); dirtyOwners.add(uid); dirty = true; })))
    .finally(() => { writing = null; });
  await writing;
}

// Immediate write, for what must survive a crash. Its own temp file, so it
// never shares one with an async write in flight; persist() follows in case that write lands later.
function saveNow(uid) {
  try {
    const file = path.join(userDir(uid), FILE);
    fs.writeFileSync(`${file}.now`, JSON.stringify(snapshotOf(uid)));
    fs.renameSync(`${file}.now`, file);
  } catch (err) { console.error('[jobs] could not save jobs.json:', err.code || err.message); }
  persist(uid);
}

function setRunIds(job, ids) {
  if (ids.length) job.runIds = ids;
  else delete job.runIds;
  saveNow(job.owner);
}

// Synchronous final write, for shutdown.
export function flushJobs() {
  clearTimeout(saveTimer);
  saveTimer = null;
  dirty = false;
  firstDirtyAt = 0;
  const owners = new Set([...dirtyOwners, ...[...jobs.values()].map((j) => j.owner)]);
  dirtyOwners.clear();
  for (const uid of owners) {
    try { writeJSON(FILE, snapshotOf(uid), uid); } catch (err) { console.error('[jobs] final save failed:', err.code || err.message); }
  }
}

if (dirtyOwners.size) persist();

// Best effort. Only the owner's key survives a restart; a visitor's key lived in memory.
for (const [uid, ids] of leftovers) {
  if (uid !== OWNER) {
    console.warn(`[jobs] ${ids.length} run(s) from before the restart could not be stopped: no key for that user`);
    continue;
  }
  runAs({ uid, useEnv: true }, () => ids.forEach((id) => cancelRun(id).catch((err) => {
    console.error('[jobs] could not stop a run from before the restart:', err.status || err.code || 'error');
  })));
}

// Where someone lives is not kept with old lists. The log lines go too: older ones spelt it out.
const KEEP_ADDRESS_MS = 30 * 86400e3;
// Records from before this rule existed are left alone: their owner has not been asked.
const RULE_SINCE = Date.parse('2026-12-25T00:00:00+05:30');
const ADDRESS_KEY = /^(delivery_)?address(es)?$|^pincode$/i;
function dropAddresses(value) {
  if (!value || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value)) {
    if (ADDRESS_KEY.test(k)) delete value[k];
    else dropAddresses(v);
  }
}
export function scrubOldJobs(now = Date.now()) {
  for (const job of jobs.values()) {
    if (job.addressesRemoved || job.createdAt < RULE_SINCE || ACTIVE.has(job.status) || !(now - (job.finishedAt || job.createdAt) > KEEP_ADDRESS_MS)) continue;
    job.events = [];
    dropAddresses(job);
    job.addressesRemoved = true;
    persist(job.owner);
  }
}
scrubOldJobs();
setInterval(scrubOldJobs, 6 * 3600e3).unref();

// For "delete everything": drops a user's jobs and makes sure no delayed save writes them back.
export async function forgetUser(uid) {
  while (writing) await writing;
  for (const [id, job] of jobs) if (job.owner === uid) jobs.delete(id);
  dirtyOwners.delete(uid);
}

export function createJob(type, input, title) {
  const job = {
    id: randomUUID(),
    owner: currentUid(),
    type,
    title,
    input: stripPrivate(input),
    status: 'running',
    createdAt: Date.now(),
    finishedAt: null,
    events: [],
    result: null,
    approval: null,
    usage: { agentRuns: 0, agentSteps: 0, browserSeconds: 0, searches: 0, fetchedUrls: 0 },
  };
  jobs.set(job.id, job);
  persist(job.owner);
  return job;
}

function emit(job, ev) {
  const e = { t: Date.now(), ...ev };
  job.events.push(e);
  if (job.events.length > MAX_EVENTS * 2) job.events.splice(0, job.events.length - MAX_EVENTS);
  bus.emit(job.id, e);
  persist(job.owner);
}

function settleApproval(job, approved, data, extra = {}) {
  const pending = pendingApprovals.get(job.id);
  if (!pending) return false;
  pendingApprovals.delete(job.id);
  clearTimeout(pending.timer);
  job.approval = { ...job.approval, answered: approved ? 'approved' : 'declined', answeredAt: Date.now(), ...extra };
  if (!job.finishedAt) job.status = 'running';
  if (approved) saveNow(job.owner); // a crash from here on must say "check your cart"
  emit(job, { kind: 'approval_answer', approved, ...extra });
  pending.resolve({ approved, data });
  return true;
}

export function makeContext(job) {
  return {
    job,
    log: (msg, extra = {}) => emit(job, { kind: 'log', msg, ...extra }),
    step: (stage, msg, extra = {}) => emit(job, { kind: 'stage', stage, msg, ...extra }),
    update: (patch) => { Object.assign(job, patch); emit(job, { kind: 'update', patch }); },
    usage: (k, n = 1) => { job.usage[k] = (job.usage[k] || 0) + n; emit(job, { kind: 'usage', usage: job.usage, cost: costOf(job.usage) }); },
    // Pause the job until the human answers. Resolves with { approved, data }.
    // No answer within APPROVAL_TIMEOUT_MS counts as "no". A cancelled job is always "no".
    askApproval: (request) => new Promise((resolve) => {
      if (job.finishedAt || scopes.get(job.id)?.controller.signal.aborted) return resolve({ approved: false, data: {} });
      job.status = 'awaiting_approval';
      job.approval = { ...request, askedAt: Date.now(), expiresAt: Date.now() + APPROVAL_TIMEOUT_MS };
      const timer = setTimeout(() => {
        emit(job, { kind: 'log', msg: 'No answer for a while, so I stopped here. Nothing was added.', level: 'warn' });
        settleApproval(job, false, {}, { timedOut: true });
      }, APPROVAL_TIMEOUT_MS);
      timer.unref?.();
      pendingApprovals.set(job.id, { resolve, timer });
      emit(job, { kind: 'approval', approval: job.approval });
    }),
  };
}

export function answerApproval(id, approved, data = {}) {
  const job = jobs.get(id);
  if (!job || job.finishedAt) return false;
  return settleApproval(job, !!approved, data);
}

export function finishJob(job, status, result) {
  if (job.finishedAt) return;
  job.status = status;
  job.result = result ?? job.result;
  job.finishedAt = Date.now();
  scopes.delete(job.id);
  emit(job, { kind: 'done', status, result: job.result, cost: costOf(job.usage) });
}

// The person's own answer to "Did you order?".
export function recordOrder(job, app, record) {
  job.orders = { ...job.orders, [app]: record };
  saveNow(job.owner);
}

export function costOf(u) {
  return +(u.agentSteps * AGENT_COST_PER_STEP + (u.browserSeconds / 60) * BROWSER_COST_PER_MIN).toFixed(3);
}

// With a uid: only that user's job (undefined for anyone else's).
export const getJob = (id, uid) => { const j = jobs.get(id); return j && (uid === undefined || j.owner === uid) ? j : undefined; };
export const listJobs = (uid = currentUid()) => [...jobs.values()].filter((j) => j.owner === uid)
  .sort((a, b) => b.createdAt - a.createdAt)
  .map(({ events, ...j }) => ({ ...j, cost: costOf(j.usage) }));
export const onJob = (id, fn) => { bus.on(id, fn); return () => bus.off(id, fn); };
export const activeJobs = (uid) => [...jobs.values()].filter((j) => ACTIVE.has(j.status) && (uid === undefined || j.owner === uid));

// Stops a live job: no new TinyFish work starts, running agent runs are
// cancelled, a pending approval resolves as "no". Returns the job, or null.
export async function cancelJob(id) {
  const job = jobs.get(id);
  if (!job) return null;
  if (job.finishedAt || !ACTIVE.has(job.status)) return job;
  const scope = scopes.get(id);
  const runIds = scope ? [...scope.runIds] : [];
  scope?.controller.abort(Object.assign(new Error('Cancelled'), { code: 'CANCELLED' }));
  settleApproval(job, false, {}, { cancelled: true });
  finishJob(job, 'cancelled', { status: 'cancelled', message: 'You stopped this. Nothing more will be done.' });
  // Cancel with the job owner's key, even when called from shutdown.
  const cancelAll = () => Promise.all(runIds.map((runId) => cancelRun(runId)
    .then(() => scope.endRun(runId))
    .catch((err) => console.error('[jobs] cancelRun failed:', err.status || err.code || err.message))));
  await (scope?.user ? runAs(scope.user, cancelAll) : cancelAll());
  return job;
}

export async function deleteJob(id) {
  if (!jobs.has(id)) return false;
  await cancelJob(id);
  const owner = jobs.get(id).owner;
  const ok = jobs.delete(id);
  persist(owner);
  return ok;
}

export class ServerFullError extends Error {
  constructor() {
    super('Jhola is busy with other baskets right now. Please try again in a few minutes.');
    this.status = 503;
    this.code = 'server_busy';
    this.expose = true;
  }
}

export class BusyError extends Error {
  constructor(jobId) {
    super('Another job is running');
    this.status = 409;
    this.code = 'busy';
    this.jobId = jobId;
    this.expose = true;
  }
}

// Runs a chore function in the background with consistent error handling.
// `secret` is merged into the chore's input only (closure): never stored.
export function runChore(type, input, title, fn, secret = null) {
  const busy = activeJobs(currentUid());
  if (busy.length >= MAX_ACTIVE_JOBS) throw new BusyError(busy[0].id);
  if (activeJobs().length >= MAX_TOTAL_JOBS) throw new ServerFullError();
  const job = createJob(type, input, title);
  const ctx = makeContext(job);
  const scope = { ...createScope(job.id, () => setRunIds(job, [...scope.runIds])), user: currentUser() };
  scopes.set(job.id, scope);
  const fullInput = secret ? { ...job.input, ...secret } : job.input;
  runInScope(scope, () => Promise.resolve()
    .then(() => fn(ctx, fullInput))
    .then((result) => {
      if (job.finishedAt) return;
      // A chore that lost every shop to the daily limit must say so, not "check Setup".
      if (scope.refused && result?.status !== 'done') {
        ctx.log(scope.refused, { level: 'warn' });
        if (result?.status === 'failed') result = { ...result, message: scope.refused };
      }
      finishJob(job, result?.status || 'done', result);
    })
    .catch((err) => {
      if (job.finishedAt) return; // cancelled meanwhile
      console.error(`[${type}]`, err);
      ctx.log('Something went wrong, so I stopped.', { level: 'error' });
      finishJob(job, 'failed', { error: err.expose ? err.message : 'Something went wrong. Please try again.', code: err.code });
    }));
  return job;
}
