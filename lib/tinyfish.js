// Thin REST client for the TinyFish APIs Jhola uses:
// Search, Fetch, Agent (SSE + runs), Browser (CDP sessions) and Browser Context Profiles.
// Every call retries transient failures (429 / 5xx / network) with backoff.
// 409 is retried only on reads: on a POST it can mean the first attempt landed.
// Paid starts are counted first (lib/spend.js) and retried only after 429.
// Calls made inside a job (lib/runScope.js) stop starting new paid work once
// that job is cancelled, and report agent run IDs so they can be cancelled.
import { currentScope } from './runScope.js';
import { currentUser } from './context.js';
import { spend } from './spend.js';

const AGENT = 'https://agent.tinyfish.ai';
const SEARCH = 'https://api.search.tinyfish.ai';
const FETCH = 'https://api.fetch.tinyfish.ai';
const BROWSER = 'https://api.browser.tinyfish.ai';

// Agent proxy only supports these exit countries.
export const AGENT_PROXY_COUNTRIES = ['US', 'GB', 'CA', 'DE', 'FR', 'JP', 'AU'];
export const AGENT_COST_PER_STEP = 0.016;
export const BROWSER_COST_PER_MIN = 0.002;

export class TinyFishError extends Error {
  constructor(message, { status, code, details, retryAfter } = {}) {
    super(message);
    this.name = 'TinyFishError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

// The key of the user this request or job runs for (lib/context.js). Outside
// any user context (scripts, tests) or for the household owner it is the server's own key.
function apiKey() {
  const user = currentUser();
  const key = user && !user.useEnv ? user.key : process.env.TINYFISH_API_KEY;
  if (!key) throw new TinyFishError('TINYFISH_API_KEY is not set. Add it to .env or your shell.', { code: 'MISSING_API_KEY' });
  return key;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RETRYABLE = new Set([409, 429, 500, 502, 503, 504]);
const retryable = (status, method) => RETRYABLE.has(status) && !(status === 409 && method !== 'GET');
// No SSE bytes (not even a heartbeat) for this long → treat the stream as dropped and poll.
const STALL_MS = Number(process.env.TINYFISH_STALL_MS) || 90000;

const cancelledError = () => new TinyFishError('Cancelled', { code: 'CANCELLED' });
function assertNotCancelled() {
  if (currentScope()?.controller.signal.aborted) throw cancelledError();
}

// The one gate for money: counts a paid start, or throws before anything is sent.
function countPaid(kind) {
  apiKey(); // no key, no run, nothing to count
  try { spend(kind); } catch (err) {
    const scope = currentScope();
    if (scope) scope.refused = err.message;
    throw err;
  }
}

async function paidPost(kind, url, body) {
  assertNotCancelled();
  countPaid(kind);
  return request(url, { method: 'POST', body, timeoutMs: 90000, paid: true });
}

async function request(url, { method = 'GET', body, timeoutMs = 60000, retries = 2, always = false, paid = false } = {}) {
  // A paid POST may have been accepted unless the server clearly refused it.
  const again = (status) => (paid ? status === 429 : retryable(status, method));
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (method === 'POST' && !always) assertNotCancelled();
    try {
      const res = await fetch(url, {
        method,
        headers: { 'X-API-Key': apiKey(), 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 204) return null;
      const text = await res.text();
      let data;
      try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
      if (res.ok) return data;
      const e = data?.error || {};
      const retryAfter = Number(res.headers.get('retry-after')) || e.retry_after || null;
      lastErr = new TinyFishError(e.message || `HTTP ${res.status}`, { status: res.status, code: e.code, details: e.details, retryAfter });
      if (!again(res.status) || attempt === retries) throw lastErr;
      await sleep((retryAfter ? retryAfter * 1000 : 1500 * 2 ** attempt));
    } catch (err) {
      if (err instanceof TinyFishError && (!again(err.status) || attempt === retries)) throw err;
      lastErr = err instanceof TinyFishError ? err : new TinyFishError(`Network error: ${err.message}`, { code: 'NETWORK' });
      if (attempt === retries || (paid && !(err instanceof TinyFishError))) throw lastErr;
      await sleep(1500 * 2 ** attempt);
    }
  }
  throw lastErr;
}

// ---------- Search ----------
export async function search(query, opts = {}) {
  const params = new URLSearchParams({ query });
  for (const [k, v] of Object.entries(opts)) if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  return request(`${SEARCH}?${params}`, { timeoutMs: 20000 });
}

// ---------- Fetch ----------
export async function fetchPages(urls, opts = {}) {
  return request(FETCH, {
    method: 'POST',
    timeoutMs: 150000,
    retries: 1,
    body: { urls: urls.slice(0, 10), format: 'markdown', ...opts },
  });
}

// ---------- Agent ----------
// Streams an automation run. Calls onEvent for every SSE event.
// Resolves with { run_id, status, result, error, streaming_url, steps }.
// A stream silent for STALL_MS is dropped and the run is polled instead.
export async function runAgent(body, { onEvent = () => {}, signal, stallMs = STALL_MS } = {}) {
  const scope = currentScope();
  const outer = [signal, scope?.controller.signal].filter(Boolean);
  const cancelSignal = outer.length > 1 ? AbortSignal.any(outer) : outer[0];
  if (cancelSignal?.aborted) throw cancelledError();
  countPaid('agent');
  const stall = new AbortController();
  const streamSignal = cancelSignal ? AbortSignal.any([cancelSignal, stall.signal]) : stall.signal;
  let stallTimer;
  const armStall = () => { clearTimeout(stallTimer); stallTimer = setTimeout(() => stall.abort(), stallMs); };

  const out = { run_id: null, status: null, result: null, error: null, streaming_url: null, steps: null };
  const track = (id) => { if (id && !out.run_id) { out.run_id = id; scope?.addRun(id); } };
  try {
    armStall();
    let res;
    try {
      res = await fetch(`${AGENT}/v1/automation/run-sse`, {
        method: 'POST',
        headers: { 'X-API-Key': apiKey(), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: streamSignal,
      });
    } catch (err) {
      if (cancelSignal?.aborted) throw cancelledError();
      if (stall.signal.aborted) throw new TinyFishError('The agent did not answer in time', { code: 'STALLED' });
      throw new TinyFishError(`Network error: ${err.message}`, { code: 'NETWORK' });
    }
    if (!res.ok) {
      let e = {};
      try { e = (await res.json()).error || {}; } catch {}
      throw new TinyFishError(e.message || `Agent HTTP ${res.status}`, { status: res.status, code: e.code });
    }

    const decoder = new TextDecoder();
    let buf = '';
    try {
      for await (const chunk of res.body) {
        armStall();
        buf += decoder.decode(chunk, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line.startsWith('data:')) continue;
          let ev;
          try { ev = JSON.parse(line.slice(5).trim()); } catch { continue; }
          track(ev.run_id);
          if (ev.type === 'STREAMING_URL') out.streaming_url = ev.streaming_url;
          if (ev.type === 'COMPLETE') {
            out.status = ev.status;
            out.result = ev.result ?? null;
            out.error = ev.error ?? null;
          }
          if (ev.type !== 'HEARTBEAT') onEvent(ev);
        }
      }
    } catch (err) {
      if (cancelSignal?.aborted) throw cancelledError();
      // Stream dropped or stalled: SSE has no resume, so poll the run until it finishes.
    }
    clearTimeout(stallTimer);

    if (!out.status && out.run_id) {
      const run = await waitForRun(out.run_id, { signal: cancelSignal });
      Object.assign(out, { status: run.status, result: run.result, error: run.error });
    }
    if (!out.status && !out.run_id) {
      out.status = 'FAILED';
      out.error = { code: stall.signal.aborted ? 'STALLED' : 'NO_RUN', message: 'The agent stream ended before the run started' };
    }
    if (out.run_id) {
      try { out.steps = (await getRun(out.run_id)).num_of_steps ?? null; } catch {}
    }
    return out;
  } finally {
    clearTimeout(stallTimer);
    if (out.run_id && out.status) scope?.endRun(out.run_id);
  }
}

export const getRun = (id) => request(`${AGENT}/v1/runs/${encodeURIComponent(id)}`, { timeoutMs: 20000 });
export const cancelRun = (id) => request(`${AGENT}/v1/runs/${encodeURIComponent(id)}/cancel`, { method: 'POST', retries: 1, always: true });

export async function waitForRun(id, { signal, timeoutMs = 10 * 60000 } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (signal?.aborted) throw cancelledError();
    const run = await getRun(id);
    if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(run.status)) return run;
    await sleep(4000);
  }
  if (signal?.aborted) throw cancelledError();
  throw new TinyFishError('Run did not finish in time', { code: 'TIMEOUT' });
}

// ---------- Browser ----------
export const createBrowser = (body) => paidPost('browser', BROWSER, body);
export const closeBrowser = (id) => request(`${BROWSER}/${id}`, { method: 'DELETE', retries: 2 }).catch(() => null);

// ---------- Wallet ----------
export const getWallet = () => request(`${AGENT}/v1/wallet`, { timeoutMs: 15000 });


// ---------- Browser Context Profiles (saved logins) ----------
// The docs do not say whether a setup browser is billed, so it is counted.
export const createProfile = (body) => request(`${AGENT}/v1/profiles`, { method: 'POST', body });
export const deleteProfile = (id) => request(`${AGENT}/v1/profiles/${id}`, { method: 'DELETE' });
export const startProfileSetup = (id, body) => paidPost('login', `${AGENT}/v1/profiles/${id}/setup-session`, body);
export const saveProfileSetup = (id, sessionId) => request(`${AGENT}/v1/profiles/${id}/save`, { method: 'POST', body: { session_id: sessionId }, timeoutMs: 60000 });
export const cancelProfileSetup = (id, sessionId) => request(`${AGENT}/v1/profiles/${id}/setup-session/cancel`, { method: 'POST', body: { session_id: sessionId } }).catch(() => null);
