# Edge cases

Each row becomes at least one test.

## Edge cases the design must answer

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

## Learned from the shopping apps

Sources: a [375-search test of Blinkit, Zepto and Instamart](https://beingamanforever.github.io/blog/search-like-an-indian-shopper) (one phone, one evening, November 2026), a [quick commerce design guide](https://originux.com/resources/blog/quick-commerce-ux-in-india-designing-for-high-frequency-delivery), and the public Instamart home page on 2026-12-25. Blinkit refused our browser, so nothing here comes from its live pages.

| Input or event | Wanted behaviour |
| --- | --- |
| "potato", first card is an advert for chips | Position means nothing. Skip sponsored cards; the fit check rejects chips |
| "rice 1kg", app drops the size and shows 5 kg first | Our size wins: compare the pack ourselves, never trust the app's order |
| हल्दी typed in Hindi script | Search the app with the catalogue word "turmeric"; keep the user's word on screen |
| Same product under a local name, "Cauliflower (Hoogobbi)" | Words in brackets do not count against a match |
| One product, several sizes behind a small menu | Read the sizes, not only the one shown |
| App has no delivery address, or a different one from the family's | Stop before spending; prices and stock depend on the address |
| Sold out between the plan and the cart | Leave it out, say so, offer the closest one. Never swap silently |
| Store closed or delivery very slow | Show it on the plan; that app is not chosen by itself |
| ₹12 short of free delivery | Say so once. Do not push things nobody asked for |
| One urgent item, "doodh abhi chahiye" | Offer "first app that has it" as well as "cheapest" |
