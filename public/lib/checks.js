// What must be looked at between a plan and a filled cart. Shared by server and screen; no dependencies.

export const USD_TO_INR = 93; // RBI reference rate was 92.83 on 2026-12-24; checking is billed in dollars

const pinOf = (s) => String(s).match(/\b\d{6}\b/)?.[0] ?? null;
const wordsOf = (s) => String(s).toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

// shortcut: a shorter header ("Sector 7, Rohini") counts as the same place as a longer one that
// contains it, so two flats in one area look alike; compare structured addresses when a shop gives them.
export function samePlace(a, b) {
  const [x, y] = [pinOf(a), pinOf(b)];
  if (x && y) return x === y;
  const [A, B] = [wordsOf(a), wordsOf(b)];
  const [few, many] = A.length <= B.length ? [A, new Set(B)] : [B, new Set(A)];
  return few.length > 0 && few.every((w) => many.has(w));
}

/** Why the addresses of the apps in a plan need a "yes, deliver there", or null. */
export function addressProblem(addresses, apps, pincode) {
  const all = apps.map((a) => addresses?.[a]);
  if (all.some((x) => !x)) return { reason: 'not_read', message: 'I could not read the address on every app. Please check where it will be delivered.' };
  if (pincode && all.some((x) => pinOf(x) && pinOf(x) !== pincode)) return { reason: 'pin', message: `An address is not at your PIN code ${pincode}. Please check where it will be delivered.` };
  if (all.some((x, i) => all.slice(i + 1).some((y) => !samePlace(x, y)))) return { reason: 'different', message: 'The addresses look different. Please check where it will be delivered.' };
  return null;
}

/** A yes is for one plan's addresses on one set of apps. */
export const addressYes = (approvalId, apps) => `${approvalId}|${[...apps].sort().join(',')}`;

/** What checking cost a job, in whole rupees; null when it is not known. */
export function checkingRupees(job) {
  if (typeof job?.cost !== 'number' || !job.usage || job.usage.unknownRuns) return null;
  return Math.round(job.cost * USD_TO_INR);
}

export function worthLine(saving, cost) {
  const s = saving == null ? null : Math.round(saving);
  const saved = s == null ? 'No single app has everything, so what this saves is not known.'
    : s > 0 ? `This saves ₹${s} against the best single app.` : 'This saves nothing against the best single app.';
  if (cost == null) return `${saved} The checking cost is not known.`;
  const after = s == null || !cost ? '' : s > cost ? ` So you are ₹${s - cost} better off.` : s < cost ? ' That is more than it saved.' : '';
  return `${saved} Checking prices cost about ₹${cost}.${after}`;
}

// ---------- did you order? ----------
export const PAID_MAX = 100000;
const ASKINGS = 3; // "Not yet" this many times, then silence

/** Shops whose cart was filled, once the job is over. */
export function filledShops(job) {
  if (job?.type !== 'jhola' || !job.finishedAt || ['running', 'awaiting_approval'].includes(job.status)) return [];
  return (job.result?.carts || []).filter((c) => c?.state === 'filled').map((c) => c.app);
}

/** Those still to be asked about. */
export const shopsToAsk = (job) => filledShops(job).filter((app) => {
  const o = job.orders?.[app];
  return !o || (o.answer === 'later' && o.laters < ASKINGS);
});

export const payDiffers = (o) => typeof o?.paid === 'number' && typeof o.planned === 'number' && Math.abs(o.paid - o.planned) > 5;

export const exactRupees = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
