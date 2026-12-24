// Connected grocery-app accounts (TinyFish Browser Context Profiles, India proxy).
//
// The shopper logs in ONCE through Jhola's window: a remote TinyFish browser
// whose screen is streamed here as screenshots, with clicks and keys forwarded.
// The phone number and OTP are typed by the person straight into the app's own
// page — Jhola never stores them. TinyFish saves the cookies to a profile that
// later Agent runs reuse (use_profile + profile_id). The same window is reused
// for the payment hand-off: the person pays inside their own logged-in session.
import { chromium } from 'playwright-core';
import * as tf from './tinyfish.js';
import { readJSON, writeJSON } from './store.js';
import { currentUid, currentUser, runAs } from './context.js';

const FILE = 'accounts.json';
export const APP_HOME = {
  blinkit: 'https://blinkit.com/',
  zepto: 'https://www.zeptonow.com/',
  instamart: 'https://www.swiggy.com/instamart',
};
// Accounts are per user (store.js follows lib/context.js); so are windows.
const sessions = new Map(); // sessionId -> { owner, app, profileId, browser, page, expiresAt, purpose, timer }
const MAX_WINDOWS_PER_USER = 1;
const MAX_WINDOWS = Math.max(1, Number(process.env.MAX_WINDOWS) || 3); // whole server
const opening = new Map(); // token -> owner, windows being opened right now
const httpError = (status, message) => Object.assign(new Error(message), { status, expose: true });

export const listAccounts = () => readJSON(FILE, {});
export const accountFor = (app) => listAccounts()[app] || null;

export function markExpired(app) {
  const all = listAccounts();
  if (all[app]) { all[app].expired = true; writeJSON(FILE, all); }
}

// One profile per app, created at most once even when several runs ask at the
// same time. The file is re-read after the await so parallel apps don't
// overwrite each other's entries.
const creating = new Map(); // app -> Promise<profileId>
export function ensureProfile(app) {
  const existing = listAccounts()[app]?.profileId;
  if (existing) return Promise.resolve(existing);
  const key = `${currentUid()}:${app}`;
  if (creating.has(key)) return creating.get(key);
  const p = (async () => {
    const created = await tf.createProfile({ name: `Jhola · ${app}`, proxy_country_code: 'IN' });
    const all = listAccounts();
    if (all[app]?.profileId) return all[app].profileId;
    all[app] = { profileId: created.id, connectedAt: null };
    writeJSON(FILE, all);
    return created.id;
  })().finally(() => creating.delete(key));
  creating.set(key, p);
  return p;
}

// Ends the remote browser and the TinyFish setup session; never throws.
async function endSession(sessionId, s) {
  sessions.delete(sessionId);
  clearTimeout(s.timer);
  await s.browser?.close().catch(() => {});
  await tf.cancelProfileSetup(s.profileId, sessionId);
}

function expireAt(expiresAt) {
  const t = typeof expiresAt === 'number' ? (expiresAt < 1e12 ? expiresAt * 1000 : expiresAt) : Date.parse(expiresAt);
  return Number.isFinite(t) ? t : Date.now() + 900e3;
}

export const openWindowCount = (owner) => [...sessions.values(), ...[...opening.values()].map((o) => ({ owner: o }))]
  .filter((s) => owner === undefined || s.owner === owner).length;

