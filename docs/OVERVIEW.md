# Jhola in one page

High-level specification. Frozen 2026-12-25.

## Problem

The same grocery list costs different amounts on Blinkit, Zepto and Instamart once delivery and handling fees are added. Comparing them by hand is slow, and hard for an elderly parent.

## What Jhola does

You write one list in your own words, in English, Hindi or Hinglish. Jhola makes sure it understood, checks prices on the three apps, works out the cheapest way to buy, and fills your real carts after you approve. **You pay. Jhola never does.**

```mermaid
flowchart LR
  A[Your list] --> B[Understand and ask]
  B --> C[[Check prices]]
  C --> D[Cheapest plan]
  D --> E{You approve}
  E --> F[[Fill carts]]
  F --> G[You pay]
```

Only the steps with double sides cost money. They use TinyFish web agents.

## Four rules

1. **Understand first, spend later.** No paid step while an item is unclear.
2. **Ask, never guess.** "milok" becomes "Did you mean milk?", never silently milk.
3. **The person decides.** Nothing enters a cart without approval. No payment, password or OTP is handled.
4. **Rules live in code, not in a prompt.** The model can suggest. The server enforces.

## How it is built

| Part | Choice | Why |
| --- | --- | --- |
| Reading and questions | Plain rules, no model | Free, instant, same answer every time |
| Conversation | Fixed AIML answers, then a tool loop with Claude or a rule planner | Works without a model key; the model gets only three safe tools |
| Prices and carts | Web agents with a fixed answer format | The apps have no public API |
| Cheapest basket | Agents read prices, fees and offers. A solver splits the list between carts | Models read a changing world well and do sums badly. Code does the sums |
| Server | Node, Express, JSON files, one process | Fits a household; storage sits behind one module |

## Status

| Capability | Status |
| --- | --- |
| List, prices, plan, approval, cart fill, order alarm | Built |
| Chat, usuals, family limits, price reuse, voice, demo mode | Built |
| Better reading, typo confidence, daily spending limit | Built and tested; questions reach the screens in steps 3 and 5 |
| Right product, no swap without a yes | Built and tested |
| One gate for every start | Built and tested |
| Official shop connections | Built, tested on pretend shops. Needs one real sign-in |
| Best split across carts | Built and in the app. Exact on made-up baskets, no real bill yet |
| Address check, keep or replace the cart, is it worth it | Built and tested in the demo |
| Discounts and card offers | Design frozen, bill sums built. First offer readers failed their test, so offers are not in the app |
| Secrets refused in every box, export, delete everything | Built and tested |
| New screens, more languages | Designed, steps 5 and 6 |

## Read next

[Evaluation](EVALUATION.md): the numbers. [Error analysis](ERROR-ANALYSIS.md): what broke and what we changed. [Design](DESIGN.md): the details.
