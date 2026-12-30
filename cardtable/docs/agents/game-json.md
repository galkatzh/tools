# game.json — the complete reference

Every field of a game box's `game.json`, with its type, its default, its limits, and the exact text the app shows when a value is wrong. The fields were read off the validator in `cardtable/core.js` and the upload reader in `cardtable/boxio.js`; the test `cardtable/tests/core-docs.test.mjs` fails when the code reads a field this page does not name, and it runs every example and every error row below.

Read [README.md](README.md) first: it says what a box is and which features to pick. This page is for looking things up.

## Contents

1. [The box and its files](#1-the-box-and-its-files)
2. [Conventions: units, ids, colours, text](#2-conventions)
3. [Top level](#3-top-level)
4. [`table`](#4-table)
5. [`seats`](#5-seats)
6. [`pieces`](#6-pieces) — kinds, faces, backs, boards (grid, spaces, zones, links)
7. [Addresses](#7-addresses)
8. [`decks`](#8-decks)
9. [`setup`](#9-setup)
10. [`rules`, `rulesState`, `meta`, `id`](#10-rules-rulesstate-meta-id)
11. [Limits](#11-limits)
12. [A box that uses every kind of field](#12-a-box-that-uses-every-kind-of-field)
13. [Wrong values and what the app says](#13-wrong-values-and-what-the-app-says)

## 1. The box and its files

A game box is a folder: `game.json`, the image files it names, and optionally a rules file. A person uploads it with the app's 📦 button in one of two ways: the loose files picked together (`game.json` + images + `rules.js`), or one `.zip` (`node cardtable/tools/box.mjs pack FOLDER` makes it), picked on its own: a `.zip` picked together with other files is refused (`pick the .zip on its own`).

- In a `.zip`, `game.json` lies at the root or inside the zip's one top-level folder. Every file name in `game.json` is relative to `game.json`.
- A file name in `game.json` is used in exactly three places: a face's `img`, a deck card's `file` (and a deck's `back`), and `rules`.
- Images: PNG, JPEG, WebP or GIF, told by the file's bytes and not by its name. An SVG is refused (`not a PNG, JPEG, WebP or GIF image`). At most 16 MB a file as uploaded; the app redraws every image to at most 560 px on its long side (2048 px for a board's images) and at most 2 MB. A whole `.zip` is at most 64 MB and 2,100 entries.
- `rules` is either the name of a `.js` file of the upload or the script's own text.
- A field the app does not know is ignored without a word. The checker warns about each one (`… is not a field the app knows — it is ignored (a typo?)`).

## 2. Conventions

- **Units.** Sizes and positions are table units. A playing card is 100 × 140. A round table is 1300, 1800 or 2400 across; a rectangular one is 800–6000 wide and 600–4000 tall. `[0, 0]` is the table's top-left corner; `y` grows downward. On a phone the whole table is drawn about 375 points wide, so a piece of `w` units is about `375 × w / table.w` points wide there.
- **Ids.** A piece's `id` is 1–32 of the characters `A–Z a–z 0–9 _ -`. Every other id (back, seat, space, zone) is 1–24 of the same characters.
- **Colours.** `#` followed by 3 to 8 hex digits (`#c00`, `#c0392b`), or a colour name of 3–20 letters (`navy`). Anything else: `… is not a colour`.
- **Text.** Control characters are removed, and so are invisible characters and those that turn the direction of writing (they could disguise a name or a log line). A text over its limit is refused (`… is too long (max N)`), never cut. The one exception is a deck: its name and its cards' names and texts are cut to their limits.
- **Numbers.** A size or position outside its range is moved to the nearest end of the range, silently. A count outside its range is refused (`… must be A–B`).
- **Errors** read `game.json: WHERE: FIELD PROBLEM`. `WHERE` is the path as you wrote it: `pieces[1] («pawn»)`, `setup[3].forEachSeat[0]`.

## 3. Top level

| Field | Type | Default | Meaning and limits |
|---|---|---|---|
| `name` | text | required | The game's name, 1–40 characters. |
| `pieces` | list | `[]` | The piece types: tokens, tiles, dice, boards ([6](#6-pieces)). At most 500. A box needs at least one piece type or one deck. |
| `backs` | list | `[]` | Hidden sides that piece types share ([6.3](#63-backs)). At most 50. |
| `decks` | list | `[]` | Card decks ([8](#8-decks)). At most 50. |
| `setup` | list | none | What lies on the table when the box is set up ([9](#9-setup)). Without it, setting the box up only adds its types and decks. |
| `table` | object | the table stays as it is | The table's shape and size ([4](#4-table)). |
| `seats` | list | players sit where they like | Named seats ([5](#5-seats)). |
| `players` | `[min, max]` | none | How many play, each 1–99, `min ≤ max`. Kept with the box and not enforced by the app. The checker seats `min` players when a scenario names none. |
| `lockable` | `"anyone"` | only the host locks | With `"anyone"`, every player may lock and unlock this box's pieces, supplies and bags (a locked item cannot be moved). |
| `rules` | text | no rules | A rules file's name (`"rules.js"`) or the script's text, at most 200,000 characters ([rules.md](rules.md)). |
| `rulesState` | object | none | Written by the app's export, to carry a game in progress. Do not write it by hand ([10](#10-rules-rulesstate-meta-id)). |
| `meta` | any JSON | none | Your own data, at most 8,192 characters as JSON. Rules read it with `t.box(id).meta`; every player's browser receives it. |
| `id` | 8 hex digits | a new id | Written by the app's export. Leave it out. |

## 4. `table`

```json fragment
{ "shape": "rect", "w": 900, "h": 1000, "felt": "#1f4d3a" }
```

| Field | Type | Default | Meaning and limits |
|---|---|---|---|
| `shape` | `"round"` or `"rect"` | required | |
| `w` | number | required | Round: exactly 1300, 1800 or 2400 (the diameter). Rect: 800–6000. |
| `h` | number | required for `rect` | Rect: 600–4000. A round table ignores it. |
| `felt` | colour | `#17603a` | The colour of a rect table. A round table is always drawn in the app's own green: for another colour use a rect table. |

Setting the box up changes the table to this. Each player sees the table turned so that their own seat is at the bottom of their screen.

Where pieces can lie: on a rect table an item's centre stays at least 60 units inside every edge; on a round table it stays within `w / 2 − 110` of the centre. A position outside is moved inside.

## 5. `seats`

Without `seats`, players sit around the table in the order they join and a script tells them apart by player id. With `seats`, each seat has a name and a place, and pieces can belong to a seat (`"owner": "seat:red"`) whoever sits there.

**Who gets which seat.** Players who are already at the table when the game is set up are seated in the order of the list, taken clockwise from the bottom by where they were sitting; whoever joins later gets the first free seat of the list. The log says `Seats: Red — Ann, Blue — Bob`. A player who is away keeps their seat. A player may stand up ("Watch") and take any free seat, and the host can seat others, at any moment: whatever belongs to a seat (pieces, private areas, hidden faces) then belongs to whoever sits there. A game with secrets should refuse this in mid-game ([pitfalls.md](pitfalls.md)).

```json fragment
[
  { "id": "red", "name": "Red", "color": "#c0392b", "edge": "bottom" },
  { "id": "blue", "name": "Blue", "color": "#2563eb", "edge": "top" }
]
```

| Field | Type | Default | Meaning and limits |
|---|---|---|---|
| `id` | id | required | Unique among the seats. Used as `"seat:<id>"` by owners and zones, and as `seatId` in the rules. |
| `name` | text | required | 1–24 characters. Shown on the seat's label as `Red — Ann`. |
| `color` | colour | the app picks one | The colour of the seat's label, of its owner marks and of its private zones. |
| `edge` | `"bottom"`, `"top"`, `"left"`, `"right"` | `"bottom"` | The middle of that edge. |
| `at` | `[x, y]` | — | A point instead of an edge: the seat sits at that point and faces the table's centre. |
| `angle` | number | — | A direction from the table's centre instead of an edge, in degrees: 90 is the bottom, 180 the left, 270 the top, 0 the right. The seat sits where that direction meets the rim. |

Give at most one of `edge`, `at`, `angle`. At most 12 seats. A player beyond the last seat watches.

A seat's label is drawn over the middle of its edge and covers what lies under it. Keep pieces out of the outer 100 units there ([pitfalls.md](pitfalls.md#2-it-breaks-on-a-phone)).

## 6. `pieces`

Each entry is a piece *type*; `setup` (or the rules) puts pieces of that type on the table.

### 6.1 Kinds and their defaults

| `kind` | What it is | `shape` | `w` | `stack` | `rotStep` | `hand` | `faces` |
|---|---|---|---|---|---|---|---|
| `token` | a counter, pawn, coin, stone | `disc` | 60 | `count` | 0 | false | required |
| `tile` | a flat piece that piles and can be held: a domino, a letter tile | `rect` | 100 | `pile` | 90 | true | required |
| `die` | rolled by a double-click; shows one of its faces | `rect` | 56 | `none` | 0 | false | `[1, 2, 3, 4, 5, 6]` |
| `board` | lies under the other pieces, locked; can carry a grid, spaces and zones | `rect` | required | `none` | 90 | false | `[{ "color": "#d6b98c" }]` |

### 6.2 Fields of a piece type

| Field | Type | Default | Meaning and limits |
|---|---|---|---|
| `id` | id (1–32) | required | Unique among the pieces. `setup` and the rules name the type by it. |
| `kind` | see above | required | |
| `name` | text | the `id` | 1–40 characters. What the log calls the piece when its face has no `label` or `name`. |
| `w`, `h` | number | by kind; `h` defaults to `w` | 8–6000, rounded to whole units. |
| `shape` | `rect`, `round`, `disc`, `hex`, `meeple`, `pawn` | by kind | `round` is a rectangle with round corners; `disc` a circle (an oval when `w ≠ h`). A board is drawn square-cornered whatever its shape: for a round playing area draw it in the board's image (with a transparent surround) or with `spaces`. |
| `faces` | list | by kind | The sides the piece can show, 1–64 (a die: 2–100). See [6.4](#64-faces). |
| `img` | file name | — | Shorthand for one face with that image. Not together with `faces`. |
| `back` | a back's id | none | The hidden side. Only a type with a back can lie face down, be hidden, or enter a private zone. |
| `rotStep` | 0, 15, 30, 45, 60, 90 | by kind | The step of the ⟲ ⟳ buttons. 0: the piece does not turn. A board with a grid, spaces or zones always turns by 90. |
| `hand` | true/false | by kind | Whether a player can take it into their hand (the private row at the bottom of their screen). |
| `stack` | `count`, `pile`, `none` | by kind | `count`: equal pieces dropped on each other become one piece with a number on it (×5). `pile`: pieces of the same size lie in an ordered pile, like cards. `none`: they just overlap. |
| `upright` | true/false | false | The face's label is drawn upright on every player's screen, whichever way the table is turned for them. |
| `meta` | any JSON | none | Your data for the rules (`t.type(ref).meta`), at most 2,000 characters as JSON. |
| `primary`, `grid`, `spaces`, `zones`, `links` | | | Boards only: [6.5](#65-boards). |

A double-click turns a piece with a back over; a piece without a back and with several faces shows its next face; a die rolls. A click opens the piece's bar of buttons.

### 6.3 `backs`

A back is the side a hidden piece shows. Types that share a back look the same when hidden, so they must have the same `w`, `h`, `shape`, `rotStep`, `hand` and `stack` (`back "x" has w 56, this type 64 (a back and its types must match)`). A board cannot share a back with other pieces.

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | id (1–24) | required | |
| `color`, `label`, `text`, `img` | as on a face | — | How the back looks: the fields of a face, written on the back itself. |
| `face` | a face | — | The same, as one object. Use either this or the four fields. |
| `w`, `h`, `shape`, `rotStep`, `hand`, `stack` | as on a piece | from the first type that names the back | Rarely needed. |

### 6.4 Faces

A face is an object. Give at least a `color` or an `img`; the rest is drawn over it.

| Field | Type | Meaning and limits |
|---|---|---|
| `color` | colour | The face's fill. Without a colour or an image the face is a pale neutral. |
| `img` | file name | An image of the upload, stretched to the piece. |
| `label` | text, at most 8 characters | Large text in the middle: a letter, a number, a symbol (`"X"`, `"♞"`, `"12"`). Also what the log calls the piece. |
| `text` | text, at most 300 characters | Small text under the label; line breaks are kept. |
| `name` | text, 1–40 characters | What the log calls this face when it has no label. Never drawn. |
| `pips` | 0–9, or `[a, b]` | Dots as on a die, or the two halves of a domino. |

Shorthand inside `faces`: a text `"A"` is `{ "label": "A" }`; a number is a label too, but on a die the numbers 1–6 are pips. So a die's default `[1, 2, 3, 4, 5, 6]` is six pip faces.

### 6.5 Boards

A board is a piece of kind `board`. These fields give it structure, so that pieces snap to its spots and the rules can ask what is where.

| Field | Type | Meaning |
|---|---|---|
| `primary` | `true` | This board's addresses can be written without the board's id ([7](#7-addresses)). Give it to the main board. |
| `grid` | object | A regular grid of squares or hexes. |
| `spaces` | list | Single spots at any position: a track, a star-shaped board, a bank. At most 1,000. |
| `links` | list of `[spaceId, spaceId]` | Lines between spaces. They are drawn, and the rules read them with `t.linked`. At most 4,000. |
| `zones` | list | Areas of any shape, for the rules to test (`t.zones`) and, when `private`, to hide pieces. At most 100. |

All positions in these are in the board's own units, from the board's top-left corner.

**`grid`**

| Field | Type | Default | Meaning and limits |
|---|---|---|---|
| `type` | `"square"` or `"hex"` | required | |
| `cols`, `rows` | whole number | required | 1–64 each. |
| `cell` | number | required | A square's side, or a hex's width across its flat sides: 8–400. |
| `x`, `y` | number | 0 | Where the grid's top-left corner lies on the board. |
| `snap` | `"cell"` or `"point"` | `"cell"` | Square grids only. `cell`: pieces sit in the squares (chess). `point`: pieces sit on the crossings of the lines (go); a grid of `cols × rows` points. |
| `hex` | `"pointy"` or `"flat"` | `"pointy"` | Hex grids only: which way the hexes point. |
| `labels` | `"chess"`, `"go"`, `"xy"`; hex: `"axial"` | `"xy"`; hex: `"axial"` | How the cells are addressed ([7](#7-addresses)). `chess`: at most 26 columns. `go`: at most 25. `chess` and `go` also draw the letters and numbers along the edges: in the margin when the board has at least 12 units of it on the left and below the grid, otherwise inside the edge cells. |
| `draw` | `"cells"`, `"lines"`, `"checker"`, `"none"` | `"cells"` (`"lines"` with `snap: "point"`) | `checker` colours the squares alternately; `none` draws nothing (your image has the grid). |
| `colors` | two colours | board's own | For `checker`: the light and the dark square. |
| `fills` | `{ address: colour }` | none | Single cells in another colour. At most 4,096. |
| `marks` | list of addresses | none | Small dots on cells or points (go's star points). At most 64. |

**A space**

| Field | Type | Default | Meaning and limits |
|---|---|---|---|
| `id` | id | required | Unique on the board; it is the space's address. It must not read as an address of the board's own grid (`"a1"` on a chess-labelled board is refused). |
| `x`, `y` | number | required | The centre. |
| `r` | number | required | 4–400. A piece dropped within `r` of the centre snaps to it. |
| `mark` | `"dot"`, `"ring"`, `"tri"`, `"rect"`, `"none"` | `"dot"` | How it is drawn. `ring` is a circle of radius `r`. |
| `w`, `h` | number | `2 × r` | The size of a `rect` mark. |
| `dir` | `"up"`, `"down"`, `"left"`, `"right"` | `"up"` | Where a `tri` mark points. |
| `color` | colour | `#e2e8f0` | |
| `label` | text, at most 12 characters | none | Drawn at the space. |

**A zone**

| Field | Type | Default | Meaning and limits |
|---|---|---|---|
| `id` | id | required | Unique on the board. |
| `poly` | list of `[x, y]` | required | The corners, 3–64 of them. |
| `owner` | `"seat:<id>"` or `"board"` | none | Whose zone it is. `"board"`: the owner of the board piece itself (a board laid out per seat with `"owner": "seat"`). |
| `private` | `"reveal"` or `"keep"` | not private | A private zone hides what is put in it from everyone but its owner. `reveal` (a rack): a piece that leaves the zone is shown again. `keep` (a screen): it stays hidden after leaving, until someone reveals it. |
| `color` | colour | the owner's | |
| `label` | text, at most 24 characters | none | A private zone is always labelled, outside its edge on the side toward the table's middle: `🔒 Rack · Ann's` with a label, `🔒 Ann's rack` or `🔒 Ann's screen` without one (`reveal` or `keep`); its owner reads `Rack · yours`, `Your rack` or `Your screen`. The label cannot be turned off: leave 60 units free there, and more between the labels of neighbouring zones. |

A piece set down in a private zone turns face down for everyone else, and becomes its owner's if it had no owner. A piece whose type has no `back` cannot enter one: `… has no hidden side: it can't go into a private zone`.

## 7. Addresses

An address names a spot of a board. Setup entries (`"at": "e4"`), scenario steps and the rules (`t.at("e4")`, `t.move(id, "e4")`) all use them. Upper and lower case are the same.

| `labels` | Address | Reads |
|---|---|---|
| `chess` | `e4` | column letter from the left (`a`…`z`), row number from the bottom (1…). |
| `go` | `D4` | the same, but the letter I is skipped (`A`…`H`, `J`…). |
| `xy` | `3,2` | column, row — both from 0, from the top-left. |
| `axial` (hex) | `2,-1` | axial hex coordinates `q,r`; `0,0` is the top-left hex. |
| a space | `jail` | the space's `id`. |

When the table holds several boards, write `board:e4` (the board type's id, then the spot); `board#2:e4` is the second board of that type. A bare address means the `primary` board, or the only board that has such a spot. If two boards have it and neither is primary, the address is ambiguous and is refused.

## 8. `decks`

A deck is a named list of cards. `setup` places it as a pile; the rules deal from it.

```json fragment
{ "name": "Events", "back": "#7c3aed", "cards": [
  { "name": "Storm", "text": "Everyone loses a coin.", "count": 2 },
  { "file": "art/sun.png" },
  { "r": "Q", "s": "♥" }
] }
```

| Field | Type | Default | Meaning and limits |
|---|---|---|---|
| `name` | text | `"Deck"` | At most 24 characters; longer is cut. Unique among the box's decks: `setup` names the deck by it. |
| `back` | colour or file name | a plain back | The cards' back. A value starting with `#` that is not a colour gives the plain back. |
| `cards` | list | required, not empty | At most 5,000 cards in a deck, counting copies. |
| `id` | 8 hex digits | a new id | Written by the app's export. Leave it out. |

A card needs at least one of `file`, `name`, `text`, or both `r` and `s`:

| Field | Type | Meaning and limits |
|---|---|---|
| `name` | text, at most 60 characters | The card's name, shown on it and in the log. |
| `text` | text, at most 300 characters | The card's text. A card with no image is drawn from its name and text: no art needed. |
| `file` | file name | The card's image. The card is named after the file unless it has a `name`. |
| `color`, `bg` | colour | The text's colour and the card's background. A value that is not a colour is dropped without a word. |
| `r`, `s` | rank and suit | A standard playing card, drawn by the app: `r` one of `A 2 3 4 5 6 7 8 9 10 J Q K JOKER`, `s` one of `♠ ♥ ♦ ♣ 🃏`. |
| `c` | `"r"` or `"b"` | A standard card's colour; by default red for ♥ ♦. |
| `count` | whole number | That many copies, 1–500. Default 1. A number outside is moved into the range without a word. |
| `meta` | any JSON | Your data for the rules: `t.card(ref).meta`. More than 2,000 characters as JSON is dropped without a word. |

Card `i` of a deck is its place in the list, from 0, with copies counted (`"count": 2` takes two places).

## 9. `setup`

A list of entries, laid out in order when the host sets the box up. Each entry has exactly one of these keys, which says what it places:

| Key | Places | Value |
|---|---|---|
| `piece` | one piece (or `count` of them) | a piece type's id |
| `supply` | an endless source of a piece: every drag takes a new one out | a piece type's id |
| `bag` | a bag that hides its contents and hands them out in random order | a list of type ids or `{ "t": id, "n"?: copies, "f"?: face, "up"?: bool }`; 1–999 copies, at most 1,000 pieces |
| `deck` | a whole deck as one pile | a deck's name |
| `pile` | a pile of chosen cards or of pieces | a list of `{ "deck": name, "i": index, "up"?: bool }` or of `{ "piece": id, "f"?: face, "up"?: bool }` — not both kinds in one pile; pieces need `"stack": "pile"` and one `w` and `h` |
| `card` | one card on the table | `{ "deck": name, "i": index }` |
| `hands` | cards and pieces dealt into hands | `{ seat: [ … ] }`: each key a seat's id or `"#k"`, each value a list like a pile's (a piece needs `"hand": true`; `up` means nothing here). Not inside `forEachSeat` |
| `forEachSeat` | its entries once for every seat | a list of entries; not inside another `forEachSeat` |
| `group` | its entries; with `"shuffle": true`, hidden pieces that share a back are dealt out among the group's places at random | a list of entries |

Fields beside that key:

| Field | On | Type | Default | Meaning and limits |
|---|---|---|---|---|
| `at` | all but `hands`, `forEachSeat`, `group` | see below | required | Where. |
| `f` | `piece`, `supply` | whole number | 0 | Which face shows, from 0. |
| `up` | `piece`, `supply`, `deck`, `card` | true/false | pieces: face up; a `deck`: face down; a `card`: face up | `false` on a piece needs a type with a `back`. |
| `n` | `piece` | 2–999 | 1 | One piece showing a count (×n). Only for a type with `"stack": "count"`. |
| `count` | `piece` | 1–200 | 1 | That many separate pieces. |
| `spread` | `piece` | `[dx, dy]` | `[0, 0]` | The step from each of the `count` pieces to the next. |
| `owner` | all placed items | `"seat:<id>"`, `"#k"`, or `"seat"` inside `forEachSeat` | nobody | Only the owner may move, turn or take an owned item; anyone else is told `That belongs to Red`. That binds the host too — the host can only give the item to another owner — but not the rules' own calls. `"#k"` is the k-th seated player, counted clockwise from the bottom. A supply's pieces get the supply's owner. |
| `rot` | all placed items | number | 0 | Degrees, clockwise. |
| `lock` | all placed items | true/false | boards: true; others: false | A locked item cannot be moved by hand. |
| `name` | `bag`, `deck`, `pile` | text, at most 24 characters | none | Shown under it. |
| `hand` | `bag` | true/false | false | Pieces drawn from the bag go to the drawer's hand. |
| `shuffle` | `deck` | true/false | false | Shuffle the pile as it is laid out. On a `group`: only `true`. |
| `free` | a placed entry with `at` `[x, y]` | `true` | — | Do not snap to a spot under it. |
| `off` | `piece` at an address | `[dx, dy]` | — | On that spot, but shifted from its centre. |
| `vis` | `piece` with `"up": false` | one seat reference or a list of 1–8 | nobody sees it | Who sees the hidden piece's face. |
| `id`, `po`, `unzoned` | | | | Written by the app's export to restore a table exactly. Leave them out. |

**`at`** takes one of these forms:

| Form | Meaning |
|---|---|
| `"center"` | The item's centre on the table's centre. |
| `[x, y]` | The item's **top-left corner**, in table units. A piece then snaps to a board spot under it (unless `free`). |
| an address: `"e4"`, `"jail"`, `"board#2:c3"` | Centred on that spot. A board of the box must have it, and must be placed by an earlier entry. |
| `{ "board": typeId, "at": address }` | The spot on the first board of that type this setup placed. |
| `"seat"` | Only inside `forEachSeat`: in front of the seat, 120 units toward the table's middle. |
| `{ "seat": [dx, dy] }` | Only inside `forEachSeat`: centred `dx` units to the seat's right and `dy` units toward the table's middle, measured from the seat's point. On a rect table the seat's point is 50 units inside the middle of its edge. `spread` turns with the seat in the same way. |

`forEachSeat` runs for every seat of `seats`, taken or not. Without `seats` it runs for every player seated at the moment of the set-up. A setup may place at most 3,000 items, and a table holds at most 5,000.

**A track, and a pawn for each seat.** A piece does not take its owner's colour, and `forEachSeat` lays the same types for every seat. So a game with a pawn per colour has one type and one entry per seat. A track is a board of `spaces`, joined by `links`, which the rules walk:

```json box=track
{
  "name": "Ring road",
  "players": [2, 2],
  "table": { "shape": "rect", "w": 900, "h": 1000 },
  "seats": [
    { "id": "red", "name": "Red", "color": "#c0392b", "edge": "bottom" },
    { "id": "blue", "name": "Blue", "color": "#2563eb", "edge": "top" }
  ],
  "pieces": [
    { "id": "road", "name": "Road", "kind": "board", "w": 600, "primary": true, "faces": [{ "color": "#3f4a3c" }],
      "spaces": [
        { "id": "start", "x": 100, "y": 500, "r": 60, "mark": "ring", "label": "start" },
        { "id": "s1", "x": 100, "y": 300, "r": 60 }, { "id": "s2", "x": 100, "y": 100, "r": 60 }, { "id": "s3", "x": 300, "y": 100, "r": 60 },
        { "id": "s4", "x": 500, "y": 100, "r": 60 }, { "id": "s5", "x": 500, "y": 300, "r": 60 }, { "id": "s6", "x": 500, "y": 500, "r": 60 },
        { "id": "s7", "x": 300, "y": 500, "r": 60 }
      ],
      "links": [["start", "s1"], ["s1", "s2"], ["s2", "s3"], ["s3", "s4"], ["s4", "s5"], ["s5", "s6"], ["s6", "s7"], ["s7", "start"]] },
    { "id": "red-pawn", "name": "Red pawn", "kind": "token", "w": 70, "shape": "pawn", "stack": "none", "faces": [{ "color": "#c0392b" }] },
    { "id": "blue-pawn", "name": "Blue pawn", "kind": "token", "w": 70, "shape": "pawn", "stack": "none", "faces": [{ "color": "#2563eb" }] },
    { "id": "d6", "kind": "die" }
  ],
  "setup": [
    { "piece": "road", "at": "center" },
    { "piece": "red-pawn", "at": "start", "off": [-25, 0], "owner": "seat:red" },
    { "piece": "blue-pawn", "at": "start", "off": [25, 0], "owner": "seat:blue" },
    { "piece": "d6", "at": [422, 472] }
  ]
}
```

## 10. `rules`, `rulesState`, `meta`, `id`

- `rules`: see [rules.md](rules.md). When a box with rules is set up, the host is asked whether to trust and enable them.
- `rulesState`, a box `id`, a deck `id`, a setup entry's `id`, `po` and `unzoned` are what the app's **Export** writes so that a game in progress can be loaded again. A box you write by hand needs none of them. `rulesState` is `{ "data", "public", "asks", "secret" }`, each an object.
- `meta` is yours.

## 11. Limits

| What | Limit |
|---|---|
| Piece types / backs / decks in a box | 500 / 50 / 50 |
| Faces of a type (a die) | 64 (100) |
| Grid | 64 × 64 cells |
| Spaces / links / zones on a board; corners of a zone | 1,000 / 4,000 / 100; 64 |
| Seats | 12 |
| Setup entries / items a setup places | 2,000 / 3,000 |
| Items on a table | 5,000 |
| Board drawn by all boards on the table together: 1 for each board, plus 1 for each of its grid cells, marks, spaces, zones and links | 20,000 (a setup over it is refused: `lays out more board than a table draws`) |
| Cards in a deck / in a pile; cards and pieces in a hand; pieces in a bag | 5,000 / 5,000; 1,000; 1,000 |
| Images in a box; one image after the app has redrawn it | 2,000; 2 MB |
| Rules script | 200,000 characters |
| The whole box, images included | 48 MB of images, 64 MB as a `.zip` |

## 12. A box that uses every kind of field

This box is valid; the test lays it out. It is a catalogue, not a game.

```json box=reference
{
  "name": "Reference",
  "players": [2, 4],
  "table": { "shape": "rect", "w": 1200, "h": 1000, "felt": "#1f4d3a" },
  "seats": [
    { "id": "red", "name": "Red", "color": "#c0392b", "edge": "bottom" },
    { "id": "blue", "name": "Blue", "color": "#2563eb", "edge": "top" }
  ],
  "backs": [
    { "id": "tileback", "color": "#334155", "label": "?" }
  ],
  "pieces": [
    { "id": "board", "name": "Board", "kind": "board", "w": 560, "h": 640, "primary": true,
      "faces": [{ "color": "#e7d3a8" }],
      "grid": { "type": "square", "cols": 5, "rows": 5, "cell": 100, "x": 30, "y": 30, "labels": "chess", "draw": "checker",
                "colors": ["#f1e3c0", "#b98b52"], "fills": { "c3": "#93c5fd" }, "marks": ["a1", "e5"] },
      "spaces": [
        { "id": "jail", "x": 80, "y": 590, "r": 36, "mark": "ring", "label": "Jail" },
        { "id": "bank", "x": 480, "y": 590, "r": 36, "mark": "rect", "w": 120, "h": 60, "color": "#fde68a" }
      ],
      "links": [["jail", "bank"]],
      "zones": [
        { "id": "rack", "poly": [[180, 560], [380, 560], [380, 630], [180, 630]], "owner": "seat:red", "private": "reveal", "label": "Rack" }
      ] },
    { "id": "pawn", "name": "Pawn", "kind": "token", "shape": "pawn", "w": 56, "h": 72,
      "faces": [{ "color": "#c0392b" }, { "color": "#2563eb", "name": "blue pawn" }] },
    { "id": "coin", "kind": "token", "faces": [{ "color": "#fbbf24", "label": "1" }] },
    { "id": "tile", "name": "Tile", "kind": "tile", "w": 64, "h": 64, "back": "tileback", "rotStep": 0, "hand": true, "stack": "pile",
      "faces": [{ "label": "A", "text": "worth 1" }, { "label": "B" }, { "pips": [3, 4] }] },
    { "id": "d6", "name": "Die", "kind": "die" }
  ],
  "decks": [
    { "name": "Events", "back": "#7c3aed", "cards": [
      { "name": "Storm", "text": "Everyone loses a coin.", "count": 2 },
      { "name": "Fair wind", "text": "Move again.", "color": "#065f46", "bg": "#d1fae5", "meta": { "move": 1 } },
      { "r": "A", "s": "♠" }
    ] }
  ],
  "setup": [
    { "piece": "board", "at": "center" },
    { "piece": "pawn", "at": "a1", "f": 0, "owner": "seat:red" },
    { "piece": "pawn", "at": { "board": "board", "at": "e5" }, "f": 1, "owner": "seat:blue" },
    { "supply": "coin", "at": "bank" },
    { "bag": [{ "t": "tile", "n": 5 }, "tile"], "at": [60, 60], "name": "Tiles" },
    { "deck": "Events", "at": [1040, 60], "shuffle": true, "name": "Events" },
    { "pile": [{ "deck": "Events", "i": 0, "up": true }], "at": [1040, 240], "name": "Discard" },
    { "piece": "d6", "at": [60, 800], "count": 2, "spread": [70, 0] },
    { "forEachSeat": [
      { "piece": "coin", "at": { "seat": [0, 110] }, "n": 5, "owner": "seat" }
    ] },
    { "hands": { "#1": [{ "deck": "Events", "i": 3 }] } }
  ],
  "meta": { "about": "every kind of field, for the reference" }
}
```

## 13. Wrong values and what the app says

Each row is `[field, value, error]`: the box above with that one field set to that value (`"<absent>"`: the field removed) is refused with exactly that text. The checker prints it after `ERROR    `; the app shows it in the 📦 dialog. Fields are written with dots: `pieces.1.w` is `w` of the second piece.

```json errors=reference
[
  ["name", "<absent>", "game.json: \"name\" is required — the game's name, at most 40 characters"],
  ["name", "", "game.json: \"name\" is required — the game's name, at most 40 characters"],
  ["name", "An unreasonably long name for a small game, really", "game.json: name is too long (max 40)"],
  ["players", [4, 2], "game.json: players must be [min, max]"],
  ["players", "2-4", "game.json: players must be a list"],
  ["lockable", "host", "game.json: lockable must be one of anyone"],
  ["table.shape", "oval", "game.json: table: shape must be one of round, rect"],
  ["table.w", "wide", "game.json: table: w must be a number"],
  ["table.felt", "green!", "game.json: table: felt is not a colour"],
  ["table", {"shape": "round", "w": 1000}, "game.json: table: w must be 1300, 1800 or 2400 for a round table"],
  ["seats.0.id", "Red Team", "game.json: seats[0]: id is not an id ([A-Za-z0-9_-], 1–24)"],
  ["seats.1.id", "red", "game.json: seats[1]: id \"red\" is used twice"],
  ["seats.0.name", "<absent>", "game.json: seats[0]: name is required"],
  ["seats.0.edge", "south", "game.json: seats[0]: edge must be one of bottom, top, left, right"],
  ["seats.0.at", [100, 100], "game.json: seats[0]: at can't go with edge (one placement per seat)"],
  ["seats.0.color", "#12", "game.json: seats[0]: color is not a colour"],
  ["backs.0.id", "<absent>", "game.json: backs[0]: \"id\" is required (a text id)"],
  ["backs.0.color", "nope!", "game.json: backs[0] («tileback»).face: color is not a colour"],
  ["backs.0.label", "much too long", "game.json: backs[0] («tileback»).face: label is too long (max 8)"],
  ["pieces.1.kind", "meeple", "game.json: pieces[1] («pawn»): kind must be one of token, tile, die, board"],
  ["pieces.1.id", "my pawn", "game.json: pieces: \"my pawn\" is not an id ([A-Za-z0-9_-], 1–32)"],
  ["pieces.2.id", "pawn", "game.json: pieces: two entries share an id"],
  ["pieces.1.w", "wide", "game.json: pieces[1] («pawn»): w must be a number"],
  ["pieces.1.shape", "star", "game.json: pieces[1] («pawn»): shape must be one of rect, round, disc, hex, meeple, pawn"],
  ["pieces.1.faces", [], "game.json: pieces[1] («pawn»): faces needs at least 1 entry"],
  ["pieces.1.faces.0.color", "#zzz", "game.json: pieces[1] («pawn»).faces[0]: color is not a colour"],
  ["pieces.1.faces.0.img", "pawn.png", "game.json: pieces[1].faces[0].img names \"pawn.png\", which isn't in the upload"],
  ["pieces.1.rotStep", 10, "game.json: pieces[1] («pawn»): rotStep must be one of 0, 15, 30, 45, 60, 90"],
  ["pieces.1.hand", "yes", "game.json: pieces[1] («pawn»): hand must be true or false"],
  ["pieces.1.stack", "tower", "game.json: pieces[1] («pawn»): stack must be one of pile, count, none"],
  ["pieces.1.back", "nope", "game.json: pieces[1] («pawn»): back names no back of the box"],
  ["pieces.1.back", "tileback", "game.json: pieces[3] («tile»): back \"tileback\" has w 56, this type 64 (a back and its types must match)"],
  ["pieces.3.faces.2.pips", [1, 2, 3], "game.json: pieces[3] («tile»).faces[2]: pips must be 0–9, or [a, b]"],
  ["pieces.1.img", "x.png", "game.json: pieces[1].img names \"x.png\", which isn't in the upload"],
  ["pieces.0.w", "<absent>", "game.json: pieces[0] («board»): w is required for a board"],
  ["pieces.0.primary", false, "game.json: pieces[0] («board»): primary must be true"],
  ["pieces.1.grid", {"type": "square", "cols": 3, "rows": 3, "cell": 50}, "game.json: pieces[1] («pawn»): board is only for boards"],
  ["pieces.0.grid.type", "tri", "game.json: pieces[0] («board»).grid: type must be one of square, hex"],
  ["pieces.0.grid.cols", 0, "game.json: pieces[0] («board»).grid: cols must be 1–64"],
  ["pieces.0.grid.cols", 2.5, "game.json: pieces[0] («board»).grid: cols must be a whole number"],
  ["pieces.0.grid.cell", "big", "game.json: pieces[0] («board»).grid: cell must be a number"],
  ["pieces.0.grid.snap", "corner", "game.json: pieces[0] («board»).grid: snap must be one of cell, point"],
  ["pieces.0.grid.labels", "axial", "game.json: pieces[0] («board»).grid: labels must be one of chess, go, xy"],
  ["pieces.0.grid.draw", "dots", "game.json: pieces[0] («board»).grid: draw must be one of checker, lines, cells, none"],
  ["pieces.0.grid.colors", ["#fff"], "game.json: pieces[0] («board»).grid: colors needs at least 2 entries"],
  ["pieces.0.grid.fills", {"z9": "#fff"}, "game.json: pieces[0] («board»).grid: fills has \"z9\", which is no address of this grid"],
  ["pieces.0.grid.marks", ["f6"], "game.json: pieces[0] («board»).grid: marks has \"f6\", which is no address of this grid"],
  ["pieces.0.spaces.0.id", "a1", "game.json: pieces[0] («board»).spaces[0]: id \"a1\" reads as an address of the board's grid"],
  ["pieces.0.spaces.1.id", "jail", "game.json: pieces[0] («board»).spaces[1]: id \"jail\" is used twice"],
  ["pieces.0.spaces.0.r", "<absent>", "game.json: pieces[0] («board»).spaces[0]: r is required"],
  ["pieces.0.spaces.0.mark", "star", "game.json: pieces[0] («board»).spaces[0]: mark must be one of dot, ring, tri, rect, none"],
  ["pieces.0.links.0", ["jail", "nowhere"], "game.json: pieces[0] («board»): links[0] must name two spaces of the board"],
  ["pieces.0.zones.0.poly", [[0, 0], [1, 1]], "game.json: pieces[0] («board»).zones[0]: poly needs at least 3 entries"],
  ["pieces.0.zones.0.owner", "red", "game.json: pieces[0] («board»).zones[0]: owner must be \"board\" or \"seat:<id>\""],
  ["pieces.0.zones.0.private", "yes", "game.json: pieces[0] («board»).zones[0]: private must be one of reveal, keep"],
  ["decks.0.cards", [], "game.json: decks[0] («Events»): a deck needs a non-empty \"cards\" list"],
  ["decks.0.cards.0", {"count": 2}, "game.json: decks[0] («Events»): cards[0] needs a \"file\", a \"name\" or a \"text\""],
  ["decks.0.cards.0.file", "storm.png", "game.json: decks[0].cards[0].file names \"storm.png\", which isn't in the upload"],
  ["decks", "Events", "game.json: decks must be a list of at most 50 decks"],
  ["setup.1", {"at": "a1"}, "game.json: setup[1] needs exactly one of piece, supply, bag, deck, pile, card, hands, forEachSeat, group"],
  ["setup.1.piece", "knight", "game.json: setup[1]: piece names no type of the box (\"knight\")"],
  ["setup.1.at", "z9", "game.json: setup[1]: at must be [x, y], \"center\", \"seat\", {seat: [dx, dy]}, an address on a board of the box or {board, at}"],
  ["setup.1.at", "seat", "game.json: setup[1]: at can only be a seat inside forEachSeat"],
  ["setup.1.at", [1], "game.json: setup[1]: at must be [x, y]"],
  ["setup.1.f", 2, "game.json: setup[1]: f must be 0–1"],
  ["setup.1.up", false, "game.json: setup[1]: up can't be false: \"pawn\" has no back"],
  ["setup.1.owner", "red", "game.json: setup[1]: owner must be \"seat:<a seat of the box>\", \"#k\" (the k-th seated player) (\"seat\" only inside forEachSeat)"],
  ["setup.1.count", 500, "game.json: setup[1]: count must be 1–200"],
  ["setup.1.rot", "90", "game.json: setup[1]: rot must be a number"],
  ["setup.1.free", true, "game.json: setup[1]: free must be true, with \"at\" as [x, y]"],
  ["setup.1.vis", ["seat:red"], "game.json: setup[1]: vis is only for a piece entry with up: false"],
  ["setup.1.id", "pawn1", "game.json: setup[1]: id must be an item id (8 hex digits)"],
  ["setup.2.at", {"board": "pawn", "at": "a1"}, "game.json: setup[2].at: board names no board of the box with spots (\"pawn\")"],
  ["setup.0.off", [1, 1], "game.json: setup[0]: off is only for a piece whose \"at\" is an address"],
  ["setup.4.bag", ["nope"], "game.json: setup[4].bag[0]: t names no type of the box (\"nope\")"],
  ["setup.5.deck", "Nope", "game.json: setup[5]: deck names no deck of the box (\"Nope\")"],
  ["setup.6.pile", [{"deck": "Events", "i": 0}, {"piece": "tile"}], "game.json: setup[6]: pile mixes cards and pieces"],
  ["setup.6.pile", [{"piece": "pawn"}], "game.json: setup[6]: pile holds pieces that don't stack together (\"Pawn\": a pile takes types that stack as a pile, of one size)"],
  ["setup.8.forEachSeat.0.owner", "seat:green", "game.json: setup[8].forEachSeat[0]: owner must be \"seat:<a seat of the box>\", \"#k\" (the k-th seated player) or \"seat\""],
  ["setup.9.hands", {"green": [{"deck": "Events", "i": 0}]}, "game.json: setup[9]: hands names no seat: \"green\" (a seat of the box, or #k)"],
  ["setup.9.hands", {"#1": [{"piece": "pawn"}]}, "game.json: setup[9].hands.#1[0]: piece \"pawn\" can't be held in a hand"],
  ["rules", "", "game.json: rules must be the rules script's text (at most 200,000 characters)"],
  ["rulesState", {"score": 1}, "game.json: rulesState must be {data, public, asks, secret}, each an object (not \"score\")"]
]
```
