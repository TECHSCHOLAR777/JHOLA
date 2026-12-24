# Review of DESIGN.md (draft 1)

Proofs are from read-only node runs of `parseList`, `classify`, `queryFor`, `hasSecret`. "Guess" = not proven.

## Outcome

Accepted: F1 to F11 and F13 to F22. The design files now say how.
F12: no per-item merge; an unchanged list is reused, a changed one is checked again.
F23: cut the budget module to one counter, dropped the alternatives data, fewer needs, languages one at a time. **Not cut: typo suggestions.** The owner wants them. They follow confidence levels and are never silent.
Added after the review: leftover runs after a crash, retried paid calls, names inside agent goals, apps that keep blocking ([reliability](design/reliability.md), [security](design/security.md)).

## Paid-run paths today

| # | Path | Starts | Covered by the design's gate? |
| - | ---- | ------ | ----------------------------- |
| 1 | `POST /api/jhola` (`server.js:244`), incl. `fresh:true` | Agent runs per app and per 8 items, Browser scan fallback | Yes, if the gate is inside it |
| 2 | chat `check_prices` (`server.js:264`, `lib/assistant/tools.js:36`) | same | Yes, if `startBasket` is the gate; today it is a chat-only closure |
| 3 | `POST /api/jobs/:id/rerun` (`server.js:453`) | any chore type, stored input, no `cleanBasket` | Only for jhola (F5) |
| 4 | `POST /api/order` (`server.js:322`) | Agent runs per item per store | **No** (F3) |
| 5 | `POST /api/price-hunt` (`server.js:233`) | Search, Fetch, Agent, Browser screenshot | **No** (F3) |
| 6 | `POST /api/form-fill` (`server.js:237`) | Agent runs, can submit a form | **No** (F3) |
| 7 | `POST /api/jobs/:id/approve` (`server.js:441`) | paid cart-fill runs | Not the gate: no budget, no substitute consent (F4) |
| 8 | `POST /api/accounts/:app/open` (`server.js:305`) | remote browser setup session (billing: guess) | **No** |

## Findings, worst first

**F1 blocker. Answers never reach the shop.** Input: "milk", user taps Toned.
`cleanBasket` keeps only id/name/quantity/unit/brand/allowSubstitute (`server.js:62-69`); `queryFor` builds the search from brand, name, size (`lib/basket/jhola.js:87`). A toned-milk item searches "milk 1 L". The UI also strips `raw` and `question` before POST (`public/app/components/home.js:95`), so the server cannot see hints, price points or negation.
Change: the request is `{ text or items with raw, answers }`; the server resolves it itself, ignores client `need/spec/from`, stores `spec` on the job, and `queryFor`, `mapResults` and `fit` use it. Add these three files to section 4.

**F2 blocker. The parser destroys what the resolver needs.** `lib/basket/parse.js` is not in Parts.
"cerelac stage 2" becomes 2 × "cerelac stage" (wrong baby food, twice). "vitamin b 12" becomes 12 × "vitamin b". "7 up" becomes 7 × "up". "5 rupaye wali maggi" becomes 5 × maggi. "dolo 650 2 strip" becomes 1 × "dolo 650 2 strip". "अर्धा किलो साखर" (half kilo) becomes 1 kg. "milk but not amul" becomes **brand=amul**. "milk 1l, amul nako" adds a second item "amul nako".
Change: make "fix the reader" step 1 of the build, with price point, strength/stage and excluded brand as separate fields, and a test per line above. A resolver cannot repair a wrong count it was handed.

**F3 blocker. Three other paid doors, and they skip family limits.** Input: avoid list "cigarette", then `POST /api/order {"text":"cigarettes from amazon"}`; no check runs (`server.js:322-325`, `lib/chores/order.js:71-101`). Price-hunt and form-fill are the same for spending. "One door to spending" is false, and R8/R9/R10 do not hold.
Change: meter at the one real choke point, `runAgent`/`createBrowser` in `lib/tinyfish.js` (a run needs a budget grant), and remove the Order/Price/Form routes from the elderly product (switch off unless the caretaker enables Labs). Apply the avoid list to Order if it stays.

**F4 blocker. A substitute can be added with no yes, including across hard lines.** `allowSubstitute` defaults true (`server.js:68`); `buildOffers` keeps substitutes (`public/lib/basket.js:92`); `linesFromPlan` accepts any offer the server saw (`lib/basket/jhola.js:375-388`); `checkPlan` looks only at avoid words and total (`lib/limits.js:193-208`). On screen, "Fill my carts" approves unaccepted swaps (`public/app/components/plan.js:102`). Direct `approve` with a Calpol line for "dolo 650" passes, and `classify` calls it `exact`.
Change: approve carries `acceptedSubstitutes: [itemId]`; the server recomputes `fit` and refuses `wrong`, unaccepted `substitute`, and any substitute for a hard-line need.

