# Understanding an item

Free, on the server, no model needed. Covers R1 to R5.

## Order of reading

First match wins.

1. A secret: refuse the whole message.
2. A limit, not an item: "not amul", "no milk", "peanut allergy". It becomes a constraint.
3. A known whole phrase: "7 up", "aam papad", "kanda lasun masala". Never translate inside it.
4. A known word, any spelling that sounds the same: doodh, dudh, dhoodh.
5. A near match: score it.
6. Nothing known.

## How sure are we of the name?

`closeness = 1 - edits / longer length`, on the simplified spelling. Two swapped letters count as one edit.

| Level | When | What happens |
| --- | --- | --- |
| sure | step 3 or 4 | go on, show the reading |
| likely | closeness 0.75 or more, at least 4 letters, and 0.15 ahead of the next need | "Did you mean milk?" |
| unsure | closeness 0.6 or more, but short or with a close rival | up to 3 choices, plus "Search my words" |
| unknown | anything else | "I do not know 'xyz'. Search exactly these words?" |

- "milok 2 packet": closeness 0.8 to milk, so likely. Ask, then search.
- Name and type go in one question: "Did you mean milk? Toned, Full cream, Any milk, No". One tap closes both.
- A yes is remembered for that user in `words.json`, so the same slip is not asked twice. A no is remembered too.
- A known brand or product is never "corrected". Medicine never gets a suggestion; ask for the exact name.
- A model may suggest a need for an unknown phrase. Its answer counts as likely at most, so it is always confirmed.
- The numbers are starting values. The typo set in `evals/` decides them.

## The six things that can vary

| Side | Values |
| --- | --- |
| Name | sure, likely, unsure, unknown |
| Detail | said, usual, safe default, open |
| Amount | said, missing, price point ("₹20 ke aloo"), doubtful ("milk 50 litre") |
| Limit | none, only this brand, not this brand, exact only, hard line |
| Place | app connected, or PIN code known; neither |
| Prices | fresh, old, none |

An item is ready only when name is sure or confirmed, detail is not open, amount is not doubtful, and no hard line is unanswered. The list is ready when every item is ready or left out. Tests build every combination of the first four sides (4 x 4 x 4 x 5 = 320) and check the rules hold, so nobody has to think of each case by hand.

## What to do with each gap

| Gap | Action |
| --- | --- |
| Detail missing, safe default exists | Use it, mark it as a default, one tap to change |
| Detail missing, no safe default | Ask. "Any is fine" allowed |
| Same, on a hard line | Ask for the exact product. No default, no "any" |
| Amount missing | One normal pack, shown |
| Price point | Ask for the weight or number. Never read rupees as a count |
| Avoided item | Say the family asked not to buy it. Leave it out |
| Contradiction ("amul milk, not amul") | Ask |
| Same need twice with the same detail | Join, show the sum |

Question order when more than 3 are open: hard lines, name, amount, then detail.

## Catalogue

`lib/needs/catalog.js`, plain data. About 15 needs whose type changes the product (milk, atta, rice, dal, oil, ghee, sugar, salt, tea, bread, eggs, curd, biscuits, soap, detergent), a longer list of simple names with no detail to ask, and the hard-line groups. A test fails if two needs share a simplified name.

```js
{ id: 'milk', names: { en: ['milk'], hi: ['दूध'], hinglish: ['doodh', 'dudh'] },
  detail: { id: 'type', ask: 'Which milk?', safe: null,
    options: [{ id: 'toned', label: 'Toned', words: ['toned', 'taaza'] },
              { id: 'full_cream', label: 'Full cream', words: ['full cream', 'gold'] }] },
  reject: ['chocolate', 'powder', 'shake', 'soap'], normal: { quantity: 500, unit: 'ml', most: 10000 } }
```
