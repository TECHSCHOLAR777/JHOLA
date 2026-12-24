// Is this product the thing that was asked for? The only matcher. Pure.
// fit(item, productName, pack) → { kind: 'exact' | 'size_variant' | 'substitute' | 'wrong', why }
import { NEEDS, HARD_LINES } from './catalog.js';
import { scoreName } from './resolve.js';
import { parseItem } from '../basket/parse.js';

const single = (w) => (w.length > 3 && !w.endsWith('ss') ? w.replace(/oes$/, 'o').replace(/s$/, '') : w);
// Lower case, any script. The nukta is dropped so ताज़ा = ताजा; "650mg" becomes "650 mg".
export const tokens = (s) => String(s ?? '').normalize('NFD').replace(/\u093c/g, '').normalize('NFC').toLowerCase()
  .replace(/['’]/g, '').replace(/sugarfree/g, 'sugar free').replace(/vitamin\s*b[\s-]*(?=\d)/g, 'vitamin b').replace(/(\d)\s*(mg|mcg|iu)(?![a-z])/g, '$1 $2 ')
  .split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).map(single).filter((w, i, all) => w !== all[i - 1]);

const at = (list, run) => (run.length ? list.findIndex((_, i) => run.every((w, j) => list[i + j] === w)) : -1);
const has = (list, phrase) => at(list, tokens(phrase)) >= 0;
const without = (list, run) => { const i = at(list, run); return i < 0 ? list : [...list.slice(0, i), ...list.slice(i + run.length)]; };

const BY_ID = new Map(NEEDS.map((n) => [n.id, n]));
const namesOf = (need) => Object.values(need.names).flat().map(tokens);
// Every need name, longest first, so "milk powder" is read before "milk".
const PHRASES = NEEDS.flatMap((n) => namesOf(n).map((words) => ({ id: n.id, words }))).sort((a, b) => b.words.length - a.words.length);

function needsIn(words) {
  const found = [];
  const taken = new Set();
  for (const p of PHRASES) {
    for (let i = 0; i + p.words.length <= words.length; i++) {
      if (p.words.every((w, j) => words[i + j] === w && !taken.has(i + j))) {
        found.push({ id: p.id, at: i, end: i + p.words.length });
        p.words.forEach((_, j) => taken.add(i + j));
      }
    }
  }
  return found;
}

// Look-alikes the catalogue does not list yet; they belong in catalog.js.
const ALSO_REJECT = {
  milk: ['soy', 'soya', 'almond', 'oat', 'coconut', 'badam', 'kesar', 'rose', 'flavoured', 'flavored', 'flavour', 'kool', 'condensed', 'milkmaid', 'silk', 'cadbury', 'dairy milk', 'bikis', 'butter', 'lotion', 'face', 'body'],
  atta: ['maida', 'refined', 'rice', 'besan', 'gram', 'ragi', 'jowar', 'bajra', 'maize', 'corn', 'sooji'],
  butter: ['peanut', 'body', 'cocoa', 'almond'],
  salt: ['bath'],
  coriander: ['seed'],
};
// Words that turn a thing into another form of it: tomato ketchup is not tomato.
const FORMS = ['powder', 'paste', 'chip', 'juice', 'sauce', 'ketchup', 'pickle', 'soup', 'candy', 'syrup', 'shake', 'milkshake', 'soap', 'shampoo', 'biscuit', 'cookie', 'chocolate', 'flavoured', 'flavored'];
// Sure signs of another product, wherever they stand. Anything less sure is left to the unexplained-word rule.
// Only for catalogue needs, so a brand such as "kurkure" keeps its flavours.
const MADE_FROM = ['tikka', 'masala', 'curry', 'ready to', 'toy', 'joy', 'surprise', 'wick', 'batti'];
// Words that are normal for one need (or brand): they neither make it another thing nor leave it in doubt.
const NORMAL = {
  biscuits: ['chocolate', 'butter'], besan: ['chana', 'gram'], garlic: ['peeled'], chocolate: ['candy'], bournvita: ['chocolate', 'drink'], horlicks: ['chocolate', 'drink'],
  maggi: ['masala', 'noodles'], noodles: ['masala', 'sauce'], pasta: ['masala', 'sauce'], chips: ['masala'],
  namkeen: ['masala', 'mix'], muesli: ['mix', 'fruit'], papad: ['masala'], buttermilk: ['masala'], cola: ['drink', 'soft'], juice: ['drink'],
  coffee: ['powder', 'granules', 'instant'], cumin: ['powder'], eggs: ['tray'], bread: ['slices', 'loaf'], cheese: ['slices', 'cubes', 'block'],
  paneer: ['cubes', 'block'], banana: ['robusta', 'yelakki'], apple: ['royal', 'gala', 'shimla', 'kashmiri'], soap: ['bar'], rice: ['old', 'rozana', 'rozzana', 'feast', 'tibar', 'dubar', 'mogra'], potato: ['crop'],
  kurkure: ['masala', 'munch'], 'coca cola': ['soft', 'drink'],
  dal: ['yellow', 'split'], rajma: ['chitra', 'jammu', 'kashmiri', 'red'], poha: ['thick', 'thin'],
  mango: ['alphonso', 'hapus', 'ratnagiri', 'devgad', 'kesar', 'banganapalli', 'totapuri', 'langra', 'dasheri'],
  onion: ['red', 'nashik'], carrot: ['red', 'orange', 'ooty'], cucumber: ['green'], orange: ['nagpur', 'kinnow'], mushroom: ['button'],
};
NORMAL.banana.push('elaichi');
NORMAL.apple.push('green', 'washington', 'fuji');
// Bought fresh and whole. Here a word before the name is not a brand: it may say what was done to it.
const RAW = new Set(['potato', 'onion', 'tomato', 'garlic', 'ginger', 'coriander', 'mint', 'green_chilli', 'lemon', 'cauliflower', 'cabbage', 'okra', 'brinjal', 'bottle_gourd', 'spinach', 'peas', 'carrot', 'cucumber', 'capsicum', 'mushroom', 'banana', 'apple', 'orange', 'grapes', 'mango', 'papaya', 'watermelon', 'melon', 'pumpkin', 'radish', 'coconut', 'curry_leaves', 'beetroot', 'maize']);
const PROCESSED = ['frozen', 'fries', 'fried', 'dried', 'dry', 'dehydrated', 'roasted', 'canned', 'tinned', 'puree', 'pulp', 'pickled', 'flakes', 'ring', 'jam', 'starch'];
// What shops add to a name without changing what the thing is.
const PLAIN = new Set(('fresh pure premium select classic gold natural care original organic desi farm whole refined double filtered unpolished polished iodised vacuum evaporated '
  + 'crystal sulphurless chakki shudh homogenised pasteurised tetra uht malai cow buffalo super superior special authentic value rich strong light table daily everyday '
  + 'imported hybrid local new medium large small sliced family combo leaf seed pouch pack packet bottle jar box tin can bag carton sachet cup tub brick dozen '
  + 'big loose bunch squeezy approx kg g gm ml l ltr litre pc piece unit no n x of with and the for by in added preservative').split(' ').map(single));
const SIZE = /^\d+(g|gm|kg|ml|l|ltr|pc|pcs|n)?$/;
// "0% Maida" is a claim about what is not inside, not a second product.
const CLAIM = /(?:\b0\s*%|\bzero\b|\bno\b|\bwithout\b)\s+(?:added\s+)?(?:maida|preservatives?|colou?rs?)\b/gi;
// Brand lines whose packs often leave out what they are.
const BRAND_LINES = { 'amul gold': 'milk', 'amul taaza': 'milk', 'red label': 'tea', 'india gate': 'rice' };
// Never sold by the piece: "50 pcs" of ghee is wicks, not ghee.
// shortcut: a "Pack of 2" with no size is refused too; read the size from the name if apps do that.
const BY_MEASURE = new Set(['milk', 'ghee', 'oil', 'atta', 'rice', 'dal', 'sugar', 'salt']);
// Another need's name that may follow this one.
const GOES_WITH = { maggi: ['noodles'], bournvita: ['malt'], horlicks: ['malt'] };
// Types that packs rarely print, on top of each need's safe default.
const UNMARKED = new Set(['bath']);
const DIET = [['sugar', 'free'], ['no', 'added', 'sugar'], ['gluten', 'free'], ['lactose', 'free'], ['no', 'onion'], ['no', 'garlic'], ['no', 'salt'], ['no', 'egg'], ['no', 'maida']];
const FILLER = new Set(['fresh', 'pack', 'packet', 'pouch', 'the', 'and', 'with', 'of', 'for', 'new', 'premium', 'pure', 'original', 'classic', 'regular', 'mg', 'mcg', 'iu', 'tablet', 'capsule', 'strip']);
// A hard-line product carrying one of these is a different product unless it was asked for.
const VARIANTS = ['plus', 'forte', 'cold', 'flu', 'ds', 'sr', 'xr', 'er', 'mr', 'cv', 'suspension', 'syrup', 'drop', 'gel', 'ointment', 'injection', 'junior', 'kid', 'advance'];

const HARD = HARD_LINES.map((g) => ({ pattern: g.pattern, keys: g.words.map(tokens) }));
/** Medicine, baby food and the like: exact product or nothing. A client's "false" is not believed. */
export const isHard = (item) => !!item?.hardLine
  || HARD.some((g) => g.pattern?.test(String(item?.name ?? '').toLowerCase()) || g.keys.some((k) => at(tokens(item?.name), k) >= 0));

/** The catalogue need and type an item stands for, from the item itself or else from its name. */
export function needOf(item) {
  if (isHard(item)) return { need: null, type: null };
  const words = DIET.reduce(without, tokens(item.name));
  const read = item.need ? null : scoreName(words.join(' '), item.brand);
  const need = BY_ID.get(item.need || (read.sure === 'sure' ? read.need : null)) ?? null;
  const type = item.spec?.type ?? read?.type ?? null;
  return { need, type: need?.detail?.options.some((o) => o.id === type) ? type : null };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const step = (words) => words.join(' ').match(/\b(?:stage|step|size) (\w+)/)?.[1] ?? null;
const no = (why) => ({ kind: 'wrong', why });

export function fit(item, productName, pack = {}) {
  const full = tokens(productName);
  const shown = tokens(String(productName ?? '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(CLAIM, ' ')); // without local names in brackets
  if (!shown.some((w) => /\p{L}/u.test(w))) return no('I cannot tell what this is');

  const asked = tokens(item.name);
  const hard = isHard(item);
  const strict = hard || !!item.exact;
  let other = null; // the first reason this is only the closest thing
  const differs = (why) => { other ||= why; };

  const banned = (Array.isArray(item.notBrand) ? item.notBrand : []).find((b) => has(full, b));
  if (banned) return no(`You asked not to buy ${cap(String(banned))}`);
  const brand = tokens(item.brand);
  if (brand.length && !brand.every((w) => full.includes(w))) differs(`Not ${cap(String(item.brand))}`);

  for (const diet of DIET) {
    if (at(asked, diet) >= 0) { if (at(full, diet) < 0) return no(`Not marked ${diet.join(' ')}`); }
    else if (diet[1] === 'free' && at(full, diet) >= 0) differs(`${cap(diet.join(' '))} instead of regular`);
  }

  const { need, type } = needOf(item);
  const wanted = DIET.reduce(without, asked).filter((w) => !brand.includes(w) && !FILLER.has(w));
  let rest = wanted;

  if (hard) {
    if (step(asked) !== step(full) && step(asked)) return no('A different stage or size');
    const strengths = full.filter((w, i) => ['mg', 'mcg'].includes(full[i + 1]));
    if (asked.some((w) => /^\d+$/.test(w) && !full.includes(w)) || (asked.some((w) => /^\d+$/.test(w)) && strengths.some((s) => !asked.includes(s)))) return no('A different strength');
    if (VARIANTS.some((v) => full.includes(v) && !asked.includes(v))) return no('A different version');
    if (asked.some((w) => !FILLER.has(w) && !full.includes(w))) return no('A different product');
    rest = [];
  } else {
    const options = need?.detail?.options ?? [];
    const own = need ? namesOf(need) : [];
    const exempt = new Set([...asked, ...own.flat(), ...options.flatMap((o) => o.words.flatMap(tokens)), ...(NORMAL[need?.id] ?? [])]);
    const reject = need ? [...need.reject, ...(ALSO_REJECT[need.id] ?? [])] : [];
    const lookalike = [...reject, ...FORMS, ...(need ? MADE_FROM : []), ...(RAW.has(need?.id) ? PROCESSED : [])].map(tokens).find((r) => at(shown, r) >= 0 && !r.some((w) => asked.includes(w) || own.some((n) => n.includes(w))) && !(r.length === 1 && exempt.has(r[0])));
    if (lookalike) return no(`This is ${lookalike.join(' ')}, not ${item.name}`);

    if (need) {
      if (BY_MEASURE.has(need.id) && !pack.unknown && pack.unit === 'pc' && pack.size > 1) return no(`${cap(need.names.en[0])} is not sold by the piece`);
      const found = needsIn(full);
      const goes = GOES_WITH[need.id] ?? [];
      const mine = found.find((f) => f.id === need.id) ?? found.find((f) => goes.includes(f.id));
      const line = !found.length && Object.entries(BRAND_LINES).some(([name, id]) => id === need.id && has(shown, name));
      if (!mine && !line) return no(`This is not ${need.names.en[0]}`);
      // "milk bread", "potato chips": a second thing named after ours is what the product really is.
      const head = needsIn(shown);
      const first = head.find((f) => f.id === need.id || goes.includes(f.id));
      const after = first && head.find((f) => f.at > first.at && f.id !== need.id && !goes.includes(f.id) && !exempt.has(shown[f.at]));
      if (after) return no(`This is ${BY_ID.get(after.id).names.en[0]}, not ${need.names.en[0]}`);
      // "garlic butter": another thing named before ours is a flavour, or something else altogether.
      const before = first && head.find((f) => f.at < first.at && f.id !== need.id && !goes.includes(f.id) && !exempt.has(shown[f.at]));
      if (before) differs(`It says ${BY_ID.get(before.id).names.en[0]} too`);
      rest = [...own, ...options.flatMap((o) => o.words.map(tokens))].sort((a, b) => b.length - a.length).reduce(without, wanted);

      // Nobody asked for a colour of egg: the catalogue's default must not turn brown eggs into a swap.
      const option = need.id === 'eggs' && item.from?.type === 'default' ? null : options.find((o) => o.id === type);
      if (option && !option.words.some((w) => has(full, w))) {
        const got = options.find((o) => o.words.some((w) => has(full, w)));
        if (got) differs(`${cap(got.label.toLowerCase())} instead of ${option.label.toLowerCase()}`);
        else if (type !== need.detail.safe && !UNMARKED.has(type)) differs(`Does not say ${option.label.toLowerCase()}`);
      }
    }
    const lacking = rest.filter((w) => !full.includes(w));
    if (lacking.length) {
      // With no catalogue need, at least half the words must be there to call it close.
      if (!need && !(brand.length && brand.every((w) => full.includes(w))) && lacking.length * 2 > rest.length) return no(`This is not ${item.name}`);
      differs(`Does not say ${lacking.join(' ')}`);
    }
    if (!need && !rest.length && !brand.length) return no('I cannot tell what this is');

    // The last noun says what a thing is. A word nobody can explain after ours means we do not know.
    let from = 0;
    if (need) {
      const line = Object.keys(BRAND_LINES).find((n) => BRAND_LINES[n] === need.id && has(shown, n));
      const first = needsIn(shown).find((f) => f.id === need.id || (GOES_WITH[need.id] ?? []).includes(f.id));
      from = first ? first.end : line ? at(shown, tokens(line)) + tokens(line).length : 0;
    } else {
      from = Math.max(0, ...[...rest, ...brand].map((w) => shown.indexOf(w) + 1));
    }
    const raw = RAW.has(need?.id);
    const after = shown.slice(raw ? 0 : from); // raw produce: every word must be explained, before the name too
    const known = new Set([...asked, ...own.flat(), ...options.flatMap((o) => o.words.flatMap(tokens)),
      ...(NORMAL[need?.id ?? asked.join(' ')] ?? []).map(single), ...(raw ? [] : tokens(parseItem(after.join(' ')).brand))]);
    if (after.some((w) => !known.has(w) && !PLAIN.has(w) && !FILLER.has(w) && !SIZE.test(w))) differs(`I am not sure this is ${need ? need.names.en[0] : item.name}`);
  }

  if (other) return strict ? no(other) : { kind: 'substitute', why: other };
  if (item.unit !== 'pc' && !pack.unknown && pack.unit === item.unit) {
    const r = item.quantity / pack.size;
    if (!(Math.abs(r - Math.round(r)) < 0.08 && Math.round(r) >= 1)) return hard ? no('A different pack size') : { kind: 'size_variant', why: 'A different pack size' };
  }
  return { kind: 'exact', why: '' };
}
