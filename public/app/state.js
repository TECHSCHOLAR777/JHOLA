// App state: one store object, replaced (not mutated) per change so components re-render cheaply.
// Holds the signed-in state, settings, accounts, profile, jobs (live over SSE) and UI bits (toasts, dialog, window).
import { useLayoutEffect, useReducer } from './h.js';
import { api, post, put, setAuthLostHandler } from './api.js';
import { isActive } from './util.js';

const TEXT_KEY = 'jhola:textSize';
const LAST_KEY = 'jhola:last';
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { return null; } return null; };

// text = the unsent message box; busy = truthy while a reply is on its way.
const emptyChat = () => ({ loaded: false, messages: [], items: null, question: null, jobId: null, text: '', busy: false, error: '' });

let state = {
  boot: 'loading', // loading | login | ready | error
  bootError: '',
  me: { authMode: 'none', authed: true },
  wallet: undefined, // from /api/status: undefined = not loaded, null = unknown
  keyValid: true,
  settings: null,
  profile: {},
  accounts: null, // null = not loaded yet
  fees: null,
  jobList: null,
  jobListError: '',
  jobs: {}, // id -> full job kept live over SSE
  draft: { text: '', items: [], parsedText: '', apps: null },
  family: { unlocked: false, pin: '' },
  chat: emptyChat(),
  toasts: [],
  dialog: null,
  win: null, // { app, purpose } when the app window is open
  textSize: store(TEXT_KEY) || 'normal',
};
const subs = new Set();

export const getState = () => state;
export function setState(patch) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  for (const fn of subs) fn();
}

export function useStore() {
  const [, force] = useReducer((x) => x + 1, 0);
  // Layout effect: subscribed before boot() runs, so a fast server cannot answer before anyone listens.
  useLayoutEffect(() => { subs.add(force); return () => subs.delete(force); }, []);
  return state;
}

// ---------- toasts and dialogs ----------
let toastId = 0;
export function toast(msg, tone = 'info', ms = 10000) {
  const id = ++toastId;
  setState((s) => ({ toasts: [...s.toasts, { id, msg, tone }] }));
  if (ms) setTimeout(() => dismissToast(id), ms);
}
export const dismissToast = (id) => setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));

// Resolves true/false. body is a vnode or string; tone 'danger' styles the yes button.
export function confirm({ title, body, yes = 'Yes', no = 'Go back', tone }) {
  return new Promise((resolve) => setState({ dialog: { title, body, yes, no, tone, resolve } }));
}
export function closeDialog(answer) {
  state.dialog?.resolve(answer);
  setState({ dialog: null });
}

// ---------- text size ----------
export function applyTextSize(size) {
  const v = ['normal', 'large', 'xlarge'].includes(size) ? size : 'normal';
  document.documentElement.dataset.text = v;
  store(TEXT_KEY, v);
  if (state.textSize !== v) setState({ textSize: v });
}
applyTextSize(state.textSize);

// ---------- TinyFish key (BYOK) ----------
// The key lives only in this browser: sessionStorage by default, localStorage when "Remember on this device".
// It is sent only in the body of POST /api/session, never in a URL or log.
const KEY = 'jhola:tfkey';
export function storedKey() {
  try { return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || ''; } catch { return ''; }
}
function keepKey(key, remember) {
  forgetKey();
  try { (remember ? localStorage : sessionStorage).setItem(KEY, key); } catch {}
}
function forgetKey() {
  try { sessionStorage.removeItem(KEY); } catch {}
  try { localStorage.removeItem(KEY); } catch {}
}

// POST the key; throws ApiError (bad_key, rate_limited, upstream) on failure.
export async function connectKey(apiKey, remember) {
  await post('/api/session', { apiKey });
  keepKey(apiKey, remember);
  await boot();
}

