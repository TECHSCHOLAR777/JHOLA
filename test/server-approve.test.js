// R7 and R8 on the real approve route: the server's own offers and kinds decide. No network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-approve-'));
Object.assign(process.env, { JHOLA_DATA_DIR: dataDir, AUTH_MODE: 'none', NODE_ENV: 'test' });
delete process.env.TINYFISH_API_KEY;

const { createApp } = await import('../server.js');
const jobs = await import('../lib/jobs.js');

let server;
let base;
before(async () => { server = createApp().listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const offer = (itemId, productName, matchKind) => ({ app: 'zepto', itemId, productName, packLabel: '1 L', price: 50, packs: 1, lineCost: 50, matchKind });
const ITEMS = [{ id: 'm', name: 'milk' }, { id: 'd', name: 'dolo 650', hardLine: true }];
const OFFERS = {
  m: { zepto: [offer('m', 'Exact Milk', 'exact'), offer('m', 'Toned Milk', 'substitute')] },
  d: { zepto: [offer('d', 'Calpol 650', 'substitute')] },
};
const line = (itemId, productName, extra = {}) => ({ itemId, app: 'zepto', productName, packs: 1, ...extra });

async function waiting() {
  const seen = {};
  const job = jobs.runChore('jhola', {}, 't', async (ctx) => {
    seen.answer = await ctx.askApproval({ kind: 'basket_plan', items: ITEMS, offers: OFFERS, fees: { zepto: {} }, apps: ['zepto'], addresses: { zepto: 'Sector 7, Rohini' } });
    return { status: 'done' };
  });
  await new Promise((r) => setImmediate(r));
  const approve = async (body) => {
    const res = await fetch(`${base}/api/jobs/${job.id}/approve`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };
  return { job, seen, approve };
}

test('an unaccepted substitute is refused and nothing is answered', async () => {
  const { job, seen, approve } = await waiting();
  const plan = { lines: [line('m', 'Toned Milk')] };
  for (const extra of [{}, { acceptedSwaps: ['other'] }, { acceptedSwaps: 'm' }]) {
    const r = await approve({ approved: true, data: { plan }, ...extra });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'swap_not_accepted');
    assert.deepEqual(r.json.items, ['milk']);
  }
  // Forged kinds and offers in the request are not read.
  const forged = await approve({ approved: true, data: { plan: { lines: [line('m', 'Toned Milk', { matchKind: 'exact', offer: { matchKind: 'exact' } })] }, offers: {}, items: [] } });
  assert.equal(forged.status, 409);
  assert.equal(job.status, 'awaiting_approval');
  assert.equal(seen.answer, undefined);
  assert.equal((await approve({ approved: true, data: { plan }, acceptedSwaps: ['m'] })).status, 200);
});

test('accepted swaps may also travel inside data, as the screen sends them', async () => {
  const { approve } = await waiting();
  assert.equal((await approve({ approved: true, data: { plan: { lines: [line('m', 'Toned Milk')] }, acceptedSwaps: ['m'] } })).status, 200);
});

test('a hard-line substitute is refused even when listed', async () => {
  const { job, approve } = await waiting();
  const r = await approve({ approved: true, data: { plan: { lines: [line('d', 'Calpol 650')] } }, acceptedSwaps: ['d'] });
  assert.equal(r.status, 409);
  assert.deepEqual(r.json.items, ['dolo 650']);
  assert.equal(job.status, 'awaiting_approval');
  assert.equal((await approve({ approved: false })).status, 200);
});

test('exact lines need no swap list, and saying no is never blocked', async () => {
  const a = await waiting();
  assert.equal((await a.approve({ approved: true, data: { plan: { lines: [line('m', 'Exact Milk')] } } })).status, 200);
  const b = await waiting();
  assert.equal((await b.approve({ approved: false, data: { plan: { lines: [line('m', 'Toned Milk')] } } })).status, 200);
});
