// Official shop connections (docs/design/shops.md). Not wired into the app yet.
//
//   const shops = createShops();
//   const { url } = await shops.start(uid, 'instamart', 'http://localhost:8765/callback');
//   await shops.finish(uid, { code, state });
//   const shop = shops.shop('instamart', uid);   // can, addresses, search, price, fill
//
// Every failure is a ShopError with a `code`; one shop's failure stays with that call.
import { instamart } from './instamart.js';
import { callTool, listTools, withClient } from './net.js';
import { allow, ShopError, SHOPS } from './policy.js';
import { createSignIn } from './signin.js';
import { zepto } from './zepto.js';

export { ShopError, SHOPS };

const ADAPTERS = { instamart, zepto };
const MAX_WAIT_S = 10;

export function createShops({ env = process.env, shops = SHOPS, timeoutMs = 15000, now = Date.now, readOnly = false } = {}) {
  const shopOf = (id) => {
    if (!Object.hasOwn(shops, id)) throw new ShopError('unknown_shop');
    return shops[id];
  };
  const signIn = createSignIn({ shopOf, env, now, timeoutMs });

  async function send(uid, shopId, run) {
    const token = signIn.token(uid, shopId);
    try {
      return await withClient(shopOf(shopId).url, token, timeoutMs, run);
    } catch (err) {
      if (err.code === 'sign_in_again') signIn.forget(uid, shopId);
      throw err;
    }
  }

  // A read that was told to wait does so once. A change is never sent twice.
  async function read(uid, shopId, run) {
    try {
      return await send(uid, shopId, run);
    } catch (err) {
      if (err.code !== 'busy' || err.retryAfter === null || err.retryAfter > MAX_WAIT_S) throw err;
      await new Promise((resolve) => setTimeout(resolve, err.retryAfter * 1000));
      return send(uid, shopId, run);
    }
  }

  // The only way a tool is ever called.
  async function call(uid, shopId, name, args, approval) {
    const kind = allow(shopOf(shopId), name, approval, readOnly);
    const run = (client, options) => callTool(client, name, args, options);
    return kind === 'read' ? read(uid, shopId, run) : send(uid, shopId, run);
  }

  function shop(shopId, uid) {
    shopOf(shopId);
    const adapter = ADAPTERS[shopId];
    const bound = (name, args, approval) => call(uid, shopId, name, args, approval);
    return {
      can: adapter.can,
      addresses: () => adapter.addresses(bound),
      search: (items, address) => adapter.search(bound, items, address),
      price: (lines, address, approval) => adapter.price(bound, lines, address, approval),
      fill: (lines, address, approval) => adapter.fill(bound, lines, address, approval),
    };
  }

  return {
    start: signIn.start,
    finish: signIn.finish,
    status: signIn.status,
    disconnect: signIn.disconnect,
    // What the shop offers, for people to read. Listing a tool does not allow it.
    tools: (uid, shopId) => read(uid, shopId, listTools),
    call,
    shop,
  };
}
