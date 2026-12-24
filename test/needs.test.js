import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEEDS, HARD_LINES, BRAND_FACTS, KNOWN, BRAND_CHOICES } from '../lib/needs/catalog.js';
import { resolve, isReady, openQuestions, scoreName, simplify, closeness } from '../lib/needs/resolve.js';
import { parseList } from '../lib/basket/parse.js';
import { TYPOS, REAL_WORDS, EVERYDAY_LISTS, FRESH_LISTS } from './fixtures/typos.js';

let n = 0;
const item = (name, extra = {}) => ({
  id: `i${++n}`, raw: name, name, quantity: 1, unit: 'pc', brand: null, notBrand: [], pricePoint: null, amountGiven: true, exact: false, ...extra,
});
const one = (name, extra, opts) => resolve([item(name, extra)], opts)[0];
const ids = (i) => i.ask.options.map((o) => o.id);
const answer = (it, id, opts = {}) => resolve([it], { ...opts, answers: { [it.id]: id } })[0];

test('catalogue has no missing data', () => {
  const seen = new Set();
  for (const need of NEEDS) {
    assert.ok(need.id && !seen.has(need.id), `id ${need.id}`);
    seen.add(need.id);
    assert.ok(need.names.en[0], `${need.id} english name`);
    assert.ok(need.normal.quantity > 0 && need.normal.most >= need.normal.quantity, `${need.id} normal`);
    assert.ok(['g', 'ml', 'pc'].includes(need.normal.unit), `${need.id} unit`);
    assert.ok(Array.isArray(need.reject), `${need.id} reject`);
    if (!need.detail) continue;
    const { ask, safe, options } = need.detail;
    assert.ok(ask && options.length > 1, `${need.id} detail`);
    for (const o of options) assert.ok(o.id && o.label && o.words?.every(Boolean), `${need.id} option ${o.id}`);
    assert.ok(safe === null || options.some((o) => o.id === safe), `${need.id} safe default`);
  }
  for (const g of HARD_LINES) assert.ok(g.id && g.ask && g.words.length, `hard line ${g.id}`);
  for (const [brand, fact] of Object.entries(BRAND_FACTS)) {
    assert.ok(NEEDS.find((x) => x.id === fact.need)?.detail.options.some((o) => o.id === fact.spec.type), brand);
  }
});

test('no two needs share a simplified spelling', () => {
  const owner = new Map();
  for (const need of NEEDS) {
    for (const name of Object.values(need.names).flat()) {
      const key = simplify(name);
      assert.ok(key, `${need.id}: "${name}" simplifies to nothing`);
      assert.ok(!owner.has(key) || owner.get(key) === need.id, `"${name}": ${owner.get(key)} and ${need.id}`);
      owner.set(key, need.id);
    }
  }
});

test('sound-alike spellings are sure; swapped letters count once', () => {
  for (const w of ['doodh', 'dudh', 'dhoodh', 'दूध', 'Milk']) assert.equal(one(w).need, 'milk', w);
  assert.equal(closeness('mlik', 'milk'), 0.75);
});

test('milok: asks name and type in one question', () => {
  const it = item('milok', { quantity: 2 });
  const [r] = resolve([it]);
  assert.equal(r.need, null);
  assert.equal(r.sure, 'likely');
  assert.equal(r.ask.about, 'name');
  assert.equal(r.ask.text, 'Did you mean milk?');
  assert.deepEqual(ids(r), ['milk:toned', 'milk:full_cream', 'milk:any', 'words', 'skip']);
  const done = answer(it, 'milk:toned');
  assert.deepEqual([done.need, done.spec, done.from.name, done.from.type, done.ask], ['milk', { type: 'toned' }, 'answer', 'answer', null]);
  const own = answer(it, 'words');
  assert.deepEqual([own.need, own.ask, own.name], [null, null, 'milok']);
  assert.equal(answer(it, 'skip').leftOut, true);
});

test('remembered words are not asked again', () => {
  const yes = one('milok', {}, { words: { milok: 'milk' } });
  assert.equal(yes.need, 'milk');
  assert.equal(yes.ask.about, 'detail');
  const no = one('milok', {}, { words: { milok: false } });
  assert.deepEqual([no.need, no.ask], [null, null]);
});

