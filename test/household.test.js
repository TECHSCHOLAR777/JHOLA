import './tmp-data.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usuals, usualPrice, freshOffers, savings } from '../lib/household.js';
import { buildOffers } from '../public/lib/basket.js';
import { fit } from '../lib/needs/fit.js';

const ist = (s) => Date.parse(`${s}+05:30`);
const NOW = ist('2026-12-25T12:00:00');
const FEES = { deliveryFee: 30, freeDeliveryAbove: 199, handlingFee: 2 };
const item = (id, name = 'atta', extra = {}) => ({ id, name, brand: null, unit: 'g', quantity: 5000, allowSubstitute: true, ...extra });

// A stored job shaped like lib/basket/jhola.js leaves it. prices: { app: [price per item] }
function job({ id = 'j', at = NOW - 60e3, items = [item('a')], prices = { blinkit: [250], zepto: [280] }, planApp = 'blinkit', state = 'filled', pincode } = {}) {
  const offers = {};
  items.forEach((it, i) => {
    offers[it.id] = {};
    for (const [app, p] of Object.entries(prices)) offers[it.id][app] = p[i] == null ? [] : buildOffers(it, app, [{ name: it.name, pack: '5 kg', price: p[i] }], fit);
  });
  const apps = Object.keys(prices);
  return {
    id, type: 'jhola', createdAt: at, finishedAt: at, status: 'done',
    input: { items, ...(pincode ? { pincode } : {}) },
    approval: { items, offers, apps, fees: Object.fromEntries(apps.map((a) => [a, FEES])) },
    result: { carts: [{ app: planApp, state, lines: items.map((it) => offers[it.id][planApp][0]).filter(Boolean) }] },
    usage: { agentSteps: 10, browserSeconds: 0 },
    orders: { blinkit: { answer: 'yes' }, zepto: { answer: 'yes' } },
  };
}
const days = (...dates) => dates.map((d, i) => job({ id: `j${i}`, at: ist(`${d}T10:00:00`) }));

const BROKEN = [
  null, 5, {}, { type: 'order' },
  { type: 'jhola' },
  { type: 'jhola', status: 'interrupted', createdAt: NOW - 1, input: { items: [item('a')] }, result: null, approval: null },
  { type: 'jhola', createdAt: NOW - 1, approval: { offers: { a: null }, fees: null }, result: { carts: [null] } },
  { type: 'jhola', createdAt: NOW - 1, input: { items: 'x' }, result: { carts: [{ state: 'filled', lines: 'x' }] } },
];

test('empty, partial and interrupted history gives empty answers', () => {
  for (const jobs of [[], undefined, BROKEN]) {
    assert.deepEqual(usuals(jobs, NOW), []);
    assert.equal(usualPrice(jobs, { app: 'zepto', productName: 'atta' }, NOW), null);
    assert.deepEqual(freshOffers(jobs, [item('n')], ['zepto'], { now: NOW, pincode: '110085' }), {});
    assert.equal(savings(jobs, NOW).saved, 0);
  }
});

test('usuals: grouping, common quantity, median gap and due', () => {
  const jobs = days('2026-12-01', '2026-12-08', '2026-12-18');
  jobs[2].approval.items = [item('a', 'Atta', { quantity: 1000 })];
  const before = structuredClone(jobs);
  const [u] = usuals(jobs, NOW);
  assert.deepEqual(u, { name: 'Atta', brand: null, unit: 'g', need: null, spec: {}, quantity: 5000, times: 3, lastAt: ist('2026-12-18T10:00:00'), everyDays: 8.5, due: false });
  assert.equal(usuals(jobs, ist('2026-12-27T00:01:00'))[0].due, true);
  assert.deepEqual(jobs, before);
});

test('usuals keep the spec and never mix two of them', () => {
  const jobs = days('2026-12-01', '2026-12-08');
  jobs[0].approval.items = [item('a', 'milk', { need: 'milk', spec: { type: 'toned' } })];
  jobs[1].approval.items = [item('a', 'milk', { need: 'milk', spec: { type: 'full_cream' } })];
  assert.deepEqual(usuals(jobs, NOW).map((u) => [u.need, u.spec.type]).sort(), [['milk', 'full_cream'], ['milk', 'toned']]);
});

test('usuals: two baskets on one day count once for the gap', () => {
  const [u] = usuals(days('2026-12-01', '2026-12-01', '2026-12-08'), NOW);
  assert.equal(u.times, 3);
  assert.equal(u.everyDays, null);
  assert.equal(u.due, false);
});

test('usuals: needs a filled cart, keeps top 12', () => {
  assert.deepEqual(usuals([job({ state: 'error' })], NOW), []);
  const items = Array.from({ length: 14 }, (_, i) => item(`i${i}`, `thing ${i}`));
  assert.equal(usuals([job({ items, prices: { blinkit: items.map(() => 10) } })], NOW).length, 12);
});

