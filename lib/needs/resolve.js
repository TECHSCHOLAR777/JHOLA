// How sure are we of each item, and what to ask. Pure: no files, network, clock or model.
// Spec: docs/design/understanding.md and the "Data" part of docs/design/flow.md.
import { NEEDS, HARD_LINES, BRAND_FACTS, KNOWN, BRAND_CHOICES, BRAND_NAMES, CATEGORIES, UNNAMED_MEDICINE } from './catalog.js';

// Starting values from the design; test/fixtures/typos.js decides them. `unsure` went from
// 0.6 to 0.65: at 0.6 only unrelated words matched (anar: eggs), real slips start at 0.67.
export const THRESHOLDS = { likely: 0.75, likelyLength: 4, lead: 0.15, unsure: 0.65 };
const MOST_COUNT = 20;
const MOST_OTHER = 20000;

const lower = (s) => String(s ?? '').toLowerCase().trim().replace(/\s+/g, ' ');

// One spelling for words that sound the same: dhoodh = doodh = dudh.
// Deliberately narrow: whatever this merges is accepted without asking.
const word = (w) => {
  const s = w.replace(/dh/g, 'd').replace(/w/g, 'v').replace(/aa+/g, 'a').replace(/ee+/g, 'i').replace(/oo+/g, 'u').replace(/oes$/, 'o');
  return s.length > 3 && s.endsWith('s') && !s.endsWith('ss') ? s.slice(0, -1) : s;
};
const tokens = (phrase) => lower(phrase).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).map(word);
export const simplify = (phrase) => tokens(phrase).join('');

// Edits between two strings; two swapped letters count as one.
function edits(a, b) {
  let two = [];
  let one = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
    }
    two = one;
    one = row;
  }
  return one[b.length];
}
export const closeness = (a, b) => (a || b ? 1 - edits(a, b) / Math.max(a.length, b.length) : 0);

const BY_ID = new Map(NEEDS.map((n) => [n.id, n]));
const INDEX = NEEDS.map((need) => ({
  need,
  spellings: [...new Set(Object.values(need.names).flat().map(simplify))],
  phrases: Object.values(need.names).flat().map(tokens),
  options: (need.detail?.options ?? []).flatMap((o) => o.words.map((w) => ({ id: o.id, words: tokens(w) })))
    .sort((a, b) => b.words.length - a.words.length),
}));
const BRANDED = Object.entries(BRAND_FACTS).map(([k, v]) => [simplify(k), v]);
const HARD = HARD_LINES.map((g) => ({ ...g, keys: g.words.map(tokens) }));

// A known name also reads with its need's own word after it: "parle g biscuit".
const KNOWN_NAMES = new Map(KNOWN.flatMap((k) => {
  const own = INDEX.find((e) => e.need.id === k.need)?.spellings ?? [];
  return ['', ...own].map((s) => [simplify(k.name) + s, k]);
}));
const CHOICES = new Map(Object.entries(BRAND_CHOICES).map(([k, v]) => [simplify(k), v]));

// The words of the name without the brand, unless nothing else is left.
const without = (words, brand) => {
  const at = brand.length && words.length > brand.length ? indexOfRun(words, brand) : -1;
  return at < 0 ? words : [...words.slice(0, at), ...words.slice(at + brand.length)];
};

// One shared word of a longer phrase is no reason to suggest: unless the whole is
// very close, every typed word has to resemble the word in the same place.
function phraseCloseness(typed, entry) {
  const text = typed.join('');
  let best = 0;
  entry.phrases.forEach((phrase) => {
    const s = phrase.join('');
    // Lengths alone cap the closeness; skip the spellings that cannot reach the bar.
    if (Math.min(s.length, text.length) < THRESHOLDS.unsure * Math.max(s.length, text.length)) return;
    const score = closeness(text, s);
    const wordByWord = phrase.length === typed.length && typed.every((w, i) => closeness(w, phrase[i]) >= THRESHOLDS.unsure);
    if (score > best && (score >= THRESHOLDS.likely || wordByWord)) best = score;
  });
  return best;
}

const indexOfRun = (list, run) => list.findIndex((_, i) => run.every((w, j) => list[i + j] === w));

