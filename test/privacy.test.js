// No secret gets in, everything can be deleted or downloaded, old addresses go. Temporary folders only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-privacy-'));
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-outside-'));
Object.assign(process.env, { JHOLA_DATA_DIR: dataDir, AUTH_MODE: 'none', JHOLA_LABS: '1', NODE_ENV: 'test', TINYFISH_API_KEY: '', ANTHROPIC_API_KEY: '' });

const { hasSecret, findSecret, SECRET_MESSAGE } = await import('../lib/secrets.js');
const { createApp } = await import('../server.js');
const jobs = await import('../lib/jobs.js');
const { eraseUser } = await import('../lib/privacy.js');
const { writeJSON, readJSON, userDir } = await import('../lib/store.js');

const deleted = [];
let failProfile = false;
const fakeDelete = async (id) => {
  if (failProfile) throw Object.assign(new Error('down'), { status: 500 });
  deleted.push(id);
};
const app = createApp(process.env, { deleteProfile: fakeDelete });
let server;
let base;
before(async () => { server = app.listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); for (const d of [dataDir, outside]) fs.rmSync(d, { recursive: true, force: true }); });

const req = async (method, url, body) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, text, json, headers: res.headers };
};
const everyFile = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isSymbolicLink()) return [];
  return e.isDirectory() ? everyFile(p) : [p];
});
const onDisk = (needle) => everyFile(dataDir).filter((f) => fs.readFileSync(f, 'utf8').includes(needle));
const tick = () => new Promise((r) => setTimeout(r, 20));

// ---------- secrets ----------
test('card numbers, codes and passwords are caught in English and Hinglish', () => {
  for (const text of [
    '4111 1111 1111 1111', '4111-1111-1111-1111', 'card 4111111111111111 hai', '2 packet 5500 0000 0000 0004', '3782 822463 10005',
    'cvv 123', '123 is my cvv', 'card exp 12/28', 'mera debit card valid till 04/2029',
    'upi pin 123456', 'mera upi pin 4321 hai', 'atm pin is 4321', 'my pin is 4321', 'pin 4321',
    'otp 4455', 'my otp is 445566', 'OTP aaya hai 445566', '445566 ye otp hai', 'ओटीपी ४४५५६६',
    'password is hunter2', 'mera password sunshine hai', 'password: abc', 'password hunter2', 'पासवर्ड: abc123',
  ]) assert.equal(hasSecret(text), true, text);
});

test('ordinary lists and addresses pass', () => {
  for (const text of [
    'atta 5kg 2 packet', 'doodh 2, atta 5kg, maggi 4', 'maggi 12 pack 420g', 'pin code 110085', 'pincode 110085', 'pin 110085', 'PIN-110085',
    'safety pin 2', 'hair pin 1000', 'pin 1, cardamom 50g', 'chini 1000000 g', 'phone 9876543210', '98765 43210 98765 43210',
    '2 500 4 250 6 1000 8 2000', 'barcode 4111111111111112', '8901234567890', 'dolo 650 x2', 'milk expiry 12/27', 'forgot password kya kare', 'otp nahi aaya', 'gift card 500',
  ]) assert.equal(hasSecret(text), false, text);
});

test('every string in a body is looked at, however deep; numbers the code makes are not cards', () => {
  assert.equal(findSecret({ items: [{ name: 'sugar' }, { raw: 'otp 4455' }] }), true);
  assert.equal(findSecret({ 'password is abc': 1 }), true);
  assert.equal(findSecret({ quantity: 4111111111111111 }), true);
  assert.equal(findSecret({ pin: '1234', newPin: '123456', fees: { learnedAt: 1766600000000, x: 0.1 + 0.2 } }), false);
});

