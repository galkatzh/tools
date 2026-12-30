# Recipes

Short, complete answers to the jobs that come up in most games. Every recipe is a small box (`game.json`), its script (`rules.js`) and a scenario (`scenario.json`) that plays it. The test `cardtable/tests/core-docs.test.mjs` extracts all three from this page and runs them, so each works as printed. To try one: save the blocks under those three names in a folder and run `node cardtable/tools/box.mjs check FOLDER`. A recipe with no `game.json` is a script alone, played with the standard deck every new room has: save `rules.js` and `scenario.json` and run `node cardtable/tools/box.mjs check rules.js scenario.json`.

The terms (`t`, hooks, actions, addresses) are explained in [rules.md](rules.md) and [game-json.md](game-json.md); the scenario format in [checking.md](checking.md).

| # | Recipe | Shows |
|---|---|---|
| 1 | [Turn order by seat](#1-turn-order-by-seat) | `validate`, `onAction`, `t.public.turn`, state by seat id |
| 2 | [Refusing an illegal move, with a reason](#2-refusing-an-illegal-move-with-a-reason) | `strict`, `allow`, `a.from`, `a.to`, `t.distance` |
| 3 | [Showing the legal moves](#3-showing-the-legal-moves) | `onSelect`, `t.hint` |
| 4 | [Dealing and drawing](#4-dealing-and-drawing) | `t.dealToAll`, `t.newPile`, collecting the cards again |
| 5 | [A score everyone can see](#5-a-score-everyone-can-see) | `t.public.badges`, `t.roll`, `t.nextSeat` |
| 6 | [The end of the game and a rematch](#6-the-end-of-the-game-and-a-rematch) | `t.win`, a button, starting over |
| 7 | [Phases](#7-phases) | one state field, buttons per phase, a host-only button |
| 8 | [Simultaneous hidden choices, then a reveal](#8-simultaneous-hidden-choices-then-a-reveal) | `t.ask`, `onAnswer`, what to log |
| 9 | [Hidden hands and racks](#9-hidden-hands-and-racks) | a private zone, `t.pull`, the hand |
| 10 | [Dice, open and under a cup](#10-dice-open-and-under-a-cup) | `t.hide` before `t.roll`, `t.reveal`, `t.secret` |
| 11 | [Captures](#11-captures) | ownership, `t.at`, `t.remove` |
| 12 | [A game for any number of players](#12-a-game-for-any-number-of-players) | `forEachSeat`, `t.players`, `onJoin`, `onLeave` |

## 1. Turn order by seat

The box names two seats. The script keeps the seat to move — a seat id, not a player id — in `t.data.turn`, refuses a `take` from anyone else, and passes the turn after each one. `t.public.turn` marks the player to move on every screen.

```json box=turns
{
  "name": "Turns",
  "table": { "shape": "rect", "w": 800, "h": 800 },
  "seats": [{ "id": "red", "name": "Red", "edge": "bottom" }, { "id": "blue", "name": "Blue", "edge": "top" }],
  "pieces": [
    { "id": "board", "kind": "board", "w": 300, "primary": true, "grid": { "type": "square", "cols": 3, "rows": 3, "cell": 100, "labels": "chess" } },
    { "id": "red", "kind": "token", "faces": [{ "color": "#c0392b" }] },
    { "id": "blue", "kind": "token", "faces": [{ "color": "#2563eb" }] }
  ],
  "setup": [
    { "piece": "board", "at": "center" },
    { "supply": "red", "at": [370, 620], "owner": "seat:red" },
    { "supply": "blue", "at": [370, 120], "owner": "seat:blue" }
  ],
  "rules": "rules.js"
}
```

```js rules=turns
(() => {
  const ORDER = ['red', 'blue']; // seat ids, in turn order
  const seatOf = (t, p) => t.players().find((x) => x.id === p)?.seatId;
  /** Marks the seat to move on every screen. */
  const show = (t) => { t.public.turn = t.players().find((x) => x.seatId === t.data.turn)?.id ?? null; };

  return {
    name: 'Turns',
    setup(t) {
      t.data.turn ??= ORDER[0]; // (kept when the rules are enabled again)
      show(t);
    },
    validate(t, a) {
      if (a.t !== 'take') return; // judge only what the game is about: validate also sees a player taking a seat
      if (seatOf(t, a.p) !== t.data.turn) return 'Not your turn';
    },
    onAction(t, a) {
      if (a.t !== 'take') return;
      t.data.turn = ORDER[(ORDER.indexOf(t.data.turn) + 1) % ORDER.length];
      show(t);
    },
    onJoin(t) { show(t); }, // the seat to move may have a new player
    onLeave(t) { show(t); },
  };
})()
```

```json scenario=turns
{
  "players": ["Ann", "Bob"],
  "steps": [
    { "note": "Ann sits in the first seat of the list: Red", "expect": "pub.turn === P.Ann && data.turn === 'red'" },
    { "as": "Bob", "move": { "kind": "supply", "type": "blue" }, "to": "b2", "refused": "Not your turn" },
    { "as": "Ann", "move": { "kind": "supply", "type": "red" }, "to": "b2", "expect": "pub.turn === P.Bob" },
    { "as": "Ann", "move": { "kind": "supply", "type": "red" }, "to": "a1", "refused": "Not your turn" },
    { "as": "Bob", "move": { "kind": "supply", "type": "blue" }, "to": "a1", "expect": "pub.turn === P.Ann" },
    { "note": "the host's tab reloads: the turn is in t.data, so it is still Red's", "reload": true, "expect": "data.turn === 'red' && pub.turn === P.Ann" }
  ]
}
```

Why a seat id: a player id belongs to a browser. A player who drops out and rejoins from another device gets a new id but sits in the same seat. In a game without named seats use player ids and `t.nextSeat` (recipes 5 and 12).

## 2. Refusing an illegal move, with a reason

`strict: true` refuses everything; `allow: ['move']` lets drags through to `validate`, which returns a sentence for each thing that is wrong. For a piece on a board the action carries `from` and `to` as addresses: no coordinates are needed.

```json box=step
{
  "name": "One step",
  "pieces": [
    { "id": "board", "kind": "board", "w": 300, "primary": true, "grid": { "type": "square", "cols": 3, "rows": 3, "cell": 100, "labels": "chess" } },
    { "id": "pawn", "name": "Pawn", "kind": "token", "faces": [{ "color": "#c0392b" }] },
    { "id": "rock", "name": "Rock", "kind": "token", "shape": "hex", "faces": [{ "color": "#64748b" }] }
  ],
  "setup": [
    { "piece": "board", "at": "center" },
    { "piece": "pawn", "at": "a1" },
    { "piece": "rock", "at": "b1", "lock": true }
  ],
  "rules": "rules.js"
}
```

```js rules=step
({
  name: 'One step',
  strict: true,     // nothing is a move…
  allow: ['move'],  // …but dragging a piece, which validate() judges
  validate(t, a) {
    if (!a.from || !a.to) return 'Stay on the board';            // dropped beside the board, or picked up from beside it
    if (t.at(a.to).length) return 'That square is taken';
    if (t.distance(a.from, a.to, { metric: 'manhattan' }) !== 1) return 'One step, and not diagonally';
  },
})
```

```json scenario=step
{
  "players": ["Ann", "Bob"],
  "steps": [
    { "as": "Ann", "move": "a1", "to": "c3", "refused": "One step, and not diagonally", "expect": "t.at('a1').length === 1" },
    { "as": "Ann", "move": "a1", "to": "b1", "refused": "That square is taken" },
    { "as": "Ann", "move": "a1", "to": [200, 200], "refused": "Stay on the board" },
    { "note": "the reason is in the log for everyone", "expect": "log.some((l) => l.includes('blocked Ann: Stay on the board'))" },
    { "as": "Ann", "act": { "t": "flip", "id": "a1" }, "refused": "Not a move in this game" },
    { "as": "Ann", "move": "a1", "to": "a2", "log": "a1 → a2", "expect": "t.at('a2').length === 1" }
  ]
}
```

The reason is shown to the player (`🚫 That square is taken`) and logged for all (`blocked Ann: That square is taken`). Keep reasons short, say what to do, and never put hidden information in one.

## 3. Showing the legal moves

When a player taps a piece, `onSelect` runs. `t.hint` then highlights spots (or items) on that player's screen only. Compute the legal targets in one function and use it twice: for the hint and for `validate`. With an `onSelect` hook a tap on a touch screen only selects; without one it opens a bar of buttons the strict rules would refuse.

```json box=hints
{
  "name": "Hints",
  "pieces": [
    { "id": "board", "kind": "board", "w": 300, "primary": true, "grid": { "type": "square", "cols": 3, "rows": 3, "cell": 100, "labels": "chess" } },
    { "id": "pawn", "name": "Pawn", "kind": "token", "faces": [{ "color": "#c0392b" }] },
    { "id": "rock", "name": "Rock", "kind": "token", "shape": "hex", "faces": [{ "color": "#64748b" }] }
  ],
  "setup": [
    { "piece": "board", "at": "center" },
    { "piece": "pawn", "at": "a1" },
    { "piece": "rock", "at": "b1", "lock": true }
  ],
  "rules": "rules.js"
}
```

```js rules=hints
(() => {
  /** The squares the piece on `from` may go to: the empty ones next to it. */
  const targets = (t, from) => t.neighbors(from).filter((a) => !t.at(a).length);

  return {
    name: 'Hints',
    strict: true,
    allow: ['move'],
    onSelect(t, p, id) {
      const from = t.where(id);
      t.hint(p, from && !t.item(id).lock ? { spaces: targets(t, from) } : null);
    },
    validate(t, a) {
      if (!a.from || !a.to || !targets(t, a.from).includes(a.to)) return 'Move to a highlighted square';
    },
  };
})()
```

```json scenario=hints
{
  "players": ["Ann", "Bob"],
  "steps": [
    { "note": "Ann taps the pawn: her screen alone highlights where it may go", "as": "Ann", "select": "a1",
      "expect": ["view('Ann').hint.spaces.join() === 'a2'", "!view('Bob').hint"] },
    { "as": "Ann", "move": "a1", "to": "c3", "refused": "Move to a highlighted square" },
    { "note": "a move clears the hint", "as": "Ann", "move": "a1", "to": "a2", "expect": "!view('Ann').hint" },
    { "as": "Ann", "select": "a2", "expect": "view('Ann').hint.spaces.join() === 'a3,b2,a1'" },
    { "note": "the locked rock offers nothing", "as": "Ann", "select": "b1", "expect": "!view('Ann').hint" }
  ]
}
```

## 4. Dealing and drawing

A script alone, over the standard deck of a new room (a pile named `Standard`). `setup` shuffles and deals five cards to each player — once: the `dealt` flag keeps a re-enabled script from dealing again. Players may draw from the deck and play cards; the engine does both by itself. "Deal again" shows how to get every card back: hands onto the table, then all cards into one new pile.

```js rules=deal
(() => {
  const stock = (t) => t.find({ kind: 'pile', name: 'Standard' })[0];
  /** Every card back into one shuffled pile, then five to each player. */
  function deal(t) {
    // what the players hold goes onto the table, face down
    for (const p of t.players({ all: true })) while (t.hand(p.id).length) t.playFromHand(p.id, 0, { up: false });
    // every card on the table, single or in a pile, goes into one new pile
    const loose = t.find({ kind: 'card' }), piles = t.piles(), cards = [...loose, ...piles.flatMap((pile) => pile.cards)];
    t.remove([...loose, ...piles].map((it) => it.id));
    const pile = t.newPile(cards.map((c) => ({ d: c.d, i: c.i, up: false })), { x: 600, y: 580, name: 'Standard' });
    t.shuffle(pile);
    t.dealToAll(pile, 5);
  }

  return {
    name: 'Deal and draw',
    strict: true,
    allow: ['draw', 'play'],
    setup(t) {
      if (t.data.dealt) return;
      t.data.dealt = true;
      t.shuffle(stock(t).id);
      t.dealToAll(stock(t).id, 5);
    },
    validate(t, a) {
      if (a.t === 'draw' && a.id !== stock(t)?.id) return 'Draw from the deck';
    },
    buttons() { return [{ id: 'deal', label: 'Deal again' }]; },
    onButton(t, id) { if (id === 'deal') deal(t); },
  };
})()
```

```json scenario=deal
{
  "players": ["Ann", "Bob"],
  "seed": 1,
  "steps": [
    { "expect": ["hand('Ann').length === 5 && hand('Bob').length === 5", "t.piles()[0].cards.length === 42"] },
    { "note": "a player sees their own cards and only the count of the others'", "expect": "view('Ann').hand.length === 5 && !JSON.stringify(view('Ann')).includes(JSON.stringify(hand('Bob')[0]))" },
    { "as": "Ann", "act": { "t": "draw", "id": { "kind": "pile" } }, "expect": "hand('Ann').length === 6 && t.piles()[0].cards.length === 41" },
    { "as": "Ann", "act": { "t": "play", "idx": 0, "d": "=hand('Ann')[0].d", "i": "=hand('Ann')[0].i", "x": 500, "y": 300, "up": true }, "expect": "hand('Ann').length === 5 && t.find({ kind: 'card' }).length === 1" },
    { "as": "Bob", "press": "Deal again", "expect": ["hand('Ann').length === 5 && hand('Bob').length === 5", "t.piles().length === 1 && t.piles()[0].cards.length === 42", "t.find({ kind: 'card' }).length === 0"] }
  ]
}
```

A pile that loses its last card is gone, and its id with it. Look piles up by name when you need them (`stock(t)` above) and be ready for `undefined`.

## 5. A score everyone can see

`t.data.score` holds the truth; `t.public.badges` shows it beside each player's name. The die's result is read after the roll: `t.item(id).f` is the face index, and a default die's face `k` shows `k + 1` pips.

```json box=race
{
  "name": "Race to ten",
  "pieces": [{ "id": "die", "name": "Die", "kind": "die", "w": 80 }],
  "setup": [{ "piece": "die", "at": "center" }],
  "rules": "rules.js"
}
```

```js rules=race
(() => {
  const TARGET = 10;
  const nameOf = (t, p) => t.players().find((x) => x.id === p)?.name ?? 'A player';
  /** The score beside each player's name, and whose turn it is. */
  function show(t) {
    t.public.badges = Object.fromEntries(t.players().map((p) => [p.id, `· ${t.data.score[p.id] ?? 0}`]));
    t.public.turn = t.data.over ? null : t.data.turn;
  }
  function start(t) {
    Object.assign(t.data, { score: {}, turn: t.players()[0].id, over: false });
    t.public.winners = []; // takes the 🏆 away
    show(t);
  }

  return {
    name: 'Race to ten',
    strict: true,
    allow: ['roll'],
    setup(t) { if (!t.data.score) start(t); else show(t); },
    validate(t, a) {
      if (t.data.over) return 'The game is over — press New game';
      if (a.p !== t.data.turn) return 'Not your turn';
    },
    onAction(t, a) {
      if (a.t !== 'roll') return;
      const d = t.data, points = t.item(a.ids[0]).f + 1; // face 0 shows one pip
      d.score[a.p] = (d.score[a.p] ?? 0) + points;
      if (d.score[a.p] >= TARGET) {
        d.over = true;
        t.win(a.p, `${nameOf(t, a.p)} wins with ${d.score[a.p]}`);
      } else d.turn = t.nextSeat(a.p);
      show(t);
    },
    buttons(t) { return t.data.over ? [{ id: 'new', label: 'New game' }] : []; },
    onButton(t, id) { if (id === 'new' && t.data.over) start(t); },
    onJoin(t) { show(t); },
  };
})()
```

```json scenario=race
{
  "players": ["Ann", "Bob"],
  "seed": 4,
  "steps": [
    {"as": "Bob", "act": {"t": "roll", "ids": [{ "kind": "die" }]}, "refused": "Not your turn"},
    {"as": "Ann", "act": {"t": "roll", "ids": [{ "kind": "die" }]}, "expect": ["data.score[P.Ann] === t.find({ kind: 'die' })[0].f + 1", "pub.badges[P.Ann] === '· ' + data.score[P.Ann]", "pub.turn === P.Bob"]},
    {"as": "Bob", "act": {"t": "roll", "ids": [{ "kind": "die" }]}, "expect": "pub.turn === P.Ann"},
    {"as": "Ann", "act": {"t": "roll", "ids": [{ "kind": "die" }]}},
    {"as": "Bob", "act": {"t": "roll", "ids": [{ "kind": "die" }]}},
    {"note": "with seed 4 Ann's third roll brings her to 10", "as": "Ann", "act": {"t": "roll", "ids": [{ "kind": "die" }]}, "expect": ["data.over === true && data.score[P.Ann] === 10", "pub.winners[0] === P.Ann && pub.turn === null", "last.said[0] === 'Ann wins with 10'", "view('Bob').buttons[0].label === 'New game'"]},
    {"as": "Bob", "act": {"t": "roll", "ids": [{ "kind": "die" }]}, "refused": "The game is over — press New game"},
    {"note": "anyone starts the rematch", "as": "Bob", "press": "New game", "expect": ["data.over === false && Object.keys(data.score).length === 0", "pub.winners.length === 0 && pub.turn === P.Ann", "view('Ann').buttons.length === 0"]}
  ]
}
```

## 6. The end of the game and a rematch

The script of recipe 5 also ends the game. The parts that matter:

```js fragment
({
  onAction(t, a) {
    // … when someone has won:
    t.data.over = true;
    t.win(a.p, 'Ann wins with 10');       // 🏆 on the seat, a banner on every screen, a log line
  },
  validate(t, a) { if (t.data.over) return 'The game is over — press New game'; },
  buttons(t) { return t.data.over ? [{ id: 'new', label: 'New game' }] : []; },
  onButton(t, id) {
    if (id !== 'new' || !t.data.over) return;
    Object.assign(t.data, { score: {}, over: false });
    t.public.winners = [];                // takes the 🏆 away
  },
})
```

`t.win` only announces. The game stops because the script's own `over` flag makes `validate` refuse. A rematch that needs the pieces back in place removes them and lays the box out again: `t.remove(t.find({ kind: 'piece' }).map((x) => x.id))`, then `t.layout(boxId)` with `boxId` from `t.boxes()` — or moves each piece home, as the Nine Men's Morris example does ([examples/morris](examples/morris/rules.js)).

## 7. Phases

One field, `t.data.phase`, and every hook looks at it. `buttons` runs after every action, so the buttons follow the phase by themselves. A button with `pid` is shown to that player alone and refused from anyone else.

```js rules=phases
(() => {
  const deck = (t) => t.find({ kind: 'pile', name: 'Standard' })[0];

  return {
    name: 'Phases',
    strict: true,
    allow: ['play'],
    setup(t) { t.data.phase ??= 'deal'; },
    validate(t, a) {
      if (t.data.phase !== 'play') return 'Wait for the deal';
    },
    /** One button per phase. The dealing is the host's alone: `pid` shows a button to one player. */
    buttons(t) {
      return t.data.phase === 'deal' ? [{ id: 'deal', label: 'Deal 3 each', pid: t.hostId }] : [{ id: 'end', label: 'End the round' }];
    },
    onButton(t, id) {
      const d = t.data;
      if (id === 'deal' && d.phase === 'deal') {
        t.shuffle(deck(t).id);
        t.dealToAll(deck(t).id, 3);
        d.phase = 'play';
        t.say('Play your cards');
      } else if (id === 'end' && d.phase === 'play') {
        d.phase = 'deal';
        t.say('The round is over');
      }
    },
  };
})()
```

```json scenario=phases
{
  "players": ["Ann", "Bob"],
  "steps": [
    { "note": "the deal button is the host's", "expect": "view('Ann').buttons[0].label === 'Deal 3 each' && view('Bob').buttons.length === 0" },
    { "as": "Bob", "act": { "t": "rulesBtn", "id": "deal" }, "refused": "not available to you" },
    { "as": "Ann", "press": "Deal 3 each", "log": "Play your cards", "expect": ["data.phase === 'play' && hand('Bob').length === 3", "view('Bob').buttons[0].label === 'End the round'"] },
    { "as": "Bob", "act": { "t": "play", "idx": 0, "d": "=hand('Bob')[0].d", "i": "=hand('Bob')[0].i", "x": 600, "y": 300, "up": true }, "expect": "hand('Bob').length === 2" },
    { "as": "Bob", "press": "End the round", "expect": "data.phase === 'deal'" },
    { "as": "Bob", "act": { "t": "play", "idx": 0, "d": "=hand('Bob')[0].d", "i": "=hand('Bob')[0].i", "x": 600, "y": 300, "up": true }, "refused": "Wait for the deal" }
  ]
}
```

## 8. Simultaneous hidden choices, then a reveal

Each player gets a question on their own screen. The answers go into `t.data`, which no browser but the host's ever holds. Until the last one is in, the script says only *that* someone chose.

```js rules=choose
(() => {
  const BEATS = { Rock: 'Scissors', Scissors: 'Paper', Paper: 'Rock' };
  const nameOf = (t, p) => t.players().find((x) => x.id === p)?.name ?? 'A player';
  /** A new round: every seated player is asked, each on their own screen. */
  function round(t) {
    t.data.choice = {};
    for (const p of t.players()) t.ask(p.id, { id: 'throw', prompt: 'Rock, paper or scissors?', options: Object.keys(BEATS) });
  }

  return {
    name: 'Rock, paper, scissors',
    setup(t) { if (!t.data.choice) round(t); },
    onAnswer(t, p, id, value) {
      const d = t.data;
      d.choice[p] = value;                    // t.data is the script's alone: nobody's screen receives it
      const waiting = t.players().filter((x) => !(x.id in d.choice));
      if (waiting.length) return t.say(`${nameOf(t, p)} has chosen`); // say THAT, never WHAT
      const [a, b] = Object.keys(d.choice);   // everyone is in: now it may be told
      t.say(Object.entries(d.choice).map(([q, v]) => `${nameOf(t, q)}: ${v}`).join(', '));
      const winner = BEATS[d.choice[a]] === d.choice[b] ? a : BEATS[d.choice[b]] === d.choice[a] ? b : null;
      t.announce(winner ? `${nameOf(t, winner)} wins the round` : 'A draw');
      d.done = true;
    },
    buttons(t) { return t.data.done ? [{ id: 'again', label: 'Again' }] : []; },
    onButton(t, id) { if (id === 'again' && t.data.done) { t.data.done = false; round(t); } },
  };
})()
```

```json scenario=choose
{
  "players": ["Ann", "Bob"],
  "steps": [
    { "expect": "view('Ann').asks.length === 1 && view('Bob').asks.length === 1" },
    { "as": "Ann", "answer": "Rock", "log": "Ann has chosen",
      "expect": ["view('Ann').asks.length === 0 && view('Bob').asks.length === 1", "!last.lines.some((l) => l.includes('Rock'))", "!JSON.stringify(view('Bob')).includes('Rock\"}')"] },
    { "note": "the host's tab reloads: Bob's question and Ann's choice are both still there", "reload": true, "expect": "view('Bob').asks[0].id === 'throw' && data.choice[P.Ann] === 'Rock'" },
    { "as": "Bob", "answer": "Paper", "log": "Ann: Rock, Bob: Paper", "expect": "last.said[0] === 'Bob wins the round' && view('Ann').buttons[0].label === 'Again'" },
    { "as": "Ann", "press": "Again", "expect": "view('Ann').asks.length === 1 && Object.keys(data.choice).length === 0" }
  ]
}
```

A question survives a reload of the host's tab, and so does `t.data`: the scenario reloads between the two answers.

## 9. Hidden hands and racks

Two places hide a piece from the other players without any code: a **hand** (the row at the bottom of each player's own screen) and a **private zone** of a board. Both need the piece type to have a `back`; a hand also needs `"hand": true` (a `tile` has it by default).

```json box=rack
{
  "name": "Racks",
  "table": { "shape": "rect", "w": 900, "h": 900 },
  "seats": [{ "id": "red", "name": "Red", "edge": "bottom" }, { "id": "blue", "name": "Blue", "edge": "top" }],
  "backs": [{ "id": "blank", "color": "#e7d3a8" }],
  "pieces": [
    { "id": "mat", "kind": "board", "w": 600, "faces": [{ "color": "#14532d" }],
      "zones": [
        { "id": "red", "poly": [[100, 480], [500, 480], [500, 580], [100, 580]], "owner": "seat:red", "private": "reveal", "label": "rack" },
        { "id": "blue", "poly": [[100, 20], [500, 20], [500, 120], [100, 120]], "owner": "seat:blue", "private": "reveal", "label": "rack" }
      ] },
    { "id": "tile", "name": "Tile", "kind": "tile", "w": 64, "back": "blank", "faces": ["A", "B", "C", "D", "E", "F"] }
  ],
  "setup": [
    { "piece": "mat", "at": "center" },
    { "bag": [{ "t": "tile", "n": 4 }, "tile", "tile"], "at": [418, 418], "name": "Tiles" }
  ],
  "rules": "rules.js"
}
```

```js rules=rack
(() => {
  const RACK = { red: 490, blue: 30 }; // the y of each rack's tiles, measured on the mat (its zones are in game.json)
  const seatOf = (t, p) => t.players().find((x) => x.id === p)?.seatId;

  return {
    name: 'Racks',
    strict: true,
    allow: ['move'], // players may move tiles: the engine lets each move only their own
    buttons() { return [{ id: 'draw', label: 'Draw a tile' }, { id: 'hand', label: 'Draw to hand' }]; },
    onButton(t, id, p) {
      const seat = seatOf(t, p), bag = t.find({ kind: 'bag', name: 'Tiles' })[0], mat = t.find({ kind: 'board' })[0];
      if (!seat || !bag?.of.length) return t.tell(p, 'Nothing to draw');
      if (id === 'hand') return t.pull(bag.id, { to: p }); // the hand: the simplest hidden place
      // onto the player's rack: a piece that lands in a private zone is hidden from everyone but the zone's owner
      const mine = t.find({ zone: seat }).length;
      t.pull(bag.id, { at: { x: mat.x + 110 + 70 * mine, y: mat.y + RACK[seat] } });
    },
  };
})()
```

```json scenario=rack
{
  "players": ["Ann", "Bob"],
  "steps": [
    {"as": "Ann", "press": "Draw a tile", "expect": ["t.find({ zone: 'red' }).length === 1 && t.find({ zone: 'red' })[0].owner === 'seat:red'", "'f' in view('Ann').items[id({ zone: 'red' })]", "!('f' in view('Bob').items[id({ zone: 'red' })])", "t.canSee(P.Ann, id({ zone: 'red' })) && !t.canSee(P.Bob, id({ zone: 'red' }))", "last.lines.every((l) => l.includes('drew a piece from the bag Tiles'))"], "note": "Ann's tile lies on her rack: she sees its letter, Bob sees its back, and the log names no letter"},
    {"as": "Bob", "press": "Draw to hand", "expect": ["hand('Bob').length === 1 && view('Ann').hand.length === 0"]},
    {"note": "Bob cannot take Ann's tile", "as": "Bob", "move": {"zone": "red"}, "to": [450, 450], "refused": true},
    {"note": "Ann plays her tile to the middle: it leaves the rack and everyone sees it", "as": "Ann", "move": {"zone": "red"}, "to": [450, 330], "expect": ["t.find({ zone: 'red' }).length === 0", "t.find({ type: 'tile' }).every((x) => 'f' in view('Bob').items[x.id])"]}
  ]
}
```

The zones are `"private": "reveal"`: a tile dragged out of the rack is shown to all. With `"keep"` it would stay face down until turned over. Players can also drag their own tiles into and out of their rack by hand; the engine applies the same hiding.

A rack belongs to its seat, not to a person: whoever sits there sees the tiles, and strict rules do not stop sitting down and standing up. If that matters in your game, refuse it while the tiles are in play: `validate(t, a) { if (a.t === 'seat' && t.data.playing) return 'Keep your seat until the game is over'; }`.

## 10. Dice, open and under a cup

A die with a `back` can be hidden. Order matters: hide the die, then roll it. A die rolled in the open and hidden afterwards was seen.

```json box=dice
{
  "name": "Dice",
  "backs": [{ "id": "cup", "color": "#111827", "label": "?" }],
  "pieces": [{ "id": "die", "name": "Die", "kind": "die", "w": 70, "back": "cup" }],
  "setup": [{ "piece": "die", "at": "center", "count": 2, "spread": [90, 0] }],
  "rules": "rules.js"
}
```

```js rules=dice
({
  name: 'Dice',
  strict: true, // the dice are rolled by the buttons alone
  buttons() { return [{ id: 'open', label: 'Roll openly' }, { id: 'cup', label: 'Roll under my cup' }, { id: 'lift', label: 'Lift the cup' }]; },
  onButton(t, id, p) {
    const dice = t.find({ kind: 'die' });
    if (id === 'open') {
      for (const die of dice) t.reveal(die.id);
      t.data.total = dice.reduce((sum, die) => sum + t.roll(die.id) + 1, 0); // t.roll returns the face index: 0 shows one pip
      t.say(`Total ${t.data.total}`);
    } else if (id === 'cup') {
      for (const die of dice) t.hide(die.id, [p]); // hide FIRST: only p sees these dice from here on…
      for (const die of dice) t.roll(die.id);      // …so only p sees what they roll
      t.secret[p] = { text: `You rolled ${t.find({ kind: 'die' }).map((die) => die.f + 1).join(' and ')}` }; // a private note on p's screen
    } else {
      for (const die of dice) t.reveal(die.id);
      for (const q of t.players({ all: true })) delete t.secret[q.id];
    }
  },
})
```

```json scenario=dice
{
  "players": ["Ann", "Bob"],
  "steps": [
    { "note": "an open roll: everyone sees the faces, and the log names them", "as": "Ann", "press": "Roll openly",
      "expect": ["t.find({ kind: 'die' }).every((x) => 'f' in view('Bob').items[x.id])", "data.total === t.find({ kind: 'die' }).reduce((n, x) => n + x.f + 1, 0)", "last.lines.some((l) => /rolled [1-6]/.test(l))"] },
    { "note": "under the cup: Bob alone sees the faces; the log has no numbers", "as": "Bob", "press": "Roll under my cup", "log": "rolled a hidden die",
      "expect": ["t.find({ kind: 'die' }).every((x) => 'f' in view('Bob').items[x.id] && !('f' in view('Ann').items[x.id]))",
                 "!last.lines.some((l) => /[1-6]/.test(l))",
                 "view('Bob').secret.text.startsWith('You rolled') && !view('Ann').secret"] },
    { "as": "Ann", "press": "Lift the cup", "expect": ["t.find({ kind: 'die' }).every((x) => 'f' in view('Ann').items[x.id])", "!view('Bob').secret"] }
  ]
}
```

`t.secret[p] = { text }` puts a note on one player's screen. The script may read hidden dice freely (`die.f`), but whatever it then writes to the log, a banner, a badge or a button label is public. A complete game on this pattern: [examples/liars-dice](examples/liars-dice/rules.js).

## 11. Captures

Pieces belong to seats (`"owner": "seat:red"`), so the engine already refuses a player who drags the other side's piece. `validate` checks the move; `onAction` runs once the piece has landed and removes what stood there.

```json box=capture
{
  "name": "Capture",
  "table": { "shape": "rect", "w": 800, "h": 800 },
  "seats": [{ "id": "red", "name": "Red", "edge": "bottom" }, { "id": "blue", "name": "Blue", "edge": "top" }],
  "pieces": [
    { "id": "board", "kind": "board", "w": 300, "primary": true, "grid": { "type": "square", "cols": 3, "rows": 3, "cell": 100, "labels": "chess" } },
    { "id": "man", "name": "Man", "kind": "token", "stack": "none", "faces": [{ "color": "#c0392b", "name": "Red man" }, { "color": "#2563eb", "name": "Blue man" }] }
  ],
  "setup": [
    { "piece": "board", "at": "center" },
    { "piece": "man", "at": "a1", "f": 0, "owner": "seat:red" },
    { "piece": "man", "at": "c1", "f": 0, "owner": "seat:red" },
    { "piece": "man", "at": "b2", "f": 1, "owner": "seat:blue" },
    { "piece": "man", "at": "c3", "f": 1, "owner": "seat:blue" }
  ],
  "rules": "rules.js"
}
```

```js rules=capture
(() => {
  const show = (t) => { t.public.badges = Object.fromEntries(t.players().map((p) => [p.id, `· took ${t.data.taken[p.seatId] ?? 0}`])); };

  return {
    name: 'Capture',
    strict: true,
    allow: ['move'],
    setup(t) { t.data.taken ??= {}; show(t); },
    validate(t, a) {
      if (!a.from || !a.to) return 'Stay on the board';
      const mover = t.item(a.id), target = t.at(a.to)[0];
      if (t.distance(a.from, a.to) !== 1) return 'One square in any direction';
      if (target && target.owner === mover.owner) return 'Your own man is there';
    },
    /** The move has landed. Whatever else stands on that square is captured. */
    onAction(t, a) {
      const seat = t.item(a.id).owner.slice(5); // 'seat:red' → 'red'
      for (const other of t.at(a.to)) {
        if (other.id === a.id) continue;
        t.remove(other.id);
        t.data.taken[seat] = (t.data.taken[seat] ?? 0) + 1;
      }
      show(t);
    },
  };
})()
```

```json scenario=capture
{
  "players": ["Ann", "Bob"],
  "steps": [
    { "as": "Ann", "move": "a1", "to": "c1", "refused": "One square in any direction" },
    { "as": "Ann", "move": "a1", "to": "b1", "expect": "t.at('b1').length === 1 && t.find({ type: 'man' }).length === 4" },
    { "note": "Ann cannot move onto her own man", "as": "Ann", "move": "b1", "to": "c1", "refused": "Your own man is there" },
    { "note": "Bob cannot move Ann's man: the engine knows who owns what", "as": "Bob", "move": "b1", "to": "a1", "refused": "That belongs to Red" },
    { "note": "Ann takes the man on b2", "as": "Ann", "move": "b1", "to": "b2",
      "expect": ["t.at('b2').length === 1 && t.at('b2')[0].owner === 'seat:red'", "t.find({ type: 'man' }).length === 3", "data.taken.red === 1 && pub.badges[P.Ann] === '· took 1'"] }
  ]
}
```

The men have `"stack": "none"`: tokens stack by count by default, and a red man dropped on a red man would merge into one piece showing ×2.

## 12. A game for any number of players

In `game.json`: no `seats`, a `players` range, and `forEachSeat`, which lays its entries out once for every player seated when the box is set up, each in front of that player and owned by them. In the script: never assume two players. Take the list from `t.players()` when the game starts, keep it in `t.data`, and handle the two things that happen at real tables — someone leaves on their turn, and someone arrives in mid-game.

```json box=anyn
{
  "name": "Any number",
  "players": [2, 6],
  "pieces": [
    { "id": "pawn", "name": "Pawn", "kind": "token", "shape": "pawn", "w": 50, "h": 64, "faces": [{ "color": "#f8fafc" }] },
    { "id": "coin", "name": "Coin", "kind": "token", "faces": [{ "color": "#fbbf24" }] }
  ],
  "setup": [
    { "forEachSeat": [
      { "piece": "pawn", "at": { "seat": [0, 160] }, "owner": "seat" },
      { "piece": "coin", "at": { "seat": [70, 160] }, "n": 3, "owner": "seat" }
    ] }
  ],
  "rules": "rules.js"
}
```

```js rules=anyn
(() => {
  /** The players still in the game, clockwise from the bottom of the table. */
  const playing = (t) => t.players().filter((p) => t.data.in.includes(p.id));
  const show = (t) => { t.public.turn = t.data.turn; };
  /** The turn goes to the next player in the game who is online. */
  function pass(t) {
    const list = playing(t), k = list.findIndex((p) => p.id === t.data.turn);
    const next = [...list.slice(k + 1), ...list.slice(0, k + 1)].find((p) => p.online);
    t.data.turn = next?.id ?? null;
    show(t);
  }

  return {
    name: 'Any number',
    setup(t) {
      if (!t.data.in) {
        t.data.in = t.players().map((p) => p.id); // whoever is seated when the game starts is in it
        t.data.turn = t.data.in[0];
      }
      show(t);
    },
    buttons(t) { return t.data.turn ? [{ id: 'pass', label: 'End my turn', pid: t.data.turn }] : []; },
    onButton(t, id, p) { if (id === 'pass' && p === t.data.turn) pass(t); },
    /** Someone left: if it was their turn, the game must not wait for them. */
    onLeave(t, p) { if (p === t.data.turn) pass(t); },
    /** Someone came: a player of this game takes their place again; a newcomer watches this game. */
    onJoin(t, p) {
      if (!t.data.in.includes(p)) t.tell(p, 'A game is running — you are in the next one');
      else if (!t.data.turn) { t.data.turn = p; show(t); }
    },
  };
})()
```

```json scenario=anyn
{
  "players": ["Ann", "Bob", "Cy"],
  "steps": [
    { "note": "forEachSeat laid out one pawn and one stack of coins for each of the three", "expect": ["t.find({ type: 'pawn' }).length === 3 && t.find({ type: 'coin' }).length === 3", "t.find({ type: 'pawn', owner: P.Cy }).length === 1"] },
    { "note": "three players sit clockwise from the bottom: Ann, Cy, Bob", "expect": "t.players().map((p) => p.name).join() === 'Ann,Cy,Bob' && pub.turn === P.Ann" },
    { "as": "Ann", "press": "End my turn", "expect": "pub.turn === P.Cy && view('Ann').buttons.length === 0 && view('Cy').buttons.length === 1" },
    { "note": "Cy leaves on his turn: the turn moves on", "leave": "Cy", "expect": "pub.turn === P.Bob" },
    { "as": "Bob", "press": "End my turn", "expect": "pub.turn === P.Ann" },
    { "note": "Cy is back, and still in the game", "join": "Cy" },
    { "as": "Ann", "press": "End my turn", "expect": "pub.turn === P.Cy" },
    { "note": "a fourth player arrives in mid-game", "join": "Dee", "expect": "last.notes.Dee[0].includes('you are in the next one') && data.in.length === 3" }
  ]
}
```

Seats without names are spread around the table as players arrive, so the clockwise order is not the order of arrival: with three players it is first, third, second. Take the order from `t.players()`, never from who joined when.