let reauthing = null;
function showSignIn() {
  if (state.boot !== 'login') { closeAllStreams(); setState({ boot: 'login', chat: emptyChat() }); }
  return false;
}
// A 401 {code:'auth'} anywhere: re-send a remembered key once (e.g. after a server restart), else show sign-in.
setAuthLostHandler(() => {
  const key = storedKey();
  if (state.me.authMode !== 'byok' || !key) return Promise.resolve(showSignIn());
  reauthing ||= post('/api/session', { apiKey: key }).then(() => true, (e) => {
    if (e.code === 'bad_key') forgetKey();
    return showSignIn();
  }).finally(() => { setTimeout(() => { reauthing = null; }, 5000); });
  return reauthing;
});

// ---------- boot ----------
function readMe(me) {
  const authMode = me.authMode || (me.authRequired ? 'password' : 'none');
  return { ...me, authMode, authed: authMode === 'none' || !!me.authed };
}

export async function boot() {
  setState({ boot: 'loading', bootError: '' });
  try {
    let me = { authMode: 'none', authed: true };
    try { me = readMe(await api('/api/me')); } catch (e) { if (e.status !== 404) throw e; }
    setState({ me });
    if (!me.authed && me.authMode === 'byok' && storedKey()) {
      try { await post('/api/session', { apiKey: storedKey() }); me = { ...me, authed: true }; setState({ me }); } catch (e) {
        if (e.code === 'bad_key') forgetKey();
      }
    }
    if (!me.authed) return setState({ boot: 'login' });
    const [settings, profile] = await Promise.all([api('/api/settings'), api('/api/profile').catch(() => ({}))]);
    setState({ settings, profile });
    if (settings.textSize) applyTextSize(settings.textSize);
    setState({ boot: 'ready' });
    loadAccounts();
    loadJobList().then(() => {
      for (const j of state.jobList || []) if (isActive(j)) watchJob(j.id);
    });
  } catch (e) {
    if (state.boot === 'login') return;
    setState({ boot: 'error', bootError: e.message });
  }
}

export async function login(password) {
  await post('/api/login', { password });
  await boot();
}
export async function logout() {
  forgetKey();
  try { await api(state.me.authMode === 'byok' ? '/api/session' : '/api/logout', { method: state.me.authMode === 'byok' ? 'DELETE' : 'POST' }); } catch {}
  closeAllStreams();
  setState({ boot: 'login', me: { ...state.me, authed: false }, jobs: {}, jobList: null, accounts: null, wallet: undefined, family: { unlocked: false, pin: '' }, chat: emptyChat() });
}

// undefined = not loaded, null = unknown
export async function loadWallet() {
  try { const s = await api('/api/status'); setState({ wallet: s.wallet || null, keyValid: s.keyValid !== false }); } catch { setState({ wallet: null }); }
}

export async function loadAccounts() {
  try { setState({ accounts: await api('/api/accounts') }); } catch { if (!state.accounts) setState({ accounts: [] }); }
}
export async function loadJobList() {
  try { setState({ jobList: await api('/api/jobs'), jobListError: '' }); } catch (e) { setState({ jobListError: e.message }); }
}
export async function loadFees() {
  try { setState({ fees: await api('/api/jhola/fees') }); } catch { setState({ fees: {} }); }
}
export async function saveProfile(next) {
  const profile = await put('/api/profile', next);
  setState({ profile });
  return profile;
}
export async function saveSettings(patch) {
  const s = await put('/api/settings', { pin: state.family.pin, ...patch });
  // The server echoes only what it knows; keep fields it may not store yet.
  setState((st) => ({ settings: { ...st.settings, ...patch, ...s } }));
  if (patch.newPin) setState((st) => ({ family: { ...st.family, pin: patch.newPin } }));
  if (patch.textSize) applyTextSize(patch.textSize);
}
export async function unlockFamily(pin) {
  let ok = false;
  try { ({ ok } = await post('/api/settings/unlock', { pin })); } catch (e) { if (e.code !== 'bad_pin' && e.status !== 403) throw e; }
  if (ok) setState({ family: { unlocked: true, pin } });
  return ok;
}

