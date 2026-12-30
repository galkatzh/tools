# Pitfalls

The ways a game that passes a first look still fails at a real table. Each entry says what goes wrong, why, and what to do. Read this before you write the rules, and again before you say the game is done.

1. [Leaking hidden information](#1-leaking-hidden-information)
2. [It breaks on a phone](#2-it-breaks-on-a-phone)
3. [It breaks on a reload or a change of host](#3-it-breaks-on-a-reload-or-a-change-of-host)
4. [The script is stopped, or actions are dropped](#4-the-script-is-stopped-or-actions-are-dropped)
5. [Ids that are not what you think](#5-ids-that-are-not-what-you-think)
6. [Rules that are too loose or too tight](#6-rules-that-are-too-loose-or-too-tight)
7. [Layout traps in game.json](#7-layout-traps-in-gamejson)

## 1. Leaking hidden information

The app keeps hidden things from the browsers that must not have them: another player's hand, a face-down card, a piece hidden from you, a bag's contents, `t.data`. Your script sees all of it — and can give it away.

| Leak | Why | Do instead |
|---|---|---|
| A refusal reason that tells a secret: `'You cannot play that: Bob holds the ace'` | Reasons are shown to the player **and logged for everyone** (`blocked Ann: …`). | Reasons state the rule, never a hidden fact. |
| `t.say` or `t.announce` with a hidden value | The log and banners are public. | `t.tell(p, …)` or `t.secret[p]` for one player; say *that* something happened, not *what* (`'Ann has chosen'`). |
| A hidden value in `t.public`, in a badge, or in the label of a button for all | `t.public` goes to every browser, whatever the app displays; so does a button without `pid`. | Keep it in `t.data`. Put only what all may know in `t.public`. For one player's eyes: `t.secret[p]`, `t.tell(p, …)`, or a button with that player's `pid`, which only that browser gets. |
| Rolling, then hiding | A die rolled in the open was seen, and logged with its value. | `t.hide(id, [p])` first, then `t.roll(id)`. The log then says `rolled a hidden die`. |
| Revealing by the order of things | Dealing "the three aces, then the rest", or sorting a hidden hand, tells positions. | `t.shuffle` before dealing; do not reorder hidden piles by value. |
| A different reaction to a secret | Refusing instantly in one case and asking a question in the other tells the cases apart. | Make the visible steps the same on both paths. |
| A player changes seats to see another's | Pieces, private areas and hidden faces owned by `'seat:<id>'` belong to whoever sits there. A player can stand up and another sit down in mid-game, and strict rules do not stop it. | `validate`: refuse `a.t === 'seat'` while that player's seat or the wanted one still holds secrets (the [Liar's Dice example](examples/liars-dice/rules.js)). Or keep secrets by player id. |
| A piece that cannot hide | A type without a `back` cannot be face down, cannot enter a private zone, and `t.hide` throws for it. | Give every type that is ever hidden a `back`. |
| Hidden pieces that look different from behind | Types that share a `back` must have one size and shape — the validator insists — but two *different* backs tell the types apart. | One back for everything that must be indistinguishable. |
| `peek` under loose rules | Any player may peek at a hidden piece or a pile's top; the log records it, but the peeker has seen it. | `strict: true` (then `peek` is refused unless you allow it). |

Test it: in a scenario, `view('Bob')` is exactly what Bob's browser holds. Assert that a hidden item has no `f` there, and that no log line of the step contains the value:

```json fragment
{ "as": "Ann", "press": "Roll under my cup",
  "expect": ["!('f' in view('Bob').items[id({ kind: 'die' })])", "!last.lines.some((l) => /[1-6]/.test(l))"] }
```

## 2. It breaks on a phone

A phone shows the whole table across about 375 points. A piece `w` units wide is `375 × w / table width` points wide. A finger needs about 44.

| Trap | Numbers | Do instead |
|---|---|---|
| Pieces too small to hit | 60 units on the default 1300 table: 17 points. | Smallest table that fits (a rect table can be 800 × 600), pieces of 100 units and more. On a 1000-unit table, 120 units is 45 points. |
| Board cells too small | A 19 × 19 board on a 1300 table: cells of 16 points. | Fewer cells, or accept that players will zoom (they can pinch). Never under 8 × 8 cells without thought. |
| Pieces under the seat labels | Each seat's name sits on the middle of its edge and covers what is beneath. | Keep the outer 100 units at the middle of each occupied edge free. Put supplies and racks 150 units and more from the edge. |
| Pieces under the rules' buttons | On a phone the buttons float above the player's own seat label in a strip about 42 points high whose lower edge is about 36 points above the table's: from 200 to 90 units from that edge on a 1000-unit-wide table, 245 to 105 on a 1300 one. Two short buttons are half the width. A question's panel opens below the table and pushes it up. | Keep that strip free of things the player must touch or see, or keep to two short buttons. |
| A private zone's label on top of pieces | The label (`🔒 rack · yours`) is drawn outside the zone, on the side toward the table's middle, about 26 units tall and taller on a phone. | Leave 60 free units there; keep the zone's `label` to one short word. |
| Long texts | Button labels are cut at 30 characters, badges are appended to the seat label, a question's prompt wraps. | Buttons and badges under 20 characters, prompts under 80. |
| Double-click actions | Drawing from a pile, rolling a die and taking from a supply are a double-click with a mouse. A phone has none: a tap opens a bar with those buttons. | Fine without rules. With `strict` rules give players a rules button for each such action, or handle the bar's actions (`draw`, `roll`, `take`). |
| The bar offers what the rules refuse | Under `strict` rules a tap still opens the bar, and its buttons are refused when pressed. | Add an `onSelect` hook (even one that only hints): then a tap only selects. |
| Each player's view is turned | Everyone sees their own seat at the bottom. | Put each player's own material in front of their seat (`forEachSeat`, `{ "seat": [dx, dy] }`); give pieces whose label must stay readable `"upright": true`. |

Play it on the phone profile and look at the screenshot ([checking.md, steps C and D](checking.md#c-play-it-in-the-real-app)). All of the above were found that way.

## 3. It breaks on a reload or a change of host

The host's tab can reload at any moment; the app restores the table and the script's saved state and evaluates the script again.

| Trap | Why | Do instead |
|---|---|---|
| State in script variables (`let turn = 0` at the top of the file) | Variables are gone after a reload. | Everything in `t.data`. Constants and helper functions at the top are fine. |
| `setup` that always deals | `setup` runs again whenever the rules are enabled again without a reset — after a script error, or when an exported game is loaded — with `t.data` as it was. | `if (!t.data.started) { …; t.data.started = true; }` |
| Non-JSON in `t.data` (`new Set()`, `new Map()`, a function, `undefined`, a `Date`) | The hook fails: `t.data.f is a function, not JSON`. | Lists and plain objects. A set of ids: `{ [id]: true }` or a list. |
| State keyed by player id in a seated game | A player who rejoins from another browser has a new id; a seat can change hands. | Key by `seatId`; look the player up when needed. Without named seats there is nothing else to key by: say in your note that a player who comes back from another browser starts anew. |
| A remembered item id that has gone | A pile vanishes when it empties; a counted stack merges into another; a rematch that lays the box out again makes new ids. | Look items up by name, type, owner or address each time (`t.find`). If you keep an id, test `t.item(id)` before using it. |
| A turn that waits for someone who left | An offline player cannot act. | `onLeave`: pass the turn, or show a button that lets the others pass it. `t.nextSeat` skips offline players. |
| A question to someone who left | The question waits for ever. | `onLeave`: `t.cancelAsk(p)` and choose a default, or wait knowingly. |
| Timers made of `Date.now()` | Hooks may run later than you think, and the clock is the host's. | `t.schedule(seconds, tag)` and `onTimer`; timers survive a reload. |

Test it: put `{ "reload": true, "expect": "…" }` in the middle of the scenario, once during a turn and once while a question waits ([checking.md](checking.md#b-play-it-without-a-browser)).

There is no change of host inside a room. The table lives in the host's browser: when the host closes the tab, everyone else sees "The host left" and the game waits until the host opens the page again, where it goes on from its save. To move a game to another person, the host uses **Export this table** in the 📦 dialog; the file holds the table and the script's state, and whoever loads it becomes the host of a new room. The rules start there through `setup`, with `t.data` as it was — the second row of the table above.

## 4. The script is stopped, or actions are dropped

| Trap | Why | Do instead |
|---|---|---|
| A slow hook | One run of a hook may take 4 seconds on the host's device — a phone is several times slower than your machine. Then the rules are switched off for the room. | Keep each hook under about 100 ms on your machine. The checker prints `! … took N ms` for a slow step. |
| Scanning the table on every drag | `validate` runs for every action of every player. `t.items()` copies every item. | `a.from`, `a.to`, `t.at(a)`, `t.find({ at })`, `t.find({ type, owner })`. |
| Deep search (a game-tree, all legal moves of all pieces) in `validate` | Seconds on a phone. | Check the one move in front of you. Compute "has any move" only at the end of a turn. |
| An endless loop | `while (pile.cards.length)` over a *copy* never ends: what `t` returns does not change when the table does. | Read again inside the loop (`while (t.hand(p).length)`), or loop a fixed number of times. |
| A hook that throws | Everything the hook did is undone and the rules are switched off. | Guard what may be missing: `t.find(…)[0]?.id`, `a.to &&`, `t.item(id)?.owner`. Test wrong moves in the scenario, not only right ones. |
| An `async` hook, a promise | The rules are switched off. | Plain functions. |
| Too many notices | A player gets at most 10 `t.tell` notices at once, then 5 a second; more are dropped. | One notice per action. Put standing information in a badge or in `t.secret`. |
| A noisy log | Every `t.move`, `t.deal` and `t.roll` writes a line: dealing five cards to four players is twenty lines. Removing, turning, hiding or revealing many pieces folds into one line only when the calls follow each other, or are one call with a list. | Pass lists (`t.remove(ids)`, `t.setFace(ids, f)`), do like things together (hide all, then roll all), and end with one `t.say` that tells the players what happens next. |
| Players' actions dropped | A player may send a burst of 40 actions, then 20 a second. | Nothing to do for normal play. Do not design a game that needs faster input. |

## 5. Ids that are not what you think

- **Item ids, deck ids and box ids are made up at run time** (8 hex digits) and differ in every room. A script that contains one is wrong.
- **A type's full name is `<box id>/<type id>`**, and the box id is one of those. `t.find({ type: 'pawn' })` accepts the bare type id. For `t.spawn`, `t.newBag` and `t.newPile` take the full name from an item that exists (`t.find({ type: 'pawn' })[0].t`) or build it: `t.boxes().find((b) => b.name === 'My game').id + '/pawn'`.
- **A card is `{ d, i }`**: the deck's id and the card's index. Keep the index and the deck's *name*; get the deck id from a card on the table or from `t.box(boxId).decks[name]`.
- **A piece's type id is your own** (`"id": "pawn"` in `game.json`), stable, and safe to write in the script. So are seat ids, space ids, zone ids, pile names and bag names. Name every pile and bag in `setup` so the script can find it.
- **An item's id changes when the item is made anew**: a card that goes into a hand and comes back, a piece taken from a supply, a pile rebuilt with `t.newPile`. An id is good for the length of one hook; across hooks, look it up.
- **Player ids** are stable for one browser, not for one person.

## 6. Rules that are too loose or too tight

| Trap | Do instead |
|---|---|
| Without `strict`, players can do everything you did not forbid: flip a card, peek, shuffle the deck, delete a piece. | `strict: true` for any game with real rules, and `allow` or `handle` for each move. |
| `validate` that refuses every action when it is not your turn also refuses taking a seat, and under loose rules locks and claims. | Look at `a.t` first: `if (a.t !== 'move') return;` |
| Forgetting that `validate` runs before the engine's own checks. `a.to` may be missing (dropped off the board), the piece may be someone else's (the engine refuses that afterwards). | Guard: `if (!a.from || !a.to) return 'Stay on the board';` Do not count a move in `validate`: count it in `onAction`, which runs only when it happened. |
| Changing the table in `validate`. | `validate` answers yes or no. Do work in `handle` (and return `true`) or in `onAction`. |
| A drag that must land elsewhere than where it was dropped (a card on the discard pile). | `handle`: do it with `t` and return `true`. |
| Tokens that merge: two equal tokens dropped on each other become one piece with ×2. | `"stack": "none"` on types that must stay single (chess men, pawns). |
| No way out at the end: the game is over and nothing can be done. | A "New game" button, shown when the game is over. |
| No explanation of how to play. | Say it where players look: a first `t.say` line in `setup`, clear refusal reasons, a turn marker (`t.public.turn`), badges. |

## 7. Layout traps in game.json

- **`[x, y]` is the top-left corner**, not the centre. To centre a 300-unit board on a 900 table: `[300, …]`, or simply `"center"`.
- **A board must be placed before the entries that use its addresses.**
- **Chess-style rows count from the bottom** (`a1` is bottom-left); `xy` addresses count from the top-left, from 0.
- **A `deck` entry places every card of the deck.** A `pile`, `card` or `hands` entry places the cards it names *as well*: naming a card twice makes two of it. To split a deck by hand, list every card once in `pile` and `hands` entries and use no `deck` entry — or let the rules deal.
- **`forEachSeat` with named seats lays out for every seat, taken or not.** With four seats and two players, two sets lie in front of empty seats. Remove them in the rules' `setup` (the Liar's Dice example does), or use no named seats.
- **Named seats fill in list order.** With seats listed south, west, north, east, the second player to join a set-up table sits to the left of the first, not opposite. List them in the order they should fill: south, north, west, east. (Players already present at the set-up get the seats of the list clockwise from the bottom, by where they sat: [game-json.md, 5](game-json.md#5-seats).)
- **Edge labels of a board need a margin**: 12 units and more left of and below the grid, or they are drawn inside the cells.
- **A round table has no `felt`** (it is always drawn green), and a board is drawn square-cornered whatever its `shape`.
- **A field the app does not know is ignored silently.** `"colour"`, `"lable"`, `"faces"` on a deck card: nothing happens. Only the checker tells you (`warning … is not a field the app knows`).
- **`players` is not enforced.** A fifth player in a four-player game gets no seat when the seats are named, and a seat when they are not. Make the rules cope ([recipes.md, 12](recipes.md#12-a-game-for-any-number-of-players)).
