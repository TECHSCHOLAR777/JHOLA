# Discounts and cards

Status: **frozen 2026-12-25** after [review](optimiser-review.md). How the total is minimised: [optimiser.md](optimiser.md).

## What real offers look like

Read on 2026-12-25 from public pages. They show why a fixed formula cannot work.

| Fact | Example |
| --- | --- |
| Percent with a cap and a minimum | SBI Visa debit on Zepto: "up to 25%" off, at most ₹200, on ₹599 or more ([source](https://community.tapnow.in/t/sbi-visa-debit-grocery-offers-till-31-dec-2026-bigbasket-and-zepto/2877)) |
| Depends on the exact card | Same bank, cheaper card, smaller cap |
| Limited use | Once per card per month; once in the whole period |
| Some items do not count | Baby food, tobacco, sometimes milk |
| Money now or later | Instant discount, or cashback weeks later |
| Fees move | Zepto dropped its handling fee in November 2025 and brought back ₹13 in 2026. Blinkit's went from ₹5 to ₹13 ([source](https://thehindubusinessline.com/companies/the-end-of-free-convenience-quick-commerce-platforms-raise-fees-as-focus-shifts-to-profitability/article71849684.ece)) |

## Rules

Every offer is written in the same language as every charge: [rules.md](rules.md). `trust` says how sure we are. `billed` was on a real cart bill. `official` is a shop or bank page. `reported` is anyone else and never enters a total. An offer stacks with another only if its text says so, and an unclear exclusion means the item does not count.

## Where offers come from

| Source | Cost | How often |
| --- | --- | --- |
| Bank and shop offer pages, through Search and Fetch | No agent run | Once a day, shared by all lists |
| Offers visible while checking prices | Part of the same run | Each check |
| Coupons and fees on the cart page | Part of the fill run | After approval |

## Cards and privacy

We need to know which offers fit, not who the person is.

1. **One optional list.** Family screen, behind the family PIN: "Which cards do you pay with?" No amount is used as bait, and "Do not ask" is kept.
2. **Only kind of card.** Bank, network, debit or credit, tier. Never number, name, expiry, CVV, limit or balance. The answer is a tap, not a text box, so there is nowhere to type a number.
3. **It stays on the server, in one file in that user's folder.** Jobs, logs, shops, agents and models get neutral ids and amounts, never a bank or card name. The browser gets only the one line it shows to this person. Offer pages are fetched from a fixed list on a timer, never because of someone's list or card.
4. **Visible and removable** on the Family screen. Not in logs or job history.
5. **No card advice.** Jhola never suggests getting a card, and takes no commission.
6. Jhola does not type card details, apply card offers or pay. The person does that on the shop's page.

## Honest totals

A code or card offer is only certain on the payment page, where Jhola never goes. So there is one plan and one number to pay, with at most one line below it:

> To pay ₹607.
> Pay with your SBI debit card: may take off ₹60.

By default no item moves because of such an offer. If moving items would gain ₹20 or more, and more than is lost when the offer fails, there is a button: "Use this offer". It says first: "If the shop refuses it, you pay ₹18 more than now." In the reviewer's simulation such a plan cost more in 87% of baskets when the offer failed.

Cashback is shown apart and never subtracted.

## We do not

Make extra accounts, claim "new user" twice, use codes from strangers, get around a use limit, or add things nobody asked for to reach a minimum. Bringing forward a usual item can be suggested; the person decides.
