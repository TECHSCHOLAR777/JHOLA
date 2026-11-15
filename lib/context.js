// Who is this request (or background job) for? An AsyncLocalStorage that
// carries { uid, key }: the user's id and, in bring-your-own-key mode, their
// TinyFish API key. The key lives only here, in memory. Never log or store it.
//
// Background jobs keep the context because AsyncLocalStorage follows the
// promise chain started inside the request (see runChore in lib/jobs.js).
import { AsyncLocalStorage } from 'node:async_hooks';

export const OWNER = 'owner'; // the single household in `none` / `password` modes

const als = new AsyncLocalStorage();

// useEnv: this user's TinyFish key is the server's own TINYFISH_API_KEY (modes none / password).
export const runAs = (ctx, fn) => als.run(Object.freeze({ uid: ctx.uid || OWNER, key: ctx.key || null, useEnv: !!ctx.useEnv }), fn);
export const currentUser = () => als.getStore() || null;
export const currentUid = () => als.getStore()?.uid || OWNER;
