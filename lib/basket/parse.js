// Hinglish / loose grocery list → structured items, no LLM needed.
//   "doodh 2 packet, atta 5kg, maggi 4, dhaniya"
//   → milk 2 × 500 ml · atta 5000 g · maggi 4 pc · coriander 1 pc
import { randomUUID } from 'node:crypto';

// Hindi/Hinglish grocery words → the English name stores index by.
const HINGLISH = {
  doodh: 'milk', dudh: 'milk', dahi: 'curd', paneer: 'paneer', makhan: 'butter', ghee: 'ghee', chaas: 'buttermilk', lassi: 'lassi',
  anda: 'eggs', ande: 'eggs', anday: 'eggs', aata: 'atta', atta: 'atta', maida: 'maida', besan: 'besan', suji: 'sooji', sooji: 'sooji', rava: 'sooji',
  chawal: 'rice', chaawal: 'rice', dal: 'dal', daal: 'dal', 'toor dal': 'toor dal', 'arhar dal': 'toor dal', 'moong dal': 'moong dal', 'masoor dal': 'masoor dal', 'chana dal': 'chana dal', rajma: 'rajma', chana: 'chana', chole: 'kabuli chana', poha: 'poha',
  cheeni: 'sugar', chini: 'sugar', shakkar: 'sugar', namak: 'salt', tel: 'oil', 'sarson tel': 'mustard oil', 'sarso ka tel': 'mustard oil', haldi: 'turmeric powder', mirch: 'chilli', 'lal mirch': 'red chilli powder', jeera: 'cumin seeds', rai: 'mustard seeds', 'garam masala': 'garam masala', chai: 'tea', 'chai patti': 'tea', patti: 'tea',
  aloo: 'potato', aalu: 'potato', alu: 'potato', pyaz: 'onion', pyaaz: 'onion', kanda: 'onion', tamatar: 'tomato', tamatar: 'tomato', lehsun: 'garlic', lahsun: 'garlic', adrak: 'ginger', dhaniya: 'coriander leaves', dhania: 'coriander leaves', 'dhaniya powder': 'coriander powder', 'dhania powder': 'coriander powder', 'hara dhaniya': 'coriander leaves', pudina: 'mint', 'hari mirch': 'green chilli', nimbu: 'lemon', gobhi: 'cauliflower', 'patta gobhi': 'cabbage', bhindi: 'okra', baingan: 'brinjal', lauki: 'bottle gourd', palak: 'spinach', matar: 'peas', gajar: 'carrot', kheera: 'cucumber', kakdi: 'cucumber', shimla: 'capsicum', 'shimla mirch': 'capsicum',
  kela: 'banana', kele: 'banana', seb: 'apple', santra: 'orange', angoor: 'grapes', aam: 'mango', papita: 'papaya', tarbooz: 'watermelon',
  sabun: 'soap', 'kapde dhone ka powder': 'detergent powder', manjan: 'toothpaste', 'toothpaste': 'toothpaste', biskut: 'biscuits', biscuit: 'biscuits', namkeen: 'namkeen', double: 'bread', 'double roti': 'bread', pav: 'pav',
};

// Usual pack size when someone says "1 packet" of these.
const PACKET_SIZE = { milk: [500, 'ml'], curd: [400, 'g'], buttermilk: [500, 'ml'], butter: [100, 'g'], paneer: [200, 'g'] };

const BRANDS = ['amul', 'mother dairy', 'nandini', 'aashirvaad', 'ashirvaad', 'fortune', 'tata', 'tata sampann', 'maggi', 'yippee', 'parle', 'parle-g', 'britannia', 'haldiram', 'haldirams', 'nestle', 'saffola', 'patanjali', 'surf excel', 'ariel', 'tide', 'rin', 'vim', 'colgate', 'pepsodent', 'dettol', 'lifebuoy', 'lux', 'dove', 'vaseline', 'nivea', 'lays', "lay's", 'kurkure', 'cadbury', 'kissan', 'everest', 'mdh', 'catch', 'red label', 'taj mahal', 'brooke bond', 'bru', 'nescafe', 'dabur', 'harpic', 'lizol', 'good day', 'sunfeast', 'bingo', 'kellogg', "kellogg's", 'quaker', 'india gate', 'daawat', 'rajdhani', 'madhur', 'bisleri', 'kinley', 'coca cola', 'pepsi', 'sprite', 'thums up', 'real', 'tropicana', 'epigamia', 'milky mist', 'akshayakalpa', 'country delight', 'english oven', 'modern', 'harvest gold', 'del monte', 'heinz', 'chings', "ching's", 'knorr', 'top ramen', 'sunsilk', 'head and shoulders', 'clinic plus', 'pantene', 'gillette', 'whisper', 'stayfree', 'pampers', 'huggies', 'mamypoko'];

