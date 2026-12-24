import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.JHOLA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-test-'));
const { jhola, learnFees, mapResults, linesFromPlan, queryFor, CHUNK } = await import('../lib/basket/jhola.js');
const { detectOrderPlaced } = await import('../lib/safety.js');

// ---------- fee learning ----------
const RULES = { deliveryFee: 30, freeDeliveryAbove: 199, handlingFee: 2, smallCartFee: 20, smallCartThreshold: 99, otherFees: 0 };

test('fee learning: a free-delivery cart never saves a ₹0 delivery fee', () => {
  const next = learnFees(RULES, { item_total: 250, delivery_fee: 0, handling_fee: 4 });
  assert.equal(next.deliveryFee, 30);
  assert.equal(next.freeDeliveryAbove, 199); // 250 is already above it
  assert.equal(next.handlingFee, 4);
  // Free at 150 → the threshold is at most 150.
  assert.equal(learnFees(RULES, { item_total: 150, delivery_fee: 0 }).freeDeliveryAbove, 150);
  assert.equal(learnFees(RULES, { item_total: 150, delivery_fee: 0 }).deliveryFee, 30);
});

test('fee learning: a paid delivery above the threshold raises the threshold', () => {
  const next = learnFees(RULES, { item_total: 220, delivery_fee: 25 });
  assert.equal(next.deliveryFee, 25);
  assert.equal(next.freeDeliveryAbove, 221);
  // A stated threshold beats inference.
  assert.equal(learnFees(RULES, { item_total: 220, delivery_fee: 25, free_delivery_above: 299 }).freeDeliveryAbove, 299);
});

test('fee learning: surge fees are never saved; small-cart threshold learned', () => {
  const next = learnFees(RULES, { item_total: 80, delivery_fee: 30, surge_fee: 25, other_fees: 3, small_cart_fee: 15 });
  assert.equal(next.otherFees, 3);
  const { learnedAt, ...rules } = next; // the clock can contain any digits
  assert.equal(Object.values(rules).includes(25), false);
  assert.equal('surgeFee' in next || 'surge_fee' in next, false);
  assert.equal(next.smallCartFee, 15);
  assert.equal(next.smallCartThreshold, 99);
  assert.equal(learnFees(RULES, { item_total: 120, small_cart_fee: 25 }).smallCartThreshold, 121);
  assert.equal(learnFees(RULES, { item_total: 80, small_cart_fee: 0 }).smallCartThreshold, 80);
  // Missing numbers teach nothing.
  const same = learnFees(RULES, { delivery_fee: 0 });
  assert.equal(same.freeDeliveryAbove, 199);
  assert.equal(same.deliveryFee, 30);
});

// ---------- result mapping ----------
const it = (id, name, quantity = 1, unit = 'pc', brand = null) => ({ id, name, quantity, unit, brand });

test('mapping uses echoed queries, never positions', () => {
  const items = [it('a', 'milk', 1000, 'ml'), it('b', 'atta', 5000, 'g'), it('c', 'maggi', 4)];
  const results = [
    { query: 'maggi', results: [{ name: 'Maggi', price: 14 }] }, // reordered
    { query: 'MILK 1 L', results: [{ name: 'Amul Milk', price: 66 }] }, // case differs
    // atta skipped by the agent
  ];
  const { byItem, unmatched } = mapResults(items, results);
  assert.equal(byItem.a[0].name, 'Amul Milk');
  assert.equal(byItem.c[0].name, 'Maggi');
  assert.deepEqual(byItem.b, []);
  assert.deepEqual(unmatched, ['b']);
});

test('mapping: item_no only counts when the query agrees, numbers included', () => {
  const items = [it('a', 'amul butter', 100, 'g', 'amul'), it('b', 'amul butter', 500, 'g', 'amul')];
  assert.equal(queryFor(items[1]), 'amul butter 500 g');
  // Agent echoed slightly different text and swapped numbers on item 2.
  const { byItem, unmatched } = mapResults(items, [
    { item_no: 1, query: 'Amul Butter (100 g)', results: [{ name: 'Amul Butter 100 g', price: 58 }] },
    { item_no: 2, query: 'amul butter 100 g pack', results: [{ name: 'Amul Butter 100 g', price: 58 }] },
  ]);
  assert.equal(byItem.a[0].price, 58);
  assert.deepEqual(byItem.b, []);
  assert.deepEqual(unmatched, ['b']);
  // Garbage in, nothing out.
  assert.deepEqual(mapResults(items, null).unmatched, ['a', 'b']);
  assert.deepEqual(mapResults(items, [null, 'x', { results: 'no' }]).unmatched, ['a', 'b']);
});

