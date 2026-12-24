# Reliability

What happens when things go wrong. One server process owns one data folder, so there are no locks; every check-then-write is in one synchronous step.

| Failure | Today | Design |
| --- | --- | --- |
| Double tap on Start | One active job per user, second gets 409 | Keep |
| Double tap on Approve | First answer wins | Keep |
| Network error while opening a paid browser | Retried, may pay twice | A paid POST is never retried unless the server clearly refused it (429) |
| Crash during a paid run | Run ids are lost, the agent keeps running | Save each run id when known. On start, cancel leftovers, best effort |
| Crash between the count and the run | Not counted | Count first, then start. A crash may count one too many, never one too few |
| Crash while filling | "Interrupted" | Never fill again by itself. Say "Check your cart before you pay" |
| One app fails | Plan without it | Keep, name the app and why |
| An app blocks us | Pays to find out every time | After 2 blocks in a row, leave the app out for 30 minutes and say so. "Try anyway" is allowed |
| Two apps at once | TinyFish queues above about 2 runs | Keep at most 2 |
| Data file broken | Moved aside, start fresh | Keep. The spend file fails closed: no paid run until the caretaker resets it |
| Item count of 25 | Up to 4 runs per app plus scans | Show the number of checks before starting |

## Limits in one place

| Limit | Default |
| --- | --- |
| Paid runs per user per day (midnight, India) | 40, set by the family from 5 to 200 |
| Starts per hour | 30 |
| Active jobs per user, whole server | 1, 4 |
| Items per list | 25 |

A normal list uses 3 runs to check and up to 3 to fill.

## Growth

Files are enough for one household or a small group on one server. When a second server is needed, `store.js`, `jobs.js` and `spend.js` are the only files that change: they move to one database with a unique key per run. Not built now.