**F5 blocker. Non-Latin names match every product as "exact".** `toks` drops everything outside a-z, so no wanted words means a 100% hit (`public/lib/basket.js:28,46`). `classify("চিনি", "Surf Excel Detergent")` = `exact`; same for "பால்" / Dettol Soap. R7 promises these languages, so the plan would buy soap for milk. Also today: "milk" / "Dairy Milk Chocolate" = exact, "sugar free biscuits" / "Britannia Sugar Biscuits" = exact.
Change: `fit` **replaces** `classify` (one matcher, not two). Empty comparable words, or a name not mapped to a need or Latin text, returns `wrong`/blocks the paid run. Rerun must also resolve stored input (it bypasses cleaning, `server.js:456-457`).

**F6 major. "Specific enough before paying" contradicts defaults.** R3 fills "a default that is shown and can be changed" and the five-item edge case defaults the rest, but the flow goes Fill, Preflight, Paid with no screen where defaults are seen. The user sees them after the money is spent.
Change: one free "this is what I will look for" screen with a Start button before every paid check; defaults are highlighted there.

**F7 major. "At most 3 questions" conflicts with "422 until resolved".** Input: "dal, atta, biscuit, soap, oil" where four have no safe default (and dal type has none). Either the gate blocks forever or it guesses. A stateless server also cannot count questions across requests.
Change: say what happens to item 4: left out of this check and listed, or searched as typed after confirmation. Limit is per screen, not a gate rule.

**F8 major. "Any is fine" on every question crosses hard lines.** Input: "cerelac", "dawai", "atta" for a gluten-free user. R2 offers "Any is fine"; R6 forbids swaps.
Change: no "Any is fine" and no default for medicine, baby food, diet or allergy needs; missing detail means "tell me exactly" or leave out. Say where diet/allergy data comes from: nothing stores it today (`lib/limits.js:12-23` has only avoid and maxTotal).

**F9 major. Avoid and allergy are enforced too late and by words only.** Input: avoid "peanut"; "chikki" or "groundnut oil" passes `mentions` (`lib/limits.js:23-29`); the paid check runs first anyway. "peanut allergy, biscuit 2" searches for a product named "peanut allergy".
Change: resolver rejects avoided items before spend; catalogue carries synonyms for avoid words; a stated allergy is not a list item.

**F10 major. Reuse ignores the choice.** `sameItem` compares name, brand, quantity, unit, allowSubstitute (`lib/household.js:78-79`). After F1, a "milk, soy" check within 30 minutes is reused for "milk, toned".
Change: add `need` and `spec` to the key.

**F11 major. "My usual" has no stored data.** Jobs hold items without type (`server.js:62-69`), and `usuals` groups by name/brand/unit (`lib/household.js:39`). Old jobs can only reveal type through bought `productName`. "milk" then "amul taaza" are unlinked names.
Change: store `need` + `spec` on new items; for old jobs derive spec from filled cart lines via `fit`, else no usual. Define "same as last time" as the last filled lines (it is parsed as a product today).

**F12 major. R8 "search only missing items" is a rewrite, not a detail.** `freshOffers` and `collectApp` are all-or-nothing per app (`lib/household.js:101-111`, `lib/basket/jhola.js:225`). Adding "bread" to a fresh list re-pays for everything.
Change: add the per-item merge to Parts (offers, fees, seenAt), or drop the sentence.

**F13 major. Daily limit is undefined and easy to reset.** Counting from jobs breaks on `DELETE /api/jobs/:id` (`server.js:480`); the in-memory limiter breaks on restart (`server.js:155`). "App checks" hides cost: 25 items is up to 4 runs × 3 apps plus scans (`lib/basket/jhola.js:243,267-270`), and fills are not counted.
Change: a persisted per-user counter of agent runs, written before each run, never deleted with history.

**F14 major. R9 "every text box" breaks sign-in and still leaks.** The login window must forward passwords and OTPs (`lib/accounts.js:132`), so a guard there breaks setup. Elsewhere item names are stored in `jobs.json` and sent into agent goals unchecked. The detector misses "ओटीपी 482913", "1234 is my otp", "ATM pin hai mera yeh wala 4321", a UPI id and an Aadhaar number.
Change: list the entry points (parse, jhola, chat, order, price-hunt, settings avoid/name) and name the login window as the exception; add those five strings as tests. Voice audio goes to the browser vendor before any server guard (`public/app/components/voice.js:39`); do not claim otherwise.

