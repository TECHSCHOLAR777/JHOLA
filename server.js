// Jhola — one grocery list, three apps, the cheapest real basket (plus Order, Compare and Forms). Powered by TinyFish.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const isMain = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

// `npm run demo`: a flag, because setting a variable in an npm script is not portable.
if (isMain && process.argv.includes('--demo')) process.env.JHOLA_DEMO = '1';

// Minimal .env loader (no dependency). Only when run as the server, so tests control their env.
if (isMain && fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
// Demo baskets are made up: keep them out of the real history and savings.
if (isMain && process.env.JHOLA_DEMO === '1') process.env.JHOLA_DATA_DIR = path.join(process.env.JHOLA_DATA_DIR || 'data', 'demo');

const { readJSON, writeJSON, shotsDir } = await import('./lib/store.js');
const { demoDeps, demoAccounts, demoHistory } = await import('./lib/demo.js');
// First demo start: sample past baskets, before lib/jobs.js reads the file.
if (isMain && process.env.JHOLA_DEMO === '1' && !readJSON('jobs.json', null)) {
  writeJSON('jobs.json', await demoHistory());
  writeJSON('profile.json', { pincode: '110085', ...readJSON('profile.json', {}) });
}
const jobs = await import('./lib/jobs.js');
const tf = await import('./lib/tinyfish.js');
const { assertCanSpend, dailyRuns, validDailyRuns } = await import('./lib/spend.js');
const { createAuth, createLimiter, originCheck } = await import('./lib/auth.js');
const { hashPin, checkPin } = await import('./lib/pin.js');
const { priceHunt } = await import('./lib/chores/priceHunt.js');
const { formFill } = await import('./lib/chores/formFill.js');
const { isSensitiveField } = await import('./lib/safety.js');
const { order } = await import('./lib/chores/order.js');
const { parseOrder } = await import('./lib/orderParse.js');
const { ORDER_STORES, STORE_NAMES } = await import('./lib/stores.js');
const { readList, rememberedWords } = await import('./lib/basket/read.js');
const { isReady, openQuestions } = await import('./lib/needs/resolve.js');
const { jhola, knownFees, cleanItems, unacceptedSwaps, linesFromPlan } = await import('./lib/basket/jhola.js');
const { checkPlan, cleanLimits } = await import('./lib/limits.js');
const { usuals, usualPrice, savings, freshOffers, typicalWorth } = await import('./lib/household.js');
const { addressProblem, addressYes, filledShops, PAID_MAX } = await import('./public/lib/checks.js');
const accounts = await import('./lib/accounts.js');
const { APPS, APP_NAMES } = await import('./public/lib/basket.js');
const { converse } = await import('./lib/assistant/converse.js');
const { findSecret, SECRET_MESSAGE } = await import('./lib/secrets.js');
const { eraseUser, exportData } = await import('./lib/privacy.js');
const { createShops } = await import('./lib/shops/index.js');
const { makeTools } = await import('./lib/assistant/tools.js');
const { assistantReady, callModel } = await import('./lib/assistant/model.js');
const { rulesModel } = await import('./lib/assistant/rules.js');

const CHORES = {
  price_hunt: { run: priceHunt, title: (i) => `Price hunt: ${i.product}` },
  form_fill: { run: formFill, title: (i) => `Form fill: ${hostOf(i.url)}` },
  order: { run: order, title: (i) => `Order: ${i.text.slice(0, 60)}` },
  jhola: { run: jhola, title: (i) => `Jhola: ${i.items.map((x) => x.name).join(', ').slice(0, 60)}` },
};
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

// TinyFish live-view iframes come from *.tinyfish.io (e.g. tetra-data.production.tinyfish.io)
// and, per docs.tinyfish.ai/live-preview, *.unikraft.app (e.g. tf-abc.fra0-tinyfish.unikraft.app).
// CSP wildcards cover only the leftmost labels, so the UI also checks the -tinyfish.unikraft.app shape.
const FRAME_SRC = ['https://*.tinyfish.io', 'https://*.tinyfish.ai', 'https://*.unikraft.app', ...(process.env.CSP_FRAME_SRC || '').split(/\s+/).filter(Boolean)];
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
  if (err.expose && err.status >= 400 && (err.status < 500 || err.status === 503)) {
    const body = { error: err.message, code: err.code, ...err.details };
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

const TOO_MANY = 'Too many requests. Please wait a little.';
const exposed = (status, code, message) => Object.assign(new Error(message), { status, code, expose: true });
const DEMO_BLOCKED = 'This is switched off in the demo.';

// Per IP and per user: counts one use, or returns the seconds to wait.
function takeSlot(limiter, req) {
  const keys = [`ip:${req.ip}`, req.uid ? `uid:${req.uid}` : null].filter(Boolean);
  const wait = Math.max(...keys.map((k) => limiter.blocked(k)));
  if (!wait) keys.forEach((k) => limiter.hit(k));
  return wait;
}

// `limit` requests per window, else 429.
function throttle(limiter) {
  return (req, res, next) => {
    const wait = takeSlot(limiter, req);
    if (!wait) return next();
    res.set('Retry-After', String(wait));
    res.status(429).json({ error: TOO_MANY, code: 'rate_limited', retryAfter: wait });
  };
}

const SHOT_RE = /^[0-9a-f-]{36}\.jpg$/;
const APP_FEE_FIELDS = ['deliveryFee', 'freeDeliveryAbove', 'handlingFee', 'smallCartFee', 'smallCartThreshold'];
const TEXT_SIZES = ['normal', 'large', 'xlarge'];
const CHAT_LOG_MAX = 40;

// opts.validateKey, opts.deleteProfile, opts.shops: injectable outside calls (tests).
export function createApp(env = process.env, opts = {}) {
  const auth = createAuth(env, opts);
  const pinLimiter = createLimiter({ limit: 5, windowMs: 15 * 60e3 });
  const apiLimit = throttle(createLimiter({ limit: Number(env.API_RATE_LIMIT) || 1200, windowMs: 5 * 60e3 }));
  const startLimiter = createLimiter({ limit: Number(env.JOB_RATE_LIMIT) || 30, windowMs: 60 * 60e3 });
  const startLimit = throttle(startLimiter);
  const chatLimit = throttle(createLimiter({ limit: 60, windowMs: 60 * 60e3 }));
  const demo = env.JHOLA_DEMO === '1';
  const notInDemo = (_req, res, next) => (demo ? res.status(403).json({ error: DEMO_BLOCKED, code: 'demo' }) : next());
  // Order, Compare and Forms skip the basket's rules, so they stay off unless asked for.
  const labs = env.JHOLA_LABS === '1';
  const OFF = 'This is switched off.';
  const labsOnly = (_req, res, next) => (labs ? next() : res.status(404).json({ error: OFF, code: 'off' }));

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
  app.post('/api/session', wrap(auth.startSession));
  app.delete('/api/session', auth.logout);
  app.post('/api/logout', auth.logout);
  app.get('/api/me', auth.me);

  // ---- everything below needs a session and runs as that user ----
  app.use(auth.requireUser);
  app.use(apiLimit);
  // One door check for every route below, present and future. The exception is the shop's own
  // login window, where typing a phone number and code is the point; those keys are only forwarded.
  app.use((req, res, next) => (!/^\/api\/accounts\/window\/[^/]+\/input\/?$/i.test(req.path) && findSecret(req.body)
    ? res.status(400).json({ error: SECRET_MESSAGE, code: 'secret' })
    : next()));
  const erasing = new Set(); // uids being deleted: nothing may be written for them meanwhile
  app.use((req, res, next) => (erasing.has(req.uid) && req.method !== 'GET'
    ? res.status(409).json({ error: 'Jhola is deleting your data. Please wait.', code: 'busy' })
    : next()));
  // Screenshots: only from the signed-in user's own folder.
  app.get('/shots/:file', (req, res) => {
    if (!SHOT_RE.test(req.params.file)) return res.status(404).json({ error: 'Not found', code: 'not_found' });
    res.set('Cache-Control', 'private, max-age=3600');
    res.sendFile(path.join(shotsDir(), req.params.file), (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: 'Not found', code: 'not_found' });
    });
  });

  const profile = () => readJSON('profile.json', {});

  // The family's avoid list, applied to an order's words with the basket's own matcher.
  function assertAllowed(text) {
    const lines = parseOrder(String(text || ''), 'IN').items.map((it, i) => ({ itemId: i, app: 'x', productName: it.name }));
    const offers = Object.fromEntries(lines.map((l) => [l.itemId, { x: [{ productName: l.productName, packs: 1 }] }]));
    const hit = checkPlan({ plan: { lines }, offers, apps: ['x'], limits: { avoid: publicSettings().limits.avoid } });
    if (hit) throw exposed(403, hit.code, hit.message);
  }

  // Personal data (profile, settings) reaches the chore by closure, never the stored job.
  // fresh: check prices again even if this user saw them a few minutes ago.
  function startChore(type, input, { fresh = false } = {}) {
    if (!labs && type !== 'jhola') throw exposed(404, 'off', OFF);
    if (demo && type !== 'jhola') throw exposed(403, 'demo', DEMO_BLOCKED);
    if (type === 'order') assertAllowed(input.text);
    if (!demo) assertCanSpend(); // say "daily limit" now, not halfway through the job
    const chore = CHORES[type];
    const run = demo ? (ctx, i) => chore.run(ctx, i, demoDeps) : chore.run;
    let secret = null;
    if (type === 'form_fill') secret = { profile: profile() };
    if (type === 'order') secret = { profile: profile(), settings: publicSettings() };
    if (type === 'jhola') {
      const pincode = String(profile().pincode || '').replace(/\D/g, '').slice(0, 6);
      input = { ...input, items: cleanItems(input.items), pincode }; // same item ids the chore will use
      secret = { reuse: fresh ? {} : freshOffers(jobs.listJobs(), input.items, input.apps, { now: Date.now(), pincode }) };
    }
    const job = jobs.runChore(type, input, chore.title(input), run, secret);
    return { id: job.id };
  }

  // ---- reading a list ----
  // The only way a route or the chat gets items: read, then resolve with what this person has told us.
  function read({ text, items, answers }) {
    return readList({ text, items, answers }, {
      usuals: usuals(jobs.listJobs(), Date.now()),
      words: readJSON('words.json', {}),
      avoid: publicSettings().limits.avoid,
    });
  }
  // The only way a price check starts. Nothing is spent while any item has an open question.
  function startBasket(body, { apps: rawApps = body.apps, fresh = false } = {}) {
    const source = {
      text: String(body.text || '').slice(0, 2000),
      items: Array.isArray(body.items) ? body.items.slice(0, 25) : null,
      answers: body.answers && typeof body.answers === 'object' ? body.answers : {},
    };
    const list = read(source);
    const items = list.filter((i) => !i.leftOut);
    const apps = (Array.isArray(rawApps) ? rawApps : APPS).filter((a) => APPS.includes(a));
    if (!items.length) throw exposed(400, 'bad_request', 'Add at least one item.');
    if (!apps.length) throw exposed(400, 'bad_request', 'Pick at least one app.');
    if (!isReady(list)) {
      throw Object.assign(exposed(422, 'needs_answers', 'Please answer the questions about your items first.'),
        { details: { items: list, questions: openQuestions(list, list.length) } });
    }
    const out = startChore('jhola', { items, apps, source }, { fresh });
    // Kept only once a check has really started, so it is what the person confirmed.
    const learned = rememberedWords({ text: source.text, items });
    if (Object.keys(learned).length) {
      writeJSON('words.json', Object.fromEntries(Object.entries({ ...readJSON('words.json', {}), ...learned }).slice(-500)));
    }
    return out;
  }

  // ---- status (per user: their own key and wallet) ----
  const walletCache = new Map(); // uid -> { at, value }
  app.get('/api/status', wrap(async (req, res) => {
    if (demo) return res.json({ ready: true, keyValid: true, wallet: null, demo: true });
    if (auth.mode !== 'byok' && !process.env.TINYFISH_API_KEY) return res.json({ ready: false, keyValid: false, message: 'Jhola is not set up yet.' });
    let c = walletCache.get(req.uid);
    if (!c || Date.now() - c.at > 30000) {
      let wallet = null;
      try { wallet = await tf.getWallet(); } catch (err) {
        console.error('[status] wallet check failed:', err.status || '', err.code || 'error');
      }
      c = { at: Date.now(), value: wallet };
      walletCache.set(req.uid, c);
      if (walletCache.size > 5000) walletCache.delete(walletCache.keys().next().value);
    }
    const w = c.value;
    res.json(w
      ? { ready: true, keyValid: true, balance: w.available_balance, currency: w.currency, wallet: { balance: w.available_balance, currency: w.currency } }
      : { ready: true, keyValid: false, wallet: null });
  }));

  // ---- chores ----
  app.post('/api/price-hunt', labsOnly, startLimit, wrap((req, res) => {
    if (!String(req.body.product || '').trim()) return bad(res, 'Product is required');
    res.json(startChore('price_hunt', req.body));
  }));
  app.post('/api/form-fill', labsOnly, startLimit, wrap((req, res) => {
    if (!/^https?:\/\//.test(req.body.url || '')) return bad(res, 'A full https:// form URL is required');
    res.json(startChore('form_fill', req.body));
  }));

  // ---- Jhola: one list, three apps ----
  app.post('/api/jhola/parse', wrap((req, res) => {
    const items = read(req.body);
    res.json({ items, ready: isReady(items) });
  }));
  app.post('/api/jhola', startLimit, wrap((req, res) => res.json(startBasket(req.body, { fresh: req.body.fresh === true }))));
  app.get('/api/jhola/fees', (_req, res) => res.json(knownFees(demo ? demoDeps : undefined)));

  // ---- chat: the same basket flow, in words ----
  const chatBusy = new Set(); // uids with a turn in flight
  const engine = () => (assistantReady() && auth.mode !== 'byok' ? 'claude' : 'rules'); // the owner's key never pays for visitors
  const chat = () => readJSON('chat.json', { state: {}, log: [] });
  const chatView = (state) => ({ items: state.draft || null, question: openQuestions(state.draft || [], 1)[0] ?? null, jobId: state.jobId || null });
  const chatIdle = (req, res, next) => (chatBusy.has(req.uid)
    ? res.status(409).json({ error: 'Still answering your last message. Please wait.', code: 'busy' })
    : next());

  function chatTools(req) {
    return makeTools({
      readList: read,
      startBasket: (list) => {
        if (takeSlot(startLimiter, req)) throw exposed(429, 'rate_limited', TOO_MANY);
        return startBasket(list, { apps: publicSettings().defaultApps });
      },
      getBasket: (id) => jobs.getJob(id, req.uid) ?? null,
    });
  }

  app.get('/api/chat', (_req, res) => {
    const { state, log } = chat();
    res.json({ messages: log, ...chatView(state), engine: engine() });
  });
  app.post('/api/chat', chatIdle, (req, res, next) => (engine() === 'claude' ? chatLimit(req, res, next) : next()), wrap(async (req, res) => {
    const text = typeof req.body.text === 'string' ? req.body.text.trim().slice(0, 2000) : '';
    if (!text) return bad(res, 'Please type what you need.');
    const { state, log } = chat();
    const abort = new AbortController();
    res.on('close', () => { if (!res.writableFinished) abort.abort(); });
    // A page that asks for events sees the reply as it is made; anyone else gets it whole.
    const live = String(req.get('accept') || '').includes('text/event-stream');
    let streamed = '';
    const send = (event) => {
      if (res.destroyed) return;
      if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
      // Words before a tool call are not the answer: a status clears them on screen.
      streamed = event.kind === 'text' ? streamed + event.delta : '';
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    chatBusy.add(req.uid);
    try {
      const out = await converse({ state, text, tools: chatTools(req), callModel: engine() === 'claude' ? callModel : rulesModel, signal: abort.signal, onEvent: live ? send : undefined });
      // Saved even if the client left, so a started price check is never forgotten.
      const entries = [...log, { role: 'user', text }, { role: 'assistant', text: out.reply }];
      writeJSON('chat.json', { state: out.state, log: entries.slice(-CHAT_LOG_MAX) });
      const answer = { reply: out.reply, source: out.source, ...chatView(out.state) };
      if (!live) return res.json(answer);
      // Replies not written by the model have no pieces of their own: send them a word at a time.
      if (!streamed) {
        for (const delta of out.reply.match(/\S+\s*|\s+/g) ?? []) {
          if (res.destroyed) break;
          send({ kind: 'text', delta });
          await new Promise((r) => setTimeout(r, 25));
        }
      }
      send({ kind: 'done', ...answer });
      res.end();
    } catch (err) {
      if (!res.headersSent) throw err;
      console.error('[chat] stream failed:', err?.code || err?.name || 'error');
      send({ kind: 'error', error: GENERIC_5XX });
      res.end();
    } finally {
      chatBusy.delete(req.uid);
    }
  }));
  app.delete('/api/chat', chatIdle, (_req, res) => {
    writeJSON('chat.json', { state: {}, log: [] });
    res.json({ ok: true });
  });

  // ---- Setup: connected apps (log in once, India-proxy profiles) ----
  app.get('/api/accounts', (_req, res) => {
    const acc = demo ? demoAccounts() : accounts.listAccounts();
    res.json(APPS.map((a) => ({ app: a, name: APP_NAMES[a], connected: !!acc[a]?.connectedAt, expired: !!acc[a]?.expired, connectedAt: acc[a]?.connectedAt || null })));
  });
  app.post('/api/accounts/:app/open', notInDemo, startLimit, wrap(async (req, res) => {
    // purpose "pay": the same window, opened on the shopper's own logged-in session so they can pay themselves.
    res.json(await accounts.openWindow(req.params.app, { purpose: req.body.purpose === 'pay' ? 'pay' : 'login' }));
  }));
  app.get('/api/accounts/window/:sid/frame', notInDemo, wrap(async (req, res) => {
    const { buf, url } = await accounts.frame(req.params.sid);
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Page-Url': encodeURI(url) }).send(buf);
  }));
  app.post('/api/accounts/window/:sid/input', notInDemo, wrap(async (req, res) => res.json(await accounts.input(req.params.sid, req.body))));
  app.post('/api/accounts/window/:sid/close', notInDemo, wrap(async (req, res) => res.json(await accounts.closeWindow(req.params.sid, !!req.body.save))));
  app.delete('/api/accounts/:app', notInDemo, wrap(async (req, res) => res.json(await accounts.disconnect(req.params.app))));

  // ---- order (one text box) ----
  app.post('/api/order/parse', labsOnly, (req, res) => {
    const plan = parseOrder(String(req.body.text || '').slice(0, 500), 'IN');
    res.json({ ...plan, stores: plan.store ? [plan.store] : publicSettings().defaultStores, usingDefaults: !plan.store });
  });
  app.post('/api/order', labsOnly, startLimit, wrap((req, res) => {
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
      defaultApps: Array.isArray(s.defaultApps) && s.defaultApps.length ? s.defaultApps : APPS,
      textSize: TEXT_SIZES.includes(s.textSize) ? s.textSize : 'normal',
      feeOverrides: s.feeOverrides && typeof s.feeOverrides === 'object' ? s.feeOverrides : {},
      limits: cleanLimits(s.limits),
      dailyRuns: dailyRuns(),
      labs,
      hasPin: !!s.pinHash,
      demo,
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
  // Only known apps and fee fields, as rupee numbers 0..100000 (null clears one).
  function cleanFees(raw) {
    const out = {};
    for (const a of APPS) {
      const f = raw[a];
      if (!f || typeof f !== 'object') continue;
      const row = {};
      for (const k of APP_FEE_FIELDS) {
        if (f[k] === undefined) continue;
        const n = f[k] === null || f[k] === '' ? null : Number(f[k]);
        if (n === null || (Number.isFinite(n) && n >= 0 && n <= 100000)) row[k] = n;
      }
      if (Object.keys(row).length) out[a] = row;
    }
    return out;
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
      defaultApps: Array.isArray(b.defaultApps) ? APPS.filter((a) => b.defaultApps.includes(a)) : cur.defaultApps,
      textSize: TEXT_SIZES.includes(b.textSize) ? b.textSize : cur.textSize,
      feeOverrides: b.feeOverrides && typeof b.feeOverrides === 'object' ? cleanFees(b.feeOverrides) : cur.feeOverrides,
      limits: b.limits && typeof b.limits === 'object' ? cleanLimits(b.limits, cur.limits) : cur.limits,
      dailyRuns: validDailyRuns(b.dailyRuns) ? b.dailyRuns : cur.dailyRuns,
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
  // Every :id route sees only the signed-in user's jobs; anyone else's is a 404.
  const notFound = (res) => res.status(404).json({ error: 'Not found', code: 'not_found' });
  const ownJob = (req) => jobs.getJob(req.params.id, req.uid);
  app.get('/api/jobs', (req, res) => res.json(jobs.listJobs(req.uid)));
  app.get('/api/jobs/:id', (req, res) => {
    const job = ownJob(req);
    if (!job) return res.status(404).json({ error: 'Not found', code: 'not_found' });
    res.json(snapshot(job));
  });
  app.get('/api/jobs/:id/stream', (req, res) => {
    const job = ownJob(req);
    if (!job) return res.status(404).json({ error: 'Not found', code: 'not_found' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
    send({ kind: 'snapshot', job: snapshot(job) });
    const off = jobs.onJob(job.id, send);
    const ping = setInterval(() => res.write(': ping\n\n'), 15000);
    req.on('close', () => { off(); clearInterval(ping); });
  });
  // Family limits, on the server's offers and the fees the plan screen shows
  // (the job's, with the caretaker's saved overrides). The PIN allows one approval.
  function withinLimits(req, res, job, data) {
    if (job?.status !== 'awaiting_approval' || job.approval?.kind !== 'basket_plan') return true;
    const { items, offers, apps, fees } = job.approval;
    const { limits, feeOverrides } = publicSettings();
    const shown = Object.fromEntries(apps.map((a) => [a, { ...fees[a], ...feeOverrides[a] }]));
    const hit = checkPlan({ plan: data.plan, offers, fees: shown, apps, limits, items });
    if (!hit) return true;
    const cur = readJSON('settings.json', {});
    if (cur.pinHash && req.body.pin) return pinGate(req, res, cur);
    res.status(403).json({ error: hit.message, code: hit.code });
    return false;
  }
  // Consent, on the server's own offers and kinds: nothing sent by the browser says what a product is.
  function swapsAccepted(req, res, job, data) {
    if (job?.status !== 'awaiting_approval' || job.approval?.kind !== 'basket_plan') return true;
    const { items, offers, apps } = job.approval;
    const names = unacceptedSwaps({ plan: data.plan, offers, apps, items }, req.body.acceptedSwaps ?? data.acceptedSwaps);
    if (!names.length) return true;
    res.status(409).json({ error: `Please check ${names.join(', ')} first. It is not what you asked for.`, code: 'swap_not_accepted', items: names });
    return false;
  }
  // The goods go to the address each app holds: unclear or unread ones need their own yes.
  function addressAccepted(req, res, job, data) {
    if (job?.status !== 'awaiting_approval' || job.approval?.kind !== 'basket_plan') return true;
    const { approvalId, addresses, pincode, offers, apps } = job.approval;
    const used = Object.keys(linesFromPlan(data.plan, offers, apps));
    const problem = addressProblem(addresses, used, pincode);
    if (!problem || (approvalId && data.addressYes === addressYes(approvalId, used))) return true;
    res.status(409).json({ error: problem.message, code: 'address_not_confirmed' });
    return false;
  }
  app.post('/api/jobs/:id/approve', (req, res) => {
    const data = req.body.data && typeof req.body.data === 'object' ? req.body.data : {};
    const job = ownJob(req);
    if (req.body.approved && !(swapsAccepted(req, res, job, data) && addressAccepted(req, res, job, data) && withinLimits(req, res, job, data))) return;
    const ok = !!job && jobs.answerApproval(req.params.id, !!req.body.approved, data);
    res.status(ok ? 200 : 409).json(ok ? { ok } : { ok, error: 'Nothing is waiting for an answer.', code: 'no_approval' });
  });
  app.post('/api/jobs/:id/cancel', wrap(async (req, res) => {
    if (!ownJob(req)) return notFound(res);
    const job = await jobs.cancelJob(req.params.id);
    res.json({ ok: true, ...snapshot(job) });
  }));
  app.post('/api/jobs/:id/rerun', startLimit, wrap((req, res) => {
    const job = ownJob(req);
    if (!job || !CHORES[job.type]) return res.status(404).json({ error: 'Not found', code: 'not_found' });
    const { profile: _p, settings: _s, ...input } = job.input || {};
    if (job.type !== 'jhola') return res.json(startChore(job.type, input));
    // Read and resolved again, with any new answers on top of the ones given then.
    const source = input.source ?? { items: input.items };
    res.json(startBasket({ ...source, answers: { ...source.answers, ...req.body.answers } }, { apps: input.apps }));
  }));
  app.post('/api/jobs/:id/ordered', (req, res) => {
    const job = ownJob(req);
    if (!job) return notFound(res);
    if (!job.finishedAt) return res.status(409).json({ error: 'Jhola is still working on this list.', code: 'busy' });
    const { app: shop, answer, paid } = req.body;
    if (!filledShops(job).includes(shop)) return bad(res, 'No cart was filled there.');
    if (!['yes', 'no', 'later'].includes(answer)) return bad(res, 'Please answer yes, no or not yet.');
    const amount = typeof paid === 'number' && paid > 0 && paid <= PAID_MAX && Math.abs(paid * 100 - Math.round(paid * 100)) < 1e-6;
    if (paid != null && !(answer === 'yes' && amount)) return bad(res, 'Type what you paid in rupees, for example 431 or 431.50.');
    const old = job.orders?.[shop];
    if (answer === 'later' && old && old.answer !== 'later') return res.status(409).json({ error: 'You have already answered this.', code: 'answered' });
    const cart = job.result.carts.find((c) => c.app === shop);
    // Things kept in the cart are paid for too, and the plan's total leaves them out.
    const planned = (cart.includesExisting ? cart.actual : cart.planned) ?? null;
    jobs.recordOrder(job, shop, {
      answer,
      planned,
      paid: answer === 'yes' ? (paid === undefined ? old?.paid ?? null : paid) : null,
      ...(answer === 'later' ? { laters: (old?.laters || 0) + 1 } : {}),
      at: Date.now(),
    });
    res.json({ orders: job.orders });
  });
  app.get('/api/jobs/:id/usual-prices', (req, res) => {
    const job = ownJob(req);
    if (!job) return notFound(res);
    const prices = {};
    if (job.status === 'awaiting_approval' && job.approval?.kind === 'basket_plan') {
      const history = jobs.listJobs(req.uid);
      const now = Date.now();
      for (const byApp of Object.values(job.approval.offers)) {
        for (const o of Object.values(byApp).flat()) {
          const price = usualPrice(history, o, now, { excludeJobId: job.id });
          if (price != null) prices[`${o.app}|${o.productName}|${o.packLabel || ''}`] = price;
        }
      }
    }
    res.json({ prices });
  });
  app.get('/api/household', (req, res) => {
    const history = jobs.listJobs(req.uid);
    const now = Date.now();
    const typical = typicalWorth(history, now);
    // Only worth saying when checking usually costs more than it saves.
    res.json({ usuals: usuals(history, now), savings: savings(history, now), notWorth: typical && typical.saving < typical.cost ? typical : null });
  });
  app.delete('/api/jobs/:id', wrap(async (req, res) => res.json({ ok: !!ownJob(req) && await jobs.deleteJob(req.params.id) })));

  // ---- the person's own data ----
  app.post('/api/export', (req, res) => {
    if (!pinGate(req, res, readJSON('settings.json', {}))) return;
    res.set('Cache-Control', 'no-store').json(exportData(req.uid));
  });
  app.post('/api/delete-everything', wrap(async (req, res) => {
    if (!pinGate(req, res, readJSON('settings.json', {}))) return;
    if (req.body.confirm !== 'delete') return bad(res, 'Please confirm first.');
    if (jobs.activeJobs(req.uid).length || chatBusy.has(req.uid)) {
      throw exposed(409, 'busy', 'Jhola is still working on a list. Stop it or wait for it to finish, then delete.');
    }
    erasing.add(req.uid);
    try {
      await accounts.closeWindows(req.uid);
      const { left } = await eraseUser(req.uid, { shops: opts.shops ?? createShops({ env }), deleteProfile: opts.deleteProfile ?? tf.deleteProfile });
      if (left.length) return res.status(502).json({ ok: false, error: `Not everything was deleted. Still there: ${left.join(' ')}`, code: 'partly_deleted', left });
      res.json({ ok: true });
    } finally {
      erasing.delete(req.uid);
    }
  }));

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
    if (err.status === 404 && !err.expose) return res.status(404).json({ error: 'Not found', code: 'not_found' });
    sendError(res, err);
  });

  app.locals.authMode = auth.mode;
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
    if (process.env.JHOLA_DEMO === '1') console.log('  Demo mode: made-up prices, no real shop is opened.\n');
    else if (app.locals.authMode !== 'byok' && !process.env.TINYFISH_API_KEY) console.log('  ⚠  TINYFISH_API_KEY is not set — add it to .env\n');
    console.log(`  Sign-in mode: ${app.locals.authMode}${app.locals.authMode === 'none' ? ' (no sign-in; only this computer can open Jhola)' : ''}\n`);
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