// Number words. pao = a quarter (as in "pao kilo"); dedh 1½, dhai 2½, sawa 1¼, paune ¾.
const WORD_NUM = {
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, a: 1, an: 1,
  half: 0.5, aadha: 0.5, adha: 0.5, dedh: 1.5, derh: 1.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5, sawa: 1.25, sava: 1.25, paune: 0.75, pao: 0.25, paav: 0.25, quarter: 0.25,
};
const FRACTION = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
const byLen = (a, b) => b.length - a.length;
// "1.5", "1/2", "1 1/2", "½", "1½", or a number word.
const NUM = `(\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d*[½¼¾]|\\d+(?:\\.\\d+)?|${Object.keys(WORD_NUM).sort(byLen).join('|')})`;
function toNum(s) {
  s = s.toLowerCase().trim();
  let m;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + (+m[3] ? +m[2] / +m[3] : 0);
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return +m[2] ? +m[1] / +m[2] : 1;
  if ((m = s.match(/^(\d*)([½¼¾])$/))) return (+m[1] || 0) + FRACTION[m[2]];
  if (/^\d/.test(s)) return Number(s);
  return WORD_NUM[s] ?? 1;
}
// "pao" alone is also a unit: "ek pao tamatar" = 250 g.
const MASS = { kg: 1000, kgs: 1000, kilo: 1000, kilos: 1000, kilogram: 1000, kilograms: 1000, g: 1, gm: 1, gms: 1, gram: 1, grams: 1, pao: 250, paav: 250 };
const VOL = { l: 1000, lt: 1000, ltr: 1000, ltrs: 1000, litre: 1000, liter: 1000, litres: 1000, liters: 1000, ml: 1, mls: 1 };
const COUNT = ['packet', 'packets', 'pkt', 'pkts', 'pack', 'packs', 'pc', 'pcs', 'piece', 'pieces', 'bottle', 'bottles', 'box', 'boxes', 'jar', 'jars', 'bar', 'bars', 'tin', 'tins', 'can', 'cans', 'bunch', 'bunches', 'gaddi', 'unit', 'units', 'nos', 'no', 'x'];
const UNITS = [...Object.keys(MASS), ...Object.keys(VOL)].sort(byLen).join('|');
const UNIT_RE = new RegExp(`(?:^|\\s)${NUM}\\s*(${UNITS})(?![a-z])`, 'i');
// "kilo aloo", "litre doodh", "pao tamatar": a unit with no number = one of it.
const UNIT_ONLY_RE = /(?:^|\s)(kilo|kg|litre|liter|ltr|pao|paav)(?=\s|$)/i;
const COUNT_RE = new RegExp(`(?:^|\\s)${NUM}\\s*(${COUNT.sort(byLen).join('|')})(?![a-z])`, 'i');
const TIMES_RE = new RegExp(`(?:^|\\s)[x×*]\\s*${NUM}(?=\\s|$)`, 'i'); // "x 4", "×2"
const BARE_RE = new RegExp(`(?:^|\\s)${NUM}(?=\\s|$)`, 'i');
const DOZEN_RE = new RegExp(`(?:^|\\s)(?:${NUM}\\s*)?(dozen|darjan|darzan)(?![a-z])`, 'i');

