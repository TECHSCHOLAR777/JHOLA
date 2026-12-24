# Flow and contracts

## From list to cart

```mermaid
flowchart TD
  A[List: text and answers] --> B{Secret?}
  B -- yes --> B1[Refuse, keep nothing]
  B -- no --> C[Read] --> D[Resolve]
  D --> E{All ready?}
  E -- no --> Q[Questions, free] --> A
  E -- yes --> F{Place known, budget left?}
  F -- no --> F1[Say what is missing]
  F -- yes --> G[Reuse fresh prices]
  G --> H[[Paid check]] --> I[Judge fit] --> J[Plan]
  J --> K{Family limits, swaps accepted, approved?}
  K -- no --> K1[Nothing added]
  K -- yes --> L[[Paid fill]] --> M[Compare cart with approval]
```

## Modules

Each has one job and hides how it does it. Arrows go one way: server, then flow, then rules. Rules know nothing about the network or files.

| Module | Interface | Knows about |
| --- | --- | --- |
| `lib/basket/parse.js` | `parseList(text)` | words, numbers, negation |
| `lib/needs/catalog.js` | data | needs |
| `lib/needs/resolve.js` | `resolve(items, { answers, usuals, words, avoid })` | doubt and questions |
| `lib/needs/fit.js` | `fit(item, productName, pack)` | products. Replaces `classify` |
| `lib/safety.js` | `hasSecret(text)`, block and order checks | danger signs |
| `lib/spend.js` | `spend(kind)`, `left()` | the daily count |
| `lib/tinyfish.js` | paid calls | the only file that can spend; calls `spend` |
| `lib/basket/jhola.js` | the job | order of steps |
| `server.js` | routes | who is asking |

## Data

After `parseList`:

```js
{ id, raw, name, quantity, unit, brand, notBrand: [], pricePoint: null, amountGiven: true, exact: false }
```

After `resolve`, the same plus:

```js
{ need: 'milk' | null, spec: { type: 'toned' }, from: { name: 'said', type: 'usual' },
  sure: 'sure' | 'likely' | 'unsure' | 'unknown', hardLine: false, ask: null }
```

`ask` replaces today's `question`:

```js
{ about: 'name' | 'detail' | 'amount' | 'exact', text: 'Did you mean milk?',
  options: [{ id: 'milk:toned', label: 'Toned' }, { id: 'words', label: 'Search "milok"' }, { id: 'skip', label: 'Leave it out' }] }
```

`from` is `said`, `usual`, `default` or `answer`. `spec` is saved on the job, used in the search text and in `fit`, and is part of the price reuse check.

## Routes

| Route | In | Out |
| --- | --- | --- |
| `POST /api/jhola/parse` | `{ text, answers }` | `{ items, ready, checksLeft }` |
| `POST /api/jhola` | `{ items, answers, apps, fresh }` | `{ id }`, or 422 `needs_answers` with `items`, 429 `daily_limit`, 409 `busy` |
| `POST /api/jobs/:id/approve` | adds `acceptedSwaps: [itemId]` | 409 `swap_not_accepted` |

`answers` is `{ [itemId]: optionId }`. The server resolves again from `raw` and the user's edits; `need`, `spec`, `sure` and `from` sent by a client are ignored. Item ids are stable for the same text and position. Chat and "order again" call the same `startBasket`.

## Job states

```mermaid
stateDiagram-v2
  [*] --> running
  running --> awaiting_approval: plan ready
  awaiting_approval --> running: yes
  awaiting_approval --> done: no, or 15 minutes
  running --> done
  running --> failed
  running --> cancelled
  awaiting_approval --> cancelled
  running --> interrupted: server restarted
  awaiting_approval --> interrupted: server restarted
```

A finished job never changes. Only the job writes its own state.
