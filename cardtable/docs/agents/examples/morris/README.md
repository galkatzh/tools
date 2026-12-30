# Nine Men's Morris — a board game with full, strict rules and a question

Traditional game, public domain. No images: the board is drawn from its 24 `spaces` and the `links` between them.

- `game.json` — the board (spaces `a7`…`g1` in the usual notation, joined by links), white and black men as tokens, a supply of each owned by its seat, and `"rules": "rules.js"`.
- `rules.js` — `strict: true` with `allow: ['take', 'move']`: nothing but taking a man from your supply or dragging a man is possible, and `validate` judges those two. After a mill, `t.ask` asks the mover which opposing man to remove (`pick: 'item'`); `onSelect` hints the legal points; `t.win` ends the game; a New game button resets it.
- `scenario.json` — all eighteen placements with one mill and its question, refusals of each kind, a host reload in mid-game, and the first moves of the move phase.

State is kept by seat id (`white`, `black`) in `t.data`, never in script variables, so reloads and a change of who sits where are harmless.

Check it: `node cardtable/tools/box.mjs check cardtable/docs/agents/examples/morris`
