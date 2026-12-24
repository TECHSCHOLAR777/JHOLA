// The only place a bill is added up (docs/design/rules.md). Money is whole paise.
// `rules` are already fitted to the person and the moment, so only cart conditions remain.

export function holds(value, op, x) {
  if (op === '=') return value === x;
  if (op === '!=') return value !== x;
  if (op === '<') return value < x;
  if (op === '>') return value > x;
  if (op === '>=') return value >= x;
  return op === 'in' && Array.isArray(x) && x.includes(value);
}

/** Does this line count for a rule that leaves some kinds of goods out? Unknown kinds do not. */
export const counts = (rule, kind) => !rule.except?.length || (!!kind && !rule.except.includes(kind));

const sum = (rows) => rows.reduce((s, [, amount]) => s + amount, 0);
const counted = (rule, lines) => lines.reduce((s, l) => s + (counts(rule, l.kind) ? l.price : 0), 0);

function applies(rule, lines, goods, after) {
  return (rule.when || []).every(([fact, op, x]) => {
    if (fact === 'goods') return holds(goods, op, x);
    if (fact === 'after') return holds(after, op, x);
    if (fact === 'counted') return holds(counted(rule, lines), op, x);
    if (fact === 'packs') return holds(lines.reduce((s, l) => s + (l.packs ?? 1), 0), op, x);
    return false;
  });
}

function valueOf(rule, lines, goods, after) {
  const { flat, percent, of, cap, tax } = rule.amount;
  const base = of === 'counted' ? counted(rule, lines) : of === 'after' ? after : goods;
  let v = flat ?? (base * percent) / 100;
  if (cap != null) v = Math.min(v, cap);
  if (tax) v = (v * (100 + tax)) / 100;
  // A charge rounds up, a discount down; the 1e-6 absorbs float noise.
  return rule.effect === 'add' ? Math.ceil(v - 1e-6) : Math.floor(v + 1e-6);
}

const isLater = (r) => r.effect === 'subtract' && (r.paid === 'later' || r.slot === 'cashback');
const RANK = { shop: 0, code: 1 };
const rank = (r) => RANK[r.slot] ?? 2;
const readsAfter = (r) => (r.amount.of === 'after' || (r.when || []).some(([f]) => f === 'after') ? 1 : 0);

// One way of paying: these discounts, then the charges. Null when a chosen code or card does not apply.
function price(lines, goods, discounts, charges) {
  let room = goods;
  let after = goods;
  const off = [];
  for (const rule of discounts) {
    if (!applies(rule, lines, goods, after)) {
      if (rule.slot === 'shop') continue; // nothing was chosen; the shop just does not give it
      return null;
    }
    const v = Math.min(valueOf(rule, lines, goods, after), room);
    room -= v;
    if (rank(rule) < 2) after -= v; // `after` is goods less the shop's own discounts and code
    off.push([rule.id, -v]);
  }
  const added = charges.filter((r) => applies(r, lines, goods, after)).map((r) => [r.id, valueOf(r, lines, goods, after)]);
  const rows = [...added, ...off];
  return { lines: rows, toPay: goods + sum(rows) };
}

// shortcut: two cards with different limits are only kept apart across slots, not within one rule.
const onePayment = (a, b) => !a.cards || !b.cards || a.cards.some((c) => b.cards.includes(c));

export function billCart(lines, rules) {
  if (!lines.length) return { goods: 0, sure: [], toPay: 0, maybe: null, later: [] };
  const goods = lines.reduce((s, l) => s + l.price, 0);
  const charges = [];
  const shop = [];
  const codes = [];
  const cards = [];
  const cashback = [];
  for (const r of rules) {
    if (r.effect === 'add') charges.push(r);
    else if (r.effect !== 'subtract') continue;
    else if (isLater(r)) cashback.push(r);
    else if (r.slot === 'shop') shop.push(r);
    else (r.slot === 'code' ? codes : cards).push(r);
  }
  shop.sort((a, b) => readsAfter(a) - readsAfter(b) || String(a.id).localeCompare(String(b.id)));
  const sure = price(lines, goods, shop, charges);

  let best = sure;
  const consider = (picked) => {
    const bill = price(lines, goods, [...shop, ...picked], charges);
    if (bill && bill.toPay < best.toPay) best = bill;
  };
  for (const r of [...codes, ...cards]) consider([r]);
  for (const code of codes) {
    for (const card of cards) if (code.stacks && card.stacks && onePayment(code, card)) consider([code, card]);
  }

  // Cashback that may be combined is all listed; otherwise only the largest one.
  const back = cashback.filter((r) => applies(r, lines, goods, goods)).map((r) => ({ r, row: [r.id, valueOf(r, lines, goods, goods)] }));
  const alone = back.filter((b) => !b.r.stacks).sort((a, b) => b.row[1] - a.row[1]).slice(0, 1);
  const later = [...back.filter((b) => b.r.stacks), ...alone].map((b) => b.row);

  return { goods, sure: sure.lines, toPay: sure.toPay, maybe: best.toPay < sure.toPay ? best : null, later };
}
