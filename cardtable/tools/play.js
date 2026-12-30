// Card Table — plays a game box in the real app, from Node: a local server
// and relay, one browser per player (Playwright, Chromium), the box packed
// and uploaded through the 📦 dialog as a person would, and a few helpers to
// move pieces, press the rules' buttons, answer questions and take
// screenshots. docs/agents/checking.md is the manual; each example under
// docs/agents/examples/ has a play.js that uses it.
//
//   const { open, crash } = require('<path to>/cardtable/tools/play.js');
//   open(boxFolder, ['Ann', 'Bob'], { shots: 'some/folder', phone: ['Bob'] }).then(async (G) => {
//     … G.drag, G.press, G.answer, G.until, G.shot …
//     await G.done();
//   }).catch(crash);
//
// It stands on the test harness (cardtable/tests/h.js: the server, the
// relay, the CDN files served from cardtable/tests/.cdn-cache) and needs its
// packages once: `cd cardtable/tests && npm install`.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const h = require('../tests/h.js');
const P4 = require('../tests/p4-lib.js');
const P3 = require('../tests/p3-lib.js');

/** Opens a table with players `names` (the first hosts it), uploads box
 *  folder `dir` (packed as the .zip of `box.mjs pack`) and sets it up, its
 *  rules enabled through the trust dialog. `o`: {shots: the folder G.shot
 *  writes to, phone: the names who play on a phone (an iPhone 13's screen
 *  and touch; the others have a 1280 × 800 desktop), rules: false to set up
 *  without the rules}. Resolves G, below, once every player sees the layout. */
