# Testing and build order

## Tests

| Level | What |
| --- | --- |
| Unit | Every row of [edge-cases.md](edge-cases.md), checking name, amount, unit, need and detail together |
| Rules | All 320 combinations from [understanding.md](understanding.md): open means no run, hard line means no default, nothing corrected silently |
| Typos | At least 60 labelled slips and 40 real words that must not be changed. Report first-suggestion hits and silent mistakes |
| Money | A fake at `lib/tinyfish.js` counts paid calls through the real routes. Unclear lists give 0 |
| Routes | Direct calls that try to skip the gate, forge fields, or approve a swap nobody accepted |
| Failure | Crash and restart, double tap, broken spend file, app blocked twice, network error on a paid call |
| Evals | Whole conversations. A held-out set the builders do not see |

A bug fix starts with a failing test.

## Build order

Each step ships alone with all tests green. Steps in one row touch different files and may run together.

| Step | Work | Files |
| --- | --- | --- |
| 1a | Reader fixes | `lib/basket/parse.js` |
| 1b | Catalogue, confidence, questions | `lib/needs/catalog.js`, `lib/needs/resolve.js` |
| 1c | Spend count, paid-call rules, leftovers, labs switch | `lib/spend.js`, `lib/tinyfish.js`, `lib/jobs.js`, `server.js` |
| 2 | Fit, accepted swaps, cart comparison | `lib/needs/fit.js`, `public/lib/basket.js`, `lib/basket/jhola.js`, approve route |
| 3 | One gate: parse, start, rerun and chat use `resolve` | `server.js`, `lib/assistant/`, `lib/household.js` |
| 4 | Secret check everywhere, router test, evals, held-out run | `lib/safety.js`, `evals/`, tests |
| 5 | Screens, from [interface.md](interface.md) | `public/` |
| 6 | Languages, one at a time | catalogue, reader |