// The name as this need would read it: its type words and the brand taken out.
function readAs(entry, words, brand) {
  let rest = words;
  let type = null;
  for (const o of entry.options) {
    const at = indexOfRun(rest, o.words);
    if (at < 0 || rest.length === o.words.length) continue;
    type = o.id;
    rest = [...rest.slice(0, at), ...rest.slice(at + o.words.length)];
    break;
  }
  return { words: without(rest, brand), type };
}

/**
 * How sure are we what this name means?
 * { sure, need, type, candidates: [{ need, score, type }] }; `need` is set only when sure.
 */
export function scoreName(name, brand = null) {
  const words = tokens(name);
  const whole = words.join('');
  const sureOf = (need, type = null) => ({ sure: 'sure', need, type, candidates: [{ need, score: 1, type }] });
  const branded = BRANDED.find(([k]) => k === whole)?.[1];
  if (branded) return sureOf(branded.need, branded.spec.type);
  const exact = INDEX.find((e) => e.spellings.includes(whole));
  if (exact) return sureOf(exact.need.id);

  const brandWords = tokens(brand ?? '');
  const known = KNOWN_NAMES.get(whole) ?? KNOWN_NAMES.get(without(words, brandWords).join(''));
  if (known) return { ...sureOf(known.need, known.type), known: true };
  const choices = CHOICES.get(whole);
  if (choices) return { sure: 'unsure', need: null, type: null, brandOnly: true, candidates: choices.map((c) => ({ ...c, score: 1 })) };
  const scored = [];
  for (const entry of INDEX) {
    const { words: rest, type } = readAs(entry, words, brandWords);
    const text = rest.join('');
    if (entry.spellings.includes(text)) {
      const fact = BRANDED.find(([k, v]) => v.need === entry.need.id && whole.includes(k))?.[1];
      return sureOf(entry.need.id, type ?? fact?.spec.type ?? null);
    }
    if (entry.need.suggest === false) continue;
    const score = phraseCloseness(rest, entry);
    if (score >= THRESHOLDS.unsure) scored.push({ need: entry.need.id, score, type, length: text.length });
  }
  scored.sort((a, b) => b.score - a.score); // stable: catalogue order breaks ties
  const [top, next] = scored;
  const candidates = scored.slice(0, 3).map(({ need, score, type }) => ({ need, score, type }));
  if (!top) return { sure: 'unknown', need: null, type: null, candidates };
  const likely = top.score >= THRESHOLDS.likely && top.length >= THRESHOLDS.likelyLength
    && top.score - (next?.score ?? 0) >= THRESHOLDS.lead - 1e-9;
  return { sure: likely ? 'likely' : 'unsure', need: null, type: null, candidates: likely ? candidates.slice(0, 1) : candidates };
}

// The hard-line group a name belongs to. A near miss counts too: asking is the safe side.
function hardGroup(name) {
  const words = tokens(name);
  return HARD.find((g) => g.pattern?.test(lower(name)) || g.keys.some((k) => indexOfRun(words, k) >= 0
    || (k.length === 1 && k[0].length >= 6 && words.some((w) => closeness(w, k[0]) >= 0.8)))) ?? null;
}

// Brand and product names a slip can be measured against.
const TARGETS = [
  ...BRAND_NAMES.map((show) => ({ show, brand: lower(show), words: tokens(show) })),
  ...KNOWN.map((k) => ({ show: k.name, brand: null, words: tokens(k.name) })),
];
const REAL_NAMES = new Set([...TARGETS.map((t) => t.words.join('')), ...INDEX.flatMap((e) => e.spellings)]);

// "surf exel", "brittania marie": the part that nearly spells a brand, put right.
function brandSlip(name) {
  const typed = lower(name).split(' ');
  let best = null;
  for (const t of TARGETS) {
    const target = lower(t.show).replace(/[^a-z0-9]/g, '');
    if (target.length < 5) continue;
    for (let i = 0; i + t.words.length <= typed.length; i++) {
      const said = typed.slice(i, i + t.words.length).join(' ');
      if (REAL_NAMES.has(simplify(said))) continue;
      const part = said.replace(/[^a-z0-9]/g, '');
      const score = closeness(part, target);
      if (score < THRESHOLDS.likely || score <= (best?.score ?? 0)) continue;
      const fixed = [...typed.slice(0, i), lower(t.show), ...typed.slice(i + t.words.length)].join(' ');
      best = { score, show: t.show, brand: t.brand, fixed };
    }
  }
  return best;
}

