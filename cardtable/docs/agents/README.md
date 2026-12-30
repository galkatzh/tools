# Making a game for Card Table — a guide for AI agents

You are asked to make a game for Card Table. This page is all you need to begin, and it names the page for everything else. Read it once, top to bottom, then work through [section 5](#5-your-first-game-step-by-step) with your own game.

**What you deliver:** a folder with a `game.json`, perhaps a `rules.js` and images, and one `.zip` of them that a person uploads into the app with its 📦 button. You will have checked it from the command line and played it in the real app with two automated players before you hand it over.

1. [What Card Table is](#1-what-card-table-is)
2. [What a game is made of](#2-what-a-game-is-made-of)
3. [Who runs what, and who must trust whom](#3-who-runs-what-and-who-must-trust-whom)
4. [Choosing features: from what the game needs to what you write](#4-choosing-features-from-what-the-game-needs-to-what-you-write)
5. [Your first game, step by step](#5-your-first-game-step-by-step)
6. [The order of work for any game](#6-the-order-of-work-for-any-game)
7. [The other documents](#7-the-other-documents)
8. [Before you say "done": the checklist](#8-before-you-say-done-the-checklist)
9. [What to tell the person](#9-what-to-tell-the-person)

## 1. What Card Table is

Card Table is a web page where people who are not in one room play tabletop games together. One person opens the page and is the **host**; the others open the host's invite link and are **guests**. Everybody sees the same **table** from their own side of it, with a private **hand** at the bottom of their screen. There is no server: the table lives in the host's browser, and the browsers talk to each other directly.

On the table lie **items**: cards (single or in piles), **pieces** (tokens, tiles, dice), boards, bags and supplies. Players drag them, flip them, roll them, draw and deal them. A **log** at the side says who did what, and doubles as a chat.

By itself the app is a table, not a referee. Like a real table it lets anybody do anything: move any piece, draw any card. It keeps only the physical rules: a hand is private, a face-down card is unknown until someone turns it, a piece with an owner is moved by its owner only, a locked piece stays where it is. What makes a table into a particular game is a **game box**, and that is what you write.

Words used on every page:

| Word | Meaning |
|---|---|
| table unit | The measure of all positions and sizes. The default table is round and 1300 units across; a box may ask for a rectangle of its own size. `[x, y]` counts from the table's top-left corner, as the player at the bottom edge sees it. |
| seat | A player's place at the table's edge. Every player sees their own seat at the bottom of the screen. A box may name its seats ("White", "Black"). |
| piece type, piece | A type is a description in `game.json` (`"id": "pawn"`, its size, its faces). A piece is one thing of that type on the table. |
| face, back | A piece shows one of its type's faces. A piece that lies face down shows its back and tells nobody what it is. |
| address | The name of a spot on a board: `e4` on a grid, `jail` for a named space. Pieces dropped near a spot snap onto it. |
| rules, script | `rules.js`: a small JavaScript program that watches the players' actions and may refuse them, do things itself, and ask questions. |
| hook | A function of the script that the app calls at a set moment: `setup` when the game starts, `validate` before an action happens, `onAction` after it. |
| action | One thing a player does, as the script sees it: `{ t: 'move', id, … }`, `{ t: 'draw', … }`. |

## 2. What a game is made of

A game box is a folder:

| File | Needed | Holds |
|---|---|---|
| `game.json` | yes | The table, the seats, the piece types, the decks of cards, and `setup`: the list of what lies where when the game starts. |
| images | no | Pictures for pieces, cards and boards, named by `game.json`. The app draws pieces from colours and labels, so most games need none. |
| `rules.js` | no | The rules script. Named by `"rules": "rules.js"` in `game.json`. |

A person uploads the files together, or as one `.zip`. Nothing else is in a box: no HTML, no CSS, no other code.

There is one more form, for card games that need nothing but standard playing cards: **a rules script alone**, with no box. A new table already has a standard deck of 52 cards; the host pastes the script into the 📜 dialog and presses Enable.

**What the app does with a box and no rules.** It lays the table out as `setup` says and seats the players. Then the players play as they would at a real table, and keep to the rules themselves. Boards snap pieces to their spots, piles shuffle, dice roll, bags hand out a random piece, hands and face-down things stay hidden, private areas hide what is put in them. For many games that is enough, and it is the right choice when the players know the game.

**What a script adds.** Whose turn it is, shown on the table. Refusing a move that is against the rules, with a reason. Doing the dull work: dealing, scoring, clearing captured pieces. Buttons ("Deal", "Pass", "New game"). Questions to one player ("Which suit?"). Showing the legal moves. Private notes. Deciding who won.

## 3. Who runs what, and who must trust whom

You need to know this because it decides how your game reaches the table, and what your script can do.

- **A box is data.** The app checks every field of `game.json` and refuses the box, with a message that names the field, when one is wrong. It redraws every image itself. Nothing in a box can run except `rules.js`.
- **Rules run in the host's browser only**, in a locked side thread (a Worker). A script there has the JavaScript language and the table object `t`. It has no network, no storage, no page, no timers of its own, and four seconds for the hooks of one action before it is switched off. Guests never run it: they send their actions to the host and get the result.
- **A script sees everything**: every hand, every face-down card. It could give a secret away. Therefore rules from an uploaded box never start by themselves: the host sees a **trust dialog** — "«Name» comes with rules written by its author … Enable the rules?" — and chooses *Enable rules*, *Set up without rules* or *Cancel*. Write the script so that a person who opens `rules.js` can read it: plain names, comments, no tricks.
- **Anyone at the table may upload a box**; only the host sets it up. Whoever uploaded a box knows its starting layout, so the host's table shuffles a guest's face-down piles by default.
- **The players trust the host**, as they trust whoever holds the deck at a real table: the host's browser holds all hidden information.

## 4. Choosing features: from what the game needs to what you write

Take the simplest thing that works. Every row leads to the reference that has the details: [game-json.md](game-json.md) for `game.json`, [rules.md](rules.md) for the script, [recipes.md](recipes.md) for tested patterns.

**First decide how much the app should referee.** This is the most important choice, and less is often better.

| Level | Choose it when | You write |
|---|---|---|
| 1. A box, no rules | The players know the game, or it is a "sandbox": a map and counters, a deck of prompts. Also the first step of every bigger game. | `game.json` |
| 2. Helping rules | The game has dull chores or a score, and the players can be trusted with the rest. The script deals, counts, marks the turn and refuses a few things; all else stays free. | plus `rules.js` with `setup`, `buttons`, `onAction`, perhaps a small `validate` |
| 3. Refereeing rules | Every move has a clear legality, and a wrong move would spoil the game (chess-like games, trick-taking, hidden information). | `rules.js` with `strict: true`: nothing is allowed but what the script allows |

Do **not** write rules when a rule needs judgement ("the funniest answer wins"), when the players will want house rules, or when you cannot test the script well: a script that refuses a legal move is worse than no script. Level 1 cannot break.

**Then the material.** All of this is `game.json`.

| The game needs | Use | Simplest form |
|---|---|---|
| Standard playing cards | a deck written as rank-and-suit cards, which the app draws. (A script alone, with no box, uses the deck a new table has.) | `{ "r": "Q", "s": "♥" }` |
| Its own cards | `decks`: cards with a `name` and a `text` are drawn by the app; or one image per card | `{ "name": "Storm", "text": "Skip a turn" }` |
| Cards in hand | nothing: every player has a hand. Dealing at the start is a `hands` entry in `setup`, or the rules' `t.dealToAll` | |
| Counters, coins, stones | a piece type of kind `token` with a colour; equal tokens stack and show a count | `{ "id": "coin", "kind": "token", "faces": [{ "color": "#eab308" }] }` |
| An endless stock of a piece | a `supply` entry in `setup`: every drag takes a new piece out | `{ "supply": "coin", "at": [100, 100] }` |
| Pawns, one per player | named `seats`, a `token` type per colour with `"stack": "none"`, and one `setup` entry per seat with `"owner": "seat:red"` ([a tested track](game-json.md#9-setup)). A piece does not take its owner's colour, and `forEachSeat` lays the same types for every seat | |
| Tiles to hold and lay (dominoes, letters) | kind `tile`: goes into a hand, piles up | |
| Dice | kind `die`: six pips by default; `faces` for other dice | `{ "id": "d6", "kind": "die" }` |
| Drawing at random without a deck | a `bag` entry: hides its contents, hands out a random piece | `{ "bag": [{ "t": "tile", "n": 20 }], "at": [100, 100] }` |
| A board with squares or hexes | kind `board` with a `grid` (`square` or `hex`); pieces snap to cells and the cells have addresses (`a1`) | |
| Stones on the crossings of lines | the same with `"snap": "point"` | |
| A track, a map, irregular spots | a board with `spaces`: named spots, and `links` between them for the rules | |
| Areas ("discard here", "Ann's side") | a board with `zones`: outlined areas the rules can ask about | |
| Things only one player may see | a hand, for cards and tiles. On the table: a zone with `"private"` in front of each seat (a rack, a screen), or pieces laid face down that their owner may look at (`vis`) | |
| Pieces that hide what they are | a `back` on the type, and `"up": false` in `setup` | |
| Fixed sides ("White", "Black") | `seats` with names and colours; `owner` on pieces so that only that seat moves them | |
| Any number of players | no `seats`: each player gets a seat as they join. Use `forEachSeat` and let the rules count the players | |
| A table of another size or colour | `table`: `{ "shape": "rect", "w": 900, "h": 1000 }`. Take the smallest that fits: on a phone everything shrinks with it | |

**Then the behaviour.** All of this is `rules.js`; each line names the recipe that shows it whole.

| The game needs | Use | Recipe |
|---|---|---|
| Turns | `t.data.turn` and `t.public.turn` (the app marks that player's seat); refuse others in `validate` | [1](recipes.md#1-turn-order-by-seat) |
| Refusing a wrong move, saying why | `validate(t, a)` returns the reason as text | [2](recipes.md#2-refusing-an-illegal-move-with-a-reason) |
| Allowing only the game's moves | `strict: true` with `allow: [...]`, or `handle` | [2](recipes.md#2-refusing-an-illegal-move-with-a-reason) |
| Showing where a piece may go | `onSelect` and `t.hint` | [3](recipes.md#3-showing-the-legal-moves) |
| Dealing, drawing, reshuffling | `t.dealToAll`, `t.deal`, `t.shuffle`, `t.newPile` | [4](recipes.md#4-dealing-and-drawing) |
| A score on the table | `t.public.badges` | [5](recipes.md#5-a-score-everyone-can-see) |
| Winning, and playing again | `t.win`, and a button that starts anew | [6](recipes.md#6-the-end-of-the-game-and-a-rematch) |
| Phases ("bid, then play") | `t.data.phase`, checked in `validate`; `buttons` that change with it | [7](recipes.md#7-phases) |
| A choice by one player | `t.ask` and `onAnswer` | [8](recipes.md#8-simultaneous-hidden-choices-then-a-reveal) |
| Everyone choosing in secret, then a reveal | `t.ask` to each, answers kept in `t.data` | [8](recipes.md#8-simultaneous-hidden-choices-then-a-reveal) |
| Hidden hands and racks | hands; private zones; `t.hide` | [9](recipes.md#9-hidden-hands-and-racks) |
| Dice the rules roll, in the open or under a cup | `t.roll`, `t.hide` before it | [10](recipes.md#10-dice-open-and-under-a-cup) |
| Captures | `t.remove`, or `t.move` to a prison area | [11](recipes.md#11-captures) |
| Two to many players | `t.players()`, `onJoin`, `onLeave` | [12](recipes.md#12-a-game-for-any-number-of-players) |
| Something after a delay | `t.schedule` and `onTimer` | [rules.md](rules.md#3-hooks) |
| A private note to one player | `t.tell` (a passing notice) or `t.secret` (a card that stays) | [rules.md](rules.md#7-state) |

## 5. Your first game, step by step

This section builds a whole game — three in a row, with turns, refusals, a winner and a rematch — in four steps. Do it once exactly as written; it takes a few minutes and shows you every tool. Then replace the files with your own game.

All commands are run from the root of the repository: the folder that holds `cardtable/`. You need Node (version 22 was used to test this page). The game lives in a folder `my-game/` beside `cardtable/`; put yours where you like and change the paths.

If you have no checkout of the repository, the checker still runs with six files, fetched once (steps A and B of the loop work; playing in the real app, step C, needs the checkout):

```sh
mkdir -p cardtable/tools && for f in core.js grid.js templates.js store.js boxio.js tools/box.mjs; do curl -fsS -o cardtable/$f https://tools.galk.cc/cardtable/$f; done
```

### Step 1 — `my-game/game.json`: what lies on the table

```json box=first
{
  "name": "Three in a row",
  "players": [2, 2],
  "table": { "shape": "rect", "w": 900, "h": 1000, "felt": "#1f4d3a" },
  "seats": [
    { "id": "x", "name": "Crosses", "color": "#c0392b", "edge": "bottom" },
    { "id": "o", "name": "Noughts", "color": "#2563eb", "edge": "top" }
  ],
  "pieces": [
    { "id": "board", "name": "Board", "kind": "board", "w": 540, "primary": true, "faces": [{ "color": "#f3e9d2" }],
      "grid": { "type": "square", "cols": 3, "rows": 3, "cell": 160, "x": 30, "y": 30, "labels": "chess" } },
    { "id": "cross", "name": "Cross", "kind": "token", "w": 120, "stack": "none", "faces": [{ "color": "#c0392b", "label": "X" }] },
    { "id": "nought", "name": "Nought", "kind": "token", "w": 120, "stack": "none", "faces": [{ "color": "#2563eb", "label": "O" }] }
  ],
  "setup": [
    { "piece": "board", "at": "center" },
    { "supply": "cross", "at": [390, 790], "owner": "seat:x" },
    { "supply": "nought", "at": [390, 90], "owner": "seat:o" }
  ],
  "rules": "rules.js"
}
```

Read it from the top:

- `players`: from 2 to 2. The app keeps the numbers with the box and does not enforce them; the checker seats the first number of players when a scenario names none.
- `table`: a rectangle 900 wide and 1000 high, the smallest that holds the board and one supply before each player. On a phone a small table means big pieces.
- `seats`: two named seats. The first player at the table gets the first, at the `bottom` edge; the second sits opposite. (Who gets which when players are already seated: [game-json.md, 5](game-json.md#5-seats).)
- `pieces`: three types. The board is 540 units square and carries a `grid` of 3 × 3 cells of 160 units, starting 30 units in from its corner; `"labels": "chess"` names the cells `a1` (bottom left) to `c3`. The marks are tokens 120 units wide — 50 points on a phone, enough for a finger — with a colour and a letter. `"stack": "none"` keeps two marks from merging into one piece with a count.
- `setup`: the board in the middle, and a `supply` of marks in front of each seat. `"owner": "seat:x"` means only the player in seat `x` can take from that supply — anyone else is refused, and the marks taken belong to that seat. (The checker shows the engine's words, "That belongs to Crosses". In the app a drag on another player's piece does not move it: it moves the view, with a notice "That piece is Ann's — only Ann moves or removes it".)
- `rules`: the name of the script file. Leave the line out and the box has no rules: that is the [noughts example](examples/noughts/README.md).

### Step 2 — `my-game/rules.js`: the referee

```js rules=first
// Three in a row: players take turns setting a mark from their supply on an empty square.
(() => {
  const LINES = ['a1 a2 a3', 'b1 b2 b3', 'c1 c2 c3', 'a1 b1 c1', 'a2 b2 c2', 'a3 b3 c3', 'a1 b2 c3', 'a3 b2 c1'].map((line) => line.split(' '));
  const SQUARES = [...new Set(LINES.flat())];
  const seatOf = (t, p) => t.players().find((x) => x.id === p)?.seatId;   // 'x', 'o', or undefined for a watcher
  const playerIn = (t, seat) => t.players().find((x) => x.seatId === seat);
  /** The seat whose mark stands on square `a`: 'x', 'o' or undefined. A mark belongs to the seat of the supply it came from. */
  const markAt = (t, a) => t.at(a)[0]?.owner?.slice(5);                   // 'seat:x' → 'x'
  /** Shows whose turn it is on every screen. */
  const show = (t) => { t.public.turn = t.data.over ? null : playerIn(t, t.data.turn)?.id ?? null; };

  /** A new game: the board empty, Crosses to move. */
  function start(t) {
    t.remove(t.find({ kind: 'token' }).map((mark) => mark.id)); // the marks; the supplies are not tokens and stay
    Object.assign(t.data, { turn: 'x', over: false });
    t.public.winners = [];
    t.say('Crosses begin');
    show(t);
  }

  return {
    name: 'Three in a row',
    strict: true,      // nothing is a move…
    allow: ['take'],   // …except taking a mark from a supply, which validate() judges

    setup(t) {
      if (!t.data.turn) start(t); // a new game — not when the rules are enabled again in mid-game
      else show(t);
    },
    validate(t, a) {
      if (t.data.over) return 'The game is over — press New game';
      if (seatOf(t, a.p) !== t.data.turn) return 'Not your turn';
      if (!a.to) return 'Set it on a square';
      if (t.at(a.to).length) return 'That square is taken';
    },
    /** The mark is on the board: has the mover won, is the board full, or is it the other's turn? */
    onAction(t, a) {
      if (a.t !== 'take') return;
      const d = t.data, mover = d.turn;
      if (LINES.some((line) => line.every((sq) => markAt(t, sq) === mover))) {
        d.over = true;
        t.win(a.p, `${playerIn(t, mover).name} wins`);
      } else if (SQUARES.every((sq) => t.at(sq).length)) {
        d.over = true;
        t.announce('A draw');
      } else d.turn = mover === 'x' ? 'o' : 'x';
      show(t);
    },
    buttons(t) { return t.data.over ? [{ id: 'new', label: 'New game' }] : []; },
    onButton(t, id) { if (id === 'new' && t.data.over) start(t); },
    onJoin(t) { show(t); },
    onLeave(t) { show(t); },
  };
})()
```

The file is one expression that yields an object: here a function that is called at once (`(() => { … })()`), so that it can keep helpers and constants to itself. The object's fields are the hooks.

- `strict: true` turns the free table into a referee's: every action is refused with "Not a move in this game" unless its type is in `allow`. Here the only move is `take`: taking a piece out of a supply.
- `setup(t)` runs when the rules are enabled. It starts a game unless one is running (the `if` matters: `setup` runs again when the rules are switched off and on in mid-game).
- `validate(t, a)` runs before each allowed action. `a.p` is the player's id and `a.to` the address the piece was dropped on (absent when it was dropped beside the board). Returning a text refuses the action and shows the text to the player. Returning nothing lets it happen.
- `onAction(t, a)` runs after the action happened. Here it looks for three in a row and passes the turn.
- `buttons(t)` says which buttons the players see now, `onButton` what a press does.
- Everything the script must remember is in `t.data`. It keeps the turn as a seat (`'x'`), not as a player, so that the game survives a player who leaves and comes back. `t.public.turn` is what the screens show: the app marks that player's seat.

### Step 3 — `my-game/scenario.json`: the test

A scenario is a list of steps: what a player does, and what must be true afterwards. The checker plays it without a browser, in well under a second. Write the refusals too — a referee is tested by wrong moves.

```json scenario=first
{
  "players": ["Ann", "Bob"],
  "steps": [
    { "note": "Ann has the first seat, Crosses, and the first move", "expect": "pub.turn === P.Ann && t.find({ kind: 'supply' }).length === 2" },
    { "as": "Bob", "move": { "kind": "supply", "type": "nought" }, "to": "a1", "refused": "Not your turn" },
    { "as": "Ann", "move": { "kind": "supply", "type": "cross" }, "to": "b2", "expect": "t.at('b2').length === 1 && pub.turn === P.Bob" },
    { "as": "Bob", "move": { "kind": "supply", "type": "nought" }, "to": "b2", "refused": "That square is taken" },
    { "as": "Bob", "move": { "kind": "supply", "type": "nought" }, "to": [450, 950], "refused": "Set it on a square" },
    { "as": "Bob", "move": { "kind": "supply", "type": "nought" }, "to": "a1" },
    { "note": "a mark on the board stays where it is", "as": "Ann", "move": "b2", "to": "c3", "refused": "Not a move in this game" },
    { "as": "Ann", "move": { "kind": "supply", "type": "cross" }, "to": "b1" },
    { "note": "the host's tab reloads in mid-game: nothing is lost", "reload": true, "expect": "data.turn === 'o' && pub.turn === P.Bob && t.find({ kind: 'token' }).length === 3" },
    { "as": "Bob", "move": { "kind": "supply", "type": "nought" }, "to": "a2" },
    { "note": "b1, b2, b3: Ann wins", "as": "Ann", "move": { "kind": "supply", "type": "cross" }, "to": "b3",
      "expect": ["data.over === true && pub.winners[0] === P.Ann && pub.turn === null", "last.said[0] === 'Ann wins'", "view('Bob').buttons[0].label === 'New game'"] },
    { "as": "Bob", "move": { "kind": "supply", "type": "nought" }, "to": "a3", "refused": "The game is over — press New game" },
    { "as": "Bob", "press": "New game", "log": "Crosses begin", "expect": "t.find({ kind: 'token' }).length === 0 && pub.turn === P.Ann && pub.winners.length === 0" }
  ]
}
```

`"move"` names an item (here: the supply of that type, or the piece on a square) and `"to"` where it is dropped — exactly what a drag does. `"refused"` expects a refusal with that text. `"expect"` is a JavaScript expression that must be true: `t` is the same object the rules get, `data` is `t.data`, `pub` is `t.public`, `P.Ann` is Ann's player id, `view('Bob')` is what Bob's browser holds. `"reload": true` reloads the host's page in the middle of the game: whatever the script kept outside `t.data` and `t.public` is lost, as it would be at a real table. The whole grammar is in [checking.md](checking.md#b-play-it-without-a-browser).

Now run the checker:

```sh
node cardtable/tools/box.mjs check my-game
```

```text output=first
box      «Three in a row» — 3 piece types, 0 decks, 3 setup entries, rules of 2,508 characters
files    game.json, rules.js
scenario scenario.json: 13 steps
layout   2 players (Ann, Bob): 3 items on a rect table, 900 × 1000
rules    «Three in a row» started
  ✓ step 1 (Ann has the first seat, Crosses, and the first move)
  ✓ step 2
  ✓ step 3
  ✓ step 4
  ✓ step 5
  ✓ step 6
  ✓ step 7 (a mark on the board stays where it is)
  ✓ step 8
  ✓ step 9 (the host's tab reloads in mid-game: nothing is lost)
  ✓ step 10
  ✓ step 11 (b1, b2, b3: Ann wins)
  ✓ step 12
  ✓ step 13
OK
```

The exit status is 0. When something is wrong the line says what and where, and the status is 1; add `--trace` to see every log line and notice of every step. Work in this rhythm for your own game: one rule, one or two steps, run.

### Step 4 — play it in the real app

The checker runs the app's own engine, but not a browser. This step does: it starts the app on your machine, opens one browser per player — Ann at a desktop, Bob on a phone — uploads your box through the 📦 dialog like a person, and plays with real drags and taps. It needs the checkout and, once: `cd cardtable/tests && npm install`, and Playwright with its Chromium (`npm install --no-save playwright && npx playwright install chromium`, unless the machine has them).

Save this as `my-game/play.js`:

```js play
// Three in a row in the real app: Ann at a desktop, Bob on a phone.
// Run from the folder that holds cardtable/: node my-game/play.js my-game/shots
'use strict';
const { open, crash } = require('../cardtable/tools/play.js');

open(__dirname, ['Ann', 'Bob'], { shots: process.argv[2], phone: ['Bob'] }).then(async (G) => {
  const marks = (v) => Object.values(v.items).filter((it) => it.k === 'g' && it.at).length; // the pieces that stand on a square
  const supply = async (name, type) => (await G.ids(name, { k: 's', type }))[0];
  // a refusal: Bob may not begin
  await G.drag('Bob', await supply('Bob', 'nought'), 'a1');
  await G.until('Bob', (v) => v.log.some((l) => l.txt.includes('Not your turn')));
  G.ok(marks(await G.view('Ann')) === 0, 'Bob may not begin: his nought is refused, and he is told why');
  // three moves, each seen on the other screen
  await G.drag('Ann', await supply('Ann', 'cross'), 'b2');
  await G.until('Bob', (v) => Object.values(v.items).some((it) => it.at === 'b2'));
  await G.drag('Bob', await supply('Bob', 'nought'), 'a1');
  await G.until('Ann', (v) => Object.values(v.items).some((it) => it.at === 'a1'));
  await G.drag('Ann', await supply('Ann', 'cross'), 'b1');
  await G.until('Bob', (v, bob) => v.rules.public.turn === bob, G.pids.Bob);
  G.ok(marks(await G.view('Bob')) === 3, 'three marks stand on both screens, and it is Bob\'s turn');
  await G.shot('Ann', 'three-desktop');
  await G.shot('Bob', 'three-phone');
  // to the end: Ann completes b1, b2, b3 and the New game button appears
  await G.drag('Bob', await supply('Bob', 'nought'), 'a2');
  await G.until('Ann', (v, ann) => v.rules.public.turn === ann, G.pids.Ann);
  await G.drag('Ann', await supply('Ann', 'cross'), 'b3');
  await G.until('Bob', (v, ann) => v.rules.public.winners?.[0] === ann, G.pids.Ann);
  await G.press('Bob', 'New game');
  await G.until('Ann', (v) => !Object.values(v.items).some((it) => it.k === 'g' && it.at));
  G.ok(true, 'Ann won, Bob pressed New game on his phone, and the board is empty again');
  await G.done();
}).catch(crash);
```

```sh
node my-game/play.js my-game/shots
```

```text
  ✓ Bob may not begin: his nought is refused, and he is told why
  ✓ three marks stand on both screens, and it is Bob's turn
  ✓ Ann won, Bob pressed New game on his phone, and the board is empty again

ALL TESTS PASSED
```

**Then open `my-game/shots/three-desktop.png` and `three-phone.png` and look at them.** This is not optional: a game can pass every check and still have its pieces under a seat label or too small to touch. [checking.md, section D](checking.md#d-look-at-the-screenshots) lists what to look for.

Last, make the file to hand over. `pack` takes `game.json` and the files it names, and nothing else from the folder:

```sh
node cardtable/tools/box.mjs pack my-game my-game/three-in-a-row.zip
node cardtable/tools/box.mjs check my-game/three-in-a-row.zip my-game/scenario.json
```

## 6. The order of work for any game

1. **Choose the game.** A traditional game in the public domain, or your own. Never a commercial game's name, art, board or card texts. Prefer few piece types and short turns for a first game.
2. **Choose the level of rules** ([section 4](#4-choosing-features-from-what-the-game-needs-to-what-you-write)). When unsure, start at level 1 and add rules once the table looks right.
3. **Lay out the table on paper first.** Table size, where each seat is, where the board, the piles and each player's own material lie. Keep the middle of each edge free for the seat labels (100 units), and check the phone arithmetic: a piece `w` units wide is `375 × w / table width` points on a phone and should be 44 or more.
4. **Write `game.json`, check it** (step 1 above) until the last line is `OK` and no line starts with `warning`. A misspelt field is not an error to the app — it is ignored — and only the checker's warning tells you.
5. **Write `rules.js` a hook at a time, with its scenario steps** (steps 2 and 3). Start from the nearest recipe or example. Put refusals, a reload and the end of the game in the scenario.
6. **Make images only if labels cannot do it** ([art.md](art.md)).
7. **Play it in the real app and look at the screenshots** (step 4).
8. **Read [pitfalls.md](pitfalls.md) again** with your game in mind, go through the checklist below, pack, and write the note for the person.

## 7. The other documents

| Document | Read it when |
|---|---|
| [game-json.md](game-json.md) | You write `game.json`: every field, its default, its limits, and the exact error for each wrong value. |
| [rules.md](rules.md) | You write `rules.js`: the hooks, the actions, every method of `t`, state, limits. |
| [recipes.md](recipes.md) | You need a pattern: twelve small games' worth of tested snippets. |
| [checking.md](checking.md) | You check: the checker's options, the scenario grammar, playing in the real app, reading screenshots and errors. |
| [pitfalls.md](pitfalls.md) | Before writing rules and before handing over: leaks, phones, reloads, limits, ids. |
| [art.md](art.md) | The game needs a picture. |

Four complete games, each with its scenario, its `play.js` and a short README:

| Example | Shows |
|---|---|
| [examples/noughts/](examples/noughts/README.md) | A box with no rules: a board, two supplies, named seats. |
| [examples/eights/](examples/eights/README.md) | A card game with rules: a deck, hands, a discard pile, a question ("which suit?"), a score, an image for the cards' back. |
| [examples/morris/](examples/morris/README.md) | A board game with strict rules: a board of named spaces and links, phases, captures chosen by tapping a piece, legal-move hints. |
| [examples/liars-dice/](examples/liars-dice/README.md) | Hidden information: dice under each player's cup in a private area, bids by question, a reveal. |

The tools, all in `cardtable/tools/`: `box.mjs` (check and pack), `play.js` (the real app, automated), `svg2png.js` (an image from SVG text).

## 8. Before you say "done": the checklist

Go through every line. A line you cannot tick goes into your note to the person as "not done".

**The box**

- [ ] `node cardtable/tools/box.mjs check FOLDER` ends with `OK`, exit status 0, and prints no line that starts with `warning`.
- [ ] `files` in its output lists exactly the files the game needs.
- [ ] The packed `.zip` passes the same check with the same scenario.
- [ ] Names, pictures and texts are your own or public domain. No commercial game's name appears anywhere, also not as "like X".

**The rules** (skip for a box without rules)

- [ ] The scenario plays a whole game to its end, and every way it can end (a win, a draw, a player with no move), including the winner and a new game after it. A long ending may go in a second scenario file.
- [ ] It tries a wrong move for every rule the script enforces, each with `"refused"` and the reason.
- [ ] It presses every button and answers every kind of question at least once.
- [ ] It has `{ "reload": true }` in mid-game, and once while a question is waiting if the game asks questions, and the game goes on.
- [ ] It lets a player leave (`"leave"`) while it is that player's turn, and the game does not stand still for ever.
- [ ] It passes with the fewest and with the most players the game allows (`--players N`, or two scenario files).
- [ ] For hidden information that belongs to a seat: nobody can take another's seat to see it (a step tries, and is refused).
- [ ] For hidden information: a step asserts that the other player's `view(...)` does not hold the secret, and that no log line of the step tells it.
- [ ] No step prints `took N ms`: every hook is fast.
- [ ] The script keeps all state in `t.data`, has no item id, deck id or player id written in it, and every `catch` in it does something.

**In the real app**

- [ ] `play.js` ends with `ALL TESTS PASSED` with two players, one of them on a phone, and prints no `PAGEERROR` line.
- [ ] It makes at least one move per player by a real drag or tap, one refusal, and presses each button.
- [ ] You opened the desktop and the phone screenshot and checked each point of [checking.md, section D](checking.md#d-look-at-the-screenshots).

**The hand-over**

- [ ] The folder holds `game.json`, the rules, the images, `scenario.json`, `play.js`, the `.zip`, and a short `README.md` with the rules of the game for the players.
- [ ] Your note says what you tested and what you did not.

## 9. What to tell the person

Fill this in and give it with the files. Say plainly what was not tested: the person will sit at a table with friends and should not be surprised.

```text
GAME        <name> — <one line: what kind of game, for how many players>
FILES       <folder>/<name>.zip   ← upload this one
            <folder>/             game.json, rules.js, images, scenario.json, play.js, README.md

HOW TO LOAD
  1. Open https://tools.galk.cc/cardtable/ and enter a name. You are the host.
  2. Press "Copy invite" (on a phone: "Invite") and send the link to the other players.
  3. Press 📦, then "Upload a game…", and choose <name>.zip. Leave "Set up now" ticked.
  4. Confirm "Set up". When asked about the rules, press "Enable rules".
     (The rules are the file rules.js in the zip. They run in your browser only.)
  To start over: 📦, then Reset on the game's line.

HOW TO PLAY
  <the rules of the game in five to ten lines: the aim, a turn, how it ends>
  <what the app enforces, and what the players must watch themselves>

WHAT I TESTED
  - The checker: <N> scenario steps pass (node cardtable/tools/box.mjs check <folder>):
    <a whole game, N refusals, reload, a player leaving, 2 and 4 players, …>
  - The real app, automated: <players, desktop and phone, what was played>; screenshots looked at.

WHAT I DID NOT TEST
  - <for example: more than two browsers at once; Safari and Firefox; a real phone;
     a game played to the end by people; a bad network>

KNOWN LIMITS
  - <for example: the rules do not check X; with five players the pieces are small on a phone>
```
