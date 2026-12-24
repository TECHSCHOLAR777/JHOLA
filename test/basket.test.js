import './tmp-data.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePack, packsNeeded, buildOffers, feesFor, optimise } from '../public/lib/basket.js';
import { fit } from '../lib/needs/fit.js';
import { parseList } from '../lib/basket/parse.js';
import { checkPlan } from '../lib/limits.js';

test('Hinglish list parsing', () => {
  const items = parseList('doodh 2 packet, atta 5kg, maggi 4, dhaniya');
  assert.deepEqual(items.map((i) => [i.name, i.quantity, i.unit]), [['milk', 1000, 'ml'], ['atta', 5000, 'g'], ['maggi', 4, 'pc'], ['coriander leaves', 1, 'pc']]);
  const [a] = parseList('sirf aashirvaad atta 10 kg');
  assert.equal(a.brand, 'aashirvaad');
  assert.equal(a.allowSubstitute, false);
  assert.equal(parseList('1 dozen ande')[0].quantity, 12);
});

test('pack sizes', () => {
  assert.deepEqual(parsePack('500 ml'), { size: 500, unit: 'ml', count: 1 });
  assert.deepEqual(parsePack('1 kg'), { size: 1000, unit: 'g', count: 1 });
  assert.deepEqual(parsePack('4 x 70 g'), { size: 280, unit: 'g', count: 4 });
  assert.deepEqual(parsePack('6 pieces'), { size: 6, unit: 'pc', count: 6 });
  assert.equal(parsePack('1 L').size, 1000);
});

test('packs needed and match kinds', () => {
  const milk = { name: 'milk', quantity: 1000, unit: 'ml', brand: null, allowSubstitute: true };
  assert.equal(packsNeeded(milk, parsePack('500 ml')), 2);
  assert.equal(packsNeeded(milk, parsePack('1 L')), 1);
  const eggs = { name: 'eggs', quantity: 12, unit: 'pc' };
  assert.equal(packsNeeded(eggs, parsePack('6 pcs')), 2);
  const atta = { name: 'aashirvaad atta', quantity: 5000, unit: 'g', brand: 'aashirvaad' };
  assert.equal(fit(atta, 'Aashirvaad Shudh Chakki Atta', parsePack('5 kg')).kind, 'exact');
  assert.equal(fit(atta, 'Aashirvaad Shudh Chakki Atta', parsePack('2 kg')).kind, 'size_variant');
  assert.equal(fit(atta, 'Fortune Chakki Fresh Atta', parsePack('5 kg')).kind, 'substitute');
});

test('no-substitute items drop substitutes', () => {
  const item = { id: 'a', name: 'amul butter', quantity: 100, unit: 'g', brand: 'amul', allowSubstitute: false };
  const offers = buildOffers(item, 'blinkit', [{ name: 'Amul Butter', pack: '100 g', price: 58 }, { name: 'Mother Dairy Butter', pack: '100 g', price: 50 }], fit);
  assert.equal(offers.length, 1);
  assert.equal(offers[0].productName, 'Amul Butter');
});

test('fees: delivery, small cart threshold', () => {
  const r = { deliveryFee: 30, freeDeliveryAbove: 199, handlingFee: 4, smallCartFee: 20, smallCartThreshold: 99 };
  assert.equal(feesFor(r, 50).total, 54);
  assert.equal(feesFor(r, 150).total, 34);
  assert.equal(feesFor(r, 250).total, 4);
  assert.equal(feesFor(r, 0).total, 0);
});

const offer = (app, itemId, price) => ({ app, itemId, productName: `${itemId}@${app}`, lineCost: price, packs: 1, price });
const FEES = {
  blinkit: { deliveryFee: 30, freeDeliveryAbove: 200, handlingFee: 4 },
  zepto: { deliveryFee: 30, freeDeliveryAbove: 200, handlingFee: 4 },
  instamart: { deliveryFee: 30, freeDeliveryAbove: 200, handlingFee: 4 },
};

