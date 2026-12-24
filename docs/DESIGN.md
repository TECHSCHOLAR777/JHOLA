# Design

**Rule: understand first, spend later.** No paid price check starts until every item is specific enough to buy, or the user has said "any is fine".

Status: backend frozen 2026-12-25 after an [adversarial review](DESIGN-REVIEW.md). The interface comes later and is still a draft.

Read only what your task needs:

| File | Read it when you |
| --- | --- |
| [design/requirements.md](design/requirements.md) | need to know what is in or out of scope (R1 to R14) |
| [design/understanding.md](design/understanding.md) | change how doubt, typos, details or questions work |
| [design/flow.md](design/flow.md) | need a module boundary, data shape, route or job state |
| [design/edge-cases.md](design/edge-cases.md) | write tests, or change how an item is read or matched |
| [design/quality.md](design/quality.md) | need a target for safety, speed, privacy, cost or ease of use |
| [design/shops.md](design/shops.md) | change how we search, price or fill a cart in a shop (draft) |
| [design/rules.md](design/rules.md) | change how a charge or discount is described, checked or added up |
| [design/savings.md](design/savings.md) | change offers, discounts, cards or privacy of cards |
| [design/optimiser.md](design/optimiser.md) | change how the list is split between carts |
| [design/savings-flows.md](design/savings-flows.md) | change what the user sees around offers, splits and failures |
| [design/optimiser-review.md](design/optimiser-review.md), [round 2](design/optimiser-review-2.md) | wonder why the savings design is the way it is |
| [design/interface.md](design/interface.md) | change anything in `public/` |
| [design/security.md](design/security.md) | add a route, a text box, a model call or an agent run |
| [design/reliability.md](design/reliability.md) | touch jobs, retries, limits or storage |
| [design/testing.md](design/testing.md) | plan a step or write evals |

Keep each file on one topic and under about 120 lines. Say a thing once and link to it.
