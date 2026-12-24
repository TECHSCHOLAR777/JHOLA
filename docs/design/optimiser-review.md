# Attack on the optimiser and discount drafts

2026-12-25. Against draft 1 of [optimiser.md](optimiser.md) and [savings.md](savings.md). No paid or logged-in requests. Later findings, F22 to F30: [round 2](optimiser-review-2.md).

## Measured

Throwaway prototype, Node 24, this laptop. Made-up baskets: one product per item per app (no pack or brand variants, no split packs, no ₹20 extra-cart preference), 6 one-use offers with caps, minimums and exclusions. Real numbers will differ.

- Exactness: modes as written and a plain search matched try-everything on 3,000 (3 carts), 1,000 (4 carts), 1,000 (rupee rounding) and 2,000 (free delivery judged after discount) baskets of 4 to 9 items, with no time limit. 0 mismatches. A tightened-bound variant: 0 on 2,000.
- Today's fast answer, billed with offers: not best in 66-68% (worst ₹240). Single moves and swaps from several starts: not best in 3-4% (worst ₹50).

25 items, 100 baskets each, proven best within 300 ms:

| Carts, item price up to | Modes as written | Plain search, no modes | Modes + tighter bound |
| --- | --- | --- | --- |
| 3, ₹250 | 65-70% | 52% | 88% |
| 3, ₹100 | 56-65% | 12% | 83-87% |
| 4, ₹250 | 2-4% | 4% | 9-15% |
| 4, ₹100 | 18-21% | 2% | 27-32% |

10 and 15 items, 3 carts: 99-100% proven, median under 15 ms. Ranges are repeat runs (the clock decides).

"Tighter bound": when a cart is still short of a minimum, add the cheapest (fractional) cost of moving enough goods to it. About 20 lines.

## Findings, worst first

**F1 blocker. A second cart on one app cannot be filled.** `jhola.js` keys carts by app (`linesFromPlan`, one entry per item, so packs cannot split either), and each fill starts "If it has any items, remove all of them". "Wait until the person has paid" has no signal: Jhola never sees payment, so fill two deletes unpaid cart one. Fix: drop second carts and split packs.

