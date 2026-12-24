# 🛍️ Jhola

Jhola is a personal web agent for people who order groceries on **Blinkit, Zepto and Swiggy Instamart**. You type one list in plain words, Hinglish included (`doodh 2 packet, atta 5kg, maggi 4, dhaniya`). TinyFish agents read live prices on all three apps, and Jhola works out the cheapest way to buy the whole list **after delivery, small-cart and handling fees**. Sometimes that's one app, sometimes a split. Then Jhola fills the real carts on your logged-in accounts and **stops at the payment page**. You approve the plan and pay with your own UPI. Jhola never pays.

**Who it's for:** Any elderly person who orders household groceries every week and doesn't compare three apps by hand. A family member connects the apps once, and after that the parent only uses Jhola.

It also includes:
- **Order:** "2 Vaseline lip balm from Blinkit". It finds the product, asks once ("is this it?"), and stops searching the moment you say yes.
- **Compare:** best in-stock price for any product across stores, with a proof screenshot.
- **Forms:** two-phase form filling. A dry run shows every value, and it submits only after you approve.
- **Caretaker settings:** default stores (in order) when a store isn't named, simple mode with big text and fewer tabs, and an optional PIN.

## Run it

```bash
npm install
cp .env.example .env   # put your TINYFISH_API_KEY in it (or export it in your shell)
npm start              # → http://localhost:4321
npm test               # parser, matcher, optimiser, safety and server tests
```

Settings (in `.env` or the environment):

| Variable | What it does |
| --- | --- |
| `AUTH_MODE` | `byok` (default in production): each person signs in with their own TinyFish key. `password`: one household, the server's key behind `APP_PASSWORD`. `none` (default in dev): no sign-in, only `localhost` can connect; refused in production. |
| `TINYFISH_API_KEY` | The server's own key, for `password` and `none`. Not used in `byok`. |
| `APP_PASSWORD` | Sign-in password for `password` mode (required there). |
| `SESSION_SECRET` | Signs the sign-in cookie. Set a long random value; if missing, one is made at start-up and everyone signs in again after a restart. |
| `SERVER_PEPPER` | `byok` only, required in production. Turns a key into a stable user id. Never change it after launch. |
| `HOST` / `PORT` | Where to listen. Default `0.0.0.0:4321`. Use `HOST=127.0.0.1` to keep it on this machine. |
| `MAX_ACTIVE_JOBS` / `MAX_TOTAL_JOBS` | Baskets or chores at once, per person (default `1`) and on the whole server (default `4`). |
| `MAX_WINDOWS` | App login windows open at once on the whole server (default `3`, one per person). |

In `byok` mode the key is checked with TinyFish's read-only wallet call and then kept **only in the server's memory** for the session (12 hours, renewed while in use). It is never written to disk or logged. After a restart people sign in again. Each person's data (profile, settings, connected apps, fees, history, screenshots) lives in `data/users/<id>/`, and their app logins are profiles in their own TinyFish account. `password` and `none` keep using the flat `data/` files.

Behind HTTPS (a reverse proxy or a host like Render), the cookie is marked `Secure` automatically; the server trusts one proxy hop. `GET /healthz` returns `ok` without sign-in, for health checks.

Then:
1. **Me:** add your name, phone, address and PIN code.
2. **Setup:** connect Blinkit / Zepto / Instamart. A TinyFish browser (India) opens inside Jhola. Log in with your phone and OTP, check the delivery address, and press **Save & close**.
3. **Basket:** type your list, edit the items if needed (brand, size, "no subs"), and press **Find cheapest basket**.

Without a connected app, Jhola still compares prices using your PIN code. It just can't fill that app's cart.

## How it works

| Step | What happens | TinyFish |
| --- | --- | --- |
| Parse | Hinglish list → `{name, quantity, unit, brand, allowSubstitute}` (rules, no LLM): "doodh 2 packet" → milk 2 × 500 ml | — |
| Collect | One Agent run per app, staggered, from the home page: search each item, top 3 results, any fees shown | **Agent** (`run-sse`, `output_schema`, `browser_profile: stealth`, `use_profile` + `profile_id`) |
| Fallback | If an app blocks the agent, a scripted scan of its search pages | **Browser** (`api.browser.tinyfish.ai`, India proxy, Playwright over CDP) |
| Match | Pack sizes → price per kg / L / piece, packs needed, exact vs size variant vs substitute | — |
| Optimise | All 7 app combinations, items moved to cross free-delivery / small-cart thresholds, ₹5 ties go to the better-rated app | — |
| Plan | Three live browser panels, then the basket table: swap a product, drop an item, force one app, edit fees. Totals update instantly | Agent `streaming_url` |
| Fill | After **Approve**: one Agent run per chosen app clears the cart, adds products, reads the bill, and stops before payment | **Agent** + **Browser Context Profiles** |
| Check | Planned vs actual total. More than ₹10 apart, it asks you again. Real fees are saved for the next plan | — |
| Pay | Opens your logged-in session in a Jhola window so **you** pay | **Browser Context Profiles** (setup session) |
| Login once | Profile per app with `proxy_country_code: "IN"`. You type your own phone and OTP in the streamed window | `/v1/profiles`, `/setup-session`, `/save` |
| Compare tab | Find store pages, triage them cheaply, read live prices, screenshot the winner | **Search**, **Fetch**, **Agent**, **Browser** |

## Safety

- Jhola never clicks Pay, Place order or any payment button. Every goal says so, and you pay in the app yourself.
- Nothing goes into a cart until you tap **Approve** on the plan. Substitutes and size changes are flagged on the plan.
- The approval dialog warns that existing items in those carts will be removed first.
- It never types passwords, OTPs, card or UPI details. Only you type in the login and pay window.
- `COMPLETED` is not taken to mean success. Every result is checked for login walls, CAPTCHAs and empty data:
  - **Logged out** → Jhola marks the login expired and links you to Setup.
  - **Blocked** → Browser scan, then it plans without that app.

## Failure handling

| Failure | What Jhola does |
| --- | --- |
| `logged_out` | Marks that app's login expired and points you to Setup |
| `blocked` / `SITE_BLOCKED` | Retries with a Browser scan, then plans without that app |
| Item not on an app | Treated as unavailable on that app |
| Item not anywhere | Listed as "Not available" on the plan |
| Stream drops | Backend polls `GET /v1/runs/{id}` until the run finishes |
| Cart total ≠ plan | Shown side by side; you're asked again before paying |


