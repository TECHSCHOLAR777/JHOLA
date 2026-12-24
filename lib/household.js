// Household features read from stored baskets. Pure: no disk, no clock, no new
// paid runs, never mutates a job. Old, partial or malformed jobs are skipped.

import { AGENT_COST_PER_STEP, BROWSER_COST_PER_MIN } from './tinyfish.js';
import { bestOffer, billFor } from '../public/lib/basket.js';
import { USD_TO_INR } from '../public/lib/checks.js';

const DAY = 86400e3;
const IST = 330 * 60e3; // no daylight saving
const dayOf = (t) => Math.floor((t + IST) / DAY);
const monthOf = (t) => new Date(t + IST).toISOString().slice(0, 7);
const obj = (v) => !!v && typeof v === 'object';
const list = (v) => (Array.isArray(v) ? v.filter(obj) : []);
const text = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const positive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const median = (nums) => {
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const specKey = (i) => JSON.stringify(Object.entries(obj(i.spec) ? i.spec : {}).sort());

const jholaJobs = (jobs) => list(jobs).filter((j) => j.type === 'jhola');
const itemsOf = (job) => list(job.approval?.items ?? job.input?.items).filter((i) => i.id && text(i.name));
// Offers reused from an older basket keep their own seenAt, so they never look newer than they are.
const seenAtOf = (job, offer) => offer.seenAt ?? job.createdAt;

// Baskets with at least one filled cart, with when it happened.
const bought = (jobs, now) => jholaJobs(jobs).flatMap((job) => {
  const at = job.finishedAt ?? job.createdAt;
  const carts = list(job.result?.carts);
  return positive(at) && at <= now && carts.some((c) => c.state === 'filled') ? [{ job, at, carts }] : [];
});

export function usuals(jobs, now) {
  const groups = new Map();
  for (const { job, at, carts } of bought(jobs, now).sort((a, b) => a.at - b.at)) {
    const inCart = new Set(carts.filter((c) => c.state === 'filled').flatMap((c) => list(c.lines).map((l) => l.itemId)));
    const seen = new Set();
    for (const it of itemsOf(job)) {
      const key = JSON.stringify([text(it.name), text(it.brand), it.unit, it.need ?? null, specKey(it)]);
      if (!inCart.has(it.id) || seen.has(key) || !positive(it.quantity)) continue;
      seen.add(key);
      const g = groups.get(key) || { quantities: [], times: [] };
      Object.assign(g, { name: it.name, brand: it.brand ?? null, unit: it.unit, need: it.need ?? null, spec: it.spec ?? {} });
      g.quantities.push(it.quantity);
      g.times.push(at);
      groups.set(key, g);
    }
  }
  return [...groups.values()].map(({ name, brand, unit, need, spec, quantities, times }) => {
    const count = (q) => quantities.filter((x) => x === q).length;
    // Newest first, so a tie goes to the latest quantity.
    const quantity = quantities.toReversed().reduce((best, q) => (count(q) > count(best) ? q : best));
    const days = [...new Set(times.map(dayOf))];
    const everyDays = days.length >= 3 ? median(days.slice(1).map((d, i) => d - days[i])) : null;
    const due = everyDays != null && dayOf(now) - days.at(-1) >= everyDays;
    return { name, brand, unit, need, spec, quantity, times: times.length, lastAt: times.at(-1), everyDays, due };
  }).sort((a, b) => b.times - a.times || b.lastAt - a.lastAt).slice(0, 12);
}

export function usualPrice(jobs, offer, now, { excludeJobId } = {}) {
  if (!offer?.app || !offer.productName) return null;
  const byDay = new Map();
  for (const job of jholaJobs(jobs)) {
    if (excludeJobId != null && job.id === excludeJobId) continue;
    for (const apps of Object.values(job.approval?.offers || {})) {
      for (const o of list(apps?.[offer.app])) {
        const at = seenAtOf(job, o);
        if (o.productName !== offer.productName || (o.packLabel || '') !== (offer.packLabel || '')) continue;
        if (!positive(o.price) || !positive(at) || at > now || now - at > 60 * DAY) continue;
        byDay.set(dayOf(at), [...(byDay.get(dayOf(at)) || []), o.price]);
      }
    }
  }
  // One price per day, so a day with many checks does not outweigh the others.
  return byDay.size >= 3 ? +median([...byDay.values()].map(median)).toFixed(2) : null;
}

const sameItem = (a, b) => text(a.name) === text(b.name) && text(a.brand) === text(b.brand)
  && (a.need ?? null) === (b.need ?? null) && specKey(a) === specKey(b)
  && a.quantity === b.quantity && a.unit === b.unit && !!a.allowSubstitute === !!b.allowSubstitute;

// The area is confirmed only when the stored job carries the same PIN code, and
// the address the app showed (if it has a PIN) does not contradict it.
function sameArea(job, app, pincode) {
  if (String(job.input?.pincode ?? '') !== pincode) return false;
  const shown = String(job.basket?.status?.[app]?.address ?? '').match(/\b\d{6}\b/g);
  return !shown || shown.includes(pincode);
}

export function freshOffers(jobs, items, apps, { now, pincode, maxAgeMs = 30 * 60e3 } = {}) {
  const out = {};
  const wanted = list(items);
  const pin = String(pincode ?? '');
  if (!wanted.length || !/^\d{6}$/.test(pin)) return out;
  for (const app of Array.isArray(apps) ? apps : []) {
    for (const job of jholaJobs(jobs)) {
      const fees = job.approval?.fees?.[app];
      if (!obj(fees) || !sameArea(job, app, pin)) continue;
      const had = itemsOf(job);
      const offers = {};
      let seenAt = Infinity;
      const covered = wanted.every((want) => {
        const old = had.find((h) => sameItem(h, want));
        const found = list(old && job.approval.offers?.[old.id]?.[app]);
        if (!found.length) return false;
        offers[want.id] = found.map((o) => ({ ...o, itemId: want.id, seenAt: seenAtOf(job, o) }));
        return offers[want.id].every((o) => {
          seenAt = Math.min(seenAt, o.seenAt);
          return positive(o.seenAt) && o.seenAt <= now && now - o.seenAt <= maxAgeMs;
        });
      });
      if (covered && !(out[app]?.seenAt >= seenAt)) out[app] = { offers, fees: { ...fees }, seenAt, address: job.basket?.status?.[app]?.address ?? null };
    }
  }
  return out;
}

// Only what the person said they ordered counts. A job with no answer is unknown.
const ordered = (job, c) => c.state === 'filled' && job.orders?.[c.app]?.answer === 'yes';

// Approved plan against the cheapest one app that had every item; null if it cannot be told.
function savedOn(job, carts) {
  const lines = carts.flatMap((c) => list(c.lines).map((l) => ({ ...l, app: c.app })));
  const fees = job.approval?.fees;
  const offers = job.approval?.offers;
  if (!lines.length || !obj(fees) || !obj(offers)) return null;
  // A hand-changed pack count cannot be carried to another app's pack size.
  if (lines.some((l) => !positive(l.price) || !positive(l.packs) || Math.abs(l.price * l.packs - l.lineCost) > 0.01)) return null;
  const total = (app, costs) => billFor(fees[app], costs).toPay;
  const planApps = [...new Set(lines.map((l) => l.app))];
  if (!planApps.every((a) => obj(fees[a]))) return null;
  const planned = planApps.reduce((s, a) => s + total(a, lines.filter((l) => l.app === a).map((l) => l.price * l.packs)), 0);
  const singles = Object.keys(fees).flatMap((app) => {
    const picks = lines.map((l) => bestOffer(list(offers[l.itemId]?.[app])));
    return obj(fees[app]) && picks.every((o) => positive(o?.lineCost)) ? [total(app, picks.map((o) => o.lineCost))] : [];
  });
  return singles.length ? Math.max(0, Math.min(...singles) - planned) : null;
}

/** Typical saving and checking cost in rupees over finished baskets; null with fewer than three to go by. */
export function typicalWorth(jobs, now) {
  const seen = bought(jobs, now).flatMap(({ job, carts }) => {
    const saving = savedOn(job, carts);
    const { agentRuns = 0, agentSteps = 0, browserSeconds = 0, unknownRuns = 0 } = job.usage || {};
    if (saving == null || !agentRuns || unknownRuns) return [];
    return [{ saving, cost: (agentSteps * AGENT_COST_PER_STEP + (browserSeconds / 60) * BROWSER_COST_PER_MIN) * USD_TO_INR }];
  });
  if (seen.length < 3) return null;
  return { saving: Math.round(median(seen.map((x) => x.saving))), cost: Math.round(median(seen.map((x) => x.cost))) };
}

export function savings(jobs, now) {
  const baskets = bought(jobs, now).filter(({ job, carts }) => carts.some((c) => ordered(job, c)));
  let saved = 0;
  let savedThisMonth = 0;
  let notComparable = 0;
  for (const { job, at, carts } of baskets) {
    // Half a plan ordered says nothing about what the plan saved.
    const s = carts.every((c) => ordered(job, c)) ? savedOn(job, carts) : null;
    if (s == null) notComparable++;
    saved += s ?? 0;
    if (monthOf(at) === monthOf(now)) savedThisMonth += s ?? 0;
  }
  // Every check was paid for, whether or not anything was ordered.
  const checkingCost = jholaJobs(jobs).reduce((sum, { usage }) => sum
    + (Number(usage?.agentSteps) || 0) * AGENT_COST_PER_STEP + ((Number(usage?.browserSeconds) || 0) / 60) * BROWSER_COST_PER_MIN, 0);
  const checkingRupees = Math.round(checkingCost * USD_TO_INR);
  return {
    baskets: baskets.length,
    saved: +saved.toFixed(2),
    savedThisMonth: +savedThisMonth.toFixed(2),
    checkingCost: +checkingCost.toFixed(3), // US dollars, like costOf in jobs.js
    checkingRupees,
    net: Math.round(saved) - checkingRupees, // may be below zero
    since: baskets.length ? Math.min(...baskets.map((b) => b.at)) : null,
    notComparable,
  };
}
