// One-household auth: a single APP_PASSWORD, an HMAC-signed session cookie,
// a per-IP login throttle and an Origin check on state-changing requests.
// No dependency: node:crypto only.
import crypto from 'node:crypto';

export const COOKIE = 'jhola_sid';
const MAX_AGE_MS = 30 * 24 * 3600e3;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest();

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
      return e.count >= limit ? Math.ceil((e.resetAt - now) / 1000) : 0;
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

// Reads APP_PASSWORD / SESSION_SECRET / NODE_ENV. Throws when production has no password.
export function createAuth(env = process.env) {
  const password = env.APP_PASSWORD || '';
  const production = env.NODE_ENV === 'production';
  if (!password && production) {
    throw new Error('APP_PASSWORD must be set when NODE_ENV=production. Refusing to start without a password.');
  }
  const required = !!password;
  if (production && !env.SESSION_SECRET) {
    console.warn('[auth] SESSION_SECRET is not set; a random one was generated, so sign-ins end when the server restarts.');
  }
  const secret = env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  // Key depends on the password too, so changing APP_PASSWORD signs everyone out.
  const key = crypto.createHmac('sha256', secret).update(`jhola-session:${password}`).digest();
  const passwordDigest = sha256(password);
  const revoked = new Map(); // nonce -> exp (logout of a stateless cookie)
  const loginLimiter = createLimiter({ limit: 5, windowMs: 15 * 60e3 });

  const sign = (payload) => crypto.createHmac('sha256', key).update(payload).digest('base64url');

  function issue(now = Date.now()) {
    const exp = now + MAX_AGE_MS;
    const payload = `v1.${exp}.${crypto.randomBytes(12).toString('base64url')}`;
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

  const checkPassword = (given) => crypto.timingSafeEqual(sha256(given), passwordDigest);

  const sessionOf = (req) => verify(parseCookies(req.headers.cookie)[COOKIE]);
  const isAuthed = (req) => !required || !!sessionOf(req);

  function setCookie(req, res, token, maxAgeMs) {
    res.cookie(COOKIE, token, {
      httpOnly: true,
      secure: req.secure,
      sameSite: 'strict',
      path: '/',
      maxAge: maxAgeMs,
    });
  }

  function login(req, res) {
    const ip = req.ip || 'unknown';
    const wait = loginLimiter.blocked(ip);
    if (wait) {
      res.set('Retry-After', String(wait));
      return res.status(429).json({ error: 'Too many tries. Please wait a few minutes.', code: 'rate_limited' });
    }
    if (!required) return res.status(204).end();
    const given = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!given || !checkPassword(given)) {
      loginLimiter.hit(ip);
      return res.status(401).json({ error: 'Wrong password', code: 'bad_password' });
    }
    loginLimiter.reset(ip);
    setCookie(req, res, issue(), MAX_AGE_MS);
    res.status(204).end();
  }

  function logout(req, res) {
    const s = sessionOf(req);
    if (s) {
      revoked.set(s.nonce, s.exp);
      const now = Date.now();
      for (const [n, exp] of revoked) if (exp <= now) revoked.delete(n);
    }
    res.clearCookie(COOKIE, { httpOnly: true, secure: req.secure, sameSite: 'strict', path: '/' });
    res.status(204).end();
  }

  const me = (req, res) => res.json({ authed: isAuthed(req), authRequired: required });

  function requireAuth(req, res, next) {
    if (isAuthed(req)) return next();
    res.status(401).json({ error: 'Sign in needed', code: 'auth' });
  }

  // Without a password the app is for this computer only: refuse other Host
  // names (stops DNS rebinding and LAN access to an unlocked server).
  function localOnly(req, res, next) {
    if (required || LOCAL_HOSTS.has(req.hostname)) return next();
    res.status(403).json({ error: 'Set APP_PASSWORD to use Jhola from another device.', code: 'forbidden' });
  }

  return { required, issue, verify, checkPassword, login, logout, me, requireAuth, localOnly };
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
