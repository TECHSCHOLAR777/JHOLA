import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.JHOLA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-demo-'));
const { jhola } = await import('../lib/basket/jhola.js');
const { readList } = await import('../lib/basket/read.js');
const { optimise } = await import('../public/lib/basket.js');
const { demoDeps, demoAccounts, setDemoDelay } = await import('../lib/demo.js');

setDemoDelay(0);
globalThis.fetch = () => { throw new Error('demo mode must not touch the network'); };

const planOf = (req) => optimise({ items: req.items, offers: req.offers, fees: req.fees, apps: req.apps }).best;
const approve = (req) => ({
  approved: true,
  data: { plan: { lines: planOf(req).lines.map((l) => ({ itemId: l.itemId, app: l.app, productName: l.offer.productName, packLabel: l.offer.packLabel, packs: l.packs })) } },
});

function ctxFor(answer, signal) {
  const ctx = {
    signal, events: [], approvals: [], state: {},
    log: (msg, extra = {}) => ctx.events.push({ msg, ...extra }),
    step: () => {},
    update: (patch) => Object.assign(ctx.state, patch),
    usage: () => {},
    askApproval: async (req) => { ctx.approvals.push(req); return answer(req); },
  };
  return ctx;
}

// Read the way the app reads it, answering "any" (or "yes, these words") to each question.
function readAnswered(text) {
  const answers = {};
  for (let i = 0; i < 5; i++) {
    const items = readList({ text, answers });
    const open = items.filter((it) => it.ask);
    if (!open.length) return items;
    for (const it of open) answers[it.id] = (it.ask.options.find((o) => /:any$/.test(o.id)) ?? it.ask.options[0]).id;
  }
  throw new Error('still asking after 5 rounds');
}

const run = async (text, answer = approve, signal) => {
  const ctx = ctxFor(answer, signal);
  const items = readAnswered(text).map((it, i) => ({ ...it, id: `i${i}` }));
  return { ctx, items, out: await jhola(ctx, { items }, demoDeps) };
};

// Counts fill runs without changing behaviour.
async function countingFills(fn) {
  const real = demoDeps.runAgent;
  let fills = 0;
  demoDeps.runAgent = (body, opts) => { if (body.output_schema.properties.order_placed) fills++; return real(body, opts); };
  try { await fn(); } finally { demoDeps.runAgent = real; }
  return fills;
}

test('a full run ends done, splits across two apps and flags the changed price', async () => {
  const { ctx, out } = await run('atta 5kg, chawal 5kg');
  assert.equal(out.status, 'done');
  assert.deepEqual(out.carts.map((c) => c.app).sort(), ['blinkit', 'zepto']);
  assert.equal(planOf(ctx.approvals[0]).apps.length, 2);
  assert.ok(out.carts.every((c) => c.state === 'filled' && c.cart.order_placed === false && c.cart.final_url.endsWith('/cart')));
  assert.deepEqual(out.notices.map((n) => [n.notice, n.app, n.diff]), [['price_changed', 'zepto', 15]]);
  assert.ok(ctx.events.filter((e) => e.progress).length >= 8);
  // Same input, same answer, even after fees were learned from the first cart.
  const again = await run('atta 5kg, chawal 5kg');
  assert.deepEqual(again.out.carts.map((c) => [c.app, c.planned, c.actual]), out.carts.map((c) => [c.app, c.planned, c.actual]));
});

test('common Hinglish items are found; unknown ones are unavailable, not mispriced', async () => {
  const { ctx, items } = await run('doodh 1 litre, dahi, bread, anda 12, atta 5kg, chawal, toor dal, cheeni, namak, tel, chai, maggi 4, makhan, pyaz, aloo, tamatar, dhaniya, kela 6, biskut, sabun, peanut butter, dragon fruit', () => ({ approved: false }));
  const { offers } = ctx.approvals[0];
  const none = items.filter((i) => !Object.values(offers[i.id]).some((l) => l.length)).map((i) => i.name);
  assert.deepEqual(none, ['dragon fruit']);
  // Plain butter may be shown for peanut butter, but only as a swap that needs a yes.
  const swap = items.find((i) => i.name.includes('peanut'));
  assert.ok(Object.values(offers[swap.id]).flat().every((o) => o.matchKind === 'substitute'));
});

test('a type the person chose, and Parle-G as glucose biscuits, are found as asked', async () => {
  const { ctx, items } = await run('sugar 1 kg, everyday rice 5 kg, glucose biscuit 1', () => ({ approved: false }));
  for (const it of items) assert.equal(ctx.approvals[0].offers[it.id].blinkit[0]?.matchKind, 'exact', it.name);
});

test('the out-of-stock item is missing on one app only', async () => {
  const { ctx } = await run('paneer', () => ({ approved: false }));
  const o = ctx.approvals[0].offers.i0;
  assert.equal(o.instamart.length, 0);
  assert.ok(o.blinkit.length && o.zepto.length);
});

test('declining touches no cart', async () => {
  let out;
  const fills = await countingFills(async () => { ({ out } = await run('atta 5kg', () => ({ approved: false }))); });
  assert.equal(out.status, 'cancelled');
  assert.equal(fills, 0);
});

test('abort stops the run before any approval or cart', async () => {
  const ac = new AbortController();
  setDemoDelay(200);
  setTimeout(() => ac.abort(), 20);
  try {
    const { ctx, out } = await run('atta 5kg', approve, ac.signal);
    assert.equal(out.status, 'failed');
    assert.equal(ctx.approvals.length, 0);
    assert.equal(ctx.events.filter((e) => e.progress).length, 0);
    await assert.rejects(demoDeps.runAgent({ profile_id: 'demo-zepto', goal: '' }, { signal: ac.signal }), { name: 'AbortError' });
  } finally { setDemoDelay(0); }
});

test('demo accounts are connected for all three apps', () => {
  const a = demoAccounts();
  assert.deepEqual(Object.keys(a), ['blinkit', 'zepto', 'instamart']);
  assert.ok(Object.values(a).every((x) => x.connectedAt && x.expired === false));
});

test('sample history gives usuals, a saving and usual prices', async () => {
  const { demoHistory } = await import('../lib/demo.js');
  const { usuals, savings, usualPrice } = await import('../lib/household.js');
  const now = Date.UTC(2026, 11, 25, 6);
  const past = await demoHistory(now);
  assert.ok(past.every((j) => j.result.status === 'done'));
  const milk = usuals(past, now).find((u) => u.name === 'milk');
  assert.deepEqual([milk.times, milk.everyDays, milk.due], [4, 7, true]);
  assert.ok(savings(past, now).saved > 0);
  assert.ok(usualPrice(past, { app: 'zepto', productName: 'Amul Taaza Toned Milk', packLabel: '500 ml' }, now) < 28);
});
