// Hinglish / loose grocery list → structured items, no LLM needed.
//   "doodh 2 packet, atta 5kg, maggi 4, dhaniya"
//   → milk 2 × 500 ml · atta 5000 g · maggi 4 pc · coriander 1 pc
import { createHash } from 'node:crypto';
import { NEEDS } from '../needs/catalog.js';

// Hindi/Hinglish grocery words → the English name stores index by.
const HINGLISH = {
  doodh: 'milk', dudh: 'milk', dahi: 'curd', paneer: 'paneer', makhan: 'butter', ghee: 'ghee', chaas: 'buttermilk', lassi: 'lassi',
  anda: 'eggs', ande: 'eggs', anday: 'eggs', aata: 'atta', atta: 'atta', maida: 'maida', besan: 'besan', suji: 'sooji', sooji: 'sooji', rava: 'sooji',
  chawal: 'rice', chaawal: 'rice', dal: 'dal', daal: 'dal', 'toor dal': 'toor dal', 'arhar dal': 'toor dal', 'moong dal': 'moong dal', 'masoor dal': 'masoor dal', 'chana dal': 'chana dal', rajma: 'rajma', chana: 'chana', chole: 'kabuli chana', poha: 'poha',
  cheeni: 'sugar', chini: 'sugar', shakkar: 'sugar', namak: 'salt', tel: 'oil', 'sarson tel': 'mustard oil', 'sarso ka tel': 'mustard oil', haldi: 'turmeric powder', mirch: 'chilli', 'lal mirch': 'red chilli powder', jeera: 'cumin seeds', rai: 'mustard seeds', 'garam masala': 'garam masala', chai: 'tea', 'chai patti': 'tea', 'chai pati': 'tea', patti: 'tea',
  aloo: 'potato', aalu: 'potato', alu: 'potato', pyaz: 'onion', pyaaz: 'onion', kanda: 'onion', tamatar: 'tomato', tamatar: 'tomato', lehsun: 'garlic', lahsun: 'garlic', adrak: 'ginger', dhaniya: 'coriander leaves', dhania: 'coriander leaves', 'dhaniya powder': 'coriander powder', 'dhania powder': 'coriander powder', 'hara dhaniya': 'coriander leaves', pudina: 'mint', 'dhaniya patta': 'coriander leaves', 'dhania patta': 'coriander leaves', 'dhaniya patti': 'coriander leaves', 'dhania patti': 'coriander leaves', kaddu: 'pumpkin', 'safed til': 'sesame', 'aam achar': 'mango pickle', 'achar aam': 'mango pickle', 'kali mirch': 'black pepper', moongfali: 'peanuts', mungfali: 'peanuts', sakhar: 'sugar', 'hari mirch': 'green chilli', 'hari mirchi': 'green chilli', 'mirch hari': 'green chilli', 'mirchi hari': 'green chilli', nimbu: 'lemon', gobhi: 'cauliflower', 'patta gobhi': 'cabbage', bhindi: 'okra', baingan: 'brinjal', lauki: 'bottle gourd', palak: 'spinach', matar: 'peas', gajar: 'carrot', kheera: 'cucumber', kakdi: 'cucumber', shimla: 'capsicum', 'shimla mirch': 'capsicum',
  kela: 'banana', kele: 'banana', seb: 'apple', santra: 'orange', angoor: 'grapes', aam: 'mango', papita: 'papaya', tarbooz: 'watermelon',
  sabun: 'soap', 'kapde dhone ka powder': 'detergent powder', manjan: 'toothpaste', 'toothpaste': 'toothpaste', biskut: 'biscuits', biscuit: 'biscuits', namkeen: 'namkeen', double: 'bread', 'double roti': 'bread', pav: 'pav',
};

// Usual pack size when someone says "1 packet" of these.
const PACKET_SIZE = { milk: [500, 'ml'], curd: [400, 'g'], buttermilk: [500, 'ml'], butter: [100, 'g'], paneer: [200, 'g'] };

