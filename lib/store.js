// Tiny JSON-file persistence in ./data (kept local; nothing leaves your machine
// except what you send to TinyFish to do the job).
//
// Files are per user: the household owner (modes `none` / `password`) uses
// DATA_DIR itself, so old installs keep their data; each bring-your-own-key
// user gets DATA_DIR/users/<uid>/. The user comes from lib/context.js.
import fs from 'node:fs';
import path from 'node:path';
import { OWNER, currentUid } from './context.js';

export const DATA_DIR = path.resolve(process.env.JHOLA_DATA_DIR || process.env.ERRAND_DATA_DIR || 'data');
// A test must never reach a real family's data: it stops here unless it was given its own folder.
if (process.env.NODE_TEST_CONTEXT || /\.test\.js$/.test(process.argv[1] || '')) {
  const real = path.resolve(import.meta.dirname, '..', 'data');
  if (!process.env.JHOLA_DATA_DIR || DATA_DIR === real || DATA_DIR.startsWith(real + path.sep)) throw new Error('Tests must set JHOLA_DATA_DIR to a temporary folder');
}

const UID_RE = /^[a-f0-9]{16}$/;
const made = new Set();

export function userDir(uid = currentUid()) {
  if (uid !== OWNER && !UID_RE.test(uid)) throw new Error('bad uid');
  const dir = uid === OWNER ? DATA_DIR : path.join(DATA_DIR, 'users', uid);
  if (!made.has(dir)) { fs.mkdirSync(path.join(dir, 'shots'), { recursive: true }); made.add(dir); }
  return dir;
}

export const shotsDir = (uid = currentUid()) => path.join(userDir(uid), 'shots');

// Every uid that has a data folder (the owner first).
export function listUids() {
  let dirs = [];
  try { dirs = fs.readdirSync(path.join(DATA_DIR, 'users')).filter((d) => UID_RE.test(d)); } catch {}
  return [OWNER, ...dirs];
}

// Missing file → fallback. Unreadable JSON → the bad file is moved aside to
// `<name>.corrupt-<ts>` (so the next write cannot destroy it) and we log loudly.
export function readJSON(name, fallback, uid = currentUid()) {
  const file = path.join(userDir(uid), name);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (err) {
    if (err.code !== 'ENOENT') console.error(`[store] cannot read ${name}: ${err.code || err.message}`);
    return fallback;
  }
  try { return JSON.parse(text); } catch (err) {
    const aside = `${file}.corrupt-${Date.now()}`;
    try { fs.renameSync(file, aside); } catch {}
    console.error(`[store] !!! ${name} is not valid JSON (${err.message}). Moved it to ${path.basename(aside)} and started fresh.`);
    return fallback;
  }
}

export function writeJSON(name, value, uid = currentUid()) {
  const file = path.join(userDir(uid), name);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2));
  fs.renameSync(`${file}.tmp`, file);
}

export async function writeJSONAsync(name, value, uid = currentUid()) {
  const file = path.join(userDir(uid), name);
  await fs.promises.writeFile(`${file}.tmp`, JSON.stringify(value));
  await fs.promises.rename(`${file}.tmp`, file);
}
