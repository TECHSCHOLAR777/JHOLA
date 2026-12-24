import test from 'node:test';
import assert from 'node:assert/strict';
import { billCart } from '../public/lib/bill.js';
import { fitRules } from '../lib/savings/fit.js';
import { BILLS } from './fixtures/bills.js';

const sum = (rows) => rows.reduce((s, [, amount]) => s + amount, 0);

test('hand-worked bills add up and name only their own rules', () => {
  assert.equal(new Set(BILLS.map((b) => b.name)).size, BILLS.length);
  for (const { name, lines, rules, expect } of BILLS) {
    const goods = lines.reduce((s, l) => s + l.price, 0);
    const ids = new Set(rules.map((r) => r.id));
    assert.equal(goods + sum(expect.sure), expect.toPay, name);
    if (expect.maybe) {
      assert.equal(goods + sum(expect.maybe.lines), expect.maybe.toPay, name);
      assert.ok(expect.maybe.toPay < expect.toPay, name);
    }
    for (const [id, amount] of [...expect.sure, ...(expect.maybe?.lines ?? []), ...expect.later]) {
      assert.ok(ids.has(id) && Number.isInteger(amount), `${name}: ${id}`);
    }
  }
});

test('the bill function gives every hand-worked bill after fitting', () => {
  for (const { name, lines, rules, person, now, expect } of BILLS) {
    const got = billCart(lines, fitRules(rules, person, now));
    assert.deepEqual({ sure: got.sure, toPay: got.toPay, maybe: got.maybe, later: got.later }, expect, name);
  }
});

test('fit drops what it cannot tell for a discount and keeps a charge', () => {
  const rule = (effect, when, more = {}) => ({ id: effect, effect, slot: 'shop', amount: { flat: 100 }, when, trust: 'official', ...more });
  const odd = [['moonPhase', '=', 'full'], ['goods', '<', 500]];
  assert.deepEqual(fitRules([rule('subtract', odd)]), []);
  assert.deepEqual(fitRules([rule('add', odd)])[0].when, [['goods', '<', 500]]);
  assert.deepEqual(fitRules([rule('subtract', [['goods', '~', 1]])]), []);
  assert.equal(fitRules([rule('add', [['member', '=', false]])]).length, 1);
  assert.deepEqual(fitRules([rule('add', [['member', '=', false]])], { member: true }), []);
  assert.deepEqual(fitRules([rule('subtract', [], { from: '2027-01-01' })], {}, '2026-12-25T12:00:00+05:30'), []);
  assert.equal(fitRules([rule('subtract', [['channel', '=', 'app']])])[0].slot, 'code');
});

test('a shop discount that stops applying does not take the others with it', () => {
  const shop = (id, when) => ({ id, effect: 'subtract', slot: 'shop', amount: { flat: 1000 }, when });
  const got = billCart([{ price: 20000 }], [shop('a', []), shop('b', [['after', '>=', 20000]])]);
  assert.deepEqual(got.sure, [['a', -1000]]);
});

test('one payment has one card, even across a code and a card offer', () => {
  const offer = (slot, bank) => ({ id: slot, effect: 'subtract', slot, stacks: true, amount: { flat: 1000 }, when: [['bank', '=', bank]], trust: 'official' });
  const rules = [offer('code', 'axis'), offer('card', 'sbi')];
  const bill = (cards) => billCart([{ price: 50000 }], fitRules(rules, { cards })).maybe.toPay;
  assert.equal(bill([{ bank: 'axis' }, { bank: 'sbi' }]), 49000);
});