test('approved plan: duplicate items, unknown apps and products are dropped', () => {
  const offers = { a: { zepto: [{ productName: 'Milk', packLabel: '500 ml', price: 30, packs: 2 }, { productName: 'Milk', packLabel: '1 L', price: 58, packs: 1, lineCost: 58, matchKind: 'exact' }] } };
  const byApp = linesFromPlan({ lines: [
    { itemId: 'a', app: 'zepto', productName: 'Milk', packLabel: '1 L', packs: 1 },
    { itemId: 'a', app: 'zepto', productName: 'Milk', packLabel: '500 ml', packs: 2 }, // duplicate item
    { itemId: 'a', app: 'evil', productName: 'Milk', packs: 1 },
    { itemId: 'x', app: 'zepto', productName: 'Gold', packs: 1 },
  ] }, offers, ['zepto']);
  assert.equal(byApp.zepto.length, 1);
  assert.equal(byApp.zepto[0].packLabel, '1 L');
  assert.deepEqual(linesFromPlan({ lines: 'nope' }, offers, ['zepto']), {});
  assert.deepEqual(linesFromPlan(undefined, offers, ['zepto']), {});
});

// ---------- order guard ----------
test('order guard: flag, confirmation URL or text → order_placed', () => {
  assert.equal(detectOrderPlaced({ result: { order_placed: true, lines: [] } }).kind, 'order_placed');
  assert.equal(detectOrderPlaced({ result: { order_placed: false, final_url: 'https://blinkit.com/order-success/123456' } }).kind, 'order_placed');
  assert.equal(detectOrderPlaced({ result: { order_placed: false, final_url: 'https://www.zeptonow.com/order/confirmation?id=9' } }).kind, 'order_placed');
  assert.equal(detectOrderPlaced({ result: { order_placed: false, note: 'Your order has been placed!' } }).kind, 'order_placed');
  assert.equal(detectOrderPlaced({ result: { order_placed: false, final_url: 'https://www.swiggy.com/instamart/payment' } }).kind, 'payment_page');
  // A cart page and a product called "Thank You" are fine.
  assert.equal(detectOrderPlaced({ result: { order_placed: false, final_url: 'https://www.swiggy.com/checkout', lines: [{ name: 'Thank You Cookies', qty: 1, price: 40 }] } }), null);
  assert.equal(detectOrderPlaced({ result: { order_placed: false, final_url: 'https://www.zeptonow.com/cart' } }), null);
  assert.equal(detectOrderPlaced({}), null);
});

// ---------- the whole flow, with fake TinyFish ----------
function fakeCtx(planFor) {
  const events = [];
  const ctx = {
    events, approvals: [], state: {},
    log: (msg, extra = {}) => events.push({ kind: 'log', msg, ...extra }),
    step: (stage, msg) => events.push({ kind: 'stage', stage, msg }),
    update: (patch) => Object.assign(ctx.state, patch),
    usage: () => {},
    askApproval: async (req) => { ctx.approvals.push(req); return planFor(req); },
  };
  return ctx;
}

const listFrom = (goal) => [...goal.matchAll(/^ {3}(\d+)\. (.+)$/gm)].map((m) => ({ no: +m[1], query: m[2] }));
const searchAnswer = (goal, price) => ({
  status: 'COMPLETED',
  result: { error: 'none', items: listFrom(goal).reverse().map((q) => ({ item_no: q.no, query: q.query, found: true, results: [{ name: q.query, pack: '', price, in_stock: true }] })) },
});

function fakeDeps({ runAgent, ensureProfile, connected = ['blinkit', 'zepto', 'instamart'] }) {
  const files = {};
  return {
    files,
    runAgent,
    cancelRun: async () => {},
    ensureProfile: ensureProfile || (async (app) => `prof-${app}`),
    accountFor: (app) => (connected.includes(app) ? { connectedAt: 1 } : null),
    markExpired: () => {},
    scanApp: async () => [],
    readJSON: (name, fb) => files[name] ?? fb,
    writeJSON: (name, v) => { files[name] = v; },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms / 1000)),
  };
}

// Approve whatever is cheapest per item among the offered apps.
const approveCheapest = (req) => {
  const lines = req.items.map((i) => {
    const cands = req.apps.flatMap((a) => (req.offers[i.id][a] || []).map((o) => ({ a, o })));
    const best = cands.sort((x, y) => x.o.lineCost - y.o.lineCost)[0];
    return best && { itemId: i.id, app: best.a, productName: best.o.productName, packLabel: best.o.packLabel, packs: best.o.packs };
  }).filter(Boolean);
  return { approved: true, data: { plan: { lines } } };
};

const isFill = (body) => body.output_schema?.properties?.order_placed;

