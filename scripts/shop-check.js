// Try one shop with your own account, on your own computer. Read-only: it cannot change a cart.
//   node --env-file-if-exists=.env scripts/shop-check.js instamart|zepto
// Needs SESSION_SECRET. SHOP_CHECK_PORT changes the sign-in return port (default 8765).
import { execFile } from 'node:child_process';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { OWNER } from '../lib/context.js';
import { createShops } from '../lib/shops/index.js';
import { clean } from '../lib/shops/instamart.js';

const ITEMS = ['milk', 'atta', 'sugar'];
const rupees = (p) => `₹${(p / 100).toFixed(2)}`;
const safe = (v) => clean(String(v), 200);

export async function check(shops, uid, shopId, print = console.log) {
  const tools = await shops.tools(uid, shopId);
  print(`\n${shopId}: ${tools.length} tools`);
  const shop = shops.shop(shopId, uid);
  for (const tool of tools) {
    print(`  ${safe(tool.name)}`);
    // No mapping yet: show what each tool takes so it can be written.
    if (!shop.can.search) print(`    takes: ${JSON.stringify(tool.inputSchema).replace(/[\p{Cc}\p{Cf}]/gu, ' ').slice(0, 2000)}`);
  }
  if (!shop.can.search) {
    print(`\nSearch, addresses and prices for ${shopId} are not known yet.`);
    return;
  }
  const addresses = await shop.addresses();
  print(`\nSaved addresses: ${addresses.map((a) => a.label).join(', ') || 'none'}`);
  if (!addresses.length) return;
  print(`Searching at: ${addresses[0].label}`);
  for (const item of ITEMS) {
    const from = Date.now();
    const [{ products }] = await shop.search([item], addresses[0].id);
    print(`\n${item}: ${products.length} products in ${((Date.now() - from) / 1000).toFixed(1)} s`);
    for (const p of products.slice(0, 5)) {
      print(`  ${p.name} ${p.pack} ${rupees(p.price)}${p.stock ? '' : ' (out of stock)'}${p.sponsored ? ' (sponsored)' : ''}`);
    }
  }
}

function openBrowser(url) {
  const [command, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  execFile(command, args, () => {}); // the address is printed too
}

async function signIn(shops, shopId) {
  const port = Number(process.env.SHOP_CHECK_PORT) || 8765;
  let done;
  const returned = new Promise((resolve, reject) => { done = { resolve, reject }; });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    if (url.pathname !== '/callback') return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'text/plain' }).end('Done. You can close this tab and go back to the terminal.');
    done.resolve(Object.fromEntries(url.searchParams));
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, 'localhost', resolve));
  const timer = setTimeout(() => done.reject(Object.assign(new Error('timeout'), { code: 'timeout' })), 5 * 60e3);
  try {
    const { url } = await shops.start(OWNER, shopId, `http://localhost:${port}/callback`);
    console.log(`Sign in on the shop's page:\n${url}\n`);
    openBrowser(url);
    await shops.finish(OWNER, await returned);
  } finally {
    clearTimeout(timer);
    server.closeAllConnections();
    server.close();
  }
}

async function main(shopId) {
  if (shopId !== 'instamart' && shopId !== 'zepto') throw new Error('Say which shop: instamart or zepto');
  if (!process.env.SESSION_SECRET) throw new Error('Set SESSION_SECRET in .env first (see .env.example).');
  const shops = createShops({ readOnly: true, timeoutMs: 30000 });
  if (!shops.status(OWNER, shopId).connected) await signIn(shops, shopId);
  const { until, scope } = shops.status(OWNER, shopId);
  console.log(`Connected${until ? ` until ${new Date(until).toLocaleString()}` : ' (end date not given)'}. Permission: ${scope ? safe(scope) : 'not said'}`);
  const from = Date.now();
  await check(shops, OWNER, shopId);
  console.log(`\nTotal time: ${((Date.now() - from) / 1000).toFixed(1)} s`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv[2]).catch((err) => {
    console.error(err.code ? `Stopped: ${err.code}` : err.message);
    process.exitCode = 1;
  });
}
