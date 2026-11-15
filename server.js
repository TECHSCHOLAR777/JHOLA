// Jhola — one grocery list, three apps, the cheapest real basket (plus Order, Compare and Forms). Powered by TinyFish.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const isMain = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

// Minimal .env loader (no dependency). Only when run as the server, so tests control their env.
if (isMain && fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const { DATA_DIR, readJSON, writeJSON } = await import('./lib/store.js');
const jobs = await import('./lib/jobs.js');
const tf = await import('./lib/tinyfish.js');
const { createAuth, createLimiter, originCheck } = await import('./lib/auth.js');
const { hashPin, checkPin } = await import('./lib/pin.js');
const { priceHunt } = await import('./lib/chores/priceHunt.js');
const { formFill } = await import('./lib/chores/formFill.js');
const { isSensitiveField } = await import('./lib/safety.js');
const { order } = await import('./lib/chores/order.js');
const { parseOrder } = await import('./lib/orderParse.js');
const { ORDER_STORES, STORE_NAMES } = await import('./lib/stores.js');
const { jhola, knownFees } = await import('./lib/basket/jhola.js');
const { parseList } = await import('./lib/basket/parse.js');
const accounts = await import('./lib/accounts.js');
const { APPS, APP_NAMES } = await import('./public/lib/basket.js');

const CHORES = {
  price_hunt: { run: priceHunt, title: (i) => `Price hunt: ${i.product}` },
  form_fill: { run: formFill, title: (i) => `Form fill: ${hostOf(i.url)}` },
  order: { run: order, title: (i) => `Order: ${i.text.slice(0, 60)}` },
  jhola: { run: jhola, title: (i) => `Jhola: ${i.items.map((x) => x.name).join(', ').slice(0, 60)}` },
};
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

// TinyFish live-view iframes come from *.tinyfish.io (e.g. tetra-data.production.tinyfish.io).
const FRAME_SRC = ['https://*.tinyfish.io', 'https://*.tinyfish.ai', ...(process.env.CSP_FRAME_SRC || '').split(/\s+/).filter(Boolean)];
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  `frame-src 'self' ${FRAME_SRC.join(' ')}`,
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

function securityHeaders(req, res, next) {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Cross-Origin-Opener-Policy': 'same-origin',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
}

const GENERIC_5XX = 'Something went wrong. Please try again.';
const UPSTREAM = 'The shopping service did not answer. Please try again in a minute.';

// Client sees a short message; details go to the server log only.
function sendError(res, err) {
  if (err.expose && err.status >= 400 && err.status < 500) {
    const body = { error: err.message, code: err.code };
    if (err.jobId) body.jobId = err.jobId;
    return res.status(err.status).json(body);
  }
  const upstream = err instanceof tf.TinyFishError;
  console.error(upstream ? `[tinyfish] ${err.status || ''} ${err.code || ''} ${err.message}` : err);
  if (upstream && err.code === 'MISSING_API_KEY') return res.status(503).json({ error: 'Jhola is not set up yet. Ask your caretaker.', code: 'not_ready' });
  res.status(upstream ? 502 : 500).json({ error: upstream ? UPSTREAM : GENERIC_5XX, code: upstream ? 'upstream' : 'server' });
}

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((err) => sendError(res, err));
const bad = (res, error) => res.status(400).json({ error, code: 'bad_request' });

export function createApp(env = process.env) {
  const auth = createAuth(env);
  const pinLimiter = createLimiter({ limit: 5, windowMs: 15 * 60e3 });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.get('/healthz', (_req, res) => res.type('text').send('ok'));
  app.use(auth.localOnly);
  app.use(express.static(path.join(ROOT, 'public')));
  app.use(express.json({ limit: '1mb' }));
  app.use((req, _res, next) => { req.body ??= {}; next(); });
  app.use(originCheck);

  // ---- sign in (open) ----
  app.post('/api/login', auth.login);
  app.post('/api/logout', auth.logout);
  app.get('/api/me', auth.me);

  // ---- everything below needs a session ----
  app.use(auth.requireAuth);
  app.use('/shots', express.static(path.join(DATA_DIR, 'shots'), { fallthrough: false }));

  const profile = () => readJSON('profile.json', {});

  // Personal data (profile, settings) reaches the chore by closure, never the stored job.
  function startChore(type, input) {
    const chore = CHORES[type];
    let secret = null;
    if (type === 'form_fill') secret = { profile: profile() };
    if (type === 'order') secret = { profile: profile(), settings: publicSettings() };
    if (type === 'jhola') secret = { pincode: profile().pincode || '' };
    const job = jobs.runChore(type, input, chore.title(input), chore.run, secret);
    return { id: job.id };
  }

  // ---- status ----
  let walletCache = { at: 0, value: null };
  app.get('/api/status', wrap(async (_req, res) => {
    if (!process.env.TINYFISH_API_KEY) return res.json({ ready: false, keyValid: false, message: 'Jhola is not set up yet.' });
    if (Date.now() - walletCache.at > 30000) {
      let wallet = null;
      try { wallet = await tf.getWallet(); } catch (err) {
        console.error('[status] wallet check failed:', err.status || '', err.code || err.message);
      }
      walletCache = { at: Date.now(), value: wallet };
    }
    const w = walletCache.value;
    res.json(w ? { ready: true, keyValid: true, balance: w.available_balance, currency: w.currency } : { ready: true, keyValid: false });
  }));

  // ---- chores ----
  app.post('/api/price-hunt', wrap((req, res) => {
    if (!String(req.body.product || '').trim()) return bad(res, 'Product is required');
    res.json(startChore('price_hunt', req.body));
  }));
  app.post('/api/form-fill', wrap((req, res) => {
    if (!/^https?:\/\//.test(req.body.url || '')) return bad(res, 'A full https:// form URL is required');
    res.json(startChore('form_fill', req.body));
  }));

  // ---- Jhola: one list, three apps ----
  app.post('/api/jhola/parse', (req, res) => res.json({ items: parseList(String(req.body.text || '').slice(0, 2000)) }));
  app.post('/api/jhola', wrap((req, res) => {
    const items = (Array.isArray(req.body.items) ? req.body.items : []).slice(0, 25).map((i) => ({
      id: String(i?.id || crypto.randomUUID().slice(0, 8)).slice(0, 12),
      name: String(i?.name || '').trim().slice(0, 80),
      quantity: Math.max(1, Math.min(Number(i?.quantity) || 1, 50000)),
      unit: ['g', 'ml', 'pc'].includes(i?.unit) ? i.unit : 'pc',
      brand: i?.brand ? String(i.brand).trim().toLowerCase().slice(0, 40) : null,
      allowSubstitute: i?.allowSubstitute !== false,
    })).filter((i) => i.name);
    if (!items.length) return bad(res, 'Add at least one item.');
    const apps = (Array.isArray(req.body.apps) ? req.body.apps : APPS).filter((a) => APPS.includes(a));
    if (!apps.length) return bad(res, 'Pick at least one app.');
    res.json(startChore('jhola', { items, apps }));
  }));
  app.get('/api/jhola/fees', (_req, res) => res.json(knownFees()));

  // ---- Setup: connected apps (log in once, India-proxy profiles) ----
  app.get('/api/accounts', (_req, res) => {
    const acc = accounts.listAccounts();
    res.json(APPS.map((a) => ({ app: a, name: APP_NAMES[a], connected: !!acc[a]?.connectedAt, expired: !!acc[a]?.expired, connectedAt: acc[a]?.connectedAt || null })));
  });
  app.post('/api/accounts/:app/open', wrap(async (req, res) => {
    // purpose "pay": the same window, opened on the shopper's own logged-in session so they can pay themselves.
    res.json(await accounts.openWindow(req.params.app, { purpose: req.body.purpose === 'pay' ? 'pay' : 'login' }));
  }));
  app.get('/api/accounts/window/:sid/frame', wrap(async (req, res) => {
    const { buf, url } = await accounts.frame(req.params.sid);
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Page-Url': encodeURI(url) }).send(buf);
  }));
  app.post('/api/accounts/window/:sid/input', wrap(async (req, res) => res.json(await accounts.input(req.params.sid, req.body))));
  app.post('/api/accounts/window/:sid/close', wrap(async (req, res) => res.json(await accounts.closeWindow(req.params.sid, !!req.body.save))));
  app.delete('/api/accounts/:app', wrap(async (req, res) => res.json(await accounts.disconnect(req.params.app))));

  // ---- order (one text box) ----
  app.post('/api/order/parse', (req, res) => {
    const plan = parseOrder(String(req.body.text || '').slice(0, 500), 'IN');
    res.json({ ...plan, stores: plan.store ? [plan.store] : publicSettings().defaultStores, usingDefaults: !plan.store });
  });
  app.post('/api/order', wrap((req, res) => {
    const text = String(req.body.text || '').trim();
    if (!text) return bad(res, 'Tell me what you need.');
    res.json(startChore('order', { text: text.slice(0, 500) }));
  }));

  // ---- caretaker settings (default stores, simple mode), optionally PIN-locked ----
  function publicSettings() {
    const s = readJSON('settings.json', {});
    return {
      defaultStores: s.defaultStores?.length ? s.defaultStores : ['blinkit.com', 'amazon.in'],
      simpleMode: !!s.simpleMode,
      caretakerName: s.caretakerName || '',
      caretakerPhone: s.caretakerPhone || '',
      hasPin: !!s.pinHash,
    };
  }
  // Checks the PIN with a per-IP throttle on wrong tries. Returns true, or sends the error itself.
  function pinGate(req, res, cur) {
    if (!cur.pinHash) return true;
    const ip = req.ip || 'unknown';
    const wait = pinLimiter.blocked(ip);
    if (wait) {
      res.set('Retry-After', String(wait));
      res.status(429).json({ ok: false, error: 'Too many tries. Please wait a few minutes.', code: 'rate_limited' });
      return false;
    }
    const { ok, upgrade } = checkPin(cur, req.body.pin);
    if (!ok) {
      pinLimiter.hit(ip);
      res.status(403).json({ ok: false, error: 'Wrong caretaker PIN', code: 'bad_pin' });
      return false;
    }
    pinLimiter.reset(ip);
    if (upgrade) writeJSON('settings.json', { ...cur, ...upgrade });
    return true;
  }
  app.get('/api/settings', (_req, res) => res.json({ ...publicSettings(), stores: ORDER_STORES.map((d) => ({ domain: d, name: STORE_NAMES[d] || d })) }));
  app.put('/api/settings', (req, res) => {
    const cur = readJSON('settings.json', {});
    if (!pinGate(req, res, cur)) return;
    const b = req.body;
    const next = {
      ...readJSON('settings.json', {}),
      defaultStores: Array.isArray(b.defaultStores) ? b.defaultStores.filter((d) => ORDER_STORES.includes(d)).slice(0, 4) : cur.defaultStores,
      simpleMode: typeof b.simpleMode === 'boolean' ? b.simpleMode : !!cur.simpleMode,
      caretakerName: String(b.caretakerName ?? cur.caretakerName ?? '').slice(0, 80),
      caretakerPhone: String(b.caretakerPhone ?? cur.caretakerPhone ?? '').slice(0, 20),
    };
    if (b.newPin && /^\d{4,6}$/.test(String(b.newPin))) Object.assign(next, hashPin(String(b.newPin)));
    if (b.clearPin) { delete next.pinHash; delete next.pinSalt; }
    writeJSON('settings.json', next);
    res.json(publicSettings());
  });
  app.post('/api/settings/unlock', (req, res) => {
    if (!pinGate(req, res, readJSON('settings.json', {}))) return;
    res.json({ ok: true });
  });

  // ---- jobs ----
  const snapshot = (job) => ({ ...job, cost: jobs.costOf(job.usage) });
  app.get('/api/jobs', (_req, res) => res.json(jobs.listJobs()));
  app.get('/api/jobs/:id', (req, res) => {
    const job = jobs.getJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Not found', code: 'not_found' });
    res.json(snapshot(job));
  });
  app.get('/api/jobs/:id/stream', (req, res) => {
    const job = jobs.getJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Not found', code: 'not_found' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
    send({ kind: 'snapshot', job: snapshot(job) });
    const off = jobs.onJob(job.id, send);
    const ping = setInterval(() => res.write(': ping\n\n'), 15000);
    req.on('close', () => { off(); clearInterval(ping); });
  });
  app.post('/api/jobs/:id/approve', (req, res) => {
    const data = req.body.data && typeof req.body.data === 'object' ? req.body.data : {};
    const ok = jobs.answerApproval(req.params.id, !!req.body.approved, data);
    res.status(ok ? 200 : 409).json(ok ? { ok } : { ok, error: 'Nothing is waiting for an answer.', code: 'no_approval' });
  });
  app.post('/api/jobs/:id/cancel', wrap(async (req, res) => {
    const job = await jobs.cancelJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Not found', code: 'not_found' });
    res.json(snapshot(job));
  }));
  app.post('/api/jobs/:id/rerun', wrap((req, res) => {
    const job = jobs.getJob(req.params.id);
    if (!job || !CHORES[job.type]) return res.status(404).json({ error: 'Not found', code: 'not_found' });
    const { profile: _p, settings: _s, ...input } = job.input || {};
    res.json(startChore(job.type, input));
  }));
  app.delete('/api/jobs/:id', wrap(async (req, res) => res.json({ ok: await jobs.deleteJob(req.params.id) })));

  // ---- profile (used only by Form Fill, stored locally) ----
  app.get('/api/profile', (_req, res) => res.json(profile()));
  app.put('/api/profile', (req, res) => {
    const clean = Object.fromEntries(Object.entries(req.body).filter(([k, v]) => typeof k === 'string' && typeof v === 'string').map(([k, v]) => [k.trim().slice(0, 60), v.trim().slice(0, 500)]).filter(([k]) => k && !isSensitiveField(k)).slice(0, 40));
    writeJSON('profile.json', clean);
    res.json(clean);
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found', code: 'not_found' }));
  // Body parse errors and anything thrown outside wrap().
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
      return res.status(err.status || 400).json({ error: 'That request could not be read.', code: 'bad_request' });
    }
    if (err.status === 404) return res.status(404).json({ error: 'Not found', code: 'not_found' });
    sendError(res, err);
  });

  return app;
}

function start() {
  let app;
  try { app = createApp(); } catch (err) {
    console.error(`\n  ✖  ${err.message}\n`);
    process.exit(1);
  }
  const PORT = Number(process.env.PORT) || 4321;
  const HOST = process.env.HOST || '0.0.0.0';
  const server = app.listen(PORT, HOST, () => {
    console.log(`\n  🛍️  Jhola is running → http://localhost:${PORT} (listening on ${HOST})\n`);
    if (!process.env.TINYFISH_API_KEY) console.log('  ⚠  TINYFISH_API_KEY is not set — add it to .env\n');
    if (!process.env.APP_PASSWORD) console.log('  ⚠  APP_PASSWORD is not set — sign-in is off and only this computer can open Jhola\n');
  });
  server.on('error', (err) => {
    console.error(`\n  ✖  Could not listen on ${HOST}:${PORT}: ${err.code === 'EADDRINUSE' ? 'that port is already in use' : err.message}\n`);
    process.exit(1);
  });
  let stopping = false;
  const stop = async (sig) => {
    if (stopping) return;
    stopping = true;
    console.log(`\n  ${sig}: shutting down`);
    server.close();
    await Promise.race([
      Promise.all([
        ...jobs.activeJobs().map((j) => jobs.cancelJob(j.id).catch(() => {})),
        accounts.closeAllWindows().catch(() => {}),
      ]),
      new Promise((r) => setTimeout(r, 8000)),
    ]);
    jobs.flushJobs();
    process.exit(0);
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

if (isMain) start();
