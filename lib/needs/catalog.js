// What Jhola knows about needs. Plain data; the rules live in resolve.js.
// `reject` lists words that make a product something else (for fit.js).

// options: 'id:Label:word|word'
const opts = (...list) => list.map((o) => {
  const [id, label, words] = o.split(':');
  return { id, label, words: words.split('|') };
});
const split = (s) => (s ? s.split('|') : []);
const need = (id, en, hinglish, hi, quantity, unit, extra = {}) => ({
  id,
  names: { en: split(en), hi: split(hi), hinglish: split(hinglish) },
  detail: null,
  reject: [],
  ...extra,
  normal: { quantity, unit, most: unit === 'pc' ? 20 : quantity * 20 },
});
const typed = (ask, safe, options) => ({ detail: { id: 'type', ask, safe, options } });

// Needs where the type changes the product.
const DETAILED = [
  need('milk', 'milk', 'doodh|dudh', 'दूध', 500, 'ml', {
    ...typed('Which milk?', null, opts('toned:Toned:toned|taaza', 'full_cream:Full cream:full cream|gold')),
    reject: ['chocolate', 'powder', 'shake', 'soap'],
  }),
  need('atta', 'atta|flour|wheat flour', 'aata', 'आटा', 5000, 'g',
    typed('Which atta?', 'wheat', opts('wheat:Wheat:wheat|gehu|chakki', 'multigrain:Multigrain:multigrain|multi grain'))),
  need('rice', 'rice', 'chawal|chaawal', 'चावल', 1000, 'g', {
    ...typed('Which rice?', null, opts('basmati:Basmati:basmati', 'regular:Everyday rice:sona masoori|kolam|regular|everyday')),
    reject: ['flour', 'bran', 'puffed', 'vinegar'],
  }),
  need('dal', 'dal|pulses', 'daal', 'दाल', 1000, 'g',
    typed('Which dal?', null, opts('toor:Toor (arhar):toor|arhar|tur', 'moong:Moong:moong|mung', 'chana:Chana:chana', 'masoor:Masoor:masoor', 'urad:Urad:urad'))),
  need('oil', 'oil|cooking oil|refined oil', 'tel|refined tel', 'तेल', 1000, 'ml', {
    ...typed('Which oil?', null, opts('mustard:Mustard:mustard|sarson|sarso|sarso ka|kachi ghani', 'sunflower:Sunflower:sunflower', 'soyabean:Soyabean:soyabean|soya', 'groundnut:Groundnut:groundnut|peanut')),
    reject: ['hair', 'massage'],
  }),
  need('ghee', 'ghee', 'desi ghee', 'घी', 500, 'ml',
    typed('Which ghee?', 'cow', opts('cow:Cow ghee:cow|gaay|gai', 'buffalo:Buffalo ghee:buffalo|bhains'))),
  need('sugar', 'sugar', 'cheeni|chini|shakkar', 'चीनी|शक्कर', 1000, 'g', {
    ...typed('Which sugar?', 'white', opts('white:White:white', 'brown:Brown:brown')),
    reject: ['free', 'syrup'],
  }),
  need('salt', 'salt', 'namak', 'नमक', 1000, 'g',
    typed('Which salt?', 'iodised', opts('iodised:Iodised:iodised|iodized', 'rock:Rock salt (sendha):rock|sendha', 'black:Black salt:black|kala'))),
  need('tea', 'tea|tea leaves', 'chai|chai patti|chai pati|patti', 'चाय|पत्ती', 250, 'g', {
    ...typed('Which tea?', 'leaf', opts('leaf:Tea leaves:leaf|leaves|loose', 'bags:Tea bags:bags|bag', 'green:Green tea:green')),
    reject: ['iced', 'masala'],
  }),
  need('bread', 'bread', 'double roti', 'ब्रेड', 1, 'pc',
    typed('Which bread?', null, opts('white:White:white', 'brown:Brown:brown|atta|wheat', 'multigrain:Multigrain:multigrain'))),
  need('eggs', 'eggs|egg', 'anda|ande|anday', 'अंडा|अंडे', 6, 'pc',
    typed('Which eggs?', 'white', opts('white:White:white', 'brown:Brown:brown|desi'))),
  need('curd', 'curd|yogurt|yoghurt', 'dahi', 'दही', 400, 'g',
    typed('Which curd?', 'plain', opts('plain:Plain:plain', 'greek:Greek:greek'))),
  need('biscuits', 'biscuits|biscuit|cookies', 'biskut', 'बिस्कुट', 1, 'pc',
    typed('Which biscuits?', null, opts('glucose:Glucose:glucose|gluco', 'marie:Marie:marie', 'cream:Cream:cream', 'salty:Salty:salty|namkeen|salted'))),
  need('soap', 'soap', 'sabun', 'साबुन', 1, 'pc',
    typed('Soap for what?', null, opts('bath:For bathing:bath|bathing|for bathing|nahane ka|nahane', 'dish:For dishes:dish|dishwash|bartan|dishes|for dishes', 'laundry:For clothes:laundry|kapde dhone ka|clothes|for clothes'))),
  need('detergent', 'detergent|washing powder|detergent powder', 'kapde dhone ka powder', '', 1000, 'g',
    typed('Which detergent?', 'powder', opts('powder:Powder:powder', 'liquid:Liquid:liquid'))),
];

