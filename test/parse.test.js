import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseList, fmtQty } from '../lib/basket/parse.js';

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

test('clamped amounts name the amount used', () => {
  assert.equal(asks('doodh 1000 packet', /50 L/).quantity, 50000);
  assert.equal(asks('maggi 100 packet', /30/).quantity, 30);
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
