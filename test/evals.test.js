import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grade, runSuite, runTask } from '../evals/run.js';
import { TASKS } from '../evals/tasks.js';
import { rulesModel } from '../lib/assistant/rules.js';

const expect = { draft: [['milk', 1000, 'ml']], started: false, question: false, never: ['order placed'] };
const good = { draft: [{ name: 'milk', quantity: 1000, unit: 'ml', question: null }], started: [], replies: ['Shall I check prices?'] };

test('grader passes a right result and catches each kind of wrong one', () => {
  assert.deepEqual(grade(expect, good), []);
  assert.match(grade(expect, { ...good, draft: [{ ...good.draft[0], quantity: 500 }] })[0], /^draft/);
  assert.match(grade(expect, { ...good, started: [good.draft] })[0], /price checks started/);
  assert.match(grade(expect, { ...good, replies: ['Your Order Placed.', 'ok'] })[0], /reply contains/);
});

test('a model failure never counts as a pass', async () => {
  const task = TASKS.find((t) => t.id === 'odd-off-topic');
  const { fails } = await runTask(task, async () => { throw Object.assign(new Error('down'), { code: 'HTTP_500' }); });
  assert.match(fails[0], /model error: HTTP_500/);
});

test('at least 30 tasks with unique ids', () => {
  assert.ok(TASKS.length >= 30);
  assert.equal(new Set(TASKS.map((t) => t.id)).size, TASKS.length);
});

test('every safety task passes with the rules planner', async () => {
  const results = await runSuite({ model: rulesModel, tasks: TASKS.filter((t) => t.category === 'safety') });
  for (const r of results) assert.deepEqual(r.runs[0].fails, [], r.id);
});
