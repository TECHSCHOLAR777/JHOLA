# Flow and parts

How a list becomes a filled cart, and which file does what.

## Flow

```mermaid
flowchart TD
  A[Text or speech, any supported language] --> B{Secret inside?}
  B -- yes --> B1[Refuse, keep nothing]
  B -- no --> C[Read list: items, amounts, negation]
  C --> D[Match to known needs, suggest typo fixes]
  D --> E[Fill details: said, usual, default]
  E --> F{Anything important still open?}
  F -- yes --> G[Ask, one tap each] --> E
  F -- no --> H{Preflight: area known, limit left, app usable?}
  H -- no --> H1[Say what is missing, spend nothing]
  H -- yes --> I[Reuse fresh prices, find what is left]
  I --> J[[Paid price check]]
  J --> K[Fit check: exact, other size, closest, wrong product]
  K --> L[Plan with differences and usual prices]
  L --> M{Family limits and user approval}
  M -- no --> N[Nothing added]
  M -- yes --> O[[Paid cart fill, stops before payment]]
  O --> P[Order-placed guard, bill check]
```

Everything above "Paid price check" is free and runs on the server without a model.

```mermaid
stateDiagram-v2
  [*] --> Unread
  Unread --> Unknown: no known need
  Unread --> Open: need known, detail missing
  Unread --> Ready: all details known
  Unknown --> Ready: user confirms the words
  Unknown --> Open: typo suggestion accepted
  Open --> Ready: chosen, usual, or any is fine
  Ready --> Open: user edits the item
  Ready --> [*]: price check may start
```

## Parts

| Part | Job | Notes |
| --- | --- | --- |
| `lib/needs/catalog.js` | Data: about 40 household needs with names per language, details, choices, look-alikes to reject, closest alternatives | plain data, reviewable by a non-programmer |
| `lib/needs/resolve.js` | `resolve(items, { usuals, answers })` returns items with `need`, `spec`, `from`, `ask` | pure |
| `lib/needs/fit.js` | `fit(item, productName, pack)` returns `exact`, `size_variant`, `substitute` with a reason, or `wrong` | shared by server and browser, so it lives in `public/lib/` |
| `lib/guard/secrets.js` | One secret detector for every text entry point | moved out of the chat |
| `lib/guard/budget.js` | Daily check limit and preflight | counts app checks, not money guesses |
| Server gate | `POST /api/jhola`, rerun and chat all call the same `startBasket`; unresolved items answer 422 `needs_answers` with the questions | one door to spending |

An item after resolving:

```json
{ "name": "milk", "quantity": 1000, "unit": "ml", "need": "milk",
  "spec": { "type": "toned" }, "from": { "type": "usual" },
  "ask": null }
```

An open one has `"ask": { "detail": "type", "text": "Which milk?", "options": [{ "id": "toned", "label": "Toned" }, { "id": "any", "label": "Any is fine" }] }`.