// Names with nothing more to ask: [id, english, hinglish, hindi, quantity, unit]
const SIMPLE = [
  // dairy
  ['butter', 'butter', 'makhan|makkhan', 'मक्खन', 100, 'g'], ['paneer', 'paneer|cottage cheese', '', 'पनीर', 200, 'g'],
  ['cheese', 'cheese', '', '', 200, 'g'], ['cream', 'cream|fresh cream', 'malai', '', 250, 'ml'],
  ['buttermilk', 'buttermilk', 'chaas|chhachh', '', 500, 'ml'], ['lassi', 'lassi', '', '', 200, 'ml'], ['tofu', 'tofu', '', '', 200, 'g'],
  ['milk_powder', 'milk powder|dairy whitener', '', '', 500, 'g'],
  // flours, grains, pulses
  ['kala_chana', 'kala chana|black chana', 'kale chane', '', 500, 'g'],
  ['maida', 'maida|refined flour', '', 'मैदा', 500, 'g'], ['besan', 'besan|gram flour', '', 'बेसन', 500, 'g'],
  ['sooji', 'sooji|semolina', 'suji|rava|rawa', 'सूजी', 500, 'g'], ['poha', 'poha|flattened rice', '', '', 500, 'g'],
  ['sattu', 'sattu', '', '', 500, 'g'], ['daliya', 'daliya|broken wheat|wheat dalia', 'dalia', '', 500, 'g'], ['murmura', 'puffed rice', 'murmura|murmure|kurmura', '', 250, 'g'],
  ['sabudana', 'sabudana|sago', '', '', 500, 'g'], ['maize', 'maize|corn', 'makka|makki|bhutta', '', 500, 'g'],
  ['oats', 'oats', '', '', 500, 'g'], ['muesli', 'muesli', '', '', 500, 'g'], ['cornflakes', 'cornflakes|corn flakes', '', '', 500, 'g'],
  ['rajma', 'rajma|kidney beans', '', '', 500, 'g'], ['chana', 'chana|chickpeas', 'chane|channa', '', 500, 'g'],
  ['kabuli_chana', 'kabuli chana', 'chole|chhole', '', 500, 'g'], ['moong', 'moong', 'mung', '', 500, 'g'], ['urad', 'urad', '', '', 500, 'g'],
  ['lobia', 'lobia', 'lobhia', '', 500, 'g'], ['matki', 'matki', 'moth', '', 500, 'g'], ['soya_chunks', 'soya|soya chunks', 'soyabean badi', '', 200, 'g'],
  ['noodles', 'noodles', '', '', 1, 'pc'], ['maggi', 'maggi', '', '', 1, 'pc'], ['pasta', 'pasta|macaroni', '', '', 500, 'g'],
  ['vermicelli', 'vermicelli', 'sevai|seviyan', '', 400, 'g'],
  // spices and pantry
  ['turmeric', 'turmeric|turmeric powder', 'haldi|haldi powder', 'हल्दी', 100, 'g'],
  ['chilli', 'chilli', 'mirch|mirchi', 'मिर्च', 100, 'g'], ['red_chilli', 'red chilli powder|red chilli', 'lal mirch', '', 100, 'g'],
  ['coriander_powder', 'coriander powder', 'dhaniya powder|dhania powder', '', 100, 'g'],
  ['cumin', 'cumin|cumin seeds', 'jeera|zeera', 'जीरा', 100, 'g'], ['mustard_seeds', 'mustard seeds', 'rai|sarson', '', 100, 'g'],
  ['garam_masala', 'garam masala', '', '', 100, 'g'], ['amchur', 'mango powder', 'amchur|amchoor', '', 100, 'g'], ['hing', 'asafoetida', 'hing', '', 50, 'g'], ['ajwain', 'carom seeds', 'ajwain', '', 100, 'g'],
  ['saunf', 'fennel', 'saunf', '', 100, 'g'], ['cardamom', 'cardamom', 'elaichi|ilaichi', '', 50, 'g'], ['cloves', 'cloves', 'laung', '', 50, 'g'],
  ['black_pepper', 'black pepper|pepper', 'kali mirch', '', 100, 'g'], ['methi', 'methi|fenugreek', '', '', 100, 'g'],
  ['sesame', 'sesame|sesame seeds', 'til|safed til', '', 100, 'g'], ['jaggery', 'jaggery', 'gud|gur', '', 500, 'g'], ['honey', 'honey', 'shahad', '', 250, 'g'],
  ['jam', 'jam', '', '', 500, 'g'], ['ketchup', 'ketchup|tomato sauce|sauce', '', '', 500, 'g'], ['vinegar', 'vinegar', 'sirka', '', 500, 'ml'],
  ['papad', 'papad', 'papadum', '', 200, 'g'], ['pickle', 'pickle|mango pickle', 'achar|achaar', '', 500, 'g'],
  ['peanuts', 'peanuts|groundnuts', 'moongfali|mungfali', '', 500, 'g'], ['cashew', 'cashew|cashews', 'kaju', '', 200, 'g'],
  ['almonds', 'almonds', 'badam', '', 200, 'g'], ['raisins', 'raisins', 'kishmish', '', 200, 'g'], ['dates', 'dates', 'khajoor|khajur', '', 500, 'g'],
  ['makhana', 'makhana|fox nuts', '', '', 100, 'g'],
  // drinks and snacks
  ['coffee', 'coffee', '', '', 100, 'g'], ['cocoa', 'cocoa|cocoa powder', '', '', 100, 'g'], ['malt', 'malt|malt drink', '', '', 500, 'g'], ['bournvita', 'bournvita', '', '', 500, 'g'], ['horlicks', 'horlicks', '', '', 500, 'g'],
  ['juice', 'juice', '', '', 1000, 'ml'], ['cola', 'cola|coke|cold drink', '', '', 750, 'ml'], ['soda', 'soda', '', '', 750, 'ml'],
  ['water', 'water|water bottle', 'pani|paani', '', 1000, 'ml'], ['namkeen', 'namkeen|bhujia', 'sev', 'नमकीन', 200, 'g'],
  ['chips', 'chips', '', '', 1, 'pc'], ['chocolate', 'chocolate', '', '', 1, 'pc'], ['rusk', 'rusk|toast', '', '', 1, 'pc'],
  ['khakhra', 'khakhra', '', '', 200, 'g'], ['mathri', 'mathri', 'mathi', '', 200, 'g'], ['pav', 'pav', '', '', 1, 'pc'], ['bun', 'bun', '', '', 1, 'pc'],
  ['sausage', 'sausage|sausages', '', '', 1, 'pc'], ['salad', 'salad', '', '', 1, 'pc'],
  // vegetables and fruit
  ['pumpkin', 'pumpkin', 'kaddu|kashiphal', 'कद्दू', 1000, 'g'],
  ['radish', 'radish', 'mooli', '', 500, 'g'], ['coconut', 'coconut', 'nariyal', '', 1, 'pc'],
  ['curry_leaves', 'curry leaves', 'curry patta|kadi patta', '', 100, 'g'], ['beetroot', 'beetroot', 'chukandar', '', 500, 'g'],
  ['ice_cream', 'ice cream', '', '', 1, 'pc'],
  ['potato', 'potato|potatoes', 'aloo|aalu|alu', 'आलू', 1000, 'g'], ['onion', 'onion|onions', 'pyaz|pyaaz|kanda', 'प्याज', 1000, 'g'],
  ['tomato', 'tomato|tomatoes', 'tamatar', 'टमाटर', 500, 'g'], ['garlic', 'garlic', 'lehsun|lahsun', 'लहसुन', 100, 'g'],
  ['ginger', 'ginger', 'adrak', 'अदरक', 100, 'g'], ['coriander', 'coriander|coriander leaves', 'dhaniya|dhania|hara dhaniya|dhaniya patta|dhania patta', 'धनिया', 100, 'g'],
  ['mint', 'mint|mint leaves', 'pudina', '', 100, 'g'], ['green_chilli', 'green chilli', 'hari mirch', '', 100, 'g'],
  ['lemon', 'lemon|lime', 'nimbu', 'नींबू', 250, 'g'], ['cauliflower', 'cauliflower', 'gobhi|gobi|phool gobhi', 'गोभी', 500, 'g'],
  ['cabbage', 'cabbage', 'patta gobhi|bandh gobhi', '', 500, 'g'], ['okra', 'okra|ladyfinger|lady finger', 'bhindi', 'भिंडी', 500, 'g'],
  ['brinjal', 'brinjal|eggplant', 'baingan', '', 500, 'g'], ['bottle_gourd', 'bottle gourd', 'lauki|ghiya', '', 500, 'g'],
  ['spinach', 'spinach', 'palak', 'पालक', 250, 'g'], ['peas', 'peas|green peas', 'matar|hari matar', 'मटर', 500, 'g'], ['carrot', 'carrot|carrots', 'gajar', 'गाजर', 500, 'g'],
  ['cucumber', 'cucumber', 'kheera|khira|kakdi', '', 500, 'g'], ['capsicum', 'capsicum', 'shimla mirch|shimla', '', 250, 'g'],
  ['mushroom', 'mushroom|mushrooms', '', '', 200, 'g'], ['banana', 'banana|bananas', 'kela|kele', 'केला|केले', 6, 'pc'],
  ['apple', 'apple|apples', 'seb', 'सेब', 1000, 'g'], ['orange', 'orange|oranges', 'santra', '', 1000, 'g'], ['grapes', 'grapes', 'angoor', '', 500, 'g'],
  ['mango', 'mango|mangoes', 'aam', 'आम', 1000, 'g'], ['papaya', 'papaya', 'papita', '', 1, 'pc'], ['watermelon', 'watermelon', 'tarbooz', '', 1, 'pc'],
  ['melon', 'melon|muskmelon', 'kharbooja|kharbuja', '', 1, 'pc'],
  // home and body
  ['antiseptic', 'antiseptic liquid', '', '', 1, 'pc'],
  ['toothpaste', 'toothpaste', 'manjan', '', 1, 'pc'], ['toothbrush', 'toothbrush', '', '', 1, 'pc'], ['shampoo', 'shampoo', '', '', 1, 'pc'],
  ['hair_oil', 'hair oil', '', '', 1, 'pc'], ['handwash', 'handwash|hand wash', '', '', 1, 'pc'], ['toilet_cleaner', 'toilet cleaner', '', '', 1, 'pc'],
  ['floor_cleaner', 'floor cleaner', 'phenyl', '', 1, 'pc'], ['dishwash', 'dishwash|dishwash bar|dishwash liquid', '', '', 1, 'pc'],
  ['agarbatti', 'incense sticks', 'agarbatti', '', 1, 'pc'], ['matchbox', 'matchbox', 'machis', '', 1, 'pc'],
].map((row) => need(...row));

