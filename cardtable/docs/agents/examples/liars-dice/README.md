# Liar's Dice — hidden information and private areas

Traditional game, public domain. No images: dice show pips, their hidden side is a dark face with a "?".

- `game.json` — four named seats (2 to 4 players), one mat board with a private zone in front of each seat (`"private": "keep"`, `"owner": "seat:south"` …), and five dice per seat laid in its zone: a die set down in a private zone turns face down for everyone but the zone's owner. A die can hide because its type has a `back`. The dice lie 270 units in from the edge (`{"seat": [-132, 220]}`: a seat's point is 50 in from its edge), clear of the seat's name and of the rules' buttons, which a phone draws over the middle of the player's own edge.
- `rules.js` — `strict: true` with no `allow`: players cannot touch the dice at all. The mover gets buttons (`pid` on a button shows it to one player); a bid is two questions (a number, then a face); "Call liar" reveals every die (`t.reveal`), and the next round hides (`t.hide`) and rolls (`t.roll`) them again. `validate` keeps everyone in their seat while dice are in play (a seat's secrets pass to whoever takes it), "New game" deals a rematch (`t.layout`), and an absent player's turn can be skipped.
- `scenario.json` — checks from each player's own view that the other's dice stay hidden, through a bid, a raise, a host reload with a question pending, a call, the next round and a refused attempt to stand up. `scenario-end.json` plays to the win, the rematch and a skipped turn: give it as the checker's second argument.

Check it: `node cardtable/tools/box.mjs check cardtable/docs/agents/examples/liars-dice`