**F2 blocker. Items get moved on a discount Jhola can never confirm.** Bank codes are applied at payment ([Visa/Instamart](https://www.visa.co.in/en_in/visa-offers-and-perks/swiggy-instamart/178922): "At the time of payment, apply coupon code"; [Kotak/Zepto](https://images.kotak.bank.in/bank/mailers/2026/files/ZeptoOct2026.pdf): code, else not eligible). Jhola also cannot know whether "once per card per month" is already used. In simulation the offer plan cost more than the no-offer plan if the offer failed in 87% of baskets: median ₹18, p90 ₹43, worst ₹82. Fix: fill the no-card plan by default. Offer plan only after a tap that states "if it fails you pay ₹X more", and only when the gain is at least ₹20 and larger than X.

**F3 blocker. The rule shape cannot say common conditions, so a rule passes the check and applies when it should not.**
- Day of week: [Axis/Blinkit](https://www.axis.bank.in/docs/default-source/default-document-library/terms-and-conditions-for-blinkit-offer-on-axis-bank-cards-mar-27.pdf) is Saturday only. Only `until` exists; no `from` either ([Federal](https://federal.bank.in/blinkit-celesta_imperio-offer-tnc-2026) starts 1 December 2026).
- Card product, not tier: Federal is Celesta and Imperio only; Axis is AMEX network only.
- Payment route: [IOB](https://iob.bank.in/documents/d/guest/ZeptoOffer) "not through UPI"; Axis excludes RuPay via UPI; Kotak excludes EMI-type routes, net banking, COD.
- Where: Kotak says Zepto mobile app only. Jhola fills through the web.
- A required code: it sits in `needs`, though it is a step the person must do, so the plan must show it.

Fix: add `from`, `days`, `products`, `via`, `appOnly`, `code`. Any sentence of the terms the fields cannot hold makes the rule `reported` (never in a total).

**F4 major. Other bill shapes the one-rate rule gets wrong.**
- "Upto 10%" (Federal) is not a promise of 10%.
- [Kotak](https://images.kotak.bank.in/bank/mailers/2026/files/ZeptoOct2026.pdf): minimum is judged after excluding delivery and surge charges; cannot be clubbed.
- [ICICI/Swiggy](https://www.icici.bank.in/offers/swiggy-instamart-discount-offer): excludes infant food, ghee, milk, butter, edible oils, probiotic drinks. These are a large part of a home list, and need a category per product that nothing assigns yet.
- Different rates by category inside one shared cap ([reported, Eternal SBI](https://couponpe.com/in/journal/blinkit-coupon-code-for-new-users-november-2026)).
- Guesses, no page read: buy-one-get-one, free gift above an amount, per-order quantity limits, member item prices, "first N users today", wallet balance. First-order codes exist and are already excluded.

Fix: treat all as unsupported and say so. Read limits and free items back from the cart bill.

**F5 major. The quote check proves copying, not truth.** A made-up page holding "25% off up to ₹200 on ₹599" passes: quote present, numbers match. Swapping card, app or year also passes if the numbers stay. savings.md's own first example cites a community forum, which its trust levels call `reported`. Fix: only a fixed list of shop and bank domains can be `official`, decided by the fetched URL, never by the model or page. Offers seen on shop pages never move items.

**F6 major. "A straight line per mode" is wrong as worded.** Discount depends on countable goods C, fees on all goods G. With exclusions there are two amounts, so "valid between a lowest and highest amount of goods" needs two ranges. A cap splits each percent offer into two modes. Rounding breaks exact linearity. A second discount computed on the first's remainder adds more kinks (argued, not tested). Exactness survived only because the final total was recomputed by the real bill function. Fix: say "modes only bound; one bill function prices every candidate". The bound stays valid while discounts only round down and stacked discounts never exceed their sum.

**F7 major. 300 ms does not hold once there is a fourth cart** (table above): median 22,000-24,000 combinations. Fix: 3 carts. That also removes F1.

**F8 major. Step 2 starts from a poor plan.** When the clock runs out, modes as written was beaten by another method on 74-94% of 4-cart baskets (worst ₹207); move-and-swap search stayed within ₹56. Fix: step 2 is move-and-swap search from several starts; step 3 onward only improves and proves.

**F9 major. "Within ₹X of the best possible" is useless to the reader.** Median X when unproven: ₹102-278 (3 carts), ₹124-199 (4 carts), on bills where the real error is likely far smaller. Fix: never show X. Log it. Screen says "cheapest found".

**F10 major. The objective is not one number.** "Extra cart must save ₹20" can mean against one cart, against the next smaller plan, or ₹20 penalty per cart; they pick different plans. The proof section ("same total as try-everything") ignores it, and with a penalty, adding an offer can raise the shown total (500 in two carts becomes 510 in one). Fix: minimise bill + ₹20 per extra cart, and test that number.

**F11 major. Fill and check know nothing of discounts.** `jhola.js:371-372` plans goods + fees; `CART_SCHEMA` has no discount line. A cart coupon applied by the shop gives a false "the cart comes to ₹X, I planned ₹Y". The "separate small function" reads the same rules, so it finds solver bugs, not wrong rules. Fix: add discount lines and coupon name to the bill schema; compare those.

**F12 major. Code may change what is bought to reach a minimum.** "One product and pack choice" lets it take a dearer brand or bigger pack: cart at ₹560, take the ₹95 pack over the ₹55 one to cross ₹599. That breaks "nobody asked for". Fix: per item and app, the product is the one the person sees as best; the solver only chooses the app.

**F13 major. Cards would end up in job history.** The approval request (all offers) and the approved plan are stored on the job in `data/jobs.json` and sent to the browser. A plan saying "SBI Visa debit offer" breaks savings.md rule 4. Fix: store no offer or card names on jobs; join them at display time.

**F14 major. Shared phone and "runs in the browser".** Re-planning in the browser needs the card-matched rules there, though the draft says cards stay on the server. Anyone holding the parent's phone, or opening Family, reads the banks. Fix: browser gets only per-cart discount rules with neutral ids; card list behind the family PIN; "Do not ask" stored.

**F15 major. Chat leaks to the model.** "No model is told", but the optimiser is a model tool: a result reading "with your SBI offer about ₹456" sends the bank to the provider, and so does the person typing "I have an HDFC credit card" (`hasSecret` does not stop that). Fix: tool results carry amounts only; card words are handled by rules and never forwarded.

**F16 major. Two totals will be read as two bills, or the lower one as the price.** "To pay ₹607 ... about ₹456": an elderly person expects ₹456, sees ₹607, has not chosen the right card or typed the code. Comparing two whole plans is worse. Fix: one plan, one number. One line below: "Pay with SBI debit card and type CODE: may take off ₹151."

**F17 major. The split is often small and the machinery large.** No offers, 10 items: best split beat the best single app by median ₹36, p90 ₹67, under ₹20 in 20% of baskets (made-up fees). Against that: two or three deliveries, two or three payments. Modes, time limits, in-browser solving, sensitivity re-solves, odd-situation classifier, refill loop and model-read bills are all before any proof a real offer changes a real basket. Fix: see first version.

**F18 minor. Asking about a card one may not have is a nudge.** "An SBI Visa debit card may save ₹151. Do you have one?" tells a non-holder what to get, and repeats per bank. Close to card advice. Fix: one Family-screen list, "Which cards do you pay with?", no rupee bait.

**F19 minor. Queries and logs can narrow to the user.** Safe only if offer searches are a fixed list of all banks and shops on a timer. A fetch triggered by the person's list or card would reveal it. Say so as a rule; keep card names out of `console` and job events. A visitor sees only their own `req.uid` jobs today; card files must follow the same rule.

**F20 minor. "Each guess at its worst" one at a time misses joint errors,** and every first plan rests on `DEFAULT_FEES` estimates, so the warning would always show (guess). Fix: re-solve once with all guesses at worst; speak only if the winner changes by ₹20 or more.

**F21 minor. What an interviewer will attack.** "Neurosymbolic" means a model reads text and a search adds prices: show the reading accuracy on held-out offers, or drop the word. NP-hard is cited, yet 3 carts and 25 items is small. "Saves money" has no measurement on real baskets. Fix: one table of real baskets, computed against the bill the shop showed.

## Proposed first version

1. One cart per app, at most 3. No second carts, no split packs, no product change to reach a minimum.
2. Exact code: move-and-swap search, then modes with the tighter bound to prove; 300 ms; one bill function; objective = bill + ₹20 per extra cart.
3. Real fees and minimums only in the plan. Show "cheapest found", no gap.
4. A few offers per app, typed by hand from official pages with dates and days. No agent- or model-read offers.
5. Cards: one optional Family list behind the PIN. One plan, one total, one "may take off ₹X" line.
6. Before more: record 20 real baskets and see whether the split or an offer ever clears ₹20.

## Answers

Decided 2026-12-25. The design files hold the result.

| Finding | Answer |
| --- | --- |
| F1, F7 | Accepted. One cart per app, at most 3, from up to 4 apps |
| F2, F16 | Accepted. One plan, one number. A code or card offer is one line below it. "Use this offer" solves again and first says what is lost if it fails |
| F3, F4 | Accepted. Conditions added to the language. Any sentence of the terms it cannot hold keeps the offer out of every number |
| F5 | Accepted. The address we fetched decides trust, from a fixed list of shop and bank sites |
| F6, F8, F9, F10 | Accepted. Modes give limits, one bill function prices, moves and swaps first, no gap on screen, one exact goal |
| F11 | Accepted. Discount lines join the cart reading |
| F12 | Accepted. The solver never changes the product |
| F13, F14, F15 | Accepted. Cards stay in one server file. Jobs, browser and models get neutral ids and amounts |
| F17 | Partly. The split stays, since it is the point of the product, but it must earn its place: 20 real baskets, saving minus checking cost, published either way |
| F18 | Accepted. One list, "Which cards do you pay with?", no amount as bait |
| F19, F20 | Accepted |
| F21 | Accepted. We publish reading accuracy on offers the reader has not seen |
| First version, point 4 | Changed. Offers are read by an agent, not typed by hand, because they change weekly. They stay out of the product until reading scores at least 95% on held-out offers with no wrong card |
