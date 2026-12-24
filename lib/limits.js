// Family limits set by the caretaker: a basket ceiling and words not to buy. Pure.
import { linesFromPlan } from './basket/jhola.js';
import { parseItem } from './basket/parse.js';
import { feesFor } from '../public/lib/basket.js';

/** Cleans a limits patch over the current one. An unusable maxTotal keeps the current limit; only null or '' clears it. */
export function cleanLimits(raw, cur) {
  const was = { maxTotal: cur?.maxTotal ?? null, avoid: cur?.avoid ?? [] };
  const max = raw?.maxTotal;
  const n = typeof max === 'number' || typeof max === 'string' ? Number(max) : NaN;
  return {
    maxTotal: max === null || max === '' ? null : n >= 1 && n <= 100000 ? n : was.maxTotal,
    avoid: Array.isArray(raw?.avoid)
      ? [...new Set(raw.avoid.filter((w) => typeof w === 'string').map((w) => w.trim().toLowerCase()))]
        .filter((w) => w.length >= 2 && w.length <= 40 && spaced(w).trim()).slice(0, 20)
      : was.avoid,
  };
}

// Whole words only, any script: " amul nuts " holds "nuts", " coconut " does not hold "nut".
const spaced = (s) => ` ${String(s ?? '').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')} `;
// Singular or plural either way, and Hinglish: "peanuts" stops "Peanut Butter", "doodh" stops "Milk".
const forms = (word) => [word, parseItem(word).name].flatMap((w) => {
  const base = spaced(w).trimEnd();
  return [base, `${base}s`, `${base}es`, base.replace(/(?<=\S{2})s$/, ''), base.replace(/(?<=\S{2})es$/, '')];
});
const mentions = (text, word) => forms(word).some((f) => f.trim() && spaced(text).includes(`${f} `));
const rupees = (n) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/**
 * Does the plan break a family limit? Only the plan's choices (item, app, product,
 * packs) are read from it; prices and fees must be the server's own.
 * Returns null or { code, message }.
 */
export function checkPlan({ plan, offers, fees = {}, apps, limits, items = [] }) {
  const byApp = linesFromPlan(plan, offers, apps);
  for (const line of Object.values(byApp).flat()) {
    const asked = items.find((i) => i.id === line.itemId)?.name;
    if (limits?.avoid?.some((w) => mentions(line.productName, w) || mentions(asked, w))) {
      return { code: 'avoid_item', message: `Your family asked Jhola not to buy this: ${line.productName}. Remove it or ask them.` };
    }
  }
  if (!limits?.maxTotal) return null;
  const total = +Object.entries(byApp).reduce((sum, [app, lines]) => {
    const sub = lines.reduce((s, l) => s + l.price * l.packs, 0);
    return sum + sub + feesFor(fees[app], sub).total;
  }, 0).toFixed(2);
  return total > limits.maxTotal
    ? { code: 'over_limit', message: `This basket is ${rupees(total)}. Your family set a limit of ${rupees(limits.maxTotal)}. Remove something or ask them.` }
    : null;
}
