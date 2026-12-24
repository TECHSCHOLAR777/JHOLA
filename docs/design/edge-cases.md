# Edge cases

Each row becomes at least one test.

## Edge cases the design must answer

| Input | Wanted behaviour |
| --- | --- |
| milk | Ask the type once; next time offer the usual |
| milok 2 packet | "Did you mean milk?", with the types in the same question |
| amul gold 1L | Brand line implies full cream; do not ask |
| milk, oil, rice, dal, tea, soap | Three questions at a time; needs with a safe default show it and do not ask |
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
| The same list started again and again | Reuse, one active job, daily limit |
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

## Found by the review

Each was run against the code on 2026-12-25 and failed.

| Input | Today | Wanted |
| --- | --- | --- |
| cerelac stage 2 | 2 x "cerelac stage" | 1, stage 2, exact |
| 7 up 2 bottle; vitamin b 12 | 7 x "up"; 12 x "vitamin b" | 2 x 7 Up; 1 x vitamin B12, exact |
| dolo 650 2 strip | 1 x "dolo 650 2 strip" | 2 strips of Dolo 650, exact |
| 5 rupaye wali maggi; aloo 20 rupaye ke | 5 x maggi; 20 x potato | price point, ask the amount |
| milk but not amul; doodh amul nahi mother dairy | brand Amul; one odd name | milk, not Amul; brand Mother Dairy |
| peanut allergy, biscuit 2 | searches "peanut allergy" | limit on the list; biscuits checked against it |
| bina pyaz lahsun wala masala | "bina onion garlic masala" | masala, without onion and garlic, exact |
| 2 no. chakki atta 10kg | 20 kg | ask |
| ढाई सौ ग्राम पनीर; अर्धा किलो साखर | 3 pieces; 1 kg | 250 g; 500 g |
| aam papad; kanda lasun masala | "mango papad"; "onion lasun masala" | kept whole |
| mummy ki BP ki dawai | searches those words | ask the exact name and strength |
| চিনি ১ কেজি, দুধ লাগবে না; அரிசி 5 கிலோ, பால் வேண்டாம் | adds milk that was refused | "I cannot read this yet" until that language ships |
| "milk" against Dairy Milk chocolate; "চিনি" against Surf Excel | exact | wrong |
| Calpol approved for "dolo 650" | accepted | refused |
| ओटीपी 482913; 1234 is my otp; name@okaxis | passes | refused |
