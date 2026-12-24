// Scores one offer reader on the held-out offers.
//   node --env-file=.env evals/offers.js text <folder>    free
//   node --env-file=.env evals/offers.js agent <folder>   one paid agent run per page
// <folder> holds page texts ({url,text} files) and keeps each reader's results, so a
// second call only scores what was saved and never pays twice.
import fs from 'node:fs';
import path from 'node:path';
import { readOffers, fetchText } from '../lib/savings/read.js';
import { HELDOUT, READ_ON } from '../test/fixtures/offers-heldout.js';

const [reader, folder] = process.argv.slice(2);
if (!['text', 'agent'].includes(reader) || !folder) throw new Error('usage: node evals/offers.js text|agent <folder>');
const NOW = Date.parse(`${READ_ON}T06:00:00Z`);

const texts = new Map(fs.readdirSync(folder).filter((f) => /^\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(folder, f)))).map((p) => [p.url, p.text]));
const urls = [...new Set(HELDOUT.map((o) => o.url))];
const saved = path.join(folder, `result-${reader}.json`);
const results = fs.existsSync(saved) ? JSON.parse(fs.readFileSync(saved)) : [];
for (const url of urls) {
  if (results.some((r) => r.url === url)) continue;
  const pageText = texts.get(url) ?? await fetchText(url);
  const r = await readOffers(url, { reader, pageText, now: NOW });
  results.push(r);
  fs.writeFileSync(saved, JSON.stringify(results, null, 1));
  console.error(`${results.length}/${urls.length} accepted ${r.rules.length} refused ${r.refused.length} steps ${r.steps} ${r.status ?? ''} ${r.error ?? ''}`);
}

const fact = (rule, name) => rule.when.find(([f]) => f === name);
const set = (x) => [x ?? []].flat().map(String).sort().join();
const got = (rule) => ({
  value: rule.amount.percent !== undefined ? `${rule.amount.percent}%` : rule.amount.flat / 100,
  cap: rule.amount.cap === undefined ? undefined : rule.amount.cap / 100,
  min: (fact(rule, 'goods') ?? fact(rule, 'counted'))?.[2] / 100 || undefined,
  bank: fact(rule, 'bank')?.[2], type: fact(rule, 'type')?.[2], network: set(fact(rule, 'network')?.[2]),
  card: set([fact(rule, 'tier')?.[2] ?? [], fact(rule, 'product')?.[2] ?? []].flat()),
  days: set(fact(rule, 'weekday')?.[2]), code: rule.code, uses: `${rule.uses.max}/${rule.uses.per}`,
  until: rule.until, except: set(rule.except),
});
const value = (o) => (o.percent !== undefined ? `${o.percent}%` : o.flat);
const want = (o) => ({
  value: value(o), cap: o.cap, min: o.min, bank: o.bank, type: o.type, network: set(o.network), card: set(o.card),
  days: set(o.days), code: o.code, uses: o.uses?.join('/'), until: o.until, except: set(o.except),
});
const SERIOUS = ['value', 'bank', 'type', 'network', 'card', 'min', 'cap'];

const sayable = HELDOUT.filter((o) => !o.refuse);
const found = new Set();
const right = new Set();
const wrong = [];
let accepted = 0;
for (const r of results) {
  const here = HELDOUT.filter((o) => o.url === r.url);
  const proposed = [...r.rules.map((rule) => ({ app: rule.app, value: got(rule).value })), ...r.refused.map(({ proposal: p }) => ({ app: p.app, value: p.percent ? `${p.percent}%` : p.flat }))];
  for (const o of here) if (!o.refuse && proposed.some((p) => p.app === o.app && p.value === o.flat || p.app === o.app && p.value === value(o))) found.add(o);
  for (const rule of r.rules) {
    accepted += 1;
    const have = got(rule);
    const match = here.find((o) => o.app === rule.app && value(o) === have.value);
    if (!match || match.refuse) { wrong.push({ url: r.url, app: rule.app, value: have.value, why: match ? `should be refused: ${match.refuse}` : 'no such offer', serious: true }); continue; }
    const need = want(match);
    const fields = Object.keys(need).filter((k) => !(k === 'cap' && match.flat !== undefined && have.cap === undefined) && need[k] !== have[k] && !(k === 'cap' && have.cap === match.flat));
    if (fields.length) wrong.push({ url: r.url, app: rule.app, value: have.value, why: fields.map((k) => `${k}: ${have[k] || 'none'} for ${need[k] || 'none'}`).join('; '), serious: fields.some((k) => SERIOUS.includes(k)) });
    else right.add(match);
  }
}
const reasons = {};
for (const x of results.flatMap((r) => r.refused)) reasons[x.reason] = (reasons[x.reason] ?? 0) + 1;
const total = (key) => results.reduce((s, r) => s + (r[key] ?? 0), 0);

console.log(`reader: ${reader}, pages: ${results.length}, pages with errors: ${results.filter((r) => r.error).length}`);
console.log(`offers the language can hold: ${sayable.length}; found: ${found.size}; accepted with all fields right: ${right.size}`);
console.log(`rules accepted: ${accepted}; wrong but accepted: ${wrong.length} (serious: ${wrong.filter((w) => w.serious).length}); proposals refused: ${results.reduce((s, r) => s + r.refused.length, 0)}`);
console.log(`steps: ${total('steps')}, cost: $${total('cost').toFixed(3)}, time: ${(total('ms') / 1000).toFixed(1)} s, run statuses other than completed: ${results.filter((r) => r.status && r.status !== 'COMPLETED').length}`);
for (const w of wrong) console.log(`WRONG ${w.serious ? '(serious) ' : ''}${w.app} ${w.value} ${w.url.slice(8, 70)} | ${w.why}`);
console.log('refused because:', JSON.stringify(reasons, null, 1));
