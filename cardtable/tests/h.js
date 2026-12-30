// Shared E2E harness for cardtable suites. Parallel-safe: every suite gets its
// own in-process NIP-01 relay + static file server on random ports, so many
// suites (and many agents, even in git worktrees) can run at once.
//
//   const h = require('./h');
//   (async () => {
//     const env = await h.start();               // relay + server; env.url = app URL
//     const host = await env.page('host');      // CDN routed to local copies
//     await h.joinAs(host, 'Alice');
//     ...
//     await env.done();                          // prints summary, exits with status
//   })().catch(h.crash);
//
// The APP_ROOT env var selects the repo root to serve; by default it is this
// checkout (two levels up), so every worktree tests its own code.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { WebSocketServer } = require('ws');
// Playwright: a local install (npm i playwright) if there is one, else the machine's global one.
const playwright = require(require.resolve('playwright', { paths: [__dirname, '/opt/node22/lib/node_modules'] }));
const { chromium } = playwright;

const CDN_DIR = path.join(__dirname, '.cdn-cache');
const APP_ROOT = path.resolve(process.env.APP_ROOT || path.join(__dirname, '../..'));
/** The wire version raw test peers put on every action (`_v`), and the
 *  modules' code version (imports carry ?v=MODULE_V): read from the app's
 *  core, never hard-coded. */
const { PROTO, MODULE_V } = require(path.join(APP_ROOT, 'cardtable/core.js'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

let failures = 0;
/** Assertion: logs ✓/✗ and counts failures (never throws, so a suite reports every check). */
function ok(cond, msg) {
  if (cond) console.log(`  ✓ ${msg}`);
  else { failures++; console.error(`  ✗ FAIL: ${msg}`); }
}
const section = (s) => console.log(`— ${s}`);
/** Prints the summary and exits: status 1 if any check failed. */
function report() {
  console.log(failures ? `\n${failures} FAILURES` : '\nALL TESTS PASSED');
  process.exit(failures ? 1 : 0);
}

/** Minimal NIP-01 relay: EVENT/REQ/CLOSE with ids/authors/kinds/since/until/#tag filters. */
function startRelay() {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  const events = [];
  const subs = new Map(); // ws -> Map(subId -> filters[])
  const match = (f, e) => {
    if (f.ids && !f.ids.includes(e.id)) return false;
    if (f.authors && !f.authors.includes(e.pubkey)) return false;
    if (f.kinds && !f.kinds.includes(e.kind)) return false;
    if (f.since && e.created_at < f.since) return false;
    if (f.until && e.created_at > f.until) return false;
    for (const [k, vals] of Object.entries(f)) {
      if (k[0] !== '#') continue;
      const tag = k.slice(1);
      if (!e.tags.some((t) => t[0] === tag && vals.includes(t[1]))) return false;
    }
    return true;
  };
  wss.on('connection', (ws) => {
    subs.set(ws, new Map());
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch (err) { console.error('relay: bad frame', err.message); return; }
      const [type, ...rest] = msg;
      if (type === 'EVENT') {
        const e = rest[0];
        events.push(e);
        if (events.length > 5000) events.splice(0, 1000);
        ws.send(JSON.stringify(['OK', e.id, true, '']));
        for (const [c, m] of subs) {
          for (const [sid, filters] of m) {
            if (filters.some((f) => match(f, e)) && c.readyState === 1) c.send(JSON.stringify(['EVENT', sid, e]));
          }
        }
      } else if (type === 'REQ') {
        const [sid, ...filters] = rest;
        subs.get(ws).set(sid, filters);
        for (const e of events) if (filters.some((f) => match(f, e))) ws.send(JSON.stringify(['EVENT', sid, e]));
        ws.send(JSON.stringify(['EOSE', sid]));
      } else if (type === 'CLOSE') {
        subs.get(ws).delete(rest[0]);
      }
    });
    ws.on('close', () => subs.delete(ws));
    ws.on('error', (err) => console.error('relay socket error', err.message));
  });
  return new Promise((resolve) => wss.on('listening', () => resolve(wss)));
}

/** Static server for APP_ROOT (no caching, so edits show up on reload). */
function startServer() {
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(APP_ROOT, p);
    const rel = path.relative(APP_ROOT, f); // inside APP_ROOT, not a sibling sharing its prefix
    if (rel.startsWith('..') || path.isAbsolute(rel)) { res.writeHead(403); return res.end(); }
    if (p.endsWith('/')) f = path.join(f, 'index.html');
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve(srv)));
}

const fetching = new Map(); // cache file -> its download in flight
/** The local copy of a jsdelivr file (path chars [/@+] → '_', plus '.js'):
 *  fetched with curl on first use (curl honours HTTPS_PROXY), then served
 *  from .cdn-cache/. Resolves to the file's path; rejects if it can't be had. */
