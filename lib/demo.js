// Demo mode: a fake outside world for jhola(). No network, no disk, no money.
// Usage: jhola(ctx, input, demoDeps). Parsing, matching, planning, approval and
// safety checks are the real code.
//
// ⚠ EVERY PRODUCT, PRICE AND FEE BELOW IS INVENTED SAMPLE DATA, NOT REAL PRICES.
import { setTimeout as delay } from 'node:timers/promises';
import { currentScope } from './runScope.js';
import { APPS } from '../public/lib/basket.js';

// key (words the query must contain) | product | pack | price on blinkit, zepto, instamart
const CATALOGUE = `
milk|Amul Taaza Toned Milk|500 ml|29|28|30
milk|Mother Dairy Full Cream Milk|1 L|70|72|71
curd|Amul Masti Curd|400 g|36|35|38
bread|Britannia Brown Bread|400 g|50|48|52
bread|Harvest Gold White Bread|400 g|40|42|39
eggs|Farm White Eggs|6 pcs|54|58|56
atta|Aashirvaad Whole Wheat Atta|5 kg|248|285|272
atta|Aashirvaad Whole Wheat Atta|1 kg|62|65|64
rice|India Gate Basmati Rice|5 kg|449|399|435
rice|India Gate Basmati Rice|1 kg|105|99|109
rice|Sona Masoori Rice|5 kg|329|285|322
rice|Sona Masoori Rice|1 kg|72|69|74
dal|Tata Sampann Toor Dal|1 kg|178|182|169
toor dal|Tata Sampann Toor Dal|1 kg|178|182|169
moong dal|Tata Sampann Moong Dal|1 kg|152|145|158
sugar|Madhur Pure Sugar|1 kg|52|55|54
salt|Tata Salt|1 kg|28|27|29
oil|Fortune Sunflower Oil|1 L|158|149|162
mustard oil|Fortune Mustard Oil|1 L|172|180|168
ghee|Amul Pure Ghee|500 ml|325|318|335
tea|Tata Tea Gold|500 g|305|298|290
maggi|Maggi Masala Noodles|70 g|15|14|15
maggi|Maggi Masala Noodles|4 x 70 g|56|58|55
butter|Amul Salted Butter|100 g|60|62|61
paneer|Amul Fresh Paneer|200 g|92|89|95
onion|Onion|1 kg|39|34|42
potato|Potato|1 kg|32|35|30
tomato|Tomato Hybrid|500 g|28|24|31
coriander|Coriander Leaves|100 g|15|12|18
ginger|Ginger|200 g|30|28|32
garlic|Garlic|200 g|45|49|42
lemon|Lemon|4 pcs|24|22|26
green chilli|Green Chilli|100 g|14|12|16
banana|Banana Robusta|6 pcs|42|45|39
apple|Apple Royal Gala|4 pcs|139|129|145
biscuits|Parle-G Gluco Biscuits|800 g|90|92|88
biscuits|Britannia Good Day Biscuits|200 g|40|38|42
soap|Lifebuoy Total Soap|4 x 125 g|138|145|132
soap|Dettol Original Soap|125 g|48|46|50
detergent powder|Surf Excel Detergent Powder|1 kg|145|152|139
toothpaste|Colgate Strong Teeth Toothpaste|200 g|118|112|122
poha|Rajdhani Poha|500 g|45|42|48
besan|Rajdhani Besan|500 g|62|66|60
`.trim().split('\n').map((line) => {
  const [key, name, pack, ...prices] = line.split('|');
  return { key, name, pack, price: Object.fromEntries(APPS.map((a, i) => [a, Number(prices[i])])) };
});

const OUT_OF_STOCK = { app: 'instamart', name: 'Amul Fresh Paneer' };
const SURGE = { app: 'zepto', amount: 15 }; // this app's cart comes out above plan
const FEES = {
  blinkit: { delivery_fee: 30, free_delivery_above: 199, handling_fee: 4, small_cart_fee: 20, small_cart_threshold: 99 },
  zepto: { delivery_fee: 25, free_delivery_above: 199, handling_fee: 3, small_cart_fee: 35, small_cart_threshold: 99 },
  instamart: { delivery_fee: 35, free_delivery_above: 199, handling_fee: 5, small_cart_fee: 25, small_cart_threshold: 99 },
};
const CART_URL = { blinkit: 'https://blinkit.com/cart', zepto: 'https://www.zeptonow.com/cart', instamart: 'https://www.swiggy.com/instamart/cart' };