test('a split wins when it beats the best single app after fees', () => {
  const items = [{ id: 'a' }, { id: 'b' }];
  const offers = {
    a: { blinkit: [offer('blinkit', 'a', 300)], zepto: [offer('zepto', 'a', 400)] },
    b: { blinkit: [offer('blinkit', 'b', 400)], zepto: [offer('zepto', 'b', 250)] },
  };
  const r = optimise({ items, offers, fees: FEES, apps: ['blinkit', 'zepto'] });
  assert.deepEqual(r.best.apps, ['blinkit', 'zepto']);
  assert.equal(r.best.total, 300 + 250 + 8);
  assert.equal(r.bestSingle.total, 654); // zepto 650 + 4
  assert.equal(r.savings, 96);
});

test('fees pull small items onto one app', () => {
  const items = [{ id: 'a' }, { id: 'b' }];
  const offers = {
    a: { blinkit: [offer('blinkit', 'a', 100)], zepto: [offer('zepto', 'a', 110)] },
    b: { blinkit: [offer('blinkit', 'b', 52)], zepto: [offer('zepto', 'b', 50)] },
  };
  const r = optimise({ items, offers, fees: FEES, apps: ['blinkit', 'zepto'] });
  assert.deepEqual(r.best.apps, ['blinkit']); // splitting would pay two delivery fees
  assert.equal(r.best.total, 152 + 34);
});

test('local search moves an item to cross the free-delivery threshold', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const offers = {
    a: { blinkit: [offer('blinkit', 'a', 190)], zepto: [offer('zepto', 'a', 300)] },
    b: { blinkit: [offer('blinkit', 'b', 15)], zepto: [offer('zepto', 'b', 12)] },
    c: { blinkit: [offer('blinkit', 'c', 400)], zepto: [offer('zepto', 'c', 250)] },
  };
  const r = optimise({ items, offers, fees: FEES, apps: ['blinkit', 'zepto'] });
  const bLine = r.best.lines.find((l) => l.itemId === 'b');
  assert.equal(bLine.app, 'blinkit'); // ₹3 dearer, but saves the ₹30 delivery fee on Blinkit
  assert.equal(r.best.total, 190 + 15 + 250 + 8);
});

test('missing items, forced app and dropped items', () => {
  const items = [{ id: 'a' }, { id: 'b' }];
  const offers = { a: { blinkit: [offer('blinkit', 'a', 300)], zepto: [offer('zepto', 'a', 280)] }, b: { blinkit: [offer('blinkit', 'b', 100)] } };
  const all = optimise({ items, offers, fees: FEES, apps: ['blinkit', 'zepto'] });
  assert.equal(all.best.covered, 2);
  const zeptoOnly = optimise({ items, offers, fees: FEES, apps: ['blinkit', 'zepto'], onlyApps: ['zepto'] });
  assert.deepEqual(zeptoOnly.best.missing, ['b']);
  const dropped = optimise({ items, offers, fees: FEES, apps: ['blinkit', 'zepto'], dropped: ['b'] });
  assert.deepEqual(dropped.best.apps, ['zepto']);
});

test('the lowest total wins, however small the difference', () => {
  const items = [{ id: 'a' }];
  const offers = { a: { blinkit: [offer('blinkit', 'a', 302)], instamart: [offer('instamart', 'a', 300)] } };
  const r = optimise({ items, offers, fees: FEES, apps: ['blinkit', 'instamart'] });
  assert.deepEqual(r.best.apps, ['instamart']);
});

