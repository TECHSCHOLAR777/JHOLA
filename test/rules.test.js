import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTurn } from '../lib/assistant/agent.js';
import { makeTools } from '../lib/assistant/tools.js';
import { rulesModel } from '../lib/assistant/rules.js';
import { readHousehold } from '../evals/run.js';

function chat() {
  const started = [];
  const tools = makeTools({
    readList: readHousehold,
    startBasket: (list) => { started.push(list); return { id: 'job1' }; },
    getBasket: () => ({ status: 'running', result: null }),
  });
  let state = {};
  const send = async (text) => {
    const out = await runTurn({ state, text, tools, callModel: rulesModel });
    state = out.state;
    return out;
  };
  return { send, started, draft: () => state.draft };
}

test('reads a list, asks, then starts only on a clear yes', async () => {
  for (const yes of ['yes', 'OK', 'haan', 'theek hai', 'check prices', 'हाँ']) {
    const c = chat();
    const r = await c.send('doodh 1 litre, atta 5kg');
    assert.match(r.reply, /milk: 1 L\n- atta: 5 kg\nShall I check prices\?/);
    assert.equal(c.started.length, 0);
    await c.send(yes);
    assert.equal(c.started.length, 1, yes);
  }
});

test('status, a clear no and a yes with no list', async () => {
  const c = chat();
  assert.match((await c.send('yes')).reply, /no list yet/);
  await c.send('bread 2');
  const no = await c.send('nahi');
  assert.deepEqual(no.trace, []);
  assert.match((await c.send('what is the status')).reply, /No price check/);
  await c.send('yes');
  assert.match((await c.send('status')).reply, /still checking/);
  assert.equal(c.started.length, 1);
});

test('the answer to a question replaces only that item', async () => {
  const c = chat();
  assert.match((await c.send('toor dal or moong dal 1kg, bread 2')).reply, /^Which one/);
  await c.send('toor dal');
  assert.deepEqual(c.draft().map((i) => [i.name, i.quantity, i.unit, i.ask]), [['toor dal', 1000, 'g', null], ['bread', 2, 'pc', null]]);
});

test('yes confirms a changed amount, leave it out removes the item', async () => {
  const c = chat();
  await c.send('atta 5 kg ya 10 kg, bread 1');
  await c.send('yes');
  assert.deepEqual(c.draft().map((i) => [i.name, i.quantity, i.ask]), [['atta', 5000, null], ['bread', 1, null]]);

  const d = chat();
  await d.send('milk or curd, bread 1');
  await d.send('leave it');
  assert.deepEqual(d.draft().filter((i) => !i.leftOut).map((i) => i.name), ['bread']);
});

test('a question takes a one-tap or a typed answer, and blocks the check until then', async () => {
  const c = chat();
  assert.match((await c.send('atta 500 kg')).reply, /That is a lot.*\nYou can say: Yes, 500 kg, No, 5 kg, Leave it out\./);
  assert.match((await c.send('yes, check prices')).reply, /That is a lot/);
  await c.send('No, 5 kg');
  assert.equal(c.draft()[0].quantity, 5000);
  await c.send('yes');
  assert.equal(c.started.length, 1);

  const d = chat();
  assert.match((await d.send('cooking oil, bread 1')).reply, /^Which oil/);
  assert.match((await d.send('mustard')).reply, /Here is your list/);
  assert.equal(d.draft()[0].spec.type, 'mustard');
});

test('at most one tool call per message', async () => {
  const c = chat();
  for (const text of ['doodh 2', 'yes', 'yes', 'status', 'kuch biscuit', 'yes']) assert.ok((await c.send(text)).trace.length <= 1, text);
});
