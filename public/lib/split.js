// Which cart each item goes in (docs/design/optimiser.md). Only sure money counts.
// Goal: most items bought, then lowest bills plus `extraCart` for each cart after the first,
// then fewer carts, then app names in order. billCart prices every candidate.
import { billCart, counts } from './bill.js';

const MODES_PER_CART = 48;
const isPrice = (p) => Number.isInteger(p) && p >= 0;
const sure = (r) => r.effect === 'add' || (r.effect === 'subtract' && r.slot === 'shop' && r.paid !== 'later');

// Could a condition be true, or must it be, for a value somewhere in [lo, hi]?
function range([, op, x], lo, hi) {
  if (op === '<') return [lo < x, hi < x];
  if (op === '>') return [hi > x, lo > x];
  if (op === '>=') return [hi >= x, lo >= x];
  if (op === '=') return [x >= lo && x <= hi, lo === x && hi === x];
  if (op === '!=') return [!(lo === x && hi === x), x < lo || x > hi];
  return [true, false];
}

// Ways one cart can stand: empty, or a band of goods with each shop discount off, on below its cap, or at its cap.
// A mode is only used for a lower limit: fix - rate x counted goods, inside its bounds.
// `rule: null` means all goods count.
function modesFor(rules) {
  const cuts = new Set([0]);
  for (const r of rules) {
    for (const [fact, op, x] of r.when || []) {
      if (fact !== 'goods' || typeof x !== 'number') continue;
      if (op !== '>') cuts.add(x);
      if (op === '>' || op === '=' || op === '!=') cuts.add(x + 1);
    }
  }
  const starts = [...cuts].filter((c) => c >= 0).sort((a, b) => a - b);
  const out = [{ empty: true, fix: 0, limits: [], offs: [] }];
  starts.forEach((lo, j) => {
    const hi = j + 1 < starts.length ? starts[j + 1] - 1 : Infinity;
    const may = (c) => (c[0] === 'goods' ? range(c, lo, hi) : c[0] === 'counted' || c[0] === 'after' ? range(c, 0, hi) : [true, false]);
    let fix = 0;
    for (const r of rules) {
      if (r.effect !== 'add' || !(r.when || []).every((c) => may(c)[1])) continue;
      const { flat, percent, of, cap, tax = 0 } = r.amount;
      const least = flat ?? (of === 'counted' || of === 'after' ? 0 : (lo * percent) / 100);
      fix += (Math.min(least, cap ?? Infinity) * (100 + tax)) / 100;
    }
    let modes = [{ fix, limits: [{ rule: null, min: lo, max: hi }], offs: [] }];
    for (const r of rules) {
      if (r.effect !== 'subtract' || !(r.when || []).every((c) => may(c)[0])) continue;
      const { flat, percent, of, cap } = r.amount;
      let min = 0;
      let max = Infinity;
      for (const [fact, op, x] of r.when || []) {
        if (fact !== 'counted') continue;
        if (op === '>=') min = Math.max(min, x);
        if (op === '>') min = Math.max(min, x + 1);
        if (op === '<') max = Math.min(max, x - 1);
      }
      const fixed = flat != null ? Math.min(flat, cap ?? Infinity) : null;
      const most = fixed ?? cap ?? (hi * percent) / 100;
      const on = [];
      const allowed = { rule: r, min, max };
      if (fixed != null) on.push({ off: fixed, limits: [allowed] });
      else {
        // The percent may be of all goods although the minimum leaves some out, so the cap has its own limit.
        const base = of === 'counted' ? r : null;
        const knee = cap != null ? (cap * 100) / percent : Infinity;
        if (!base || knee >= min) on.push({ rate: percent / 100, base, limits: [allowed, { rule: base, min: 0, max: knee }] });
        if (cap != null) on.push({ off: cap, limits: [allowed, { rule: base, min: knee, max: Infinity }] });
      }
      if (modes.length * (on.length + 1) > MODES_PER_CART && most < Infinity) {
        for (const m of modes) m.fix -= most; // too many to split: allow the whole discount with no condition
        continue;
      }
      modes = modes.flatMap((m) => [m, ...on.map((o) => ({
        fix: m.fix - (o.off ?? 0),
        limits: [...m.limits, ...o.limits],
        offs: o.rate ? [...m.offs, { rule: o.base, rate: o.rate }] : m.offs,
      }))]);
    }
    out.push(...modes);
  });
  return out;
}