function cdnFile(url) {
  const f = path.join(CDN_DIR, new URL(url).pathname.replace(/^\/npm\//, '').replace(/[/@+]/g, '_') + '.js');
  if (fs.existsSync(f)) return Promise.resolve(f);
  if (!fetching.has(f)) {
    fetching.set(f, new Promise((resolve, reject) => {
      fs.mkdirSync(CDN_DIR, { recursive: true });
      const tmp = `${f}.${process.pid}.tmp`; // parallel suites may fetch the same file: rename is atomic
      execFile('curl', ['-fsSL', '--retry', '3', '-o', tmp, url], (err, _out, stderr) => {
        if (err) { fs.rmSync(tmp, { force: true }); reject(new Error(`curl ${url} failed: ${stderr.trim() || err.message}`)); return; }
        fs.renameSync(tmp, f);
        resolve(f);
      });
    }));
  }
  return fetching.get(f);
}

async function start(opts = {}) {
  const relay = await startRelay();
  const server = await startServer();
  const relayUrl = `ws://127.0.0.1:${relay.address().port}`;
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const env = {
    browser, relayUrl, base,
    url: `${base}/cardtable/`,
    /** New isolated browser context (own localStorage = own player) + page.
     *  On every tab of that context (this page, and any the test opens later
     *  with context().newPage()), an uncaught error is a failure, and so is
     *  the app's watchdog reloading it ("reconnecting via reload: …"): a
     *  link that never formed, which a second page then hid. A tab that the
     *  test means to lose its host or its relays has `watchdogOK` set: from
     *  the start (`o.watchdog`, this page), or from the moment it will. */
    async page(label, o = {}) {
      // Reduced motion by default: animations must never make a check flaky
      // (the app honours prefers-reduced-motion); pass ctx: { reducedMotion: 'no-preference' } to see them.
      const ctx = await browser.newContext({ viewport: o.viewport || { width: 1280, height: 800 }, reducedMotion: 'reduce', ...(o.ctx || {}) });
      await ctx.route('https://cdn.jsdelivr.net/**', (route) => cdnFile(route.request().url()).then(
        (f) => route.fulfill({ body: fs.readFileSync(f, 'utf8'), contentType: 'text/javascript' }),
        (err) => { console.error('[cdn]', err.message); return route.abort(); }));
      // CARDTABLE_TEST: the app exposes window.__ct (act, view, hand, log, perf).
      await ctx.addInitScript((r) => { window.CARDTABLE_RELAYS = [r]; window.CARDTABLE_TEST = true; }, o.relay || relayUrl);
      // A tab opened on a terminal bridge's link asks its player first (app.js cliAllowed, D329). The suites'
      // tabs have said yes — the app's own memory of that answer, set as a reload finds it — unless `o.askCli`:
      // then the question shows, and the test answers it.
      if (!o.askCli) await ctx.addInitScript(() => { const m = /~cli~([^~]+)/.exec(location.hash); if (m) sessionStorage.setItem('ct-cli', decodeURIComponent(m[1])); });
      // (the context emits 'page' for every tab, newPage()'s own before it resolves)
      ctx.on('page', (tab) => {
        tab.on('console', (m) => {
          if (!tab.watchdogOK && /^reconnecting via reload/.test(m.text())) { failures++; console.error(`[${label} WATCHDOG RELOAD]`, m.text()); }
          else if (m.type() === 'error' && !opts.quietConsole) console.log(`[${label} console.error]`, m.text().slice(0, 200));
        });
        tab.on('pageerror', (e) => { failures++; console.error(`[${label} PAGEERROR]`, e.message); });
      });
      const page = await ctx.newPage();
      page.watchdogOK = !!o.watchdog;
      return page;
    },
    async done() {
      await browser.close().catch((e) => console.error(e));
      relay.close(); server.close();
      report();
    },
  };
  return env;
}

// --- common page helpers ----------------------------------------------------
/** Init script (its source): window.RawRTC, the RTCPeerConnection a raw test
 *  peer hands Trystero (`joinRoom({..., rtcPolyfill: window.RawRTC})`): the
 *  app's own class, WholeOffers in app.js connect() (D95), cut from app.js's
 *  text so that the two never differ. Without it, a raw peer open for over
 *  a minute makes empty offers, and a page that answers one never links. */
function rawRtc() {
  const src = fs.readFileSync(path.join(APP_ROOT, 'cardtable/app.js'), 'utf8');
  const cls = /^( *)(class WholeOffers extends RTCPeerConnection \{\n[\s\S]*?\n\1\})$/m.exec(src)?.[2];
  if (!cls) throw new Error('h.js: no `class WholeOffers extends RTCPeerConnection { … }` in app.js — the raw peers need the app\'s class');
  return `window.RawRTC = ${cls};`;
}
/** A raw test peer's page (`label`: no app code): a same-origin page that
 *  doesn't run the app, with window.RawRTC (rawRtc). */
async function rawPage(env, label) {
  const page = await env.page(label);
  await page.addInitScript({ content: rawRtc() });
  await page.goto(plain(env));
  if (!(await page.evaluate(() => typeof window.RawRTC === 'function'))) throw new Error(`${label}: window.RawRTC is missing — the raw peer would make empty offers`);
  return page;
}
const joinAs = async (page, name) => {
  await page.waitForSelector('#name-dialog[open]');
  await page.fill('#name-first', name);
  await page.click('#name-join');
};
/** Host + one guest, both seated and synced. */
async function hostAndGuest(env, a = 'Alice', b = 'Bob') {
  const host = await env.page(a);
  await host.goto(env.url);
  await joinAs(host, a);
  await host.waitForSelector('.item.pile .count');
  const guest = await env.page(b);
  await guest.goto(host.url());
  await joinAs(guest, b);
  await guest.waitForSelector('.item.pile .count', { timeout: 30000 });
  await host.waitForFunction(() => document.querySelectorAll('.seat').length >= 2, null, { timeout: 30000 });
  return { host, guest };
}
const logHas = (page, txt, timeout = 15000) =>
  page.waitForFunction((t) => document.getElementById('log').textContent.includes(t), txt, { timeout });
const toastHas = (page, txt, timeout = 10000) =>
  page.waitForFunction((t) => document.getElementById('toast').textContent.includes(t), txt, { timeout });
const handCount = (page) => page.locator('.hcard').count();
const waitHand = (page, n, timeout = 20000) =>
  page.waitForFunction((x) => document.querySelectorAll('.hcard').length === x, n, { timeout });
/** Drags hand card `idx` to a spot given as fractions of the table's bounding box.
 *  Grabs it by its left edge: in a fanned (overlapping) hand that is the part
 *  that shows; a scrolled hand is scrolled to it first. */
async function playFromHand(page, idx, fx, fy) {
  const card = page.locator('.hcard').nth(idx);
  await card.scrollIntoViewIfNeeded();
  const tbl = await page.locator('#table').boundingBox();
  const hb = await card.boundingBox();
  await page.mouse.move(hb.x + Math.min(12, hb.width / 2), hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(tbl.x + tbl.width * fx, tbl.y + tbl.height * fy, { steps: 12 });
  await page.mouse.up();
}
/** Opens the rules dialog, loads a template (or code) and enables it. Enable
 *  starts a rules Worker (Phase 3): this waits until the dialog closes, or
 *  shows an error (it stays open then). */
async function enableRules(page, { tpl, code }) {
  await page.click('#rules-btn');
  await page.waitForSelector('#rules-dialog[open]');
  if (tpl) await page.selectOption('#rules-tpl', tpl);
  if (code) await page.fill('#rules-code', code);
  await page.click('#rules-enable');
  await page.waitForFunction(() => !document.querySelector('#rules-dialog[open]') || document.getElementById('rules-err').textContent, null, { timeout: 15000 });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** The bodies of raw `state` messages a test peer recorded: snapshots and
 *  patches alike, unwrapped from their signature envelope ({b, s, k}). */
const bodies = (raw) => raw.map((m) => (typeof m?.b === 'string' ? JSON.parse(m.b) : m));
/** Folds bodies (in arrival order) into the view they add up to, as a guest
 *  would: {seq, items, players, rules, table, seats, handy, log, hand} — or null before any
 *  snapshot. The log keeps every entry received (untrimmed): "what did this
 *  peer see". A patch that doesn't follow is skipped, as a guest would. An
 *  item the body's own `vis` holds (Phase 5: a piece this peer sees while it
 *  is hidden from others) is taken in that form, for that body alone. */
function viewFrom(list) {
  let v = null;
  const items = (d) => ({ ...d.items, ...Object.fromEntries(Object.entries(d.vis || {}).filter(([id]) => d.items && id in d.items)) });
  for (const d of list) {
    if (d.kind === 'snap') v = { boot: d.boot, seq: d.seq, items: items(d), players: { ...d.players }, rules: d.rules, table: d.table, seats: d.seats, handy: d.handy, log: [...d.log], hand: d.hand || v?.hand || [] };
    else if (d.kind === 'patch' && v && d.boot === v.boot && d.base === v.seq) {
      Object.assign(v.items, items(d));
      for (const [id, [x, y, rot, z, at]] of Object.entries(d.pos || {})) { // (an item that only moved: its new place, D233)
        v.items[id] = { ...v.items[id], x, y, rot, z, at };
        if (at === undefined) delete v.items[id].at;
      }
      for (const id of d.del || []) delete v.items[id];
      Object.assign(v.players, d.players);
      if ('rules' in d) v.rules = d.rules;
      for (const k of ['table', 'seats', 'handy']) if (k in d) v[k] = d[k];
      if (d.log) v.log.push(...d.log);
      if (d.hand) v.hand = d.hand;
      v.seq = d.seq;
    }
  }
  return v;
}
function crash(e) { console.error('TEST CRASHED:', e); process.exit(2); }

// --- storage: IndexedDB `cardtable` (store.js) ---------------------------------
/** A same-origin page with no app on it (a script file shown as text): where
 *  a test plants storage that a running app would save over. */
const plain = (env) => `${env.base}/cardtable/cah-cards.js`;
/** Store `name`'s records in the page's IndexedDB as plain JSON — all of
 *  them, or the one under `key` (catalog keys are [room, id]; null when
 *  absent). Assets come as {h, mime, size, used}, without their bytes. It
 *  never creates the database (one opened before the app's first open would
 *  have no stores). */
const idb = (page, name, key) => page.evaluate(async ([name, key]) => {
  const none = key === undefined ? [] : null;
  if (!(await indexedDB.databases()).some((d) => d.name === 'cardtable')) return none;
  const db = await new Promise((res, rej) => { const r = indexedDB.open('cardtable'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  try {
    if (!db.objectStoreNames.contains(name)) return none;
    const s = db.transaction(name).objectStore(name), r = key === undefined ? s.getAll() : s.get(key);
    const got = await new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const json = (x) => (x?.data instanceof ArrayBuffer ? { h: x.h, mime: x.mime, size: x.size, used: x.used } : x);
    return key === undefined ? got.map(json) : json(got) ?? null;
  } finally { db.close(); }
}, [name, key]);
/** Runs `fn(store, arg)` in the page with the app's store.js imported and
 *  opened (its own schema: the database is created as the app creates it),
 *  and returns its result. `fn` is serialized: it sees only its arguments. */
const withStore = (page, fn, arg) => page.evaluate(async ([src, arg, v]) => {
  const S = await import(`/cardtable/store.js?v=${v}`);
  await S.open();
  return (0, eval)(`(${src})`)(S, arg); // eslint-disable-line no-eval
}, [fn.toString(), arg, MODULE_V]);
/** Plants room's save in IndexedDB as the app writes one — {room, ts, v:
 *  state.v, state} — and a catalog record per deck of `decks` ({id: deck in
 *  the v2 shape}). On a page where the app isn't running (plain()): it would
 *  save over it. */
const plantSave = (page, room, state, decks = {}, ts = Date.now()) => withStore(page, async (_S, [room, state, decks, ts]) => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('cardtable'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const t = db.transaction(['saves', 'catalog'], 'readwrite');
  t.objectStore('saves').put({ room, ts, v: state.v, state });
  for (const [id, deck] of Object.entries(decks)) t.objectStore('catalog').put({ room, id, kind: 'deck', deck });
  await new Promise((res, rej) => { t.oncomplete = res; t.onabort = () => rej(t.error); });
  db.close();
}, [room, state, decks, ts]);
/** Init script (addInitScript): the quota stub. While window.__quota names a
 *  store ('saves', 'catalog' or 'assets') — or is {store, heal: n} —
 *  IDBObjectStore.prototype.put into that store throws QuotaExceededError,
 *  for every record but a lost marker ({room, ts, lost}: tiny, what a full
 *  browser still takes here). With heal: n, the n-th delete from that store
 *  frees enough room (pruning or GC did its job): the stub lifts itself
 *  (window.__quota = null). */
function quotaStub() {
  const { put, delete: del } = IDBObjectStore.prototype;
  const quota = () => (typeof window.__quota === 'string' ? { store: window.__quota } : window.__quota);
  IDBObjectStore.prototype.put = function (v, ...rest) {
    if (quota()?.store === this.name && typeof v?.lost !== 'string') throw new DOMException('quota (test)', 'QuotaExceededError');
    return put.call(this, v, ...rest);
  };
  IDBObjectStore.prototype.delete = function (...args) {
    const q = quota();
    if (q?.store === this.name && q.heal && --q.heal === 0) window.__quota = null;
    return del.apply(this, args);
  };
}

module.exports = {
  start, ok, section, report, rawPage, joinAs, hostAndGuest, logHas, toastHas, handCount, waitHand, playFromHand, enableRules, sleep, crash,
  bodies, viewFrom, plain, idb, withStore, plantSave, quotaStub, playwright, APP_ROOT, PROTO, MODULE_V,
};
