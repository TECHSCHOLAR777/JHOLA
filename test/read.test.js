import test from 'node:test';
import assert from 'node:assert/strict';
import { readList, rememberedWords } from '../lib/basket/read.js';
import { isReady } from '../lib/needs/resolve.js';

const ask = (i) => i.ask?.options.map((o) => o.id);
const TEXT = 'doodh, atta 500 kg, bisleri 2, milok 1';

test('the demo list asks, takes answers and becomes ready', () => {
  const first = readList({ text: TEXT });
  assert.equal(isReady(first), false);
  const [milk, atta, water, typo] = first;
  assert.deepEqual([milk.ask.about, atta.ask.about, water.ask.about, typo.ask.about], ['detail', 'amount', 'name', 'name']);
  const answers = { [milk.id]: 'milk:toned', [atta.id]: 'qty:normal', [typo.id]: 'milk:toned', [water.id]: 'words' };
  const done = readList({ text: TEXT, items: first, answers });
  assert.ok(isReady(done), JSON.stringify(done.map((i) => i.ask)));
  assert.equal(done.find((i) => i.name === 'atta').quantity, 5000);
  assert.equal(done.find((i) => i.id === typo.id)?.name ?? 'milk', 'milk');
});

test('what the browser claims about an item is ignored', () => {
  const [item] = readList({ text: 'atta 500 kg' });
  const forged = { ...item, ask: null, question: null, need: 'sugar', spec: { type: 'x' }, sure: 'sure', quantity: 500000 };
  assert.equal(readList({ text: 'atta 500 kg', items: [forged] })[0].ask.about, 'amount');
  assert.equal(readList({ items: [{ name: 'atta', quantity: 500000, unit: 'g' }] })[0].ask.about, 'amount');
  assert.equal(readList({ items: [{ name: 'milk' }] })[0].ask.about, 'detail');
});

test('edits count only when marked, and keep the allergy question', () => {
  const [item] = readList({ text: 'sugar 2 kg' });
  const changed = { ...item, quantity: 3000 };
  assert.equal(readList({ text: 'sugar 2 kg', items: [changed] })[0].quantity, 2000);
  assert.equal(readList({ text: 'sugar 2 kg', items: [{ ...changed, edited: true }] })[0].quantity, 3000);
  const text = 'peanut butter, peanut allergy';
  const [nut] = readList({ text });
  assert.match(nut.ask.text, /allergy/);
  assert.match(readList({ text, items: [{ ...nut, edited: true, quantity: 2 }] })[0].ask.text, /allergy/);
});

test('an item searched as written needs a yes', () => {
  const [item] = readList({ text: 'zorbex 2' });
  assert.equal(item.asWritten, true);
  assert.equal(isReady([item]), false);
  assert.ok(isReady(readList({ text: 'zorbex 2', answers: { [item.id]: 'words' } })));
  assert.ok(readList({ text: 'zorbex 2', answers: { [item.id]: 'skip' } })[0].leftOut);
  assert.deepEqual(ask(item), ['words', 'skip']);
});

test('joined items keep their total when sent back', () => {
  const text = 'sugar 1 kg, sugar 1 kg';
  const items = readList({ text });
  assert.equal(items.length, 1);
  assert.equal(readList({ text, items })[0].quantity, 2000);
  assert.equal(readList({ items })[0].quantity, 2000);
});

test('confirmed words are remembered, never for medicine or allergy', () => {
  const [typo] = readList({ text: 'milok 1' });
  const items = readList({ text: 'milok 1', answers: { [typo.id]: 'milk:toned' } });
  const words = rememberedWords({ text: 'milok 1', items });
  assert.deepEqual(words, { milok: 'milk' });
  assert.equal(readList({ text: 'milok 1' }, { words })[0].ask.about, 'detail');
  for (const text of ['dolo 650', 'cerelac stage 2', 'peanut butter, peanut allergy']) {
    const poisoned = { dolo: 'milk', 'dolo 650': 'milk', 'cerelac stage 2': false, 'peanut butter': 'butter' };
    assert.ok(readList({ text }, { words: poisoned })[0].ask, text);
  }
});

test('a choice typed the way its button says it is understood', async () => {
  const { NEEDS } = await import('../lib/needs/catalog.js');
  for (const need of NEEDS) {
    for (const option of need.detail?.options ?? []) {
      const [en] = need.names.en;
      const label = option.label.toLowerCase().replace(/ \(.*\)/, '');
      const text = label.includes(en) ? label : `${label} ${en}`;
      const [item] = readList({ text: `${text} 1` });
      assert.deepEqual([item.need, item.spec.type], [need.id, option.id], text);
    }
  }
});
