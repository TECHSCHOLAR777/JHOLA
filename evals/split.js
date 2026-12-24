// npm run eval:split -- [small] [large]
// Small baskets against try-everything, then the time and proven share for 25 items on 3 apps.
import { splitBasket } from '../public/lib/split.js';
import { randomCase, solve, tryEverything } from '../test/split.test.js';

const [small = 5000, large = 150] = process.argv.slice(2).map(Number);

let mismatches = 0;
for (let seed = 1; seed <= small; seed++) {
  const basket = randomCase(1000 + seed);
  const want = tryEverything(basket);
  const got = solve(basket);
  if (got.score !== want.score || Object.values(got.carts).flat().length !== want.bought) {
    if (++mismatches <= 5) console.log(`mismatch at seed ${1000 + seed}: ${got.score} against ${want.score}`);
  }
}
console.log(`small baskets (3 to 7 items, 2 to 4 apps): ${small}, mismatches: ${mismatches}`);

for (const apps of [3, 4]) {
  const times = [];
  let proven = 0;
  for (let seed = 1; seed <= large; seed++) {
    const basket = randomCase(seed, { n: 25, apps });
    const start = performance.now();
    const got = splitBasket(basket);
    times.push(performance.now() - start);
    proven += got.proven;
  }
  times.sort((a, b) => a - b);
  console.log(`25 items, ${apps} apps: ${large} baskets, proven ${((100 * proven) / large).toFixed(1)}%, median ${times[large >> 1].toFixed(0)} ms, slowest ${times.at(-1).toFixed(0)} ms`);
}
if (mismatches) process.exit(1);
