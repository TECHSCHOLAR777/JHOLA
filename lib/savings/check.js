// Turns a reader's proposal into a rule, or says why not. No model here.
// The page and the proposal are data: trust comes from the fetched address alone,
// and anything on the page that the proposal leaves out refuses the offer.
import { createHash } from 'node:crypto';

export const BANK_HOSTS = {
  sbi: ['sbi.bank.in', 'sbicard.com', 'onlinesbi.sbi'],
  hdfc: ['hdfc.bank.in', 'hdfcbank.com'],
  icici: ['icici.bank.in', 'icicibank.com'],
  axis: ['axis.bank.in', 'axisbank.com'],
  kotak: ['kotak.bank.in', 'kotak.com'],
  idfc: ['idfcfirst.bank.in', 'idfcfirstbank.com'],
  'bank of baroda': ['bankofbaroda.bank.in', 'bankofbaroda.in', 'bobcard.co.in'],
  pnb: ['pnb.bank.in', 'pnbindia.in'],
  dbs: ['dbs.bank.in', 'dbs.com'],
  federal: ['federal.bank.in', 'federalbank.co.in'],
  iob: ['iob.bank.in', 'iob.in'],
  yes: ['yes.bank.in', 'yesbank.in'],
  rbl: ['rbl.bank.in', 'rblbank.com'],
  indusind: ['indusind.bank.in', 'indusind.com'],
  au: ['au.bank.in', 'aubank.in'],
  'standard chartered': ['sc.bank.in', 'sc.com'],
  hsbc: ['hsbc.bank.in', 'hsbc.co.in'],
  canara: ['canarabank.bank.in', 'canarabank.com'],
  'union bank': ['unionbankofindia.bank.in', 'unionbankofindia.co.in'],
  'bank of india': ['bankofindia.bank.in', 'bankofindia.co.in'],
  'indian bank': ['indianbank.bank.in', 'indianbank.in'],
};
export const SHOP_HOSTS = ['blinkit.com', 'zepto.com', 'zeptonow.com', 'swiggy.com'];

export const BANK_NAMES = {
  sbi: /\bsbi\b|state bank/, hdfc: /hdfc/, icici: /icici/, axis: /\baxis\b/, kotak: /kotak/, idfc: /idfc/,
  'bank of baroda': /bank of baroda|\bbob\b|bobcard/, pnb: /\bpnb\b|punjab national/, dbs: /\bdbs\b/, federal: /federal/,
  iob: /\biob\b|indian overseas/, yes: /yes bank/, rbl: /\brbl\b/, indusind: /indusind/, au: /\bau (small|bank)/,
  'standard chartered': /standard chartered/, hsbc: /hsbc/, canara: /canara/, 'union bank': /union bank/,
  'bank of india': /bank of india/, 'indian bank': /indian bank/,
};
export const APP_WORDS = { blinkit: /blinkit/, zepto: /zepto/, instamart: /instamart/ };
// Shops we do not buy from. A quote that speaks of one too may carry its numbers.
export const OTHER_SHOPS = /zomato|big ?basket|jio ?mart|flipkart|amazon|myntra|dmart|swiggy(?! (instamart|blck|hdfc))/;
export const NETWORKS = { visa: /\bvisa\b/, mastercard: /master ?card/, rupay: /ru ?pay/, amex: /amex|american express/, diners: /diners/ };
export const TIERS = ['infinite', 'signature', 'platinum', 'world', 'gold', 'classic', 'global', 'select', 'titanium', 'privilege'];
const PRODUCTS = /\b(swiggy|neo|celesta|imperio|digismart|myzone|flipkart|amazon|millennia|regalia|coral|sapphiro|rubyx|ace|tata neu)\b[^.]{0,30}?\bcard/;
export const KINDS = {
  coins: /\bcoins?\b|bullion/, gift_cards: /gift ?(cards?|vouchers?)/, milk: /\bmilk/, tobacco: /tobacco|cigarette|paan/,
  baby_needs: /baby (care|needs|food|products)/, infant_food: /infant/, ghee: /\bghee/, butter: /\bbutter/,
  probiotic: /probiotic/, edible_oil: /edible oil|cooking oil/,
};
export const DAYS = { sun: /\bsunday/, mon: /\bmonday/, tue: /\btuesday/, wed: /\bwednesday/, thu: /\bthursday/, fri: /\bfriday/, sat: /\bsaturday/ };
const COUNT_WORDS = { 1: 'once|one|1', 2: 'twice|two|2', 3: 'thrice|three|3', 4: 'four|4', 5: 'five|5', 6: 'six|6', 10: 'ten|10' };
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const QUOTE_LIMIT = 600;
const NEAR = 1500;

