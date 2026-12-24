// Instamart's tools turned into Jhola's shapes. Source: https://mcp.swiggy.com/builders/docs/reference/instamart/
// Only the fields copied here leave a response; names, phone numbers and address lines are never copied.
import { ShopError } from './policy.js';

const bad = () => { throw new ShopError('bad_data'); };
const list = (v, max = 100) => (Array.isArray(v) && v.length <= max ? v : bad());
const object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : bad());

// Shop text is data: one line, no control characters or quotes, 120 at most.
export const clean = (v, max = 120) =>
  (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').replace(/["`]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : bad());

const ID = /^[\w.:-]{1,80}$/;
const idOf = (v, code = 'bad_data') => {
  if (typeof v === 'string' && ID.test(v)) return v;
  throw new ShopError(code);
};

// Rupees (number or "₹1,234.50") to whole paise. Anything else is an error.
export function paise(v) {
  if (typeof v === 'string') {
    const text = v.replace(/₹|Rs\.?|,|\s/gi, '');
    if (/^free$/i.test(text)) return 0;
    if (!/^-?\d+(\.\d{1,2})?$/.test(text)) bad();
    return Math.round(Number(text) * 100);
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v * 100 - Math.round(v * 100)) > 1e-6) bad();
  return Math.round(v * 100);
}
const price = (v) => { const p = paise(v); return p >= 0 ? p : bad(); };
const count = (v) => (Number.isInteger(v) && v >= 0 && v <= 1000 ? v : bad());

// The tool's data, from structuredContent or else the JSON text; with or without the {success, data} envelope.
function dataOf(result) {
  if (result.isError) throw new ShopError('shop_error');
  let body = result.structuredContent;
  if (!body || !Object.keys(body).length) {
    try { body = JSON.parse(result.content?.[0]?.text); } catch { bad(); }
  }
  if (object(body).success === false) throw new ShopError('shop_error');
  return object(body.data ?? body);
}

function addressLabel(a) {
  const text = clean(a.addressTag || a.addressCategory || '', 30);
  // A tag is typed by the person, so it may hold a number.
  return text.replace(/\+?\d[\d -]{4,}\d/g, '').trim() || 'Saved address';
}

async function addresses(call) {
  const out = [];
  for (let page = 1; page <= 3; page++) {
    const data = dataOf(await call('get_addresses', { page, pageSize: 10 }));
    for (const a of list(data.addresses)) out.push({ id: idOf(object(a).id), label: addressLabel(a) });
    if (!data.pagination?.hasMore) break;
  }
  return out;
}

function products(data) {
  const out = [];
  for (const product of list(data.products, 500)) {
    for (const v of list(object(product).variations)) {
      const cost = object(object(v).price);
      out.push({
        id: idOf(v.spinId), skuId: idOf(v.skuId), name: clean(v.displayName || product.displayName),
        pack: clean(v.quantityDescription ?? ''), price: price(cost.offerPrice), mrp: price(cost.mrp),
        stock: v.isInStockAndAvailable === true, sponsored: product.isPromoted === true,
      });
      if (out.length > 500) bad();
    }
  }
  return out;
}

async function search(call, items, address) {
  const at = idOf(address, 'bad_input');
  if (!Array.isArray(items) || !items.length || items.length > 40 || items.some((q) => typeof q !== 'string' || !q.trim() || q.length > 120)) {
    throw new ShopError('bad_input');
  }
  const out = [];
  for (const query of items) out.push({ query, products: products(dataOf(await call('search_products', { query, addressId: at }))) });
  return out;
}

function cart(data, wanted) {
  const empty = data.cartAbsent === true;
  const lines = list(data.items ?? (empty ? [] : null)).map((i) => ({
    id: idOf(object(i).spinId), name: clean(i.itemName), qty: count(i.quantity),
    price: price(i.discountedFinalPrice), stock: i.isInStockAndAvailable === true,
  }));
  const bill = empty ? null : object(data.billBreakdown);
  const amount = (row) => ({ label: clean(object(row).label), amount: paise(row.value) });
  const got = new Map();
  for (const l of lines) got.set(l.id, (got.get(l.id) || 0) + l.qty);
  return {
    lines,
    amounts: bill ? list(bill.lineItems, 50).map(amount) : [],
    toPay: bill ? amount(bill.toPay).amount : 0,
    coupons: null, // Instamart documents no coupon tool: not known
    matches: got.size === wanted.size && [...wanted].every(([id, qty]) => got.get(id) === qty),
  };
}

// Puts exactly these lines in the cart (anything else in it goes). The change is sent once.
async function fill(call, lines, address, approval) {
  const at = idOf(address, 'bad_input');
  if (!Array.isArray(lines) || !lines.length || lines.length > 50) throw new ShopError('bad_input');
  const wanted = new Map();
  const items = lines.map((l) => {
    const spinId = idOf(l?.id, 'bad_input');
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 30 || wanted.has(spinId)) throw new ShopError('bad_input');
    wanted.set(spinId, l.qty);
    return { spinId, skuId: idOf(l.skuId, 'bad_input'), quantity: l.qty };
  });
  try {
    return cart(dataOf(await call('update_cart', { selectedAddressId: at, items }, approval)), wanted);
  } catch (err) {
    if (['needs_approval', 'not_allowed', 'not_connected', 'sign_in_again'].includes(err.code)) throw err;
    // No clear answer: read what is in the cart. Never send the change again.
    let now;
    try { now = cart(dataOf(await call('get_cart', {})), wanted); } catch { throw new ShopError('cart_unknown'); }
    if (!now.matches) throw new ShopError('cart_unknown');
    return now;
  }
}

export const instamart = {
  can: Object.freeze({ search: true, price: true, fill: true, guest: false }),
  addresses,
  search,
  // Instamart can only bill what is in the real cart, so pricing needs the same approval as filling.
  price: fill,
  fill,
};
