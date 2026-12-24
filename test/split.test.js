import test from 'node:test';
import assert from 'node:assert/strict';
import { billCart } from '../public/lib/bill.js';
import { splitBasket } from '../public/lib/split.js';

const APPS = ['blinkit', 'zepto', 'instamart', 'bigbasket'];

export function randomCase(seed, { n, apps, discounts = true, after = true } = {}) {
  let s = seed * 7919 + 1;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (list) => list[int(0, list.length - 1)];
  const names = APPS.slice(0, apps ?? int(2, 4));
  const items = Array.from({ length: n ?? int(3, 7) }, (_, i) => {
    const base = int(10, 300) * 100;
    const same = rnd() < 0.15; // equal prices everywhere
    const at = {};
    for (const app of names) {
      if (rnd() < 0.15) continue;
      at[app] = rnd() < 0.04 ? 0 : same ? base : Math.round(base * (0.85 + rnd() * 0.3));
    }
    return { id: `i${i}`, kind: pick(['staple', 'staple', 'staple', 'milk', 'ghee', null]), at };
  });
  const rules = {};
  for (const app of names) {
    const list = [];
    const add = (amount, when = []) => list.push({ id: `${app}-${list.length}`, effect: 'add', amount, when });
    const off = (slot, amount, when, more = {}) => list.push({ id: `${app}-${list.length}`, effect: 'subtract', slot, amount, when, ...more });
    const line = pick([19900, 29900, 49900]);
    add({ flat: int(20, 45) * 100 }, [[after && rnd() < 0.2 ? 'after' : 'goods', '<', line]]);
    if (rnd() < 0.8) add({ flat: int(2, 15) * 100, tax: pick([0, 18]) });
    if (rnd() < 0.5) add({ flat: int(15, 35) * 100 }, [['goods', '<', 9900]]);
    if (rnd() < 0.2) add({ percent: 2.5, of: 'goods', cap: 1500 });
    for (let k = discounts ? int(0, 2) : 0; k > 0; k--) {
      const min = pick([0, 29900, 49900, 59900]);
      const except = rnd() < 0.4 ? { except: ['milk'] } : {};
      const amount = rnd() < 0.6 ? { percent: pick([5, 10, 25]), of: pick(['counted', 'counted', 'goods']), cap: pick([5000, 10000, 20000]) } : { flat: pick([3000, 7500]) };
      off('shop', amount, [['counted', rnd() < 0.2 ? '>' : '>=', min]], except);
    }
    if (rnd() < 0.3) off('code', { flat: 5000 }, [['goods', '>=', 19900]]);
    rules[app] = list;
  }
  return { items, rules, apps: names };
}

/** Its own loop over every assignment; shares only billCart with the solver. */
export function tryEverything({ items, rules, apps }, extraCart = 2000, maxCarts = 3) {
  const seen = new Map();
  const cost = (app, mask) => {
    const key = `${app}:${mask}`;
    if (!seen.has(key)) seen.set(key, billCart(items.filter((_, i) => mask & (1 << i)).map((it) => ({ price: it.at[app], kind: it.kind })), rules[app] || []).toPay);
    return seen.get(key);
  };
  const masks = apps.map(() => 0);
  let best = { bought: -1, score: Infinity };
  const go = (i, bought, used) => {
    if (i === items.length) {
      const score = masks.reduce((sum, mask, a) => (mask ? sum + cost(apps[a], mask) : sum), 0) + extraCart * Math.max(0, used - 1);
      if (bought > best.bought || (bought === best.bought && score < best.score)) best = { bought, score };
      return;
    }
    go(i + 1, bought, used);
    apps.forEach((app, a) => {
      const opens = masks[a] ? 0 : 1;
      if (items[i].at[app] === undefined || used + opens > maxCarts) return;
      masks[a] |= 1 << i;
      go(i + 1, bought + 1, used + opens);
      masks[a] ^= 1 << i;
    });
  };
  go(0, 0, 0);
  return best;
}

export const solve = (basket, more = {}) => splitBasket({ ...basket, timeMs: 1e9, ...more });
const boughtIn = (plan) => Object.values(plan.carts).flat().length;