// Known when typed exactly, never offered as a near match: a slip such as "milok" means milk far more often.
const RARE = [need('milo', 'milo', '', '', 1, 'pc', { suggest: false })];

export const NEEDS = [...DETAILED, ...SIMPLE, ...RARE];

// The most a family of six buys at once, in the need's normal unit. More is asked about.
const MOST = {
  milk: 15000, atta: 30000, rice: 30000, dal: 10000, oil: 15000, ghee: 5000, sugar: 10000, salt: 5000, tea: 2000,
  bread: 10, eggs: 90, curd: 5000, biscuits: 48, soap: 24, detergent: 10000,
  butter: 2000, paneer: 3000, cream: 2000, buttermilk: 6000, maida: 5000, besan: 5000, sooji: 5000, poha: 5000,
  potato: 10000, onion: 10000, tomato: 6000, garlic: 1000, ginger: 1000, coriander: 1000, mint: 500, green_chilli: 1000,
  lemon: 2000, apple: 8000, mango: 10000, banana: 48, water: 60000, juice: 10000, cola: 12000,
  turmeric: 1000, chilli: 1000, red_chilli: 1000, coriander_powder: 1000, cumin: 1000, mustard_seeds: 1000,
  garam_masala: 500, hing: 200, ajwain: 500, saunf: 1000, cardamom: 500, cloves: 500, black_pepper: 500,
  maggi: 48, noodles: 30, pav: 48, chocolate: 40, chips: 30, matchbox: 30,
};
// Pieces of something normally sold by weight, where 20 is not yet a lot.
const MOST_PIECES = { lemon: 50 };
for (const n of NEEDS) {
  if (MOST[n.id]) n.normal.most = MOST[n.id];
  if (MOST_PIECES[n.id]) n.normal.mostPieces = MOST_PIECES[n.id];
}
// Types whose normal pack differs from the need's.
const TYPE_NORMAL = {
  salt: { black: { quantity: 100, most: 1000 }, rock: { quantity: 500, most: 3000 } },
  tea: { bags: { quantity: 1, unit: 'pc', most: 6 } },
};
for (const n of NEEDS) for (const o of n.detail?.options ?? []) if (TYPE_NORMAL[n.id]?.[o.id]) o.normal = TYPE_NORMAL[n.id][o.id];

