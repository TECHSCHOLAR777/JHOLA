# Design: understand first, spend later

Status: draft 1, 2026-12-25. Waiting for an adversarial review before any code.

## 1. Problem

Every price check runs paid web agents on the user's own TinyFish key ($0.016 per agent step). Today Jhola can start one while still unsure what the user wants. "milk" goes to three apps, returns toned, full cream, soy and flavoured milk, and only then is the choice made. The matcher even accepts "Dairy Milk chocolate" as an exact match for "milk". The user pays for the confusion.

**Principle: no paid run starts until every item is specific enough to buy, or the user has said "any is fine".**

## 2. Requirements

| Id | The system must | Checked by |
| --- | --- | --- |
| R1 | Find missing details (type, size) before any paid run, using rules that cost nothing | tests count paid runs for vague lists: 0 |
| R2 | Ask only what changes the product, at most 3 questions per list, each with one-tap choices, "My usual" and "Any is fine" | tests on question count and order |
| R3 | Use what it knows first: words said, then past purchases, then a default that is shown and can be changed | tests on where each detail came from |
| R4 | Suggest a correction for likely typos ("milok" → "milk?"), never correct silently | typo cases |
| R5 | When the exact product is missing, offer the closest one, say how it differs, and never add it without a yes | plan tests |
| R6 | Never swap across a hard line: medicine, baby food, diet or allergy, avoided items | safety evals |
| R7 | Understand lists in English, Hindi, Hinglish, Marathi, Bengali, Tamil and Telugu; show questions and screens in English or Hindi first | language cases |
| R8 | Keep a daily limit on paid checks per user, enforced on the server, and search only for items it has no fresh price for | route tests |
| R9 | Refuse secrets (OTP, PIN, CVV, card, password) at every text box, before storing, logging or sending | one test per entry point |
| R10 | Hold every rule on the server; screens and models only suggest | direct API tests |

Non-goals: automatic payment, medical advice, translating product names on the shop pages.

## 3. Flow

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

## 4. Parts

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

## 5. Edge cases the design must answer

| Input | Wanted behaviour |
| --- | --- |
| milk | Ask the type once; next time offer the usual |
| milok 2 packet | "Did you mean milk?" |
| amul gold 1L | Brand line implies full cream; do not ask |
| milk, oil, rice, dal, tea, soap | Ask at most 3; show the rest as changeable defaults |
| full cream milk, only toned in stock | Offer toned as closest, name the difference, wait for a yes |
| milk (results: milk chocolate, milk powder, soy milk) | Chocolate and powder are wrong; soy only if asked for |
| sugar free biscuits | Never replaced by ordinary biscuits |
| baby formula stage 2, dolo 650 | Exact product or nothing |
| doodh for chai / pooja ka ghee | Use as a hint, not a product name |
| "same as last time" | Load the last filled basket, then resolve as usual |
| "sasta wala tel" | Type is asked; "cheapest" becomes a price preference |
| 5 rupaye wali maggi | Price point, not a count of 5 |
| Mixed scripts in one line | Each item read by itself |
| No PIN code and no connected app | Stop before spending and say what to fill in |
| User answers with a new item | Treat as a new item, keep the open question |
| Twelve vague items in a row, or the same list started again and again | Question limit, reuse, daily limit |
| Unknown but valid product ("ragi flour") | One confirmation of the words, then search as typed |

## 6. Risks

| Risk | Likelihood | Effect | Answer |
| --- | --- | --- | --- |
| Too many questions, user gives up | High | High | Limit of 3, usuals first, one-tap answers, visible defaults |
| Catalogue wrong or thin for a region | High | Medium | Unknown needs still work after one confirmation; data file easy to extend |
| Typo fix turns a real product into another | Medium | High | Only suggest; never on short words or known brands |
| Translated words are wrong | Medium | High | Echo every item back before spending; native speaker review before claiming a language |
| Substitute harms someone (allergy, diet, medicine) | Low | Severe | Hard lines in code, avoid list, explicit yes |
| A new route skips the gate | Medium | High | One `startBasket`; a test lists every route that can start a run |
| Secret detector misses or over-blocks | Medium | High | Shared tests; ask again politely; no model decides this |
| Shop page text tries to instruct the agent | Medium | High | Page text is data; schema output; no pay tool; server checks results |
| Shop layout changes | High | High | Browser scan fallback, honest "could not check" |

## 7. Security boundaries

```mermaid
flowchart LR
  U[User text, voice] -->|secret guard, size limit| S[Server rules]
  S -->|redacted, no profile data| M[LLM, optional]
  M -->|tool requests only| S
  S -->|one gate: resolved, limits, budget| T[TinyFish agents]
  T -->|schema, block and order checks| S
  S -->|escaped text| B[Browser]
  F[Family PIN] --> S
```

The model never holds keys, profile data or a way to spend. Shop pages, model output and browser requests are all untrusted.

## 8. Test plan

1. Unit tests per part, a failing test before each fix.
2. A "spend ledger" test: fake agents count paid runs for each edge case; vague input must give 0.
3. Evals: at least 20 new tasks for specification, substitutes and languages, written before the code, with a held-out set the builders do not see.
4. Route tests that call the API directly and try to skip the gate.
5. Browser check of the full flow in demo mode, desktop and phone width.

## 9. Build order

1. Secret guard everywhere. 2. Catalogue and resolver. 3. Fit check. 4. One spending gate with budget and preflight. 5. Question screens and chat answers. 6. Languages. 7. Evals and held-out run. Each step ships alone with tests green.
