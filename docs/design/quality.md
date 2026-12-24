# Quality requirements

What Jhola must be, besides what it does. Each has a number and a way to check it. "Now" is measured, or says that it is not.

| Id | Quality | Target | How we check | Now |
| --- | --- | --- | --- | --- |
| Q1 | **Safe with money** | 0 orders placed, 0 carts filled without a yes | Shop actions are on an allowed list; tests try every other action | List designed. Approval gate tested |
| Q2 | **Correct** | 0 wrong products accepted, 0 silent mistakes on new input | Fresh inputs each round, never reused | 0 of 32 products, 0 of 50 lists |
| Q3 | **Cheapest** | Same total as trying every split, on 5,000 small baskets | Comparison test on each push | Old solver misses 14% |
| Q4 | **Fast to answer** | Reading a list under 50 ms. A plan change under 300 ms | Timed tests, processor time | About 25 ms for the list |
| Q5 | **Fast to compare** | 10 items on 2 connected shops under 30 s | Timed signed-in run | Not measured. Web agents took 9.5 min for 2 items |
| Q6 | **Worth its cost** | Checking costs less than it saves, or Jhola says so | Saving minus cost on each basket | Not met by web agents: about $1.02 for one check |
| Q7 | **Keeps working** | One shop down never stops the others. No paid work lost or doubled after a crash | Tests stop a shop, cut the network and restart mid-check | Restart tested. Shop connections to come |
| Q8 | **Private** | No card number, password or OTP stored or sent. Shop sign-ins encrypted. "Delete everything" leaves nothing | Tests search the disk after use and after deletion | Built and tested. TinyFish keeps its own run history |
| Q9 | **Secure** | 0 known problems in packages. One person can never see another's data | `npm audit` and cross-user tests on each push | 0 known. Cross-user tested |
| Q10 | **Easy to use** | An older person gets from list to plan alone. Contrast 4.5:1, touch areas 48 px, works at 200% zoom and by keyboard | Automatic checks, then 3 real people | Not measured. Due with the new screens |
| Q11 | **Easy to change** | A new shop is one file. A new fee or offer is no code | Add a pretend shop in a test | Designed in [shops](shops.md) and [rules](rules.md) |
| Q12 | **Explains itself** | Every total and swap has a reason. Each failure can be traced without personal data | Tests read the plan's reasons and the log | Partly |
| Q13 | **Runs elsewhere** | Clean copy to running demo in 5 minutes, without a key | CI on Node 22 and 24, clean clone | CI passes. Time not measured |

## When two pull against each other

Safety, then correctness, then privacy, then cost, then speed. So Jhola asks when unsure even if that is slower, and gives a simpler plan rather than a wrong one.

## Size we design for

One server, about 100 families, 25 items a list. More needs a real database and a job queue. The places that would change are listed in [reliability](reliability.md).