// Brands and products that are clear as written: 'name|other name', the need if any, the type if the name settles it.
export const KNOWN = [
  ['parle g|parle-g', 'biscuits', 'glucose'], ['good day', 'biscuits'], ['monaco', 'biscuits', 'salty'], ['oreo', 'biscuits', 'cream'],
  ['lays|lay\'s', 'chips'], ['surf excel|ariel|tide|rin', 'detergent'], ['surf excel liquid|ariel liquid', 'detergent', 'liquid'],
  ['vim|vim bar|vim liquid', 'dishwash'], ['harpic', 'toilet_cleaner'], ['lizol', 'floor_cleaner'],
  ['colgate|pepsodent', 'toothpaste'], ['dettol soap|lifebuoy|lux|dove soap', 'soap', 'bath'], ['dettol handwash', 'handwash'],
  ['vanilla ice cream|chocolate ice cream', 'ice_cream'], ['cheese slices|cheese slice|cheese cubes', 'cheese'],
  ['marie gold|marie', 'biscuits', 'marie'], ['rin soap|rin bar|rin sabun', 'soap', 'laundry'],
  ['kurkure'], ['frooti'], ['peanut butter'], ['soya milk|soy milk'], ['chikki'], ['idli batter|dosa batter'],
  ['hari chutney|green chutney'], ['cat food'], ['dog food'], ['ensure'],
].flatMap(([names, need = null, type = null]) => names.split('|').map((name) => ({ name, need, type })));

