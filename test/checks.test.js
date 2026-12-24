// The three checks between a plan and a filled cart: address, what is already in the cart, worth it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-checks-'));
Object.assign(process.env, { JHOLA_DATA_DIR: dataDir, AUTH_MODE: 'none', NODE_ENV: 'test' });
delete process.env.TINYFISH_API_KEY;

const { addressProblem, addressYes, checkingRupees, worthLine, USD_TO_INR } = await import('../public/lib/checks.js');
const { jhola } = await import('../lib/basket/jhola.js');
const { demoDeps, setDemoDelay, setDemoAddress } = await import('../lib/demo.js');
const { typicalWorth } = await import('../lib/household.js');
const { createApp } = await import('../server.js');
const jobs = await import('../lib/jobs.js');

setDemoDelay(0);
let server;
let base;
before(async () => { server = createApp().listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

// ---------- address ----------
const APPS2 = ['blinkit', 'zepto'];
const problem = (blinkit, zepto, pin = '') => addressProblem({ blinkit, zepto }, APPS2, pin)?.reason ?? null;

test('address: PIN codes decide when both have one, else the words', () => {
  assert.equal(problem('Flat 2, Rohini 110085', 'Sector 7, Delhi 110085'), null);
  assert.equal(problem('Rohini 110085', 'Rohini 110086'), 'different');
  assert.equal(problem('Sector 7, Rohini', 'sector 7 rohini'), null);
  assert.equal(problem('Sector 7, Rohini', 'Flat 2, Sector 7, Rohini, Delhi'), null);
  assert.equal(problem('Sector 7, Rohini', 'Sector 17, Rohini'), 'different');
  assert.equal(problem('Sector 7, Rohini', null), 'not_read');
  assert.equal(problem(null, null), 'not_read');
  assert.equal(problem('Rohini 110085', 'Rohini 110085', '411001'), 'pin');
  assert.equal(problem('Rohini 110085', 'Rohini 110085', '110085'), null);
});

// ---------- the chore ----------
const ITEMS = [{ id: 'a', name: 'sugar', quantity: 1000, unit: 'g' }, { id: 'b', name: 'maggi', quantity: 2, unit: 'pc' }];
// Both items on blinkit, so its already-filled cart is always in play.
const onBlinkit = (req, data) => ({ approved: true, data: { ...data, plan: { lines: req.items.map((i) => {
  const o = req.offers[i.id].blinkit[0];
  return { itemId: i.id, app: 'blinkit', productName: o.productName, packLabel: o.packLabel, packs: o.packs };
}) } } });

async function run(data = {}, { change } = {}) {
  const goals = [];
  const logs = [];
  const approvals = [];
  const deps = { ...demoDeps, runAgent: async (body, opts) => {
    const out = await demoDeps.runAgent(body, opts);
    if (body.output_schema.properties.order_placed) { goals.push(body.goal); change?.(out.result); }
    return out;
  } };
  const ctx = { log: (...a) => logs.push(JSON.stringify(a)), step() {}, usage() {}, update() {}, askApproval: async (r) => { approvals.push(r); return onBlinkit(r, data); } };
  const spy = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(spy)) console[k] = (...a) => logs.push(a.join(' '));
  let out;
  try { out = await jhola(ctx, { items: ITEMS, apps: ['blinkit'], pincode: '110085' }, deps); } finally { Object.assign(console, spy); }
  return { out, cart: out.carts[0], goal: goals[0], fills: goals.length, logs: logs.join('\n'), approval: approvals[0] };
}

test('the approval carries each address, an id and keep as the cart default; no address is logged', async () => {
  const { approval, goal, logs, cart } = await run();
  assert.match(approval.addresses.blinkit, /Rohini/);
  assert.ok(approval.approvalId);
  assert.equal(approval.pincode, '110085');
  assert.match(goal, /must be the same place as/);
  assert.match(goal, /do not remove/i);
  assert.equal(cart.state, 'filled');
  assert.doesNotMatch(logs, /Rohini|110085/);
});

test('keep: what was there stays, is listed, and raises no false alarm', async () => {
  for (const data of [{}, { cart: 'keep' }, { cart: 'anything else' }]) {
    const { cart, out, goal } = await run(data);
    assert.match(goal, /do not remove/i);
    assert.equal(cart.choice, 'keep');
    assert.deepEqual(cart.existing, [{ name: 'Tata Salt', qty: 1 }]);
    assert.equal(cart.includesExisting, true);
    assert.equal(cart.diff, null);
    assert.equal(cart.check, null);
    assert.deepEqual(out.notices.filter((n) => ['price_changed', 'cart_differs'].includes(n.notice)), []);
  }
});

test('replace: the goal removes, and what was removed is listed', async () => {
  const { cart, goal } = await run({ cart: 'replace' });
  assert.match(goal, /remove all of them/i);
  assert.equal(cart.choice, 'replace');
  assert.deepEqual(cart.existing, [{ name: 'Tata Salt', qty: 1 }]);
  assert.equal(cart.includesExisting, false);
  assert.equal(cart.diff, 0);
  assert.equal(cart.check, null);
});

test('a cart that shows another place is not reported as filled', async () => {
  for (const change of [(r) => { r.delivery_address = 'MG Road, Pune 411001'; }, (r) => { r.error = 'wrong_address'; r.lines = []; }]) {
    const { cart, out } = await run({}, { change });
    assert.equal(cart.state, 'wrong_address');
    assert.notEqual(out.status, 'done');
  }
  const { cart } = await run({}, { change: (r) => { delete r.delivery_address; } });
  assert.equal(cart.state, 'filled');
  assert.equal(cart.addressUnchecked, true);
});

test('demo: one app can be given a different address', async () => {
  setDemoAddress('blinkit');
  try {
    const { approval } = await run();
    assert.equal(addressProblem(approval.addresses, ['blinkit'], '110085').reason, 'pin');
  } finally { setDemoAddress(null); }
});

// ---------- the approve route ----------
const offer = (app, itemId) => ({ app, itemId, productName: 'Sugar', packLabel: '1 kg', price: 50, packs: 1, lineCost: 50, matchKind: 'exact' });
async function waiting(addresses, approvalId = `id-${Math.random()}`) {
  const seen = { answers: 0 };
  const job = jobs.runChore('jhola', {}, 't', async (ctx) => {
    await ctx.askApproval({ kind: 'basket_plan', approvalId, addresses, pincode: '', items: [{ id: 's', name: 'sugar' }], offers: { s: { zepto: [offer('zepto', 's')], blinkit: [offer('blinkit', 's')] } }, fees: { zepto: {}, blinkit: {} }, apps: ['zepto', 'blinkit'] });
    seen.answers++;
    return { status: 'done' };
  });
  await new Promise((r) => setImmediate(r));
  const approve = async (data = {}) => {
    const plan = { lines: [{ itemId: 's', app: 'zepto', productName: 'Sugar', packs: 1 }] };
    const res = await fetch(`${base}/api/jobs/${job.id}/approve`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approved: true, data: { plan, ...data } }) });
    return { status: res.status, json: await res.json() };
  };
  return { approvalId, approve, seen, job };
}