test('multipacks count as pieces: "maggi 4" vs a 4 x 70 g pack buys 1 pack', () => {
  const maggi = { id: 'm', name: 'maggi', quantity: 4, unit: 'pc', brand: 'maggi', allowSubstitute: true };
  assert.equal(packsNeeded(maggi, parsePack('4 x 70 g')), 1);
  assert.equal(packsNeeded(maggi, parsePack('70 g x 12')), 1);
  assert.equal(packsNeeded(maggi, parsePack('70 g')), 4);
  assert.equal(packsNeeded({ ...maggi, quantity: 6 }, parsePack('4 x 70 g')), 2);
  const offers = buildOffers(maggi, 'zepto', [{ name: 'Maggi Masala Noodles', pack: '70 g', price: 14 }, { name: 'Maggi Masala Noodles', pack: '4 x 70 g', price: 52 }], fit);
  assert.equal(offers[0].packLabel, '4 x 70 g');
  assert.equal(offers[0].packs, 1);
  assert.equal(offers[0].lineCost, 52);
});

test('optimiser looks past the first offer on each app', () => {
  const items = [{ id: 'a' }];
  // Listed dearest first (e.g. a stored or hand-built offer list).
  const offers = { a: { blinkit: [{ ...offer('blinkit', 'a', 120), matchKind: 'exact' }, { ...offer('blinkit', 'a', 90), productName: 'cheap', matchKind: 'exact' }], zepto: [{ ...offer('zepto', 'a', 100), matchKind: 'exact' }] } };
  const r = optimise({ items, offers, fees: FEES, apps: ['blinkit', 'zepto'] });
  assert.equal(r.best.lines[0].offer.productName, 'cheap');
  assert.equal(r.best.apps[0], 'blinkit');
  // An explicit swap still wins.
  const swapped = optimise({ items, offers, fees: FEES, apps: ['blinkit'], choice: { a: { blinkit: 0 } } });
  assert.equal(swapped.best.total, 120 + 34);
});

test('same product in another size competes on cost; unit price breaks ties', () => {
  const atta = { id: 'a', name: 'aashirvaad atta', quantity: 5000, unit: 'g', brand: 'aashirvaad', allowSubstitute: true };
  const offers = buildOffers(atta, 'blinkit', [
    { name: 'Aashirvaad Atta', pack: '5 kg', price: 260 },
    { name: 'Aashirvaad Atta', pack: '10 kg', price: 240 },
  ], fit);
  assert.equal(offers[0].packLabel, '10 kg'); // ₹20 cheaper and more atta
  const close = buildOffers(atta, 'blinkit', [
    { name: 'Aashirvaad Atta', pack: '10 kg', price: 259.5 },
    { name: 'Aashirvaad Atta', pack: '5 kg', price: 260 },
  ], fit);
  assert.equal(close[0].packLabel, '5 kg'); // under ₹1 apart: the exact size wins
  const eggs = { id: 'e', name: 'eggs', quantity: 1, unit: 'pc', allowSubstitute: true };
  const tie = buildOffers(eggs, 'zepto', [{ name: 'Eggs', pack: '6 pcs', price: 60 }, { name: 'Eggs', pack: '12 pcs', price: 60 }], fit);
  assert.equal(tie[0].packLabel, '12 pcs');
});

test('input order of apps does not change the winner', () => {
  const items = [{ id: 'a' }];
  const offers = { a: { zepto: [offer('zepto', 'a', 300)], blinkit: [offer('blinkit', 'a', 300)], instamart: [offer('instamart', 'a', 300)] } };
  for (const apps of [['blinkit', 'zepto', 'instamart'], ['instamart', 'zepto', 'blinkit'], ['zepto', 'instamart', 'blinkit']]) {
    assert.deepEqual(optimise({ items, offers, fees: FEES, apps }).best.apps, ['blinkit']);
  }
});

const NO_FEES = {};
const two = (a, b) => ({ items: [{ id: 'a' }, { id: 'b' }], fees: NO_FEES, apps: ['blinkit', 'zepto'], offers: {
  a: { blinkit: [offer('blinkit', 'a', a[0])], zepto: [offer('zepto', 'a', a[1])] },
  b: { blinkit: [offer('blinkit', 'b', b[0])], zepto: [offer('zepto', 'b', b[1])] },
} });