// While the sample history is made: earlier prices of two products, so "more than usual" has something to show.
const EARLIER = { 'Amul Taaza Toned Milk': 0.86, 'India Gate Basmati Rice': 1.1 };
let seeding = false;
const priceOf = (p, app) => (seeding ? Math.round(p.price[app] * (EARLIER[p.name] || 1)) : p.price[app]);

let runMs = 1000;
/** Rough duration of one fake run; 0 = instant (tests). */
export const setDemoDelay = (ms) => { runMs = ms; };

// Test switch: give one app another home, to show the address check.
let otherAddressApp = process.env.JHOLA_DEMO_ADDRESS || null;
export const setDemoAddress = (app) => { otherAddressApp = app; };
const addressOf = (app) => (app === otherAddressApp ? 'Demo address, MG Road, Pune 411001' : 'Demo address, Sector 7, Rohini 110085');
// Something is already in one cart, to show keep or remove.
const IN_CART = { blinkit: [{ name: 'Tata Salt', pack: '1 kg', qty: 1, price: 28 }] };

// ---------- search ----------
const words = (s) => String(s).toLowerCase()
  .replace(/\d+(\.\d+)?\s*(kg|g|ml|l)\b/g, ' ')
  .split(/[^a-z]+/).filter(Boolean)
  .map((w) => w.replace(/oes$/, 'o').replace(/s$/, ''));

// Like a shop, it also shows near matches ("peanut butter" finds butter). Refusing those is fit()'s job.
function matches(query) {
  const q = words(query);
  const hits = (p) => words(`${p.key} ${p.name}`).filter((w) => q.includes(w)).length;
  return CATALOGUE.filter((p) => words(p.key).every((w) => q.includes(w)))
    .sort((a, b) => hits(b) - hits(a)).slice(0, 4);
}

function search(app, goal) {
  const items = [...goal.matchAll(/^ {3}(\d+)\. (.+)$/gm)].map(([, no, query]) => {
    const results = matches(query).map((p) => ({
      name: p.name, pack: p.pack, price: priceOf(p, app), mrp: null,
      in_stock: !(app === OUT_OF_STOCK.app && p.name === OUT_OF_STOCK.name),
    }));
    return { item_no: Number(no), query, found: results.length > 0, results };
  });
  return { error: 'none', delivery_address: addressOf(app), items, fees_seen: { ...FEES[app] } };
}

// ---------- cart fill ----------
function fill(app, goal) {
  const lines = [];
  const missing = [];
  for (const [, name, pack, qty] of goal.matchAll(/^ {3}\d+\. "(.+)"(?: \((.+)\))? — quantity (\d+)$/gm)) {
    const p = CATALOGUE.find((x) => x.name === name && x.pack === pack);
    if (p) lines.push({ name, pack, qty: Number(qty), price: priceOf(p, app) });
    else missing.push(name);
  }
  const had = IN_CART[app] || [];
  if (!/remove all of them/i.test(goal)) lines.push(...had.map((l) => ({ ...l })));
  const f = FEES[app];
  const itemTotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const delivery = itemTotal && itemTotal < f.free_delivery_above ? f.delivery_fee : 0;
  const small = itemTotal && itemTotal < f.small_cart_threshold ? f.small_cart_fee : 0;
  const handling = itemTotal ? f.handling_fee : 0;
  const surge = itemTotal && app === SURGE.app ? SURGE.amount : 0;
  return {
    error: 'none', delivery_address: addressOf(app), existing: had.map(({ name, qty }) => ({ name, qty })), lines, missing,
    item_total: itemTotal, delivery_fee: delivery, free_delivery_above: f.free_delivery_above,
    handling_fee: handling, small_cart_fee: small, other_fees: 0, surge_fee: surge,
    grand_total: itemTotal + delivery + small + handling + surge,
    order_placed: false, final_url: CART_URL[app],
  };
}