test('no fill without the address yes; forged and stale ones are refused; a double click fills once', async () => {
  const earlier = await waiting({ zepto: null });
  const stale = addressYes(earlier.approvalId, ['zepto']);
  assert.equal((await earlier.approve({ addressYes: stale })).status, 200);
  const { approvalId, approve, seen, job } = await waiting({ zepto: null });
  for (const data of [{}, { addressYes: true }, { addressYes: 'yes' }, { addressYes: stale }, { addressYes: addressYes(approvalId, ['blinkit']) }]) {
    const r = await approve(data);
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'address_not_confirmed');
    assert.match(r.json.error, /could not read the address/);
  }
  assert.equal(job.status, 'awaiting_approval');
  const good = { addressYes: addressYes(approvalId, ['zepto']) };
  const both = await Promise.all([approve(good), approve(good)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await approve(good)).status, 409);
  assert.equal(seen.answers, 1);
});

test('a readable, matching address needs no extra yes', async () => {
  const { approve } = await waiting({ zepto: 'Sector 7, Rohini', blinkit: 'MG Road, Pune' }); // blinkit is not in the plan
  assert.equal((await approve()).status, 200);
});

// ---------- worth it ----------
test('checking cost in rupees: unknown is not zero', () => {
  assert.equal(checkingRupees({ cost: 0.5, usage: { agentRuns: 3 } }), Math.round(0.5 * USD_TO_INR));
  assert.equal(checkingRupees({ cost: 0, usage: { agentRuns: 0 } }), 0); // prices reused: nothing was checked
  assert.equal(checkingRupees({ cost: 0.1, usage: { agentRuns: 3, unknownRuns: 1 } }), null);
  assert.equal(checkingRupees({ usage: { agentRuns: 3 } }), null);
});

test('the worth-it line says when the check cost more than it saved', () => {
  assert.match(worthLine(20, 90), /₹20.*₹90.*more than it saved/);
  assert.match(worthLine(150, 90), /₹60 better off/);
  assert.match(worthLine(null, 90), /not known.*₹90/);
  assert.match(worthLine(20, null), /₹20.*cost is not known/);
  for (const s of [worthLine(20, 90), worthLine(null, null)]) assert.doesNotMatch(s, /\$|run|step/i);
});

test('typical worth needs three finished baskets with a known cost', () => {
  const fees = { blinkit: { deliveryFee: 0 }, zepto: { deliveryFee: 0 } };
  const o = (app, price) => ({ app, productName: 'S', packs: 1, lineCost: price, price });
  const job = (n, usage = { agentRuns: 3, agentSteps: 60, browserSeconds: 0 }) => ({ id: `j${n}`, type: 'jhola', createdAt: n, finishedAt: n, usage,
    approval: { fees, offers: { s: { blinkit: [o('blinkit', 40)], zepto: [o('zepto', 60)] }, t: { blinkit: [o('blinkit', 60)], zepto: [o('zepto', 40)] } } },
    result: { carts: ['blinkit', 'zepto'].map((app, i) => ({ app, state: 'filled', lines: [{ ...o(app, 40), itemId: 'st'[i] }] })) } });
  assert.equal(typicalWorth([job(1), job(2)], 10), null);
  assert.equal(typicalWorth([job(1), job(2), job(3, { agentRuns: 3, unknownRuns: 1 })], 10), null);
  assert.deepEqual(typicalWorth([job(1), job(2), job(3)], 10), { saving: 20, cost: Math.round(60 * 0.016 * USD_TO_INR) });
});
