// "Did you order?": only a yes counts as saved. Temporary folder only.
import './tmp-data.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { AUTH_MODE: 'none', NODE_ENV: 'test', TINYFISH_API_KEY: '', ANTHROPIC_API_KEY: '' });
const { createApp } = await import('../server.js');
const jobs = await import('../lib/jobs.js');
const { runAs } = await import('../lib/context.js');
const { savings } = await import('../lib/household.js');
const { buildOffers } = await import('../public/lib/basket.js');
const { fit } = await import('../lib/needs/fit.js');
const { exportData } = await import('../lib/privacy.js');
const { shopsToAsk, payDiffers } = await import('../public/lib/checks.js');

let server;
let base;
before(async () => { server = createApp(process.env).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());

const post = async (id, body) => {
  const res = await fetch(`${base}/api/jobs/${id}/ordered`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json() };
};
const tick = () => new Promise((r) => setTimeout(r, 20));
const CARTS = [{ app: 'zepto', state: 'filled', planned: 412 }, { app: 'blinkit', state: 'error' }];
async function done(result = { status: 'partial', carts: CARTS }) {
  const job = jobs.runChore('jhola', {}, 't', async () => structuredClone(result));
  await tick();
  return job;
}

test('a yes, then the price, then a change of mind', async () => {
  const job = await done();
  let r = await post(job.id, { app: 'zepto', answer: 'yes' });
  assert.deepEqual([r.status, r.json.orders.zepto.answer, r.json.orders.zepto.planned, r.json.orders.zepto.paid], [200, 'yes', 412, null]);
  r = await post(job.id, { app: 'zepto', answer: 'yes', paid: 431.5 });
  assert.equal(r.json.orders.zepto.paid, 431.5);
  assert.equal((await post(job.id, { app: 'zepto', answer: 'yes' })).json.orders.zepto.paid, 431.5);
  assert.match(JSON.stringify(exportData('owner')), /"paid":431.5/);
  r = await post(job.id, { app: 'zepto', answer: 'no' });
  assert.deepEqual([r.json.orders.zepto.answer, r.json.orders.zepto.paid], ['no', null]);
});

test('things already in the cart are part of what to expect', async () => {
  const job = await done({ status: 'done', carts: [{ app: 'zepto', state: 'filled', planned: 146, actual: 174, includesExisting: true }] });
  assert.equal((await post(job.id, { app: 'zepto', answer: 'yes' })).json.orders.zepto.planned, 174);
});

test('"not yet" is asked again, three times in all, and never replaces an answer', async () => {
  const job = await done();
  for (let i = 1; i <= 3; i++) {
    assert.deepEqual(shopsToAsk(job), ['zepto'], `asking ${i}`);
    assert.equal((await post(job.id, { app: 'zepto', answer: 'later' })).status, 200);
  }
  assert.deepEqual(shopsToAsk(job), []);
  await post(job.id, { app: 'zepto', answer: 'yes' });
  assert.equal((await post(job.id, { app: 'zepto', answer: 'later' })).status, 409);
});

test('only your own finished job, a shop that was filled in it, and sane amounts', async () => {
  const job = await done();
  assert.equal((await post('nope', { app: 'zepto', answer: 'yes' })).status, 404);
  let theirs;
  runAs({ uid: 'c'.repeat(16) }, () => { theirs = jobs.runChore('jhola', {}, 't', async () => ({ status: 'done', carts: CARTS })); });
  await tick();
  assert.equal((await post(theirs.id, { app: 'zepto', answer: 'yes' })).status, 404);
  for (const app of ['blinkit', 'instamart', '__proto__', 'constructor', undefined]) assert.equal((await post(job.id, { app, answer: 'yes' })).status, 400, String(app));
  for (const answer of ['YES', true, undefined]) assert.equal((await post(job.id, { app: 'zepto', answer })).status, 400, String(answer));
  for (const paid of [0, -5, '431', 1e9, 10.005, true, {}]) assert.equal((await post(job.id, { app: 'zepto', answer: 'yes', paid })).status, 400, JSON.stringify(paid));
  assert.equal((await post(job.id, { app: 'zepto', answer: 'no', paid: 10 })).status, 400);
  assert.equal((await post(job.id, { app: 'zepto', answer: 'yes', paid: 4111111111111111 })).json.code, 'secret');
  assert.equal(job.orders, undefined);

  let finish;
  const running = jobs.runChore('jhola', {}, 't', () => new Promise((r) => { finish = r; }));
  running.result = { carts: CARTS };
  assert.equal((await post(running.id, { app: 'zepto', answer: 'yes' })).status, 409);
  assert.deepEqual(shopsToAsk(running), []);
  await tick();
  finish({ status: 'done' });
});

test('an order alarm stays an alarm and is never a yes', async () => {
  const job = await done({ status: 'order_alert', orderAlert: { app: 'blinkit' }, carts: CARTS });
  assert.equal(job.orders, undefined);
  assert.equal(savings([job], Date.now()).baskets, 0);
  await post(job.id, { app: 'zepto', answer: 'no' });
  assert.equal(job.status, 'order_alert');
  assert.equal(job.result.orderAlert.app, 'blinkit');
});

test('more than ₹5 apart is worth saying', () => {
  assert.equal(payDiffers({ planned: 412, paid: 431 }), true);
  assert.equal(payDiffers({ planned: 412, paid: 417 }), false);
  assert.equal(payDiffers({ planned: 412, paid: 406.99 }), true);
  assert.equal(payDiffers({ planned: 412, paid: null }), false);
});

test('savings count only ordered baskets; checking counts always; below zero stays below zero', () => {
  const now = Date.now();
  const item = { id: 'a', name: 'atta', unit: 'g', quantity: 5000, allowSubstitute: true };
  const offer = (app, price) => buildOffers(item, app, [{ name: 'atta', pack: '5 kg', price }], fit);
  // Split: atta 250 at zepto, rice 200 at blinkit = 450. Cheapest single shop is 460.
  const line = (itemId, price) => [{ itemId, price, packs: 1, lineCost: price }];
  const basket = (orders) => ({
    type: 'jhola', createdAt: now - 60e3, finishedAt: now - 60e3, usage: { agentSteps: 100 },
    approval: { fees: { zepto: {}, blinkit: {} }, offers: { a: { zepto: offer('zepto', 250), blinkit: offer('blinkit', 260) }, b: { zepto: offer('zepto', 210), blinkit: offer('blinkit', 200) } } },
    result: { carts: [{ app: 'zepto', state: 'filled', lines: line('a', 250) }, { app: 'blinkit', state: 'filled', lines: line('b', 200) }] },
    ...(orders ? { orders } : {}),
  });
  const failed = { type: 'jhola', createdAt: now, usage: { agentSteps: 100 }, result: null };
  for (const orders of [undefined, { zepto: { answer: 'no' } }, { zepto: { answer: 'later', laters: 1 } }]) {
    const s = savings([basket(orders), failed], now);
    assert.deepEqual([s.baskets, s.saved, s.checkingCost, s.checkingRupees, s.net], [0, 0, 3.2, 298, -298]);
  }
  const half = savings([basket({ zepto: { answer: 'yes' } }), failed], now);
  assert.deepEqual([half.baskets, half.saved, half.notComparable], [1, 0, 1]);
  const s = savings([basket({ zepto: { answer: 'yes' }, blinkit: { answer: 'yes' } }), failed], now);
  assert.deepEqual([s.baskets, s.saved, s.savedThisMonth, s.net], [1, 10, 10, -288]);
});
