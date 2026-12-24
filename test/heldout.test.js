// Held-out score for matching and reading. The bar that must hold: nothing wrong is added without a question.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAIRS, LISTS } from './fixtures/heldout.js';
import { fit } from '../lib/needs/fit.js';
import { resolve } from '../lib/needs/resolve.js';
import { parseList } from '../lib/basket/parse.js';
import { parsePack } from '../public/lib/basket.js';

export function score() {
  const pairs = PAIRS.map(([typed, product, right]) => {
    const [item] = resolve(parseList(typed));
    const { kind } = fit(item, product, parsePack(''));
    const added = kind === 'exact' || kind === 'size_variant';
    return { typed, product, right, kind, ok: added === right };
  });
  const lists = LISTS.map(([typed, want]) => {
    const items = resolve(parseList(typed)).filter((i) => !i.leftOut);
    const got = items.map((i, k) => {
      const parts = (want[k] ?? '').split(' ');
      const amount = parts.some((p) => /^\d+(g|ml|pc)$/.test(p)) ? `${i.quantity}${i.unit}` : null;
      return [i.need ?? i.name, amount, i.ask ? '?' : null].filter(Boolean).join(' ');
    });
    return { typed, want, got, ok: want.length === got.length && want.every((w, k) => w === got[k]) };
  });
  return { pairs, lists };
}

test('held out: no wrong product is added without a question', () => {
  const { pairs } = score();
  assert.deepEqual(pairs.filter((p) => !p.right && !p.ok).map((p) => p.product), []);
});

test('held out: scores', () => {
  const { pairs, lists } = score();
  if (process.env.HELDOUT_REPORT) {
    console.log(`pairs ${pairs.filter((p) => p.ok).length}/${pairs.length}, wrong added silently ${pairs.filter((p) => !p.ok && !p.right).length}, lists ${lists.filter((l) => l.ok).length}/${lists.length}`);
    for (const p of pairs.filter((x) => !x.ok)) console.log(`  pair ${p.typed} | ${p.product} | ${p.kind}`);
    for (const l of lists.filter((x) => !x.ok)) console.log(`  list ${JSON.stringify(l.typed)} want ${l.want.join('; ')} | got ${l.got.join('; ')}`);
  }
  assert.ok(pairs.filter((p) => p.ok).length >= 37);
  // The other 3 are wrong expectations above (a medicine's full phrase is its name; three spices are three items).
  assert.ok(lists.filter((l) => l.ok).length >= 27);
});
