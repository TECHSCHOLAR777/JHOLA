// "Delete everything" and "Download my data", for one user's own folder only.
import fs from 'node:fs';
import path from 'node:path';
import { OWNER } from './context.js';
import { DATA_DIR, readJSON, userDir, writeJSON } from './store.js';
import * as jobs from './jobs.js';
import { SHOPS } from './shops/policy.js';
import { APP_NAMES } from '../public/lib/basket.js';

// Every file Jhola writes for a person. A list, not "everything here": the owner's folder is the data
// root, which also holds other users, the demo and whatever else was put there. spend.json stays:
// it is only today's count, and deleting it would reset the spending limit.
const OWNED = /^(?:jobs|settings|profile|words|chat|fees|accounts|shop-[a-z]+)\.json(?:\.tmp|\.now|\.corrupt-\d+)?$/;

// The folder must be the user's own, not a link that leads somewhere else.
function ownDir(uid) {
  const dir = userDir(uid); // throws on anything that is not a user id
  const real = (p) => fs.realpathSync.native(p);
  return real(dir) === (uid === OWNER ? real(DATA_DIR) : path.join(real(DATA_DIR), 'users', uid)) ? dir : null;
}

function removeFiles(dir) {
  for (const name of fs.readdirSync(dir)) if (OWNED.test(name)) fs.rmSync(path.join(dir, name), { force: true });
  const shots = path.join(dir, 'shots');
  // A link is removed, never followed. rmSync does the same for links further down.
  if (fs.lstatSync(shots).isSymbolicLink()) fs.unlinkSync(shots);
  else fs.rmSync(shots, { recursive: true, force: true });
  fs.mkdirSync(shots, { recursive: true });
}

/** Returns { left }: what could not be deleted, in plain words. Empty means all of it went. */
export async function eraseUser(uid, { shops, deleteProfile }) {
  const dir = ownDir(uid);
  // Checked before anything is read or removed through it.
  if (!dir) return { left: ['Your data folder is a link to another place, so nothing was deleted.'] };
  const left = [];
  for (const id of Object.keys(SHOPS)) {
    const name = APP_NAMES[id] ?? id;
    try {
      if ((await shops.disconnect(uid, id)) === false) left.push(`${name} may still list Jhola as connected; remove it in the ${name} app.`);
    } catch {
      left.push(`The ${name} connection.`);
    }
  }
  const keep = {};
  for (const [app, account] of Object.entries(readJSON('accounts.json', {}, uid))) {
    if (!account?.profileId) continue;
    try {
      await deleteProfile(account.profileId);
    } catch (err) {
      if (err.status === 404) continue;
      // Kept so that trying again can still find it.
      keep[app] = { profileId: account.profileId, connectedAt: null };
      left.push(`The saved ${APP_NAMES[app] ?? app} login at TinyFish; try again later.`);
    }
  }
  try {
    await jobs.forgetUser(uid);
    removeFiles(dir);
    if (Object.keys(keep).length) writeJSON('accounts.json', keep, uid);
  } catch (err) {
    console.error('[privacy] could not delete files:', err.code || err.message);
    left.push('Some saved files on this Jhola.');
  }
  return { left };
}

// Keys that name a credential, an id that acts like one, or a live link.
const HIDDEN = /token|secret|password|cookie|pinHash|pinSalt|profileId|profile_id|runIds?$|run_id|session|streaming|^live$|cdp/i;
const open = (v) => {
  if (Array.isArray(v)) return v.map(open);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !HIDDEN.test(k)).map(([k, x]) => [k, open(x)]));
};

export function exportData(uid) {
  const read = (name, fallback) => readJSON(name, fallback, uid);
  const connected = Object.fromEntries(Object.entries(read('accounts.json', {}))
    .map(([app, a]) => [app, { connectedAt: a.connectedAt ?? null, expired: !!a.expired }]));
  return open({
    exportedAt: new Date().toISOString(),
    lists: jobs.listJobs(uid),
    settings: read('settings.json', {}),
    profile: read('profile.json', {}),
    rememberedWords: read('words.json', {}),
    chat: read('chat.json', { log: [] }).log,
    fees: read('fees.json', {}),
    connectedApps: connected,
  });
}
