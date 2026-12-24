// Sign-in, in one of three modes (env AUTH_MODE):
//   byok     — each person signs in with their own TinyFish API key (default in production).
//              The key is checked with GET /v1/wallet and then kept ONLY in memory,
//              in a session map. Data is stored per user under DATA_DIR/users/<uid>/.
//   password — one household: the server's TINYFISH_API_KEY behind APP_PASSWORD.
//   none     — local dev: the server's key, no sign-in, localhost only (default outside production).
// Session cookie `jhola_sid` is HMAC-signed. Login attempts are throttled per IP.
// Every authed request (and the jobs it starts) runs inside lib/context.js.
import crypto from 'node:crypto';
import { OWNER, runAs } from './context.js';
import { getWallet, TinyFishError } from './tinyfish.js';

export const COOKIE = 'jhola_sid';
export const MODES = ['byok', 'password', 'none'];
const COOKIE_MAX_AGE_MS = 30 * 24 * 3600e3;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const MAX_SESSIONS = 5000;

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest();
const KEY_RE = /^[\x21-\x7e]{8,256}$/;

// Fixed-window counter per key. `limit` hits per `windowMs`.
export function createLimiter({ limit, windowMs }) {
  const hits = new Map(); // key -> { count, resetAt }
  const entry = (key, now) => {
    let e = hits.get(key);
    if (!e || e.resetAt <= now) {
      e = { count: 0, resetAt: now + windowMs };
      hits.set(key, e);
      if (hits.size > 10000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    return e;
  };
  return {
    // Seconds until the key may try again, or 0 when allowed.
    blocked(key, now = Date.now()) {
      const e = entry(key, now);
      return e.count >= limit ? Math.max(1, Math.ceil((e.resetAt - now) / 1000)) : 0;
    },
    hit(key, now = Date.now()) { entry(key, now).count++; },
    reset(key) { hits.delete(key); },
  };
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k) continue;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { out[k] = part.slice(i + 1).trim(); }
  }
  return out;
}

export function resolveMode(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const mode = (env.AUTH_MODE || (production ? 'byok' : env.APP_PASSWORD ? 'password' : 'none')).toLowerCase();
  if (!MODES.includes(mode)) throw new Error(`AUTH_MODE must be one of ${MODES.join(', ')}.`);
  if (mode === 'none' && production) throw new Error('AUTH_MODE=none is for local use only. Use byok or password when NODE_ENV=production.');
  if (mode === 'password' && !env.APP_PASSWORD) {
    throw new Error(production
      ? 'APP_PASSWORD must be set when NODE_ENV=production. Refusing to start without a password.'
      : 'AUTH_MODE=password needs APP_PASSWORD.');
  }
  if (mode === 'byok' && production && !env.SERVER_PEPPER) throw new Error('SERVER_PEPPER must be set for AUTH_MODE=byok in production.');
  return mode;
}

const rateLimited = (res, wait) => {
  res.set('Retry-After', String(wait));
  return res.status(429).json({ error: 'Too many tries. Please wait a few minutes.', code: 'rate_limited', retryAfter: wait });
};