// Devanagari → the Hinglish spelling the rest of this file already reads. Matched as whole tokens: \b does not work here.
const plain = (w) => w.normalize('NFD').replace(/\u093c/g, ''); // drop the nukta: प्याज़ = प्याज
const DEVANAGARI = new Map(Object.entries({
  दूध: 'doodh', दही: 'dahi', पनीर: 'paneer', मक्खन: 'makhan', घी: 'ghee', आटा: 'atta', मैदा: 'maida', बेसन: 'besan', सूजी: 'sooji', चावल: 'chawal', दाल: 'dal',
  चीनी: 'chini', शक्कर: 'shakkar', नमक: 'namak', तेल: 'tel', हल्दी: 'haldi', मिर्च: 'mirch', जीरा: 'jeera', चाय: 'chai', पत्ती: 'patti',
  आलू: 'aloo', प्याज: 'pyaz', टमाटर: 'tamatar', लहसुन: 'lehsun', अदरक: 'adrak', धनिया: 'dhaniya', नींबू: 'nimbu', भिंडी: 'bhindi', गोभी: 'gobhi', पालक: 'palak', मटर: 'matar', गाजर: 'gajar',
  केला: 'kela', केले: 'kele', सेब: 'seb', आम: 'aam', अंडा: 'anda', अंडे: 'ande', साबुन: 'sabun', बिस्कुट: 'biskut', ब्रेड: 'bread', नमकीन: 'namkeen',
  किलो: 'kilo', ग्राम: 'gram', लीटर: 'litre', एमएल: 'ml', मिली: 'ml', पाव: 'pao', पैकेट: 'packet', बोतल: 'bottle', पीस: 'piece', डिब्बा: 'box', दर्जन: 'darjan',
  एक: 'ek', दो: 'do', तीन: 'teen', चार: 'char', पांच: 'paanch', पाँच: 'paanch', आधा: 'aadha', डेढ़: 'dedh', ढाई: 'dhai', सवा: 'sawa',
  और: 'aur', या: 'ya', कुछ: 'kuch', नहीं: 'nahi', चाहिए: 'chahiye', मत: 'mat', लाना: 'lana',
}).map(([k, v]) => [plain(k), v]));
const romanise = (text) => String(text)
  .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
  .replace(/[।॥]/g, ' ')
  .replace(/[\u0900-\u097f]+/g, (w) => DEVANAGARI.get(plain(w)) ?? w);

// Words that start an item, used to find a missing comma.
const KNOWN = new Set([...Object.keys(HINGLISH), ...Object.values(HINGLISH), 'bread', 'maggi', 'coke', 'juice']);
const IS_NUM = new RegExp(`^${NUM}$`, 'i');
const IS_SIZE = new RegExp(`^${NUM}(${UNITS})$`, 'i');
const IS_UNIT = new RegExp(`^(${UNITS}|${COUNT.filter((c) => c !== 'no').join('|')}|dozen|darjan|darzan)$`, 'i');
const FILLER = /^(x|×|\*|of|ka|ki|ke|wala|wali)$/i;

// Where the quantity starting at word i ends, or i if there is none.
const qtyEnd = (w, i) => (IS_SIZE.test(w[i]) ? i + 1 : IS_NUM.test(w[i]) ? i + (IS_UNIT.test(w[i + 1] || '') ? 2 : 1) : i);
const knownAt = (w, i) => [3, 2, 1].some((n) => i + n <= w.length && KNOWN.has(w.slice(i, i + n).join(' ')));
const hasKnown = (w) => w.some((_, i) => knownAt(w, i));
function startsItem(w, i) {
  for (const b of BRANDS) {
    const n = b.split(' ').length;
    if (w.slice(i, i + n).join(' ') === b && knownAt(w, i + n)) return true;
  }
  return knownAt(w, i);
}

// "doodh 2 packet bread 1" → two lines. Splits only after a quantity, with a known product on both sides.
function splitMissingCommas(line) {
  const orig = line.split(/\s+/);
  const w = orig.map((x) => romanise(x).toLowerCase());
  if (!w[0] || qtyEnd(w, 0) > 0) return [line]; // "2 packet doodh …" style: which side a number belongs to is unclear
  for (let i = 1; i < w.length; i++) {
    const end = qtyEnd(w, i);
    if (end > i && end < w.length && hasKnown(w.slice(0, i)) && startsItem(w, end)) {
      return [orig.slice(0, end).join(' '), ...splitMissingCommas(orig.slice(end).join(' '))];
    }
  }
  return [line];
}

// Two quantities with a word between them: probably two items that could not be separated.
function looksLikeTwo(line) {
  const w = line.trim().split(/\s+/);
  let seen = false;
  let word = false;
  for (let i = 0; i < w.length; i++) {
    const end = qtyEnd(w, i);
    if (end > i) {
      if (seen && word) return true;
      seen = true;
      i = end - 1;
    } else if (seen && !FILLER.test(w[i]) && !IS_UNIT.test(w[i])) word = true;
  }
  return false;
}

