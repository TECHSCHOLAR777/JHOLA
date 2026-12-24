import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseList, fmtQty, readLimits, unreadable, unreadLines } from '../lib/basket/parse.js';

const one = (text) => { const [i] = parseList(text); return [i.name, i.quantity, i.unit]; };

test('a leading decimal is a quantity, not list numbering', () => {
  assert.deepEqual(one('1.5 L coke'), ['coke', 1500, 'ml']);
  assert.deepEqual(one('1.5kg chawal'), ['rice', 1500, 'g']);
});

test('numbered and bulleted lists still lose their bullets', () => {
  const items = parseList('1. doodh 2 packet\n2) atta 5kg\n- maggi 4\n10. dahi');
  assert.deepEqual(items.map((i) => [i.name, i.quantity, i.unit]), [['milk', 1000, 'ml'], ['atta', 5000, 'g'], ['maggi', 4, 'pc'], ['curd', 1, 'pc']]);
  assert.deepEqual(one('1. 5 kg atta'), ['atta', 5000, 'g']);
});

test('fractions: 1/2, 1 1/2, ½', () => {
  assert.deepEqual(one('1/2 kg paneer'), ['paneer', 500, 'g']);
  assert.deepEqual(one('1 1/2 kg chawal'), ['rice', 1500, 'g']);
  assert.deepEqual(one('½ kg dahi'), ['curd', 500, 'g']);
});

test('multipliers: x 4, 4x, 2x500ml', () => {
  assert.deepEqual(one('coke 1.5 L x 4'), ['coke', 6000, 'ml']);
  assert.deepEqual(one('maggi x 4'), ['maggi', 4, 'pc']);
  assert.deepEqual(one('maggi 4x'), ['maggi', 4, 'pc']);
  assert.deepEqual(one('2x500ml amul taaza'), ['amul taaza', 1000, 'ml']);
});

test('Hindi quantity words: pao, aadha, dedh, dhai, sawa, kilo, litre', () => {
  assert.deepEqual(one('ek pao tamatar'), ['tomato', 250, 'g']);
  assert.deepEqual(one('do pao bhindi'), ['okra', 500, 'g']);
  assert.deepEqual(one('pao kilo adrak'), ['ginger', 250, 'g']);
  assert.deepEqual(one('aadha kilo pyaz'), ['onion', 500, 'g']);
  assert.deepEqual(one('dedh kilo aloo'), ['potato', 1500, 'g']);
  assert.deepEqual(one('dhai kilo atta'), ['atta', 2500, 'g']);
  assert.deepEqual(one('sawa litre doodh'), ['milk', 1250, 'ml']);
  assert.deepEqual(one('kilo aloo'), ['potato', 1000, 'g']);
  assert.deepEqual(one('1 kilo cheeni'), ['sugar', 1000, 'g']);
});

test('chai patti and chai pati are tea', () => {
  assert.deepEqual(one('chai patti 250g'), ['tea', 250, 'g']);
  assert.deepEqual(one('chai pati 250g'), ['tea', 250, 'g']);
});

test('dozens', () => {
  assert.deepEqual(one('dozen ande'), ['eggs', 12, 'pc']);
  assert.deepEqual(one('2 darjan ande'), ['eggs', 24, 'pc']);
  assert.deepEqual(one('aadha dozen kela'), ['banana', 6, 'pc']);
});

test('a big bare number stays in the name', () => {
  assert.deepEqual(one('dolo 650'), ['dolo 650', 1, 'pc']);
});

const all = (text) => parseList(text).map((i) => [i.name, i.quantity, i.unit]);
const asks = (text, re) => {
  const items = parseList(text);
  assert.equal(items.length, 1, text);
  assert.match(items[0].question ?? '', re, text);
  return items[0];
};

test('a clear line has no question', () => {
  for (const t of ['doodh 2 packet', 'atta 5kg', 'dolo 650', 'maggi']) assert.equal(parseList(t)[0].question, null, t);
});

test('negated lines are left out', () => {
  for (const t of ['doodh nahi chahiye, bread', 'mat lana doodh, bread', 'no milk, bread', 'doodh mat lana, bread', 'दूध नहीं चाहिए, bread']) {
    assert.deepEqual(all(t), [['bread', 1, 'pc']], t);
  }
});

test('"no sugar" products stay', () => {
  assert.deepEqual(all('no sugar biscuit').map((i) => i[0]), ['no sugar biscuits']);
  assert.deepEqual(all('no added sugar juice').map((i) => i[0]), ['no added sugar juice']);
});

test('a negation in the middle of a line asks', () => {
  asks('doodh nahi chahiye bread', /leave it out/i);
});

