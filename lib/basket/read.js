// The one way a list becomes items: read, apply the person's own edits, resolve. Pure.
import { parseList, parseItem } from './parse.js';
import { resolve } from '../needs/resolve.js';
import { NEEDS } from '../needs/catalog.js';

const NAMES = new Map(NEEDS.map((n) => [n.id, n.names.en[0]]));
const UNITS = ['g', 'ml', 'pc'];
const lower = (s) => String(s ?? '').toLowerCase().trim().replace(/\s+/g, ' ');

// Only what the person can type is taken from a sent item. need, spec, sure and ask never are.
function overlay(base, sent) {
  const bare = !base; // no line to read again: the fields are all there is
  if (bare) {
    const name = String(sent.name ?? '').trim().slice(0, 80);
    base = { ...parseItem(name), name, raw: name };
  }
  const item = { ...base, id: String(sent.id || base.id).slice(0, 12) };
  if (sent.allowSubstitute === false) item.allowSubstitute = false;
  if (!bare && !sent.edited) return item;

  const name = String(sent.name ?? '').trim().slice(0, 80) || item.name;
  const quantity = Number(sent.quantity) > 0 ? Math.max(1, Math.round(Number(sent.quantity))) : null;
  const unit = UNITS.includes(sent.unit) ? sent.unit : item.unit;
  const changed = lower(name) !== lower(item.name) || (quantity !== null && (quantity !== item.quantity || unit !== item.unit));
  // Kept on the item, so "order again" does not fall back to the line as first typed.
  if (sent.edited) item.edited = true;
  if (quantity !== null) Object.assign(item, { quantity, unit, amountGiven: true });
  if (changed) {
    item.pricePoint = null;
    // A rewritten line answers the reader's doubt, but an allergy still has to be answered.
    item.question = item.question?.match(/You also wrote about an allergy[^?]*\?/)?.[0] ?? null;
  }
  item.name = name;
  if (sent.brand !== undefined) item.brand = sent.brand ? lower(sent.brand).slice(0, 40) : null;
  if (sent.edited) item.allowSubstitute = sent.allowSubstitute !== false;
  return item;
}

function rebuild(text, items) {
  const read = text ? parseList(text) : [];
  if (!items) return read;
  const byId = new Map(read.map((i) => [i.id, i]));
  return items.filter((i) => i && typeof i === 'object').slice(0, 25).flatMap((sent) => {
    const found = byId.get(sent.id);
    const base = found && (!sent.raw || found.raw === sent.raw) ? found
      : typeof sent.raw === 'string' && sent.raw.trim() ? parseItem(sent.raw.slice(0, 200)) : null;
    const item = overlay(base, sent);
    if (!item.name) return [];
    // Lines joined into one are read again too, unless the person rewrote the total.
    const joined = !sent.edited && Array.isArray(sent.joined) ? sent.joined.flatMap((id) => (byId.has(id) ? [byId.get(id)] : [])) : [];
    // Without the text the joined lines cannot be read again: keep the total that was sent.
    if (!sent.edited && Array.isArray(sent.joined) && !joined.length && Number(sent.quantity) > 0) {
      return [overlay(base, { ...sent, edited: true })];
    }
    return [item, ...joined];
  });
}

/**
 * Items with their need, spec and open question (`ask`).
 * `items` is the list as the browser holds it; without it the whole `text` is read.
 * `answers` is { itemId or raw line: optionId }.
 */
export function readList({ text = '', items = null, answers = {} } = {}, memory = {}) {
  const read = rebuild(String(text || '').slice(0, 2000), Array.isArray(items) ? items : null);
  const said = {};
  for (const item of read) {
    const answer = answers?.[item.id] ?? answers?.[item.raw];
    if (typeof answer === 'string') said[item.id] = answer.slice(0, 200);
  }
  const out = resolve(read, { ...memory, answers: said });
  const raw = new Map(read.map((i) => [i.id, i.raw]));
  for (const item of out) {
    if (item.joined) item.joinedRaw = item.joined.map((id) => raw.get(id));
    // A confirmed guess is searched by its real name, not by the slip ("milok").
    if (item.from.name === 'answer' && item.need) item.name = NAMES.get(item.need);
    if (!item.asWritten || item.ask || item.leftOut) continue;
    // Searching unknown words costs money, so it takes a yes.
    const answer = (said[item.id] ?? '').split('+');
    if (answer.includes('skip')) item.leftOut = true;
    else if (!answer.includes('words')) {
      const done = said[item.id] ? `${said[item.id]}+` : '';
      item.ask = {
        about: 'name',
        text: `I will search these exact words: "${item.name}". Is that right?`,
        options: [{ id: `${done}words`, label: 'Yes, search these words' }, { id: `${done}skip`, label: 'Leave it out' }],
      };
    }
  }
  return out;
}

/** What this person has now confirmed about unclear words, for words.json. */
export function rememberedWords({ text = '', items = [] }) {
  const read = new Map(parseList(String(text || '').slice(0, 2000)).map((i) => [i.id, i]));
  const words = {};
  for (const item of items) {
    const typed = lower(read.get(item.id)?.name ?? item.name);
    if (item.hardLine || item.leftOut || !typed || typed === '__proto__') continue;
    if (item.from?.name === 'answer') words[typed] = item.need ?? false;
    // A name rewritten in the form teaches the same thing.
    else if (item.need && typed !== lower(item.name) && !resolve([{ ...read.get(item.id), id: item.id }])[0]?.need) words[typed] = item.need;
  }
  return words;
}