async function open(dir, names = ['Ann', 'Bob'], o = {}) {
  const { pack } = await import(pathToFileURL(path.join(__dirname, 'box.mjs')).href);
  const zip = await pack(dir, path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cardtable-')), `${path.basename(path.resolve(dir))}.zip`), () => {});
  const env = await h.start(), pages = {}, pids = {}, phone = new Set(o.phone || []);
  for (const [k, name] of names.entries()) {
    const p = pages[name] = await env.page(name, phone.has(name) ? { ctx: h.playwright.devices['iPhone 13'] } : {});
    p.touch = phone.has(name);
    await p.addInitScript(P4.watchers);
    await p.goto(k ? pages[names[0]].url() : env.url); // (the host's address, once it has joined, is the invite link)
    await h.joinAs(p, name);
    await p.waitForFunction(() => { const v = window.__ct?.view(); return v?.seq > 0 && !!v.players[localStorage.getItem('ct-pid')]; }, null, { timeout: 30000 });
    pids[name] = await p.evaluate(() => localStorage.getItem('ct-pid'));
  }
  const host = pages[names[0]];
  const said = await P4.upload(host, [zip], { now: true });
  if (said.err || said.msg) throw new Error(`the upload failed: ${said.err || said.msg}`);
  for (let kind; (kind = await host.evaluate(() => document.querySelector('#box-ask[open]')?.dataset.kind || null));) { // "Set up?" (it clears the table), then "… has rules"
    await P4.reply(host, kind === 'trust' ? (o.rules === false ? 'Set up without rules' : 'Enable rules') : 'Set up');
    await h.sleep(300);
  }
  await host.waitForFunction(() => !!window.__ct.hostState().lastSetup, null, { timeout: 30000 });
  await P4.settle(host);
  await P4.closeBoxes(host);
  const n = await host.evaluate(() => Object.keys(window.__ct.view().items).length);
  for (const p of Object.values(pages)) await p.waitForFunction((k) => Object.keys(window.__ct.view().items).length >= k && !document.querySelector('dialog[open]'), n, { timeout: 30000 });

  const G = {
    env, pages, pids, ok: h.ok,
    /** What player `name` sees: the app's own view ({items, players, hand, rules: {public, …}, ask, hint, sec, log, …}), copied. */
    view: (name) => pages[name].evaluate(() => JSON.parse(JSON.stringify(window.__ct.view()))),
    /** The ids of the items player `name` sees that match q: {k?: 'g' piece | 's' supply | 'p' pile | 'c' card | 'b' bag, type?: a piece type's id, at?: an address, owner?}. */
    async ids(name, q = {}) {
      const { items } = await G.view(name);
      return Object.keys(items).filter((id) => { const it = items[id]; return (!q.k || it.k === q.k) && (!q.type || (it.t || '').endsWith(`/${q.type}`)) && (!q.at || it.at === q.at) && (q.owner === undefined || it.owner === q.owner); }).sort();
    },
    /** Sends action `a` as player `name`, the way a click does (through the network to the host, and its rules). */
    act: (name, a) => pages[name].evaluate((x) => { window.__ct.act(x); }, a),
    /** Drags item `id` with the mouse (a finger on a phone) and lets go over `to`: an address ("e4") or a table point {x, y}. */
    async drag(name, id, to) {
      const p = pages[name], at = typeof to === 'string' ? await p.evaluate((a) => window.__ct.resolve(a), to) : to;
      if (!at || at.x == null) throw new Error(`${name}: no address "${to}" on the table`);
      const a = await P3.centreOf(p, id), b = await P3.screenOf(p, at.x, at.y);
      if (!a) throw new Error(`${name}: item ${id} is not drawn`);
      await P3.gesture(p, [...P3.steps(a, b, 12, 16), { ...b, wait: 150 }], { touch: p.touch });
    },
    /** Presses 🧭, the button that puts player `name`'s view of the table back: a drag over empty felt, or on a piece another
     *  player owns (the app pans instead, and says whose it is), moves the view. */
    async home(name) {
      const b = pages[name].locator('#view-btn');
      if (pages[name].touch) await b.tap(); else await b.click();
    },
    /** Clicks (taps) item `id`. */
    async tap(name, id) {
      const p = pages[name], c = await P3.centreOf(p, id);
      if (p.touch) await p.touchscreen.tap(c.x, c.y); else await p.mouse.click(c.x, c.y);
    },
    /** Double-clicks item `id` (a mouse only: a pile is drawn from, a die rolls, a piece turns over, a supply hands one out). */
    async dbl(name, id) {
      const c = await P3.centreOf(pages[name], id);
      await pages[name].mouse.dblclick(c.x, c.y);
    },
    /** Taps item `id` and presses button `cmd` of the bar that opens beside it — the way every item action is reached on a
     *  phone: draw, flip, peek, shuffle, roll, take, pull, hand, rl, rr, lock, del (the button's data-cmd). Throws when the bar has no such button. */
    async use(name, id, cmd) {
      const p = pages[name];
      if (!(await p.evaluate((i) => document.querySelector(`.item[data-id="${i}"]`)?.classList.contains('selected'), id))) await G.tap(name, id);
      const b = p.locator(`#action-bar:not(.hidden) [data-cmd="${cmd}"]`).first();
      await b.waitFor({ state: 'visible', timeout: 10000 });
      if (p.touch) await b.tap(); else await b.click();
    },
    /** Presses the rules' button labelled `label`; throws when player `name` has no such button. */
    async press(name, label) {
      const b = pages[name].locator('#rules-btns button', { hasText: label }).first();
      await b.waitFor({ state: 'visible', timeout: 10000 });
      if (pages[name].touch) await b.tap(); else await b.click();
    },
    /** Answers the question player `name` has open: an option by its label (a real click on it); a number, an item id or
     *  an address as the action the panel sends. */
    async answer(name, v) {
      const p = pages[name];
      await p.waitForFunction(() => window.__ct.view().ask?.length > 0, null, { timeout: 10000 });
      const q = (await G.view(name)).ask[0];
      if (!q.options) return G.act(name, { t: 'answer', id: q.id, v });
      const b = p.locator('#ask-body button', { hasText: v }).first();
      await b.waitFor({ state: 'visible', timeout: 10000 });
      if (p.touch) await b.tap(); else await b.click();
      return undefined;
    },
    /** Waits until fn(view, arg) is true on player `name`'s screen (fn runs in the page: it sees only its arguments). */
    until: (name, fn, arg, timeout = 15000) => pages[name].waitForFunction(([src, a]) => (0, eval)(`(${src})`)(window.__ct.view(), a), [fn.toString(), arg], { timeout }), // eslint-disable-line no-eval
    /** Every notice (toast) player `name` was shown so far. */
    toasts: (name) => P4.toasts(pages[name]),
    /** Whether player `name`'s log holds `text` (waits up to 15 s; throws if it never does). */
    logHas: (name, text) => h.logHas(pages[name], text),
    /** A screenshot of player `name`'s screen: <shots>/<file>.png. */
    async shot(name, file) {
      if (!o.shots) return;
      fs.mkdirSync(o.shots, { recursive: true });
      await h.sleep(400); // (a move's glide ends)
      await pages[name].screenshot({ path: path.join(o.shots, `${file}.png`) });
    },
    /** Closes the browsers and exits: status 0 when every G.ok held and no page threw an error. */
    done: () => env.done(),
  };
  return G;
}

module.exports = { open, crash: h.crash, sleep: h.sleep };
