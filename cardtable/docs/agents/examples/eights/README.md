# Crazy Eights — a card game with rules

Traditional game, public domain. One image, the cards' back, drawn for this example; the faces are rank-and-suit cards the app draws.

- `game.json` — one deck of 52 cards (`{"r": "A", "s": "♠"}` …) and a `setup` that lays it out shuffled; no seats are named, so 2 to 4 players sit where they like.
- `art/back.svg`, `art/back.png` — the back: a lattice written as SVG and turned into a 400 × 560 PNG (in this folder: `node ../../../../tools/svg2png.js art/back.svg art/back.png 400`). Only the PNG is in the box.
- `rules.js` — `strict: true` and a `handle` hook that performs the two moves of the game itself (play a hand card, draw from the Stock) and refuses the rest with a reason. An eight asks its player for a suit (`t.ask` with `options`). Rounds won show as ★ on the seats (`t.public.badges`); a New round button deals again.
- `scenario.json` — three players: the deal, what a guest can and cannot see, refusals, a draw, a play, a host reload, a player leaving.

Check it: `node cardtable/tools/box.mjs check cardtable/docs/agents/examples/eights`
