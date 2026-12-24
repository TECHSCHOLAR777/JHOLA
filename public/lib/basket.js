// Jhola basket maths — shared by the server and the browser (so swaps, drops
// and "force one app" re-plan instantly on the page). Pure functions only.
// Bills are added up by bill.js and carts chosen by split.js, both in whole paise.
import { billCart } from './bill.js';
import { splitBasket } from './split.js';

export const APPS = ['blinkit', 'zepto', 'instamart'];
export const APP_NAMES = { blinkit: 'Blinkit', zepto: 'Zepto', instamart: 'Instamart' };
// "500 ml", "1 kg", "4 x 70 g", "70 g x 4", "6 pcs", "Pack of 2", "1 pack (12 pieces)", "1 L"
export function parsePack(text = '') {
  const s = String(text).toLowerCase().replace(/,/g, '');
  const unitOf = (u) => (/^(kg|g|gm|gms|gram|grams)$/.test(u) ? 'g' : /^(l|ltr|litre|liter|ml)$/.test(u) ? 'ml' : 'pc');
  const mult = (u) => (/^(kg|l|ltr|litre|liter)$/.test(u) ? 1000 : 1);
  const UNIT = '(kg|gm|gms|grams|gram|g|ltr|litre|liter|ml|l)\\b';
  let m;
  if ((m = s.match(new RegExp(`(\\d+)\\s*[x×*]\\s*(\\d+(?:\\.\\d+)?)\\s*${UNIT}`)))) {
    const count = +m[1]; const each = +m[2] * mult(m[3]); return { size: count * each, unit: unitOf(m[3]), count };
  }
  if ((m = s.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UNIT}\\s*[x×*]\\s*(\\d+)`)))) {
    const count = +m[3]; const each = +m[1] * mult(m[2]); return { size: count * each, unit: unitOf(m[2]), count };
  }
  if ((m = s.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UNIT}`)))) return { size: +m[1] * mult(m[2]), unit: unitOf(m[2]), count: 1 };
  if ((m = s.match(/(\d+)\s*(pcs|pc|pieces|piece|units|unit|nos|eggs|sachets|bars|rolls|n)\b/)) || (m = s.match(/pack of\s*(\d+)/))) return { size: +m[1], unit: 'pc', count: +m[1] };
  return { size: 1, unit: 'pc', count: 1, unknown: true };
}

// How many packs of this offer cover what the shopper asked for.
// A multipack counts as many pieces: "maggi 4" vs "4 x 70 g" is 1 pack, not 4.
export function packsNeeded(item, pack) {
  if (item.unit === 'pc') return pack.count > 1 ? Math.ceil(item.quantity / pack.count) : item.quantity;
  if (pack.unit === item.unit && pack.size > 0) {
    const r = item.quantity / pack.size;
    return Math.max(1, Math.abs(r - Math.round(r)) < 0.08 ? Math.round(r) : Math.ceil(r));
  }
  return 1;
}

export function unitPriceLabel(price, pack) {
  if (!pack || !pack.size) return '';
  if (pack.unit === 'g') return `₹${Math.round((price / pack.size) * 1000)}/kg`;
  if (pack.unit === 'ml') return `₹${Math.round((price / pack.size) * 1000)}/L`;
  return `₹${+(price / pack.size).toFixed(1)}/pc`;
}

const KIND_RANK = { exact: 0, size_variant: 1, substitute: 2 };
// Price per gram / ml / piece, for comparing packs of different sizes.
const unitCostOf = (price, pack) => (pack && pack.size > 0 && !pack.unknown ? price / pack.size : null);

// Best-first order for one item on one app. Same product in another size
// (size_variant) competes with exact matches on what the shopper actually pays;
// an exact match wins unless the other size is more than ₹1 cheaper. Equal cost →
// cheaper per kg / L / piece. Substitutes come last.
export function compareOffers(a, b) {
  const sub = (o) => (o.matchKind === 'substitute' ? 1 : 0);
  if (sub(a) !== sub(b)) return sub(a) - sub(b);
  const kinds = KIND_RANK[a.matchKind] - KIND_RANK[b.matchKind];
  const cost = a.lineCost - b.lineCost;
  if (kinds !== 0 && Math.abs(cost) <= 1) return kinds;
  if (Math.abs(cost) > 0.5) return cost;
  if (a.unitCost != null && b.unitCost != null && a.packUnit === b.packUnit && a.unitCost !== b.unitCost) return a.unitCost - b.unitCost;
  return kinds || cost || String(a.productName).localeCompare(String(b.productName));
}
export const bestOffer = (list = []) => list.reduce((best, o) => (!best || compareOffers(o, best) < 0 ? o : best), null);
// Turn raw agent results for one item on one app into ranked offers.
// `judge` is fit() from lib/needs/fit.js, passed in so the browser never loads the catalogue.
export function buildOffers(item, app, results, judge) {
  return (results || [])
    .filter((r) => r && r.name && r.price > 0)
    .map((r) => {
      const pack = parsePack(r.pack || r.name);
      const packs = packsNeeded(item, pack);
      const { kind, why } = judge(item, r.name, pack);
      return {
        app, itemId: item.id, productName: r.name, packLabel: r.pack || '', packSize: pack.size, packUnit: pack.unit,
        price: r.price, mrp: r.mrp ?? null, inStock: r.in_stock !== false, matchKind: kind, why,
        packs, lineCost: +(r.price * packs).toFixed(2), unitPrice: unitPriceLabel(r.price, pack), unitCost: unitCostOf(r.price, pack),
      };
    })
    .filter((o) => o.inStock && o.matchKind !== 'wrong' && (item.allowSubstitute || o.matchKind !== 'substitute'))
    .sort(compareOffers);
}

