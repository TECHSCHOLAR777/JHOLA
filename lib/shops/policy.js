// What Jhola may do at each shop. A tool that is not named here is never called.
// Names match exactly: a new, renamed or re-cased tool stays refused until a person adds it.

export class ShopError extends Error {
  // Only a code (and a wait time): shop text can carry phone numbers and addresses.
  constructor(code, extra = {}) {
    super(code);
    this.name = 'ShopError';
    this.code = code;
    Object.assign(this, extra);
  }
}

export const SHOPS = Object.freeze({
  // Sign-in addresses from https://mcp.swiggy.com/.well-known/oauth-authorization-server
  instamart: Object.freeze({
    url: 'https://mcp.swiggy.com/im',
    issuer: 'https://mcp.swiggy.com/auth',
    resource: 'https://mcp.swiggy.com',
    authorize: 'https://mcp.swiggy.com/auth/authorize',
    token: 'https://mcp.swiggy.com/auth/token',
    register: 'https://mcp.swiggy.com/auth/register',
    revoke: 'https://mcp.swiggy.com/auth/logout',
    // Swiggy has one scope for everything, ordering included: the table below is the guard.
    scope: 'mcp:tools',
    tools: Object.freeze({ get_addresses: 'read', search_products: 'read', get_cart: 'read', update_cart: 'change-cart' }),
  }),
  // Sign-in addresses from https://auth.zepto.co.in/.well-known/oauth-authorization-server
  zepto: Object.freeze({
    url: 'https://mcp.zepto.co.in/mcp',
    issuer: 'https://auth.zepto.co.in',
    resource: 'https://mcp.zepto.co.in',
    authorize: 'https://auth.zepto.co.in/authorize',
    token: 'https://auth.zepto.co.in/token',
    register: 'https://auth.zepto.co.in/register',
    revoke: 'https://auth.zepto.co.in/revoke',
    // Catalogue and cart only. Never checkout or order.
    scope: 'dev.ucp.shopping.catalog.search:read dev.ucp.shopping.catalog.lookup:read dev.ucp.shopping.cart:manage',
    // Zepto publishes no tool names. Fill this in from a real run of scripts/shop-check.js.
    tools: Object.freeze({}),
  }),
});

export function allow(shop, name, approval, readOnly) {
  if (typeof name !== 'string' || !Object.hasOwn(shop.tools, name)) throw new ShopError('not_allowed');
  const kind = shop.tools[name];
  if (kind !== 'read') {
    if (readOnly) throw new ShopError('not_allowed');
    if (approval?.approved !== true) throw new ShopError('needs_approval');
  }
  return kind;
}