test('Hindi script', () => {
  assert.deepEqual(all('दूध 2 पैकेट, आटा 5 किलो'), [['milk', 1000, 'ml'], ['atta', 5000, 'g']]);
  assert.deepEqual(all('प्याज़ डेढ़ किलो और चीनी १ किलो। अंडे २'), [['onion', 1500, 'g'], ['sugar', 1000, 'g'], ['eggs', 2, 'pc']]);
  assert.deepEqual(all('दूध २ पैकेट आटा ५किलो'), [['milk', 1000, 'ml'], ['atta', 5000, 'g']]);
});

test('missing comma between two items', () => {
  assert.deepEqual(all('doodh 2 packet bread 1'), [['milk', 1000, 'ml'], ['bread', 1, 'pc']]);
  assert.deepEqual(all('atta 5kg chini 1kg'), [['atta', 5000, 'g'], ['sugar', 1000, 'g']]);
  assert.deepEqual(all('doodh 1 litre amul butter 100g'), [['milk', 1000, 'ml'], ['amul butter', 100, 'g']]);
});

test('one item is not split', () => {
  for (const t of ['milk 500ml x 3', 'amul butter 100g 2', '2 packet doodh', '7up 2 bottle', 'dolo 650 x2', 'tata 1kg namak', 'aashirvaad 5kg atta']) {
    assert.equal(parseList(t).length, 1, t);
    assert.equal(parseList(t)[0].question, null, t);
  }
});

test('a line that cannot be split safely asks', () => {
  asks('2 packet doodh 1 packet bread', /more than one item/i);
  asks('doodh 1 packet chocolate 2', /more than one item/i);
});

test('an amount is never capped: what was said is kept', () => {
  assert.deepEqual(all('doodh 1000 packet'), [['milk', 500000, 'ml']]);
  assert.deepEqual(all('maggi 100 packet'), [['maggi', 100, 'pc']]);
  assert.deepEqual(all('3 darjan ande'), [['eggs', 36, 'pc']]);
  assert.deepEqual(all('eggs 36, pav 40'), [['eggs', 36, 'pc'], ['pav', 40, 'pc']]);
});

test('one amount for several items is read as several items', () => {
  const each = [['potato', 1000, 'g'], ['onion', 1000, 'g'], ['tomato', 1000, 'g']];
  assert.deepEqual(all('aloo pyaz tamatar 1-1 kg'), each);
  assert.deepEqual(all('ek ek kilo aloo pyaz'), each.slice(0, 2));
  asks('aloo xyz 1-1 kg', /more than one item/i);
});

test('zero is left out, negative asks', () => {
  assert.deepEqual(all('doodh 0, bread'), [['bread', 1, 'pc']]);
  assert.equal(asks('doodh -2', /2/).quantity, 2);
});

test('choices and vague lines ask', () => {
  asks('doodh ya dahi', /^Which one: milk or curd\?$/);
  asks('milk or curd', /^Which one: milk or curd\?$/);
  asks('दूध या दही', /^Which one: milk or curd\?$/);
  asks('kuch namkeen', /which namkeen/i);
});

test('junk without letters or digits is dropped', () => {
  assert.deepEqual(all('???, bread, !!'), [['bread', 1, 'pc']]);
});

test('sava and aalu', () => {
  assert.deepEqual(all('sava kilo aloo'), [['potato', 1250, 'g']]);
  assert.deepEqual(all('aalu 1 kg'), [['potato', 1000, 'g']]);
});

test('duplicates are not merged', () => {
  assert.deepEqual(all('chini 2 kilo, chini 1 kilo'), [['sugar', 2000, 'g'], ['sugar', 1000, 'g']]);
});

test('display keeps kg and L where natural', () => {
  assert.equal(fmtQty(1500, 'g'), '1.5 kg');
  assert.equal(fmtQty(250, 'g'), '250 g');
  assert.equal(fmtQty(1000, 'ml'), '1 L');
  assert.equal(fmtQty(1250, 'ml'), '1.25 L');
  assert.equal(fmtQty(4, 'pc'), '4');
});

test('"do not send" is a refusal, not two of something', () => {
  assert.deepEqual(parseList('do not send bread, eggs 6').map((i) => i.name), ['eggs']);
});

test('a smaller unit right after joins the same amount', () => {
  const one = (t) => { const [i] = parseList(t); return [i.name, i.quantity, i.unit, i.question]; };
  assert.deepEqual(one('1 kg 500 g aloo'), ['potato', 1500, 'g', null]);
  assert.deepEqual(one('milk 1 l 500 ml'), ['milk', 1500, 'ml', null]);
});

test('polite words around a product are not part of its name', () => {
  const names = (t) => parseList(t).map((i) => [i.name, i.quantity]);
  assert.deepEqual(names('please get me half kg paneer'), [['paneer', 500]]);
  assert.deepEqual(names('mujhe doodh 1 litre chahiye'), [['milk', 1000]]);
  assert.deepEqual(names('i need bread 2, eggs 6 de do'), [['bread', 2], ['eggs', 6]]);
});