export function splitBasket({ items, rules = {}, apps, extraCart = 2000, maxCarts = 3, timeMs = 300, now = () => performance.now() }) {
  const deadline = now() + timeMs;
  const names = [...new Set(apps)].sort();
  const priced = items.map((it) => names.map((a) => (isPrice(it.at?.[a]) ? it.at[a] : null)));
  const sureRules = names.map((a) => (rules[a] || []).filter(sure));
  const lineOf = (i, a) => ({ price: priced[i][a], kind: items[i].kind });
  const cache = names.map(() => new Map());
  const cartCost = (a, list) => {
    const key = list.join();
    let v = cache[a].get(key);
    if (v === undefined) cache[a].set(key, (v = billCart(list.map((i) => lineOf(i, a)), sureRules[a]).toPay));
    return v;
  };

  // Every set of apps the carts may be on; only those that can buy the most items.
  const size = Math.min(maxCarts, names.length);
  let sets = [[]];
  for (let k = 0; k < size; k++) sets = sets.flatMap((s) => names.map((_, a) => a).filter((a) => a > (s.at(-1) ?? -1)).map((a) => [...s, a]));
  const covered = (set) => items.map((_, i) => i).filter((i) => set.some((a) => priced[i][a] != null));
  const bought = Math.max(0, ...sets.map((s) => covered(s).length));
  const weight = (i) => Math.max(...priced[i].map((p) => p ?? 0));
  const problems = bought ? sets.map((set) => ({ set, order: covered(set).sort((x, y) => weight(y) - weight(x) || x - y) })).filter((p) => p.order.length === bought) : [];

  let best = null;
  const before = (score, n, key, than) => !than || score < than.score || (score === than.score && (n < than.n || (n === than.n && key < than.key)));
  // where[j] is the app of item order[j].
  const evaluate = (order, where) => {
    const lists = names.map(() => []);
    order.forEach((i, j) => lists[where[j]].push(i));
    let score = 0;
    let n = 0;
    let key = '';
    lists.forEach((list, a) => {
      if (!list.length) return;
      list.sort((x, y) => x - y);
      score += cartCost(a, list);
      n++;
      key += `${names[a]} `;
    });
    score += extraCart * Math.max(0, n - 1);
    return { score, n, key, lists };
  };
  const offer = (found) => { if (before(found.score, found.n, found.key, best)) best = found; return found; };

  // 1. Quick plan: moves and swaps from several starts.
  let seed = 1;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let start = 0; start < 6 && (!best || now() < deadline); start++) {
    for (const { set, order } of problems) {
      const allowed = order.map((i) => set.filter((a) => priced[i][a] != null));
      const where = order.map((i, j) => {
        if (start < 3) return allowed[j].includes(set[start]) ? set[start] : allowed[j][0];
        if (start === 3) return allowed[j].reduce((b, a) => (priced[i][a] < priced[i][b] ? a : b));
        return allowed[j][random(allowed[j].length)];
      });
      let cur = offer(evaluate(order, where));
      const move = (changes) => {
        const old = changes.map(([j]) => [j, where[j]]);
        for (const [j, a] of changes) where[j] = a;
        const next = evaluate(order, where);
        if (before(next.score, next.n, next.key, cur)) { cur = offer(next); return true; }
        for (const [j, a] of old) where[j] = a;
        return false;
      };
      for (let again = true; again && now() < deadline;) {
        again = false;
        for (let j = 0; j < order.length; j++) for (const a of allowed[j]) if (a !== where[j] && move([[j, a]])) again = true;
        for (let j = 0; !again && j < order.length && now() < deadline; j++) {
          for (let k = j + 1; k < order.length; k++) {
            for (const a of allowed[j]) for (const b of allowed[k]) if (a !== where[j] && b !== where[k] && move([[j, a], [k, b]])) again = true;
          }
        }
      }
    }
  }

  // 2. Modes: go through them cheapest first and drop any that cannot beat the plan in hand.
  let proven = true;
  const late = () => proven && now() >= deadline && !(proven = false);
  const perApp = sureRules.map(modesFor);
  const combos = [];
  for (const problem of problems) {
    const { set, order } = problem;
    const build = (modes) => {
      if (late() || !proven) return;
      if (modes.length === set.length) {
        const on = set.filter((_, c) => !modes[c].empty);
        const n = on.length;
        const key = on.map((a) => `${names[a]} `).join('');
        const fixed = modes.reduce((s, m) => s + m.fix, 0) + extraCart * Math.max(0, n - 1);
        const cost = order.map((i) => set.map((a, c) => {
          const p = priced[i][a];
          if (p == null || modes[c].empty) return Infinity;
          return p * modes[c].offs.reduce((f, o) => f - (!o.rule || counts(o.rule, items[i].kind) ? o.rate : 0), 1);
        }));
        let lb = fixed;
        for (const row of cost) lb += Math.min(...row);
        const limit = Math.ceil(lb - 1e-6);
        if (before(limit, n, key, best)) combos.push({ problem, modes, fixed, cost, n, key, limit });
        return;
      }
      for (const m of perApp[set[modes.length]]) build([...modes, m]);
    };
    build([]);
  }
  combos.sort((a, b) => a.limit - b.limit || a.n - b.n);

  for (const { problem: { set, order }, modes, fixed, cost, n, key, limit } of combos) {
    if (best && limit > best.score) break;
    if (!before(limit, n, key, best)) continue;
    if (late() || !proven) break;
    const length = order.length;
    // Each bound on a cart, with what every item would add to it.
    const bounds = modes.flatMap((m, c) => m.limits.map((l) => ({
      c,
      min: l.min,
      max: l.max,
      adds: order.map((i, j) => (cost[j][c] < Infinity && (!l.rule || counts(l.rule, items[i].kind)) ? priced[i][set[c]] : 0)),
    })));
    const rest = new Array(length + 1).fill(0);
    for (let j = length - 1; j >= 0; j--) rest[j] = rest[j + 1] + Math.min(...cost[j]);
    if (rest[0] === Infinity) continue;
    for (const b of bounds) {
      b.have = 0;
      b.left = new Array(length + 1).fill(0);
      for (let j = length - 1; j >= 0; j--) b.left[j] = b.left[j + 1] + b.adds[j];
      // Cheapest way to move goods here, by extra cost per paisa moved.
      if (b.min > 0) {
        b.pool = order.map((_, j) => ({ j, w: b.adds[j], extra: cost[j][b.c] - Math.min(...cost[j]) }))
          .filter((x) => x.w > 0).sort((x, y) => x.extra / x.w - y.extra / y.w);
      }
    }
    // The least it costs to fill the emptiest bound from the items still to be placed.
    const shortfall = (from) => {
      let worst = 0;
      for (const b of bounds) {
        let need = b.pool ? b.min - b.have : 0;
        let extra = 0;
        for (const x of need > 0 ? b.pool : []) {
          if (x.j < from) continue;
          const share = Math.min(1, need / x.w);
          extra += share * x.extra;
          need -= share * x.w;
          if (need <= 1e-6) break;
        }
        if (need > 1e-6) return Infinity;
        worst = Math.max(worst, extra);
      }
      return worst;
    };
    const where = new Array(length);
    let nodes = 0;
    const place = (j, spent) => {
      if (!proven || ((++nodes & 511) === 0 && late())) return;
      for (const b of bounds) if (b.have + b.left[j] < b.min - 1e-6) return;
      const low = fixed + spent + rest[j];
      if (!before(Math.ceil(low - 1e-6), n, key, best)) return;
      if (j === length) { offer(evaluate(order, where)); return; }
      if (!before(Math.ceil(low + shortfall(j) - 1e-6), n, key, best)) return;
      const choices = set.map((_, c) => c).filter((c) => cost[j][c] < Infinity).sort((x, y) => cost[j][x] - cost[j][y]);
      for (const c of choices) {
        if (bounds.some((b) => b.c === c && b.have + b.adds[j] > b.max + 1e-6)) continue;
        for (const b of bounds) if (b.c === c) b.have += b.adds[j];
        where[j] = set[c];
        place(j + 1, spent + cost[j][c]);
        for (const b of bounds) if (b.c === c) b.have -= b.adds[j];
      }
    };
    place(0, 0);
  }

  const carts = {};
  const bills = {};
  const got = new Set();
  let toPay = 0;
  best?.lists.forEach((list, a) => {
    if (!list.length) return;
    const app = names[a];
    for (const i of list) got.add(i);
    carts[app] = list.map((i) => items[i].id);
    bills[app] = billCart(list.map((i) => lineOf(i, a)), rules[app] || []);
    toPay += bills[app].toPay;
  });
  return { carts, bills, toPay, score: best?.score ?? 0, proven, missing: items.filter((_, i) => !got.has(i)).map((it) => it.id) };
}
