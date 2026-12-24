// How many paid runs a user started today (India time). The count is written
// before the run starts: a crash may count one too many, never one too few.
import fs from 'node:fs';
import path from 'node:path';
import { userDir, readJSON, writeJSON } from './store.js';

const FILE = 'spend.json';
export const DEFAULT_DAILY_RUNS = 40;
export const validDailyRuns = (n) => Number.isInteger(n) && n >= 5 && n <= 200;

export const today = (now = Date.now()) => new Date(now + 330 * 60e3).toISOString().slice(0, 10); // UTC+5:30

export function dailyRuns() {
  const n = readJSON('settings.json', {})?.dailyRuns;
  return validDailyRuns(n) ? n : DEFAULT_DAILY_RUNS;
}

// Runs used today, or null when the file cannot be trusted. Read directly:
// readJSON moves a broken file aside, which would reset the count to zero.
function used() {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(userDir(), FILE), 'utf8'));
    if (typeof s?.day !== 'string' || !Number.isInteger(s.runs) || s.runs < 0) return null;
    return s.day === today() ? s.runs : 0;
  } catch (err) {
    return err.code === 'ENOENT' ? 0 : null;
  }
}

export function left() {
  const n = used();
  return n === null ? 0 : Math.max(0, dailyRuns() - n);
}

export function assertCanSpend() {
  if (left() > 0) return;
  const message = used() === null
    ? 'Jhola cannot read today\'s spending record, so it has stopped. Ask your caretaker.'
    : 'Jhola has reached today\'s limit for checking shops. Please try again tomorrow.';
  throw Object.assign(new Error(message), { status: 429, code: 'daily_limit', expose: true });
}

// Call right before a paid request. Synchronous, so two callers cannot both take the last one.
export function spend(kind) {
  try { assertCanSpend(); } catch (err) {
    console.warn(`[spend] refused a ${kind} start: ${err.code}`);
    throw err;
  }
  writeJSON(FILE, { day: today(), runs: used() + 1 });
}