test('a long sentence is asked about, not bought', () => {
  assert.match(parseList('beta today the weather is very nice outside')[0].question, /not sure/);
});

// name, quantity, unit, brand, notBrand, pricePoint, exact
const row = (i) => [i.name, i.quantity, i.unit, i.brand, i.notBrand, i.pricePoint, i.exact];
const ROWS = {
  'cerelac stage 2': [['cerelac stage 2', 1, 'pc', null, [], null, true]],
  '7 up 2 bottle; vitamin b 12': [['7 up', 2, 'pc', '7 up', [], null, false], ['vitamin b12', 1, 'pc', null, [], null, true]],
  '7up 2 bottle': [['7 up', 2, 'pc', '7 up', [], null, false]],
  'dolo 650 2 strip': [['dolo 650', 2, 'pc', null, [], null, true]],
  'dolo 650': [['dolo 650', 1, 'pc', null, [], null, true]],
  'baby formula stage 2': [['baby formula stage 2', 1, 'pc', null, [], null, true]],
  '5 rupaye wali maggi': [['maggi', 1, 'pc', 'maggi', [], 5, false]],
  'aloo 20 rupaye ke': [['potato', 1, 'pc', null, [], 20, false]],
  '₹10 ka biscuit': [['biscuits', 1, 'pc', null, [], 10, false]],
  'milk but not amul': [['milk', 1, 'pc', null, ['amul'], null, false]],
  'doodh amul nahi mother dairy': [['mother dairy milk', 1, 'pc', 'mother dairy', ['amul'], null, false]],
  'peanut allergy, biscuit 2': [['biscuits', 2, 'pc', null, [], null, false]],
  'allergic to peanuts and gluten, biscuit 2': [['biscuits', 2, 'pc', null, [], null, false]],
  'not amul, bread': [['bread', 1, 'pc', null, [], null, false]],
  'bina pyaz lahsun wala masala': [['no onion no garlic masala', 1, 'pc', null, [], null, true]],
  'ढाई सौ ग्राम पनीर': [['paneer', 250, 'g', null, [], null, false]],
  'अर्धा किलो साखर': [['sugar', 500, 'g', null, [], null, false]],
  'aam papad': [['aam papad', 1, 'pc', null, [], null, false]],
  'kanda lasun masala': [['kanda lasun masala', 1, 'pc', null, [], null, false]],
  'mummy ki BP ki dawai': [['mummy ki bp ki dawai', 1, 'pc', null, [], null, true]],
  'sasta wala tel': [['oil', 1, 'pc', null, [], null, false]],
  'doodh for chai': [['milk', 1, 'pc', null, [], null, false]],
  'pooja ka ghee': [['ghee', 1, 'pc', null, [], null, false]],
  'same as last time': [],
  'आटा 5kg, doodh 2 packet': [['atta', 5000, 'g', null, [], null, false], ['milk', 1000, 'ml', null, [], null, false]],
  'sirf amul butter': [['amul butter', 1, 'pc', 'amul', [], null, true]],
};
for (const [text, want] of Object.entries(ROWS)) {
  test(`reads: ${text}`, () => {
    const items = parseList(text);
    assert.deepEqual(items.map(row), want);
    for (const i of items) assert.equal(i.allowSubstitute, !i.exact);
  });
}

test('amountGiven says whether an amount was written', () => {
  const given = (t) => parseList(t)[0].amountGiven;
  for (const t of ['atta 5kg', 'maggi 4', 'kilo aloo', 'dozen ande', 'dolo 650 2 strip']) assert.equal(given(t), true, t);
  for (const t of ['milk', 'dolo 650', 'cerelac stage 2', '5 rupaye wali maggi', 'aloo 20 rupaye ke']) assert.equal(given(t), false, t);
});

test('price points, medicines and "2 no." ask', () => {
  asks('5 rupaye wali maggi', /how (many|much)/i);
  asks('mummy ki BP ki dawai', /name and strength/i);
  const atta = asks('2 no. chakki atta 10kg', /2 packs/i);
  assert.deepEqual([...row(atta), atta.amountGiven], ['chakki atta', 10000, 'g', null, [], null, false, false]);
});

test('other scripts are not guessed at', () => {
  for (const t of ['চিনি ১ কেজি', 'দুধ লাগবে না', 'அரிசி 5 கிலோ', 'பால் வேண்டாம்']) {
    assert.equal(unreadable(t), true, t);
    const i = asks(t, /cannot read this yet/i);
    assert.deepEqual([...row(i), i.amountGiven], [t, 1, 'pc', null, [], null, false, false]);
  }
  for (const t of ['atta 5kg', 'दूध २ पैकेट', '???', '5']) assert.equal(unreadable(t), false, t);
});