export const setDraft = (patch) => setState((s) => ({ draft: { ...s.draft, ...patch } }));
export const lastJobId = () => store(LAST_KEY);
export const rememberJob = (id) => store(LAST_KEY, id);

// ---------- jobs over SSE ----------
const streams = new Map(); // id -> { es, retry, timer }

function reduce(job, ev) {
  if (ev.kind === 'snapshot') return { ...ev.job, events: (ev.job.events || []).slice(-300), alerts: collectAlerts(ev.job) };
  if (!job) return job;
  const j = { ...job, events: [...job.events.slice(-299), ev] };
  switch (ev.kind) {
    case 'update': return { ...j, ...(ev.patch || {}) };
    case 'usage': return { ...j, usage: ev.usage, cost: ev.cost };
    case 'approval': return { ...j, status: 'awaiting_approval', approval: ev.approval };
    case 'approval_answer': return { ...j, status: 'running', approval: { ...j.approval, answered: ev.approved ? 'approved' : 'declined', timedOut: !!ev.timedOut } };
    case 'done': return { ...j, status: ev.status || 'done', result: ev.result ?? j.result, cost: ev.cost ?? j.cost, finishedAt: ev.t || Date.now() };
    case 'alert':
    case 'order_placed': return { ...j, alerts: [...(j.alerts || []), { code: ev.code || ev.kind, app: ev.app, msg: ev.msg }] };
    case 'price_changed': return { ...j, priceChanges: [...(j.priceChanges || []), { app: ev.app, planned: ev.planned, actual: ev.actual }] };
    default: return j; // log, stage and anything new: kept in events only
  }
}
function collectAlerts(job) {
  const out = [...(job.alerts || [])];
  for (const e of job.events || []) if (e.kind === 'order_placed' || (e.kind === 'alert' && e.code)) out.push({ code: e.code || e.kind, app: e.app, msg: e.msg });
  return out;
}

function putJob(id, job) { setState((s) => ({ jobs: { ...s.jobs, [id]: job } })); }

export function watchJob(id) {
  if (!id || streams.has(id)) return;
  const entry = { es: null, retry: 0, timer: null };
  streams.set(id, entry);
  const open = () => {
    const es = new EventSource(`/api/jobs/${encodeURIComponent(id)}/stream`);
    entry.es = es;
    es.onmessage = (m) => {
      let ev;
      try { ev = JSON.parse(m.data); } catch { return; }
      if (!ev || typeof ev !== 'object') return;
      entry.retry = 0;
      const before = state.jobs[id];
      const next = reduce(ev.kind === 'snapshot' ? null : before, ev);
      if (!next) return;
      putJob(id, next);
      if (!isActive(next)) { es.close(); streams.delete(id); if (isActive(before)) loadJobList(); }
    };
    es.onerror = async () => {
      es.close();
      if (!streams.has(id)) return;
      const job = state.jobs[id];
      if (job && !isActive(job)) { streams.delete(id); return; }
      // Find out why: a missing job or a lost login should not retry forever.
      try { await api(`/api/jobs/${encodeURIComponent(id)}`); } catch (e) {
        if (e.status === 404) { streams.delete(id); putJob(id, { id, missing: true, events: [] }); return; }
        if (e.status === 401) { streams.delete(id); return; }
      }
      entry.retry = Math.min(entry.retry + 1, 5);
      entry.timer = setTimeout(() => { if (streams.has(id)) open(); }, 1000 * 2 ** (entry.retry - 1));
    };
  };
  open();
}

function closeAllStreams() {
  for (const { es, timer } of streams.values()) { es?.close(); clearTimeout(timer); }
  streams.clear();
}

// Answers for the approval gate. Returns the server's ok flag.
// pin: the family PIN, sent once to allow a plan that is over the family's limits.
export const answerJob = (id, approved, data, pin) => post(`/api/jobs/${encodeURIComponent(id)}/approve`, { approved, data, ...(pin ? { pin } : {}) });
export const cancelJob = (id) => post(`/api/jobs/${encodeURIComponent(id)}/cancel`);
