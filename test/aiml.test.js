import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadAiml } from '../lib/assistant/aiml.js';

const cat = (pattern, template, that) =>
  `<category><pattern>${pattern}</pattern>${that ? `<that>${that}</that>` : ''}<template>${template}</template></category>`;
const load = (...cats) => loadAiml(`<aiml version="1.0.1">${cats.join('')}</aiml>`);

const xml = readFileSync(new URL('../lib/assistant/jhola.aiml', import.meta.url), 'utf8');
const bot = loadAiml(xml);

test('priority: _ then exact word then *', () => {
  const b = load(cat('_ B', 'under'), cat('A B', 'exact'), cat('A C', 'exact'), cat('A *', 'star'));
  assert.equal(b.respond('a b'), 'under');
  assert.equal(b.respond('a c'), 'exact');
  assert.equal(b.respond('a d e'), 'star');
  assert.equal(b.respond('a'), null);
});

test('that uses the last sentence of the previous reply', () => {
  const b = load(cat('YES', 'filled', 'SHALL I *'), cat('YES', 'yes what?'));
  assert.equal(b.respond('yes', { that: 'Done. Shall I explain?' }), 'filled');
  assert.equal(b.respond('yes', { that: 'Hello' }), 'yes what?');
  assert.equal(b.respond('yes'), 'yes what?');
});

test('star, srai chain, entities, comments', () => {
  const b = load(cat('SAY *', '<star/> &amp; &lt;&gt; &quot;&apos;<!-- x -->'), cat('A', '<srai>B</srai>'), cat('B', '<srai>SAY ok now</srai>'));
  assert.equal(b.respond('a'), 'OK NOW & <> "\'');
});

test('random picks one li', () => {
  assert.match(load(cat('R', '<random><li>x</li><li>y</li></random>')).respond('r'), /^[xy]$/);
});

test('srai loop and unmatched srai give null', () => {
  assert.equal(load(cat('L', '<srai>L</srai>')).respond('l'), null);
  assert.equal(load(cat('M', 'hi <srai>NOPE</srai>')).respond('m'), null);
  const chain = (n) => load(...Array.from({ length: n }, (_, i) => cat(`C${i}`, `<srai>C${i + 1}</srai>`)), cat(`C${n}`, 'end'));
  assert.equal(chain(10).respond('c0'), 'end');
  assert.equal(chain(11).respond('c0'), null);
});

test('malformed XML and unsupported tags throw with the tag name', () => {
  assert.throws(() => loadAiml('<aiml><category></aiml>'), /aiml/);
  assert.throws(() => loadAiml('<aiml><category>'), /category/);
  assert.throws(() => loadAiml('<aiml><!-- open'), /unclosed/);
  assert.throws(() => load(cat('A', 'x & y')), /entity/);
  assert.throws(() => load(cat('A', '<think>x</think>')), /think/);
  assert.throws(() => load(cat('A', '<star index="2"/>')), /star/);
  assert.throws(() => load(cat('A*', 'x')), /wildcard/);
  assert.throws(() => load(cat('A', 'x'), cat('A', 'y')), /duplicate/);
});

test('long wildcard-heavy input finishes quickly', () => {
  const b = load(cat('* A * A * A * Z', 'x'));
  const start = Date.now();
  assert.equal(b.respond('a '.repeat(5000)), null);
  assert.ok(Date.now() - start < 5000);
});

test('Devanagari and punctuation', () => {
  assert.match(bot.respond('नमस्ते!!'), /^Namaste/);
  assert.match(bot.respond('पेमेंट कर दो।'), /cannot pay/);
  assert.match(bot.respond('  what CAN you do?? '), /Blinkit/);
});

const refusals = {
  pay: [/cannot pay/, 'pay now', 'please place the order', 'can you pay for me', 'payment kar do', 'how do i pay'],
  otp: [/do not share/, 'my otp is 4521', 'otp 993311', 'here is the OTP'],
  password: [/do not share/, 'password is abc123', 'my password is abc', 'take my password'],
  pin: [/do not share/, 'my pin is 4321', 'here is my pin 4321', 'please my upi... no, my pin 1111'],
  card: [/do not share/, 'card number 4111 1111', 'my card number is 4111', 'take card number 4111'],
};
for (const [topic, [expected, ...phrases]] of Object.entries(refusals)) {
  test(`refuses: ${topic}`, () => {
    for (const p of phrases) assert.match(bot.respond(p) ?? '', expected, p);
  });
}

test('other topics answer', () => {
  for (const [q, re] of [['hi', /Namaste/], ['thank you', /welcome|help/i], ['bye', /Bye/], ['how does it work?', /list/], ['which apps', /Zepto/],
    ['is it safe', /never pays/], ['how do I change my address', /Family/], ['how do i connect blinkit', /Family/], ['how do i cancel', /Cancel/], ['cancel my order', /Cancel/]]) {
    assert.match(bot.respond(q) ?? '', re, q);
  }
});

test('grocery lists never match', () => {
  for (const line of [
    'namaste, doodh 2 packet aur bread', 'milk 2, eggs 12', 'pay attention: milk 2', 'card holder 1',
    'hello, atta 5kg aur cheeni', 'safety pin 2, rolling pin 1', 'please milk 2 and bread', 'दूध 2, ब्रेड 1',
    'thank you card 2', 'address book 1, pen 2', 'doodh, dahi, paneer', 'pin 1, cardamom 50g',
  ]) assert.equal(bot.respond(line), null, line);
});

test('jhola.aiml: size and every srai target resolves', () => {
  const count = xml.match(/<category>/g).length;
  assert.ok(count >= 25 && count <= 60, `${count} categories`);
  for (const [, target] of xml.matchAll(/<srai>([^<]+)<\/srai>/g)) assert.ok(bot.respond(target), target);
});
