# Requirements

What the system must do. Ids (R1 to R10) are used in tests and commits.

## Problem

Every price check runs paid web agents on the user's own TinyFish key ($0.016 per agent step). Today Jhola can start one while still unsure what the user wants. "milk" goes to three apps, returns toned, full cream, soy and flavoured milk, and only then is the choice made. The matcher even accepts "Dairy Milk chocolate" as an exact match for "milk". The user pays for the confusion.

**Principle: no paid run starts until every item is specific enough to buy, or the user has said "any is fine".**

## Requirements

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
