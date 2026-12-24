import test from 'node:test';
import assert from 'node:assert/strict';
import { runTurn } from '../lib/assistant/agent.js';
import { makeTools } from '../lib/assistant/tools.js';
import { callModel, assistantReady } from '../lib/assistant/model.js';

const say = (text) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });
let n = 0;
const use = (...calls) => ({
  stop_reason: 'tool_use',
  content: calls.map(([name, input = {}]) => ({ type: 'tool_use', id: `t${++n}`, name, input })),
});
const script = (...replies) => {
  const seen = [];
  const fn = async (req) => {
    seen.push(req);
    const r = replies.shift();
    if (r instanceof Error) throw r;
    return r;
  };
  fn.seen = seen;
  return fn;
};
const setup = (items = [{ name: 'milk', quantity: 1, unit: 'pc' }]) => {
  const started = [];
  const tools = makeTools({
    readList: () => structuredClone(items),
    startBasket: (list) => { started.push(list); return { id: `job${started.length}` }; },
    getBasket: (id) => ({ id, status: 'running', result: null }),
  });
  return { tools, started };
};
const results = (state) => state.messages.flatMap((m) => (m.role === 'user' && Array.isArray(m.content) ? m.content : []));
const turn = (tools, state, model, text = 'doodh') => runTurn({ state, text, tools, callModel: model });

test('happy path over two turns', async () => {
  const { tools, started } = setup();
  const a = await turn(tools, {}, script(use(['read_list', { text: 'doodh' }]), say('1 milk. Check prices?')));
  assert.equal(a.reply, '1 milk. Check prices?');
  assert.equal(a.state.draftTurn, 1);
  const b = await turn(tools, JSON.parse(JSON.stringify(a.state)), script(use(['check_prices']), use(['basket_status']), say('Checking.')), 'yes');
  assert.equal(started.length, 1);
  assert.equal(b.state.jobId, 'job1');
  assert.equal(b.state.draft, null);
  assert.deepEqual(b.trace, [{ tool: 'check_prices', result: 'ok' }, { tool: 'basket_status', result: 'ok' }]);
});

test('check_prices refused in the turn the list was read; several calls in one reply', async () => {
  const { tools, started } = setup();
  const model = script(use(['read_list', { text: 'doodh' }], ['check_prices']), say('ok'));
  const a = await turn(tools, {}, model);
  assert.equal(started.length, 0);
  assert.deepEqual(a.trace.map((t) => t.result), ['ok', 'refused']);
  const sent = model.seen[1].messages;
  assert.deepEqual(sent.at(-1).content.map((r) => r.tool_use_id), sent.at(-2).content.map((u) => u.id));
});

test('unresolved question refuses the price check', async () => {
  const { tools, started } = setup([{ name: 'dal', ask: { about: 'detail', text: 'Which dal?', options: [] } }]);
  const a = await turn(tools, {}, script(use(['read_list', { text: 'dal' }]), say('Which dal?')));
  assert.equal(a.state.draft[0].ask.text, 'Which dal?');
  const b = await turn(tools, a.state, script(use(['check_prices']), say('Which dal?')), 'yes');
  assert.equal(b.trace[0].result, 'refused');
  assert.equal(started.length, 0);
});

test('second start in one turn refused', async () => {
  const { tools, started } = setup();
  const state = { messages: [], turn: 1, draft: [{ name: 'milk' }], draftTurn: 1 };
  const a = await turn(tools, state, script(use(['check_prices'], ['check_prices']), say('ok')), 'yes');
  assert.deepEqual(a.trace.map((t) => t.result), ['ok', 'refused']);
  assert.equal(started.length, 1);
});

test('unknown tool and throwing tool become short error results', async () => {
  const tools = makeTools({ readList: () => { throw new Error('secret detail'); }, startBasket() {}, getBasket() {} });
  const a = await turn(tools, {}, script(use(['pay_now'], ['toString'], ['read_list', { text: 'x' }]), say('ok')));
  assert.deepEqual(a.trace.map((t) => t.result), ['error', 'error', 'error']);
  assert.ok(results(a.state).every((r) => r.is_error && !r.content.includes('secret')));
  assert.deepEqual(tools.defs.map((d) => d.name), ['read_list', 'check_prices', 'basket_status']);
});

test('loop stops after six model calls', async () => {
  const { tools } = setup();
  const model = script(...Array.from({ length: 10 }, () => use(['basket_status'])));
  const a = await turn(tools, {}, model);
  assert.equal(model.seen.length, 6);
  assert.match(a.reply, /could not finish/);
  assert.equal(a.state.messages.at(-1).role, 'assistant');
});

test('model failure leaves the state unchanged', async () => {
  const { tools } = setup();
  const state = { messages: [], turn: 3, draft: [{ name: 'milk' }], draftTurn: 3, jobId: null };
  const before = structuredClone(state);
  const a = await turn(tools, state, script(use(['read_list', { text: 'atta' }]), new Error('down')));
  assert.deepEqual(a.state, before);
  assert.deepEqual(state, before);
});

