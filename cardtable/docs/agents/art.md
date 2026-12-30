# Art without an artist

A game box needs no image at all. This page says what the app draws by itself, when an image is worth making, how to make one from a shell, and what the limits are.

Rule for everything you bundle: **your own work or public domain.** No commercial game's name, pictures, icons, board layout or rule wording. Traditional games (chess, draughts, dominoes, mancala, card games played with a standard deck) are public domain; their modern branded editions are not. Do not download art; draw it.

## 1. What the app draws for you

Everything in this section is plain `game.json` ([game-json.md](game-json.md)). Start here, and stop here if the game reads well.

| You need | Use | Looks like |
|---|---|---|
| Counters in several colours | `"kind": "token"`, a face with `color` | a flat disc; equal ones stack with a ×N badge |
| A piece with a letter, number or symbol | a face with `color` and `label` (at most 8 characters) | large centred text. Any Unicode character works: `♞`, `★`, `→`, `½`, `♥` |
| Chess-like figures | `label` with `♔♕♖♗♘♙` / `♚♛♜♝♞♟`, and `"upright": true` | the symbol, upright for every player |
| Pawns and people | `"shape": "pawn"` or `"meeple"`, a face with `color` | a silhouette in that colour |
| Hex tiles, round-cornered tiles | `"shape": "hex"`, `"round"` | the outline, filled |
| Dice | `"kind": "die"` | pips 1–6; other faces as `faces: ["A", "B", …]` or `{ "pips": n }` |
| Dominoes | faces with `"pips": [a, b]`, `w` twice `h` | two pip halves |
| Tiles with a letter and a small value | a face with `label` and `text` | the label, the text small under it |
| A hidden side | a `back` with `color` and maybe `label: "?"` | one flat back for all types that share it |
| Cards with rules text | a deck card with `name` and `text` (and `color`, `bg`) | a text card: the name on top, the text below |
| Standard playing cards | a deck card with `r` and `s`, or the room's own standard deck | the usual faces |
| A chequered board | a board with `grid.draw: "checker"` and `colors` | squares in two colours |
| A lined board (go, morris, draughts lines) | `grid.snap: "point"`, `grid.draw: "lines"`; or `spaces` with `links` | points and the lines between them |
| Special squares | `grid.fills` (single cells in a colour), `grid.marks` (dots) | |
| A track, a star, an irregular map | `spaces` (dots, rings, triangles, rectangles, with labels) and `links` | marks joined by lines |
| Areas: a rack, a home, a discard area | `zones` with `color` and `label` | a tinted outline with its label |
| Table colour | `table.felt` | |

Three habits make label art read well:

- **Contrast.** The label's colour is chosen by the app for the face colour, dark on light and light on dark. Mid-tones (`#808080`) read badly: use clearly light or clearly dark face colours.
- **Colour is not enough.** Players may be colour-blind and phones are small. Give the two sides different labels or shapes as well as different colours.
- **Upright.** Across the table a label is upside down. Give a type with letters or numbers `"upright": true`.

The pieces and boards of all four examples ([noughts](examples/noughts/README.md), [eights](examples/eights/README.md), [morris](examples/morris/README.md), [liars-dice](examples/liars-dice/README.md)) are drawn this way; the only image file among them is the card back of eights.

## 2. When to make an image

Make one when a label cannot say it: an illustrated board (a map), a piece whose picture matters, a card back with a pattern. One image per piece type or per card is the unit: `"img": "art/knight.png"` on a face, `"file": "art/sun.png"` on a card, `"back": "art/back.png"` on a deck.

A board image replaces the board's flat colour; the grid, spaces and zones are still drawn over it unless you say `"draw": "none"` and give the spaces `"mark": "none"`. Draw the board image in the board's proportions (`w` × `h`) and compute `grid.x`, `grid.y` and `cell` in board units, not pixels: a 600-unit board drawn as a 1200-pixel image has 2 pixels per unit.

## 3. Formats, sizes, limits

| | |
|---|---|
| Formats | PNG, JPEG, WebP, GIF (redrawn as a still picture). Told by the file's bytes, not its name. **SVG is refused.** |
| Transparency | Kept. Use it for pieces that are not rectangles. |
| What the app keeps | It redraws every image: at most **560 pixels** on the long side for a piece or card, **2048** for a board's images, and at most 2 MB each. |
| So draw | pieces and cards 2 to 4 times their size in table units, up to 560 px (a 100 × 140 card: 400 × 560); boards up to 2048 px. Larger only costs upload time. |
| Refused | an image over 4096 px on a side or over 16 million pixels; a file over 16 MB |
| A whole box | at most 2,000 images, 48 MB of images, a `.zip` of 64 MB |

Small boxes load fast for every player who joins: prefer 20 kB PNGs to 2 MB photographs.

## 4. Making images from a shell

The surest tool on a plain machine is the one the tests already need: a browser. Write the picture as SVG — text you can generate — and let Chromium draw it to a PNG:

The two paths are read from the folder you run it in, like any command's: here the repository's root, for a game in `my-game/`.

```sh
node cardtable/tools/svg2png.js my-game/art/star.svg my-game/art/star.png 240
```

It prints `drew     my-game/art/star.png (240 × 240 px, 16,022 bytes)`. The third argument is the PNG's width in pixels; the height follows the SVG's proportions. The background is transparent where the SVG paints nothing. It needs what step C of [checking.md](checking.md) needs: `cd cardtable/tests && npm install`, and Playwright's Chromium.

An SVG for a round piece, 100 units across:

```text
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <circle cx="50" cy="50" r="48" fill="#1d4ed8" stroke="#0f172a" stroke-width="4"/>
  <path d="M50 14 L59 40 L87 40 L64 56 L73 83 L50 66 L27 83 L36 56 L13 40 L41 40 Z" fill="#fde047"/>
</svg>
```

Advice for SVG that survives a phone screen:

- A `viewBox`, no fixed pixel size; shapes with thick strokes (4 of 100 units and more); few colours; no detail under 5 units.
- Text inside an SVG uses whatever font the machine has. Prefer shapes, or put the text in the face's `label` and let the app draw it.
- A set of pieces: generate the SVG files in a loop (a shell `for`, a few lines of Node or Python that write text), one file per piece, then convert each.
- Keep the `.svg` sources in the box folder beside the PNGs. `pack` leaves them out of the `.zip`, and the checker does not warn about them.

Other tools, if the machine happens to have them: ImageMagick (`convert -size 200x200 xc:none -fill '#c0392b' -draw 'circle 100,100 100,4' disc.png` draws a red disc on a transparent square; version 7 calls the command `magick`), Python with Pillow, Inkscape. None is needed.

Then check: `node cardtable/tools/box.mjs check FOLDER` must list every image under `files` — an image it does not list is one `game.json` does not name — and step C of [checking.md](checking.md) must show them on the screenshots: only the real app decodes an image.
