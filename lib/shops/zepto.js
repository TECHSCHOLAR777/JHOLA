// Zepto publishes no tool format, so there is no mapping yet. Run scripts/shop-check.js zepto,
// then write it from the printed tool names and input shapes (and add them to policy.js).
import { ShopError } from './policy.js';

const unknown = async () => { throw new ShopError('not_known_yet'); };

export const zepto = {
  can: Object.freeze({ search: false, price: false, fill: false, guest: false }),
  addresses: unknown,
  search: unknown,
  price: unknown,
  fill: unknown,
};