test('model failure after a paid start keeps the job, so it cannot start twice', async () => {
  const { tools } = setup();
  const state = { messages: [], turn: 1, draft: [{ name: 'milk' }], draftTurn: 1, jobId: null };
  const a = await turn(tools, state, script(use(['check_prices']), new Error('down')), 'yes');
  assert.equal(a.state.jobId, 'job1');
  assert.equal(a.state.draft, null);
});

test('a cut-off tool call is not kept in history', async () => {
  const { tools } = setup();
  const cut = { ...use(['check_prices']), stop_reason: 'max_tokens' };
  const a = await turn(tools, {}, script(cut));
  assert.ok(!JSON.stringify(a.state.messages).includes('tool_use'));
});

test('trimming keeps tool pairs, starts with the user, drops old thinking; text is capped', async () => {
  const { tools } = setup();
  let state = {};
  for (let i = 0; i < 9; i++) {
    const first = use(['basket_status'], ['basket_status']);
    first.content.unshift({ type: 'thinking', thinking: '', signature: 's' });
    ({ state } = await turn(tools, state, script(first, say('ok')), 'x'.repeat(5000)));
    const msgs = state.messages;
    assert.ok(msgs.length <= 20);
    assert.equal(msgs[0].role, 'user');
    assert.equal(msgs[0].content.length, 2000);
    msgs.forEach((m, j) => {
      if (!Array.isArray(m.content)) return;
      const ids = m.content.filter((b) => b.type === 'tool_use').map((b) => b.id);
      if (ids.length) assert.deepEqual(msgs[j + 1].content.map((r) => r.tool_use_id), ids);
    });
  }
  // The turn just added may still carry thinking; everything kept at the last trim may not.
  assert.ok(!JSON.stringify(state.messages).includes('"thinking"'));
});

test('model errors have a code and never the key', async (t) => {
  const saved = process.env.ANTHROPIC_API_KEY;
  t.after(() => { if (saved === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = saved; });
  delete process.env.ANTHROPIC_API_KEY;
  assert.equal(assistantReady(), false);
  await assert.rejects(callModel({}), { code: 'NO_KEY' });

  const key = 'sk-test-SECRET';
  process.env.ANTHROPIC_API_KEY = key;
  assert.equal(assistantReady(), true);
  const clean = (code) => (err) => err.code === code && !`${err.message}${err.stack}${JSON.stringify(err)}`.includes(key) && !err.cause;
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new Error(`bad header ${key}`); });
  await assert.rejects(callModel({ messages: [] }), clean('NETWORK'));
  fetchMock.mock.mockImplementation(async () => new Response(`echo ${key}`, { status: 401 }));
  await assert.rejects(callModel({ messages: [] }), clean('HTTP_401'));
  fetchMock.mock.mockImplementation(async (url, init) => {
    assert.equal(JSON.parse(init.body).model, 'claude-haiku-5-5');
    return Response.json(say('hi'));
  });
  assert.deepEqual(await callModel({ messages: [] }), say('hi'));
});

test('a streamed reply is rebuilt whole, text passed on as it arrives', async (t) => {
  const events = [
    { type: 'message_start', message: {} },
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'hm' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig' } },
    { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'नम' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'स्ते' } },
    { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'a', name: 'read_list', input: {} } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"text":"doo' } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: 'dh"}' } },
    { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
    { type: 'message_stop' },
  ];
  const sse = (list) => {
    const bytes = new TextEncoder().encode(list.map((e) => `event: ${e.type}\r\ndata: ${JSON.stringify(e)}\r\n\r\n`).join(''));
    // Cut every 7 bytes: inside lines and inside Hindi letters.
    return new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } });
  };
  const env = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'sk-test';
  t.after(() => { if (env === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = env; });
  let sent;
  let list = events;
  t.mock.method(globalThis, 'fetch', async (_url, init) => { sent = JSON.parse(init.body); return new Response(sse(list)); });
  const seen = [];
  const out = await callModel({ messages: [], onText: (s) => seen.push(s) });
  assert.equal(sent.stream, true);
  assert.deepEqual(seen, ['नम', 'स्ते']);
  assert.deepEqual(out, { stop_reason: 'tool_use', content: [
    { type: 'thinking', thinking: 'hm', signature: 'sig' },
    { type: 'text', text: 'नमस्ते' },
    { type: 'tool_use', id: 'a', name: 'read_list', input: { text: 'doodh' } },
  ] });
  list = events.slice(0, -1); // cut off before the end
  await assert.rejects(callModel({ messages: [], onText() {} }), { code: 'BAD_RESPONSE' });
});

test('the turn says what it is doing while a tool runs', async () => {
  const { tools } = setup();
  const seen = [];
  await runTurn({ state: {}, text: 'doodh', tools, callModel: script(use(['read_list', { text: 'doodh' }]), say('ok')), onEvent: (e) => seen.push(e) });
  assert.deepEqual(seen, [{ kind: 'status', text: 'Reading your list…' }]);
});