test('list-level limits', () => {
  assert.deepEqual(readLimits('peanut allergy, biscuit 2'), { allergies: ['peanut'], notBrand: [], avoid: [], repeatLast: false });
  assert.deepEqual(readLimits('allergic to peanuts and gluten').allergies, ['peanuts', 'gluten']);
  assert.deepEqual(readLimits('मूंगफली से एलर्जी है').allergies, ['peanuts']);
  assert.deepEqual(readLimits('amul nahi chahiye, not spicy').notBrand, ['amul']);
  assert.deepEqual(readLimits('amul nahi chahiye, not spicy').avoid, ['spicy']);
  assert.equal(readLimits('same as last time').repeatLast, true);
  assert.deepEqual(readLimits('milk but not amul').notBrand, []);
});

test('ids are stable for the same text and position', () => {
  const ids = (t) => parseList(t).map((i) => i.id);
  assert.deepEqual(ids('milk, bread, milk'), ids('milk, bread, milk'));
  assert.equal(new Set(ids('milk, bread, milk')).size, 3);
});

const brief = (text) => parseList(text).map((i) => [i.name, i.quantity, i.unit, Boolean(i.question)]);

test('comma and "and" lists of allergens are all allergies', () => {
  const CASES = {
    'peanut, gluten allergy': ['peanut', 'gluten'],
    'peanut, gluten, soy allergy': ['peanut', 'gluten', 'soy'],
    'peanut, gluten and soy allergy': ['peanut', 'gluten', 'soy'],
    'peanut and gluten allergy': ['peanut', 'gluten'],
    'mujhe peanut, doodh se allergy hai': ['peanut', 'milk'],
    'allergic to peanuts, milk, eggs': ['peanuts', 'milk', 'eggs'],
  };
  for (const [text, want] of Object.entries(CASES)) {
    assert.deepEqual(brief(text), [], text);
    assert.deepEqual(readLimits(text).allergies, want, text);
  }
});

test('items next to an allergy are kept, and asked about when unclear', () => {
  assert.deepEqual(brief('peanut 1kg, gluten allergy'), [['peanut', 1000, 'g', true]]);
  assert.deepEqual(brief('bread, milk, peanut allergy'), [['bread', 1, 'pc', true], ['milk', 1, 'pc', true]]);
  assert.deepEqual(brief('peanut butter 1, peanut allergy'), [['peanut butter', 1, 'pc', true]]);
  assert.deepEqual(brief('biscuit 2, peanut allergy'), [['biscuits', 2, 'pc', false]]);
  assert.deepEqual(brief('bread\npeanut allergy'), [['bread', 1, 'pc', false]]);
  assert.deepEqual(brief('allergic to peanuts, milk 1 litre'), [['milk', 1000, 'ml', false]]);
});

test('names with a number in them are kept whole', () => {
  assert.deepEqual(brief('5 star chocolate 3'), [['5 star chocolate', 3, 'pc', false]]);
  assert.deepEqual(brief('3 roses tea 250g'), [['3 roses tea', 250, 'g', false]]);
  assert.deepEqual(brief('24 mantra atta 1kg'), [['24 mantra atta', 1000, 'g', false]]);
  assert.deepEqual(brief('maggi 2 minute noodles 4'), [['maggi 2 minute noodles', 4, 'pc', false]]);
});

test('"not this but that" and "anything but this brand"', () => {
  assert.deepEqual(brief('milk nahi chahiye but curd 1'), [['curd', 1, 'pc', false]]);
  assert.deepEqual(brief('no milk but curd 1'), [['curd', 1, 'pc', false]]);
  assert.deepEqual(parseList('amul ke alawa koi bhi doodh').map(row), [['milk', 1, 'pc', null, ['amul'], null, false]]);
  assert.equal(parseList('amul ke alawa koi bhi doodh')[0].question, null);
});

test('two amounts keep the first and ask', () => {
  assert.deepEqual(brief('atta 5 kg ya 10 kg'), [['atta', 5000, 'g', true]]);
  assert.deepEqual(brief('atta 5 ya 10 kg'), [['atta', 5000, 'g', true]]);
  assert.deepEqual(brief('maggi 2 or 4'), [['maggi', 2, 'pc', true]]);
  assert.equal(parseList('atta 5 kg ya 10 kg')[0].amountGiven, false);
});

test('a line that gives no item is reported', () => {
  assert.deepEqual(unreadLines('k'), ['k']);
  assert.deepEqual(unreadLines('bread, k, 5'), ['k', '5']);
  assert.deepEqual(unreadLines('no milk, peanut allergy, atta 0, bread'), []);
});