test('an answer that was not offered leaves the item open', () => {
  for (const bad of ['rice', 'milk:soya', 'qty:keep', '', 'milk:tonedx', 'constructor']) {
    assert.ok(answer(item('milk'), bad).ask, bad);
  }
  assert.ok(answer(item('milok'), 'milk').ask, 'bare need was not offered');
});

test('later questions carry earlier answers', () => {
  const it = item('milk', { quantity: 50000, unit: 'ml' });
  const [a] = resolve([it]);
  assert.equal(a.ask.about, 'amount');
  const b = answer(it, 'qty:normal');
  assert.equal(b.ask.about, 'detail');
  const c = answer(it, b.ask.options[0].id);
  assert.deepEqual([c.quantity, c.unit, c.spec.type, c.ask], [500, 'ml', 'toned', null]);
});

test('said, usual, brand fact and safe default', () => {
  const usuals = [{ need: 'milk', spec: { type: 'full_cream' } }];
  assert.deepEqual([one('toned milk', {}, { usuals }).from.type, one('toned milk').spec.type], ['said', 'toned']);
  assert.equal(one('milk', {}, { usuals }).from.type, 'usual');
  assert.equal(one('sugar').from.type, 'default');
  assert.equal(one('amul gold', { brand: 'amul' }).spec.type, 'full_cream');
  assert.equal(one('amul taaza', { brand: 'amul' }).spec.type, 'toned');
  assert.equal(one('amul gold milk', { brand: 'amul' }).spec.type, 'full_cream');
  assert.equal(one('amul milk', { brand: 'amul' }).ask.about, 'detail');
  assert.deepEqual([one('chana dal').need, one('chana dal').spec.type, one('chana').need], ['dal', 'chana', 'chana']);
  assert.ok(!ids(one('milk', { exact: true })).includes('milk:any'));
});

test('a product that only contains a need word is not that need', () => {
  for (const w of ['chocolate milk', 'rice flour', 'milk shake']) assert.equal(one(w).need, null, w);
});

test('hard lines: no suggestion, no default, no any', () => {
  for (const name of ['dolo 650', 'crocin', 'paracetmol', 'thyroxine 50 mcg', 'cerelac', 'cerelak', 'baby milk', 'pampers', 'cough syrup']) {
    const it = item(name);
    const [r] = resolve([it], { words: { [name]: 'milk' }, usuals: [{ need: 'milk', spec: { type: 'toned' } }] });
    assert.equal(r.hardLine, true, name);
    assert.deepEqual([r.need, r.spec, r.ask.about, ids(r)], [null, {}, 'exact', ['words', 'skip']], name);
    assert.equal(answer(it, 'words').ask, null);
  }
});

test('price point, doubtful amount, missing amount', () => {
  const it = item('aloo', { pricePoint: 20 });
  const [r] = resolve([it]);
  assert.equal(r.ask.about, 'amount');
  const done = answer(it, 'qty:500g');
  assert.deepEqual([done.quantity, done.unit, done.pricePoint, done.ask], [500, 'g', null, null]);
  assert.equal(one('eggs', { quantity: 100 }).ask.about, 'amount');
  const none = one('sugar', { amountGiven: false });
  assert.deepEqual([none.quantity, none.unit, none.from.amount], [1000, 'g', 'default']);
});

test('brand clash asks', () => {
  const it = item('milk', { brand: 'amul', notBrand: ['amul'] });
  assert.equal(resolve([it])[0].ask.about, 'exact');
  assert.deepEqual(answer(it, 'brand:keep').notBrand, []);
  assert.equal(answer(it, 'brand:other').brand, null);
});

test('avoided items are left out and say why', () => {
  for (const [name, avoid] of [['doodh', 'milk'], ['peanut butter', 'peanut'], ['aloo', 'potato']]) {
    const r = one(name, {}, { avoid: [avoid] });
    assert.equal(r.leftOut, true, name);
    assert.match(r.note, /family/);
    assert.equal(r.ask, null);
  }
});