test('one app failing does not fail the job; location_needed is its own state', async () => {
  const deps = fakeDeps({
    ensureProfile: async (app) => { if (app === 'blinkit') throw new Error('profile API down'); return `p-${app}`; },
    runAgent: async (body) => {
      if (isFill(body)) return { status: 'COMPLETED', result: { error: 'none', order_placed: false, lines: [{ name: 'x', qty: 1, price: 50 }], item_total: 50, grand_total: 87, delivery_fee: 30, handling_fee: 2 } };
      if (body.profile_id === 'p-instamart') return { status: 'COMPLETED', result: { error: 'location_needed', items: [] } };
      return searchAnswer(body.goal, 50);
    },
  });
  const ctx = fakeCtx(approveCheapest);
  const out = await jhola(ctx, { items: [{ id: 'a', name: 'milk', quantity: 1, unit: 'pc' }], apps: 'blinkit' /* not an array */ }, deps);
  assert.equal(ctx.state.basket.status.blinkit.state, 'error');
  assert.equal(ctx.state.basket.status.instamart.state, 'location_needed');
  assert.equal(ctx.state.basket.status.zepto.state, 'done');
  assert.deepEqual(ctx.approvals[0].apps, ['zepto']);
  assert.equal(out.status, 'done');
  assert.equal(out.carts[0].app, 'zepto');
  // Fee learning ran on a real cart: delivery stays 30.
  assert.equal(deps.files['fees.json'].zepto.deliveryFee, 30);
});

test('long lists are split into runs of 8; results map across parts', async () => {
  const goals = [];
  const deps = fakeDeps({ runAgent: async (body) => { goals.push(body.goal); return searchAnswer(body.goal, 10); } });
  const items = Array.from({ length: 20 }, (_, i) => ({ id: `i${i}`, name: `thing${i}`, quantity: 1, unit: 'pc' }));
  const ctx = fakeCtx(() => ({ approved: false }));
  await jhola(ctx, { items, apps: ['zepto'] }, deps);
  assert.equal(CHUNK, 8);
  assert.equal(goals.length, 3);
  assert.deepEqual(goals.map((g) => listFrom(g).length), [8, 8, 4]);
  const offers = ctx.approvals[0].offers;
  for (const i of items) assert.equal(offers[i.id].zepto[0].productName, i.name); // reversed answers, still right
});

test('an order-confirmation result stops all other fills with a loud event', async () => {
  const fills = [];
  const deps = fakeDeps({
    runAgent: async (body) => {
      if (!isFill(body)) return searchAnswer(body.goal, body.profile_id === 'prof-zepto' ? 40 : 60);
      fills.push(body.profile_id);
      return { status: 'COMPLETED', result: { error: 'none', order_placed: false, final_url: 'https://www.zeptonow.com/order-success/abc123', lines: [] } };
    },
  });
  const plan = (req) => ({ approved: true, data: { plan: { lines: [
    { itemId: 'a', app: 'zepto', productName: req.offers.a.zepto[0].productName, packs: 1 },
    { itemId: 'b', app: 'instamart', productName: req.offers.b.instamart[0].productName, packs: 1 },
  ] } } });
  const ctx = fakeCtx(plan);
  const out = await jhola(ctx, { items: [{ id: 'a', name: 'milk' }, { id: 'b', name: 'bread' }], apps: ['zepto', 'instamart'] }, deps);
  assert.deepEqual(fills, ['prof-zepto']); // instamart never started
  assert.equal(out.status, 'order_alert');
  assert.equal(out.carts.find((c) => c.app === 'instamart').state, 'stopped');
  assert.equal(out.carts.find((c) => c.app === 'zepto').state, 'order_placed');
  const loud = ctx.events.find((e) => e.notice === 'order_placed');
  assert.ok(loud && loud.level === 'error' && loud.app === 'zepto');
  assert.equal(ctx.state.orderAlert.app, 'zepto');
});

test('a changed cart total is a price_changed notice, not a fake approval', async () => {
  const deps = fakeDeps({
    runAgent: async (body) => (isFill(body)
      ? { status: 'COMPLETED', result: { error: 'none', order_placed: false, final_url: 'https://www.zeptonow.com/cart', lines: [{ name: 'milk', qty: 1, price: 50 }], item_total: 250, grand_total: 290, delivery_fee: 0, surge_fee: 25 } }
      : searchAnswer(body.goal, 250)),
  });
  const ctx = fakeCtx(approveCheapest);
  const out = await jhola(ctx, { items: [{ id: 'a', name: 'milk' }], apps: ['zepto'] }, deps);
  assert.equal(ctx.approvals.length, 1); // only the basket plan
  assert.equal(ctx.approvals[0].kind, 'basket_plan');
  const n = out.notices.find((x) => x.notice === 'price_changed');
  assert.equal(n.app, 'zepto');
  assert.equal(n.planned, 252); // 250 + ₹2 handling (free delivery above 199)
  assert.equal(n.actual, 290);
  assert.equal(n.surge, 25);
  assert.equal(out.status, 'done');
  // Learned fees skip the surge and keep the delivery fee.
  assert.equal(deps.files['fees.json'].zepto.deliveryFee, 30);
});