const BRANDS = ['amul', 'mother dairy', 'nandini', 'aashirvaad', 'ashirvaad', 'fortune', 'tata', 'tata sampann', 'maggi', 'yippee', 'parle', 'parle-g', 'britannia', 'haldiram', 'haldirams', 'nestle', 'saffola', 'patanjali', 'surf excel', 'ariel', 'tide', 'rin', 'vim', 'colgate', 'pepsodent', 'dettol', 'lifebuoy', 'lux', 'dove', 'vaseline', 'nivea', 'lays', "lay's", 'kurkure', 'cadbury', 'kissan', 'everest', 'mdh', 'catch', 'red label', 'taj mahal', 'brooke bond', 'bru', 'nescafe', 'dabur', 'harpic', 'lizol', 'good day', 'sunfeast', 'bingo', 'kellogg', "kellogg's", 'quaker', 'india gate', 'daawat', 'rajdhani', 'madhur', 'bisleri', 'kinley', 'coca cola', 'pepsi', 'sprite', 'thums up', '7 up', '5 star', '3 roses', '24 mantra', 'real', 'tropicana', 'epigamia', 'milky mist', 'akshayakalpa', 'country delight', 'english oven', 'modern', 'harvest gold', 'del monte', 'heinz', 'chings', "ching's", 'knorr', 'top ramen', 'sunsilk', 'head and shoulders', 'clinic plus', 'pantene', 'gillette', 'whisper', 'stayfree', 'pampers', 'huggies', 'mamypoko'];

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
const COUNT = ['packet', 'packets', 'pkt', 'pkts', 'pack', 'packs', 'pc', 'pcs', 'piece', 'pieces', 'bottle', 'bottles', 'box', 'boxes', 'jar', 'jars', 'bar', 'bars', 'tin', 'tins', 'can', 'cans', 'strip', 'strips', 'bunch', 'bunches', 'gaddi', 'unit', 'units', 'nos', 'no', 'x'];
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
  सौ: 'sau', अर्धा: 'aadha', साखर: 'sakhar', रुपये: 'rupaye', रुपए: 'rupaye', रुपया: 'rupaye', वाला: 'wala', वाली: 'wali', वाले: 'wale', का: 'ka', की: 'ki', के: 'ke', से: 'se', है: 'hai', लिए: 'liye',
  पूजा: 'pooja', सस्ता: 'sasta', बिना: 'bina', दवाई: 'dawai', दवा: 'dawai', एलर्जी: 'allergy', मूंगफली: 'moongfali', मुझे: 'mujhe', अलावा: 'alawa', कोई: 'koi', भी: 'bhi',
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

const KEEP_AND = ['hide and seek', 'head and shoulders', 'salt and pepper', 'bread and butter', 'mac and cheese'];

const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BRAND = `(?:${[...BRANDS].sort(byLen).map(esc).join('|')})`;

// Allergies. Only known allergens may be joined: "peanut and gluten allergy".
// SOFT ones are rarely bought by name, so a bare comma list of them is read as allergies too.
const SOFT = '(?:tree nuts?|peanuts?|groundnuts?|moongfali|mungfali|nuts?|lactose|gluten|soya?|sesame|shellfish|seafood)';
const ALLERGEN = `(?:${SOFT}|dairy|milk|doodh|wheat|eggs?|til|fish|mushrooms?|mustard)`;
const AND = '[^\\S\\n]*(?:(?<![a-z])(?:and|aur|or)(?![a-z])|&)[^\\S\\n]*';
const ANY = `(?:[^\\S\\n]*,[^\\S\\n]*|${AND})`;
// "allergic to" and "se allergy" say clearly where the list is, so commas may join any allergen.
const CLEAR_LIST = `(?:${ALLERGEN}(?:${ANY}${ALLERGEN}(?![^\\S\\n]*\\d))*(?![a-z])|[a-z]+)`;
const BARE_LIST = `(?:${SOFT}[^\\S\\n]*,[^\\S\\n]*)*(?:${ALLERGEN}(?:${AND}${ALLERGEN})*(?![a-z])|[a-z]+)`;
const WHO = '(?:(?:i|we|he|she|mujhe|hume|mummy|papa|dad|mom)\\s+(?:(?:am|is|are|have|has|got|ko)\\s+)?(?:(?:a|an)\\s+)?)?';
const IS_ALLERGY = '\\s+allerg(?:y|ic)(?:\\s+hai)?(?![a-z])';
const CLEAR_RES = [
  new RegExp(`${WHO}(?<![a-z])allergic to\\s+(${CLEAR_LIST})`, 'gi'),
  new RegExp(`${WHO}(?<![a-z])(?!allerg)(${CLEAR_LIST})\\s+(?:se|ki|ka)${IS_ALLERGY}`, 'gi'),
];
const BARE_ALLERGY = new RegExp(`${WHO}(?<![a-z])(?!allerg)(${BARE_LIST})${IS_ALLERGY}`, 'gi');
const ALLERGY_RES = [...CLEAR_RES, BARE_ALLERGY];
const IS_ALLERGEN = new RegExp(`(?<![a-z])${ALLERGEN}(?![a-z])`);