// Things that are never part of one another's names, so two of them in a row are a list.
const PRODUCE = new Set(['potato', 'onion', 'tomato', 'garlic', 'ginger', 'coriander', 'mint', 'green_chilli', 'lemon', 'carrot', 'peas', 'cauliflower', 'cabbage', 'okra', 'brinjal', 'spinach', 'cucumber', 'sugar', 'salt']);
function looksLikeList(name) {
  const words = tokens(name);
  let found = 0;
  for (let i = 0; i < words.length; found++) {
    const n = [2, 1].find((k) => i + k <= words.length && INDEX.some((e) => PRODUCE.has(e.need.id) && e.spellings.includes(words.slice(i, i + k).join(''))));
    if (!n) return false;
    i += n;
  }
  return found > 1;
}

const SMALL_TALK = new Set(['kuch', 'koi', 'thoda', 'thodi', 'si', 'sa', 'bhi', 'some', 'any', 'fresh'].map(word));
// "thodi sabzi bhi" is only a kind of thing.
function categoryOf(name) {
  const said = lower(name).split(' ').filter((w) => !SMALL_TALK.has(word(w)));
  const found = said.length === 1 && CATEGORIES.find((c) => c.names.includes(said[0]));
  return found ? { word: said[0], needs: found.needs } : null;
}
const NO_NAME = new Set(UNNAMED_MEDICINE.flatMap(tokens));

// Could this be the name of a product, so that searching it as written makes sense?
function plausible(item) {
  const name = lower(item.name);
  return (name.match(/\p{L}/gu)?.length ?? 0) > 1
    && !/[<>{}[\]\\|;=]|https?:|www\./.test(name)
    && name.split(' ').length <= 6
    && !item.question?.includes('not sure this is something to buy')
    // A leftover amount means the line was not read.
    && !/\d\s*-\s*\d|\d\s*(kg|gm|g|ml|l|ltr|litre)\b/.test(name)
    && !(name.match(/(?<=^| )\d+(?= |$)/g) ?? []).some((n) => n > 30);
}

const MORE_THAN_ONE = 'Is this more than one item? Please write each one on its own line.';
// Reader questions that the hard-line and price questions below already ask.
const readerQuestion = (q) => String(q ?? '')
  .replace(/I read ₹\S+ as the price of the pack\. How many do you want\?/, '')
  .replace(/Please write the exact medicine name and strength, as printed on the strip\./, '')
  .trim();

const AMOUNTS = { g: [250, 500, 1000], ml: [500, 1000, 2000], pc: [1, 2, 4] };
// Spices and herbs are bought by the 50 g, paneer by the 100 g.
const priceChoices = ({ quantity, unit }) => {
  if (unit !== 'g' || quantity > 250) return AMOUNTS[unit];
  return quantity <= 100 ? [50, 100, 250] : [100, 250, 500];
};
// The normal pack of this need, or of its type where that differs.
const normalOf = (s) => {
  const need = BY_ID.get(s.need);
  return need && { ...need.normal, ...optionOf(need, s.spec.type)?.normal };
};
const amountLabel = (q, unit) => {
  if (unit === 'pc') return String(q);
  if (q >= 1000) return `${q / 1000} ${unit === 'g' ? 'kg' : 'L'}`;
  return `${q} ${unit}`;
};

const LEAVE = { id: 'skip', label: 'Leave it out', apply: (s) => { s.leftOut = true; } };
const nameOf = (id) => BY_ID.get(id).names.en[0];
const optionOf = (need, type) => need?.detail?.options.find((o) => o.id === type);

// Fill the type from what was said, then usual, then a safe default.
function fillDetail(s, usuals) {
  const need = BY_ID.get(s.need);
  if (!need?.detail || s.spec.type || s.hardLine) return;
  const usual = usuals.find((u) => u.need === need.id && optionOf(need, u.spec?.type));
  if (usual) { s.spec = { type: usual.spec.type }; s.from.type = 'usual'; }
  else if (need.detail.safe) { s.spec = { type: need.detail.safe }; s.from.type = 'default'; }
}