**F15 major. Seven languages are not reachable with this reader.** Only Latin and Hindi Devanagari are read (`parse.js:56-68`). "চিনি ১ কেজি" and "அரிசி 5 கிலோ" lose digit or unit; "பால் வேண்டாம்", "పాలు వద్దు", "দুধ লাগবে না" (don't want milk) are **added**. Catalogue names fix none of this.
Change: ship English, Hindi, Hinglish; for other scripts say "I cannot read this yet" and spend nothing. Add languages one at a time, each with digits, units, negation and a native reviewer.

**F16 major. Tests would not catch the failures they name.** R1 counts jhola runs only, not routes 4-7. R10 "a test lists every route that can start a run" is a hand list; a new route is not in it. R4 "typo cases" does not test "never silently". R5 "plan tests" do not post to `approve`. R7 "language cases" can pass on name while quantity is wrong.
Change: put a counting fake at `lib/tinyfish.js`, enumerate the Express router and fail on any unclassified POST; assert full `{need, spec, quantity, unit}`; test `approve` with an unaccepted substitute.

**F17 major. Cart result is not checked against what was approved.** The fill agent returns any `lines`; only order/payment is checked (`lib/basket/jhola.js:335-349`); a different product within ₹10 is silent. Shop `productName` text is also placed inside the fill goal (`jhola.js:321`).
Change: after fill, compare each line to the approved product and `fit`; flag extras and swaps; quote and length-limit names in goals.

## Missing edge cases (F18, major)

Add these to section 5 and the spend-ledger test. "Today" is proven unless marked guess.

| Lang | List | Today | Wanted |
| ---- | ---- | ----- | ------ |
| en | cerelac stage 2 | 2 × "cerelac stage" | 1 × stage 2, exact or nothing |
| en | 7 up 2 bottle, vitamin b 12 | 7 × "up"; 12 × "vitamin b" | 2 × 7 Up; 1 × vitamin B12 (medicine, exact) |
| en | peanut allergy, biscuit 2 | searches "peanut allergy" | ask: note the allergy; filter biscuits |
| hi-en | doodh 1 litre amul nahi mother dairy | name "milk amul nahi mother dairy" | 1 L milk, Mother Dairy, Amul excluded |
| hi-en | aloo 20 rupaye ke | 20 × "potato rupaye" | ₹20 worth: ask weight; never count 20 |
| hi-en | 2 no. chakki atta 10kg | ". chakki atta", 20 kg | "No. 2"/two bags: ask, default 10 kg once |
| hi-en | bina pyaz lahsun wala masala | "bina onion garlic masala", classify may pick onion masala (guess) | masala without onion/garlic, hard line |
| hi | ढाई सौ ग्राम पनीर | 3 pc "सौ gram paneer" | paneer 250 g |
| mr | हळद १०० ग्रॅम | 1 pc "हळद 100 ग्रॅम" | turmeric 100 g |
| mr | अर्धा किलो साखर, दोन पाकीट दूध | 1 kg "अर्धा साखर"; 1 × "दोन पाकीट milk" | sugar 500 g; milk 2 packets |
| mr | doodh nako, dahi 1 kilo (also दूध नको) | adds "milk nako" | curd only |
| bn | চিনি ১ কেজি, দুধ লাগবে না | 2 items, 1 pc each | sugar 1 kg; no milk |
| ta | அரிசி 5 கிலோ, பால் வேண்டாம் | 5 pc "அரிசி கிலோ" + adds milk | rice 5 kg; no milk |
| te | బియ్యం 5 కిలోలు, పాలు వద్దు | 5 pc + adds milk | rice 5 kg; no milk |
| hi-en | mummy ki BP ki dawai | searches "mummy bp dawai" | no search: ask the medicine name and strength |
| hi-en | aam papad, kanda lasun masala | "mango papad", "onion lasun masala" | keep known product names whole |

## More

**F19 major. Translation runs inside product names.** "aam papad" becomes "mango papad"; "kanda lasun masala" becomes "onion lasun masala" (`parse.js:146-151`). Echoing back (risk table) happens nowhere before spend (F6).
Change: catalogue matches whole phrases first and keeps the user's words as the search text.

**F20 minor. 422 has no owner in the chat.** The rules planner answers one `question` string at a time (`lib/assistant/rules.js:42-66`); tools block on `i.question` (`tools.js:34`), not on `ask`. Two question systems will drift.
Change: `ask` replaces `question`; rules.js and the screen both read it.

**F21 minor. Preflight "area known" is stated wrongly.** A connected app uses its saved address; PIN is only for logged-out apps (`jhola.js:207`); no PIN also disables reuse (`household.js:93`).
Change: preflight per app: connected, or PIN present.

**F22 minor. "Above the paid check runs without a model" is false for chat,** which reads lists with Claude when a key is set (`server.js:254`), and the model may rewrite the list (dropping "only", amounts).
Change: resolve from the user's original words, not the model's rewrite.

**F23 minor. Cut list (over-built).** R4 typo suggestion (high risk, little value once unknown words are echoed back); four of seven languages in v1; `lib/guard/budget.js` as a new "preflight" module (a counter beside the limiter is enough); `lib/guard/secrets.js` move unless a second caller ships with it; "closest alternatives" data and `size_variant` rework; 40 needs down to about 15 that actually vary (milk, atta, oil, dal, rice, tea, sugar, ghee, soap, detergent, biscuits, bread) plus the hard-line list.
Change: build order: reader fixes, approve-side consent and matcher, spend choke point, confirm screen, small catalogue.