const NOT_WANTED = /(?<=\s)(?:(?:nahi|nahin|nhi)\s+(?:chahiye|chaiye|lana|laana|mangana|mangwana)|mat\s+(?:lana|laana|mangana|mangwana|bhejna|lena)|(?:don'?t|do not)\s+(?:want|need|get|buy|order|bring|add|send|give)|not needed)(?=\s)/;

// "no milk" is a refusal; "no added sugar juice" is a product.
function isNegated(s) {
  const t = s.replace(/[.!?]+/g, ' ').replace(/\s+/g, ' ').trim();
  const no = t.match(/^no (?!substitutes?\b)(.+)$/);
  if (no && (!no[1].includes(' ') || KNOWN.has(no[1]))) return true;
  if (/\s(nahi|nahin|nhi)$/.test(t)) return true;
  const padded = ` ${t} `;
  const m = padded.match(NOT_WANTED);
  // Words on both sides ("doodh nahi chahiye bread") is unclear, so it is kept and asked about.
  return !!m && !(padded.slice(0, m.index).trim() && padded.slice(m.index + m[0].length).trim());
}

const KEEP_AND = ['head and shoulders', 'salt and pepper', 'bread and butter', 'mac and cheese'];

export function splitList(text) {
  let t = String(text || '');
  KEEP_AND.forEach((k, i) => { t = t.replace(new RegExp(k, 'gi'), `__K${i}__`); });
  return t.split(/\s*(?:,|;|\n|\+|&|\band\b|\baur\b|\bplus\b|।|\sऔर(?=\s))\s*/i)
    .map((p) => p.replace(/__K(\d+)__/g, (_, i) => KEEP_AND[i]).trim())
    // List bullets "1. ", "2) ", "- ". "1.5 L coke" is a quantity, not a bullet.
    .map((p) => p.replace(/^(?:[-*•]+|\d{1,2}[.)](?!\d))\s*/, '').trim())
    .filter((p) => p.length > 1 && /[\p{L}\p{N}]/u.test(p))
    .flatMap(splitMissingCommas);
}

function translate(name) {
  let n = ` ${name.toLowerCase()} `;
  const keys = Object.keys(HINGLISH).sort((a, b) => b.length - a.length);
  for (const k of keys) n = n.replace(new RegExp(`\\s${k}\\s`, 'g'), ` ${HINGLISH[k]} `);
  return n.trim().replace(/\s+/g, ' ');
}

// A count multiplier after the size: "2 packet", "x 4", "4x", or a bare "2".
function takeCount(s) {
  const m = s.match(COUNT_RE) || s.match(TIMES_RE) || s.match(BARE_RE);
  return m ? { n: toNum(m[1]), s: s.replace(m[0], ' ') } : { n: 1, s };
}

// "please get me paneer", "mujhe doodh chahiye": only the product is the name.
const POLITE_START = /^\s+(?:(?:please|pls|plz|kindly|mujhe|hume|(?:i|we) (?:want|need)|(?:get|give|bring|buy|send) (?:me|us)|get|buy|bring|mangwa do)\s+)+(?=\S)/;
const POLITE_END = /(?<=\S)\s+(?:chahiye|chaiye|lana|le aana|mangwa do|bhej do|de do|please|pls)\s*$/;
export const NOT_AN_ITEM = 'I am not sure this is something to buy. Should I leave it out?';

function readItem(raw) {
  const text = romanise(raw).toLowerCase().replace(/[()]/g, ' ');
  let s = ` ${text} `
    .replace(/(\d)\s*[x×*]\s*(\d)/g, '$1 x $2'); // "2x500ml" → "2 x 500ml"
  let allowSubstitute = true;
  if (/\b(only|no substitutes?|no substitute|exact|sirf)\b/.test(s)) { allowSubstitute = false; s = s.replace(/\b(only|no substitutes?|exact|sirf)\b/g, ' '); }
  const questions = [];
  let drop = isNegated(s);
  if (drop) questions.push('This sounds like you do not want it. Should I leave it out?');
  else if (NOT_WANTED.test(s)) questions.push('Should I add this or leave it out?');
  s = s.replace(POLITE_START, ' ').replace(POLITE_END, ' ');
  const negative = /\s-(?=\d)/.test(s);
  if (negative) s = s.replace(/\s-(?=\d)/g, ' ');
  if (looksLikeTwo(s)) questions.push(`Is this more than one item? Please check: "${String(raw).trim()}".`);
  const vague = /(?<=\s)(kuch|koi|some|something|any)(?=\s)/g;
  const isVague = vague.test(s);
  s = s.replace(vague, ' ');
  let quantity = 1;
  let unit = 'pc';
  let m;
  if ((m = s.match(DOZEN_RE))) {
    quantity = 12 * (m[1] ? toNum(m[1]) : 1); s = s.replace(m[0], ' ');
    const c = takeCount(s); quantity *= c.n; s = c.s;
  } else if ((m = s.match(UNIT_RE)) || (m = s.match(UNIT_ONLY_RE))) {
    const n = m[2] ? toNum(m[1]) : 1; const u = (m[2] || m[1]).toLowerCase();
    if (MASS[u]) { quantity = n * MASS[u]; unit = 'g'; } else { quantity = n * VOL[u]; unit = 'ml'; }
    // "1 kg 500 g": a smaller unit right after belongs to the same amount.
    const rest = m[2] && s.slice(m.index + m[0].length).match(UNIT_RE);
    const small = rest?.index === 0 ? { ...MASS, ...VOL }[rest[2].toLowerCase()] : 0;
    const joined = small && small < (MASS[u] || VOL[u]) && !!MASS[u] === !!MASS[rest[2].toLowerCase()];
    if (joined) quantity += toNum(rest[1]) * small;
    s = s.replace(joined ? m[0] + rest[0] : m[0], ' ');
    // "2 x 500ml" / "2 packet 500ml" / "1.5 L x 4" → multiply
    const c = takeCount(s); quantity *= c.n; s = c.s;
  } else if (((m = s.match(COUNT_RE)) && !(m[2] === 'x' && toNum(m[1]) > 30)) || (m = s.match(TIMES_RE))) {
    // ("dolo 650 x2": 650 is the strength, 2 is the count.)
    quantity = toNum(m[1]); s = s.replace(m[0], ' ');
  } else if ((m = s.match(BARE_RE)) && !(/^\d/.test(m[1]) && toNum(m[1]) > 30)) {
    // A bare number above 30 is part of the name ("dolo 650"), not a count.
    quantity = toNum(m[1]); s = s.replace(m[0], ' ');
  }
  const name = translate(s.replace(/\b(of|ka|ki|ke|wala|wali|packet|pack|pcs?)\b/g, ' ').replace(/\s+/g, ' ').trim());
  // "doodh 2 packet" → 2 × 500 ml
  if (unit === 'pc' && PACKET_SIZE[name] && /packet|pkt|pack/.test(text)) { const [size, u] = PACKET_SIZE[name]; quantity *= size; unit = u; }
  const brand = BRANDS.filter((b) => new RegExp(`(^|\\s)${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(name)).sort(byLen)[0] || null;
  const asked = quantity;
  const max = unit === 'pc' ? 30 : 50000;
  quantity = Math.max(1, Math.min(Math.round(quantity), max));
  const finalName = name || String(raw).trim();
  if (asked === 0) {
    drop = true;
    questions.push('The amount is 0. Should I leave it out?');
  } else if (asked > max || asked < 1) {
    questions.push(`I changed the amount to ${fmtQty(quantity, unit)} of ${finalName}. Is that right?`);
  }
  if (negative) questions.push(`There was a minus sign. I have put ${fmtQty(quantity, unit)}. Is that right?`);
  if (finalName.split(' ').length > 6) questions.push(NOT_AN_ITEM);
  const choices = finalName.split(/\s(?:ya|or|athva)\s/);
  if (choices.length > 1) questions.push(`Which one: ${choices.join(' or ')}?`);
  else if (isVague) questions.push(`Which ${finalName} would you like?`);
  const item = { id: randomUUID().slice(0, 8), raw: String(raw).trim(), name: finalName, quantity, unit, brand, allowSubstitute, question: questions.join(' ') || null };
  return { item, drop };
}

export const parseItem = (raw) => readItem(raw).item;

export const parseList = (text) => splitList(text).map(readItem).filter((r) => !r.drop && r.item.name.length > 1).map((r) => r.item).slice(0, 25);

// Human-friendly quantity: "2 × 500 ml" is shown as "1 L", 5000 g as "5 kg".
export function fmtQty(q, unit) {
  q = Number(q) || 0;
  if (unit === 'g') return q >= 1000 ? `${+(q / 1000).toFixed(2)} kg` : `${Math.round(q)} g`;
  if (unit === 'ml') return q >= 1000 ? `${+(q / 1000).toFixed(2)} L` : `${Math.round(q)} ml`;
  return `${q}`;
}
