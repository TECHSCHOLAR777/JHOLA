# Error analysis

What went wrong, why, and what now stops it.. Every "fixed" row has a test.

## Understanding

| Input | What happened | Cause | Now |
| --- | --- | --- | --- |
| "doodh nahi chahiye" | Bought milk | Negation was ignored | Fixed |
| "1 kg 500 g aloo" | 50 kg | The two amounts were glued together | Fixed |
| "cerelac stage 2" | Two packs of baby food | Every number was a count | Fixed |
| "milk but not amul" | Bought Amul | Brand found, "not" lost | Fixed |
| "peanut, gluten allergy" | Peanut on the list | List split before the limit was read | Fixed |
| "Lays 3", "24 eggs" | Asked for no reason | Catalogue did not know the brand; limit too low | Being fixed |

**Lesson:** amounts, names and limits must be separate fields. A later stage cannot repair a wrong count.

## Matching products

| Case | What happened | Cause | Now |
| --- | --- | --- | --- |
| "milk" and Dairy Milk chocolate | Counted as exact | Shared words | Fixed |
| Bengali "sugar" and a detergent | Counted as exact | Letters it could not read were dropped, so nothing was left to disagree | Fixed |
| "maggi 4" and a pack of 4 | Bought 4 packs | Pack count ignored | Fixed |

**Lesson:** "nothing to compare" must mean no, not yes.

## Safety

| Case | What happened | Cause | Now |
| --- | --- | --- | --- |
| A CVV typed in chat | Could reach the model | No check before sending | Fixed. One check on every route that takes a body; a new route fails the tests until listed |
| A stricter card check refused an honest "yes" | About 1 id in 20 looked like a card number in one test, so it failed now and then | Dots were newly allowed between digits, so long decimals counted | Ids and decimals below one are left out. Measured on 1.4 million ids |
| Some tests had no data folder of their own | Could write into the family's real `data/` | The store picked `data/` when nothing was set | The store stops a test without its own folder |
| App opened on a fast server | Loading card stayed forever | The screen began listening after boot had finished | Fixed; checked in the browser, no automated test |
| `order_placed: "true"` as text | Order alarm stayed silent | Only the value `true` was checked | Fixed |
| "No order was placed" | False alarm | Matched the words, not the meaning | Fixed |
| A substitute nobody accepted | Server allowed it | The rule was only on the screen | Fixed |

**Lesson:** a rule that lives only on the screen is not a rule.

## Money and reliability

| Case | What happened | Cause | Now |
| --- | --- | --- | --- |
| Network error while opening a browser | May be billed twice | All calls were retried alike | Fixed |
| Crash during a check | Agents keep running | Run ids were only in memory | Fixed |
| Side features | Spent outside the basket rules | Each had its own door | Fixed |
| Product match | French fries accepted as potato, coriander seeds as leaves, garlic butter as butter | Only words after the name were questioned | For fresh produce every word must be explained. Another food named before ours needs a yes |
| Savings total | Counted carts that may never have been bought | A filled cart was treated as a purchase | Fixed. Only orders answered yes count; every check's cost counts |
| Checking cost | Shown about 5% too low | Dollar rate typed from memory, ₹88. The Reserve Bank said ₹92.83 | Fixed, with source and date |
| Bank offers | An expired offer accepted | Its end date came from another advert on the page | The end date must stand near the offer |
| Bank offers | Every usable offer refused | Ordinary fine print looked like a special condition | Open. Offers stay out of the app |
| Demo shop | Rice and sugar "not found on any app" | The app began searching for the chosen type ("white sugar"). The demo tests still used the old reader, so they stayed green | Fixed, demo tests now read lists the way the app does |
| Solver, percent of all goods with a minimum that leaves milk out | Called a plan proven best when a cheaper one existed, 11 in 31,949 | The limit left milk out of the discount too. The builder's random baskets never had this rule, so its 5,000 checks passed | Fixed, and that rule added to the test baskets |

**Lesson:** count and limit money at the one place it leaves.

## Our own process

- **A test that failed by the clock.** It looked for "25" anywhere in saved data, which includes the time. For about 100 seconds at a time it failed, and turned CI red twice. We froze the clock at that moment, saw the old test fail, and fixed it.
- **A design that looked finished.** An independent review of the first draft gave 23 findings, 5 of them blockers. See the [review](DESIGN-REVIEW.md).
- **Two fixes that did not generalise.** Longer lists of names and banned words passed their own tests and failed on new input. Both times one general rule worked: when a word cannot be explained, be less sure.
- **We built before checking for a front door.** We drove shop websites for weeks before finding that the shops publish connections for agents. Now "is there an official way?" comes first.
- **A claim we had to take back.** Our overview said the cheapest basket was found exactly. Trying every split showed it missed the best in 14% of baskets. We corrected the text and are replacing the solver.
- **A perfect score that proved little.** Evals said 35 of 35 while new inputs still broke the reader. That is why new inputs are reported apart. See [evaluation](EVALUATION.md).
