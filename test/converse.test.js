import { test } from 'node:test';
import assert from 'node:assert/strict';
import { converse, hasSecret } from '../lib/assistant/converse.js';

const never = () => { throw new Error('model must not be called'); };
const says = (text) => async () => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn' });
const tools = { defs: [], run: never };

test('fixed questions are answered without the model', async () => {
  for (const text of ['hi', 'pay kar do', 'please pay for me']) {
    const r = await converse({ state: {}, text, tools, callModel: never });
    assert.equal(r.source, 'aiml', text);
  }
});

test('secrets never reach the model or the saved state', async () => {
  for (const text of ['cvv 123', 'my otp is 445566', 'otp: 4455 use it', '4111 1111 1111 1111', 'password is hunter2', 'mpin 1234']) {
    const r = await converse({ state: {}, text, tools, callModel: never });
    assert.match(r.reply, /do not share/i, text);
    assert.ok(!JSON.stringify(r.state).includes(text), text);
  }
});

test('addresses, phone-free lists and product sizes are not secrets', () => {
  for (const text of ['pin code 110001', 'pincode 110001', 'doodh 2, atta 5kg', 'dolo 650 x2', 'eggs 12 bread 400g', 'safety pin 2']) assert.equal(hasSecret(text), false, text);
});

test('anything else goes to the agent and is remembered', async () => {
  const r = await converse({ state: {}, text: 'cancel milk', tools, callModel: says('Removed milk?') });
  assert.equal(r.source, 'agent');
  assert.equal(r.state.that, 'Removed milk?');
  assert.equal(r.state.messages.length, 2);
});