test('the same need twice is joined under the first id', () => {
  const a = item('doodh', { quantity: 500, unit: 'ml' });
  const b = item('toned milk', { quantity: 1000, unit: 'ml' });
  const c = item('full cream milk', { quantity: 500, unit: 'ml' });
  const out = resolve([a, b, c], { usuals: [{ need: 'milk', spec: { type: 'toned' } }] });
  assert.deepEqual(out.map((i) => [i.id, i.quantity]), [[a.id, 1500], [c.id, 500]]);
  assert.equal(resolve([item('milk'), item('milk')]).length, 2, 'open items stay apart');
});

test('open questions: hard lines, name, amount, then type', () => {
  const out = resolve([item('milk'), item('aloo', { pricePoint: 20 }), item('milok'), item('crocin')]);
  assert.equal(isReady(out), false);
  assert.deepEqual(openQuestions(out).map((q) => q.about), ['exact', 'name', 'amount']);
  assert.equal(openQuestions(out, 9).length, 4);
  assert.equal(isReady(resolve([item('sugar')])), true);
});

test('inputs are not changed', () => {
  const list = [item('milok', { notBrand: ['x'] })];
  const copy = structuredClone(list);
  resolve(list, { answers: { [list[0].id]: 'milk:toned' } });
  assert.deepEqual(list, copy);
});

test('320 combinations keep the rules', () => {
  // [name word, detail word] per name level; each column is one detail side.
  const NAMES = {
    sure: { said: 'toned milk', usual: 'milk', default: 'sugar', open: 'milk' },
    likely: { said: 'toned milok', usual: 'milok', default: 'sugr', open: 'milok' },
    unsure: { said: 'toned mlk', usual: 'mlk', default: 'sgar', open: 'mlk' },
    unknown: { said: 'toned qzxv', usual: 'qzxv', default: 'qzxvb', open: 'qzxvc' },
  };
  const AMOUNTS = {
    said: {}, missing: { amountGiven: false }, price: { pricePoint: 20 }, doubtful: { quantity: 90000, unit: 'g' },
  };
  const LIMITS = {
    none: {}, only: { brand: 'amul' }, not: { notBrand: ['amul'] }, exact: { exact: true }, hard: {},
  };
  let count = 0;
  for (const [level, details] of Object.entries(NAMES)) {
    for (const [detail, word] of Object.entries(details)) {
      for (const [amount, a] of Object.entries(AMOUNTS)) {
        for (const [limit, l] of Object.entries(LIMITS)) {
          count++;
          const where = `${level}/${detail}/${amount}/${limit}`;
          const usuals = detail === 'usual' ? [{ need: 'milk', spec: { type: 'toned' } }] : [];
          const it = item(limit === 'hard' ? `${word} tablet` : word, { ...a, ...l });
          let [r] = resolve([it], { usuals });
          if (limit === 'hard') {
            assert.deepEqual([r.hardLine, r.need, r.spec, ids(r)], [true, null, {}, ['words', 'skip']], where);
          } else {
            if (level === 'likely' || level === 'unsure') assert.deepEqual([r.need, r.ask?.about], [null, 'name'], where);
            if (level === 'unknown') assert.deepEqual([r.need, r.asWritten, r.ask?.about ?? 'amount'], [null, true, 'amount'], where);
            if (amount === 'price' || amount === 'doubtful') assert.ok(r.ask, where);
            if (it.exact && r.ask) assert.ok(!ids(r).some((x) => x.endsWith(':any')), where);
          }
          // Tapping the first choice always ends, and never leaves a gap behind.
          let steps = 0;
          while (r.ask) {
            assert.ok(++steps <= 5, `${where}: does not finish`);
            assert.ok(ids(r).some((x) => x.endsWith('skip')), where);
            assert.ok(!/undefined|null|NaN/.test(JSON.stringify(r.ask)), where);
            r = answer(it, r.ask.options[0].id, { usuals });
          }
          assert.equal(isReady([r]), true, where);
          assert.equal(r.pricePoint, null, where);
          const need = NEEDS.find((x) => x.id === r.need);
          if (need?.detail) assert.ok(r.spec.type, where);
        }
      }
    }
  }
  assert.equal(count, 320);
});

