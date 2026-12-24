# Discounts and cards

Status: draft 1, 2026-12-25, waiting for adversarial review. How the total is minimised: [optimiser.md](optimiser.md).

## What real offers look like

Read on 2026-12-25 from public pages. They show why a fixed formula cannot work.

| Fact | Example |
| --- | --- |
| Percent with a cap and a minimum | SBI Visa debit on Zepto: 25% off, up to ₹200, on ₹599 or more ([source](https://community.tapnow.in/t/sbi-visa-debit-grocery-offers-till-31-dec-2026-bigbasket-and-zepto/2877)) |
| Depends on the exact card | Same bank, cheaper card, smaller cap |
| Limited use | Once per card per month; once in the whole period |
| Some items do not count | Baby food, tobacco, sometimes milk |
| Money now or later | Instant discount, or cashback weeks later |
| Fees move | Zepto dropped its handling fee in November 2025; another shop's went from ₹5 to ₹13 within 2026 ([source](https://thehindubusinessline.com/companies/the-end-of-free-convenience-quick-commerce-platforms-raise-fees-as-focus-shifts-to-profitability/article71849684.ece)) |

## One shape for every rule

```js
{ id, app: 'zepto', kind: 'percent' | 'flat' | 'free_delivery', value: 25, cap: 200, min: 599,
  counts: { except: ['baby_food', 'milk'] },
  needs: { bank: 'sbi', network: 'visa', type: 'debit', tier: ['platinum'], code: null, member: null, newUser: false },
  when: 'now' | 'later', uses: { per: 'month', max: 1 }, stacks: false,
  until: '2026-12-31', source, quote, seenAt, trust: 'billed' | 'official' | 'reported' }
```

- An agent or a text rule proposes it. Code checks it: known fields, sane numbers, a future date, and the `quote` must appear in the page text and contain the same numbers. Otherwise it is dropped.
- `stacks` is false unless the text says so. An unclear exclusion means the item does not count.
- `billed` was seen on a real cart bill. `official` is a shop or bank page. `reported` is anyone else and never enters a total.

## Where offers come from

| Source | Cost | How often |
| --- | --- | --- |
| Bank and shop offer pages, through Search and Fetch | No agent run | Once a day, shared by all lists |
| Offers visible while checking prices | Part of the same run | Each check |
| Coupons and fees on the cart page | Part of the fill run | After approval |

## Cards and privacy

We need to know which offers fit, not who the person is.

1. **Only ask when it matters.** First plan without cards. If a card offer would lower the bill by ₹20 or more, ask about that one: "An SBI Visa debit card may save ₹151 on this list. Do you have one?" Yes, No, Do not ask about cards.
2. **Only kind of card.** Bank, network, debit or credit, tier. Never number, name, expiry, CVV, limit or balance. The answer is a tap, not a text box, so there is nowhere to type a number.
3. **It stays on the server, in that user's folder.** Agents fetch all offers and code matches them here. No shop, agent or model is told which cards someone has.
4. **Visible and removable** on the Family screen. Not in logs or job history.
5. **No card advice.** Jhola never suggests getting a card, and takes no commission.
6. Jhola does not type card details, apply card offers or pay. The person does that on the shop's page.

## Honest totals

A card offer is only certain on the payment page, where Jhola never goes. So the plan shows two numbers:

> To pay ₹607. With your SBI offer, about ₹456, if the shop accepts it when you pay.

If the plan that counts on the offer differs from the plan that does not, show both, and say what is lost if the offer fails. Cashback is shown apart and never subtracted from "To pay".

## We do not

Make extra accounts, claim "new user" twice, use codes from strangers, get around a use limit, or add things nobody asked for to reach a minimum. Bringing forward a usual item can be suggested; the person decides.