test('a second cart has to save more than ₹20', () => {
  const small = optimise(two([100, 115], [115, 100]));
  assert.deepEqual(small.best.apps, ['blinkit']);
  assert.equal(small.savings, 0);
  const worth = optimise(two([100, 125], [125, 100]));
  assert.deepEqual(worth.best.apps, ['blinkit', 'zepto']);
  assert.equal(worth.best.total, 200);
  assert.equal(worth.savings, 25); // plain money: the ₹20 is not taken off it
  assert.equal(worth.proven, true);
});

test('a pin is honoured although it costs more', () => {
  const request = two([100, 300], [100, 300]);
  const r = optimise({ ...request, pinned: { a: 'zepto' } });
  assert.equal(r.best.lines.find((l) => l.itemId === 'a').app, 'zepto');
  assert.equal(r.best.total, 400);
  assert.equal(r.bestSingle.total, 200);
});

test('a chosen product is the one that is priced', () => {
  const offers = { a: { blinkit: [offer('blinkit', 'a', 100), { ...offer('blinkit', 'a', 180), productName: 'dear' }] } };
  const r = optimise({ items: [{ id: 'a' }], offers, fees: FEES, apps: ['blinkit'], choice: { a: { blinkit: 1 } } });
  assert.equal(r.best.lines[0].offer.productName, 'dear');
  assert.equal(r.best.total, 214);
});

test('an app that has only some items still takes the ones only it has', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const offers = { a: { blinkit: [offer('blinkit', 'a', 300)], zepto: [offer('zepto', 'a', 200)] }, b: { blinkit: [offer('blinkit', 'b', 90)] }, c: {} };
  const r = optimise({ items, offers, fees: FEES, apps: ['blinkit', 'zepto'] });
  assert.equal(r.best.covered, 2);
  assert.deepEqual(r.best.missing, ['c']);
  assert.equal(r.best.lines.find((l) => l.itemId === 'b').app, 'blinkit');
  assert.equal(r.bestSingle.apps[0], 'blinkit'); // zepto does not have as many items
  assert.equal(optimise({ items: [items[2]], offers, fees: FEES }).best, null);
});

test('paise do not drift, and the server adds up the same total as the screen', () => {
  const items = [{ id: 'a', name: 'atta' }, { id: 'b', name: 'rice' }, { id: 'c', name: 'salt' }];
  const offers = Object.fromEntries(items.map((it) => [it.id, { blinkit: [offer('blinkit', it.id, 33.35)] }]));
  const request = { items, offers, apps: ['blinkit'], fees: { blinkit: { deliveryFee: 30, freeDeliveryAbove: 100.05, handlingFee: 2.1 } } };
  const { best } = optimise(request);
  assert.equal(best.total, 102.15); // exactly on the free delivery line
  assert.equal(best.feesByApp.blinkit.subtotal, 100.05);
  assert.equal(best.feesByApp.blinkit.delivery, 0);
  assert.equal(optimise(JSON.parse(JSON.stringify(request))).best.total, best.total);
  const limit = (maxTotal) => checkPlan({ plan: { lines: best.lines.map((l) => ({ itemId: l.itemId, app: l.app, productName: l.offer.productName, packs: l.packs })) }, offers, fees: request.fees, apps: request.apps, items, limits: { maxTotal, avoid: [] } });
  assert.equal(limit(102.15), null);
  assert.equal(limit(102.14).code, 'over_limit');
});

test('a free delivery line of zero or none means delivery is always charged', () => {
  for (const line of [0, undefined]) assert.equal(feesFor({ deliveryFee: 30, freeDeliveryAbove: line }, 5000).total, 30);
  assert.deepEqual(feesFor({ deliveryFee: 30, freeDeliveryAbove: 199, otherFees: 3 }, 199), { delivery: 0, handling: 0, smallCart: 0, other: 3, total: 3 });
});
