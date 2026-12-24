# Savings: inputs, outputs and what the user sees

Status: **frozen 2026-12-25** after [review](optimiser-review.md). Rules: [savings.md](savings.md). Solver: [optimiser.md](optimiser.md).

## Inputs

| Input | Comes from | If it is missing |
| --- | --- | --- |
| Items, amounts, limits | The resolved list | No paid check starts |
| Price, pack, stock | Agent, per app | Item is "not found" on that app |
| Fees | Real bill, else page, else last known, else a guess | Use the next one, and mark it |
| Offers | Shop and bank pages, then the cart | Plan without offers |
| Kinds of card | The Family screen, optional | Plan without card offers |
| Membership, such as free delivery | Seen on the page or bill | Assume none |
| Offers already used | Told by the person, or a cart that refused it | Say "if you have not used it this month" |
| Trouble worth it | Family setting, ₹20 for each extra cart | ₹20 |
| Family limit, avoid list | Family screen | None |
| Time now | Server clock, India | Always there |

## Output

```js
{ carts: [{ app, lines, goods, charges: [{ label, amount, from }], discounts: [{ label, amount }], toPay }],
  toPay: 81900, proven: true, extraCartCost: 2000,                   // paise
  offer: { id, step: 'card' | 'code', takesOff: 6000 } | null,       // one line, never in toPay
  withOffer: { carts, toPay, ifRefused: 83700 } | null,              // only when it clears both tests
  oneApp: { app, toPay }, why: [{ item, from, to, extraCost, gain }],
  unsure: [{ what, from: 'guessed' }], leftOut: [{ item, reason }] }
```

Every sentence on screen is made from these fields. No model writes a number.

## What the user sees

```text
Pay ₹819                       ₹23 less than Zepto alone

Zepto       6 items    ₹607
  Pay with your SBI debit card: may take off ₹60.
Blinkit     3 items    ₹212
  Soap is here because it brings free delivery.

[Fill 2 carts]     Prefer one app: Zepto ₹842
Fees and offers    Where these numbers come from
```

The figures are an example. There is one amount to pay. What an offer may take off is one smaller line, never a second total.

## Backups

Each step down still gives something useful. The person is told once, in one sentence.

| Level | Used when | The user sees |
| --- | --- | --- |
| 1. Best plan, proven | Normal | The plan |
| 2. Good plan, not proven | Time ran out | "This is the cheapest I found." |
| 3. Quick plan | The solver failed or its check disagreed | "I used a simpler comparison today." |
| 4. One app | Only one app answered | "Only Zepto answered, so I could not compare." |
| 5. Last prices | No app answered, prices under a day old exist | Old prices with their time. No filling from these |
| 6. The list | Nothing else works | The list, saved, with "Copy list" and "Try again later" |

## Flows

### Offers and cards

| Case | What happens |
| --- | --- |
| No offer fits, or gain under ₹20 | No question, no mention |
| Card list is empty | No question on the plan. Family screen has the list |
| An offer fits | One line under that cart. Nothing moves |
| Moving items for it would gain ₹20 or more | "Use this offer", with what is lost if it is refused |
| "Do not ask about cards" | Never again, until switched on in Family |
| Several cards could help | The one that takes off most |
| Person types a card number anywhere | Refused, not kept: "Please do not share card numbers. I only need the bank's name." |
| Offer needs the family member's card | "Only works if that card pays." |
| Offer text unclear | Left out of totals. Listed under "Offers I could not be sure about", with a link |
| Offer ends today | Said on the offer. No countdown |
| Offer refused at payment | The screen said so beforehand, with the full price. "It did not work" records that and stops counting it |

### Splitting carts

| Case | What happens |
| --- | --- |
| Split saves less than ₹20 per extra cart | One cart, with a line: "Two carts would save ₹12." |
| Person prefers one app | One tap, new total shown before anything is filled |
| Person moves or removes an item | Solved again at once. If a minimum is now missed: "Without soap this cart pays ₹30 delivery." |
| Item only on one app | Said on that item |
| App not logged in | Plan shown, with the best plan that needs no new login beside it |
| Family limit passed | Stops, says the amount, asks for the family PIN |
| A slightly larger basket is cheaper | A usual item may be suggested, with both totals. Never added by itself |

### After filling

| Case | What happens |
| --- | --- |
| Bill as expected | "Your carts are ready." |
| Bill differs by ₹10 or less | Real amount shown, no alarm |
| Bill higher, same plan still best | What changed: "Zepto added a ₹15 rain fee." |
| Bill higher, another plan now ₹20 or more cheaper | Both shown. A second fill needs a new yes and says it uses one more check |
| One cart filled, one failed | Which is ready, which is not, and what the ready one costs alone. "Do not pay yet if you want to compare again." |
| Item sold out in the cart | Cart shown without it, any lost offer named, closest product offered |
| Unknown line on the bill | Its own words from the bill, and its amount |
| Person waits a long time before paying | After 30 minutes: "Prices may have changed. Check the total before paying." |
| Daily limit reached | What is ready stays. "No more checks today." |
| Server restarted | "Check your cart before you pay." Nothing continues by itself |

## Words

Say: cart, offer, to pay, maybe. Do not say: optimise, solver, constraint, agent, coupon stacking. Hindi and English texts are written together, not translated later.