function setNeed(s, id, type, how, usuals) {
  s.need = id;
  s.from.name = how;
  s.nameOpen = false;
  if (type) { s.spec = { type }; s.from.type = 'said'; }
  fillDetail(s, usuals);
}

const typeChoices = (need, exact) => [
  ...need.detail.options.map((o) => ({ id: `${need.id}:${o.id}`, label: o.label, type: o.id })),
  ...(exact ? [] : [{ id: `${need.id}:any`, label: `Any ${need.names.en[0]}`, type: 'any' }]),
];

const searchWords = (s, label) => ({
  id: 'words',
  label,
  apply: (x) => { x.need = null; x.spec = {}; x.from = { name: 'answer' }; x.nameOpen = false; x.hardOpen = false; },
});

// The one question this item still needs, or null. Order: hard line, name, brand, amount, type.
function question(s, item, usuals) {
  if (s.leftOut) return null;
  const typed = item.name;
  const search = searchWords(s, `Search "${typed}"`);
  if (s.hardOpen && s.unnamed) return { about: 'exact', text: 'Which medicine? Please write its exact name and strength, as printed on the strip.', options: [LEAVE] };
  if (s.hardOpen) return { about: 'exact', text: [s.hardAsk, s.reader, `Is "${typed}" right?`].filter(Boolean).join(' '), options: [{ ...search, label: `Yes, search "${typed}"` }, LEAVE] };

  if (s.category) {
    const choices = s.category.needs.map((id) => ({ id: `cat:${id}`, label: nameOf(id), name: nameOf(id) }));
    return { about: 'name', text: `Which ${s.category.word}?`, options: [...choices, LEAVE] };
  }

  // What the reader was unsure of comes first: nothing is searched while it is open.
  if (s.reader) {
    if (s.reader.includes('more than one item')) return { about: 'exact', text: `${s.reader} Please write each one on its own line.`, options: [LEAVE] };
    const choices = typed.split(/\s(?:ya|or|athva)\s/);
    const answers = s.reader.includes('Which one') && choices.length > 1
      ? choices.map((name, i) => ({ id: `pick:${i}`, label: name, name }))
      : [{ id: 'ok', label: `Keep it: ${s.unit === 'pc' ? s.quantity : amountLabel(s.quantity, s.unit)} ${typed}`, apply: (x) => { x.reader = ''; } }];
    return { about: 'exact', text: s.reader, options: [...answers, LEAVE] };
  }
  if (s.listOpen) return { about: 'exact', text: MORE_THAN_ONE, options: [LEAVE] };

  if (s.nameOpen) {
    const { candidates } = s.score;
    if (s.slip) {
      return {
        about: 'name',
        text: `Did you mean ${s.slip.show}?`,
        options: [{ id: `fix:${simplify(s.slip.show)}`, label: `Yes, ${s.slip.show}`, name: s.slip.fixed, brand: s.slip.brand }, search, LEAVE],
      };
    }
    if (!candidates.length) return { about: 'name', text: `I do not know "${typed}". Search exactly these words?`, options: [search, LEAVE] };
    const pick = (c) => (x) => setNeed(x, c.need, c.type, 'answer', usuals);
    if (s.score.sure === 'likely') {
      const [c] = candidates;
      const need = BY_ID.get(c.need);
      const probe = { need: c.need, spec: c.type ? { type: c.type } : {}, from: {}, hardLine: false };
      fillDetail(probe, usuals);
      // Name and type in one tap when the type is still open.
      const yes = need.detail && !probe.spec.type
        ? typeChoices(need, item.exact).map((o) => ({ id: o.id, label: o.label, apply: (x) => { setNeed(x, c.need, null, 'answer', usuals); x.spec = { type: o.type }; x.from.type = 'answer'; } }))
        : [{ id: c.need, label: `Yes, ${nameOf(c.need)}`, apply: pick(c) }];
      return { about: 'name', text: `Did you mean ${nameOf(c.need)}?`, options: [...yes, search, LEAVE] };
    }
    const choices = candidates.map((c) => ({ id: c.need, label: nameOf(c.need), apply: pick(c) }));
    const text = s.score.brandOnly ? `Which ${typed} product?` : `What did you mean by "${typed}"?`;
    return { about: 'name', text, options: [...choices, search, LEAVE] };
  }

  if (s.brandClash) {
    return {
      about: 'exact',
      text: `You asked for ${item.brand} and also said not ${item.brand}. Which is right?`,
      options: [
        { id: 'brand:keep', label: `Buy ${item.brand}`, apply: (x) => { x.notBrand = x.notBrand.filter((b) => lower(b) !== lower(item.brand)); x.brandClash = false; } },
        { id: 'brand:other', label: 'Another brand', apply: (x) => { x.brand = null; x.brandClash = false; } },
        LEAVE,
      ],
    };
  }

  if (s.amountOpen) {
    const set = (quantity, unit) => (x) => { x.quantity = quantity; x.unit = unit; x.pricePoint = null; x.amountOpen = null; x.from.amount = 'answer'; };
    const normal = normalOf(s);
    const what = s.need ? nameOf(s.need) : typed;
    if (s.amountOpen === 'price') {
      const unit = normal?.unit ?? 'pc';
      const amounts = normal ? priceChoices(normal) : AMOUNTS.pc;
      return {
        about: 'amount',
        text: `₹${s.pricePoint} of ${what}. How much should I get?`,
        options: [...amounts.map((q) => ({ id: `qty:${q}${unit}`, label: amountLabel(q, unit), apply: set(q, unit) })), LEAVE],
      };
    }
    const one = normal ?? { quantity: 1, unit: 'pc' };
    return {
      about: 'amount',
      text: `That is a lot of ${what}: ${amountLabel(s.quantity, s.unit)}. Is that right?`,
      options: [
        { id: 'qty:keep', label: `Yes, ${amountLabel(s.quantity, s.unit)}`, apply: set(s.quantity, s.unit) },
        { id: 'qty:normal', label: `No, ${amountLabel(one.quantity, one.unit)}`, apply: set(one.quantity, one.unit) },
        LEAVE,
      ],
    };
  }

  const need = BY_ID.get(s.need);
  if (need?.detail && !s.spec.type) {
    return {
      about: 'detail',
      text: need.detail.ask,
      options: [...typeChoices(need, item.exact).map((o) => ({ id: o.id, label: o.label, apply: (x) => { x.spec = { type: o.type }; x.from.type = 'answer'; } })), LEAVE],
    };
  }
  return null;
}

