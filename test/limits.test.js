import './tmp-data.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPlan, cleanLimits } from '../lib/limits.js';

const offer = (productName, price) => ({ app: 'blinkit', itemId: 'a', productName, packLabel: '1 kg', price, packs: 1, lineCost: price, matchKind: 'exact' });
const run = (limits, { name = 'Atta', price = 500, packs = 2, fees = {}, asked = 'atta', plan } = {}) => checkPlan({
  plan: plan ?? { lines: [{ itemId: 'a', app: 'blinkit', productName: name, packLabel: '1 kg', packs, price: 1, total: 1 }], total: 1, fees: {} },
  offers: { a: { blinkit: [offer(name, price)] } },
  fees: { blinkit: fees }, apps: ['blinkit'], limits, items: [{ id: 'a', name: asked }],
});

test('total counts server prices and fees, not what the plan claims', () => {
  const fees = { deliveryFee: 30, freeDeliveryAbove: 2000, handlingFee: 10 };
  assert.equal(run({ maxTotal: 1040, avoid: [] }, { fees }), null);
  const hit = run({ maxTotal: 1000, avoid: [] }, { fees: { ...fees, deliveryFee: 230 } });
  assert.equal(hit.code, 'over_limit');
  assert.equal(hit.message, 'This basket is ₹1,240. Your family set a limit of ₹1,000. Remove something or ask them.');
  assert.equal(run({ maxTotal: null, avoid: [] }), null);
});

test('avoid words match whole words in the product or item name', () => {
  const limits = { maxTotal: null, avoid: ['nut'] };
  assert.equal(run(limits, { name: 'Fresh Coconut', asked: 'coconut' }), null);
  assert.equal(run(limits, { name: 'Salted Nuts' }).code, 'avoid_item');
  assert.equal(run(limits, { name: 'Trail Mix', asked: 'nut mix' }).code, 'avoid_item');
  assert.equal(run({ avoid: ['soft drink'] }, { name: 'Cola Soft Drinks 1 L' }).code, 'avoid_item');
});

test('cleanLimits keeps the old limit on a bad value and clears only on null', () => {
  const cur = { maxTotal: 800, avoid: ['nut'] };
  assert.deepEqual(cleanLimits({ maxTotal: 0 }, cur), cur);
  assert.deepEqual(cleanLimits({ maxTotal: 100001 }, cur), cur);
  assert.deepEqual(cleanLimits({ maxTotal: null }, cur), { maxTotal: null, avoid: ['nut'] });
  assert.deepEqual(cleanLimits({ avoid: [' Beer ', 'beer', 'a', '--', 5, 'x'.repeat(41)] }, cur), { maxTotal: 800, avoid: ['beer'] });
  assert.equal(cleanLimits({ avoid: Array.from({ length: 30 }, (_, i) => `w${i}`) }).avoid.length, 20);
  assert.deepEqual(cleanLimits(undefined), { maxTotal: null, avoid: [] });
});

test('avoid words match singular, plural and Hinglish names', () => {
  const hit = (word, productName) => checkPlan({
    plan: { lines: [{ itemId: 'a', app: 'zepto', productName, packs: 1 }] },
    offers: { a: { zepto: [{ app: 'zepto', itemId: 'a', productName, packLabel: '', price: 10, packs: 1, lineCost: 10 }] } },
    fees: { zepto: {} }, apps: ['zepto'], limits: { avoid: [word] },
  })?.code;
  assert.equal(hit('peanuts', 'Peanut Butter'), 'avoid_item');
  assert.equal(hit('peanut', 'Salted Peanuts'), 'avoid_item');
  assert.equal(hit('doodh', 'Amul Milk'), 'avoid_item');
  assert.equal(hit('nuts', 'Coconut Oil'), undefined);
});
