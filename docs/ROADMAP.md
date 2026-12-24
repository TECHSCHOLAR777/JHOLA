# Roadmap

Ideas from the original pitch (`docs/PROJECT.md`), the 14-Oct design spec (`docs/SPEC-2026-10-14.md`, recovered from branch `local-master-backup-14-oct`) and `DIAGNOSIS.md`, checked against the code on 2026-11-15.

## Done (wave 1, merged 2026-12-25)

Key sessions and per-user isolation, cancel and approval timeout, basket engine fixes, server-side order-placed guard, Preact frontend, Docker deploy files, CI.

## Now (wave 2): the assistant

Goal: an agent a reviewer can run, question and measure. Requirements come from the internship listing (LLM planning and tools, AIML patterns, ambiguous and unexpected inputs, safety review, reproducible docs).

| # | Work | Done when |
| --- | --- | --- |
| 1 | Parser asks instead of guessing on unclear lines | negation, Hindi script, missing commas and huge quantities have tests |
| 2 | Safety guards without false or missed alarms | each known failure has a test |
| 3 | LLM tool loop with conversation state | scripted-model tests cover refusals, loop limit and model failure |
| 4 | AIML layer in front of the LLM for greetings, help and payment refusals | fixed answers use no LLM call and work with no key |
| 5 | Demo mode with recorded prices | full flow runs with no key, no login, no cost, and is labelled as demo |
| 6 | Chat routes and screen | list, question, answer, price check, plan work in the browser |
| 7 | Eval suite: 20 to 50 tasks, several trials each | graded on final state, reports pass rate and all-trials-pass rate, results committed only from real runs |
| 8 | README, architecture and failure log | a new person can set up and reproduce the results |

Rules for this wave: one scope per change, a failing test before each fix, no dependency without a clear need, money and approval rules enforced in code and never only in a prompt.

## Next (wave 3): from one basket to running the household

The basket is one moment. The real goal is that a parent's kitchen stays stocked, at a fair price, without the family worrying. Every feature below serves one part of that goal and reuses data past baskets already hold, so it adds no new paid runs.

| Household goal | Feature | Built on |
| --- | --- | --- |
| Never run out | "Your usuals" and one-tap order again, with a gentle "you may be low on atta" | item history in past baskets |
| Pay a fair price | "Usually ₹27, today ₹34" on the plan | prices seen in past baskets |
| Spend less on checking | Reuse prices seen in the last 30 minutes, labelled with their age | offers in past baskets |
| Family peace of mind | Spending limit and items to avoid, enforced on the server before any cart is filled | approval gate, caretaker PIN |
| Easy to use | Speak the list in Hindi or English | browser speech input |
| Prove it helps | Savings record: rupees saved against the best single app, and what checking cost | plan totals, usage |

## Later ideas

1. **Fee notes on the plan.** Spec: "Zepto alone would add a ₹35 small-cart fee." The optimiser knows this but never says it.
2. **Price watch with Monitor.** Watchlist of regular products. Search finds each public product page, Fetch confirms name and pack, Monitor checks daily (`CRON_TZ=Asia/Kolkata`) and alerts on a drop. Built once in `c0f1626` (`lib/chores/watch.js`), removed in `24e5798`.
3. **Runs survive restart.** Persist collected offers and run ids so a restart or refresh resumes or re-plans without paying for collection again. Spec planned SQLite.
4. **Basket ledger.** Per basket: minutes to plan, TinyFish cost, rupees saved against the best single app, success. Shown in Family. Answers whether the product saves more than it costs.
5. **Login health.** "Logged in, saved 3 days ago" per app, alert the caretaker when a profile expires.
6. **Order again.** One tap re-runs a past list.
7. **Plan-ready alert.** Notification and title badge when a plan waits for approval; caretaker alert on failure.
8. **Search and Fetch in the basket flow** as the fallback when an app blocks both the agent and the Browser scan.
9. **Order and Compare through India profiles** instead of a US agent proxy.

## Later

- Hindi UI and voice input (`hi-IN`).
- Own Indian residential proxy (`proxy_config.type: "custom"`) if the TinyFish India pool gets blocked.
- More apps (BigBasket, JioMart, Flipkart Minutes); the optimiser grows to 2^n subsets.
- Family accounts: one caretaker managing several parents under one key.

## Not planned

Automatic payment. Coupons and bank card offers.