test('usualPrice: median over 3 days, 60 day window, current basket left out', () => {
  const at = (date, price, id) => job({ id, at: ist(`${date}T10:00:00`), prices: { blinkit: [price] } });
  const jobs = [at('2026-12-01', 27, 'a'), at('2026-12-02', 29, 'b'), at('2026-12-03', 31, 'c'), at('2026-09-01', 500, 'old')];
  const offer = jobs[0].approval.offers.a.blinkit[0];
  assert.equal(usualPrice(jobs, offer, NOW), 29);
  assert.equal(usualPrice(jobs, offer, NOW, { excludeJobId: 'c' }), null);
  assert.equal(usualPrice(jobs, { ...offer, packLabel: '1 kg' }, NOW), null);
  assert.equal(usualPrice(jobs, { ...offer, app: 'zepto' }, NOW), null);
});

test('freshOffers: re-keys ids, keeps age, needs same items and area', () => {
  const old = job({ at: NOW - 10 * 60e3, pincode: '110085' });
  const opts = { now: NOW, pincode: '110085' };
  const got = freshOffers([old], [item('new')], ['blinkit', 'instamart'], opts);
  assert.deepEqual(Object.keys(got), ['blinkit']);
  assert.equal(got.blinkit.offers.new[0].itemId, 'new');
  assert.equal(got.blinkit.seenAt, NOW - 10 * 60e3);
  assert.equal(old.approval.offers.a.blinkit[0].itemId, 'a');

  const none = (items, o = opts, j = old) => assert.deepEqual(freshOffers([j], items, ['blinkit'], o), {});
  none([item('n', 'atta', { quantity: 1000 })]);
  none([item('n', 'atta', { brand: 'aashirvaad' })]);
  none([item('n', 'atta', { allowSubstitute: false })]);
  none([item('n', 'atta', { need: 'atta' })]);
  none([item('n', 'atta', { spec: { type: 'multigrain' } })]);
  none([item('n'), item('m', 'rice')]);
  none([item('n')], { now: NOW, pincode: '110001' });
  none([item('n')], { ...opts, maxAgeMs: 60e3 });
  none([item('n')], opts, job()); // no stored PIN
  none([item('n')], opts, { ...old, basket: { status: { blinkit: { address: 'Sector 2, 122001' } } } });

  // A basket that reused these offers does not make them look new.
  const reused = job({ at: NOW - 60e3, pincode: '110085' });
  reused.approval.offers.a.blinkit = got.blinkit.offers.new;
  assert.equal(freshOffers([reused], [item('z')], ['blinkit'], { now: NOW + 25 * 60e3, pincode: '110085' }).blinkit, undefined);
});

// A two-app plan: blinkit atta 250 + 2, zepto rice 200 + 2 = 454; best single app is 492.
function splitJob(opts = {}) {
  const j = job({ items: [item('a'), item('b', 'rice')], prices: { blinkit: [250, 240], zepto: [290, 200] }, ...opts });
  j.result.carts = [
    { app: 'blinkit', state: 'filled', lines: [j.approval.offers.a.blinkit[0]] },
    { app: 'zepto', state: 'filled', lines: [j.approval.offers.b.zepto[0]] },
  ];
  return j;
}

test('savings: against the best single app, never negative', () => {
  // blinkit alone 250 + 240 + 2 = 492, zepto alone 290 + 200 + 2 = 492
  const r = savings([splitJob()], NOW);
  assert.deepEqual(r, { baskets: 1, saved: 38, savedThisMonth: 38, checkingCost: 0.16, since: NOW - 60e3, notComparable: 0, checkingRupees: 15, net: 23 });
  assert.equal(savings([job({ planApp: 'zepto' })], NOW).saved, 0);
});

test('savings: no app with every item, or no approval, is not comparable', () => {
  const split = job({ items: [item('a'), item('b', 'rice')], prices: { blinkit: [250, null], zepto: [null, 90] } });
  split.result.carts.push({ app: 'zepto', state: 'filled', lines: split.approval.offers.b.zepto });
  for (const j of [split, { ...job(), approval: null }]) {
    const r = savings([j], NOW);
    assert.deepEqual([r.baskets, r.saved, r.notComparable], [1, 0, 1]);
  }
});

test('savings: month follows Indian time', () => {
  // 30 Nov 20:00 UTC is already 1 December in India.
  const first = splitJob({ at: Date.parse('2026-11-30T20:00:00Z') });
  const last = splitJob({ at: ist('2026-11-30T23:59:00') });
  const r = savings([first, last], NOW);
  assert.deepEqual([r.saved, r.savedThisMonth], [76, 38]);
});