// What the family asked not to buy: a need, a brand or a word in the name.
function isAvoided(s, item, avoid) {
  const words = tokens(item.name);
  return avoid.some((a) => {
    const key = tokens(a);
    if (!key.length) return false;
    return a === s.need || (s.need && BY_ID.get(s.need).names.en.some((n) => simplify(n) === key.join('')))
      || indexOfRun(words, key) >= 0 || simplify(s.brand ?? '') === key.join('');
  });
}

function start(item, { usuals, words }) {
  const hard = hardGroup(item.name);
  const score = hard ? { sure: 'sure', need: null, type: null, candidates: [] } : scoreName(item.name, item.brand);
  const s = {
    need: null, spec: {}, from: { name: 'said' }, score, hardLine: !!hard, hardOpen: !!hard, hardAsk: hard?.ask,
    nameOpen: false, leftOut: false, brand: item.brand ?? null, notBrand: [...(item.notBrand ?? [])],
    quantity: item.quantity, unit: item.unit, pricePoint: item.pricePoint ?? null, amountOpen: null,
    reader: readerQuestion(item.question),
  };
  s.brandClash = !!s.brand && s.notBrand.some((b) => lower(b) === lower(s.brand));
  if (hard) {
    const words = tokens(item.name);
    s.unnamed = hard.id === 'medicine' && words.every((w) => NO_NAME.has(w));
    return s;
  }
  s.category = categoryOf(item.name);
  if (s.category) { s.reader = ''; return s; }
  const remembered = Object.hasOwn(words, lower(item.name)) ? words[lower(item.name)] : undefined;
  if (score.sure === 'sure') {
    setNeed(s, score.need, score.type, 'said', usuals);
    // A known product never asks for its type.
    if (score.known && BY_ID.get(s.need)?.detail && !s.spec.type) { s.spec = { type: 'any' }; s.from.type = 'default'; }
  }
  else if (remembered === false) { s.from.name = 'answer'; s.asWritten = plausible(item); }
  else if (BY_ID.has(remembered)) setNeed(s, remembered, null, 'answer', usuals);
  else {
    const slip = score.brandOnly ? null : brandSlip(item.name);
    if (slip && slip.score > (score.candidates[0]?.score ?? 0)) { s.slip = slip; s.nameOpen = true; }
    else if (score.candidates.length || !plausible(item)) s.nameOpen = true;
    else if (looksLikeList(item.name)) s.listOpen = true;
    else s.asWritten = true;
  }
  return s;
}

