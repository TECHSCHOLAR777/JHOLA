// Ties TinyFish calls to the job that made them, without threading a signal
// through every chore. runChore() runs each chore inside a scope; the TinyFish
// client reads it to stop new paid work after a cancel and to record run IDs
// so cancelJob() can call cancelRun on them.
import { AsyncLocalStorage } from 'node:async_hooks';

const als = new AsyncLocalStorage();

export function createScope(jobId) {
  return { jobId, controller: new AbortController(), runIds: new Set() };
}

export const runInScope = (scope, fn) => als.run(scope, fn);
export const currentScope = () => als.getStore() || null;
