# Testing and build order

How we know it works, and in what order it ships.

## Test plan

1. Unit tests per part, a failing test before each fix.
2. A "spend ledger" test: fake agents count paid runs for each edge case; vague input must give 0.
3. Evals: at least 20 new tasks for specification, substitutes and languages, written before the code, with a held-out set the builders do not see.
4. Route tests that call the API directly and try to skip the gate.
5. Browser check of the full flow in demo mode, desktop and phone width.

## Build order

1. Secret guard everywhere. 2. Catalogue and resolver. 3. Fit check. 4. One spending gate with budget and preflight. 5. Question screens and chat answers. 6. Languages. 7. Evals and held-out run. Each step ships alone with tests green.
