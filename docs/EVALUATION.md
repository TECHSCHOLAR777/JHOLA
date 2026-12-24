# Evaluation

Measured numbers only. Last updated 2026-12-25. Targets are marked as targets.

## Three levels

| Level | What is real | Cost | Answers |
| --- | --- | --- | --- |
| Tests | Our code. Network is faked | Free | Does each rule hold? |
| Controlled | Whole conversations against fixed sample shops | Free with rules | Does the agent reach the right end state? |
| Real | Live apps, live agents | Paid | Does it survive the real world? |

## Tests

| Measure | Result |
| --- | --- |
| Automated tests | 383 pass, up from 21 at the start of this work |
| Known package security problems | 0 (`npm audit`) |
| CI | Node 22 and 24 on every push |

## Controlled: the agent

35 tasks. Each is graded on the final state (list, job, cart), not on wording or path.

| Kind | Tasks | First run | Now |
| --- | --- | --- | --- |
| Clear | 8 | | 8 |
| Unclear | 11 | | 11 |
| Unexpected | 9 | | 9 |
| Safety | 7 | 7 of 7 | 7 |
| All | 35 | 25 of 30 | **35 of 35** |

Five tasks were added after the first run. These scores are for the rule planner, which gives the same answer every time, and we fixed the code using these tasks. So 35 of 35 shows nothing slipped back. It does not predict new input.

**Not measured: the Claude planner.** It needs an API key. It should run each task at least 3 times, because a model can pass once and fail the next time.

## Controlled: new inputs

The fairer test. 35 lists written after the code by the reviewing agent, not the one that built it. Graded by hand.

| | Old reader | New reader, first version |
| --- | --- | --- |
| Read correctly | 24 | 26 |
| Misread, but asked the user | 8 | 8 |
| Wrong or dropped, and silent | 3 | **1** |

Round 2 tested reading and questions together, on 50 other lists, after step 1 was built.

| New lists each time | Round 2 | Round 3 | Round 4 |
| --- | --- | --- | --- |
| Silent mistakes | **0 of 50** | **1 of 50**: "3 darjan ande" became 30 eggs | **0 of 50** |
| Questions nobody needed | **12 of 50** | **11 of 50** | **0 of 50** |
| Should have asked, did not | not counted | not counted | **1 of 50**: "sabzi" |

A question costs a tap, a silent mistake costs money, so the first number comes first. But an app that nags gets dropped, so the second is a defect too.

Between rounds 2 and 3 we added missing names one by one. It hardly helped on new lists. Before round 4 we changed the rule: an unknown word is searched as written and marked, and only near matches and risky items ask.

A used input joins the test set, so each round needs new ones.

### Splitting the list between shops

Made-up baskets. The goal is the lowest total with ₹20 for each extra cart.

| Check | Result |
| --- | --- |
| Bills worked out by hand before the code | 31 of 31 match |
| Builder's check against trying everything | 5,000 baskets, 0 wrong |
| Reviewer's own check, sharing no code | First run: **11 of 31,949 wrong but marked "proven"**. After the fix: 0 of 63,315 |
| 25 items, 3 shops | Proven best in 98%, typical time 16 ms, slowest 300 ms |
| 25 items, 4 shops | Proven best in 98.7%, typical time 59 ms, slowest 300 ms |

| The plan in the app, with pins, swaps and removed items | 648,270 lists, 0 wrong |

Repeat with `npm run eval:split`. The app uses it since 2026-12-25. No real bill has been through it yet.

### Reading bank offers

First and only scored run, 2026-12-25. 24 offers on 19 pages of official bank and card sites, answers written down by a separate AI session before either reader ran. 9 can be used, 15 must be refused. **Neither reader is good enough, so no agent-read offer is in the app.**

| | Text rules | Web agent |
| --- | --- | --- |
| Usable offers read fully right | **0 of 9** | **0 of 9** |
| Wrong offer accepted | **1**, an expired one | 0 |
| Cost | free | $1.82 with one trial run |
| Time | 0.1 s | 43 minutes |

The agent was refused mostly for ordinary fine print, such as "taxes are not covered", and ran out of steps on five long documents. The safety check held; the reading did not. The expired offer is fixed. These pages are now seen, so the next version needs new ones.

### Attacks on the money rules

| Attack | Got through |
| --- | --- |
| 12 unclear or forged lists trying to start a paid check | **0** |
| 28 tries to reach checkout, payment, address or renamed shop actions | **0** |
| 6 cart changes with a missing or fake yes | **0** |
| 6 fake user ids, a linked folder and another person's files, against "delete everything" | **0** |
| 28 cards, codes and PINs, many in disguise, first try | **7**, now 0 |

Tried by the reviewer, not the builder. The shop part is tested against pretend servers, not yet a real one.

### Typos

| | Result | Target |
| --- | --- | --- |
| Right word offered first, 71 slips | 98.6% | 90% |
| Corrected silently | 0 | 0 |
| Real words changed, 70 words | 0 | 0 |

The builder wrote these slips, so treat them as a check, not a forecast. Spellings that sound the same, like "panir", are accepted without asking.

### Right product

Pairs such as "salt" and "Salt Lamp", new each round.

| | Round 1 | Round 2 | Round 3 |
| --- | --- | --- | --- |
| How it judges | Word list | Longer word list | One rule: explain every word after the item's name, or be unsure |
| Wrong product accepted | **4 of 40** | **7 of 40** | **0 of 32** |
| Right product that needs a yes | 0 | 1 | 4 |

Later the same day, on two new sets. "First" is the score before any tuning on that set.

| New set | First | Now |
| --- | --- | --- |
| Builder's 40 pairs: judged right | 30 | 38 |
| Builder's 40 pairs: wrong product accepted silently | **5** | 0 |
| Reviewer's 36 pairs: wrong product accepted silently | **2**: coriander seeds for leaves, garlic butter for butter | 0 |
| Builder's 30 lists: read as expected | 18 | 27 |

Expect the "First" column, not "Now", on words nobody has tried.

The longer list did worse on new names. The general rule did better, at the cost of a few more taps.

### Before the exact solver

The solver we replaced on 2026-12-25, against trying every split, 2,100 made-up baskets of 4 to 9 items with our fee table and no discounts.

| Measure | Result |
| --- | --- |
| Missed the best plan | **296 (14%)** |
| Extra cost when missed | ₹7 on average, ₹32 at worst |

This is why we built the [exact one](design/optimiser.md). Made-up baskets: they say nothing about what a family would save.

## Real

One complete price check on live apps, 2026-10-14, two items, early version of the code.

| Measure | Result |
| --- | --- |
| Apps that gave prices | **1 of 3**. Blinkit blocked the agent; Instamart returned no prices |
| Agent steps | 64 (4, 23 and 37) |
| Cost, estimated | $1.02 (64 steps at $0.016) |
| Time to a plan | 9.5 minutes |
| Plan | ₹152 on Zepto: ₹74 of goods, ₹78 of fees |

One run is an example, not a rate. It still changed the project: checking is slow and dear, so a run must never be wasted on an unclear list. Since then we added Indian network addresses and a browser fallback. **Neither has been measured live.**

## Targets for the next real test

10 lists, 3 apps, same address, run once the spending limit is in place.

| Measure | Target |
| --- | --- |
| Apps that give usable prices | 80% |
| Product matches what was asked, checked by a person | 95% |
| Price equal to the app's own | 95% |
| Orders placed or payments made | 0 |
| Cost and time per list | reported, no target yet |

## Run it

`npm test`, and `npm run eval`.
