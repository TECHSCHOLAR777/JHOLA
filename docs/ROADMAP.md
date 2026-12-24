# Roadmap

Updated 2026-12-25. What is left, most important first. Reasons are in [decisions](DECISIONS.md), numbers in [evaluation](EVALUATION.md).

## What is still missing for a genuine product

| # | Gap | Why it matters | Done when |
| --- | --- | --- | --- |
| 1 | **Official shop connections** | Real bills, less time, allowed by the shops | One list priced on two shops through [shops](design/shops.md) |
| 2 | **Does it save more than it costs?** | Our one live check cost about $1.02 for 2 items. A split may save ₹20 to ₹50 | Each basket shows saving minus checking cost, and Jhola says "not worth checking" when it is not |
| 3 | **The right address** | A full cart for the wrong home is the worst quiet mistake | The address is on the plan, the same on every shop, and checked again before filling |
| 4 | **Things already in the cart** | Today they are removed after a one-line notice | The person chooses: keep, or replace |
| 5 | **What happened after paying** | We claim savings on carts nobody may have bought | Done: "Did you order?" with one tap. Only a yes counts as saved, and every check counts as a cost |
| 6 | **Learning from corrections** | The same swap refused twice is annoying | A refusal or choice is remembered per person, shown, and can be undone |
| 7 | **Now or later** | Some offers are weekend only, and free delivery needs a bigger cart | "Milk today, the rest on Saturday saves ₹90", as a suggestion |
| 8 | **Family at a distance** | The child who set it up lives elsewhere | A link to see and approve the plan, without shop access |
| 9 | **Consent and deletion** | Most duties of India's data protection law start in May 2027 | Clear notice, export, "delete everything", tested |
| 10 | **Knowing when a shop changes** | Pages and tools change without notice | Saved responses replayed in tests, and a shop that fails 3 times is paused and named |
| 11 | **Easy to hear and see** | Many older users read slowly or not at all | Plan can be read aloud, large text, tried by 3 older people |

## Building order

1. Done: one gate for every start, savings design frozen, bill function and solver.
2. Built, tested in the demo only: solver in the app, "is it worth it", address and existing cart (gaps 2 to 4). Left: show what is in the cart before asking.
3. Live pricing on two shops (gap 1). Then offers: the first reader failed, so read the free page text with a small language model and score it on new pages. Then cards.
4. Done: secrets check on every text box, export, delete everything (gap 9). Left: a clear notice, and TinyFish keeps its own run history.
5. Redesign all screens on the finished backend. Gaps 8 and 11 land here.
6. Languages one at a time, each checked by a native speaker.

## Later

Price alerts, more shops, several parents under one family.

## Never

Automatic payment. Card numbers. Suggesting that someone get a card.