function suite() {
  test('matches try-everything on 300 random baskets', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const basket = randomCase(seed, seed % 10 ? { apps: 2 + (seed % 2) } : { apps: 4 });
      const want = tryEverything(basket);
      const got = solve(basket);
      assert.deepEqual({ bought: boughtIn(got), score: got.score, proven: got.proven }, { ...want, proven: true }, `seed ${seed}`);
      assert.equal(got.missing.length, basket.items.length - want.bought, `seed ${seed}`);
      assert.equal(got.toPay + 2000 * Math.max(0, Object.keys(got.carts).length - 1), got.score, `seed ${seed}`);
    }
  });

  test('a percent of all goods, with a minimum that leaves milk out, is still solved exactly', () => {
    const at = (blinkit, zepto, instamart) => ({ ...(blinkit && { blinkit }), ...(zepto && { zepto }), ...(instamart && { instamart }) });
    const add = (id, flat, when = []) => ({ id, effect: 'add', amount: { flat }, when });
    const off = (id, amount, when, except) => ({ id, effect: 'subtract', slot: 'shop', amount, when, except });
    const basket = {
      apps: ['blinkit', 'zepto', 'instamart'],
      items: [['staple', at(16109, 15301, 15450)], ['staple', at(8850, 0, 10109)], ['ghee', at(0, 18194, 18700)],
        ['milk', at(26950, 26090)], ['staple', at(26550, 26800, 25700)], ['milk', at(902, 700)]].map(([kind, prices], i) => ({ id: `i${i}`, kind, at: prices })),
      rules: {
        blinkit: [add('b1', 2200, [['goods', '<', 9900]]), add('b2', 1400), off('b3', { flat: 7400 }, [['counted', '>', 18800]]),
          off('b4', { percent: 5, of: 'counted', cap: 12600 }, [['goods', '>', 42700]])],
        zepto: [add('z1', 3800, [['goods', '<', 9900]]), add('z2', 800), off('z3', { percent: 5, of: 'goods', cap: 14100 }, [['goods', '>', 69200]], ['milk']),
          off('z4', { percent: 10, of: 'goods', cap: 18100 }, [['counted', '>', 60700]], ['milk'])],
        instamart: [add('i1', 2600, [['goods', '<', 9900]])],
      },
    };
    const plan = solve(basket);
    assert.equal(tryEverything(basket).score, 89954);
    assert.deepEqual([plan.score, plan.proven], [89954, true]);
  });

  // On these the quick plan alone is not the best, so only the proving step gets them right.
  test('the proving step finds what moves and swaps miss', () => {
    for (const seed of [510, 666, 1075, 1153, 1155, 1201, 1658, 1822, 1997, 2954, 3250, 3263, 3481, 3532, 3785, 3825, 3854, 4223, 4430, 4623, 4739, 4975, 5317, 5486, 5553, 5580, 6199, 6581, 7298, 7304, 7487, 7688, 7823, 8027, 8301, 8401, 8620, 8696, 9086, 9395]) {
      const basket = randomCase(seed);
      const got = solve(basket);
      assert.deepEqual({ score: got.score, proven: got.proven }, { score: tryEverything(basket).score, proven: true }, `seed ${seed}`);
    }
  });

  test('the cart limit leaves out as little as it must', () => {
    const at = (app, price) => ({ id: app, at: { [app]: price } });
    const basket = { items: APPS.map((app, i) => at(app, 1000 + i)), rules: {}, apps: APPS };
    const got = solve(basket);
    assert.equal(boughtIn(got), 3);
    assert.equal(got.missing.length, 1);
    assert.equal(got.score, tryEverything(basket).score);
  });

  test('ties go to fewer carts, then app names', () => {
    const items = [{ id: 'a', at: { zepto: 100, blinkit: 100 } }, { id: 'b', at: { zepto: 100, blinkit: 100 } }];
    assert.deepEqual(solve({ items, rules: {}, apps: ['zepto', 'blinkit'] }, { extraCart: 0 }).carts, { blinkit: ['a', 'b'] });
  });

  test('a discount never raises the score and a charge never lowers it', () => {
    for (let seed = 1; seed <= 60; seed++) {
      // A line judged after discounts can make a discount bring a charge back, so it is left out here.
      const basket = randomCase(seed, { apps: 3, after: false });
      const app = basket.apps[seed % 3];
      const plus = (rule) => ({ ...basket, rules: { ...basket.rules, [app]: [...basket.rules[app], rule] } });
      const score = solve(basket).score;
      assert.ok(solve(plus({ id: 'new-off', effect: 'subtract', slot: 'shop', amount: { flat: 2500 }, when: [['goods', '>=', 19900]] })).score <= score, `discount, seed ${seed}`);
      assert.ok(solve(plus({ id: 'new-fee', effect: 'add', amount: { flat: 700 }, when: [] })).score >= score, `charge, seed ${seed}`);
    }
  });

  test('order of items and apps does not change the score', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const basket = randomCase(seed);
      const turned = { ...basket, items: [...basket.items].reverse(), apps: [...basket.apps].reverse() };
      assert.equal(solve(turned).score, solve(basket).score, `seed ${seed}`);
    }
  });

  test('only sure money moves items', () => {
    const items = [{ id: 'a', at: { blinkit: 10000, zepto: 10100 } }];
    const card = { id: 'card', effect: 'subtract', slot: 'card', amount: { flat: 5000 }, when: [] };
    const got = solve({ items, rules: { zepto: [card] }, apps: ['blinkit', 'zepto'] });
    assert.deepEqual(got.carts, { blinkit: ['a'] });
  });

  test('odd inputs return cleanly', () => {
    const empty = { carts: {}, bills: {}, toPay: 0, score: 0, proven: true, missing: [] };
    assert.deepEqual(solve({ items: [], rules: {}, apps: APPS }), empty);
    assert.deepEqual(solve({ items: [], rules: {}, apps: [] }), empty);
    assert.deepEqual(solve({ items: [{ id: 'a', at: { zepto: 500 } }], apps: ['zepto'] }).carts, { zepto: ['a'] });
    const nowhere = Array.from({ length: 25 }, (_, i) => ({ id: `n${i}`, at: {} }));
    assert.deepEqual(solve({ items: nowhere, rules: {}, apps: APPS }).missing.length, 25);
    assert.deepEqual(solve({ items: [{ id: 'a', at: { zepto: -1, blinkit: 1.5 } }], apps: APPS }).missing, ['a']);
  });

  test('out of time still gives a plan and says it is not proven', () => {
    let clock = 0;
    const basket = randomCase(3, { n: 25, apps: 3 });
    const got = splitBasket({ ...basket, now: () => (clock += 1000) });
    assert.equal(got.proven, false);
    assert.equal(boughtIn(got) + got.missing.length, 25);
  });
}

// evals/split.js imports the generator and try-everything without running the tests.
if (process.argv[1]?.endsWith('split.test.js')) suite();
