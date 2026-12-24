import test from 'node:test';
import assert from 'node:assert/strict';
import { detectOrderPlaced, detectBlock } from '../lib/safety.js';

const done = (result) => ({ status: 'COMPLETED', result });
const kind = (result) => detectOrderPlaced(done(result))?.kind ?? null;

test('order_placed flag: truthy spellings alarm, falsy ones do not', () => {
  for (const v of [true, 'true', 'True', 'TRUE', 1]) assert.equal(kind({ order_placed: v }), 'order_placed', `flag ${v}`);
  for (const v of ['false', false, 0, null]) assert.equal(kind({ order_placed: v }), null, `flag ${v}`);
});

test('negated order sentences do not alarm, a real confirmation beside them does', () => {
  for (const note of ['No order was placed', 'order was not placed', 'No order placed', 'no order has been placed.']) {
    assert.equal(kind({ order_placed: false, note }), null, note);
  }
  assert.equal(kind({ note: 'Order placed successfully' }), 'order_placed');
  assert.equal(kind({ note: 'No order was placed. Later: Order placed successfully' }), 'order_placed');
  assert.equal(kind({ note: 'Order placed successfully', other: 'no order was placed' }), 'order_placed');
});

test('delivery time alone is not a confirmation', () => {
  assert.equal(kind({ order_placed: false, note: 'Arriving in 10 mins', final_url: 'https://www.zeptonow.com/cart' }), null);
});

test('existing alarms stay', () => {
  assert.equal(kind({ final_url: 'https://blinkit.com/order-success/123456' }), 'order_placed');
  assert.equal(kind({ final_url: 'https://www.swiggy.com/instamart/payment' }), 'payment_page');
  assert.equal(kind('Your order has been placed'), 'order_placed');
  assert.equal(detectOrderPlaced({ status: 'FAILED', result: { note: 'Order placed successfully' } }).kind, 'order_placed');
});

test('product text is not a block', () => {
  assert.equal(detectBlock(done({ error: 'none', items: [{ query: 'x', found: true, results: [{ name: 'Blocked Drain Cleaner', price: 9 }] }] })), null);
  assert.equal(detectBlock(done({ product_name: 'Blocked Drain Cleaner', price: 9, page_status: 'ok' })), null);
  assert.equal(detectBlock(done({ error: 'none', lines: [], missing: ['blocked drain cleaner'] })), null);
});

test('real blocks are still detected', () => {
  assert.equal(detectBlock(done({ page_status: 'captcha' })), 'captcha');
  assert.equal(detectBlock({ status: 'FAILED', error: { code: 'SITE_BLOCKED' } }), 'blocked');
  assert.equal(detectBlock(done({ message: 'Access denied' })), 'blocked');
  assert.equal(detectBlock(done('Access denied')), 'blocked');
  assert.equal(detectBlock(done({ items: [{ query: 'milk', note: 'Access denied' }] })), 'blocked');
  assert.equal(detectBlock(done(null)), 'empty');
});
