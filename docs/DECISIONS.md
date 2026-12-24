# Decisions (2026-11-15)

Outcome of a backend, frontend and product review. Details and bug list: `DIAGNOSIS.md`.

1. **v1 audience: anyone with their own TinyFish key (BYOK).** Owner's call, overriding the panel's single-household pick. Each visitor pastes a TinyFish key; runs bill to their account and their grocery logins live as profiles in their own TinyFish account. The server keeps keys in memory only and isolates data per key (`users/<uid>/`, owner checks on every job, window and screenshot). `AUTH_MODE=password` keeps the single-household mode for private installs.
2. **One core loop.** Type list → "Pay ₹X, saves ₹Y" → Approve → carts filled → "Pay in the app". Order, Compare and Forms move behind a `?labs` flag.
3. **Fix money and trust first.** Auth on every route, single active job, real cancel, approval timeout, server-side order-placed guard, fee-learning and multipack bugs, no positional result mapping.
4. **Frontend: Preact + htm, vendored, no build step.** Fixes the full re-render on every SSE event and makes escaping structural. Keep the current theme tokens; fix contrast.
5. **Measure before growing.** Track per basket: success, minutes, TinyFish cost, rupees saved. Widen access only if savings beat cost.
6. **AIML first, LLM second (2026-12-25).** Fixed questions (greetings, help, "please pay for me") get reviewed AIML answers: free, instant and the same every time. Only open requests reach the LLM. The assistant has no approve, pay or login tool, and code refuses a paid price check until the user has seen the list and replied.
7. **Household features read past baskets, no second database (2026-12-25).** Usuals, usual prices, reuse of fresh prices and savings are pure functions over stored jobs. One source of truth, testable without a server, and nothing new to migrate or leak. Limit: history covers the last 200 jobs per user.
8. **Understand first, spend later (2026-12-25).** Reading, doubt scoring and questions are free rules on the server; paid runs start only when every item is ready. Typos are suggested by confidence and never fixed silently. Paid calls are counted in one place, `lib/tinyfish.js`, so a new route cannot get around the limit. Design: `DESIGN.md`.
9. **Official shop connections before web agents (2026-12-25, proposed).** Instamart and Zepto run servers for shopping agents, and Blinkit publishes page tools. They return real bills and coupons, and they are how the shops invite agents in. Web agents become the fallback. Checkout is never callable. Waits for one signed-in test. Design: `design/shops.md`.