// validateKey(key) → resolves when TinyFish accepts the key; rejects with a TinyFishError otherwise.
export function createAuth(env = process.env, { validateKey } = {}) {
  const mode = resolveMode(env);
  const production = env.NODE_ENV === 'production';
  const password = mode === 'password' ? env.APP_PASSWORD : '';
  if (production && !env.SESSION_SECRET) {
    console.warn('[auth] SESSION_SECRET is not set; a random one was generated, so sign-ins end when the server restarts.');
  }
  if (mode === 'byok' && !env.SERVER_PEPPER) console.warn('[auth] SERVER_PEPPER is not set; using a fixed dev value. Set it before real use.');
  const secret = env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  const pepper = env.SERVER_PEPPER || 'jhola-dev-pepper';
  const ttlMs = (Number(env.SESSION_TTL_HOURS) || 12) * 3600e3;
  // Key depends on the mode and password, so changing them signs everyone out.
  const signKey = crypto.createHmac('sha256', secret).update(`jhola-session:${mode}:${password}`).digest();
  const passwordDigest = sha256(password);
  const revoked = new Map(); // nonce -> exp (password mode: logout of a stateless cookie)
  const keySessions = new Map(); // byok: sid -> { key, uid, exp }. Memory only.
  const loginLimiter = createLimiter({ limit: 5, windowMs: 15 * 60e3 });
  const check = validateKey || ((key) => runAs({ key }, () => getWallet()));

  const uidFor = (key) => crypto.createHmac('sha256', pepper).update(key).digest('hex').slice(0, 16);
  const sign = (payload) => crypto.createHmac('sha256', signKey).update(payload).digest('base64url');

  function issue(now = Date.now(), nonce = crypto.randomBytes(18).toString('base64url')) {
    const payload = `v1.${now + COOKIE_MAX_AGE_MS}.${nonce}`;
    return `${payload}.${sign(payload)}`;
  }

  function verify(token, now = Date.now()) {
    if (typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') return null;
    const payload = parts.slice(0, 3).join('.');
    const given = Buffer.from(parts[3]);
    const want = Buffer.from(sign(payload));
    if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return null;
    const exp = Number(parts[1]);
    if (!Number.isFinite(exp) || exp <= now) return null;
    if (revoked.has(parts[2])) return null;
    return { exp, nonce: parts[2] };
  }

  function pruneSessions(now = Date.now()) {
    for (const [sid, s] of keySessions) if (s.exp <= now) keySessions.delete(sid);
    while (keySessions.size > MAX_SESSIONS) keySessions.delete(keySessions.keys().next().value);
  }

  // The user this request acts for, or null when not signed in.
  function userOf(req, now = Date.now()) {
    if (mode === 'none') return { uid: OWNER, useEnv: true };
    const tok = verify(parseCookies(req.headers.cookie)[COOKIE], now);
    if (!tok) return null;
    if (mode === 'password') return { uid: OWNER, useEnv: true };
    const s = keySessions.get(tok.nonce);
    if (!s || s.exp <= now) { keySessions.delete(tok.nonce); return null; }
    s.exp = now + ttlMs; // sliding
    return { uid: s.uid, key: s.key };
  }

  function setCookie(req, res, token) {
    res.cookie(COOKIE, token, { httpOnly: true, secure: req.secure, sameSite: 'strict', path: '/', maxAge: COOKIE_MAX_AGE_MS });
  }
  function clearCookie(req, res) {
    res.clearCookie(COOKIE, { httpOnly: true, secure: req.secure, sameSite: 'strict', path: '/' });
  }

  const ipOf = (req) => req.ip || 'unknown';
  const notHere = (res) => res.status(404).json({ error: 'Not found', code: 'not_found' });

  // POST /api/login {password} — password mode.
  function login(req, res) {
    if (mode === 'none') return res.status(204).end();
    if (mode !== 'password') return notHere(res);
    const ip = ipOf(req);
    const wait = loginLimiter.blocked(ip);
    if (wait) return rateLimited(res, wait);
    const given = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!given || !crypto.timingSafeEqual(sha256(given), passwordDigest)) {
      loginLimiter.hit(ip);
      return res.status(401).json({ error: 'Wrong password', code: 'bad_password' });
    }
    loginLimiter.reset(ip);
    setCookie(req, res, issue());
    res.status(204).end();
  }

  // POST /api/session {apiKey} — byok mode. The key is checked, then held in memory only.
  async function startSession(req, res) {
    if (mode !== 'byok') return notHere(res);
    const ip = ipOf(req);
    const wait = loginLimiter.blocked(ip);
    if (wait) return rateLimited(res, wait);
    const key = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const badKey = () => {
      loginLimiter.hit(ip);
      return res.status(401).json({ error: 'That key did not work', code: 'bad_key' });
    };
    if (!KEY_RE.test(key)) return badKey();
    try {
      await check(key);
    } catch (err) {
      if (err instanceof TinyFishError && [400, 401, 403].includes(err.status)) return badKey();
      console.error('[auth] key check failed:', err.status || '', err.code || 'error');
      return res.status(502).json({ error: 'Could not reach TinyFish to check the key. Please try again.', code: 'upstream' });
    }
    loginLimiter.reset(ip);
    pruneSessions();
    const sid = crypto.randomBytes(18).toString('base64url');
    keySessions.set(sid, { key, uid: uidFor(key), exp: Date.now() + ttlMs });
    setCookie(req, res, issue(Date.now(), sid));
    res.status(204).end();
  }

  // POST /api/logout and DELETE /api/session.
  function logout(req, res) {
    const tok = verify(parseCookies(req.headers.cookie)[COOKIE]);
    if (tok) {
      keySessions.delete(tok.nonce);
      revoked.set(tok.nonce, tok.exp);
      const now = Date.now();
      for (const [n, exp] of revoked) if (exp <= now) revoked.delete(n);
    }
    clearCookie(req, res);
    res.status(204).end();
  }

  const me = (req, res) => res.json({ authed: !!userOf(req), authMode: mode, authRequired: mode !== 'none' });

  // Runs the rest of the request as the signed-in user; 401 otherwise.
  function requireUser(req, res, next) {
    const user = userOf(req);
    if (!user) return res.status(401).json({ error: 'Sign in needed', code: 'auth' });
    req.uid = user.uid;
    runAs(user, next);
  }

  // Without sign-in the app is for this computer only: refuse other Host
  // names (stops DNS rebinding and LAN access to an unlocked server).
  function localOnly(req, res, next) {
    if (mode !== 'none' || LOCAL_HOSTS.has(req.hostname)) return next();
    res.status(403).json({ error: 'Set AUTH_MODE and sign-in to use Jhola from another device.', code: 'forbidden' });
  }

  return { mode, required: mode !== 'none', uidFor, issue, verify, login, startSession, logout, me, requireUser, localOnly, sessionCount: () => keySessions.size };
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Blocks cross-site writes: a browser always sends Origin on cross-origin
// POST/PUT/DELETE. Requests with no Origin and no Referer (curl) still need the cookie.
export function originCheck(req, res, next) {
  if (!MUTATING.has(req.method)) return next();
  const src = req.get('origin') || req.get('referer');
  if (!src) return next();
  let host;
  try { host = new URL(src).host; } catch { host = null; }
  if (host && host === req.host) return next();
  res.status(403).json({ error: 'This request came from another site.', code: 'bad_origin' });
}
