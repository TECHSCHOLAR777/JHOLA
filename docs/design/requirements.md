# Requirements

What the backend must do. Tests and commits use the ids. Frozen 2026-12-25; a change needs a line in `DECISIONS.md`.

## Problem

A price check runs paid web agents on the user's own key ($0.016 per agent step). Today one can start while Jhola is still unsure what the user wants, so the user pays for the confusion.

## Understanding

| Id | The system must |
| --- | --- |
| R1 | Start no paid run while any item is open: name doubtful, amount doubtful, or a detail that changes the product missing |
| R2 | Score how sure it is of each name. Sure: go on and show the reading. Likely or unsure: ask. Unknown: ask to search the words as written. See [understanding.md](understanding.md) |
| R3 | Fill details from the words first, then past purchases, then a safe default. Show every default before the paid check |
| R4 | Show at most 3 questions at a time, one tap each. An item left open is answered, searched as written, or left out by the user. Never by Jhola |
| R5 | Read English, Hindi and Hinglish first. In a script it cannot read, say so and spend nothing. Then add Marathi, Bengali, Tamil and Telugu one at a time |

## Buying the right thing

| Id | The system must |
| --- | --- |
| R6 | Judge every product found as exact, other size, closest, or wrong. Never offer a wrong one |
| R7 | Add a closest product only after a yes for that item, checked on the server |
| R8 | Never swap or default across a hard line: medicine, baby food, stated allergy or diet, avoided items |
| R9 | After filling, compare each cart line with what was approved and report any difference |

## Spending and safety

| Id | The system must |
| --- | --- |
| R10 | Count every paid run in one place, before it starts, against a daily limit the family can change. Deleting history does not reset it |
| R11 | Never retry a paid call that may have started, and stop leftover runs after a crash |
| R12 | Refuse secrets (OTP, PIN, CVV, card, password, UPI id, Aadhaar) in every text entry before storing or sending. The shop's own login window is the one exception: it passes keys through and keeps nothing |
| R13 | Enforce R1 to R12 on the server. Screens and models only suggest |
| R14 | Never pay, and never touch a cart before approval |

## Quality targets

| What | Target |
| --- | --- |
| Reading and resolving a 25-item list | under 50 ms, no network |
| Wrong correction applied silently | 0 in the typo set |
| Right word as first suggestion | 90% of the typo set |
| Paid runs for an unclear list | 0 |

Out of scope: automatic payment, medical advice, many servers sharing one data folder.