// "but not amul", "amul nahi": a brand to stay away from.
const NOT_BRAND_RES = [
  new RegExp(`(?<![a-z])(?:(?:but|lekin)\\s+)?(?:not|no|except)\\s+(${BRAND}(?:\\s+(?:or|ya)\\s+${BRAND})*)(?![a-z])`, 'g'),
  new RegExp(`(?<![a-z])(${BRAND})\\s+ke\\s+(?:alawa|alava|siwa|siva)(?:\\s+(?:koi bhi|kuch bhi|koi)(?![a-z]))?`, 'g'),
  new RegExp(`(?<![a-z])(${BRAND})\\s+(?:nahi|nahin|nhi|mat)(?:\\s+(?:chahiye|chaiye|lana|laana|lena|dena))?(?![a-z])`, 'g'),
];
const NOT_ALONE = /^\s*(?:not(?! needed)|nothing with)\s+(.+?)\s*$/;
const REPEAT_LAST = /^\s*(?:(?:order|send|get) )?(?:(?:the )?same (?:as|like) (?:last (?:time|order|week|month)|before)|(?:pichli|last) (?:baar|bar|time) (?:wala|jaisa)(?: hi)?|repeat (?:the )?last order)[\s.!]*$/;

// "bina pyaz lahsun wala": products are labelled "no onion no garlic".
const LEFT_OUT = { pyaz: 'onion', pyaaz: 'onion', kanda: 'onion', onion: 'onion', lehsun: 'garlic', lahsun: 'garlic', lasun: 'garlic', garlic: 'garlic', cheeni: 'sugar', chini: 'sugar', sugar: 'sugar', namak: 'salt', salt: 'salt', maida: 'maida', anda: 'egg', egg: 'egg' };
const ING = `(?:${Object.keys(LEFT_OUT).join('|')})(?![a-z])`;
const WITHOUT_RE = new RegExp(`(?<![a-z])bina\\s+${ING}(?:\\s+(?:(?:and|aur|&)\\s+)?${ING})*(?:\\s+(?:wala|wali|wale)(?![a-z]))?`, 'gi');

// Names kept whole: no translation and no counting inside them.
const WHOLE = [
  [/(?<![a-z0-9])7\s*up(?![a-z])/g, () => '7 up'],
  [/(?<![a-z0-9])(?:5 star|3 roses|24 mantra|2 minutes? noodles)(?![a-z])/g, (m) => m],
  [/(?<![a-z])(?:aam papad|aam panna|aam ras|kanda (?:lasun|lahsun|lehsun) masala|kanda poha|chai masala)(?![a-z])/g, (m) => m],
];
// Names that pin one exact product: strength, stage, vitamin number.
const EXACT = [
  [/(?<![a-z])vitamin\s*(b)[\s-]*(1|2|3|6|7|9|12)(?![0-9a-z])/g, (m, v, n) => `vitamin ${v}${n}`],
  [/(?<![a-z])vitamin\s*(?:d[\s-]*[23]|k[\s-]*2)(?![0-9a-z])/g, (m) => m],
  [new RegExp(`(?<![a-z])(?:stage|step|size|spf)\\s*\\d+(?!\\d|\\s*(?:${UNITS})(?![a-z]))`, 'g'), (m) => m],
  [/(?<![0-9.])\d+\s*(?:mg|mcg|iu)(?![a-z])/g, (m) => m],
];