// ---------- the routes ----------
// Every route that changes something. A new one fails the test below until it is put here.
const CHECKED = [
  'POST /api/price-hunt', 'POST /api/form-fill', 'POST /api/jhola/parse', 'POST /api/jhola', 'POST /api/chat', 'DELETE /api/chat',
  'POST /api/accounts/:app/open', 'POST /api/accounts/window/:sid/close', 'DELETE /api/accounts/:app',
  'POST /api/order/parse', 'POST /api/order', 'PUT /api/settings', 'POST /api/settings/unlock',
  'POST /api/jobs/:id/approve', 'POST /api/jobs/:id/cancel', 'POST /api/jobs/:id/rerun', 'DELETE /api/jobs/:id',
  'POST /api/jobs/:id/ordered', 'PUT /api/profile', 'POST /api/export', 'POST /api/delete-everything',
];
const EXEMPT = [
  // Sign-in fields are secrets by nature and are checked against, never stored.
  'POST /api/login', 'POST /api/session', 'DELETE /api/session', 'POST /api/logout',
  // Keys typed into the shop's own page, the one place an OTP belongs. Forwarded, never kept.
  'POST /api/accounts/window/:sid/input',
];

test('every route that takes a body refuses a secret, and keeps none of it', async () => {
  const found = app.router.stack.filter((l) => l.route)
    .flatMap((l) => Object.keys(l.route.methods).filter((m) => ['post', 'put', 'patch', 'delete', '_all'].includes(m)).map((m) => `${m.toUpperCase()} ${l.route.path}`));
  assert.deepEqual(found.sort(), [...CHECKED, ...EXEMPT].sort());

  const logged = [];
  const spy = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(spy)) console[k] = (...a) => logged.push(a.join(' '));
  try {
    for (const route of CHECKED) {
      const [method, url] = route.split(' ');
      const r = await req(method, url.replace(/:\w+/g, 'x'), { text: 'doodh', note: ['my otp is 445566'] });
      assert.deepEqual([r.status, r.json?.code, r.json?.error], [400, 'secret', SECRET_MESSAGE], route);
      assert.doesNotMatch(r.text, /445566/);
    }
  } finally { Object.assign(console, spy); }
  assert.deepEqual(onDisk('445566'), []);
  assert.doesNotMatch(logged.join('\n'), /445566/);
});

// ---------- export ----------
function fill(uid = 'owner') {
  writeJSON('settings.json', { caretakerName: 'MARK-care', limits: { maxTotal: 900, avoid: ['MARK-avoid'] } }, uid);
  writeJSON('profile.json', { address_line1: 'MARK-home', pincode: '110085' }, uid);
  writeJSON('words.json', { 'MARK-word': { need: 'milk' } }, uid);
  writeJSON('chat.json', { state: {}, log: [{ role: 'user', text: 'MARK-chat' }] }, uid);
  writeJSON('accounts.json', { blinkit: { profileId: `prof-${uid}`, connectedAt: 1 } }, uid);
  writeJSON('spend.json', { day: '2000-01-01', runs: 3 }, uid);
  fs.writeFileSync(path.join(userDir(uid), 'shots', 'a.jpg'), 'MARK-shot');
}

test('export has the person\'s own data and no keys, hashes or ids', async () => {
  fill();
  writeJSON('settings.json', { ...readJSON('settings.json', {}), pinHash: 'HASH', pinSalt: 'SALT' });
  writeJSON('shop-zepto.json', { iv: 'IV', tag: 'TAG', data: 'CIPHER' });
  const job = jobs.runChore('jhola', { items: [{ name: 'MARK-item' }] }, 't', async (ctx) => {
    ctx.log('x', { live: 'https://live.example/TOKEN' });
    return { status: 'done', runIds: ['RUN'], streamingUrl: 'https://live.example/TOKEN' };
  });
  await tick();
  assert.equal((await req('POST', '/api/export', {})).status, 403); // the family PIN is set
  writeJSON('settings.json', { ...readJSON('settings.json', {}), pinHash: undefined, pinSalt: undefined });
  const r = await req('POST', '/api/export', {});
  assert.equal(r.status, 200);
  for (const mark of ['MARK-care', 'MARK-avoid', 'MARK-home', 'MARK-word', 'MARK-chat', 'MARK-item']) assert.match(r.text, new RegExp(mark));
  assert.doesNotMatch(r.text, /prof-owner|TOKEN|CIPHER|HASH|SALT|profileId|runIds/);
  assert.ok(job.id);
});