// Brands, only used to notice a slip ("surf exel"). Being here or not never stops a search.
export const BRAND_NAMES = [
  'Surf Excel', 'Britannia', 'Kurkure', 'Colgate', 'Dettol', 'Harpic', 'Bisleri', 'Complan', 'Thums Up', 'Horlicks',
  'Bournvita', 'Nescafe', 'Haldiram', 'Aashirvaad', 'Patanjali', 'Saffola', 'Fortune', 'Nandini', 'Mother Dairy',
  'Pepsodent', 'Lifebuoy', 'Sunfeast', 'Kissan', 'Everest', 'Cadbury', 'Frooti', 'Maaza', 'Boroline', 'Tropicana', 'Vaseline',
];

// A kind of thing, not a thing: ask which, never search the word.
export const CATEGORIES = [
  { names: ['sabzi', 'sabji', 'subzi', 'sabjee', 'vegetable', 'vegetables'], needs: ['potato', 'onion', 'tomato', 'okra', 'cauliflower'] },
  { names: ['meetha', 'mitha', 'sweet', 'sweets'], needs: ['chocolate', 'jaggery', 'ice_cream', 'biscuits'] },
  { names: ['fruit', 'fruits', 'phal'], needs: ['banana', 'apple', 'orange', 'mango'] },
];
// Words that only say who a medicine is for or what it is for. With nothing else, no medicine was named.
export const UNNAMED_MEDICINE = ['medicine', 'medicines', 'dawai', 'dawaai', 'dawa', 'davai', 'दवाई', 'mummy', 'papa', 'mom', 'dad', 'dadi', 'dada', 'nani', 'nana', 'ke', 'ki', 'ka', 'liye', 'for', 'my', 'wali', 'bp', 'sugar', 'diabetes', 'thyroid', 'fever', 'bukhar', 'cough', 'khansi', 'cold', 'sardi', 'pain', 'dard', 'sir', 'pet', 'gas', 'ki dawai'];

