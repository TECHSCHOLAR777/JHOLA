# How Jhola reaches the shops

Status: draft 1, 2026-12-25. Needs a review, and one sign-in test with a real account, before it is frozen.

## What changed

Jhola was designed to drive each shop's website with a web agent. All three shops now publish a way for shopping agents.

| Shop | Official way | Seen by us |
| --- | --- | --- |
| Instamart | A server with search, cart and bill tools, no coupon tool ([docs](https://mcp.swiggy.com/builders/docs/reference/instamart/)) | Server answers, sign-in details published |
| Zepto | A server with search and cart tools ([readme](https://github.com/zeptonow/mcp)) | Server answers. Cart and checkout are separate permissions |
| Blinkit | Tools inside its web page ([guide](https://blinkit.com/llms.txt)) | Guide only. We have not seen the tools run |

Shop rules also matter. Swiggy's site terms forbid robots, and Blinkit's are reported to ([summary of both](https://apiforagents.dev/guides/blinkit-zepto-instamart-api)). So the official way is not only faster. It is the way we are invited to use.

## Order of choice

1. Official connection.
2. A TinyFish agent, where no official way works, and only where the shop's rules allow it.
3. The person: a list with links to open each product.

TinyFish stays useful for what no shop connection offers: reading bank offer pages, and driving Blinkit's page tools.

## Four shops

| Shop | How | What Jhola does |
| --- | --- | --- |
| Instamart | Official server | Search, price, fill |
| Zepto | Official server | Search, price, fill |
| Blinkit | Its page tools, in the person's own signed-in browser profile | Search, price, fill, once we have seen the tools work |
| BigBasket | No way in for agents. Its [guide for AI](https://www.bigbasket.com/llms.txt) allows reading public pages within its crawler rules | Compare only, with a link to each product. No cart |

A shop that is missing, signed out or down is left out of the plan by name. Two shops are enough for a comparison.

## Sign in once

1. The person taps "Connect Instamart". The shop's own page asks for the phone number and code. Jhola never sees either.
2. Jhola keeps the permission it gets back, encrypted, and uses it again.
3. [Instamart's lasts 5 days](https://mcp.swiggy.com/builders/docs/start/authenticate/) and cannot be renewed quietly today. Zepto's is unknown. One day before the end: "Instamart needs you to sign in again."
4. If it ends during a check, that shop is skipped and the rest go on. Nothing is retried blindly.
5. "Disconnect" ends it at the shop where possible, and always deletes our copy.

## One interface

The rest of Jhola does not know which way is used.

```js
shop.search(items, address)   // products: id, name, pack, price, stock, sponsored
shop.price(lines, address)    // only after approval: the shop's own bill: [{ label, amount }], toPay, coupons (null = not known)
shop.fill(lines, address)     // only after approval
shop.can                      // { search, price, fill, guest }
```

`shop.price` is the big gain. The shop itself lists each charge and discount line on the bill, so rules come from real bills, not articles.

## When a cart may be touched

On Instamart, asking for the bill means changing the real cart. So:

```mermaid
flowchart LR
  A[Search prices, read the cart] --> B[Solver, with the charges we know]
  B --> C{Your yes, to these exact lines}
  C --> D[One write per shop]
  D --> E[Real bills]
  E --> F{Another plan 20 rupees cheaper?}
  F -- no --> G[You pay]
  F -- yes --> H{New yes} --> I[Rewrite every cart, once]
```

- Nothing is written before a yes, not even to learn a price.
- What is already in the cart is shown first: keep it, or replace it.
- A yes covers the exact lines and one write per shop. A second fill rewrites or empties every cart filled before, so nothing is bought twice.
- Guest pricing by location may allow a true bill before the yes. We use it only if a test shows it never touches the account.

## Safety

- Only these actions are ever callable: search, read addresses, read cart, and after approval change cart. The list is in code, and anything else is refused before it is sent.
- **Checkout, payment, order confirmation and address changes are not on it.** On Instamart checkout places a real order. The older readme says such orders cannot be cancelled.
- On Zepto we ask for catalogue and cart permission, never checkout.
- New or changed tools from a shop are ignored until a person adds them.
- Sign-in happens on the shop's own page. We keep only the token, encrypted, per person, and can revoke it.
- Text from a shop is data. It never becomes an instruction.

## Privacy rules we must follow

Swiggy lets us use its data for the person's current task only, not for analytics or training without separate consent. Data processed outside India needs an agreement first. Two effects on us:

- "Usual price" and past prices from Instamart need the person's clear yes, or are not kept.
- Item matching stays in our own code. A language model outside India does not receive shop responses.

## Before real users

Swiggy gives production access by application, with a video of the working flow. Until then this is for local use by the account owner. Zepto also allows sign-in only from listed addresses, including localhost.

## To find out with one signed-in test

| Question | Why |
| --- | --- |
| Can a guest price a cart on Instamart? | Decides the loop above |
| Does Zepto return each fee separately? | Its tools have no published format |
| Does a cart filled this way appear in the phone app? | The person pays there. Zepto says it syncs |
| How long do 10 items take? | Against 9.5 minutes for 2 items with web agents |
