import test from 'node:test';
import assert from 'node:assert/strict';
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