const MONEY = '(?:₹|rs\\.?(?![a-z])|rupees?|rupaye|rupay|rupaya|rupaiye|rupiya)';
const PRICE_RE = new RegExp(`(?<=\\s)(?:${MONEY}\\s*${NUM}(?:\\s*\\/-)?|${NUM}\\s*(?:${MONEY}|\\/-))(?:\\s+(?:wala|wali|wale|ka|ke|ki|mein|me)(?=\\s))?(?=\\s)`);
const USE = '(?:chai|tea|coffee|pooja|puja|cooking|kheer|sweets|paratha|salad|baking)';
// What it is for is a hint for the person, not part of the product name.
const HINT_RE = new RegExp(`(?<=\\S)\\s+(?:for|ke liye)\\s+${USE}(?=\\s)|(?<=\\s)${USE}\\s+ke liye(?=\\s+\\S)|(?<=\\s)(?:pooja|puja)\\s+(?:ka|ke|ki)(?=\\s+\\S)`, 'g');
const CHEAP_RE = /(?<=\s)(?:sabse\s+)?(?:sasta|sasti|saste|cheapest|cheap)(?:\s+(?:wala|wali|wale))?(?=\s)/g;
// "5 kg ya 10 kg": two amounts for one item.
const AMOUNT_UNIT = `(\\s*(?:${UNITS}|${COUNT.join('|')}|dozen|darjan)(?![a-z]))?`;
const EITHER_AMOUNT = new RegExp(`(?<=\\s)${NUM}${AMOUNT_UNIT}\\s+(?:ya|or)\\s+${NUM}${AMOUNT_UNIT}(?=\\s)`);
const MEDICINE = /(?<![a-z])(?:dawai|dawaai|dawa|davai|medicines?)(?![a-z])/;

/** True when the line is mostly in a script this reader does not handle. */
export function unreadable(raw) {
  const letters = String(raw).match(/\p{L}/gu) || [];
  return letters.filter((c) => !/[\p{Script=Latin}\p{Script=Devanagari}]/u.test(c)).length > letters.length / 2;
}

// "milk nahi chahiye but curd": the refusal ends at "but".
const REFUSAL_BUT = `(?<=(?<![a-z])(?:(?:nahi|nahin|nhi)(?:\\s+(?:chahiye|chaiye|lana|laana))?|mat\\s+(?:lana|laana)|no\\s+[a-z]+|(?:don'?t|do not)\\s+(?:want|need)\\s+[a-z]+)|नहीं|नहीं\\s+चाहिए)\\s+(?:but|lekin|par|लेकिन)\\s+`;
const SEPARATOR = new RegExp(`\\s*(?:,|;|\\n|\\+|&|\\band\\b|\\baur\\b|\\bplus\\b|।|\\sऔर(?=\\s))\\s*|${REFUSAL_BUT}`, 'i');
const readable = (p) => p.length > 1 && /[\p{L}\p{N}]/u.test(p);

function pieces(text) {
  const kept = [];
  let t = String(text || '');
  for (const re of [new RegExp(KEEP_AND.join('|'), 'gi'), ...ALLERGY_RES, WITHOUT_RE]) t = t.replace(re, (m) => `__K${kept.push(m) - 1}__`);
  return t.split(SEPARATOR)
    .map((p) => p.replace(/__K(\d+)__/g, (_, i) => kept[i]).trim())
    // List bullets "1. ", "2) ", "- ". "1.5 L coke" is a quantity, not a bullet.
    .map((p) => p.replace(/^(?:[-*•]+|\d{1,2}[.)](?!\d))\s*/, '').trim())
    .filter(Boolean);
}

// Everything that can be bought by name, to tell a list of items from one product's name.
const PRODUCTS = new Set([...KNOWN, ...NEEDS.flatMap((n) => Object.values(n.names).flat())]);