test('typos: right need offered first, never corrected silently', () => {
  assert.ok(TYPOS.length >= 60);
  const missed = [];
  const silent = [];
  const sounded = []; // same sound as a known spelling: the design says accept these
  for (const [typed, meant] of TYPOS) {
    assert.ok(NEEDS.some((x) => x.id === meant), `label ${meant}`);
    const r = one(typed);
    const names = Object.values(NEEDS.find((x) => x.id === meant).names).flat();
    if (r.need === meant && names.some((s) => simplify(s) === simplify(typed))) sounded.push(typed);
    else if (r.need !== null) silent.push(`${typed} -> ${r.need}`);
    if (scoreName(typed).candidates[0]?.need !== meant) missed.push(`${typed} (${scoreName(typed).candidates[0]?.need ?? 'nothing'})`);
  }
  const rate = (TYPOS.length - missed.length) / TYPOS.length;
  console.log(`typos ${TYPOS.length}: first suggestion right ${(rate * 100).toFixed(1)}%, silent corrections ${silent.length}`);
  console.log(`missed: ${missed.join(', ')}`);
  console.log(`accepted as same-sounding, without asking: ${sounded.length} (${sounded.join(', ')})`);
  if (silent.length) console.log(`silent: ${silent.join(', ')}`);
  assert.equal(silent.length, 0, silent.join(', '));
  // Pinned: widening the sound rules must not quietly swallow more slips.
  assert.deepEqual(sounded, ['haldee powder', 'nimboo', 'panir']);
  assert.ok(rate >= 0.9, `rate ${rate}`);
});

test('real words are not turned into something else', () => {
  assert.ok(REAL_WORDS.length >= 40);
  const wrong = [];
  for (const w of REAL_WORDS) {
    const r = one(w);
    const own = NEEDS.find((x) => x.id === r.need);
    const kept = r.need ? Object.values(own.names).flat().some((s) => simplify(s) === simplify(w)) : r.sure === 'unknown';
    if (!kept) wrong.push(`${w} -> ${r.need ?? scoreName(w).candidates[0]?.need}`);
  }
  console.log(`real words ${REAL_WORDS.length}: changed or "did you mean" ${wrong.length} ${wrong.join(', ')}`);
  assert.deepEqual(wrong, []);
});

test('25 items resolve in under 50 ms', () => {
  const list = Array.from({ length: 25 }, (_, i) => item(TYPOS[i * 2][0]));
  resolve(list); // warm up
  // Processor time, not clock time: the other test files run at the same time and steal the CPU.
  const start = process.cpuUsage();
  for (let i = 0; i < 20; i++) resolve(list);
  const used = process.cpuUsage(start);
  const ms = (used.user + used.system) / 1000 / 20;
  assert.ok(ms < 50, `${ms} ms`);
});

test('everyday lists need no question', () => {
  assert.ok(EVERYDAY_LISTS.length >= 40);
  const asked = [];
  let lists = 0;
  for (const text of EVERYDAY_LISTS) {
    const open = resolve(parseList(text)).filter((i) => i.ask);
    if (open.length) lists++;
    asked.push(...open.map((i) => `${i.name}: ${i.ask.text}`));
  }
  console.log(`everyday lists ${EVERYDAY_LISTS.length}: needless questions in ${lists} (${((lists / EVERYDAY_LISTS.length) * 100).toFixed(0)}%), ${asked.length} items`);
  assert.deepEqual(asked, []);
});

test('known names point at real needs and types', () => {
  const byId = new Map(NEEDS.map((x) => [x.id, x]));
  const check = ({ need, type }, where) => {
    if (need === null) return;
    assert.ok(byId.has(need), where);
    if (type) assert.ok(byId.get(need).detail.options.some((o) => o.id === type), where);
  };
  for (const k of KNOWN) check(k, k.name);
  for (const [brand, list] of Object.entries(BRAND_CHOICES)) for (const c of list) check(c, brand);
  assert.equal(one('parle g').spec.type, 'glucose');
  assert.equal(one('parle g biscuit').need, 'biscuits');
  assert.equal(one('dettol soap', { brand: 'dettol' }).spec.type, 'bath');
  assert.equal(one('pampers').hardLine, true);
});

