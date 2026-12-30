# Card Table: security

Card Table is a tabletop in the browser with no server of its own. One
player's tab (the host) holds the game; the other players' tabs connect to
it directly. This page says who is trusted with what, what the app promises
and what it does not, what protects it, and what the security audit of
December 2026 found and changed.

It is written for players, for people who write games for the table, and for
whoever maintains the code. File and line references are to the files in
this folder (`cardtable/`), as they stand after the audit; the numbered
decisions (D323 to D334) are in [SPEC.md](SPEC.md), section 9. Every command
below is run from `cardtable/tests` (see [tests/README.md](tests/README.md)
for the one-time install).

## 1. Who is trusted with what

**The short version.** Trust the host with the game, as you trust the dealer
at a home game: the host's browser sees every hidden card. Trust a rules
script as much as the host who switched it on. Trust nobody else with
anything: not the other players, not a game box, not an image, not a link.

| Party | What it can do | What it cannot do |
|---|---|---|
| **The host** (the tab that opened the table) | See everything on its table: every hand, every face-down card, every hidden piece, the order of every pile. Decide every outcome: it applies the actions, and it can run other code than the app's. Learn each player's IP address, name and player id. | Reach past the game into a guest's browser. What a host sends is checked for shape before a guest's page draws it (D323), so a host cannot run script in a guest's page. It cannot take a player's seat at another table: a seat key is good for one table (D325). It cannot read a guest's storage or files. |
| **A guest** (a player with a seat) | See the public table, its own hand, and what the rules tell it. Act as itself: move, play, chat, rename itself, add a deck or a game box within the size limits. Learn the other players' IP addresses. | See another player's hand, a face-down card or a hidden piece (the host never sends them). Act as another player or as the host: a seat is bound to a key only its browser holds, and host messages are signed. Switch the rules on or off, set up or reset a box, clear the table (host only). Flood the host: actions are rate-limited per player and per connection. |
| **A watcher** (a guest without a seat) | What a guest can, with nothing dealt to it. | What a guest cannot. Treat a watcher as a guest. |
| **A rules script** (📜, switched on by the host) | See the whole table, hidden cards included, and change it within the engine's checks. Tell any player anything (`t.tell`, a hint, `t.secret`, the log), so it can reveal what it sees. Slow the game by up to the watchdog's limit per action before it is stopped. | Use the network, storage or other browser features: it runs in a Worker stripped to a reviewed list of globals, under the page's policy (D330). Speak in a player's name, rename a player, or change the rules' code: the host page checks every change again. Load script from, or send anything to, a server of its author's: only this site's own files, the page's own library files and ports of the player's own computer (127.0.0.1, which the terminal bridge needs) are in its reach. Keep the table from opening by crashing the tab while one of its jobs runs (D332). |
| **A game box** (`game.json` or a zip, from the host or a guest) | Put pieces, boards, decks and a setup on the table, within the caps. Bring a rules script, which runs only after the host says yes in a dialog that names who added the box. | Run code without that yes. Put markup or script into the page: every text is cleaned and escaped, every image re-encoded. Lay out more than a table can draw (D326). Hide its real name behind invisible or direction-turning characters (D324). |
| **A deck or an image** | Show a picture or a text on a card. | Carry anything but a plain picture: images are typed by their first bytes, measured from the header before decoding, bounded (4,096 px a side, 16 megapixels, 2 MB), and identified by their hash. |
| **A signalling relay** (public Nostr relays), and the **STUN servers** WebRTC asks for a route | See that a table exists (a hash of its id), the addresses that join it and when. Refuse service. | Read the table's id, the password, the cards or the chat, or speak as the host: the game travels browser to browser, encrypted by WebRTC, and host messages are signed. (That a relay cannot read the id or the password was read in the networking library's code, not tested.) |
| **The library CDN** (`cdn.jsdelivr.net`: the networking library, the QR code, the zip reader) | See that a browser opened Card Table. Serve other code than expected in place of those libraries: such code would run in the page, with everything the page can do. | Nothing stops that from within the page. The page's policy keeps such code from loading more script from elsewhere and from talking to an arbitrary web server over HTTP, but not from using WebRTC or a `wss:` address. Nothing else that CDN hosts can be loaded: the policy names the library files by path. See "Limits that remain". |
| **Another web page** (a site open in another tab, or a page that links here) | Link to Card Table with any address it likes. | Read or change a table (the browser keeps origins apart). Show Card Table inside itself (the app refuses to run in a frame, D331). Make a table without a signed host by writing its own link (D331). Hand a player's seat to a program on their computer by a link alone: the tab asks first (D329). Drive a terminal bridge: every request needs the bridge's token. |
| **Another app on the same site** (this repository's other tools share one origin with Card Table) | Read and change everything Card Table keeps in the browser: saved tables, the host's signing keys, the seat secret. A scripting flaw in any of those apps is a flaw here, and the other way round. | Nothing separates them: only a separate origin would. See "Limits that remain". |
| **The other players at a table you play from a terminal** (`cli.js`, `cli.py`, a bot) | Put words on your terminal: names, chat, card texts, the rules' lines and button names are theirs to write. | Send it escape sequences (clear the screen, set the title, write the clipboard), turn a line around, or start a line of their own that reads as the table's: all of it is stripped or marked (D324). Run anything: the tools pass no table text to a shell or an interpreter. Reach your bridge: it listens on this computer only, and wants its token. |

## 2. What the app guarantees, and what it does not

**It guarantees**, and a suite checks each:

1. *A guest never receives what it may not see.* Hands go only to their
   owner; a pile travels as a count and its top card; a face-down card or a
   hidden piece travels without its identity. `node t-sync-hidden.js`,
   `node t-p2-hidden.js`, `node t-p5-private.js`.
2. *Only the host speaks for the host.* The table's id is the fingerprint
   of the host's signing key, every host message is signed and addressed to
   one connection, and a guest drops anything else (`unseal`, app.js:168).
   An invitation whose id is not such a fingerprint is refused. `node
   t-sec.js`, `node t-audit-page.js` (section 3).
3. *Only a seat's browser plays that seat, and a seat key is worth nothing
   at another table.* `node t-sec.js`, `node t-audit-page.js` (section 2).
4. *Nothing a peer, a deck, a box or a script sends becomes markup or
   script in a page.* Texts are escaped, numbers and colours are checked,
   and a guest folds only well-formed bodies. `node t-audit-page.js`
   (section 1), `node t-final-sec.js`, `node t-p4-attack.js`.
5. *A rules script changes the table only as the engine allows, and never
   in a player's name.* `node t-p3-attack.js`.
6. *A rules script loads nothing from, and sends nothing to, a server of
   its author's choosing, nor any package on the library CDN but the
   page's own libraries: not by `fetch`, `import()`, an image or a
   socket.* `node t-p3-attack.js` (the escapes), `node t-audit-page.js`
   (section 5). A port of the player's own computer (127.0.0.1) stays in
   reach, because the terminal bridge needs it.
7. *A link alone does not hand your seat to a program on your computer.*
   `node t-audit-term.js` (section 3).
8. *Text from the table cannot take over or disguise a terminal.* `node
   t-audit-term.js` (section 2), `node t-final-cli.js`.

**It does not guarantee:**

- *Secrecy from the host.* The host sees everything and decides
  everything. A dishonest host can look at hands, stack a deck, or run
  different rules than the ones shown. No check in a guest's page can
  detect this.
- *Secrecy from an enabled rules script, inside the game.* A script sees
  every hidden card and can tell a player, in ways that look like play.
- *Anonymity.* Players' browsers connect directly, so each learns the
  others' IP addresses. A browser keeps one player id for every table, so
  a host recognises a returning player, and two hosts can tell it is the
  same browser.
- *That a name is a person.* Names are free text. Two players may take the
  same one; only the seat and its colour tell them apart.
- *Availability.* The game lives in the host's tab: when it closes, the
  table pauses. Public relays may be slow or down. Anyone with the
  invitation can join, and an invitation cannot be withdrawn while the
  table runs.
- *Protection from the other apps on the same site, or from someone with
  the device.* Storage is shared across the site and is not encrypted.
- *Safari.* The audit's changes were tested in Chromium and Firefox. They
  could not be run in WebKit on the audit machine.

## 3. Hardening in place

| Protection | Where | Decision |
|---|---|---|
| The host is authenticated: ECDSA P-256 signatures, checked against the table id; a body names the one connection it is for. | app.js:168 (`unseal`), app.js:1724 | before the audit |
| A table id that is no key fingerprint is refused at the door. | app.js:6125 | D331 |
| A seat key is made per table from a secret that never leaves the browser (HMAC-SHA-256). A seat held under the old, shared key moves once, by a proof that does not reveal that key. | app.js:244, app.js:254 (`roomKeys`), app.js:1791 | D325 |
| A guest folds only well-formed items, players, hands and rules; what fails is dropped with a console error. | core.js:2074 (`viewItemProblem`), core.js:2085, core.js:2091 | D323 |
| Every text and number is escaped or checked where it enters markup. | app.js:3733 (`barBtn`), app.js:3740, app.js:3063 (`logRow`) | D323 |
| Invisible and direction-turning characters are stripped from every name and text; a peer's name stands in its own `<bdi>`. | core.js:253 to 254, core.js:333 (`cleanName`), app.js:2736 | D324 |
| A Content-Security-Policy: no inline script; script only from this site and from the library files it names on the CDN, by path and version; connections only to this site, to `wss:` relays and to this computer; no plugins, no forms, no `<base>`. `tests/parse.js` fails a CDN import the policy does not list. | index.html:15 | D330 |
| The rules Worker starts from a blob, so the page's policy is its policy too. It keeps a reviewed list of globals and freezes the built-ins it shares with the engine. | app.js:626 (`WORKER_BOOT`), rules-worker.js | D330, earlier |
| The host page checks again every change a rules script makes, and refuses a bad one whole. | core.js (`checkPatch`) | before the audit |
| A script's `buttons()` and what the page reads from `t.public` are typed; `t.public`, banners and effects are bounded. | core.js:2124 (`rulesPublic`), core.js:2143 (`cleanButtons`), core.js:1485 to 1489 | D327, D328 |
| The board a table draws is bounded (20,000 units). | core.js:991 (`boardLoad`), core.js:1000, core.js:1072, core.js:3172 | D326 |
| A watchdog stops a script that runs too long; a tab that died while a script ran reopens with the rules off. | app.js:869 (`watchStart`), app.js:896, app.js:905, app.js:5683 | earlier, D332 |
| The app does not run inside another page's frame. Hosts that read `_headers` also send `frame-ancestors 'none'`. | boot.js:9, `../_headers` line 20 | D331 |
| A `~cli~` link must name a port of this computer and a plain token, and the tab asks before it connects. | app.js:202, app.js:5981 (`cliAllowed`), index.html:151 | D329 |
| The terminal bridges listen on `127.0.0.1` only, want a random token on every request, and answer a malformed request with an error. | cli.js:107, cli.py | earlier, D329 |
| The terminal tools clean the state they hand a bot and print one safe line at a time. | cli.js:253 to 264, cli.py:350 to 367, cah-bot.py:21 | D324 |
| Uploads: images typed by their first bytes, measured before decoding, re-encoded; zips read as bounded streams, paths checked. | store.js, boxio.js | before the audit |
| Actions are rate-limited per player and per connection; newcomers are admitted at a bounded rate. | app.js (`connect`), core.js (`mayAct`) | before the audit |
| A box's rules run only after the host agrees in a dialog that names who added the box. | app.js (the 📦 trust dialog) | before the audit |
| A full browser storage no longer stops a visit or a new table; the player is told what is not kept. | app.js:222 (`kept`), app.js:231 (`keep`) | D325 |
| Every error is reported: global `error` and `unhandledrejection` handlers, and no silent `catch`. | app.js:113 | before the audit |

The policy in `index.html` is a `<meta>` element because the production
site is served by GitHub Pages, which sends no headers of the site's
choosing. Two things follow. A `<meta>` policy cannot forbid framing, so
`boot.js` checks for a frame itself. And the policy still allows
`'unsafe-eval'` (a rules script is compiled from text; that is the feature)
and any `wss:` address (relay lists are the user's to configure). It is a
second line of defence, not the first.

To see the policy at work: `node t-audit-page.js` (section 5) loads the
page, tries an inline handler, an inline script, a `fetch`, an image, a
script and an `import()` aimed at another server, and counts what arrives
there: nothing. It then asks the library CDN, from the page and from a
rules script, for a package the app does not use: refused, and no request
leaves the browser.

## 4. The audit of December 2026

### Scope and method

The audit covered the app as committed at `ac16b6f`: the page (`app.js`,
`core.js`, `store.js`, `pieces.js`, `boxio.js`, `rules-worker.js`,
`index.html`), the terminal tools (`cli.js`, `cli.py`, `cah-bot.py`), and
how the site is served. It did not cover the documentation pages under
`docs/` or the tools under `tools/`, which were being written at the time.

Three auditors worked separately, each from one point of view:

- **Peers**: what a host can do to a guest, a guest to the host, and a
  guest to another guest. This auditor read the code and ran one check of
  the name cleaner; its other findings were confirmed later, against the
  running app, before anything was fixed.
- **Content**: what a rules script, a game box, a deck or an image can do.
  All probes ran in Chromium against a copy of the committed app.
- **Platform**: the page's surroundings: links, storage, the shared
  origin, the CDN, headers, framing, and the terminal tools. Probes ran in
  Chromium.

A second group then tried to refute each finding, and added two of their
own. A fixer reproduced each finding before changing anything, fixed the
real ones, and wrote a regression check for each fix. Each check fails on
the commit before and passes now:

```sh
node core-audit.test.mjs   # the engine: 5 sections
node t-audit-page.js       # the page: 8 sections
node t-audit-term.js       # the terminal tools and ~cli~ links: 3 sections
```

Against `ac16b6f` they fail 26, 26 and 18 checks. (To repeat that: `git
archive ac16b6f | tar -x -C /some/dir`, copy the three files into
`/some/dir/cardtable/tests`, and run the two browser suites with
`APP_ROOT=/some/dir`, the Node suite from the copy.)

The hardening that could have broken play (the policy, the blob-started
Worker, the frame check, the bridge question) was adopted only after every
suite passed with it and a game was played through the page's own controls
in Chromium and in Firefox: two players over a relay, a rules script, a QR
code, a deck of images, a box upload and setup, an export, and a third
tab answering the bridge question. No policy violation was reported.

**Severity**: *critical*, script runs in another user's page, or anyone can
read or forge everything; *high*, a guest reads another's hidden material,
acts as another player or the host, destroys a table, or switches the rules
off; *medium*, a partial leak, a denial of service that takes effort or can
be recovered from, or a broken documented promise; *low*, hardening;
*info*, a limit the documentation should state.

### What was examined and found sound

- Host authentication in signed tables, the addressing of host messages,
  replay and ordering (an older or out-of-order body is dropped).
- The host's gate for guests' actions: wire version, nesting depth,
  host-only and unknown actions refused, id and key formats, one player per
  connection, the flood limits.
- Randomness: shuffles, rolls and ids use the browser's cryptographic
  generator with rejection sampling.
- The markup written by `pieces.js` and, in `app.js`, card faces and backs,
  log rows, the seat menu, the rules' buttons and questions. One probe put
  a script-bearing payload through 42 field names in every body a hostile
  host sends, and through names, chat and every text a script or a box can
  set: no element was injected. (That probe did not reach the one place
  that was vulnerable; see the first finding.)
- The rules Worker: its list of globals, the frozen built-ins, its
  messages. No way to post as the engine or to reach storage was found.
- The trust dialog for a box's rules: its buttons wait half a second, the
  box cannot be swapped between the question and the answer.
- Uploads: image typing, measuring and re-encoding; the zip reader's
  limits.
- The terminal bridges: bound to this computer, a token on every route; a
  `~cli~` value cannot point the page at another machine; no table text
  reaches a shell, an interpreter or a file.
- Storage: forged messages on the database's broadcast channel leave a host
  running; no other app on the site uses a `ct-` key or clears storage.

### Findings

Twenty-six findings came from the auditors and two from the verifiers.
Where two auditors found the same thing, they share a row.

A second pass then attacked the fixes. It found eight further points: two
legitimate scripts the new limits would have stopped (a `buttons()` that
returns `false`, a group action announcing once a piece), a button press
that could throw in the engine, names that still hid a 📜 or were blank
behind characters the first list missed, four fields of a host's body that
a guest did not type, a bot name that could overwrite another bot's old
seat key, and three statements in this document that were stronger than
the code. All are fixed or corrected here (D334).

| Id | Severity | Finding | Status |
|---|---|---|---|
| extra-1 | critical | A host could put markup where a pile's count belongs, and a guest's page wrote it into the page when the pile's bar opened: script in every guest's browser, on the site's origin. | **Fixed** (D323). A guest now folds only well-formed items, and the count is written as a number. |
| peers-1, platform-1 | high | A browser showed every host the same seat key, so whoever had hosted a player once could take that player's seat at any other table. | **Fixed** (D325). The key is now made per table from a secret that stays in the browser. One limit remains for old seats; see below. |
| peers-2 | medium | A link whose table id was not a key fingerprint opened a table where nothing was signed, so any peer there could pose as the host. | **Fixed** (D331). Such an invitation is refused with a notice. |
| content-1 | medium | A small box without rules (so without a trust question) could lay out so much board that every tab at the table froze, and the save brought it back. | **Fixed** (D326). The board a table draws is bounded, where a box is read and wherever a board comes onto the table. |
| content-2 | medium | Names and box texts kept invisible and direction-turning characters: a name could mirror the trust dialog's warning, or read as the rules'. | **Fixed** (D324). Those characters are stripped everywhere; names stand in `<bdi>`. |
| platform-3, content-3 | medium | A rules script could send what it reads to any server with `import()`. The README called this unfixable; it was not. | **Fixed** (D330). The Worker runs under the page's policy, which allows this site's files, the page's own library files and ports of the player's own computer (127.0.0.1, for the terminal bridge), and no other server. |
| platform-5, peers-4 | medium | A link with a `~cli~` part made the tab hand its seat to whatever listened on a local port, without asking; the port was not checked to be a number. | **Fixed** (D329). The value is parsed strictly and the tab asks first. |
| platform-6 | medium | `cah-bot.py` printed a string from the table unfiltered, escape sequences included, against the README's promise. | **Fixed** (D324). The state is cleaned on receipt and the bot prints through `out()`. |
| platform-2 | low | No Content-Security-Policy; libraries from a CDN without integrity hashes; an origin shared with the site's other apps. | **Hardened** (D330): the policy is in place. The CDN and the shared origin are limits; see below. |
| platform-4 | low | A request line that is no URL ended the Node bridge. | **Fixed** (D329). It answers 400 and serves on. |
| peers-3 | low | Names kept invisible characters and need not be unique. | Invisible characters: **fixed** (D324, D334): nothing that shows nothing stands where a name starts, and no name is blank; inside a text, the joiners and marks that writing needs stay. Uniqueness: **not changed**; see below. |
| peers-5 | low | A guest folded host bodies without checking their shape; one bad entry stopped its screen. | **Fixed** (D323). |
| content-4 | low | `t.public` had no size limit, and a hook's banners and effects no count limit. | **Fixed** (D328, D334): 200,000 characters, 20 banners (further ones stay log lines), 10,000 effects. |
| content-5 | low | A malformed `t.public.buttons` stopped part of every screen from drawing. | **Fixed** (D327). `buttons()` is checked; the page reads the conventions through one typed gate. |
| content-6 | low | A script that uses up the memory takes the host's tab down; reopening the table would run it again. | **Fixed** for a tab that dies while a job of the script runs (D332): the reopened table starts with the rules off and says why. A script that brings the tab down later is a limit that remains; see below. |
| content-7 | low | A guest's deck budget counts characters, not pixels, so small files can cost more memory than their size suggests. | **Not changed**; see below. |
| platform-7 | low | Text from other players could start lines of its own, and reorder text, on a terminal. | **Fixed** (D324). A line break inside remote text prints as ` ⏎ `. |
| platform-8 | low | A bot named so that its id's storage slot was another bot's key slot published that key as an id. | **Fixed** (D325). The secret has its own slot name. |
| platform-9 | low | A visit leaves a table and a readable host key in storage, with no button to delete one. | **Not changed**; see below. |
| platform-10 | low | Any site could show the app in a frame. | **Fixed** (D331). The app refuses to start in a frame. |
| platform-11 | low | With the site's storage full, a first visit or a new table could not start. | **Fixed** (D325). The page goes on and says what is not kept. |
| peers-6 | info | The player id is one stable value at every table. | **Documented** (below, and README "Honest limits"). |
| platform-12, extra-2 | info | Production is served by GitHub Pages, so a `_headers` file changes nothing there; a `<meta>` policy and a blob-started Worker do. | **Acted on** (D330, D331). |
| platform-13 | info | The README did not say what other players, relays and the CDN learn. | **Documented** (README "Honest limits", the help dialog). |

### Limits that remain, and how to live with them

**The host sees and decides everything.** This is the design, not a flaw.
Play with a host you trust, as you would at a real table.

**An enabled rules script sees every hidden card.** It can no longer send
them to a server of its author's, but it can show them to a player inside
the game. Enable rules you have read, or rules from someone you trust.

**The libraries come from a CDN without integrity hashes** (D333). If the
CDN, or the packages published there, were compromised, the code would run
in the page. This repository loads libraries from a CDN by rule and has no
build step, and the libraries are module graphs that one hash on the entry
does not cover in every browser. The policy narrows what such code could
do. Vendoring the three libraries into the repository, with their hashes,
would close this; it is the owner's decision. Because the policy names the
library files by version, moving a library to a new version means
updating `index.html` as well: `node --experimental-vm-modules parse.js`
fails until the two agree, and a library whose own imports moved shows up
as a failing suite, never as a silent gap.

**All of the site's apps share one browser storage.** A scripting flaw in
any of them exposes Card Table's saved tables and keys, and a flaw here
exposes theirs. Only serving Card Table from its own origin (a subdomain)
would separate them.

**Saved tables and keys stay in the browser, readable** (platform-9). A
host's signing key is stored so that the same browser can reopen its
table. Anyone who can read that browser's storage can copy it and host
that table as its owner. There is no button that forgets one table:
clearing the site's data in the browser's settings forgets them all. On a
shared computer, use a private window, which forgets everything when it
closes, and export (📦) what you want to keep.

**A script can still crash the host's tab after its job has answered.**
The mark that keeps a crashing script off (D332) is held only while a job
runs. A script that starts using up memory afterwards leaves none: the
table reopens with the rules on, and the next action may crash it again.
The table still opens, so the host can switch the rules off from 📜 before
anyone acts.

**Seats taken before this audit's change** (D325) stay claimable by their
old key until their player returns. A browser that sat at tables before
the change had shown each of their hosts the same key. At a table where
that player has not been back since, whoever holds that old key can still
take the seat, once. The player's next visit moves the seat to the new key
and ends this. If you hosted or joined long-running tables before the
change, visit them once, or start new ones.

**Player ids are stable, and names are not unique** (peers-6, peers-3). A
host can tell that the same browser came back; that is how a seat is kept.
Two hosts who compare notes can tell it is the same browser. Clearing the
site's data gives a browser a new id, and gives up its seats. A name
proves nothing: look at the seat and its colour. The rules' own lines
carry a 📜 that the app puts there, and no name can begin with one.

**Everyone at a table learns everyone's IP address**, and the relays, the
STUN servers and the CDN see addresses and times. This is how a table with
no server works. A VPN hides your address from the others.

**A guest's images are budgeted by file size, not by pixels** (content-7).
Each image is bounded (4,096 px a side, 16 megapixels, 2 MB) and is decoded
only where a card shows it, so the cost is real but bounded and shows only
when many such cards lie face up. If a guest's deck makes a table heavy,
the host removes the cards (🗑). A pixel budget would mean reworking how
images are taken in, for a small gain.

**The page's policy leaves three doors open**: `'unsafe-eval'` (rules are
compiled from text), any `wss:` address (relays are configurable), and
WebRTC (no policy governs it). The policy is a second line of defence.

**A terminal bridge link is a key.** Whoever has the address `cli.js` or
`cli.py` printed, token included, and can reach this computer's own
network interface controls that seat. Share the invitation from "Copy
invite", never the address from the terminal. When a tab asks "Let a
terminal play this seat?" and you did not start a terminal tool, answer No.

**Safari is untested for this audit's changes.** The policy, the
blob-started Worker and the frame check use standard features and passed
in Chromium and Firefox; WebKit could not be started on the audit machine.

### What the audit did not cover

- Hidden information in combined cases: a change during a drag, a watcher
  who sits, a host change in mid-game, a resume from a save, group actions
  over pieces of mixed visibility. The existing suites cover many of these;
  the auditors wrote no new probes for them.
- Timing and size side channels in what the host sends.
- Hostile relays (malformed or flooding signalling) and the inside of the
  networking library.
- Getting round the flood limits by reconnecting or by many connections.
- Saves crafted to hang every start, and filling a host's storage with
  images, beyond what the store and flood suites already check.
- The site's other apps were searched for storage conflicts only, not
  audited.
- Many small decks or boxes from one guest, within the size budget.
- Direction-turning characters in an export's file name.
- Chrome's own question before a public page may reach a local port, which
  may stand in front of a bridge link on the live site.

## 5. Reporting a problem

Open an issue on the repository:
<https://github.com/galkatzh/tools/issues>. Say which page or tool, which
browser, what you did and what happened; the browser's console (F12) often
holds the error.

If the problem would let someone harm other players before it is fixed,
describe its effect in the issue and say that you hold the details, without
posting the steps. The maintainer will then arrange how to receive them.
