# Charges and discounts as rules

Status: **frozen 2026-12-25** after [review](optimiser-review.md). Replaces the fixed fee fields used today.

## Why

Shops change charges without warning: a fee appears, disappears, or depends on rain. Code with a field for each known fee is wrong the next day. So Jhola has **no list of fees**. Every charge and every discount is a rule: data that an agent reads and code checks and calculates.

## A rule

```js
{ id, app: 'blinkit', label: 'Delivery charge',            // the shop's own words
  effect: 'add' | 'subtract',
  amount: { flat: 3000 } | { percent: 25, of: 'counted', cap: 20000 },
  when: [['goods', '<', 19900]],
  slot: 'shop' | 'code' | 'card' | 'cashback', stacks: false,  // discounts only
  except: ['baby_food'], uses: { per: 'month', max: 1 },
  paid: 'now' | 'later', from, until, quote, source, seenAt, trust }
```

Several bands are several rules. Two examples:

| In words | Rule |
| --- | --- |
| ₹30 delivery below ₹199 | add 3000 when goods < 19900 |
| 25% off up to ₹200 from ₹599, SBI Visa debit | subtract 25% of counted, cap 20000, when counted >= 59900 and bank = sbi and network = visa and type = debit |

## Fixed goals, free means

People set a few high-level rules. The agent decides everything below them from what it sees.

| Fixed, in code | Free, decided from the situation |
| --- | --- |
| Buy what was asked, or ask first | Which words to search, which result to open, when to try another name |
| Lowest total the person will pay | Which app, how many carts, which item moves where |
| Never pay, never fill without a yes | Which page to read next for a charge or offer |
| Stay in the family limit and the checking limit | Which carts are worth asking the shop to price |
| Say how sure we are | What an unknown charge is, and which rule describes it |

The agent proposes. Code scores every proposal by the same goal and refuses any that breaks a fixed rule. So a new charge, shop layout or offer needs no new code, but it cannot loosen a limit.

## The small language

Closed on purpose, so an agent can describe a new charge but cannot invent behaviour.

| Part | Allowed |
| --- | --- |
| Facts about the cart | `goods`, `counted` (goods that qualify), `after` (after shop discounts), `packs` |
| Facts about the moment | `hour`, `weekday`, `date`, `demand` (rain or rush notice seen) |
| Facts about the person | `member`, `bank`, `network`, `type`, `tier`, `product`, `payBy`, `channel`, `used`, `firstOrder` |
| Comparisons | `=`, `!=`, `<`, `>`, `>=`, `in`. All must hold |

Something it cannot say, such as "buy 2 get 1", is kept as text, shown to the person, and not counted. The same goes for an offer with even one condition we cannot express. When the same kind turns up often, we extend the language, with a test.

### What real offers taught us

21 offers and 10 charges are recorded in `test/fixtures/offers.js`, with their words and source. The first version of this language could not say these:

| Real wording | Added |
| --- | --- |
| "**Upto** 25% off" | `most: true`. Shown as "up to", never as a sum |
| "orders **above** ₹500", others "₹599 and above" | `>` as well as `>=` |
| "up to 3 times per card", "5 a month and ₹1,000 a month" | A use limit and a money limit per period |
| "Saturday only" | `weekday`, already there |
| One code per order, while card cashback still counts | `slot: 'code' \| 'card' \| 'cashback'`, one offer in each |
| Card used through UPI does not count | `payBy: 'card'` |
| "Valid on app only" | `channel: 'app'`. We cannot test it, so it is only "maybe" |

Pages also disagree. One says a Kotak offer runs to March 2027, the bank's own page said it ended in November. In one month Zepto's handling fee was reported as ₹13 and as ₹0. Only the shop's bill settles it.

### What a rule means, exactly

Settled by 31 bills worked out by hand in `test/fixtures/bills.js`, before the bill function exists.

| Question | Answer |
| --- | --- |
| Part of a paisa | A charge rounds up, a discount rounds down |
| Tax on a charge | `tax: 18` beside the amount |
| Kind of goods unknown | Does not count for an offer that leaves some kinds out |
| Several cards | One card must meet every condition. Facts of two cards are never mixed |
| Several offers | Automatic shop discounts (`slot: shop`) always apply. Of code, card and cashback, use the one that gives the lowest bill. Combine them only when each says `stacks`, and leave one out when that is cheaper |
| Order | `after` is goods less the shop code. A line on `goods` ignores discounts; a shop that differs gets a rule on `after` |
| Discount above the goods | Stops at the goods. Charges are still paid |
| Codes and card offers | Only in the "maybe" total, because the person must do something and the shop may refuse. Cashback is in neither |
| Last day | Counts until midnight in India |
| Empty cart | No charges |

## From page to total

| Step | Who | What |
| --- | --- | --- |
| Read | Agent or text rule | Proposes rules with the exact quote |
| Trust | Code | The address we fetched decides: a fixed list of shop and bank sites is official, all else is only reported |
| Check | Code | Known words only, sane amounts, date valid, every number in the rule is in the quote, quote is in the page |
| Conflict | Code | Newer beats older and billed beats read, for the same label. If still unclear, take the one worse for the person |
| Fit | Code | Which rules apply to this person, now. Card facts never leave the server |
| Add up | Code | One bill function, used by the solver, the screen, limits and tests |
| Compare | Code | Real bill against ours, line by line |
| Learn | Agent, then code | Names an unknown line. Counts for today only until seen on two bills |

## What stays fixed

Not prices, fees or offers. Only safety: approval, no payment, family limit, spending limit, ₹20 for an extra cart (the family can change it), and at most one second fill.

Today's fee table survives only as the last guess for an app we have never read. It is marked "guessed", and the plan is tested against it being wrong.

## Why this is neurosymbolic

The reading side can meet something new and describe it. The deciding side gives the same answer for the same rules, can show each step, and can be tested. A wrong reading can give a wrong estimate. It cannot place an order, skip approval, or change how sums are done.