test('a brand that spans several needs asks with the real choices', () => {
  const it = item('amul', { brand: 'amul' });
  const [r] = resolve([it]);
  assert.equal(r.ask.text, 'Which amul product?');
  assert.ok(ids(r).includes('milk') && ids(r).includes('butter'));
  assert.equal(answer(it, 'butter').ask, null);
  assert.equal(answer(it, 'milk').ask.about, 'detail');
  assert.deepEqual(ids(one('parle', { brand: 'parle' })), ['biscuits', 'rusk', 'words', 'skip']);
  assert.equal(one('sattu').need, 'sattu');
  const d = item('dettol', { brand: 'dettol' });
  assert.deepEqual(ids(resolve([d])[0]), ['soap', 'antiseptic', 'handwash', 'words', 'skip']);
  assert.equal(answer(d, 'soap').spec.type, 'bath');
  assert.equal(one('amul', { brand: 'amul' }).asWritten, undefined);
});

test('one shared word of a longer phrase is not a suggestion', () => {
  for (const w of ['tomato soup', 'kala jamun', 'green pepper sauce', 'coconut oil']) {
    assert.deepEqual(scoreName(w).candidates, [], w);
  }
  assert.equal(one('refined oil').need, 'oil');
  assert.equal(one('refined tel').ask.about, 'detail');
});

test('a lot means unusual for a family of six', () => {
  for (const [name, quantity, unit] of [['eggs', 24, 'pc'], ['atta', 25000, 'g'], ['banana', 24, 'pc'], ['water', 40000, 'ml'], ['toned milk', 12000, 'ml']]) {
    assert.equal(one(name, { quantity, unit }).ask, null, name);
  }
  for (const [name, quantity, unit] of [['toned milk', 50000, 'ml'], ['hing', 1000, 'g'], ['coriander', 5000, 'g']]) {
    assert.equal(one(name, { quantity, unit }).ask?.about, 'amount', name);
  }
});

test('price point choices and normal pack fit the item', () => {
  const choices = (name) => ids(one(name, { pricePoint: 20 })).slice(0, -1);
  assert.deepEqual(choices('dhaniya'), ['qty:50g', 'qty:100g', 'qty:250g']);
  assert.deepEqual(choices('paneer'), ['qty:100g', 'qty:250g', 'qty:500g']);
  assert.deepEqual(choices('aloo'), ['qty:250g', 'qty:500g', 'qty:1000g']);
  assert.deepEqual(choices('kala salt'), ['qty:50g', 'qty:100g', 'qty:250g']);
  assert.equal(one('kala salt', { amountGiven: false }).quantity, 100);
});

test('fresh lists: nothing asked and nothing silently misread', () => {
  assert.ok(FRESH_LISTS.length >= 40);
  let lists = 0;
  const asked = [];
  const wrong = [];
  for (const [text, want] of FRESH_LISTS) {
    const out = resolve(parseList(text));
    const open = out.filter((i) => i.ask);
    if (open.length) lists++;
    asked.push(...open.map((i) => `${i.name}: ${i.ask.text}`));
    const left = want.split(' ').map((w) => w.split(':'));
    for (const i of out.filter((x) => !x.ask)) {
      const key = (i.need ?? i.name).replace(/ /g, '_');
      const at = left.findIndex(([k, q]) => k === key && (q === '*' || Number(q) === i.quantity));
      if (at < 0) wrong.push(`${text} -> ${key}:${i.quantity}`);
      else left.splice(at, 1);
    }
  }
  console.log(`fresh lists ${FRESH_LISTS.length}: needless questions in ${lists} (${asked.length} items), silent mistakes ${wrong.length}`);
  assert.deepEqual(wrong, []);
  // "moli" (puja thread) is one letter from mooli: a near match, which still asks.
  assert.deepEqual(asked, ['moli: Did you mean radish?']);
});