// "aloo pyaz 1-1 kg", "ek ek kilo aloo pyaz": the same amount of each.
const EACH = `(\\d+(?:\\.\\d+)?|ek|aadha|adha)(?:\\s*-\\s*|\\s+)`;
const EACH_AFTER = new RegExp(`^(.+?)\\s+${EACH}\\2(\\s*(?:${UNITS}))?$`);
const EACH_BEFORE = new RegExp(`^${EACH}\\1(\\s*(?:${UNITS}))\\s+(.+)$`);
function sharedAmount(line) {
  const t = romanise(line).toLowerCase().trim();
  const after = t.match(EACH_AFTER);
  if (after) return { words: after[1].split(/\s+/), amount: `${after[2]}${after[3] || ''}` };
  const before = t.match(EACH_BEFORE);
  return before ? { words: before[3].split(/\s+/), amount: `${before[1]}${before[2]}` } : null;
}
function splitShared(line) {
  const shared = sharedAmount(line);
  if (!shared) return [line];
  const { words, amount } = shared;
  const names = [];
  for (let i = 0; i < words.length;) {
    const n = [3, 2, 1].find((k) => i + k <= words.length && PRODUCTS.has(words.slice(i, i + k).join(' ')));
    if (!n) return [line];
    names.push(words.slice(i, i + n).join(' '));
    i += n;
  }
  return names.length > 1 ? names.map((name) => `${name} ${amount}`) : [line];
}

export const splitList = (text) => pieces(text).filter(readable).flatMap(splitShared).flatMap(splitMissingCommas);

