// Tiny JSON-file persistence in ./data (kept local; nothing leaves your machine
// except what you send to TinyFish to do the job).
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.env.JHOLA_DATA_DIR || process.env.ERRAND_DATA_DIR || 'data');
fs.mkdirSync(path.join(DATA_DIR, 'shots'), { recursive: true });

// Missing file → fallback. Unreadable JSON → the bad file is moved aside to
// `<name>.corrupt-<ts>` (so the next write cannot destroy it) and we log loudly.
export function readJSON(name, fallback) {
  const file = path.join(DATA_DIR, name);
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

export function writeJSON(name, value) {
  const file = path.join(DATA_DIR, name);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2));
  fs.renameSync(`${file}.tmp`, file);
}

export async function writeJSONAsync(name, value) {
  const file = path.join(DATA_DIR, name);
  await fs.promises.writeFile(`${file}.tmp`, JSON.stringify(value));
  await fs.promises.rename(`${file}.tmp`, file);
}
