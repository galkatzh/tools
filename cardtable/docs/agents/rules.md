# rules.js — the complete reference

A rules script is one JavaScript file that makes the table follow a game: it deals, refuses illegal moves, counts the score, asks players questions. This page lists everything a script can define and everything it can call. The lists were read off `cardtable/core.js` and `cardtable/rules-worker.js`; the test `cardtable/tests/core-docs.test.mjs` fails when the engine gains a hook, an action or a method this page does not name, and it runs the script and the scenario of section 9.

Read [README.md](README.md) first. Short, tested examples of common jobs are in [recipes.md](recipes.md).

## Contents

1. [The shape of a script](#1-the-shape-of-a-script)
2. [Where and when it runs](#2-where-and-when-it-runs)
3. [Hooks](#3-hooks)
4. [Actions: what `handle`, `validate` and `onAction` receive](#4-actions)
5. [Items, players, cards: the data a script reads](#5-the-data-a-script-reads)
6. [The table object `t`](#6-the-table-object-t)
7. [State: `t.data`, `t.public`, `t.secret`](#7-state)
8. [What a script cannot do, and the limits](#8-what-a-script-cannot-do-and-the-limits)
9. [A tested tour of `t`](#9-a-tested-tour-of-t)

## 1. The shape of a script

The file's text must be one JavaScript expression whose value is an object. Its functions are the *hooks* the app calls. Write either an object in parentheses, or a function that is called at once and returns the object (so that helpers and constants have a place):

```js fragment
(() => {
  const next = (t, p) => t.nextSeat(p); // a helper

  return {
    name: 'My game',            // shown in the log and the rules dialog, at most 40 characters
    setup(t) { t.data.turn = t.players()[0].id; t.public.turn = t.data.turn; },
    validate(t, a) { if (a.p !== t.data.turn) return 'Not your turn'; },
    onAction(t, a) { t.data.turn = next(t, a.p); t.public.turn = t.data.turn; },
  };
})()
```

- No `import`, no `export`, no statement after the expression. A script that is not an object is refused: `script must evaluate to an ({...}) object`.
- Every hook is optional. Every hook gets `t`, the table object ([6](#6-the-table-object-t)), as its first argument.
- Hooks are ordinary synchronous functions. A hook that is `async`, or returns a promise, switches the rules off.
- Besides hooks the object may have three plain properties: `name` (text), `strict` (`true`) and `allow` (a list of action types): see [3.2](#32-strict-and-allow).

## 2. Where and when it runs

- **One copy runs, on the host.** The host is the player whose browser tab holds the table (the one who created the room). Guests send their actions to the host; the host's copy of the script judges them. A guest's browser never runs the script.
- **In a locked Worker.** The script runs in a separate browser thread with no page, no network, no storage and no timers ([8](#8-what-a-script-cannot-do-and-the-limits)). It sees the whole table, hidden cards included. That is why the host is asked before a box's rules are enabled: a dialog shows who added the box and offers **Enable rules** or **Set up without rules**.
- **Life cycle.**
  1. The host sets the box up: the table is cleared, `setup` of `game.json` is laid out.
  2. The host enables the rules. The script is evaluated once, then the hook `setup(t)` runs once, then `buttons(t)`.
  3. Every action of every player goes through the hooks ([3.1](#31-the-path-of-an-action)).
  4. The host presses **Reset** in the 📦 dialog: the table is laid out again, `t.data`, `t.public`, `t.secret` and the pending questions are emptied, and `setup(t)` runs again.
  5. The host reloads the tab, or closes it and comes back: the table and the script's saved state ([7](#7-state)) are restored and the script is evaluated again. `setup` does **not** run. Whatever the script kept in its own variables is gone; what it kept in `t.data` is there.
  6. The rules are enabled again without a reset — after an error switched them off, or when a game exported in mid-play is loaded: **`setup(t)` runs again, with `t.data` as it was.** So `setup` must tell a new game from a continued one. The usual way: `if (!t.data.started) { … deal …; t.data.started = true; }`.
- **A hook is all or nothing.** If a hook throws, everything that hook did is undone, the rules are switched off for the room, the log says `rules disabled — script error in onAction()` and the host sees the error's message. The checker reports the same as a failed step. Players can go on moving pieces by hand; the host can enable the rules again.
- **Each run is limited to 4 seconds** (10 seconds for the first evaluation). A hook that runs longer is stopped, and the rules are switched off. So are they when the host's tab itself died while a script ran (out of memory, say): the table reopens with the rules off and says why.

## 3. Hooks

| Hook | Called when | Return value |
|---|---|---|
| `setup(t)` | The rules are enabled: when the box is set up, after **Reset**, and when they are enabled again after being off ([2](#2-where-and-when-it-runs)). | ignored |
| `handle(t, a)` | A player's action `a` arrives, before anything else. For doing the action yourself. | `true`: "I did it" — the engine does nothing more. A non-empty text: refuse, with that reason. Anything else: go on. |
| `validate(t, a)` | After `handle` (unless it returned `true`), before the engine applies `a`. For saying no. | A non-empty text: refuse, with that reason. Anything else: allow. |
| `onAction(t, a)` | After `a` took effect, or after `handle` returned `true` (then `a.handled === true`). Also after a chat line, a button press and an answer. Never after a refused action or one that changed nothing. | ignored |
| `buttons(t)` | After `setup`, and after everything that ran a hook: an action, a player joining or leaving, a timer. | The buttons to show: a list of at most 50 `{ id, label, pid? }`, or nothing (any falsy value, so `t.data.over && [...]` works) for none. `id` at most 64 characters, `label` at most 30. With `pid` (a player id) only that player sees and may press the button. |
| `onButton(t, id, p)` | Player `p` pressed the button `id`. | ignored |
| `onAnswer(t, p, askId, value)` | Player `p` answered the question `askId` ([`t.ask`](#64-talking-to-players)). The question is already withdrawn. | ignored |
| `onSelect(t, p, itemId)` | Player `p` clicked or tapped an item they can see. At most 5 a second per player. For showing legal moves with `t.hint`. | ignored |
| `onChat(t, msg, p)` | Player `p` sent the chat line `msg`. | ignored |
| `onJoin(t, p)` | Player `p` joined the room, or came back online. | ignored |
| `onLeave(t, p)` | Player `p` went offline. | ignored |
| `onTimer(t, tag)` | A timer set with `t.schedule(seconds, tag)` is due. | ignored |

`p` is always a player id: an opaque text. Get a name with `t.players().find((x) => x.id === p).name`.

### 3.1 The path of an action

For an action a player may take on the table (the *table actions* of [4.1](#41-table-actions)):

1. `handle(t, a)`. A text refuses; `true` ends the path at step 5 with `a.handled`.
2. If the script is `strict` and `a.t` is not in `allow`: refused with `Not a move in this game`.
3. `validate(t, a)`. A text refuses.
4. The engine applies the action, with its own checks (ownership, locks, room in a hand…). If these refuse it or it changes nothing, the path ends: no further hook.
5. `onAction(t, a)`.
6. `buttons(t)`.

**A refusal** undoes whatever `handle` did, puts the piece back on the player's screen, shows the player `🚫 Not your turn`, and writes `blocked Bob: Not your turn` in the log **for everyone**. Never put hidden information in a reason. (One exception: when the action was about a piece only that player can see, nothing is logged.)

**`validate` or `handle`?** Use `validate` when the engine's own effect is what you want and you only need to say no. Use `handle` when the legal move must do something else than the drag did: a card played from the hand that must land on the discard pile whatever spot the player dropped it on; a click on a pile that must draw two cards. In `handle`, do the move with `t` and return `true`.

### 3.2 `strict` and `allow`

By default every table action is allowed unless a hook refuses it: players can still flip, rotate, shuffle or delete things your `validate` did not think of. With `strict: true` it is the other way round: every table action is refused with `Not a move in this game` unless

- `handle` returned `true` for it, or
- its type is listed in `allow`, for example `allow: ['move', 'take']` (and `validate` does not refuse it).

Use `strict` for any game with real rules. Without `allow`, `handle` is the only way in. Strict rules do not stop chat, button presses, answers, sitting down, or the host's own table controls.

On a touch screen a tap on a piece opens a bar of buttons (Flip, Draw…). Under strict rules these buttons still appear and are refused when pressed — unless the script has an `onSelect` hook: then a tap only selects.

## 4. Actions

An action is a small object: `a.t` is its type, the other fields depend on the type. The hooks get a frozen copy with `a.p`, the id of the player who acts, added.

### 4.1 Table actions

These are the 27 actions `handle` and `validate` can refuse, and `strict` refuses unless allowed (all but `seat`). `x`, `y` are the top-left corner of where the item is dropped, in table units.

| `a.t` | The player… | Fields besides `t` and `p` |
|---|---|---|
| `move` | drags an item to another place. | `id`, `x`, `y`; for a piece on a board: `from` (the address it left) and `to` (the address it will snap to), each only when there is one. |
| `take` | takes a piece out of a supply. | `id` (the supply), `x`, `y`, `to` (the address it will land on, if any); `hand: true` when it goes to the player's hand instead. |
| `pull` | pulls a random piece out of a bag. | `id` (the bag), `x`, `y`, `to`, `hand` as for `take`; `pick` (the index of the piece the bag will give — do not show it to anyone). |
| `play` | plays an entry of their hand onto the table. | `idx` (its place in the hand, from 0), `x`, `y`, `up`, `rot`; a card: `d`, `i`; a piece: `type`, `f`, and `to` when it lands on a board spot. |
| `handPile` | puts an entry of their hand on a pile. | `idx`, `d`, `i` (or `type`, `f`), `pile` (the pile's id). |
| `draw` | draws the top of a pile into their hand. | `id` (the pile). |
| `deal` | deals the top of a pile onto the table. | `id`, `x`, `y`, `up`, `rot`. |
| `toHand` | takes a card or piece from the table into their hand. | `id`. |
| `toPile` | drops a card on a pile. | `id`, `pile`. |
| `stack` | drops a card on another card: the two become a pile. | `id`, `onto`. |
| `merge` | drops a pile on a pile. | `id`, `pile`. |
| `shuffle` | shuffles a pile. | `id`. |
| `flip` | turns a card, a pile or a piece over (or to its next face). | `id`. |
| `rot` | turns an item. | `id`, `rot` (degrees). |
| `roll` | rolls dice. | `ids` (a list). |
| `face` | sets a piece to a chosen face. | `id`, `f`. |
| `peek` | looks at a hidden card or piece (the log says so). | `id`. |
| `hide` | turns pieces face down so that only they see them. | `ids`. |
| `split` | takes some pieces off a counted stack. | `id`, `n`, `x`, `y`, `from`, `to`; or `onto` (another stack). |
| `join` | drops a counted stack on another of the same kind. | `id`, `onto`. |
| `toBag` | puts a piece into a bag. | `id`, `bag`. |
| `del` | removes an item from the table. | `id`. |
| `lock` | locks or unlocks an item. | `id`, `on`. |
| `owner` | claims or releases an item. | `id`, `to` (a player id, `"seat:<id>"`, or absent: nobody). |
| `seat` | takes a seat, sits down or stands up to watch. | `id` (a seat), or `watch: true`, or `sit: true`. The host may also move another player: `a.p` is then still the host. |
| `addDeck` | adds a deck of cards to the room. | `deck`. |
| `addBox` | adds a game box to the room. | `box`. |

When a player acts on several selected items at once, the app sends a `group`: the hooks see it as one separate action per item — `move`, `rot`, `flip`, `roll`, `lock`, `del`, `toBag` or `hide` — each through the whole path of [3.1](#31-the-path-of-an-action).

`from` and `to` are what makes board games short to write: `validate(t, a)` for a `move` reads `a.from`, `a.to` and `t.at(a.to)`, and never needs coordinates.

### 4.2 Actions that only reach `onAction`

| `a.t` | When | Fields |
|---|---|---|
| `chat` | after `onChat` | `msg` |
| `rulesBtn` | after `onButton` | `id` |
| `answer` | after `onAnswer` | `id` (the question's), `v` (what the player's screen sent: an option's index, an item id, an address, a number) |

### 4.3 Actions a script never sees

`select` arrives as `onSelect`. `drag` (a piece on its way under a finger), `name` (a player renames themselves), `hello`, `snap` and `need` (a browser joining and fetching the table and its images) are the app's own. `setup`, `reset`, `clear`, `loadBox`, `setRules`, `table`, `size` and `endSeats` are the host's controls (set a box up, reset it, clear the table, load a saved game, switch rules on or off, change the table, end the named seats): rules cannot refuse them. The engine's own jobs — a player joining (`_join`) or leaving (`_leave`), a timer coming due (`_tick`), a new name (`_name`), the rules being switched off (`_rulesOff`) — reach a script only as the hooks `onJoin`, `onLeave` and `onTimer`, if at all.

## 5. The data a script reads

Everything `t` returns is a copy: changing it changes nothing on the table.

**An item** (from `t.item`, `t.items`, `t.find`, `t.at`, `t.piles`) has `id`, `k` (its kind), `x`, `y` (top-left corner), `z` (stacking order: higher is on top), `rot` (degrees), and by kind:

| `k` | Kind | Further fields |
|---|---|---|
| `"c"` | a single card on the table | `d` (deck id), `i` (index in the deck), `up` (true: face up) |
| `"p"` | a pile | `cards`: bottom to top, each `{ d, i, up }` or, in a pile of pieces, `{ t, f, up }`; `name` |
| `"g"` | a piece (token, tile, die, board) | `t` (its type: `"<box id>/<type id>"`), `f` (the face it shows, from 0), `n` (its count, when more than 1), `up: false` (when it lies face down), `at` (its address, when it sits on a board spot), `vis` (who sees it while hidden) |
| `"s"` | a supply | `t`, `f` |
| `"b"` | a bag | `of`: its pieces, each `{ t, f }`; `name` |

Any item may also have `owner` (a player id or `"seat:<id>"`) and `lock: true`.

**Ids.** An item's `id`, a deck's id and a box's id are 8 hex digits made up when the item is placed or the box is added. They differ from room to room and from one set-up to the next. Never write one into a script. Find things by what they are: `t.find({ type: 'pawn', owner: p })`, `t.find({ kind: 'pile', name: 'Stock' })[0]`, `t.at('e4')`. A type is written `"<box id>/<type id>"`; `t.find` also accepts the bare type id (`'pawn'`). To make a new piece, take the full type from one that exists: `t.spawn(t.find({ type: 'pawn' })[0].t, …)`, or build it from the box: `t.boxes().find((b) => b.name === 'My game').id + '/pawn'`.

**A player** (from `t.players()`): `{ id, name, seat, seatId?, online, handCount, host }`. `seat` is the player's place as an angle (90 is the bottom of the table); `seatId` is the named seat's id when the box has `seats`; `host` is true for the host. The list holds the seated players, clockwise starting from the bottom of the table; `t.players({ all: true })` adds the watchers, with `seat: null`, at the end.

**A hand** (from `t.hand(p)`): a list of `{ d, i }` (a card) or `{ t, f }` (a piece), in the order the player holds them.

**A card's identity** comes from `t.card({ d, i })`: `{ name, rank, suit, text, meta, deck }` — `rank` and `suit` for a standard card (`"Q"`, `"♥"`), `meta` what `game.json` gave the card, `deck` the deck's name. `t.cardName({ d, i })` is just the name (`"Q♥"`, `"Storm"`).

## 6. The table object `t`

Conventions for this section:

- A method that changes the table returns a value that tells whether it did. Unless said otherwise: `true` (or the new item's id) when it did, `false` when it could not (the item is gone, the hand is full, the table is full). Wrong arguments throw a `TypeError` whose message starts with the method's name; an exception a hook does not catch switches the rules off, so the message reaches you in the checker.
- `id` is an item id, `p` a player id, `a` an address ([game-json.md, section 7](game-json.md#7-addresses)). A method that takes an address throws on one no board has.
- What the rules do is written in the log as "Rules …" lines (`Rules moved Pawn a1 → b2`). A line with the same text as the line before it is written once. Within one action, four or more lines in a row of one kind — pieces made, removed, turned to another face, locked, hidden, revealed, a count or an owner changed — become one line that names the first eight (`Rules removed 5 pieces: d4, e4, …`), and a call with a list of ids is one line from two ids on. Moves and deals are a line each.
- *Cost*: all reads are cheap except `t.items()`, which copies the whole table. On a table of thousands of pieces use `t.find`, `t.at` and `t.item`.

### 6.1 Reading

| Call | Returns |
|---|---|
| `t.players(o?)` | The seated players ([5](#5-the-data-a-script-reads)); `{ all: true }` adds watchers. |
| `t.hand(p)` | Player `p`'s hand. The script sees every hand. |
| `t.item(id)` | The item, or `null`. |
| `t.items()` | Every item on the table. |
| `t.find(q)` | The items that match every filter of `q`: `kind` (`'card'`, `'pile'`, `'piece'`, `'supply'`, `'bag'`, or a piece kind `'token'`, `'tile'`, `'die'`, `'board'`), `type` (`'box/type'` or a bare type id), `name` (a pile's or a bag's, any case), `up` (true/false), `owner` (a player id — which also matches that player's seat — or `'seat:<id>'`), `at` (an address), `zone` (a zone's id). An unknown filter throws. The order of the list is not defined: it changes as pieces move and is different after a reload. Sort by what you mean (`x`, `y`, `z`, `at`) before taking "the first". |
| `t.piles()` | Every pile. |
| `t.type(ref)` | The piece type of `ref` (a type text, or an item): `{ kind, name, w, h, shape, faces, back?, rotStep, hand, stack, meta?, box }`, or `null`. |
| `t.card(ref)`, `t.cardName(ref)` | A card's identity and name ([5](#5-the-data-a-script-reads)); `ref` is `{ d, i }`. |
| `t.boxes()` | The boxes in the room: `[{ id, name, src, builtin, types }]`. |
| `t.box(id)` | One box as every player has it: `{ name, types, backs, decks, table, seats, players, meta, … }`, or `null`. `decks` maps each deck's name to its deck id. |
| `t.geom()` | The table: `{ shape, w, h, size, cx, cy, r }` — `cx`, `cy` its centre, `r` how far from the centre pieces can lie. |
| `t.hostId` | The host's player id (a property). |
| `t.canSee(p, id)` | Whether player `p` sees what the item is: a face-up card or piece, a hidden piece shown to `p`, a pile by its top card. A bag: never. |
| `t.asks(p)` | The questions waiting for player `p`. |
| `t.nextSeat(p)` | The id of the next online player after `p`, clockwise. |

### 6.2 Boards and addresses

| Call | Returns |
|---|---|
| `t.where(id)` | The address the piece sits on, or `null` when it is on no spot. |
| `t.at(a)` | The pieces on address `a`, bottom to top. `[]` when it is empty. |
| `t.zones(id)` | The ids of the zones the piece lies in. |
| `t.spot(a)` | The centre of `a` on the table: `{ x, y }`. |
| `t.neighbors(a, o?)` | The addresses next to `a`: 4 on a square grid (8 with `{ diag: true }`), 6 on a hex grid, the linked spaces of a space. |
| `t.distance(a, b, o?)` | Steps from `a` to `b` on one grid: by default a diagonal step counts 1; with `{ metric: 'manhattan' }` it counts 2. Hexes: hex steps. `null` for spaces and across boards. |
| `t.line(a, b)` | The addresses strictly between `a` and `b` when they lie on one row, column or diagonal (hexes: one straight line); `null` when they do not. |
| `t.linked(a)` | The spaces joined to space `a` by `links`. |

### 6.3 Cards, piles and hands

| Call | Effect and return |
|---|---|
| `t.deal(pileId, o?)` | Deals the pile's top. `{ to: p }`: into `p`'s hand; returns `{ d, i }`. `{ x, y, up?, rot? }`: onto the table (face down unless `up`); returns `{ id, d, i }` with the new card's id. No place given: next to the pile. `false` when the pile is empty or gone. |
| `t.dealToAll(pileId, n = 1, o?)` | `n` rounds of one card to each seated player who is online (`{ onlineOnly: false }`: offline players too). |
| `t.draw(p, pileId, n = 1)` | `n` cards from the pile's top into `p`'s hand. |
| `t.playFromHand(p, idx, o?)` | Entry `idx` of `p`'s hand onto the table at `{ x, y }`, face up unless `{ up: false }`; `rot`. Returns the new item's id; `false` for an index the hand does not have. |
| `t.toHand(p, id)` | A card or holdable piece from the table into `p`'s hand. |
| `t.takeHand(p, pileId, only?)` | `p`'s whole hand onto the pile, face down. With `only`, a function, just the entries for which `only(entry)` is true. |
| `t.newPile(list, o?)` | A new pile of `list` — cards `{ d, i, up }` or pieces `{ t, f, up }`, bottom to top — at `{ x, y }`, named `{ name }`. Returns its id. This is how a script makes cards appear: any card of any deck, any number of times. |
| `t.toPile(id, pileId)` | The card `id` onto the pile. |
| `t.stack(id, ontoId)` | Two single cards become a pile where `ontoId` lay. Returns the pile's id. |
| `t.merge(fromId, toId)` | Pile `fromId` onto pile `toId`. |
| `t.shuffle(pileId)` | Shuffles the pile. |
| `t.flip(id)` | Turns a card, a pile or a piece over. A die: `false` (dice are rolled). |
| `t.newDeck(def)` | Defines a deck of text cards, `{ name, back?, cards: [{ name, text, color, bg, meta }] }`, and returns its deck id. It places nothing: follow with `t.newPile`. `back` is a colour. |
| `t.addStandardDeck(o?)` | A new standard deck of 52 cards as a face-down pile at `{ x, y }`; `{ jokers: true }` adds two jokers. Returns the pile's id. |

A pile disappears when its last card leaves: its id is then gone. Find piles by name each time, and when a pile may be empty, make a new one with `t.newPile`.

### 6.4 Talking to players

| Call | Effect |
|---|---|
| `t.say(msg)` | A line in the log, for everyone. At most 300 characters. |
| `t.announce(msg)` | A banner across every screen for a moment, and a log line (`📣 …`). At most 200 characters. |
| `t.win(winners, msg?)` | Marks the winner (a player id, or a list) with 🏆, and announces `msg` (default `Game over!`). It does not stop the game: your own state must. |
| `t.tell(p, msg)` | A notice on player `p`'s screen alone. Not logged. A player gets at most 10 at once, then 5 a second; more are dropped. Throws when `p` is no player at the table. |
| `t.ask(p, spec)` | Puts a question to player `p` alone: see below. |
| `t.cancelAsk(p, id?)` | Withdraws `p`'s question `id`, or all of `p`'s. Returns whether there was one. |
| `t.hint(p, h)` | Highlights for player `p` alone: `{ items: [ids], spaces: [addresses] }`, at most 500 in all; `null` clears. Cleared by itself when `p` next acts. Call it from `onSelect` to show where the selected piece may go. |
| `t.schedule(seconds, tag)` | Calls `onTimer(t, tag)` after that many seconds. The timers are kept in `t.data._timers`, so they survive a reload; do not write that field. At most 1,000 timers, a tag at most 100 characters. |

**Questions.** `t.ask(p, spec)` shows a panel on `p`'s screen; the answer arrives in `onAnswer(t, p, spec.id, value)`. Nobody else sees the question or the answer: the log only says that `p` answered. A question waits until it is answered or withdrawn, across reloads. Asking again with the same `id` replaces the question. At most 8 questions wait for one player.

| `spec` | The player… | `value` in `onAnswer` |
|---|---|---|
| `{ id, prompt, options: ['Red', 'Blue'] }` | presses one of 1–20 buttons. | the option's label |
| `{ id, prompt, options: [{ label: 'Red', value: 1 }] }` | the same. | that option's `value` (any JSON) |
| `{ id, prompt, pick: 'item', among: [ids] }` | taps one of the listed items (at most 200), which are highlighted. | the item's id |
| `{ id, prompt, pick: 'space', among: [addresses] }` | taps one of the listed spots. | the address |
| `{ id, prompt, pick: 'hand', count: 2 }` | chooses exactly `count` entries of their hand (1–20; default 1). | a list of `{ d, i }` or `{ t, f }` — the entries stay in the hand |
| `{ id, prompt, pick: 'number', min: 1, max: 10 }` | enters a whole number in the range. | the number |

`id` is 1–24 of `A–Z a–z 0–9 _ -`; `prompt` at most 200 characters; a label at most 30. The engine checks the answer against the question: a value that was not offered never reaches `onAnswer`.

### 6.5 Pieces

| Call | Effect and return |
|---|---|
| `t.move(id, a)` | Moves the item onto address `a`, centred. |
| `t.move(id, { x, y, free? })` | Moves its top-left corner to `x`, `y`; a piece snaps to a spot under it unless `free: true`. |
| `t.move(id, x, y)` | The same, without `free`. |
| `t.rot(id, degrees)` | Turns the item to that angle (a piece in steps of its `rotStep`). |
| `t.remove(id)` | Removes the item, with whatever it holds. Also takes a list of ids: one log line. |
| `t.roll(id)` | Rolls the die. Returns its new face index (from 0: a default die shows `index + 1`), or `false` when `id` is no die. |
| `t.random()` | A random number in [0, 1). Use it, not `Math.random`, for anything that decides the game. |
| `t.setFace(id, f)` | Turns the piece or supply to face `f` without rolling. Also takes a list of ids. |
| `t.setCount(id, n)` | Sets a counted stack to `n` pieces; 0 removes it. |
| `t.lock(id, on)` | Locks (`true`) or unlocks the item; `false` when it already was so. |
| `t.setOwner(id, owner)` | Gives the item to a player id, to `'seat:<id>'`, or (`null`) to nobody; `false` when it already was. |
| `t.spawn(type, o?)` | A new piece of `type` (`'box/type'`): `o` = `{ at?, f?, n?, owner?, up?, vis?, rot?, lock?, as? }`. `at`: an address, `'center'`, or `{ x, y, free? }` (the top-left corner, as for `t.move`). `as: 'supply'` makes a supply. Returns the new id, or `false` when the table is full. |
| `t.take(id, o?)` | A new piece out of supply `id`: `{ at }` onto the table, or `{ to: p }` into a hand (only a type with `"hand": true`). Returns the new id; for a hand `{ hand: true, t, f }`. |
| `t.pull(id, o?)` | A random piece out of bag `id`, as `t.take`. |
| `t.newBag(contents, o?)` | A new bag of `[{ t, f?, up?, n? }]` (at most 1,000 pieces); `o` = `{ at?, name?, owner?, hand? }`. Returns its id. |
| `t.newBox(def)` | Defines piece types from code: `def` = `{ name?, pieces, backs?, decks? }` as in `game.json`, without images. Returns the box id; the same definition again returns the same box. For scripts that come without a box. |
| `t.layout(boxId, entries?)` | Lays out setup entries (the grammar of `game.json`'s `setup`) of that box, or the box's own setup, without clearing. Returns how many items it placed. |
| `t.setTable(def)`, `t.setSeats(defs)` | Change the table (`{ shape, w, h, felt? }`) or the named seats (a list as in `game.json`, or `null` for none). Everyone is seated again. |

### 6.6 Hidden pieces

Only a piece whose type has a `back` can be hidden.

| Call | Effect and return |
|---|---|
| `t.hide(id, refs?)` | Turns the piece face down and lets only `refs` see its face: a list of at most 8 player ids and `'seat:<id>'`; none: nobody sees it. |
| `t.setVis(id, refs)` | Changes who sees a hidden piece, without turning it. |
| `t.reveal(id)` | Turns the piece face up for everyone. `true` also when it already was. |

What stays hidden from whom:

- A player's browser never receives the face of a piece hidden from them, nor a face-down card's identity, nor another player's hand (only its size), nor what a bag holds.
- A die rolled while hidden shows its result only to those who see it; the log tells of the roll without the value (`rolled a hidden die`; `rolled 5 hidden dice` for one roll of five). **Hide first, then roll.**
- A secret tied to a seat (`'seat:<id>'`, a private zone) belongs to whoever sits there. A player may stand up and another sit down at any moment, strict rules or not: refuse the `seat` action in `validate` while it matters ([the Liar's Dice example](examples/liars-dice/rules.js)).
- The script itself sees everything. Whatever it writes with `t.say`, `t.announce`, `t.public`, a button's label or a refusal's reason is public.

## 7. State

A script keeps its memory in three objects on `t`. Variables of the script itself (a `let` at the top of the file) are lost whenever the host's tab reloads: keep nothing there.

| Object | Who sees it | For |
|---|---|---|
| `t.data` | the script only | The game's state: whose turn, the phase, scores, what was bid. |
| `t.public` | every player's browser | What the screen shows. The app reads the fields below; anything else you put there is sent to everyone and ignored. |
| `t.secret` | `t.secret[p]` goes to player `p` only | A private note. `t.secret[p] = { text: 'Your role: spy' }` shows `text` on a card titled "🔒 For you" on `p`'s screen (the first 1,000 characters). `delete t.secret[p]` removes it. |

`t.public` fields the app shows:

| Field | Effect |
|---|---|
| `turn` | A player id: that player's seat is marked as the one to move. `null`: nobody. |
| `badges` | `{ playerId: text }`: text appended to each player's seat label. The place for a score. Keep it under 20 characters. |
| `winners`, `winSeq` | Written by `t.win`. Set `winners = []` for a new game. |

All three hold **JSON data only**: numbers, texts, true/false, `null`, lists and plain objects. A function, a `Map`, a `Set`, a `Date` or `undefined` inside them fails the hook (`t.data.f is a function, not JSON`). Limits: `t.data` 4,000,000 characters as JSON, `t.public` 200,000 (it is sent to every screen at every change), one player's `t.secret` entry 8,000. A `t.public` field of the wrong type is ignored, and a badge is cut at 60 characters.

All three, the pending questions and the timers are saved with the table: they survive a reload of the host's tab and a host who closes the tab and returns. Hints are not saved. The host's **Export this table** (in the 📦 dialog) writes the same state into a file; a game loaded from it elsewhere goes on from there, starting with `setup`.

Key the state by something that lasts. A player id belongs to a browser; a named seat's id (`seatId`) belongs to the game. In a game with `seats`, store `turn: 'white'` and look the player up when needed, so that a player who rejoins from another browser still plays the same side.

## 8. What a script cannot do, and the limits

The Worker a script runs in has the JavaScript language and `t`. Nothing else.

| Not available | What happens | Instead |
|---|---|---|
| `setTimeout`, `setInterval`, `queueMicrotask`, `requestAnimationFrame` | throws: `setTimeout is not available to rules scripts — use t.schedule(seconds, tag)` | `t.schedule` |
| `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `postMessage`, `indexedDB`, other Workers | the names do not exist (`ReferenceError`) | Put data in `game.json`'s `meta`. |
| `document`, `window`, `alert`, `localStorage` | throw | `t.say`, `t.tell`, `t.ask`, `t.data` |
| `import()` of anything on another server, or of another library | refused by the page's security policy (and a script has no business importing the app's own files) | Write the code in the script. |
| `async` hooks, promises that call `t` later | the rules are switched off | Do everything before the hook returns. |
| changing built-ins (`Array.prototype.x = …`) | throws: built-ins are frozen | Write a helper function. |
| `Math.random` | works, but the result is not the table's randomness | `t.random()`, `t.roll`, `t.shuffle` |

`Date.now()` works but must not decide anything: a hook may run again after a reload.

| Limit | Value |
|---|---|
| One run of a hook | 4 seconds, then the rules are switched off |
| Script text | 200,000 characters |
| `t.data` | 4,000,000 characters as JSON |
| `t.public` | 200,000 characters as JSON |
| Banners (`t.announce`) from one action | 20; further ones are log lines only |
| Log lines, banners and other effects from one action | 10,000, then the rules are switched off |
| `t.secret[p]` | 8,000 characters as JSON |
| Questions waiting for one player | 8; options 20; `among` 200; hint 500 items and spaces |
| Timers | 1,000 |
| Buttons | 50, label 30 characters |
| `t.say` / `t.announce` / a refusal's reason | 300 / 200 / 300 characters |
| A player's actions | a burst of 40, then 20 a second; beyond that they are dropped. Selections: 5 a second. |
| Items on the table | 5,000 (`t.spawn` and its like return `false`) |

Keep hooks fast. `validate` runs on every drag of every player: read `a.from`, `a.to`, `t.at`, `t.find`; do not scan `t.items()` on a large table.

## 9. A tested tour of `t`

A small box, a script that calls most of `t` when a player says `go`, and a scenario that checks what the calls returned. Run it yourself: save the three blocks as `game.json`, `rules.js` and `scenario.json` in one folder and run `node cardtable/tools/box.mjs check FOLDER`.

```json box=tour
{
  "name": "Tour",
  "table": { "shape": "rect", "w": 1200, "h": 1000 },
  "seats": [
    { "id": "red", "name": "Red", "edge": "bottom" },
    { "id": "blue", "name": "Blue", "edge": "top" }
  ],
  "backs": [{ "id": "hidden", "color": "#334155", "label": "?" }],
  "pieces": [
    { "id": "board", "kind": "board", "w": 500, "primary": true,
      "grid": { "type": "square", "cols": 5, "rows": 5, "cell": 100, "labels": "chess" } },
    { "id": "pawn", "name": "Pawn", "kind": "token", "faces": [{ "color": "#c0392b" }, { "color": "#2563eb" }] },
    { "id": "coin", "name": "Coin", "kind": "token", "faces": [{ "color": "#fbbf24", "label": "1" }] },
    { "id": "tile", "name": "Tile", "kind": "tile", "w": 64, "back": "hidden", "faces": ["A", "B"] },
    { "id": "die", "kind": "die" }
  ],
  "decks": [
    { "name": "Events", "back": "#7c3aed", "cards": [
      { "name": "Storm", "text": "Everyone loses a coin.", "count": 3 },
      { "name": "Fair wind", "text": "Move again.", "meta": { "move": 1 } },
      { "r": "Q", "s": "♥" }
    ] }
  ],
  "setup": [
    { "piece": "board", "at": "center" },
    { "piece": "pawn", "at": "a1", "owner": "seat:red" },
    { "supply": "coin", "at": [60, 440] },
    { "bag": [{ "t": "tile", "n": 4 }], "at": [60, 600], "name": "Tiles" },
    { "piece": "tile", "at": [1000, 440], "f": 1 },
    { "piece": "die", "at": [1000, 600] },
    { "deck": "Events", "at": [60, 80], "name": "Events" }
  ],
  "rules": "rules.js"
}
```

```js rules=tour
// A tour of the table object: when a player says "go", call most of `t` and keep what each call returned in t.data.r.
({
  name: 'Tour',
  setup(t) { t.data.r = {}; },
  onChat(t, msg) {
    if (msg !== 'go') return;
    const r = t.data.r, one = (q) => t.find(q)[0], [ann, bob] = t.players().map((p) => p.id);
    const events = one({ kind: 'pile', name: 'Events' }), pawn = one({ type: 'pawn' }), die = one({ kind: 'die' });
    const bag = one({ kind: 'bag' }), coins = one({ kind: 'supply' }), tile = one({ type: 'tile' });

    // cards
    r.toHand = t.deal(events.id, { to: ann });                    // {d, i}: the card dealt into Ann's hand
    r.onTable = t.deal(events.id, { x: 300, y: 80, up: true });   // {id, d, i}: the new card on the table
    r.card = t.card(r.onTable);                                   // {name, rank?, suit?, text?, meta?, deck}
    t.draw(bob, events.id, 2);
    r.hands = [t.hand(ann).length, t.hand(bob).length];
    r.played = typeof t.playFromHand(ann, 0, { x: 500, y: 80 });  // the id of the card now on the table
    r.badIndex = t.playFromHand(ann, 5);                          // false: no such entry
    r.discard = t.newPile([{ d: r.onTable.d, i: r.onTable.i, up: true }], { x: 700, y: 80, name: 'Discard' });
    r.toPile = t.toPile(r.onTable.id, r.discard);                 // true
    r.sizes = [one({ name: 'Events' }).cards.length, one({ name: 'Discard' }).cards.length];

    // pieces and the board
    r.move = t.move(pawn.id, 'b2');                               // true
    r.where = t.where(pawn.id);                                   // 'b2'
    r.at = t.at('b2').map((x) => t.type(x).name);                 // ['Pawn']
    r.empty = t.at('a1');                                         // []
    r.neighbors = t.neighbors('a1');                              // ['a2', 'b1']
    r.diagonal = t.neighbors('a1', { diag: true }).length;        // 3
    r.distance = [t.distance('a1', 'c4'), t.distance('a1', 'c4', { metric: 'manhattan' })]; // [3, 5]
    r.line = t.line('a1', 'd4');                                  // ['b2', 'c3']
    r.noLine = t.line('a1', 'b3');                                // null
    r.spot = t.spot('a1');                                        // {x, y}: the centre of a1 on the table
    r.off = (t.move(pawn.id, 60, 900), t.where(pawn.id));         // null: on no spot
    r.spawn = t.spawn(pawn.t, { at: 'e5', f: 1, owner: 'seat:blue' }); // the new piece's id
    r.owned = t.find({ type: 'pawn', owner: bob }).length;        // 1: a player id also matches that player's seat
    r.coin = t.take(coins.id, { at: 'c3' });                      // the new coin's id
    r.count = (t.setCount(r.coin, 4), t.item(r.coin).n);          // 4
    r.roll = t.roll(die.id);                                      // 0 to 5: the face index
    r.notADie = t.roll(pawn.id);                                  // false
    r.face = (t.setFace(die.id, 5), t.item(die.id).f);            // 5: the face that shows six pips
    r.lock = [t.lock(pawn.id, true), t.lock(pawn.id, true)];      // [true, false]: the second call changed nothing
    r.pulled = t.pull(bag.id, { to: bob });                       // {hand: true, t, f}
    r.left = t.item(bag.id).of.length;                            // 3

    // hidden pieces
    r.hide = t.hide(tile.id, [ann]);                              // true
    r.sees = [t.canSee(ann, tile.id), t.canSee(bob, tile.id)];    // [true, false]
    r.reveal = t.reveal(tile.id);                                 // true
    r.seesNow = t.canSee(bob, tile.id);                           // true

    // gone things
    r.remove = [t.remove(r.spawn), t.remove(r.spawn)];            // [true, false]
    r.gone = t.item(r.spawn);                                     // null
    r.next = t.nextSeat(ann) === bob;                             // true
  },
})
```

```json scenario=tour
{
  "players": ["Ann", "Bob"],
  "steps": [
    { "as": "Ann", "say": "go" },
    { "note": "cards", "expect": [
      "data.r.toHand.d === data.r.onTable.d && typeof data.r.onTable.id === 'string'",
      "data.r.card.deck === 'Events' && typeof data.r.card.name === 'string'",
      "data.r.hands.join() === '1,2' && data.r.played === 'string' && data.r.badIndex === false",
      "data.r.toPile === true && data.r.sizes.join() === '1,2'",
      "hand('Ann').length === 0 && hand('Bob').length === 3" ] },
    { "note": "pieces and the board", "expect": [
      "data.r.move === true && data.r.where === 'b2' && data.r.at.join() === 'Pawn' && data.r.empty.length === 0",
      "data.r.neighbors.join() === 'a2,b1' && data.r.diagonal === 3 && data.r.distance.join() === '3,5'",
      "data.r.line.join() === 'b2,c3' && data.r.noLine === null && data.r.off === null",
      "data.r.spot.x === 400 && data.r.spot.y === 700",
      "data.r.owned === 1 && data.r.count === 4 && data.r.roll >= 0 && data.r.roll <= 5 && data.r.notADie === false && data.r.face === 5",
      "data.r.lock.join() === 'true,false' && data.r.pulled.hand === true && data.r.left === 3" ] },
    { "note": "hidden pieces, and things that are gone", "expect": [
      "data.r.hide === true && data.r.sees.join() === 'true,false' && data.r.reveal === true && data.r.seesNow === true",
      "data.r.remove.join() === 'true,false' && data.r.gone === null && data.r.next === true" ] }
  ]
}
```