// Amount rules apply once the need is known (they depend on its normal pack).
function checkAmount(s, item) {
  const normal = normalOf(s);
  if (s.from.amount === 'answer') return;
  if (s.pricePoint != null) { s.amountOpen = 'price'; return; }
  if (item.amountGiven === false && item.quantity === 1 && item.unit === 'pc') {
    s.quantity = normal?.quantity ?? 1;
    s.unit = normal?.unit ?? 'pc';
    s.from.amount = 'default';
    return;
  }
  s.from.amount = 'said';
  const most = s.unit === normal?.unit ? normal.most : s.unit === 'pc' ? normal?.mostPieces ?? MOST_COUNT : MOST_OTHER;
  s.amountOpen = s.quantity > most ? 'large' : null;
}

// `done` holds the answers already used, when one of them changed the name.
function resolveOne(item, opts, done = '') {
  const s = start(item, opts);
  const answer = Object.hasOwn(opts.answers, item.id) ? String(opts.answers[item.id]) : '';
  // Each later question's ids carry the earlier answers ("milk:toned+qty:keep"),
  // so one id per item holds the whole conversation.
  let ask = null;
  for (;;) {
    if (!s.nameOpen && !s.hardOpen) checkAmount(s, item);
    const avoided = isAvoided(s, item, opts.avoid);
    if (avoided) { s.leftOut = true; s.avoided = true; }
    const q = question(s, item, opts.usuals);
    if (!q) break;
    const hit = q.options.find((o) => answer === done + o.id || answer.startsWith(`${done}${o.id}+`));
    if (!hit) {
      ask = { about: q.about, text: q.text, options: q.options.map((o) => ({ id: done + o.id, label: o.label })) };
      break;
    }
    // A corrected or chosen name is read again from the start.
    if (hit.name) return resolveOne({ ...item, name: hit.name, brand: hit.brand ?? item.brand, question: null }, opts, `${done}${hit.id}+`);
    hit.apply(s);
    done += `${hit.id}+`;
  }
  const { question: _old, ...rest } = item;
  return {
    ...rest,
    ...(s.category && { name: s.category.word }),
    brand: s.brand, notBrand: s.notBrand, quantity: s.quantity, unit: s.unit, pricePoint: s.pricePoint,
    need: s.need, spec: s.spec, from: s.from, sure: s.score.sure, hardLine: s.hardLine, ask,
    ...(s.leftOut && { leftOut: true }),
    ...(s.asWritten && { asWritten: true, note: 'Searching these exact words' }),
    ...(s.avoided && { note: 'The family asked not to buy this, so I have left it out.' }),
  };
}

const sameThing = (i) => JSON.stringify([i.need ?? simplify(i.name), i.spec.type ?? null, lower(i.brand), i.notBrand.map(lower).sort(), i.unit, !!i.exact]);

export function resolve(items, { answers = {}, usuals = [], words = {}, avoid = [] } = {}) {
  const out = [];
  const seen = new Map();
  for (const item of items) {
    const next = resolveOne(item, { answers, usuals, words, avoid });
    const key = !next.ask && !next.leftOut ? sameThing(next) : null;
    const first = key && seen.get(key);
    if (first) {
      first.quantity += next.quantity;
      first.joined = [...(first.joined ?? []), next.id];
      continue;
    }
    if (key) seen.set(key, next);
    out.push(next);
  }
  return out;
}

export const isReady = (items) => items.every((i) => i.leftOut || !i.ask);

// Hard lines first, then name, amount, type. A brand clash ranks with the name.
const rank = (i) => (i.hardLine ? 0 : { name: 1, exact: 1, amount: 2, detail: 3 }[i.ask.about]);

export function openQuestions(items, max = 3) {
  return items.filter((i) => i.ask && !i.leftOut)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, max)
    .map((i) => ({ id: i.id, ...i.ask }));
}
