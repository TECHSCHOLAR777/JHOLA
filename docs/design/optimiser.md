# The basket optimiser

Status: draft 1, 2026-12-25, waiting for adversarial review. Rules and cards: [savings.md](savings.md). What the user sees: [savings-flows.md](savings-flows.md).

## The problem

Buy every item on the list for the lowest total bill, across apps and carts, when each cart's fees and discounts depend on what else is in it.

Items cannot be decided one by one. Say Zepto gives 25% off, up to ₹200, from ₹599, and its cart stands at ₹560. Soap costs ₹40 on Blinkit and ₹45 on Zepto. Moving it to Zepto costs ₹5 more and takes ₹151 off the bill.

This is known as the internet shopping optimisation problem, and is NP-hard ([Błażewicz and others, 2010](https://www.academia.edu/download/87160866/BKMUW_amcs10.pdf)). Home lists are small, so we can still solve most exactly.

## Today

One best offer per item per app, then single-item moves. Checked against trying everything on 2,100 made-up baskets of 4 to 9 items: it missed the best plan in **296 (14%)**, by ₹7 on average and ₹32 at worst. It knows no discounts, and one cart per app.

## Two halves

| Agents and models read | Code decides |
| --- | --- |
| Prices, packs, stock, fees, offer text | Is this rule well formed and does it fit this person? |
| What an unknown line on a bill is | Which item goes in which cart |
| Which odd situation this looks like | What the total is, and whether it is proven best |
| Plain words for why | Limits, approval, spending |

The reading half copes with a changing world. The deciding half cannot make up a number. A model never does the arithmetic and never moves an item by itself: it calls the optimiser as a tool, with the same rules as everyone else.

## The loop

```mermaid
flowchart LR
  R[[Read shops and offers]] --> V[Check rules]
  V --> S[Solve]
  S --> A{Approve}
  A --> F[[Fill carts]]
  F --> B[Read real bills]
  B --> C{As expected?}
  C -- yes --> P[You pay]
  C -- no --> L[Correct the rule] --> S2[Solve again, free]
  S2 --> W{Worth switching?}
  W -- no --> P
  W -- yes --> A
```

A second fill costs money, so it happens at most once, only after a new yes, and only if it saves ₹20 or more.

## Model

- A **cart** is one order on one app. Each app starts with one. A second cart on the same app is tried only when its own rules allow a gain, up to 4 carts in all.
- Each item goes to exactly one cart with one product and pack choice. An item of several packs may be split between carts.
- Bill of a cart = goods + fees(goods, context) - discount(goods that count, card). Context is time, weather or demand fees seen, membership, and app address.
- Money is whole paise. No decimals.
- Hard rules: every item available is bought; stock; accepted products only; avoided items; family limit; shop minimum; each offer's use limit across all carts.
- Preference: an extra cart means an extra delivery, so it must save at least ₹20. The family can change that.

## Method

1. Each cart has a few **modes**: a fee band together with one offer or none. In one mode the bill is a straight line, valid between a lowest and highest amount of goods.
2. Start from today's fast answer, so there is always a plan.
3. Go through mode combinations, cheapest possible first. Skip any whose best imaginable total is no better than the plan in hand.
4. Inside a combination, place items by branch and bound.
5. Stop when nothing can be better, or after 300 ms. Report "best possible" or "within ₹X of the best possible". Never claim more.
6. A separate small function adds up the final bill from the rules. If it disagrees with the solver, use the fast answer and log it.

It runs on the server and in the browser, so a swap on screen is planned again at once.

## Unsure numbers

Each fee and offer carries where it came from: billed, official, seen or guessed. The plan is solved with the likely values, then again with each guess at its worst. If the winner changes, say which number decides it. A guess is never shown as a fact.

## Situations it must handle

| Situation | Behaviour |
| --- | --- |
| Cart just below a minimum | Pull in the item that costs least to move |
| Offer at its cap | Stop pushing goods there |
| Offer excludes some items | Only the others count towards minimum and discount |
| Two offers, one use each | Best pair across carts, not the best for each alone |
| Fee drops above a line, discount drops below another | Compare both sides of each line |
| Item missing on all but one app | Fixes that cart first |
| Rain or late-night fee appears | Solve again with it; suggest waiting only if the person asks |
| App fails midway | Solve again without it |
| Price or stock changes in the cart | Correct, solve, ask |
| Second cart on the same app | Fill the first, wait until the person has paid, then the second |
| Saving smaller than the trouble | One cart, and say what was given up |
| Two plans equal | Fewer carts, then fewer unsure numbers |

## Proof it works

- Against trying everything, on at least 5,000 small random baskets with fees, caps, minimums, exclusions and use limits: same total every time.
- Never worse than the fast answer or the best single app.
- Adding an offer never raises the total. Adding a fee never lowers it.
- 25 items, 3 apps, 6 offers: an answer within 300 ms, with the share proven best reported.
- Held-out real offers, read by a person first, to score the reading half.

## How this design gets finished

No solver code enters the product before gate 5. Each gate leaves something written.

| Gate | Question | Leaves |
| --- | --- | --- |
| 1. Facts | What do real offers and bills look like? | At least 20 real offers and every bill we have, as fixtures with their source |
| 2. Meaning | Can the rule shape say all of them, exactly? | The bill function, written first and checked by hand on those fixtures |
| 3. Attack | What breaks the model, the privacy or the person's trust? | A review, and an answer to each finding |
| 4. Contest | Which method is exact and fast enough? | At least two methods and the try-everything check, on the same baskets, with times |
| 5. Freeze | Are inputs, outputs and every flow above settled? | Frozen documents and test cases agreed before code |
| 6. Build | Bill function, solver, offers, cards, screens, in that order | Each with tests, each shipped alone |
| 7. Real | Does the planned bill match the shop's? | Planned against real, per line, in [EVALUATION.md](../EVALUATION.md) |
