# The basket optimiser

Status: **frozen 2026-12-25**, after an [attack](optimiser-review.md) with 21 findings and a contest between methods. Charges and discounts: [rules.md](rules.md). Cards: [savings.md](savings.md). What the user sees: [savings-flows.md](savings-flows.md).

## The problem

Buy every item on the list for the lowest total bill, across apps, when each cart's charges and discounts depend on what else is in it.

Items cannot be decided one by one. Say delivery on Zepto costs ₹30 below ₹199, and its cart stands at ₹185. Soap costs ₹40 on Blinkit and ₹45 on Zepto. Moving it costs ₹5 more and saves ₹30.

The general problem is NP-hard ([Błażewicz and others, 2010](https://www.academia.edu/download/87160866/BKMUW_amcs10.pdf)). Home lists are small, so most can be solved exactly.

## Two halves

| Agents and models read | Code decides |
| --- | --- |
| Prices, packs, stock, charges, offer text | Is this rule well formed, from a trusted page, and does it fit this person? |
| What an unknown line on a bill is | Which item goes in which cart, and what the total is |
| Plain words for why | Limits, approval, spending |

A model never does the arithmetic and never moves an item. It gets amounts, never card names.

## The problem in exact terms

- One cart per app. At most **3 carts**, chosen from up to 4 apps.
- Each item goes to one cart, whole. For each item and app the product is the one the person sees as best. **The solver chooses the app, never the product.**
- Goal, in this order: most items bought, then lowest `bills + ₹20 for each cart after the first`, then fewer carts, then a fixed order of app names. The family can change the ₹20.
- Only sure money counts: goods, charges, and automatic shop discounts. A code or card offer never moves an item, unless the person taps to use it.
- Money is whole paise.

## Method

1. **Quick plan:** moves and swaps from several starts. There is always an answer.
2. **Prove or improve:** each cart has a few modes (which charges and discounts are on). Go through mode combinations, cheapest possible first. Drop any whose best imaginable total is no better than the plan in hand. When a cart is short of a line it needs, that imagined total includes the least it costs to move enough goods there.
3. Stop when nothing can be better, or after 300 ms.
4. **Modes only give limits. One bill function prices every candidate**, and it is the same one the screen, family limit and tests use.

The answer says `proven: true` or `false`. The size of the gap goes to the log, not to the person.

## Contest

Reviewer's prototype, made-up baskets, this laptop. Full table in the [review](optimiser-review.md).

| Question | Result |
| --- | --- |
| Same total as trying everything | 7,000 of 7,000 baskets of 4 to 9 items, for both exact methods |
| Today's code, billed with offers | Not best in 66 to 68%, worst ₹240 |
| Quick plan alone | Not best in 3 to 4%, worst ₹50 |
| 10 to 15 items, 3 carts, proven in 300 ms | 99 to 100% |
| 25 items, 3 carts, proven in 300 ms | 83 to 88% with the better limit, 56 to 70% without |
| 25 items, 4 carts | 9 to 32%, so 4 carts are out |

## Unsure numbers

Every charge says where it came from: billed, official, seen or guessed. Solve once with likely values and once with every guess at its worst. Speak up only if the winner changes by ₹20 or more.

## After filling

Read the real bill, compare line by line, correct the rule, solve again for free. A second fill costs money: at most once, with a new yes, and only for ₹20 or more.

## Proof it must pass

- Same score as an independent try-everything on 5,000 random baskets.
- Never worse than the quick plan or the best single app.
- Adding a discount never raises the score. Adding a charge never lowers it.
- 25 items, 3 apps: an answer within 300 ms, with the proven share reported.
- Real baskets: planned against the shop's bill, in [EVALUATION.md](../EVALUATION.md).

## Not doing

Second cart on one app (Jhola cannot see payment, so the second fill would empty the first). Items split between carts. A dearer pack to reach a minimum. Each has a finding in the review.
