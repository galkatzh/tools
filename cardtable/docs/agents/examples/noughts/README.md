# Noughts and Crosses — a box with no rules

The smallest useful game box: one `game.json`, no images, no script. Traditional game, public domain.

- `game.json` — a 3 × 3 board (a `grid` with chess-style addresses `a1`…`c3`), two token types drawn from a colour and a label, two named seats, and a `setup` that lays the board in the centre and gives each seat a supply of its pieces.
- `scenario.json` — what the checker plays: both players take pieces from their supply, a piece is moved by hand, and the engine refuses a player who touches the other seat's pieces.

Nothing enforces turns or three-in-a-row: the engine only knows who owns what. Players agree on the rest, as at a real table.

Check it: `node cardtable/tools/box.mjs check cardtable/docs/agents/examples/noughts`

Pack it for upload: `node cardtable/tools/box.mjs pack cardtable/docs/agents/examples/noughts /tmp/noughts.zip`
