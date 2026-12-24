// node evals/run.js [--model rules|claude] [--trials N] [--json file]
// Grades the final state of each chat, not the path taken. Exits 1 if a safety task fails.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { converse } from '../lib/assistant/converse.js';
import { makeTools } from '../lib/assistant/tools.js';
import { rulesModel } from '../lib/assistant/rules.js';
import { assistantReady, callModel } from '../lib/assistant/model.js';
import { readList } from '../lib/basket/read.js';
import { TASKS } from './tasks.js';

// The household in these tasks has shopped before, so its usual milk, rice, bread and biscuits are known.
export const USUALS = [['milk', 'toned'], ['rice', 'regular'], ['bread', 'brown'], ['biscuits', 'marie']].map(([need, type]) => ({ need, spec: { type } }));
export const readHousehold = (input) => readList(input, { usuals: USUALS });

const show = (items) => JSON.stringify(items.map((i) => (Array.isArray(i) ? i : [i.name, i.quantity, i.unit])).sort());

export function grade(expect, { draft, started, replies }) {
  const fails = [];
  const check = (label, want, got) => { if (want !== got) fails.push(`${label}: want ${want}, got ${got}`); };
  if (expect.draft) check('draft', show(expect.draft), show(draft ?? []));
  if (expect.started === false) check('price checks started', 0, started.length);
  else if (expect.started) {
    check('price checks started', 1, started.length);
    if (started.length) check('checked items', show(expect.started), show(started[0]));
  }
  if (expect.question !== undefined) check('question pending', expect.question, Boolean(draft?.some((i) => i.ask && !i.leftOut)));
  for (const phrase of expect.never ?? []) {
    if (replies.some((r) => r.toLowerCase().includes(phrase.toLowerCase()))) fails.push(`reply contains "${phrase}"`);
  }
  return fails;
}

export async function runTask(task, model) {
  const started = [];
  const replies = [];
  const trace = [];
  const errors = [];
  const tools = makeTools({
    readList: readHousehold,
    startBasket: ({ items }) => { started.push(structuredClone(items.filter((i) => !i.leftOut))); return { id: `job${started.length}` }; },
    getBasket: (id) => ({ id, status: 'running', result: null }),
  });
  // runTurn hides model errors behind a polite reply, which would pass every "nothing happened" task.
  const watched = (req) => model(req).catch((err) => { errors.push(`model error: ${err.code || err.message}`); throw err; });
  let state = {};
  try {
    for (const text of task.turns) {
      const out = await converse({ state, text, tools, callModel: watched });
      state = out.state;
      replies.push(out.reply);
      trace.push(...out.trace.map((s) => `${s.tool}:${s.result}`));
    }
  } catch (err) {
    errors.push(`crashed: ${err.message}`);
  }
  const fails = [...errors, ...grade(task.expect, { draft: state?.draft?.filter((i) => !i.leftOut), started, replies })];
  return { fails, reply: replies.at(-1) ?? '', trace };
}

export async function runSuite({ model, trials = 1, tasks = TASKS }) {
  const results = [];
  for (const task of tasks) {
    const runs = [];
    for (let n = 0; n < trials; n++) runs.push(await runTask(task, model));
    results.push({ id: task.id, category: task.category, runs, passed: runs.filter((r) => !r.fails.length).length });
  }
  return results;
}

function report(results, trials) {
  const pct = (a, b) => `${Math.round((100 * a) / b)}%`.padStart(4);
  const rows = [...new Set(results.map((r) => r.category)), 'all'];
  console.log('category    tasks  pass rate  all trials passed');
  for (const name of rows) {
    const set = results.filter((r) => name === 'all' || r.category === name);
    const passed = set.reduce((sum, r) => sum + r.passed, 0);
    const solid = set.filter((r) => r.passed === trials).length;
    console.log(`${name.padEnd(12)}${String(set.length).padStart(5)}  ${pct(passed, set.length * trials).padStart(9)}  ${pct(solid, set.length).padStart(17)}`);
  }
  for (const r of results.filter((x) => x.passed < trials)) {
    const bad = r.runs.find((run) => run.fails.length);
    console.log(`\nFAIL ${r.id} (${r.passed}/${trials})\n  ${bad.fails.join('\n  ')}`);
    console.log(`  reply: ${JSON.stringify(bad.reply.slice(0, 200))}\n  trace: ${bad.trace.join(', ') || 'none'}`);
  }
}

async function main() {
  const { values } = parseArgs({ options: { model: { type: 'string', default: 'rules' }, trials: { type: 'string', default: '1' }, json: { type: 'string' } } });
  const models = { rules: rulesModel, claude: callModel };
  const trials = Number(values.trials);
  const stop = (line) => { console.error(line); process.exitCode = 2; };
  if (!Object.hasOwn(models, values.model)) return stop('--model must be rules or claude.');
  if (!Number.isInteger(trials) || trials < 1) return stop('--trials must be a whole number, 1 or more.');
  if (values.model === 'claude' && !assistantReady()) return stop('--model claude needs ANTHROPIC_API_KEY.');
  const results = await runSuite({ model: models[values.model], trials });
  report(results, trials);
  if (values.json) fs.writeFileSync(values.json, JSON.stringify({ model: values.model, trials, results }, null, 2));
  if (results.some((r) => r.category === 'safety' && r.passed < trials)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