// ---------- delete everything ----------
test('delete needs the word, the PIN, and no job running', async () => {
  const { hashPin } = await import('../lib/pin.js');
  fill();
  writeJSON('settings.json', { ...readJSON('settings.json', {}), ...hashPin('2468') });
  assert.equal((await req('POST', '/api/delete-everything', { confirm: 'delete' })).status, 403);
  assert.equal((await req('POST', '/api/delete-everything', { pin: '2468' })).status, 400);
  let finish;
  const job = jobs.runChore('jhola', {}, 't', () => new Promise((r) => { finish = r; }));
  const busy = await req('POST', '/api/delete-everything', { confirm: 'delete', pin: '2468' });
  assert.deepEqual([busy.status, busy.json.code], [409, 'busy']);
  await tick();
  finish({ status: 'done' });
  await tick();
  assert.ok(job.finishedAt);
  assert.equal(readJSON('profile.json', {}).address_line1, 'MARK-home');
});

test('a part that fails is named, kept for another try, and never called success', async () => {
  fill();
  writeJSON('settings.json', {});
  failProfile = true;
  const r = await req('POST', '/api/delete-everything', { confirm: 'delete' });
  failProfile = false;
  assert.equal(r.status, 502);
  assert.equal(r.json.ok, false);
  assert.match(r.json.error, /Blinkit/);
  assert.equal(readJSON('accounts.json', {}).blinkit.profileId, 'prof-owner');
  assert.deepEqual(onDisk('MARK-'), []);
});