function translate(name) {
  // "ashirwad", "aashirvad": one brand, many spellings.
  let n = ` ${name.toLowerCase()} `.replace(/(?<=\s)a{1,2}shi?r[vw]aa?d(?=\s)/g, 'aashirvaad');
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

// Takes the list-level limits out of a line and returns what is left.
function takeLimits(line, limits) {
  let s = line;
  if (REPEAT_LAST.test(s)) { limits.repeatLast = true; return ' '; }
  for (const re of ALLERGY_RES) {
    s = s.replace(re, (_, list) => {
      limits.allergies.push(...list.split(new RegExp(ANY)).map(translate));
      if (re === BARE_ALLERGY) limits.bare = true;
      return ' ';
    });
  }
  const notBrand = [];
  for (const re of NOT_BRAND_RES) s = s.replace(re, (_, list) => { notBrand.push(...list.split(/\s+(?:or|ya)\s+/)); return ' '; });
  const alone = s.match(NOT_ALONE);
  if (alone) { limits.avoid.push(translate(alone[1])); s = ' '; }
  limits.notBrand = notBrand;
  return s;
}

function isProduct(rest) {
  const name = translate(rest.replace(/\b(of|ka|ki|ke|wala|wali)\b/g, ' ').replace(/\s+/g, ' ').trim());
  return PRODUCTS.has(name) || BRANDS.some((b) => name.startsWith(`${b} `) && PRODUCTS.has(name.slice(b.length + 1)));
}

function readItem(raw, at = 0) {
  const said = String(raw).trim();
  const id = createHash('sha1').update(`${at}:${said}`).digest('hex').slice(0, 8);
  const limits = { allergies: [], notBrand: [], avoid: [], repeatLast: false };
  const blank = { id, raw: said, name: said, quantity: 1, unit: 'pc', brand: null, notBrand: [], pricePoint: null, amountGiven: false, exact: false, allowSubstitute: true, question: null };
  if (unreadable(said)) return { item: { ...blank, question: 'I cannot read this yet. Please write it in Hindi or English.' }, drop: false, limits };

  const text = romanise(raw).toLowerCase().replace(/[()]/g, ' ');
  let s = takeLimits(` ${text} `, limits);
  // Nothing but a limit: there is no item here. A brand limit next to an item belongs to that item.
  if (s !== ` ${text} ` && !/[\p{L}\p{N}]/u.test(s.replace(/\b(please|pls|but|hai)\b/g, ''))) return { item: blank, drop: true, limits };
  const notBrand = limits.notBrand;
  limits.notBrand = [];
  s = ` ${s.trim().replace(/\s+/g, ' ')} `
    .replace(/(\d)\s*[x×*]\s*(\d)/g, '$1 x $2'); // "2x500ml" → "2 x 500ml"
  let exact = false;
  if (/\b(only|no substitutes?|no substitute|exact|sirf)\b/.test(s)) { exact = true; s = s.replace(/\b(only|no substitutes?|exact|sirf)\b/g, ' '); }
  const questions = [];
  let drop = isNegated(s);
  if (drop) questions.push('This sounds like you do not want it. Should I leave it out?');
  else if (NOT_WANTED.test(s)) questions.push('Should I add this or leave it out?');
  s = s.replace(POLITE_START, ' ').replace(POLITE_END, ' ');
  const held = [];
  const hold = (value) => ` qq${String.fromCharCode(97 + held.push(value) - 1)}qq `;
  s = s.replace(WITHOUT_RE, (m) => { exact = true; return hold(m.match(new RegExp(ING, 'g')).map((w) => `no ${LEFT_OUT[w]}`).join(' ')); });
  for (const [re, as] of WHOLE) s = s.replace(re, (...m) => hold(as(...m)));
  for (const [re, as] of EXACT) s = s.replace(re, (...m) => { exact = true; return hold(as(...m)); });
  let pricePoint = null;
  const price = s.match(PRICE_RE);
  if (price) { pricePoint = toNum(price[1] ?? price[2]); s = s.replace(price[0], ' '); }
  const medicine = MEDICINE.test(s) && !/\d/.test(text);
  if (medicine) exact = true;
  s = s.replace(HINT_RE, ' ');
  if (/[a-z]{2}/.test(s.replace(CHEAP_RE, ''))) s = s.replace(CHEAP_RE, ' ');
  s = s.replace(new RegExp(`(?<=\\s)(?:${NUM}\\s+)?sau(?=\\s)`), (_, n) => 100 * (n ? toNum(n) : 1));
  let twoAmounts = false;
  s = s.replace(EITHER_AMOUNT, (_, n, unit, other, otherUnit) => { twoAmounts = true; return `${n}${unit || otherUnit || ''}`; });
  // "2 no. chakki atta 10kg": 2 packs, or "No. 2"? Do not double the order on a guess.
  let packs = 0;
  if (UNIT_RE.test(s)) s = s.replace(/(?<=\s)(\d+)\s*no\.(?=\s)/, (_, n) => { packs = +n; return ' '; });
  const negative = /\s-(?=\d)/.test(s);
  if (negative) s = s.replace(/\s-(?=\d)/g, ' ');
  if (looksLikeTwo(s) || sharedAmount(s)?.words.length > 1) questions.push(`Is this more than one item? Please check: "${String(raw).trim()}".`);
  const vague = /(?<=\s)(kuch|koi|some|something|any)(?=\s)/g;
  const isVague = vague.test(s);
  s = s.replace(vague, ' ');
  let quantity = 1;
  let unit = 'pc';
  let amountGiven = true;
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
  } else if ((m = s.match(BARE_RE)) && (!(/^\d/.test(m[1]) && toNum(m[1]) > 30) || isProduct(s.replace(m[0], ' ')))) {
    // A bare number above 30 after anything else is part of the name ("dolo 650"), not a count.
    quantity = toNum(m[1]); s = s.replace(m[0], ' ');
  } else amountGiven = false;
  if (!medicine) s = s.replace(/\b(of|ka|ki|ke|wala|wali|packet|pack|pcs?)\b/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  let name = (medicine ? s : translate(s)).replace(/qq([a-z])qq/g, (_, c) => held[c.charCodeAt(0) - 97]);
  // A strength left in the name ("dolo 650") means this product and no other.
  if ((name.match(/(?<=\s)\d+(?=\s|$)/g) || []).some((n) => n > 30)) exact = true;
  // "doodh 2 packet" → 2 × 500 ml
  const plainName = name.replace(/\b(double toned|toned|full cream)\b/, ' ').trim();
  if (unit === 'pc' && PACKET_SIZE[plainName] && /packet|pkt|pack/.test(text)) { const [size, u] = PACKET_SIZE[plainName]; quantity *= size; unit = u; }
  const brand = BRANDS.filter((b) => new RegExp(`(^|\\s)${esc(b)}(\\s|$)`).test(name)).sort(byLen)[0] || null;
  // "doodh amul nahi mother dairy": the wanted brand goes in front.
  if (brand && notBrand.length) name = `${brand} ${name.replace(brand, ' ')}`.replace(/\s+/g, ' ').trim();
  const asked = quantity;
  // Never capped: an unusual amount is for the person to confirm, not for us to cut.
  quantity = Number.isFinite(asked) ? Math.max(1, Math.round(asked)) : 1;
  const finalName = name || said;
  if (asked === 0) {
    drop = true;
    questions.push('The amount is 0. Should I leave it out?');
  } else if (!Number.isFinite(asked) || asked < 1) {
    questions.push(`I changed the amount to ${fmtQty(quantity, unit)} of ${finalName}. Is that right?`);
  }
  if (negative) questions.push(`There was a minus sign. I have put ${fmtQty(quantity, unit)}. Is that right?`);
  if (finalName.split(' ').length > 6) questions.push(NOT_AN_ITEM);
  if (twoAmounts) questions.push(`You wrote two amounts. I have put ${fmtQty(quantity, unit)}. Is that right?`);
  if (packs) questions.push(`Did you mean ${packs} packs of ${fmtQty(quantity, unit)} ${finalName}?`);
  if (pricePoint !== null && !amountGiven) questions.push(`I read ₹${pricePoint} as the price of the pack. How many do you want?`);
  if (medicine) questions.push('Please write the exact medicine name and strength, as printed on the strip.');
  const choices = finalName.split(/\s(?:ya|or|athva)\s/);
  if (choices.length > 1) questions.push(`Which one: ${choices.join(' or ')}?`);
  else if (isVague) questions.push(`Which ${finalName} would you like?`);
  const item = { ...blank, name: finalName, quantity, unit, brand, notBrand, pricePoint, amountGiven: amountGiven && !packs && !twoAmounts, exact, allowSubstitute: !exact, question: questions.join(' ') || null };
  return { item, drop, limits };
}

export const parseItem = (raw) => readItem(raw).item;

// An item next to an allergy may belong to that list, or be the thing to avoid: ask.
function askAboutAllergy(reads) {
  const allergies = reads.flatMap((r) => r.limits.allergies).map((a) => new RegExp(`(^| )${a.replace(/s$/, '')}s?( |$)`));
  const unsure = new Set(reads.filter((r) => allergies.some((re) => re.test(r.item.name))));
  reads.forEach((r, k) => {
    if (!r.limits.bare) return;
    for (let j = k - 1; j >= 0 && reads[j].line === r.line && !reads[j].drop; j--) {
      const { amountGiven, name } = reads[j].item;
      if (!amountGiven || IS_ALLERGEN.test(name)) unsure.add(reads[j]);
    }
  });
  for (const { item } of unsure) item.question = [item.question, 'You also wrote about an allergy. Should I add this or leave it out?'].filter(Boolean).join(' ');
}

export function parseList(text) {
  let at = 0;
  const reads = String(text || '').split(/[\n;।]/).flatMap((part, line) => splitList(part).map((p) => ({ ...readItem(p, at++), line })));
  askAboutAllergy(reads);
  return reads.filter((r) => !r.drop && r.item.name.length > 1).map((r) => r.item).slice(0, 25);
}

/** Lines that gave no item and were not a refusal or a limit, to say "I could not read: k". */
export function unreadLines(text) {
  const short = splitList(text).filter((p) => { const r = readItem(p); return !r.drop && r.item.name.length <= 1; });
  return [...pieces(text).filter((p) => !readable(p)), ...short];
}

/** Limits that belong to the whole list, not to one item. */
export function readLimits(text) {
  const all = splitList(text).map((line) => readItem(line).limits);
  const join = (key) => [...new Set(all.flatMap((l) => l[key]))];
  return { allergies: join('allergies'), notBrand: join('notBrand'), avoid: join('avoid'), repeatLast: all.some((l) => l.repeatLast) };
}

// Human-friendly quantity: "2 × 500 ml" is shown as "1 L", 5000 g as "5 kg".
export function fmtQty(q, unit) {
  q = Number(q) || 0;
  if (unit === 'g') return q >= 1000 ? `${+(q / 1000).toFixed(2)} kg` : `${Math.round(q)} g`;
  if (unit === 'ml') return q >= 1000 ? `${+(q / 1000).toFixed(2)} L` : `${Math.round(q)} ml`;
  return `${q}`;
}
