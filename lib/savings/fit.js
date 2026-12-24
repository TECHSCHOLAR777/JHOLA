// Which rules fit this person at this moment. Server only: card facts stop here.
import { holds } from '../../public/lib/bill.js';

const CART = ['goods', 'counted', 'after', 'packs'];
const CARD = ['bank', 'network', 'type', 'tier', 'product'];
const DOING = ['payBy', 'channel']; // chosen at payment: we cannot know, so never a sure discount
const OPS = ['=', '!=', '<', '>', '>=', 'in'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const IST_MS = 5.5 * 60 * 60 * 1000;

function moment(now) {
  const at = new Date(new Date(now).getTime() + IST_MS);
  return { date: at.toISOString().slice(0, 10), weekday: DAYS[at.getUTCDay()], hour: at.getUTCHours() };
}

function fitOne(rule, person, time) {
  const charge = rule.effect === 'add';
  if (rule.trust === 'reported') return null;
  if ((rule.from && time.date < rule.from) || (rule.until && time.date > rule.until)) return null;
  const used = person.used?.[rule.id];
  if (rule.uses && (used?.times ?? 0) >= rule.uses.max) return null;

  const facts = { ...time, member: person.member ?? false, demand: person.demand ?? false, firstOrder: person.firstOrder, used: used?.times ?? 0 };
  const when = [];
  const card = [];
  let slot = rule.slot;
  for (const condition of rule.when || []) {
    const [fact, op, x] = condition;
    const known = OPS.includes(op) && (CART.includes(fact) || CARD.includes(fact) || DOING.includes(fact) || facts[fact] !== undefined);
    if (!known) {
      if (charge) continue; // cannot tell: keep the charge, which is the worse case for the person
      return null;
    }
    if (CART.includes(fact)) when.push(condition);
    else if (CARD.includes(fact)) card.push(condition);
    else if (DOING.includes(fact)) { if (slot === 'shop') slot = 'code'; }
    else if (!holds(facts[fact], op, x)) return null;
  }

  const fitted = { ...rule, when };
  if (slot !== undefined) fitted.slot = slot;
  if (card.length) {
    // One card has to meet every card condition; facts of two cards are never mixed.
    const cards = (person.cards || []).flatMap((c, i) => (card.every(([fact, op, x]) => c[fact] !== undefined && holds(c[fact], op, x)) ? [i] : []));
    if (cards.length) fitted.cards = cards;
    else if (!charge) return null; // a charge stays even without the card: the worse case
  }
  if (rule.budget && !charge) {
    const left = rule.budget.max - (used?.amount ?? 0);
    if (left <= 0) return null;
    fitted.amount = { ...rule.amount, cap: Math.min(rule.amount.cap ?? left, left) };
  }
  return fitted;
}

export function fitRules(rules, person = {}, now = Date.now()) {
  const time = moment(now);
  return rules.flatMap((rule) => fitOne(rule, person, time) ?? []);
}
