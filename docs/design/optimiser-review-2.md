# Second attack: shops, bills and journeys

2026-12-25. Against the frozen savings files and [shops.md](shops.md). Round 1 is [here](optimiser-review.md).

F22 to F30, worst first.

## Gate data

- A bill function in the `rules.md` language reproduces 31 of 31 hand bills (`check.mjs`). The solvers use a faster special form of it: delivery line, handling, one card offer per cart.
- Baskets: the 18 recorded offers without `unclear` or cashback (reported ones included as if official), 2 card kinds per person, random weekday, charges from the fixture pages (Zepto delivery and the fourth app are made up), items left out per offer by kind, ₹20 per extra cart, at most 3 carts.
- Same score as try-everything: 600 baskets (3 apps) and 400 (4 apps) of 4 to 8 items, all three exact methods, 0 mismatches. Move-and-swap alone missed 6 and 3.

| 25 items, proven within 300 ms (30 to 40 baskets per row) | Plain search | Modes | Modes + tighter limit |
| --- | --- | --- | --- |
| 3 apps, charges only (the default plan) | 60% | 100% | 100% |
| 3 apps, with offers | 33% | 85% (p90 307 ms) | 100% (p90 96 ms) |
| 4 apps, charges only | 90% | 100% | 100% |
| 4 apps, with offers | 30% | 93% (p90 289 ms) | 100% (p90 85 ms) |

10 items: every method 100%, under 11 ms. Take modes with the tighter limit; drop plain search. Better than round 1 because real offers give far fewer combinations than my 6 invented ones. "4 apps" only matters for comparison: BigBasket has no cart, so it must not be offered to the solver.

## Findings

**F22 blocker. Pricing a cart is filling it.** `lib/shops/instamart.js` has `price: fill` and `guest: false`; Zepto has no tools yet. `update_cart` replaces the whole cart. So each round of the `shops.md` loop, before any yes, wipes what the family already put there, and "No" leaves it changed. Fix: no `price` before approval. Read the cart first, show what is in it, ask keep or replace, then one write per shop per yes.

**F23 blocker. A re-plan can leave the same goods in two carts.** Bill higher, soap moves from Zepto to Blinkit, or a cart fails: the old cart still holds it, and paying both buys it twice. Instamart `fill` refuses an empty list (`!lines.length` is `bad_input`), so a cart that should end empty cannot be. Fix: every second fill rewrites every cart filled before, including to empty; add "Empty the carts"; until emptied, say "Do not pay the Zepto cart".

**F24 major. The loop returns the last plan, not the best, and nothing limits its writes.** `loop.mjs`, 1,500 baskets, each app hiding a ₹10 to ₹30 charge with chance 0.4: after 3 rounds 3.5% still differ; in 3.3% the last plan costs more than one already priced (median ₹15, worst ₹28), because apps not yet priced look cheapest. `allow()` checks only `approved: true`, so one yes permits any items, any number of times. Fix: keep the cheapest priced plan; bind the approval to the exact lines and count its writes.

**F25 major. The quote check rejects real offers.** "Every number in the rule is in the quote" fails 11 of the 18 recorded offers, all on the use limit: "once", "twice", or not in the quoted sentence. Combined with F5 it is both too strict and too loose. Fix: check money and percent against the quote; check `uses` against number words; a missing limit becomes "once".

**F26 major. The rule language cannot say, or says two ways.**
- A bank minimum on the amount paid ("transaction value", charges included): only `goods`, `counted`, `after` exist. ₹580 goods + ₹19 charges should pass ₹599.
- "Free delivery" as a code: a discount cannot name the charge it removes, and the charge varies.
- `>`, `most`, `budget`, `days`, `product` are used in text or fixtures but missing from the shape or comparisons table (`days` against `weekday`).
- An Axis code and an SBI card, both `stacks`, both apply to one payment: ₹200 off, measured. One payment has one card.
- `product`, `payBy`, `channel`, `firstOrder` are never collected (savings.md keeps bank, network, type, tier). Missing must mean "does not fit".

**F27 major. Conflict and learning rules keep wrong charges.**
- Keyed on the shop's label: "Delivery" from one page and "Delivery fee" from a bill are both charged.
- Several bands share a label, so "newer beats older" can erase a band.
- A charge that vanishes prints no line, so ₹13 handling read from an article never loses to a bill showing none.
- "Seen on two bills" is met by two loop rounds a minute apart in one rain: a permanent rain fee with no `demand` condition.
- A first-order or personal coupon on one bill becomes a rule for everyone.
Fix: map lines to a fixed role; a bill is the whole list, so an absent charge is 0 for that cart; two different days; discounts learned from a bill stay with that person.

**F28 major. "Free means" has no fence where there is a browser.** The action list guards tool calls; a TinyFish agent driving Blinkit's page can add a tip, donation or membership trial, pick a slower slot, switch address, or press checkout. Letting it decide "what an unknown charge is" lets an optional tip become a normal fee the total accepts. Fix: optional lines (tip, donation, membership) are removed or shown for a yes, never learned; run `detectOrderPlaced` after every page run; cap cart writes.

**F29 major. Inputs and output cannot carry the promises** (list below). Three inputs are absent: delivery address; kind of each item (nothing assigns it, and unknown does not count, so offers with exclusions never fit); what is already in each cart. Price age, shop open or minimum order, and delivery time are also missing.