// A brand alone that spans several needs: ask with the real choices.
const choices = (...list) => list.map((c) => { const [need, type = null] = c.split(':'); return { need, type }; });
export const BRAND_CHOICES = {
  amul: choices('milk', 'butter', 'cheese', 'curd', 'ghee'),
  britannia: choices('biscuits', 'bread'),
  parle: choices('biscuits', 'rusk'),
  tata: choices('salt', 'tea'),
  dettol: choices('soap:bath', 'antiseptic', 'handwash'),
  'dettol liquid': choices('antiseptic', 'handwash'),
};

// Brand names that settle the type by themselves. Only facts we are certain of.
export const BRAND_FACTS = {
  'amul gold': { need: 'milk', spec: { type: 'full_cream' } },
  'amul taaza': { need: 'milk', spec: { type: 'toned' } },
};

// Never guessed, never defaulted, never "any": the exact product is confirmed.
export const HARD_LINES = [
  {
    id: 'medicine',
    words: ['medicine', 'dawai', 'dawa', 'दवाई', 'tablet', 'tablets', 'capsule', 'capsules', 'syrup', 'ointment', 'insulin', 'inhaler', 'paracetamol', 'crocin', 'dolo', 'combiflam', 'disprin', 'aspirin', 'ibuprofen', 'cetirizine', 'azithromycin', 'metformin', 'pantoprazole', 'omeprazole', 'digene', 'volini', 'vicks', 'saridon', 'allegra', 'calpol'],
    pattern: /\d\s*(mg|mcg)\b/,
    ask: 'Please check the exact medicine name and strength.',
  },
  {
    id: 'baby_food',
    words: ['baby food', 'baby milk', 'infant formula', 'formula milk', 'cerelac', 'lactogen', 'nan pro', 'similac', 'nestum', 'farex', 'dexolac'],
    ask: 'Please check the exact baby food name and stage.',
  },
  {
    id: 'diapers',
    words: ['diaper', 'diapers', 'nappy', 'nappies', 'pampers', 'huggies', 'mamypoko'],
    ask: 'Please check the exact diaper name and size.',
  },
];
