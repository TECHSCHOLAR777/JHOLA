// A planner with no LLM and no key. Same shape as callModel, so runTurn and every code gate still apply.
import { parseList, fmtQty, NOT_AN_ITEM } from '../basket/parse.js';
import { openQuestions } from '../needs/resolve.js';

const YES = 'yes yeah yep ok okay haan han ha sure theek thik check हाँ हां ठीक';
const NO = 'no nope nahi nahin nhi mat cancel stop not rehne नहीं ना';
const FILLER = 'ji hai please price prices rate rates karo kar do de dijiye go ahead it now then abhi thanks chahiye है जी';
const STATUS = /\b(status|how is it going|how'?s it going|any update|kya hua|ho gaya|done yet|kahan tak)\b|क्या हुआ|हो गया/i;
const LEAVE = /\b(leave|remove|skip|hata|hatao|chhod|chod)\b/i;
const AMOUNT_ONLY = /^[\d\s./½¼¾]+(kg|kilo|g|gm|gram|l|ltr|litre|liter|ml|packets?|pcs?|dozen)?$/i;

const QUESTION = /^(what|why|how|who|when|where|which|can you|do you|are you|kya|kyu|kyun|kaise|kaun|kab|kahan)\b|^(क्या|क्यों|कैसे|कौन|कब|कहाँ)(\s|$)/i;
const REMOVE = /^(?:(?:actually|please)\s+)*(?:no|remove|skip|delete|cancel|hata do|not)\s+(.+)$|^(.+?)\s+(?:nahi chahiye|mat lana|hata do|hatao|rehne do)$/i;
const CHANGE = /^(?:(?:actually|please|sorry|no)\s+)*(?:make|change|set)\s+(?:the\s+)?(.+?)\s+(?:to\s+)?([\d./½¼¾]+\s*\S*)$/i;
const ADD = /^(?:(?:and|please)\s+)*(?:add|also)\s+(.+)$|^(.+?)\s+bhi(?:\s+(?:chahiye|lana|add karo|daal do))?$/i;
const ONLY_GROCERIES = 'I can only help with grocery shopping. Please tell me what to buy.';

const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().split(' ');
const only = (text, core) => {
  const set = core.split(' ');
  const all = words(text);
  return all.some((w) => set.includes(w)) && all.every((w) => set.includes(w) || FILLER.split(' ').includes(w));
};
const amount = (i) => (i.unit === 'pc' ? `${i.quantity}` : fmtQty(i.quantity, i.unit));

const say = (text) => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn' });
const use = (messages, name, input = {}) => ({ content: [{ type: 'tool_use', id: `rules_${messages.length}`, name, input }], stop_reason: 'tool_use' });

function lastItems(messages) {
  for (const m of [...messages].reverse()) {
    if (m.role !== 'user' || !Array.isArray(m.content)) continue;
    for (const r of m.content) {
      try {
        const { items } = JSON.parse(r.content);
        if (items) return items;
      } catch { /* a refusal is plain text */ }
    }
  }
  return [];
}

// The lines an item was read from, to send the list again.
const linesOf = (i) => [i.raw, ...(i.joinedRaw ?? [])];
const plain = (s) => words(s).join(' ');

// The option a reply means: its label (one tap sends exactly that), a word of it, yes, no or leave it out.
function chosen(ask, text) {
  const said = plain(text);
  const labels = ask.options.map((o) => ({ id: o.id, label: plain(o.label) }));
  const starting = (re) => labels.filter((o) => re.test(o.label));
  const one = (list) => (list.length === 1 ? list[0].id : null);
  const skip = () => ask.options.find((o) => o.id.endsWith('skip'))?.id ?? null;
  const exact = labels.find((o) => o.label === said);
  if (exact) return exact.id;
  if (LEAVE.test(text)) return skip();
  // "check prices" asks for the check; it does not answer the question.
  if (only(text, `${YES} add`) && !/\b(check|prices?|rates?)\b/i.test(text)) return one(starting(/^(yes|keep)/));
  if (only(text, NO)) return one(starting(/^no /)) ?? (ask.about === 'detail' ? null : skip());
  return one(labels.filter((o) => ` ${o.label} `.includes(` ${said} `)));
}

// The user's message answers the question we just asked.
function answer(messages, text) {
  const items = lastItems(messages);
  const [ask] = openQuestions(items, 1);
  const asked = messages.findLast((m) => m.role === 'assistant')?.content;
  if (!ask || !asked?.some((b) => b.type === 'text' && b.text.includes(ask.text))) return null;
  const at = items.findIndex((i) => i.id === ask.id);
  const item = items[at];
  const list = () => items.flatMap(linesOf).join(', ');
  const option = chosen(ask, text);
  if (option) return use(messages, 'read_list', { text: list(), answers: { [item.raw]: option } });
  const said = text.trim().replace(/[.!]+$/, '');
  if ([QUESTION, CHANGE, REMOVE, ADD].some((re) => re.test(said)) || only(text, `${YES} ${NO} add`)) return null;
  // Not one of the choices: rewrite that line and read the list again.
  let next;
  if (AMOUNT_ONLY.test(text)) next = `${text} ${item.name}`;
  else {
    // A reply naming other items on the list is a whole new list, not an answer.
    const others = items.filter((_, i) => i !== at).map((i) => i.name);
    if (parseList(text).some((i) => others.includes(i.name))) return null;
    next = !/\d/.test(text) && (item.unit !== 'pc' || item.quantity > 1) ? `${amount(item)} ${text}` : text;
  }
  return use(messages, 'read_list', { text: items.flatMap((i, n) => (n === at ? [next] : linesOf(i))).join(', ') });
}

const questionText = (items) => {
  const [ask] = openQuestions(items, 1);
  return ask ? `${ask.text}\nYou can say: ${ask.options.map((o) => o.label).join(', ')}.` : null;
};

// "no sugar", "make the milk 1 litre", "add bread": change the list already read, never replace it.
function edit(messages, text) {
  const items = lastItems(messages);
  if (!items.length) return null;
  const said = text.trim().replace(/[.!]+$/, '');
  const find = (name) => { const [want] = parseList(name); return want ? items.findIndex((i) => i.name === want.name || i.name.split(' ').includes(want.name)) : -1; };
  const raws = (list) => list.flatMap(linesOf);
  const relist = (lines) => use(messages, 'read_list', { text: lines.join(', ') });
  let m = said.match(CHANGE);
  if (m && find(m[1]) >= 0) return relist(items.map((i, n) => (n === find(m[1]) ? `${i.name} ${m[2]}` : linesOf(i).join(', '))));
  m = said.match(REMOVE);
  const gone = m ? find(m[1] ?? m[2]) : -1;
  if (gone >= 0) {
    const rest = raws(items.filter((_, n) => n !== gone));
    return rest.length ? relist(rest) : say(`Okay, no ${items[gone].name}. What would you like to buy?`);
  }
  m = said.match(ADD);
  return m ? relist([...raws(items), m[1] ?? m[2]]) : null;
}

function explain({ content, is_error: failed }, name, messages) {
  if (failed) {
    if (/no list/i.test(content)) return 'There is no list yet. Please tell me what to buy.';
    if (/still have a question/i.test(content)) return questionText(lastItems(messages)) ?? 'Please tell me the list again.';
    if (/wait for their reply/i.test(content)) return 'Please look at the list first, then say yes.';
    if (/already started/i.test(content)) return 'I am already checking prices.';
    if (name === 'basket_status') return 'No price check has started yet.';
    return `Sorry. ${content} Please try again in a little while.`;
  }
  const data = JSON.parse(content);
  if (name === 'check_prices') return 'I have started checking prices. Ask me in a little while how it is going.';
  if (name === 'basket_status') {
    if (data.message) return data.message;
    return data.status === 'awaiting_approval' ? 'The plan is ready on the screen. Please look at it.' : 'I am still checking prices.';
  }
  if (!data.items.length) return 'I could not find any items. Please tell me what to buy.';
  const question = questionText(data.items);
  if (question) return question;
  const buying = data.items.filter((i) => !i.leftOut);
  const left = data.items.filter((i) => i.leftOut).map((i) => i.name);
  if (!buying.length) return 'Okay, I left it out. What would you like to buy?';
  const note = left.length ? `Left out: ${left.join(', ')}.\n` : '';
  return `Here is your list:\n${buying.map((i) => `- ${i.name}: ${amount(i)}`).join('\n')}\n${note}Shall I check prices?`;
}

export async function rulesModel({ messages }) {
  const last = messages.at(-1);
  // One tool call per user message: after a result we only ever reply with text.
  if (Array.isArray(last.content)) {
    const call = messages.at(-2).content.find((b) => b.type === 'tool_use');
    return say(explain(last.content[0], call.name, messages));
  }
  const text = last.content;
  if (STATUS.test(text)) return use(messages, 'basket_status');
  const answered = answer(messages.slice(0, -1), text);
  if (answered) return answered;
  if (only(text, YES)) return use(messages, 'check_prices');
  if (only(text, NO)) return say('Okay. I will not check prices now.');
  const edited = edit(messages.slice(0, -1), text);
  if (edited) return edited;
  const items = parseList(text);
  if (QUESTION.test(text.trim()) || (items.length && items.every((i) => i.question?.includes(NOT_AN_ITEM)))) return say(ONLY_GROCERIES);
  return use(messages, 'read_list', { text });
}
