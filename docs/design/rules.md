# Charges and discounts as rules

Status: draft 1, 2026-12-25, waiting for review. Replaces the fixed fee fields used today.

## Why

Shops change charges without warning: a fee appears, disappears, or depends on rain. Code with a field for each known fee is wrong the next day. So Jhola has **no list of fees**. Every charge and every discount is a rule: data that an agent reads and code checks and calculates.

## A rule

```js
{ id, app: 'blinkit', label: 'Delivery charge',            // the shop's own words
  effect: 'add' | 'subtract',
  amount: { flat: 3000 } | { percent: 25, of: 'counted', cap: 20000 },
  when: [['goods', '<', 19900]],
  except: ['baby_food'], uses: { per: 'month', max: 1 }, stacks: false,
  paid: 'now' | 'later', until, quote, source, seenAt, trust }
```

Several bands are several rules. Two examples:

| In words | Rule |
| --- | --- |
| ₹30 delivery below ₹199 | add 3000 when goods < 19900 |
| 25% off up to ₹200 from ₹599, SBI Visa debit | subtract 25% of counted, cap 20000, when counted >= 59900 and bank = sbi and network = visa and type = debit |

## The small language

Closed on purpose, so an agent can describe a new charge but cannot invent behaviour.

| Part | Allowed |
| --- | --- |
| Facts about the cart | `goods`, `counted` (goods that qualify), `after` (after shop discounts), `packs` |
| Facts about the moment | `hour`, `weekday`, `date`, `demand` (rain or rush notice seen) |
| Facts about the person | `member`, `bank`, `network`, `type`, `tier`, `code`, `used`, `firstOrder` |
| Comparisons | `=`, `!=`, `<`, `>=`, `in`. All must hold |

Something it cannot say, such as "buy 2 get 1", is kept as text, shown to the person, and not counted. When the same kind turns up often, we extend the language, with a test.

## From page to total

| Step | Who | What |
| --- | --- | --- |
| Read | Agent or text rule | Proposes rules with the exact quote |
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
