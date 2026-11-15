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

test('display keeps kg and L where natural', () => {
  assert.equal(fmtQty(1500, 'g'), '1.5 kg');
  assert.equal(fmtQty(250, 'g'), '250 g');
  assert.equal(fmtQty(1000, 'ml'), '1 L');
  assert.equal(fmtQty(1250, 'ml'), '1.25 L');
  assert.equal(fmtQty(4, 'pc'), '4');
});
