// Ties TinyFish calls to the job that made them, without threading a signal
// through every chore. runChore() runs each chore inside a scope; the TinyFish
// client reads it to stop new paid work after a cancel and to record run IDs
// so cancelJob() can call cancelRun on them.
import { AsyncLocalStorage } from 'node:async_hooks';

const als = new AsyncLocalStorage();

// onRuns is told whenever the set of live run IDs changes, so it can be saved.
export function createScope(jobId, onRuns = () => {}) {
  const runIds = new Set();
  return {
    jobId,
    controller: new AbortController(),
    runIds,
    refused: null, // the daily-limit sentence, once a paid start was refused
    addRun(id) { runIds.add(id); onRuns(); },
    endRun(id) { if (runIds.delete(id)) onRuns(); },
  };
}

export const runInScope = (scope, fn) => als.run(scope, fn);
export const currentScope = () => als.getStore() || null;