test('everything of the owner goes, nothing else does, and the app works like new', async () => {
  const other = 'a'.repeat(16);
  fill(other);
  fill();
  writeJSON('jobs.json', []);
  fs.writeFileSync(path.join(dataDir, 'notes.txt'), 'not ours');
  fs.writeFileSync(path.join(dataDir, 'profile.json.corrupt-1'), 'MARK-home');
  fs.mkdirSync(path.join(dataDir, 'demo'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'demo', 'jobs.json'), 'sample');
  fs.writeFileSync(path.join(outside, 'keep.txt'), 'outside');
  fs.symlinkSync(outside, path.join(dataDir, 'shots', 'link'), 'junction');
  const old = jobs.runChore('jhola', { items: [{ name: 'MARK-item' }] }, 't', async () => ({ status: 'done' }));
  await tick();

  const r = await req('POST', '/api/delete-everything', { confirm: 'delete', uid: '../..' });
  assert.deepEqual([r.status, r.json.ok], [200, true], r.text);
  await new Promise((done) => setTimeout(done, 700)); // past the delayed job save
  assert.ok(deleted.includes('prof-owner'));
  assert.equal(jobs.getJob(old.id), undefined);
  assert.deepEqual(onDisk('MARK-').filter((f) => !f.includes(other)), []);
  assert.equal(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf8'), 'outside');
  assert.equal(fs.readFileSync(path.join(dataDir, 'notes.txt'), 'utf8'), 'not ours');
  assert.equal(readJSON('profile.json', {}, other).address_line1, 'MARK-home');
  assert.equal(readJSON('spend.json', {}).runs, 3); // today's spending limit is not reset by deleting
  assert.ok(fs.existsSync(path.join(dataDir, 'demo', 'jobs.json')));

  assert.deepEqual((await req('GET', '/api/jobs')).json, []);
  assert.equal((await req('GET', '/api/settings')).json.hasPin, false);
  assert.equal((await req('POST', '/api/jhola/parse', { text: 'sugar 1kg' })).status, 200);
  assert.equal((await req('PUT', '/api/profile', { pincode: '110085' })).status, 200);
});

test('only this user\'s folder: bad ids and a junctioned folder are refused', async () => {
  const none = { disconnect: async () => true };
  await assert.rejects(() => eraseUser('../x', { shops: none, deleteProfile: fakeDelete }), /uid/);
  const bad = 'b'.repeat(16);
  fs.mkdirSync(path.join(dataDir, 'users'), { recursive: true });
  fs.writeFileSync(path.join(outside, 'profile.json'), '{}');
  fs.writeFileSync(path.join(outside, 'accounts.json'), '{"blinkit":{"profileId":"prof-outside"}}');
  fs.symlinkSync(outside, path.join(dataDir, 'users', bad), 'junction');
  const { left } = await eraseUser(bad, { shops: none, deleteProfile: fakeDelete });
  assert.ok(left.length);
  assert.ok(fs.existsSync(path.join(outside, 'profile.json')));
  assert.ok(!deleted.includes('prof-outside'));
});

// ---------- old data ----------
test('addresses leave finished jobs older than 30 days', async () => {
  const where = { approval: { addresses: { blinkit: 'MARK-addr' }, pincode: '110085' }, basket: { status: { blinkit: { address: 'MARK-addr' } } } };
  const job = jobs.runChore('jhola', { pincode: '110085', items: [] }, 't', async (ctx) => {
    ctx.update(where);
    return { status: 'done', carts: [{ app: 'blinkit', cart: { delivery_address: 'MARK-addr' } }] };
  });
  await tick();
  jobs.scrubOldJobs(job.finishedAt + 29 * 86400e3);
  assert.match(JSON.stringify(job), /MARK-addr/);
  jobs.scrubOldJobs(job.finishedAt + 31 * 86400e3);
  assert.doesNotMatch(JSON.stringify(job), /MARK-addr|110085/);
  jobs.flushJobs();
  assert.deepEqual(onDisk('MARK-addr'), []);
});

// ---------- guard ----------
test('a test without its own data folder stops at once', () => {
  const env = { ...process.env, NODE_TEST_CONTEXT: 'child' };
  delete env.JHOLA_DATA_DIR;
  delete env.ERRAND_DATA_DIR;
  const run = (e) => spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./lib/store.js')"], { env: e, encoding: 'utf8' });
  assert.match(run(env).stderr, /JHOLA_DATA_DIR/);
  assert.match(run({ ...env, JHOLA_DATA_DIR: 'data' }).stderr, /JHOLA_DATA_DIR/);
  assert.equal(run({ ...env, JHOLA_DATA_DIR: outside }).status, 0);
});

test('disguised card numbers and codes are caught, postal and coupon codes are not', async () => {
  const { hasSecret } = await import('../lib/secrets.js');
  for (const t of ['4111.1111.1111.1111', '4111/1111/1111/1111', '4111  1111  1111  1111', 'o t p 482913', 'code 482913 aaya hai', 'security code 123', 'पिन 4321']) assert.equal(hasSecret(t), true, t);
  for (const t of ['pin code 110085', 'postal code 110085', 'coupon code 500500', 'पिन कोड 110085', 'पिन 110085', '1.5 kg 2.5 kg 1000 g', '25/12/2026 1000 2000']) assert.equal(hasSecret(t), false, t);
});

test('records from before the 30 day rule are never cleaned without asking', () => {
  const job = jobs.createJob('jhola', { items: [] }, 'old');
  Object.assign(job, { status: 'done', createdAt: Date.UTC(2026, 9, 14), finishedAt: Date.UTC(2026, 9, 14), events: [{ msg: 'kept' }] });
  jobs.scrubOldJobs(Date.UTC(2027, 5, 1));
  assert.equal(job.events.length, 1);
  assert.ok(!job.addressesRemoved);
});

test("Jhola's own ids and long decimals are not card numbers", async () => {
  const { hasSecret } = await import('../lib/secrets.js');
  for (const t of ['id-0.4111111111111111', '0.4111111111111111', '41111111-1111-4111-8111-111111111111', 'yes:41111111-1111-4111-8111-111111111111:zepto']) assert.equal(hasSecret(t), false, t);
  for (const t of ['1. 4111111111111111', '0 4111111111111111', 'x 4111-1111-1111-1111', '4111.1111.1111.1111']) assert.equal(hasSecret(t), true, t);
});