**F30 major. Roadmap order and gaps.** Gap 2 (is it worth it) should come first: it can stop the rest. Gaps 3 and 4 (address, existing cart) must precede gap 1, since its "done when" prices a cart, which writes it (F22). Gap 1 also waits on a signed-in test and Swiggy's approval, so savings work should not wait behind it. Absent: the bill function and solver themselves; empty or undo filled carts; delivery times for 2 or 3 orders; what to do after an accidental order; lost or shared phone (disconnect everything); item kinds; shop terms for page tools.

## Sentences the output object cannot make

| Sentence or screen | Missing |
| --- | --- |
| "Soap is here because it brings free delivery" | reason kind and the line crossed |
| "Pay with your SBI debit card", "under that cart" | `offer` has no app, and only one for all carts |
| Code to type; "up to"; "ends today"; "if you have not used it this month" | code text, `most`, `until`, `uses` |
| "Only works if that card pays" | whose card |
| "Where these numbers come from"; "Offers I could not be sure about" | source link, quote, date; the unsure offer list |
| "Two carts would save ₹12" | next-best split |
| "I used a simpler comparison"; "Only Zepto answered" | which backup level; shop status |
| Old prices with their time; "after 30 minutes" | priced-at time |
| "Zepto added a ₹15 rain fee"; "Both shown" | previous bill and the difference |
| Item sold out: lost offer, closest product | alternative and lost amount |
| Plan needing no new login; usual item "with both totals"; family PIN | second plan, limit state |
| "Cashback is shown apart" | no cashback field |
| "₹23 less than Zepto alone" | what Zepto alone is missing |

`withOffer.toPay` is also a second total, which the screen rule forbids.

## Journeys

| # | Journey | Where it breaks |
| --- | --- | --- |
| 1 | First list, two shops, approve, pay | Cart written before the yes (F22) |
| 2 | Offer line shown, card refused at payment | "It did not work" has no place once they are in the shop's app; no prompt on return |
| 3 | "Use this offer", carts filled, refused | Dearer cart is in place; no "go back" without using the one second fill |
| 4 | Wrong tier saved (Platinum, holds Classic) | 10% not 25%. Stops counting that offer; the wrong card stays and misleads the rest |
| 5 | Pays cart A, never pays cart B | No "did you pay?"; B's items never arrive; no reminder |
| 6 | Relative opens the app next day and pays old cart B | Duplicate goods; nothing emptied it |
| 7 | Fill A works, B ends `cart_unknown` | "Which is ready" but B may hold anything; say "open B and empty it" |
| 8 | B fails, second fill also fails | No third try; A may now pay delivery; only next step should be the list and "empty A" |
| 9 | Sign-in expires during the loop | Cart left half priced; cannot be restored |
| 10 | Server restarts during pricing | "Check your cart", but the old contents are not recorded |
| 11 | Child's items in the shared cart, parent makes a list | Child's items removed (F22) |
| 12 | Shared phone shows plan or history | Bank name visible without PIN; only the list is behind it |
| 13 | Offer needs a son's card, parent pays | No way to hand him the cart or say skip; loses the offer |
| 14 | Saved address is the old house | No address input; full order to the wrong home |
| 15 | Saturday offer planned 23:50, paid 00:05 | Refused; only warning is the 30-minute one |
| 16 | Rain fee starts after fill | Jhola cannot know; the 30-minute line must show the planned total to compare |
| 17 | Daily limit hit between cart A and B | "What is ready stays": A alone may cost more than one-app; show that |
| 18 | Says "No" after seeing the plan | Carts already changed; "Nothing was added" would be false |
| 19 | Bill higher, accepts the better plan | Moved items now in both carts (F23) |

One shop answering, or none, is handled by backups 4 to 6. Missing flows: empty what Jhola filled; did you order; already ordered this list today; offer refused, what now; shop connection lost mid-fill; wrong card, edit it from the failure.

## Answers

Decided 2026-12-25.

| Finding | Answer |
| --- | --- |
| F22 | Accepted, and it settles the open question in shops.md. Nothing is priced in a real cart before a yes. The cart is read first, the person chooses keep or replace, then one write |
| F23 | Accepted. A second fill rewrites every cart filled before, also to empty. Until then: "Do not pay the Zepto cart" |
| F24 | Accepted. Keep the cheapest plan already priced. A yes covers exact lines and one write per shop |
| F25 | Accepted. Money and percent must be in the quote. "Once" and "twice" count as numbers. No limit stated means once |
| F26 | Accepted. One payment has one card, now in code. A minimum on the amount paid and a "free delivery" code are shown as text, not counted |
| F27 | Accepted. Each bill line gets a fixed role. A bill is the whole list, so a missing charge is zero. Learning needs two different days. A discount seen on a bill stays with that person |
| F28 | Accepted. Tips, donations and memberships are removed or need a yes, and are never learned |
| F29 | Accepted. Address, kind of goods and what is already in the cart become inputs. The output gets the missing fields when each screen is built. `withOffer` shows only the difference, not a second total |
| F30 | Accepted. "Is it worth it" comes first, then address and existing cart, then live pricing |

The 19 journeys above become the test list for the filling step.
