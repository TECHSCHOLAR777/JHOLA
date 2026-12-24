import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFERS } from './fixtures/offers.js';

const numbersIn = (text) => (text.replace(/,(?=\d{3}\b)/g, '').match(/\d+/g) || []).map(Number);

test('every number in a recorded offer is in the words it was read from', () => {
  for (const o of OFFERS) {
    const said = numbersIn(o.quote);
    const claimed = [o.percent, ...[o.flat, o.cap, o.min, o.above, o.budget?.max].filter((n) => n != null).map((p) => p / 100)].filter((n) => n != null);
    for (const n of claimed) assert.ok(said.includes(n), `${o.id}: ${n} is not in "${o.quote}"`);
  }
});

test('recorded offers have one id each, a source, and hand-worked cases unless unclear', () => {
  assert.equal(new Set(OFFERS.map((o) => o.id)).size, OFFERS.length);
  for (const o of OFFERS) {
    assert.match(o.source, /^https:\/\//, o.id);
    assert.ok(o.unclear ? !o.cases : o.cases.length >= 2, o.id);
    for (const [goods, off] of o.cases || []) assert.ok(off <= goods && off <= (o.cap ?? Infinity), o.id);
  }
});