const paise = (rupees) => Math.round((Number(rupees) || 0) * 100);

// Today's fee table as charge rules. A free delivery line of zero, or none, means delivery is always charged.
function feeRules(fees = {}) {
  const add = (id, amount, below) => (paise(amount) > 0
    ? [{ id, effect: 'add', amount: { flat: paise(amount) }, when: below ? [['goods', '<', paise(below)]] : [] }]
    : []);
  return [
    ...add('delivery', fees.deliveryFee, fees.freeDeliveryAbove),
    ...add('smallCart', fees.smallCartThreshold ? fees.smallCartFee : 0, fees.smallCartThreshold),
    ...add('handling', fees.handlingFee),
    ...add('other', fees.otherFees),
  ];
}

/** One cart's bill in rupees, from the cost of each line. `total` is the fees alone, `toPay` everything. */
export function billFor(fees, costs) {
  const bill = billCart(costs.map((c) => ({ price: paise(c) })), feeRules(fees));
  const fee = Object.fromEntries(bill.sure);
  const rupees = (id) => (fee[id] || 0) / 100;
  return {
    subtotal: bill.goods / 100,
    delivery: rupees('delivery'), handling: rupees('handling'), smallCart: rupees('smallCart'), other: rupees('other'),
    total: (bill.toPay - bill.goods) / 100,
    toPay: bill.toPay / 100,
  };
}

// Fees an app charges on a given item subtotal.
export function feesFor(fees, subtotal = 0) {
  const { delivery, handling, smallCart, other, total } = billFor(fees, subtotal > 0 ? [subtotal] : []);
  return { delivery, handling, smallCart, other, total };
}

/**
 * Cheapest way to buy the whole list: most items, then lowest bills plus ₹20 for each extra cart.
 * offers:  { [itemId]: { [app]: Offer[] } }   (ranked, best first)
 * choice:  { [itemId]: { [app]: index } }      user's swap per item/app (else the best offer)
 * pinned:  { [itemId]: app }                  user forced an item to an app
 * dropped: itemId[]                            user removed these items
 * onlyApps: app[]                              "force a single app" / restrict
 */
export function optimise({ items, offers, fees = {}, apps = APPS, choice = {}, pinned = {}, dropped = [], onlyApps = null }) {
  const live = items.filter((i) => !dropped.includes(i.id));
  const pickFor = (itemId, app) => {
    const list = offers[itemId]?.[app];
    if (!Array.isArray(list) || !list.length) return undefined;
    const idx = choice[itemId]?.[app];
    return idx != null ? list[idx] : bestOffer(list);
  };
  const pool = (onlyApps?.length ? onlyApps : apps).filter((a) => apps.includes(a));
  const rules = Object.fromEntries(pool.map((a) => [a, feeRules(fees[a])]));

  const solve = (carts, pins) => {
    const at = (id) => {
      const pin = pins[id];
      const open = pin && carts.includes(pin) && pickFor(id, pin) ? [pin] : carts;
      return Object.fromEntries(open.flatMap((a) => (pickFor(id, a) ? [[a, paise(pickFor(id, a).lineCost)]] : [])));
    };
    const split = splitBasket({ items: live.map((i) => ({ id: i.id, at: at(i.id) })), rules, apps: carts, maxCarts: 3 });
    const appOf = new Map(Object.entries(split.carts).flatMap(([app, ids]) => ids.map((id) => [id, app])));
    if (!appOf.size) return null;
    const lines = live.filter((i) => appOf.has(i.id)).map((i) => {
      const offer = pickFor(i.id, appOf.get(i.id));
      return { itemId: i.id, app: appOf.get(i.id), offer, packs: offer.packs };
    });
    const used = APPS.filter((a) => split.carts[a]);
    const feesByApp = Object.fromEntries(used.map((a) => {
      const { toPay, ...bill } = billFor(fees[a], lines.filter((l) => l.app === a).map((l) => l.offer.lineCost));
      return [a, bill];
    }));
    return { apps: used, lines, missing: split.missing, feesByApp, total: split.toPay / 100, covered: lines.length, proven: split.proven };
  };

  const best = solve(pool, pinned);
  // The best one app that has as many items. Pins do not apply to it: it is the other way to shop.
  const singles = best ? pool.map((a) => solve([a], {})).filter((p) => p?.covered === best.covered) : [];
  const bestSingle = singles.sort((a, b) => a.total - b.total)[0] || null;
  return {
    best, bestSingle,
    savings: best && bestSingle ? (paise(bestSingle.total) - paise(best.total)) / 100 : null,
    plans: best ? [best, ...singles.filter((p) => p.apps.join() !== best.apps.join())] : [],
    proven: best?.proven ?? true,
  };
}