test('unknown words are searched as written, marked for confirming', () => {
  for (const name of ['bisleri', 'complan', 'gulab jamun mix', 'thums up', 'qzxv']) {
    const r = one(name);
    assert.deepEqual([r.ask, r.asWritten, r.sure, r.need, r.note], [null, true, 'unknown', null, 'Searching these exact words'], name);
    assert.equal(isReady([r]), true);
  }
  for (const name of ['q', '12', '<b>x</b>', 'http://x.in', 'one two three four five six seven', 'potato 2-3 kg', 'diya 100', 'potato onion tomato']) {
    assert.ok(one(name).ask, name);
  }
  assert.equal(one('sugar').asWritten, undefined);
  assert.ok(one('qzxv tablet').ask, 'hard line');
});

test('a slip in a brand asks', () => {
  for (const [name, brand, fixed] of [['surf exel', 'Surf Excel', 'surf excel'], ['brittania marie', 'Britannia', 'britannia marie'], ['kurkre', 'Kurkure', 'kurkure']]) {
    const it = item(name);
    const [r] = resolve([it]);
    assert.equal(r.ask?.text, `Did you mean ${brand}?`, name);
    const yes = answer(it, ids(r)[0]);
    assert.deepEqual([yes.name, yes.ask], [fixed, null], name);
    assert.equal(answer(it, 'words').name, name);
  }
});

test("the reader's question is never lost", () => {
  for (const text of ['doodh -2', 'atta 5 kg ya 10 kg', 'doodh 1 packet chocolate 2', 'kuch namkeen', 'doodh nahi chahiye bread', 'milk or curd', 'peanut butter 1, peanut allergy']) {
    const [read] = parseList(text);
    assert.ok(read.question, text);
    const [r] = resolve([read]);
    assert.ok(r.ask, text);
    assert.ok(r.ask.text.includes(read.question), `${text}: ${r.ask.text}`);
  }
  const [two] = parseList('doodh 1 packet chocolate 2');
  assert.deepEqual(resolve([two])[0].ask.options.map((o) => o.id), ['skip'], 'never searched as one product');
  const [either] = parseList('milk or curd');
  const picked = answer(either, resolve([either])[0].ask.options[1].id);
  assert.equal(picked.need, 'curd');
  const [amounts] = parseList('atta 5 kg ya 10 kg');
  assert.equal(answer(amounts, 'ok').quantity, 5000);
});

test('named Indian items', () => {
  const read = (text) => resolve(parseList(text)).map((i) => [i.need, i.spec.type ?? null, i.ask?.text ?? null]);
  assert.deepEqual(read('dhaniya patta'), [['coriander', null, null]]);
  assert.deepEqual(read('kaddu'), [['pumpkin', null, null]]);
  assert.deepEqual(read('safed til'), [['sesame', null, null]]);
  assert.deepEqual(read('achar aam ka'), [['pickle', null, null]]);
  assert.deepEqual(read('rin sabun'), [['soap', 'laundry', null]]);
});

test('a kind of thing asks which one, and a medicine is never guessed', () => {
  const read = (text) => resolve(parseList(text))[0];
  for (const text of ['sabzi', 'kuch meetha']) {
    const r = read(text);
    assert.equal(r.ask?.about, 'name', text);
    assert.match(r.ask.text, /^Which /, text);
    assert.ok(r.ask.options.length > 2 && !r.ask.options.some((o) => o.id.endsWith('words')), text);
  }
  const [item] = parseList('sabzi 1kg');
  const chosen = resolve([item], { answers: { [item.id]: 'cat:potato' } })[0];
  assert.deepEqual([chosen.need, chosen.quantity, chosen.unit, chosen.ask], ['potato', 1000, 'g', null]);
  const medicine = read('mummy ke liye dawai');
  assert.match(medicine.ask.text, /^Which medicine\?/);
  assert.deepEqual(medicine.ask.options.map((o) => o.id), ['skip']);
  assert.ok(read('crocin tablet').ask.options.length > 1, 'a named medicine can still be confirmed');
});

test('a misspelt Aashirvaad and "mirch hari" are read', () => {
  const [atta] = parseList('ashirwad aata');
  assert.deepEqual([atta.name, atta.brand], ['aashirvaad atta', 'aashirvaad']);
  assert.equal(parseList('mirch hari')[0].name, 'green chilli');
});
