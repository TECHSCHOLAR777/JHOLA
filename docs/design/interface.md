# Interface

For anyone changing `public/`. Behaviour rules are in [requirements.md](requirements.md).

## Who and what

An elderly parent on a phone, often in weak light, who is used to handing a written list (a parchi) to the shopkeeper. The family member uses the Family screen on a phone or laptop.

## The idea: one list, start to finish

The user writes one list and that list stays on screen the whole way. Each row fills in as Jhola learns more. Today the list turns into chips, then cards, then different cards, and the user must find their milk again on every screen.

```text
written     doodh 2 packet
understood  Milk                         2 packets
asked       Milk    Which one?  [Toned, your usual] [Full cream] [Any]
priced      Amul Taaza toned, 500 ml x 2     ₹56   Zepto
in cart     Amul Taaza toned, 500 ml x 2     ₹56   In your Zepto cart
```

## Layout

Text is left aligned. Phone: one column, with the next step in a bar above the tabs. From 960 px: list on the left, bill on the right, and the bar moves into the bill.

```text
Phone                          Laptop
+--------------------------+   +---------------------------+--------------+
| Deliver to 110085        |   | Deliver to 110085                        |
| Write or say your list   |   | list                      | bill         |
| [ box            ] [mic] |   |  Milk    Which one? [..]  | Items   ₹698 |
| Buy again: milk, bread   |   |  Atta    5 kg             | Fees     ₹12 |
|                          |   |  Rice    5 kg             | Total   ₹710 |
| Milk    Which one? [..]  |   |                           | Saves ₹33    |
| Atta    5 kg             |   |                           | [Fill carts] |
|--------------------------|   +---------------------------+--------------+
| 3 items, 1 question [Go] |
+--------------------------+
```

## Colour

| Name | Value | Only used for |
| --- | --- | --- |
| Neel | `#27306b` | Main button, active tab, links |
| Haldi | `#f5c02e` | "Jhola needs your answer", nothing else |
| Ink | `#1b1e33` | Text |
| Slate | `#565b75` | Secondary text |
| Sheet | `#ffffff` | The list and the bill |
| Table | `#eef0f5` | Page behind the sheet |

Leaf `#17704a` means money saved or done. Brick `#b02a1e` means stop. Both always come with words. Indigo and turmeric come from block-printed cloth bags, and stay clear of Blinkit's yellow and green, Zepto's purple and Instamart's orange and bright blue.

## Type

One family, Anek, because the same design exists for Latin, Devanagari, Bengali, Tamil and Telugu, so a Hindi row looks as deliberate as an English one. Nunito and Fredoka have no Indian scripts. Sizes at the normal setting: 18 body, 22 row name, 28 screen title, 40 total to pay. Weights 400 and 600, with 700 for money. Prices use tabular figures and line up on the right.

## Rules

1. One main button per screen. It says what happens: "Check prices", "Fill my carts".
2. One sheet per screen, not a stack of bordered cards. Rows are separated by space and a 1 px line at least 3:1 against the sheet only where rows can be tapped.
3. Corners: sheet 12 px, controls 8 px. Round pills only for choices.
4. Shadow only on things that float: dialog, bottom bar.
5. Drawn icons (one stroke width, `currentColor`), always beside a word. No emoji as icons.
6. Tap targets 48 px or more, 8 px apart.
7. A question sits inside its row, best guess first, never in a pop-up.
8. Every state is designed: loading, empty, nothing found, one app failed, offline, session ended, limit reached.
9. Motion only answers the user: a price arriving in its row, a row being removed. None with reduced motion.
10. Copy: short sentences, no "agent", "run" or "job". Say "I could not open Zepto", not "Error".

## What we do not copy

Banners, countdowns, "only 2 left", impulse shelves and adverts. They help a shop sell more. Jhola works for the buyer.