/** One spelling for comparing: no markdown marks, ₹ for rupees, single spaces, lower case. */
export const norm = (text) => String(text ?? '')
  .replace(/\\([^\w\s])/g, '$1')
  .replace(/[*_`#|>]+/g, ' ')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .toLowerCase()
  .replace(/(\brs\b\.?|\binr\b|`)\s*(?=\d)/g, '₹')
  .replace(/\s+/g, ' ')
  .trim();

export const moneyIn = (text) => [...text.matchAll(/(?:₹\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*)\s*\/-)/g)]
  .map((m) => ({ value: Number((m[1] ?? m[2]).replace(/,/g, '')), at: m.index, end: m.index + m[0].length }));
const percentsIn = (text) => [...new Set([...text.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|per ?cent)/g)].map((m) => Number(m[1])))];

export const isCap = (t, m) => /(up ?to|upto|max(imum|\.)?[^\d%₹]{0,40}|capped (at|to)|not exceeding)\s*:?\s*$/.test(t.slice(0, m.at))
  || /^\s*(\(?max)/.test(t.slice(m.end));
export const isMin = (t, m) => /(min(imum|\.)?[^\d%₹]{0,40}|above|over|exceeding|(order|transaction|purchase|spend|cart)s?( value)? (of|worth))\s*:?\s*$/.test(t.slice(0, m.at))
  || /^\s*(\+|(and|or|&) (above|more))/.test(t.slice(m.end));

/**
 * The stretch of page that speaks about the text at `at`: back to the shop named last before it,
 * on to the next other shop. Conditions found here may not be left out of an answer.
 */
export function section(page, at, length) {
  const marks = Object.entries(APP_WORDS).flatMap(([app, re]) => [...page.matchAll(new RegExp(re, 'g'))].map((m) => ({ app, at: m.index })));
  marks.sort((a, b) => a.at - b.at);
  const quoted = named(APP_WORDS, page.slice(at, at + length));
  const before = marks.filter((m) => m.at < at).at(-1);
  const app = quoted[0] ?? before?.app;
  const start = before && before.app === app ? before.at : Math.max(0, at - NEAR);
  const next = marks.find((m) => m.at >= at + length && m.app !== app);
  // A shop named only above the quote owns it if no other amount or percent stands between them.
  const theirs = before && at - before.at < 300 && !moneyIn(page.slice(before.at, at)).length && !percentsIn(page.slice(before.at, at)).length;
  return { app, apps: quoted.length ? quoted : theirs ? [app] : before ? [] : named(APP_WORDS, page), text: page.slice(Math.max(start, at - NEAR), Math.min(next?.at ?? Infinity, at + length + NEAR)) };
}

/** Every calendar date in the text, as YYYY-MM-DD. */
export function datesIn(text) {
  const out = [];
  const add = (d, mon, y) => {
    const year = y < 100 ? 2000 + y : y;
    const iso = `${year}-${String(mon).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (validDate(iso)) out.push(iso);
  };
  const month = (word) => MONTHS.indexOf(word.slice(0, 3)) + 1;
  const mon = `(${MONTHS.join('|')})[a-z]*`;
  for (const m of text.matchAll(new RegExp(`(\\d{1,2})\\s*(?:st|nd|rd|th)?[\\s-]*(?:of )?${mon}[\\s,'-]*(\\d{4}|\\d{2})\\b`, 'g'))) add(+m[1], month(m[2]), +m[3]);
  for (const m of text.matchAll(new RegExp(`\\b${mon}\\s*(\\d{1,2})(?:st|nd|rd|th)?[\\s,']+(\\d{4})`, 'g'))) add(+m[2], month(m[1]), +m[3]);
  for (const m of text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g)) add(+m[1], +m[2], +m[3]);
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(+m[3], +m[2], +m[1]);
  return out;
}
function validDate(iso) {
  const at = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === iso;
}

export function hostOf(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password ? u.hostname : '';
  } catch { return ''; }
}
const under = (host, domain) => host === domain || host.endsWith(`.${domain}`);
export const bankOfHost = (host) => Object.keys(BANK_HOSTS).find((bank) => BANK_HOSTS[bank].some((d) => under(host, d)));
export const isShopHost = (host) => SHOP_HOSTS.some((d) => under(host, d));

const named = (table, text) => Object.keys(table).filter((key) => table[key].test(text));
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const list = (x) => (x == null || x === '' ? [] : [x].flat().map((v) => String(v).toLowerCase().trim()).filter(Boolean));

export function checkRule(proposed, { url, pageText, now = Date.now() } = {}) {
  const no = (refused) => ({ refused });
  if (!proposed || typeof proposed !== 'object') return no('not a proposal');
  if (list(proposed.unsaid).length) return no('has a condition we cannot say');

  const page = norm(pageText);
  const quote = norm(proposed.quote);
  if (!quote || quote.length > QUOTE_LIMIT) return no('quote missing or too long');
  const at = page.indexOf(quote);
  if (at < 0) return no('quote is not on the page');
  const { apps, text: near } = section(page, at, quote.length);
  const head = page.slice(0, 400);

  const app = String(proposed.app ?? '').toLowerCase();
  if (!Object.hasOwn(APP_WORDS, app)) return no('unknown app');
  if (OTHER_SHOPS.test(quote)) return no('the quote speaks of another shop too');
  if (!same(apps, [app])) return no('the app is not clear from the text');

  // Amounts: one of percent or flat, every figure in the quote, every figure of the quote used.
  const num = (key) => (proposed[key] == null || proposed[key] === 0 || proposed[key] === '' ? undefined : Number(proposed[key]));
  const [percent, flat, cap, min, monthlyCap] = ['percent', 'flat', 'cap', 'min', 'monthlyCap'].map(num);
  if ((percent === undefined) === (flat === undefined)) return no('needs one of percent or flat');
  const inRange = (v, hi) => v === undefined || (Number.isFinite(v) && v > 0 && v <= hi);
  if (!inRange(percent, 80) || !inRange(flat, 5000) || !inRange(cap, 10000) || !inRange(min, 100000) || !inRange(monthlyCap, 100000)) return no('amount out of range');
  const money = moneyIn(quote);
  if (percent !== undefined && !same(percentsIn(quote), [percent])) return no('the percent is not the one in the quote');
  if (percent === undefined && percentsIn(quote).length) return no('the quote has a percent that was not read');
  const roles = { flat: (m) => !isMin(quote, m), cap: (m) => isCap(quote, m), min: (m) => isMin(quote, m), monthlyCap: (m) => /^[^.]{0,20}month/.test(quote.slice(m.end)) };
  for (const [key, value] of Object.entries({ flat, cap, min, monthlyCap })) {
    if (value !== undefined && !money.some((m) => m.value === value && roles[key](m))) return no(`${key === 'min' ? 'minimum' : key} ${value} is not in the quote as that`);
  }
  const unread = money.find((m) => ![flat, cap, min, monthlyCap].includes(m.value));
  if (unread) return no(`₹${unread.value} in the quote was left unread`);
  if (min === undefined && /min(imum|\.)? [^.%]{0,30}₹|₹[\d,]+ (and|or|&) above|(orders?|transactions?) (above|over) ₹/.test(near)) return no('a minimum near the quote was left out');
  if (cap === undefined && percent !== undefined && /max(imum|\.)? (discount|cashback)|up ?to ₹|capped at/.test(near)) return no('a cap near the quote was left out');
  if (/buy \d+ get|reward points|free delivery|\bemi (offer|transaction)s? only/.test(quote)) return no('has a condition we cannot say');
  const later = proposed.later === true;
  if (/cash ?back/.test(quote) && !later) return no('cashback was read as money off now');

  // Who: the bank of the page wins; card words on the page may not be left out.
  const host = hostOf(url);
  const hostBank = bankOfHost(host);
  const bank = list(proposed.bank)[0];
  if (bank && !BANK_NAMES[bank]) return no('unknown bank');
  if (hostBank && bank !== hostBank) return no('bank differs from the bank whose page this is');
  // A shop page lists many banks, so the quote must name this one. Other hosts never reach a total.
  if (!hostBank && bank && !BANK_NAMES[bank].test(isShopHost(host) ? quote : page)) return no('bank is not in the quote');
  if (!bank && /\bbank\b/.test(near)) return no('a bank near the quote was left out');

  const type = list(proposed.type)[0];
  if (type && !['debit', 'credit'].includes(type)) return no('unknown card kind');
  const types = named({ debit: /\bdebit\b/, credit: /\bcredit ?card|\bcredit\b/ }, page);
  if (type && !types.includes(type)) return no('card kind is not on the page');
  const quoteTypes = named({ debit: /\bdebit\b/, credit: /\bcredit\b/ }, quote);
  if (type && quoteTypes.length && !quoteTypes.includes(type)) return no('card kind differs from the quote');
  if (!type && types.length === 1) return no('card kind was left out');
  if (!type && types.length === 2 && !/(credit (and|&|or|\/) ?debit|debit (and|&|or|\/) ?credit)/.test(page)) return no('card kind is not clear');

  const network = list(proposed.network);
  if (network.some((n) => !NETWORKS[n])) return no('unknown network');
  const networks = named(NETWORKS, page);
  if (!network.length && networks.length) return no('card network was left out');
  if (network.length && !network.every((n) => (networks.length === 1 ? networks : named(NETWORKS, `${head} ${quote}`)).includes(n))) return no('card network is not clear');

  const tier = list(proposed.tier);
  const product = list(proposed.product)[0];
  if (tier.some((t) => !new RegExp(`\\b${t.replace(/[^a-z ]/g, '')}\\b`).test(page))) return no('card tier is not on the page');
  if (!tier.length && !product && TIERS.some((t) => new RegExp(`\\b${t}\\b[^.]{0,30}card|card[^.]{0,30}\\b${t}\\b`).test(near))) return no('card tier was left out');
  if (product && !page.includes(product)) return no('card product is not on the page');
  if (!product && PRODUCTS.test(near)) return no('card product was left out');

  // When.
  const days = list(proposed.days);
  const said = named(DAYS, near);
  if (/\bweekends?\b/.test(near)) said.push(...['sat', 'sun'].filter((d) => !said.includes(d)));
  if (!same(said, days)) return no('the days of the week do not match the text');
  const today = new Date(now + 330 * 60e3).toISOString().slice(0, 10);
  const { from, until } = proposed;
  const dates = datesIn(page);
  for (const date of [from, until]) {
    if (date && (!validDate(date) || !dates.includes(date))) return no('date is not on the page');
  }
  if (until && until < today) return no('expired');
  // An end date further off on the page may be a neighbour's.
  const nearDates = datesIn(near);
  if (until && nearDates.length && !nearDates.includes(until)) return no('the end date belongs to other text');
  if (!until) {
    const ends = datesIn([...page.matchAll(/(valid|offer period|till|until|ends? on|expir)[^.]{0,60}/g)].map((m) => m[0]).join(' . '));
    if (ends.length) return no(ends.every((d) => d < today) ? 'expired' : 'the end date was left out');
  }

  // How often, what does not count, and words that change who may use it.
  const usesMax = num('usesMax') ?? 1;
  const usesPer = proposed.usesPer || 'offer';
  if (!Number.isInteger(usesMax) || usesMax < 1 || usesMax > 30 || !['day', 'week', 'month', 'offer'].includes(usesPer)) return no('use limit out of range');
  if (usesMax > 1 && !new RegExp(`\\b(${COUNT_WORDS[usesMax] ?? usesMax})\\b[^.₹%]{0,30}?(times?|transactions?|orders?|per|a|in|every)\\b|\\b(twice|thrice)\\b`).test(near)) return no('use count is not in the text');
  if (usesMax > 1 && usesPer !== 'offer' && !new RegExp(`\\b${usesPer}`).test(near)) return no('use period is not in the text');
  const firstOrder = proposed.firstOrder === true;
  if (firstOrder !== /first[ -](ever )?(time )?([a-z-]+ )?(order|transaction|purchase)|new (user|customer)s? only/.test(near)) return no('first order condition does not match the text');
  const code = String(proposed.code ?? '').trim();
  if (code && !(/^[\w-]{3,30}$/.test(code) && page.includes(code.toLowerCase()))) return no('code is not on the page');
  if (!code && /(use|apply|enter|with) (the )?(coupon|promo|offer)? ?code\b|(coupon|promo) code\s*[:-]/.test(near)) return no('a code was left out');

  const except = list(proposed.except);
  if (except.some((kind) => !KINDS[kind])) return no('except has an unknown kind of goods');
  const excluded = [...near.matchAll(/(not (valid|applicable)( on)?|exclud\w*|except)[^.]{0,200}/g)].map((m) => m[0]).join(' ');
  const left = named(KINDS, excluded).filter((kind) => !except.includes(kind));
  if (left.length) return no(`excluded goods were left out of except: ${left.join(', ')}`);

  const paise = (rupees) => Math.round(rupees * 100);
  const goods = except.length ? 'counted' : 'goods';
  const when = [];
  if (min !== undefined) when.push([goods, new RegExp(`(above|over|exceeding) ₹${min.toLocaleString('en-IN')}\\b`).test(quote) ? '>' : '>=', paise(min)]);
  if (bank) when.push(['bank', '=', bank]);
  if (network.length) when.push(network.length === 1 ? ['network', '=', network[0]] : ['network', 'in', network]);
  if (type) when.push(['type', '=', type]);
  if (tier.length) when.push(['tier', 'in', tier]);
  if (product) when.push(['product', '=', product]);
  if (days.length) when.push(['weekday', 'in', days]);
  if (firstOrder) when.push(['firstOrder', '=', true]);
  if (/not[^.]{0,20}(through|via) upi|(through|via) upi[^.]{0,30}not/.test(near)) when.push(['payBy', '=', 'card']);
  if (/(only on|valid on|via) (the )?([a-z]+ )?(mobile )?app\b[^.]{0,10}only|app[- ]only/.test(near)) when.push(['channel', '=', 'app']);

  const amount = percent === undefined ? { flat: paise(flat) } : { percent, of: goods, ...(cap !== undefined && { cap: paise(cap) }) };
  const id = `${app}-${createHash('sha256').update(JSON.stringify([host, quote, amount, when])).digest('hex').slice(0, 10)}`;
  return {
    rule: {
      id, app, label: String(proposed.quote).slice(0, 80), effect: 'subtract', amount, when,
      slot: later ? 'cashback' : code ? 'code' : 'card', stacks: false, paid: later ? 'later' : 'now',
      uses: { per: usesPer, max: usesMax },
      ...(monthlyCap !== undefined && { budget: { per: 'month', max: paise(monthlyCap) } }),
      ...(except.length && { except }),
      ...(code && { code }),
      ...(from && { from }),
      ...(until && { until }),
      ...(/up ?to \d+(\.\d+)? ?%/.test(quote) && { most: true }),
      quote: String(proposed.quote), source: url, seenAt: today,
      trust: hostBank || isShopHost(host) ? 'official' : 'reported',
    },
  };
}
