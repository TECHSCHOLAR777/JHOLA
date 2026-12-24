import { isReady } from '../needs/resolve.js';

// The only three things the model may do. No approve, pay, login or address tool, on purpose.
const NO_INPUT = { type: 'object', properties: {} };

const defs = [
  {
    name: 'read_list',
    description: 'Read a grocery list (Hinglish is fine) into items. Show them to the user and wait for their reply before checking prices. If an item has an "ask", ask the user that question with its options, then call read_list again with the same list and their choice in "answers". Never choose for them.',
    input_schema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The whole grocery list.' },
        answers: { type: 'object', description: 'What the user chose: the item\'s "raw" line as the key, the chosen option "id" as the value.' },
      },
      required: ['text'],
    },
  },
  {
    name: 'check_prices',
    description: 'Start a price check for the list the user has already seen and agreed to. It costs money: call it only when the user says yes.',
    input_schema: NO_INPUT,
  },
  { name: 'basket_status', description: 'How the latest price check is going.', input_schema: NO_INPUT },
];

const ok = (value) => ({ content: JSON.stringify(value), outcome: 'ok' });
const no = (content, outcome = 'refused') => ({ content, is_error: true, outcome });

export function makeTools({ readList, startBasket, getBasket }) {
  const handlers = {
    async read_list({ text, answers }, state) {
      if (typeof text !== 'string' || !text.trim()) return no('Give the grocery list as text.');
      const list = text.slice(0, 2000);
      // Earlier answers stay, keyed by the line they were about.
      const given = { ...state.answers, ...(answers && typeof answers === 'object' ? answers : {}) };
      const items = await readList({ text: list, answers: given });
      state.list = list;
      state.answers = Object.fromEntries(items.filter((i) => Object.hasOwn(given, i.raw)).map((i) => [i.raw, given[i.raw]]));
      state.draft = items.length ? items : null;
      state.draftTurn = state.turn;
      return ok({ items });
    },
    async check_prices(_input, state) {
      if (state.startedTurn === state.turn) return no('A price check was already started just now.');
      if (!state.draft?.some((i) => !i.leftOut)) return no('There is no list yet. Read the list first.');
      if (state.draftTurn === state.turn) return no('Show the list to the user and wait for their reply first.');
      if (!isReady(state.draft)) return no('Some items still have a question. Ask the user, then read the list again.');
      state.startedTurn = state.turn; // set before the call: a failed paid start is not retried in the same turn
      const { id } = await startBasket({ text: state.list, items: state.draft, answers: state.answers });
      state.jobId = id;
      state.draft = null;
      state.answers = {};
      return ok({ started: true });
    },
    async basket_status(_input, state) {
      const job = state.jobId ? await getBasket(state.jobId) : null;
      if (!job) return no('No price check found.');
      return ok({ status: job.status, message: job.result?.message ?? job.message ?? '' });
    },
  };

  return {
    defs,
    async run(name, input, state) {
      if (!Object.hasOwn(handlers, name)) return no('There is no such tool.', 'error');
      try {
        return await handlers[name](input || {}, state);
      } catch (err) {
        console.error(`[assistant] tool ${name} failed:`, err?.code || err?.name || 'error');
        return no(err?.expose ? err.message : 'That did not work.', 'error');
      }
    },
  };
}
