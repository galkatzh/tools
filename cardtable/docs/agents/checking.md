# Checking a game: the loop

How to find out, from a shell, whether a game box works — first without a browser, then in the real app with two players. Every command is given from the root of the repository (the folder that holds `cardtable/`). Run them in this order and fix what each one reports before going on.

| Step | Command | Finds |
|---|---|---|
| [A](#a-validate-the-box) | `node cardtable/tools/box.mjs check FOLDER` | wrong fields, missing files, a script that does not start |
| [B](#b-play-it-without-a-browser) | the same, with a `scenario.json` in the folder | rules that do the wrong thing |
| [C](#c-play-it-in-the-real-app) | `node FOLDER/play.js SHOTS` | what only a browser shows: upload, layout on a screen, touch |
| [D](#d-look-at-the-screenshots) | open the PNG files | pieces too small, covered or off the table |
| [E](#e-reading-errors) | — | what each message means |

Requirements: Node for A and B (version 22 was used to test this), nothing else. For C and D: `cd cardtable/tests && npm install` once (it installs `ws`, the one package the local relay needs), and Playwright with its Chromium (`npm install --no-save playwright && npx playwright install chromium`, unless the machine already has them).

## A. Validate the box

```sh
node cardtable/tools/box.mjs check cardtable/docs/agents/examples/noughts
```

```text output
box      «Noughts and Crosses» — 3 piece types, 0 decks, 3 setup entries, no rules
files    game.json
scenario scenario.json: 8 steps
layout   2 players (Ann, Bob): 3 items on a rect table, 900 × 1000
  ✓ step 1 (the layout)
  ✓ step 2 (Ann sets a cross in the centre)
  ✓ step 3 (the other supply is Bob's)
  ✓ step 4
  ✓ step 5
  ✓ step 6 (a piece moves again by hand: nothing enforces the game)
  ✓ step 7 (Bob cannot move Ann's piece)
  ✓ step 8
OK
```

The checker runs the app's own code: it reads the folder as the 📦 upload does, validates `game.json` with the app's validator, lays the `setup` out on a table for the players, starts the rules, and plays `scenario.json` if the folder has one. The last line is `OK`, or `FAILED   N problems`, or an `ERROR` line. The exit status is 0 for `OK`, 1 for a failure, 2 for a wrong command.

What to check in the output:

- `box`: the counts are what you meant.
- `files`: every image you made is listed. A file that is in the folder and not listed gets a `warning`: `game.json` never names it. What you keep beside a game is exempt: other `.json` files (scenarios), `.zip` files (the packed box), `README*`, `play.js`, any `.md`, `.txt` or `.svg` file, names that begin with a dot, and a folder `shots/` for screenshots.
- `warning  game.json: X is not a field the app knows — it is ignored (a typo?)`: fix it. The app would ignore the field silently.
- `layout`: the number of items. A `forEachSeat` entry lays out once per seat, so the number depends on the players.
- `rules    «Name» started, buttons: …`: the script was evaluated and its `setup` ran.

The command takes a folder, a `game.json`, a `.zip`, or a rules script alone (`rules.js`, played over the standard deck a new room has). A second argument names the scenario to play instead of the folder's `scenario.json`, so one game can have several (`check FOLDER FOLDER/scenario-end.json`). Options:

| Option | Effect |
|---|---|
| `--players N` | Seat N players: the scenario's names first, then P3, P4, … (all named P1, P2, … without a scenario). A step that names a player who is left out fails. (Default: the scenario's `players`, else the lower number of `game.json`'s `players`, else 2.) |
| `--seed N` | The seed of every shuffle and roll (default 1). The same seed gives the same game. |
| `--no-rules` | Lay the box out without starting its rules. |
| `--trace` | Print every log line, private notice and console line under the step that caused it. |

When it is all well, pack the box:

```sh
node cardtable/tools/box.mjs pack cardtable/docs/agents/examples/noughts /tmp/noughts.zip
node cardtable/tools/box.mjs check /tmp/noughts.zip
```

```text output
packed   /tmp/noughts.zip (506 bytes): game.json
box      «Noughts and Crosses» — 3 piece types, 0 decks, 3 setup entries, no rules
files    game.json
layout   2 players (P1, P2): 3 items on a rect table, 900 × 1000
OK
```

`pack` writes `game.json` and the files it names — nothing else from the folder — into one `.zip`. That file is what you hand over.

Two things the checker does not do, so step C matters: it checks an image's type and size from the file's first bytes but does not decode it (a damaged image passes here and fails in the app), and it runs the rules in Node, not in the app's locked Worker ([rules.md, section 8](rules.md#8-what-a-script-cannot-do-and-the-limits)).

## B. Play it without a browser

A scenario is a JSON file of steps: actions of named players, and what must be true afterwards. Put it in the box folder as `scenario.json` and `check` runs it. Write one step, run, read, add the next.

```json fragment
{
  "players": ["Ann", "Bob"],
  "seed": 7,
  "steps": [
    { "note": "Ann moves her pawn", "as": "Ann", "move": "a1", "to": "a2", "expect": "pub.turn === P.Bob" },
    { "as": "Ann", "move": "a2", "to": "a3", "refused": "Not your turn" }
  ]
}
```

Top level: `players` (names; the first is the host and sits first), `seed`, `rules` (`false`: do not start them), `note`, `steps`.

**What a step does** — at most one of these:

| Key | The player named by `as`… | Value |
|---|---|---|
| `move` + `to` | drags an item. | `move`: an item reference (below). `to`: an address (`"e4"`), or `[x, y]`, the point on the table where the item's centre is dropped. Dragging from a supply takes a piece out of it. |
| `act` | sends any action. | The action object of [rules.md, section 4](rules.md#4-actions), without `p`. Its `id`, `onto`, `pile` or `bag`, and each entry of its `ids`, may be an item reference (the `id` of `seat`, `press` and `answer` actions is their own). |
| `press` | presses a rules button. | The button's label or id. A button the player is not shown fails the step — unless the step has `refused`: then the press is sent all the same, as a forged click would be, and the host refuses it. |
| `answer` | answers the question waiting for them. | An option's label; for `pick: 'item'` an item reference; else the number or address. `ask` names the question's id when several wait. |
| `select` | taps an item. | An item reference. |
| `say` | sends a chat line. | The text. |
| `join` / `leave` | (no `as`) a player arrives or goes offline. | The player's name. |
| `wait` | (no `as`) time passes. | Seconds. Timers that fall due ring. |
| `reload` | (no `as`) the host's tab reloads. | `true`. The table and the script's saved state are restored, as in the app. |

Without `as` the host acts. Every step also moves the scenario's clock on by one second.

**An item reference** is one of: an address (`"a1"`: the top piece on that spot), a query as for `t.find` (`{ "kind": "pile", "name": "Stock" }`, `{ "type": "pawn", "owner": "seat:red" }`; add `"nth": 1` for the second match), or an item id. The order of a query's matches is not defined: it changes as pieces move and after a reload. So use `nth` only when any of them will do, and otherwise say which one you mean. A text starting with `=` is worked out first:

```json fragment
{ "as": "Ann", "move": "=t.find({ type: 'man', owner: P.Ann }).find((m) => !m.at).id", "to": "a1" }
```

**What a step checks** — any number of these:

| Key | Passes when |
|---|---|
| `refused` | The action was refused. `true`: by anyone. A text: the reason shown to the player contains it. A step that is refused *without* this key fails. |
| `throws` | A hook threw an error whose message contains the text. Without this key a hook that throws fails the step. |
| `log` | A log line written during the step contains the text. |
| `told` | A private notice to the `as` player contains the text. |
| `expect` | The JavaScript expression — or every one of a list — evaluates to exactly `true`. |
| `print` | Always: it prints the expression's value. For finding out what to expect. |

In `expect` and `print`, and in any text of `act` or `answer` that starts with `=`, these names exist:

| Name | Is |
|---|---|
| `t` | The table object, as the rules have it. Use its reading methods: `t.at('e4')`, `t.find({…})`, `t.hand(P.Ann)`. |
| `data`, `pub` | The script's `t.data` and `t.public`. |
| `P` | Player ids by name: `P.Ann`. |
| `view(name)` | What that player's browser has received: `{ items, hand, asks, hint, secret, public, buttons }` (`G.view` of [step C](#c-play-it-in-the-real-app) is the browser's own, a little different). An item hidden from the player is there without its face (`f`) — this is how to test that nothing leaks. |
| `hand(name)` | That player's hand, as the script sees it. |
| `id(ref)` | The id of the item a reference names. |
| `log` | Every log line so far. |
| `last` | This step's `{ refused, lines, notes, said }`: the refusal text, the log lines, the private notices by player name, the banners. |

The scenarios of the four examples show all of it: [noughts](examples/noughts/scenario.json), [eights](examples/eights/scenario.json), [morris](examples/morris/scenario.json), [liars-dice](examples/liars-dice/scenario.json).

What a good scenario covers: the layout (counts, owners); one legal move of each kind; each refusal reason at least once; every button and question; what each player's `view` must *not* contain; a `reload` in the middle of the game, and one while a question waits; the end of the game and the rematch; a player who leaves, if the game has turns.

To find a seed that gives the situation a step needs (a roll of 1, a certain card on top), `print` it and try `--seed 2`, `3`, …; then write that `seed` into the scenario.

With `--trace` every step shows what it caused:

```sh
node cardtable/tools/box.mjs check cardtable/docs/agents/examples/noughts --trace | head -14
```

```text output
box      «Noughts and Crosses» — 3 piece types, 0 decks, 3 setup entries, no rules
files    game.json
scenario scenario.json: 8 steps
      log   added the box «Noughts and Crosses» (3 piece types)
      log   cleared the table (1 items, 0 cards from hands)
      log   set the table to a 900 × 1000 rectangle
      log   Seats: Crosses — Ann, Noughts — Bob
      log   set up «Noughts and Crosses» (3 items)
layout   2 players (Ann, Bob): 3 items on a rect table, 900 × 1000
  ✓ step 1 (the layout)
      log   took X from the X supply to b2
  ✓ step 2 (Ann sets a cross in the centre)
      note  → Ann: 🚫 That belongs to Noughts
  ✓ step 3 (the other supply is Bob's)
```

A step that took long prints `  ! … took N ms`: the app stops a script whose hook runs 4 seconds on the player's device, and a phone is much slower than your machine.

## C. Play it in the real app

`cardtable/tools/play.js` starts everything a table needs on your machine and gives you one browser per player:

- a web server for the app's files — the app is static files, no build;
- a local relay. Players' browsers find each other through relay servers on the internet; the test relay replaces them, so no network is needed;
- the two libraries the app loads from `cdn.jsdelivr.net`, served from `cardtable/tests/.cdn-cache/` (fetched once with `curl` if the folder lacks them);
- Chromium, one window per player: a 1280 × 800 desktop, or a phone (an iPhone 13's screen size and touch input) for the names in `phone`.

It then creates a room, lets the players join, packs your folder, uploads the `.zip` through the 📦 dialog, presses **Set up**, and answers the trust dialog with **Enable rules**. Write a `play.js` next to your `game.json`; its `require` is read from the file's own folder and must lead to `cardtable/tools/play.js` (for a folder `my-game/` beside `cardtable/`: `require('../cardtable/tools/play.js')`; for a game kept somewhere else give the absolute path). This is [the noughts example's](examples/noughts/play.js), whole:

```js play
// Noughts and Crosses in the real app: two browsers, real drags, two screenshots.
// Run: node cardtable/docs/agents/examples/noughts/play.js [a folder for the screenshots]
'use strict';
const { open, crash } = require('../../../../tools/play.js');

open(__dirname, ['Ann', 'Bob'], { shots: process.argv[2], phone: ['Bob'] }).then(async (G) => {
  const onSpot = (v, at) => Object.values(v.items).some((it) => it.k === 'g' && it.at === at);
  // Ann, at a desktop, drags a cross from her supply onto the centre square
  await G.drag('Ann', (await G.ids('Ann', { k: 's', type: 'cross' }))[0], 'b2');
  await G.until('Bob', onSpot, 'b2');
  G.ok(true, "Bob's phone shows Ann's cross on b2");
  // Bob, on a phone, drags a nought with his finger
  await G.drag('Bob', (await G.ids('Bob', { k: 's', type: 'nought' }))[0], 'a1');
  await G.until('Ann', onSpot, 'a1');
  G.ok(true, "Ann's screen shows Bob's nought on a1");
  // a piece moves again by hand
  await G.drag('Ann', (await G.ids('Ann', { k: 'g', at: 'b2' }))[0], 'c3');
  await G.until('Bob', onSpot, 'c3');
  G.ok((await G.ids('Bob', { k: 'g', at: 'b2' })).length === 0, 'the cross went from b2 to c3 on both screens');
  await G.shot('Ann', 'noughts-desktop');
  await G.shot('Bob', 'noughts-phone');
  await G.done();
}).catch(crash);
```

```sh
node cardtable/docs/agents/examples/noughts/play.js /tmp/shots
```

It prints one `✓` or `✗ FAIL:` line per `G.ok`, then `ALL TESTS PASSED` or `N FAILURES`, and writes `/tmp/shots/noughts-desktop.png` and `/tmp/shots/noughts-phone.png`. An uncaught error in any of the browsers is printed as `[Ann PAGEERROR] …` and counts as a failure. A browser's console errors are printed as `[Ann console.error] …` lines and do not: read them. One run takes 5 to 30 seconds.

`open(folder, names, options)` resolves to `G`. `names`: the players, the first is the host. `options`: `shots` (the folder for screenshots), `phone` (the names who play on a phone), `rules: false` (press **Set up without rules**).

| Helper | Does |
|---|---|
| `await G.ids(name, q)` | The ids of the items on that player's screen that match `q`: `k` (not `kind` as in `t.find`: `'c'` card, `'p'` pile, `'g'` piece, `'s'` supply, `'b'` bag), `type` (a type id), `at` (an address), `owner`. |
| `await G.drag(name, id, to)` | A real drag — mouse, or a finger on a phone — of the item to an address or to `{ x, y }` in table units. |
| `await G.home(name)` | Presses 🧭, which puts that player's view of the table back. A drag on empty felt, or on a piece another player owns, moves the view (nothing is sent: the app says whose the piece is, see `G.toasts`), and later clicks may then miss. |
| `await G.tap(name, id)` | A click or tap on the item. |
| `await G.dbl(name, id)` | A double-click (desktop): draws from a pile, rolls a die, takes from a supply. |
| `await G.use(name, id, cmd)` | Taps the item and presses a button of the bar that opens: `'draw'`, `'flip'`, `'take'`, `'pull'`, `'shuffle'`, … The way to draw or roll on a phone. |
| `await G.press(name, label)` | Presses the rules button with that label. |
| `await G.answer(name, v)` | Answers the waiting question: an option by its label (a real click), else the value. |
| `await G.act(name, a)` | Sends an action object directly, for what has no helper. |
| `await G.view(name)` | That browser's table: `items` (`{ id: { k, x, y, … } }`), `players` (`{ playerId: { name, seatId, color, online, handCount, seat } }`, an object and not a list), `hand`, `log` (`[{ txt, p, ts }]`), `ask` (the waiting questions), `hint`, `sec` (the `t.secret` entry), and `rules` (`null` without rules, else `{ enabled, public, … }`: the buttons are `rules.public.buttons`). |
| `await G.until(name, fn, arg)` | Waits until `fn(view, arg)` is true in that player's browser. `fn` runs inside the page: it sees its two arguments and nothing of your script's variables. Fails after a timeout. Use it after every action: the other browser learns of a move a moment later. |
| `await G.logHas(name, text)`, `await G.toasts(name)` | Whether the player's log shows the text; the notices shown to the player so far. |
| `G.ok(condition, message)` | Records a check. |
| `await G.shot(name, file)` | Writes `<shots>/<file>.png` of that player's screen. |
| `G.pages[name]`, `G.pids[name]` | The Playwright page of a player, and the player's id, for anything else. |
| `await G.done()` | Closes everything, prints the summary, sets the exit status. Always call it last. |

Play at least: one move by each player, one refusal, each button once, each kind of question once, and take a screenshot of the desktop and of the phone at a moment when most of the game's material is on the table. The `play.js` files of [eights](examples/eights/play.js), [morris](examples/morris/play.js) and [liars-dice](examples/liars-dice/play.js) show cards from a hand, a question answered by tapping a piece, and hidden dice.

To look at the app yourself in a browser: serve the repository's folder with any static web server (for example `python3 -m http.server 8000`) and open `http://localhost:8000/cardtable/`. That needs the internet for the two libraries and the public relays; the deployed app is at <https://tools.galk.cc/cardtable/>.

## D. Look at the screenshots

Open both PNG files and go through this list. Each line is a fault that the checker cannot see and that was found this way in the examples.

- **Take the pictures at the right moment**: on the player's own turn (their buttons show), with a question open if the game asks, and late enough in the game that supplies, hands and piles are full. A small name tag beside a piece is the person moving it; it fades.
- **Everything is on the table.** No piece, pile or board is cut off by the table's edge or lies outside it.
- **Nothing is covered.** The seat labels (the player names at the middle of each table edge), the rules' buttons (above the player's own seat label) and a private zone's label lie on top of the table. Pieces under them cannot be reached. Keep the outer 100 units of the table, and on a phone the lowest 200 units of the middle (on a 1000-unit table), free of pieces. At the bottom of a screen the hand's row and, after a tap, a piece's bar of buttons cover more.
- **On the phone, every piece a player must touch is at least 9 mm wide** — about 44 points. The phone shows the whole table about 375 points wide: a piece of `w` units is `375 × w / table width` points. On a 1000-unit table that asks for `w` of 120 or more; a 60-unit piece on a 1300-unit table is 17 points, too small to hit. Make the table smaller before you make the pieces bigger.
- **Letters and numbers on pieces stand upright** for every player: the player opposite sees the table turned half round. Give such types `"upright": true`.
- **Labels can be read** on the phone, and no text runs over its piece, its button or its seat label. Badges over 20 characters and button labels over 20 characters do.
- **Each player sees their own side at the bottom.** Player-facing material (a rack, a supply, a private zone) is in front of its owner on both screenshots.
- **Board labels are whole.** Letters and numbers along a grid's edge are cut in half when the board has no margin for them ([game-json.md, `grid.labels`](game-json.md#65-boards)).
- **Hidden things are hidden** on the other player's screenshot: backs, not faces.
- **The log reads well**: open it in one screenshot (at a desktop it is the column on the right). No line gives away hidden information, and the last line after a deal or a turn tells the players what happens next.

## E. Reading errors

**From `check`, before the layout** (`ERROR    game.json: …`): the box was refused. The text is the app's own; the path before the last colon is where to look. The common ones:

| Message | Meaning |
|---|---|
| `game.json is not valid JSON: …` | A syntax error: a trailing comma, a missing quote. The message gives the position. |
| `"name" is required — the game's name, at most 40 characters` | The top-level `name` is missing or empty. |
| `pieces[1] («pawn»): w must be a number` | A wrong type. Likewise `must be one of …`, `must be true or false`, `must be a list`. |
| `pieces[1].img names "pawn.png", which isn't in the upload` | The file is not in the folder, or its name differs (upper and lower case count). |
| `setup[1]: at must be [x, y], "center", "seat", {seat: [dx, dy]}, an address on a board of the box or {board, at}` | The address is on no board of the box. Check the board's `labels`. |
| `setup[2].at: "board" is never placed by this setup before this entry (list the board first)` | Put the board's entry earlier in `setup`. |
| `setup[1]: up can't be false: "pawn" has no back` | Give the type a `back`. |
| `back "x" has w 56, this type 64 (a back and its types must match)` | Types that share a back must have the same size, shape and flags. |
| `x.svg: not a PNG, JPEG, WebP or GIF image` | Convert it ([art.md](art.md)). |

The complete list, each with the value that causes it: [game-json.md, section 13](game-json.md#13-wrong-values-and-what-the-app-says).

**From the rules:**

| Message | Meaning |
|---|---|
| `ERROR    rules.js:12: missing ) after argument list` | A syntax error at that line. |
| `script must evaluate to an ({...}) object` | The file's text is not one expression that yields an object. Wrap it: `({ … })` or `(() => { …; return { … }; })()`. |
| `the rules' setup() threw: … — the app switches the rules off here` | A hook threw. In the app the rules would now be off for the whole room. The text after `threw:` is the error; a `TypeError` from `t` starts with the method's name and says what it wanted. |
| `t.find: unknown filter 'color' — known: …` | A wrong argument to `t`. |
| `… t.data, t.public and t.secret hold JSON only` | A function, `Map`, `Set`, `Date` or `undefined` was stored in the script's state. |
| `setTimeout is not available to rules scripts — use t.schedule(seconds, tag)` | [rules.md, section 8](rules.md#8-what-a-script-cannot-do-and-the-limits). |

**From a scenario step** (`  ✗ step N …`):

| Message | Meaning |
|---|---|
| `refused: 🚫 Not your turn` | The action was refused and the step has no `refused`. Either the rules are wrong or the scenario is: check whose turn it is with a `print`. |
| `expected a refusal, got none` | The rules let through what they should stop. |
| `expect data.n === 7 → false` | Add `"print": "data.n"` to the step to see the value. |
| `expect data.n → 1` | The expression must be exactly `true`; write a comparison. |
| `no log line with "…" — this step logged […]` | Compare with the lines listed. |
| `Ann has no button "Deal" (buttons: …)` | The button is not shown to that player now: `buttons(t)` did not return it, or it has another player's `pid`. |
| `Ann has no question waiting` | No `t.ask` is pending for that player. |
| `no piece at "c1"` | The item reference matched nothing: the piece is elsewhere. Print `t.where(…)` or `t.find(…)`. |
| `"to": no board on the table has the address "k9"` | A wrong address. |
| `unknown field moev — known: …` | A misspelt step key. |

**In the real app** (step C):

| What you see | Meaning |
|---|---|
| `open` fails while uploading, with a text from the 📦 dialog | The app refused the box. If `check` passed, it is an image: the app decodes each one, the checker does not. |
| `[Ann PAGEERROR] …` or `[Ann console.error] …` lines | An error in that player's browser. A line with `Rules disabled — error in onAction(): …` is your script's. |
| `G.until` times out | What you waited for never became true on that screen. Take a screenshot before the wait and look. |
| A helper says an item was not found | The item is not on that player's screen: it is in a hand, in a pile, or it has another id than you kept (ids change when a pile is made anew). Ask `G.ids` again each time. |