export async function openWindow(app, { url, purpose = 'login' } = {}) {
  if (!APP_HOME[app]) throw httpError(400, 'Unknown app');
  const owner = currentUid();
  if (openWindowCount(owner) >= MAX_WINDOWS_PER_USER) throw Object.assign(httpError(409, 'Another app window is already open. Close it first.'), { code: 'window_open' });
  if (openWindowCount() >= MAX_WINDOWS) throw Object.assign(httpError(503, 'Too many app windows are open right now. Please try again in a few minutes.'), { code: 'server_busy' });
  const token = Symbol(app);
  opening.set(token, owner);
  let s;
  let browser;
  try {
    const profileId = await ensureProfile(app);
    const start = url || APP_HOME[app];
    s = await tf.startProfileSetup(profileId, { url: start, timeout_seconds: 900 });
    try {
      browser = await chromium.connectOverCDP(s.cdp_url, { timeout: 60000 });
      const ctx = browser.contexts()[0];
      const page = ctx.pages().find((p) => p.url() !== 'about:blank') || ctx.pages()[0] || (await ctx.newPage());
      await page.setViewportSize({ width: 1000, height: 700 }).catch(() => {});
      if (page.url() === 'about:blank') await page.goto(start, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      ctx.on('page', (np) => { const e = sessions.get(s.session_id); if (e) e.page = np; });
      const until = expireAt(s.expires_at);
      const entry = { owner, user: currentUser(), app, profileId, browser, page, expiresAt: until, purpose };
      entry.timer = setTimeout(() => { if (sessions.get(s.session_id) === entry) endSession(s.session_id, entry); }, Math.max(0, until - Date.now()));
      entry.timer.unref?.();
      sessions.set(s.session_id, entry);
    } catch (err) {
      // Setup session started but we could not attach: don't leave it running (and billed).
      await browser?.close().catch(() => {});
      await tf.cancelProfileSetup(profileId, s.session_id);
      throw err;
    }
    return { sessionId: s.session_id, expiresAt: s.expires_at, width: 1000, height: 700 };
  } finally {
    opening.delete(token);
  }
}

// Someone else's window looks exactly like a closed one.
function get(sessionId) {
  const found = sessions.get(sessionId);
  const s = found && found.owner === currentUid() ? found : null;
  if (s && s.expiresAt <= Date.now()) endSession(sessionId, s);
  else if (s) return s;
  throw httpError(410, 'This window has closed or expired. Open it again.');
}

export async function frame(sessionId) {
  const s = get(sessionId);
  return { buf: await s.page.screenshot({ type: 'jpeg', quality: 60, timeout: 15000 }), url: s.page.url() };
}

const KEYS = ['Enter', 'Backspace', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Delete'];
export async function input(sessionId, ev) {
  const { page } = get(sessionId);
  if (ev.type === 'click') {
    const x = Number(ev.x);
    const y = Number(ev.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 4000 || y > 4000) throw httpError(400, 'Bad click position');
    await page.mouse.click(x, y);
  }
  else if (ev.type === 'type') await page.keyboard.type(String(ev.text || '').slice(0, 200), { delay: 25 });
  else if (ev.type === 'key' && KEYS.includes(ev.key)) await page.keyboard.press(ev.key);
  else if (ev.type === 'scroll') await page.mouse.wheel(0, Math.max(-2000, Math.min(2000, Number(ev.dy) || 0)));
  else if (ev.type === 'back') await page.goBack({ timeout: 15000 }).catch(() => {});
  return { ok: true };
}

export async function closeWindow(sessionId, save) {
  const s = get(sessionId);
  sessions.delete(sessionId);
  clearTimeout(s.timer);
  let result = null;
  try {
    if (save) result = await tf.saveProfileSetup(s.profileId, sessionId);
    else await tf.cancelProfileSetup(s.profileId, sessionId);
  } finally {
    await s.browser.close().catch(() => {});
  }
  if (save) {
    const all = listAccounts();
    all[s.app] = { ...all[s.app], profileId: s.profileId, connectedAt: Date.now(), expired: false, cookies: result?.cookie_count ?? null };
    writeJSON(FILE, all);
  }
  return { ok: true, app: s.app, saved: !!save, cookies: result?.cookie_count ?? null };
}

// Closes every open window (shutdown).
export async function closeAllWindows() {
  await Promise.all([...sessions].map(([id, s]) => (s.user ? runAs(s.user, () => endSession(id, s)) : endSession(id, s))));
}

export async function closeWindows(uid) {
  await Promise.all([...sessions].filter(([, s]) => s.owner === uid).map(([id, s]) => endSession(id, s)));
}

export async function disconnect(app) {
  if (!APP_HOME[app]) throw httpError(400, 'Unknown app');
  const all = listAccounts();
  if (all[app]?.profileId) await tf.deleteProfile(all[app].profileId).catch(() => null);
  delete all[app];
  writeJSON(FILE, all);
  return { ok: true };
}