// ---------- the fake dependencies ----------
async function runAgent(body, { onEvent = () => {}, signal } = {}) {
  // Like the real client, also stop when the surrounding job is cancelled.
  const signals = [signal, currentScope()?.controller.signal].filter(Boolean);
  const stop = signals.length ? AbortSignal.any(signals) : undefined;
  const app = body.profile_id.replace('demo-', '');
  const isFill = !!body.output_schema?.properties?.order_placed;
  const run_id = `demo-${isFill ? 'fill' : 'search'}-${app}`;
  const steps = isFill
    ? ['Opening the cart', 'Adding your items', 'Reading the bill']
    : ['Opening the app', 'Searching your items', 'Reading prices'];
  for (const purpose of steps) {
    await delay(runMs / steps.length, undefined, { signal: stop });
    onEvent({ type: 'PROGRESS', run_id, purpose });
  }
  const result = (isFill ? fill : search)(app, body.goal);
  // About what a real price check takes, so the cost shown in the demo is not flattering.
  return { run_id, status: 'COMPLETED', result, error: null, streaming_url: null, steps: isFill ? steps.length : 20 };
}

export const demoAccounts = () => Object.fromEntries(APPS.map((a) => [a, { connectedAt: Date.UTC(2026, 0, 1), expired: false }]));

const files = new Map();

export const demoDeps = {
  runAgent,
  cancelRun: async () => {},
  ensureProfile: async (app) => `demo-${app}`,
  accountFor: (app) => demoAccounts()[app],
  markExpired: () => {},
  scanApp: async (ctx) => { ctx.signal?.throwIfAborted(); return []; },
  readJSON: (name, fallback) => structuredClone(files.get(name) ?? fallback),
  writeJSON: (name, value) => { files.set(name, structuredClone(value)); },
  // The real flow staggers apps by seconds; shrink that with the run delay.
  sleep: (ms) => delay((ms * runMs) / 8000),
};

// ---------- sample history ----------
const PAST = [
  [28, 'doodh 2 packet, bread 1, atta 5kg, chawal 5kg'],
  [21, 'doodh 2 packet, bread 1, anda 6, aloo 1kg'],
  [14, 'doodh 2 packet, bread 1, atta 5kg, chawal 5kg, chini 1kg'],
  [7, 'doodh 2 packet, bread 1, anda 6, pyaz 1kg'],
];

/** Past baskets for the demo, made by the real engine from the sample catalogue. Returns stored-job objects. */
export async function demoHistory(now = Date.now()) {
  const { jhola } = await import('./basket/jhola.js');
  const { parseList } = await import('./basket/parse.js');
  const { optimise } = await import('../public/lib/basket.js');
  const jobs = [];
  const wasMs = runMs;
  runMs = 0;
  seeding = true;
  try {
    for (const [daysAgo, text] of PAST) {
      const at = now - daysAgo * 86400e3;
      const items = parseList(text);
      const job = { id: `demo-past-${daysAgo}`, owner: 'owner', type: 'jhola', title: `Jhola: ${items.map((i) => i.name).join(', ')}`, input: { items, apps: APPS }, createdAt: at, finishedAt: at + 60e3, events: [], usage: { agentRuns: 0, agentSteps: 0, browserSeconds: 0, searches: 0, fetchedUrls: 0 } };
      const ctx = {
        job, log() {}, step() {}, usage: (k, n = 1) => { job.usage[k] = (job.usage[k] || 0) + n; }, update: (patch) => Object.assign(job, patch),
        askApproval: async (request) => {
          const { best } = optimise(request);
          const lines = best.lines.map((l) => ({ itemId: l.itemId, app: l.app, productName: l.offer.productName, packLabel: l.offer.packLabel, packs: l.packs }));
          job.approval = { ...request, answered: 'approved', askedAt: at, answeredAt: at };
          return { approved: true, data: { cart: 'replace', plan: { apps: best.apps, total: best.total, lines } } };
        },
      };
      job.result = await jhola(ctx, job.input, demoDeps);
      job.status = job.result.status;
      // Sample answers, so the demo's savings have something to count.
      job.orders = Object.fromEntries((job.result.carts || []).map((c) => [c.app, { answer: 'yes', planned: c.planned ?? null, paid: null, at: job.finishedAt }]));
      jobs.push(job);
    }
  } finally {
    runMs = wasMs;
    seeding = false;
    files.clear();
  }
  return jobs;
}
