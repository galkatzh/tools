#!/usr/bin/env node
// Card Table — the game-box checker: validates a game box, lays it out and
// runs its rules without a browser, plays a scenario file against it, and
// packs it as the .zip a person uploads with the 📦 button.
//
//   node cardtable/tools/box.mjs check <box> [scenario.json] [--players N] [--seed N] [--no-rules] [--trace]
//   node cardtable/tools/box.mjs pack  <folder> [out.zip]
//
// <box> is a folder holding game.json, a game.json, a .zip, or a rules
// script alone (a .js file: it runs over the table a new room opens with). A scenario.json
// in the box's folder is run when none is named. Exit status: 0 when all is
// well, 1 when the box, its rules or the scenario failed, 2 on a bad command.
//
// No dependencies: it runs the app's own modules (core.js: the validator
// and the table; boxio.js: how an upload is read; store.js: the image
// checks), so an error here is the error the app shows. Three things differ
// from the app, each said in the output where it matters:
//   - images are checked by their header (type, size) but not decoded or
//     re-encoded: no canvas here (see `browser` below);
//   - the rules run in this process, not in the app's locked Worker: its
//     removed globals (fetch, timers, DOM) are stubs that throw here, but
//     frozen built-ins are not imitated;
//   - time is the scenario's: a `wait` step moves the clock.
// docs/agents/checking.md is the manual; tests/core-docs.test.mjs the tests.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import * as core from '../core.js?v=1';
import * as store from '../store.js?v=1';
import { readBox } from '../boxio.js?v=1';

/** This file's code version (see core.js MODULE_V). */
export const MODULE_V = 1;
/** A job slower than this here is a warning: the app ends rules whose job takes 4 s on the player's device, a phone included. */
const SLOW_MS = 400, WATCHDOG_MS = 4000;
const PIDS = 'abcdef123456'; // player k's id is PIDS[k] sixteen times (the first is the host)
/** Files an author keeps beside a game that are no part of it (no "game.json never names it" warning): a README, play.js, notes, SVG sources, dot files, and a shots/ folder of screenshots (scenarios and packed zips are not read as parts of a folder at all). */
const KEPT_BESIDE = /(^|\/)(readme[^/]*|play\.m?js|[^/]*\.(md|txt|svg)|\.[^/]*)$|^shots\//i;
/** What a rules script may not reach: in the app's Worker the timers throw this text and the others do not exist. */
const gone = (name, instead) => () => { throw new Error(`${name} is not available to rules scripts${instead ? ` — use ${instead}` : ''}`); };
const STUBS = {
  ...Object.fromEntries(['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'queueMicrotask', 'requestAnimationFrame'].map((k) => [k, gone(k, 't.schedule(seconds, tag)')])),
  ...Object.fromEntries(['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'setImmediate', 'require'].map((k) => [k, gone(k)])),
  process: undefined, Buffer: undefined, global: undefined, document: undefined, localStorage: undefined, indexedDB: undefined,
};

// --- zip: just enough to read and write a game box -------------------------------
/** The files of zip `buf`: {path: Buffer} (stored or deflated entries; folders skipped). */
export function unzip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('not a zip file (no end-of-directory record)');
  const out = {};
  for (let k = buf.readUInt16LE(eocd + 10), p = buf.readUInt32LE(eocd + 16); k > 0; k--) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl), start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    if (method !== 0 && method !== 8) throw new Error(`${name}: zip method ${method} (only stored and deflated entries are read)`);
    if (!name.endsWith('/')) out[name] = method ? zlib.inflateRawSync(buf.subarray(start, start + size)) : Buffer.from(buf.subarray(start, start + size));
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}
/** A zip file (Buffer) of `files` ({path: Buffer}), deflated, with a fixed date: the same files give the same bytes. */
export function zip(files) {
  const locals = [], centrals = [];
  let off = 0;
  for (const [p, raw] of Object.entries(files)) {
    const name = Buffer.from(p, 'utf8'), body = zlib.deflateRawSync(raw), head = Buffer.alloc(30), c = Buffer.alloc(46);
    const fields = [[20, 0x0800, 8, 0, 0x5a21], [zlib.crc32(raw), body.length, raw.length]]; // version, UTF-8 names, deflate, time, date; crc and sizes
    head.writeUInt32LE(0x04034b50, 0); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4);
    fields[0].forEach((v, k) => { head.writeUInt16LE(v, 4 + 2 * k); c.writeUInt16LE(v, 6 + 2 * k); });
    fields[1].forEach((v, k) => { head.writeUInt32LE(v, 14 + 4 * k); c.writeUInt32LE(v, 16 + 4 * k); });
    head.writeUInt16LE(name.length, 26); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    locals.push(head, name, body);
    centrals.push(c, name);
    off += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22), n = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(n, 8); end.writeUInt16LE(n, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

// --- reading a box as the app reads an upload ----------------------------------------
/** The browser parts boxio.js's image encoder asks for (createImageBitmap, a
 *  canvas), standing in for them: the "canvas" hands back the file's own
 *  bytes, so an image is checked by its header (boxio.js, store.js) and kept
 *  as it is. One over the app's 2 MB cap, which a browser would shrink,
 *  becomes a 1 px placeholder and a warning. Set once, for this process. */
function browser(warn) {
  const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  let drawn = null; // the bitmap the canvas shows: {bytes, mime}
  globalThis.createImageBitmap = async (blob) => {
    const bytes = Buffer.from(await blob.arrayBuffer()), { w, h } = store.imageDims(bytes, blob.type);
    return { width: w, height: h, bytes, mime: blob.type, close() {} };
  };
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ drawImage(bmp) { drawn = bmp; }, getImageData: (x, y, w, h) => ({ data: new Uint8Array(4 * w * h) }) }),
      toDataURL() {
        if (drawn.bytes.length <= core.ASSET_MAX_BYTES) return `data:${drawn.mime};base64,${drawn.bytes.toString('base64')}`;
        warn(`an image is ${(drawn.bytes.length / 1e6).toFixed(1)} MB: the app shrinks it to fit 2 MB when it is uploaded (not done here: checked as a placeholder)`);
        return `data:image/png;base64,${DOT.toString('base64')}`;
      },
    }),
  };
}
/** Every file under folder `dir`, as paths relative to it ("art/a.png"), sorted. */
const walk = (dir, rel = '') => fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))
  .flatMap((e) => (e.isDirectory() ? walk(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`]));
/** The files of box `src` — a folder, its game.json, or a .zip — as {name: "game.json", dir, files: {path: Buffer}}:
 *  game.json and every other file that isn't a .json (nor, in a folder, a .zip), by its path from game.json's folder
 *  (in a zip: game.json at its root or in its one folder, as the app wants it). */
export function boxFiles(src) {
  const st = fs.statSync(src);
  if (/\.zip$/i.test(src)) {
    const all = unzip(fs.readFileSync(src)), names = Object.keys(all).filter((p) => !p.startsWith('__MACOSX/')), mains = names.filter((p) => /^([^/]+\/)?game\.json$/i.test(p));
    const main = mains.find((p) => !p.includes('/')) ?? (mains.length === 1 ? mains[0] : null);
    if (!main) throw new Error(`${path.basename(src)} has ${mains.length ? 'a game.json in more than one folder' : 'no game.json (at its root, or in its one folder)'}`);
    const dir = main.slice(0, main.lastIndexOf('/') + 1);
    return { name: main.slice(dir.length), dir: src, files: Object.fromEntries(names.filter((p) => p.startsWith(dir) && (p === main || !/\.json$/i.test(p))).map((p) => [p.slice(dir.length), all[p]])) };
  }
  const dir = st.isDirectory() ? src : path.dirname(src), name = st.isDirectory() ? 'game.json' : path.basename(src);
  if (!fs.existsSync(path.join(dir, name))) throw new Error(`${src} has no game.json`);
  return { name, dir, files: Object.fromEntries(walk(dir).filter((p) => p === name || !/\.(json|zip)$/i.test(p)).map((p) => [p, fs.readFileSync(path.join(dir, p))])) }; // (a .zip in the folder is the packed box, not a part of it)
}
let stubbed = false;
/** Reads box `src` (boxFiles) through the app's own pipeline — boxio.js
 *  readBox (the files game.json names), core.js checkTransportBox (every
 *  field), store.js ingestBox (every image's type and size) — and resolves
 *  {box (as the table takes it), def (game.json as written), used (the files
 *  the box needs, by path), warnings, main, dir, files, rulesFile (where its rules are written)}. Rejects with the app's
 *  message, the file's name first. */
export async function loadBox(src) {
  const warnings = [], { name: main, dir, files } = boxFiles(src), used = new Set();
  if (!stubbed) browser((w) => warnings.push(w));
  stubbed = true;
  const picked = Object.entries(files).map(([name, data]) => ({ name, size: data.length, arrayBuffer: async () => { used.add(name); return data.buffer.slice(data.byteOffset, data.byteOffset + data.length); } }));
  const named = (err) => Object.assign(err, { message: err.message.startsWith(main) ? err.message : `${main}: ${err.message}` });
  const tb = await readBox(picked).catch((err) => { throw named(err); });
  try { core.checkTransportBox(tb); } catch (err) { throw named(err); }
  const { box } = await store.ingestBox(tb).catch((err) => { throw named(err); });
  const def = JSON.parse(files[main].toString('utf8'));
  for (const at of unknownFields(def)) warnings.push(`${main}: ${at} is not a field the app knows — it is ignored (a typo?)`);
  const rulesFile = typeof def.rules === 'string' && files[def.rules.replace(/^(\.\/)+/, '')] ? def.rules.replace(/^(\.\/)+/, '') : `${main} "rules"`;
  for (const p of Object.keys(files)) if (!used.has(p) && !KEPT_BESIDE.test(p)) warnings.push(`${p} is in the folder but game.json never names it (pack leaves it out)`);
  return { box, def, used: [...used], warnings, main, dir, files, rulesFile };
}
/** Every field a game.json may hold, by where it stands (core.js cleanBox and what it calls, boxFromDef; boxio.js for a
 *  deck and its cards). The app ignores any other field without a word, so a typo ("colour", "face" for "faces") shows
 *  only here, as a warning. tests/core-docs.test.mjs holds these lists to the code. */
export const FIELDS = {
  box: ['name', 'id', 'players', 'table', 'seats', 'lockable', 'backs', 'pieces', 'decks', 'setup', 'rules', 'rulesState', 'meta'],
  table: ['shape', 'w', 'h', 'felt'],
  seat: ['id', 'name', 'color', 'edge', 'at', 'angle'],
  back: ['id', 'color', 'label', 'text', 'img', 'face', 'w', 'h', 'shape', 'rotStep', 'hand', 'stack'],
  piece: ['id', 'kind', 'name', 'w', 'h', 'shape', 'faces', 'img', 'back', 'rotStep', 'hand', 'stack', 'upright', 'meta', 'primary', 'grid', 'spaces', 'zones', 'links'],
  face: ['img', 'color', 'text', 'label', 'name', 'pips'],
  grid: ['type', 'cols', 'rows', 'cell', 'x', 'y', 'snap', 'hex', 'labels', 'draw', 'colors', 'fills', 'marks'],
  space: ['id', 'x', 'y', 'r', 'mark', 'w', 'h', 'dir', 'color', 'label'],
  zone: ['id', 'poly', 'owner', 'private', 'color', 'label'],
  entry: ['piece', 'supply', 'bag', 'deck', 'pile', 'card', 'hands', 'forEachSeat', 'group', 'at', 'f', 'up', 'n', 'count', 'spread', 'owner', 'vis', 'po', 'unzoned', 'id', 'rot', 'lock', 'free', 'off', 'name', 'hand', 'shuffle'],
  member: ['deck', 'i', 'piece', 'f', 'up', 't', 'n'],
  deck: ['name', 'id', 'back', 'cards'],
  card: ['file', 'name', 'text', 'color', 'bg', 'meta', 'r', 's', 'c', 'count'],
};
/** The fields of game.json `def` that the app would ignore: ["pieces[2].colour", …] (see FIELDS). */
export function unknownFields(def) {
  const out = [], isO = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), list = (v) => (Array.isArray(v) ? v : []);
  const see = (v, kind, at) => { if (isO(v)) for (const k of Object.keys(v)) if (!FIELDS[kind].includes(k)) out.push(`${at}${at ? '.' : ''}${k}`); return isO(v) ? v : {}; };
  const entries = (l, at) => list(l).forEach((e, k) => {
    const E = see(e, 'entry', `${at}[${k}]`);
    entries(E.forEachSeat, `${at}[${k}].forEachSeat`);
    entries(E.group, `${at}[${k}].group`);
    for (const key of ['pile', 'bag']) list(E[key]).forEach((m, j) => see(m, 'member', `${at}[${k}].${key}[${j}]`));
    see(E.card, 'member', `${at}[${k}].card`);
    if (isO(E.hands)) for (const [who, l2] of Object.entries(E.hands)) list(l2).forEach((m, j) => see(m, 'member', `${at}[${k}].hands.${who}[${j}]`));
  });
  const D = see(def, 'box', '');
  see(D.table, 'table', 'table');
  list(D.seats).forEach((x, k) => see(x, 'seat', `seats[${k}]`));
  list(D.backs).forEach((x, k) => see(see(x, 'back', `backs[${k}]`).face, 'face', `backs[${k}].face`));
  list(D.pieces).forEach((x, k) => {
    const P = see(x, 'piece', `pieces[${k}]`);
    list(P.faces).forEach((f, j) => see(f, 'face', `pieces[${k}].faces[${j}]`));
    see(P.grid, 'grid', `pieces[${k}].grid`);
    list(P.spaces).forEach((y, j) => see(y, 'space', `pieces[${k}].spaces[${j}]`));
    list(P.zones).forEach((y, j) => see(y, 'zone', `pieces[${k}].zones[${j}]`));
  });
  list(D.decks).forEach((x, k) => list(see(x, 'deck', `decks[${k}]`).cards).forEach((c, j) => see(c, 'card', `decks[${k}].cards[${j}]`)));
  entries(D.setup, 'setup');
  return out;
}

// --- a room: the host's table and its rules, as the app runs them -----------------
/** A seeded generator in [0, 1) (mulberry32): the table's dice and shuffles, the same on every run. */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Runs fn with console.warn and console.error collected, not printed: [its value, the lines]. */
function quietly(fn) {
  const lines = [], keep = [console.warn, console.error];
  console.warn = console.error = (...a) => lines.push(a.map((x) => (x instanceof Error ? x.message : String(x))).join(' '));
  try { return [fn(), lines]; } finally { [console.warn, console.error] = keep; }
}
/** A room of players `names` (the first hosts): the host's table `H`, and
 *  while rules run a second table `M` that runs them (the app's Worker: it
 *  runs each job on its copy and the host checks and takes what changed).
 *  job(p, a) runs action `a` of player id `p` and returns what happened:
 *  {changed, notes: {pid: [notices]}, lines: [log texts], toasts, said (announcements), error (a hook's), ms, console}. */
export function createRoom(names, seed = 1) {
  let n = 0, M = null, code = '';
  const clk = { t: 1.7e12 }, random = rng(seed), uid = () => (++n).toString(16).padStart(8, '0');
  const pids = Object.fromEntries(names.map((nm, k) => [nm, PIDS[k].repeat(16)])), HOST = pids[names[0]];
  const hostHooks = { load: () => '', has: (h) => !!M?.hk.has(h), flag: (k) => M?.hk.flag(k), call(h) { throw new Error(`${h}() ran on the host's table`); } };
  const env = (hooks, mirror) => ({ pid: HOST, now: () => clk.t, random, uid, hooks, ...(mirror && { mirror }) });
  let H = core.createTable({}, env(hostHooks));
  /** Starts the rules' table from the host's state (the script's own variables start afresh, as in a new Worker). */
  function start(src) {
    H.syncSpots();
    const { keys, decks, boxes, boxSrc, ...state } = structuredClone(H.state), hk = core.scriptHooks(STUBS);
    hk.load(src);
    code = src;
    M = Object.assign(core.createTable({ ...state, decks, boxes, boxSrc }, env(hk, true)), { hk });
  }
  const R = {
    pids, HOST, names, clk,
    get H() { return H; },
    get rulesOn() { return !!H.state.rules?.enabled; },
    job(p, a) {
      const n0 = H.state.log.length, t0 = performance.now(), out = { changed: false, console: [] };
      const [, said] = quietly(() => {
        if (a.t === 'setRules' && p === HOST) { M = null; if (a.enabled) start(a.code); }
        if (!M) { out.changed = H.apply(p, a); return; }
        const r = M.job(p, a);
        if (r.fatal) throw new Error(`the rules broke their own state between hooks: ${r.fatal}${r.detail ? ` (${r.detail})` : ''}`);
        let sent;
        try { sent = structuredClone([r.patch, r.out]); } catch (err) { // (the Worker posts its result to the host: only data crosses)
          throw new Error(`the rules left something that is not data in their state (${err.message}) — t.data, t.public and t.secret hold JSON only`);
        }
        out.changed = H.applyStatePatch(sent[0], sent[1], { p, a });
        M.drain();
        out.error = r.out.error;
      });
      const fx = H.drain();
      Object.assign(out, {
        ms: performance.now() - t0, console: said, lines: H.state.log.slice(n0).map((e) => e.txt), notes: {},
        toasts: fx.filter((e) => e.t === 'toast').map((e) => e.msg), said: fx.filter((e) => e.t === 'ann').map((e) => e.msg), added: fx.find((e) => e.t === 'added')?.id,
      });
      for (const e of fx) if (e.t === 'note') (out.notes[e.p] ||= []).push(e.msg);
      if (!R.rulesOn) M = null;
      for (const e of fx.filter((x) => x.t === 'enable')) { // (the app: a setup with rules starts the box's rules next)
        const box = H.state.boxes[e.box];
        out.enabled = R.job(HOST, { t: 'setRules', enabled: true, reset: true, code: box.rules, box: e.box, remap: e.remap, ...(box.rulesState && { state: box.rulesState }) });
      }
      H.takeDirty();
      return out;
    },
    /** The host's tab closes and opens again: the table comes back from its save, the rules start anew on their saved state. */
    reload() {
      const state = JSON.parse(JSON.stringify({ ...H.snapshot(), decks: H.state.decks, boxes: H.state.boxes, boxSrc: H.state.boxSrc, keys: H.state.keys }));
      H = core.createTable(state, env(hostHooks));
      M = null;
      if (R.rulesOn) start(code);
    },
    /** What player `name` has on screen: {items (hidden ones as their backs), hand, asks, hint, secret, public, buttons}. */
    view(name) {
      const p = pids[name], mine = H.mine(p), r = H.state.rules;
      return {
        items: { ...H.publicItems(), ...mine.vis }, hand: mine.hand || [], asks: mine.ask || [], hint: mine.hint || null, secret: mine.sec ?? null,
        public: R.rulesOn ? r.public : {}, buttons: (R.rulesOn && r.public?.buttons || []).filter((b) => !b.pid || b.pid === p),
      };
    },
  };
  H.open(names[0]);
  for (const nm of names.slice(1)) R.job(pids[nm], { t: '_join', name: nm });
  H.drain();
  return R;
}

// --- a scenario: steps and what to expect of them ------------------------------------
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const STEP_KEYS = ['note', 'as', 'move', 'to', 'act', 'press', 'answer', 'ask', 'select', 'say', 'wait', 'join', 'leave', 'reload', 'print', 'refused', 'throws', 'log', 'told', 'expect'];
/** Plays scenario `sc` ({players?, seed?, rules?, steps}) on box `box` (null: the table a new room opens with; `rules`: a script to run over it).
 *  say(line) hears the report. Resolves the number of failures. See docs/agents/checking.md for the step grammar. */
export function play(box, sc, { say = console.log, trace = false, rules = null } = {}) {
  let fails = 0;
  const fail = (msg) => { fails++; say(`  ✗ ${msg}`); };
  const min = box?.players?.[0] ?? 2, names = sc.players || Array.from({ length: Math.max(min, 1) }, (_, k) => `P${k + 1}`);
  if (names.length > PIDS.length || new Set(names).size !== names.length) throw new Error(`"players" must be at most ${PIDS.length} different names`);
  const R = createRoom(names, sc.seed ?? 1), { pids, HOST } = R, t = () => R.H.api;
  const nameOf = (p) => names.find((nm) => pids[nm] === p) || p;
  /** The outcome of a job, checked: a hook that threw (unless the step expects it: `throws`, a part of its message), a host that refused the rules' change, a slow job. */
  function ran(what, fn, throws) {
    let o;
    try { o = fn(); } catch (err) { fail(`${what}: ${err.message}`); return { lines: [], notes: {}, toasts: [], said: [], console: [] }; }
    for (const x of [o, o.enabled].filter(Boolean)) {
      if (x.error && !(throws !== undefined && x.error.message.includes(throws))) fail(`${what}: the rules' ${x.error.hook} threw: ${x.error.message} — the app switches the rules off here`);
      for (const m of x.toasts) if (/rules? (disabled|script error)/i.test(m) && !x.error) fail(`${what}: ${m}`);
      if (x.ms > WATCHDOG_MS) fail(`${what}: took ${Math.round(x.ms)} ms — the app ends rules whose job takes ${WATCHDOG_MS} ms`);
      else if (x.ms > SLOW_MS) say(`  ! ${what}: took ${Math.round(x.ms)} ms here — slow on a phone (the app's limit is ${WATCHDOG_MS} ms a job)`);
    }
    if (trace) for (const x of [o, o.enabled].filter(Boolean)) {
      for (const l of x.lines) say(`      log   ${l}`);
      for (const [p, ms] of Object.entries(x.notes)) for (const m of ms) say(`      note  → ${nameOf(p)}: ${m}`);
      for (const m of [...x.toasts, ...x.said]) say(`      shown ${m}`);
      for (const m of x.console) say(`      console ${m}`);
    }
    return o;
  }
  // The box on the table, set up, its rules started
  if (box) {
    const add = ran('adding the box', () => R.job(HOST, { t: 'addBox', box }));
    if (!add.added) { fail(`the table refused the box: ${(add.notes[HOST] || add.console).join(' / ')}`); return fails; }
    const withRules = sc.rules !== false && !!box.rules;
    const up = ran('setting the box up', () => R.job(HOST, { t: 'setup', box: add.added, clear: true, ...(withRules && { rules: true }) }));
    const no = (up.notes[HOST] || []).find((m) => m.startsWith('🚫'));
    if (no) { fail(`set up refused: ${no}`); return fails; }
    const tb = R.H.state.table;
    say(`layout   ${names.length} players (${names.join(', ')}): ${Object.keys(R.H.state.items).length} items on a ${tb.shape} table, ${tb.w} × ${tb.h}`);
    if (withRules) say(R.rulesOn ? `rules    «${R.H.state.rules.name}» started${R.H.state.rules.public?.buttons?.length ? `, buttons: ${R.H.state.rules.public.buttons.map((b) => b.label).join(', ')}` : ''}` : 'rules    DID NOT START');
    if (withRules && !R.rulesOn && !fails) fail('the rules did not start');
  } else if (rules) {
    ran('starting the rules', () => R.job(HOST, { t: 'setRules', enabled: true, reset: true, code: rules }));
    say(R.rulesOn ? `rules    «${R.H.state.rules.name}» started` : 'rules    DID NOT START');
    if (!R.rulesOn && !fails) fail('the rules did not start');
  }
  /** The id an item reference names: an id (8 hex digits), an address (the top piece there) or a t.find query ({…, nth?}). */
  function ref(v) {
    if (typeof v === 'string' && R.H.state.items[v]) return v;
    if (typeof v === 'string') { const at = t().at(v); if (!at.length) throw new Error(`no piece at "${v}"`); return at.at(-1).id; }
    if (!isObj(v)) throw new Error(`an item is named by an id, an address or a query like {"type": "pawn"} (got ${JSON.stringify(v)})`);
    const { nth = 0, ...q } = v, found = t().find(q);
    if (!found[nth]) throw new Error(`no item matches ${JSON.stringify(q)}${nth ? ` (nth ${nth} of ${found.length})` : ''}`);
    return found[nth].id;
  }
  let last = { refused: '', lines: [], notes: {}, said: [] };
  /** The value of JS expression `src`: the names a scenario may use are t (the rules' facade, to read with), data and pub
   *  (t.data, t.public), P (name → player id), view(name), hand(name), id(reference), log (every line so far) and last (the step before). */
  function value(src) {
    const scope = { t: t(), data: R.H.state.rules?.data ?? {}, pub: R.H.state.rules?.public ?? {}, P: pids, view: R.view, hand: (nm) => R.view(nm).hand, id: ref, log: R.H.state.log.map((e) => e.txt), last };
    return new Function(...Object.keys(scope), `"use strict"; return (${src});`)(...Object.values(scope));
  }
  /** A step's value: a string that starts with "=" is an expression (value), anything else itself. */
  const calc = (v) => (typeof v === 'string' && v.startsWith('=') ? value(v.slice(1)) : v);
  /** Action `a` with its "=" values worked out and its item references resolved (id, ids, onto, pile, bag; the id of a button, an answer or a seat is its own). */
  const resolved = (a) => Object.fromEntries(Object.entries(a).map(([k, v0]) => { const v = calc(v0); return [k, ['rulesBtn', 'answer', 'seat'].includes(a.t) ? v : k === 'ids' && Array.isArray(v) ? v.map(ref) : ['id', 'onto', 'pile', 'bag'].includes(k) ? ref(v) : v]; }));
  /** The action of step `s` for player p. */
  function actionOf(s, p) {
    if (s.act) return resolved(s.act);
    if (s.move !== undefined) {
      const id = ref(calc(s.move)), it = R.H.state.items[id], { w, h } = core.sizeOf(it, R.H.state.boxes), TB = core.tableBoards(Object.entries(R.H.state.items), R.H.state.boxes);
      if (typeof s.to === 'string' && !core.resolveAddr(TB, s.to)?.b) throw new Error(`"to": no board on the table has the address "${s.to}"`);
      const at = typeof s.to === 'string' ? core.snapTo(TB, R.H.state.table, w, h, 0, 0, { at: s.to }) : Array.isArray(s.to) ? { x: s.to[0] - w / 2, y: s.to[1] - h / 2 } : null;
      if (!at) throw new Error('"move" needs "to": an address ("e4") or a table point [x, y] (the piece\'s centre)');
      return { t: it.k === 's' ? 'take' : 'move', id, x: at.x, y: at.y };
    }
    if (s.press !== undefined) {
      const named = (x) => x.id === s.press || x.label === s.press;
      // (a step that expects a refusal may press another player's button: the host is sent it, and refuses it as it would a forged click)
      const b = R.view(nameOf(p)).buttons.find(named) ?? (s.refused !== undefined ? R.H.state.rules?.public?.buttons?.find(named) : undefined);
      if (!b) throw new Error(`${nameOf(p)} has no button "${s.press}" (buttons: ${R.view(nameOf(p)).buttons.map((x) => x.label).join(', ') || 'none'})`);
      return { t: 'rulesBtn', id: b.id };
    }
    if (s.answer !== undefined) {
      const asks = R.view(nameOf(p)).asks, q = s.ask ? asks.find((x) => x.id === s.ask) : asks[0];
      if (!q) throw new Error(`${nameOf(p)} has no question${s.ask ? ` "${s.ask}"` : ''} waiting (waiting: ${asks.map((x) => x.id).join(', ') || 'none'})`);
      const v = calc(s.answer);
      if (q.options) return { t: 'answer', id: q.id, v: Number.isInteger(v) ? v : q.options.indexOf(v) }; // (an option by its label, or its place in the list)
      return { t: 'answer', id: q.id, v: q.pick === 'item' ? ref(v) : v };
    }
    if (s.select !== undefined) return { t: 'select', id: ref(calc(s.select)) };
    if (s.say !== undefined) return { t: 'chat', msg: String(s.say) };
    return null;
  }
  const has = (list, want) => (Array.isArray(want) ? want : [want]).every((w) => list.some((l) => l.includes(w)));
  for (const [k, s] of (sc.steps || []).entries()) {
    const label = `step ${k + 1}${s.note ? ` (${s.note})` : ''}`, bad = isObj(s) ? Object.keys(s).filter((x) => !STEP_KEYS.includes(x)) : ['(not an object)'];
    if (bad.length) { fail(`${label}: unknown field ${bad.join(', ')} — known: ${STEP_KEYS.join(', ')}`); continue; }
    const before = fails;
    let o = { lines: [], notes: {}, toasts: [], said: [], console: [] }, p = HOST;
    try {
      if (s.as !== undefined && !pids[s.as]) throw new Error(`"as": no player "${s.as}" (players: ${names.join(', ')})`);
      p = pids[s.as] || HOST;
      R.clk.t += 1000;
      if (s.wait !== undefined) { R.clk.t += 1000 * s.wait; o = ran(label, () => R.job(core.RULES, { t: '_tick' })); }
      else if (s.join !== undefined) {
        if (!pids[s.join]) { names.push(s.join); pids[s.join] = PIDS[names.length - 1].repeat(16); }
        o = ran(label, () => R.job(pids[s.join], { t: '_join', name: s.join }));
      } else if (s.leave !== undefined) o = ran(label, () => R.job(pids[s.leave], { t: '_leave' }));
      else if (s.reload) R.reload();
      else {
        const a = actionOf(s, p);
        if (a) o = ran(label, () => R.job(p, a), s.throws);
      }
      if (o.enabled) o = { ...o, lines: [...o.lines, ...o.enabled.lines], notes: { ...o.notes, ...o.enabled.notes } };
      const mine = o.notes[p] || [], no = mine.find((m) => m.startsWith('🚫')) || '';
      last = { refused: no, lines: o.lines, notes: Object.fromEntries(names.map((nm) => [nm, o.notes[pids[nm]] || []])), said: o.said };
      if (s.refused !== undefined ? !no || (typeof s.refused === 'string' && !no.includes(s.refused)) : !!no) {
        fail(`${label}: ${s.refused !== undefined ? `expected a refusal${typeof s.refused === 'string' ? ` saying "${s.refused}"` : ''}, got ${no ? `"${no}"` : 'none'}` : `refused: ${no}`}`);
      }
      if (s.throws !== undefined && !o.error) fail(`${label}: expected a hook to throw "${s.throws}", and none threw`);
      if (s.log !== undefined && !has(o.lines, s.log)) fail(`${label}: no log line with ${JSON.stringify(s.log)} — this step logged ${JSON.stringify(o.lines)}`);
      if (s.told !== undefined && !has(mine, s.told)) fail(`${label}: ${nameOf(p)} was not told ${JSON.stringify(s.told)} — notices: ${JSON.stringify(mine)}`);
      if (s.print !== undefined) say(`  = ${s.print} → ${JSON.stringify(value(s.print))}`);
      for (const src of s.expect === undefined ? [] : [s.expect].flat()) {
        let v;
        try { v = value(src); } catch (err) { fail(`${label}: expect ${src} threw: ${err.message}`); continue; }
        if (v !== true) fail(`${label}: expect ${src} → ${JSON.stringify(v) ?? String(v)}`);
      }
    } catch (err) { fail(`${label}: ${err.message}`); }
    if (fails === before) say(`  ✓ ${label}`);
  }
  return fails;
}

// --- the commands ---------------------------------------------------------------------
/** The line and column of a rules script's syntax error, as "file:line:col: message" (the app says the message alone). */
function syntaxOf(code, file) {
  try { new vm.Script(`"use strict"; (\n${code}\n);`, { filename: file, lineOffset: -1 }); return ''; } catch (err) {
    const at = /:(\d+)(?::(\d+))?\n/.exec(`${err.stack}\n`);
    return `${file}${at ? `:${at[1]}` : ''}: ${err.message}`;
  }
}
/** `check`: the box read and validated, laid out, its rules started, a scenario played. Resolves the number of failures. */
export async function check(src, { scenario, players, seed, rules = true, trace = false, say = console.log } = {}) {
  let box = null, code = null, dir = path.dirname(src), codeFile = path.basename(src);
  if (/\.js$/i.test(src)) {
    code = fs.readFileSync(src, 'utf8');
    say(`rules    ${codeFile} (${code.length.toLocaleString('en-US')} characters) — a rules script alone, over the table a new room opens with (one standard deck of 52 cards)`);
  } else {
    const L = await loadBox(src).catch((err) => { say(`ERROR    ${err.message}`); return null; });
    if (!L) return 1;
    ({ box, rulesFile: codeFile } = L);
    if (!/\.zip$/i.test(src)) dir = L.dir;
    const b = core.boxOfDef(box).box, n = (x, one, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;
    say(`box      «${b.name}» — ${n(Object.keys(b.types).length, 'piece type')}, ${n((box.decks || []).length, 'deck')}, ${n((b.setup || []).length, 'setup entry', 'setup entries')}, ${b.rules ? `rules of ${b.rules.length.toLocaleString('en-US')} characters` : 'no rules'}`);
    say(`files    ${L.used.join(', ')}`);
    for (const w of L.warnings) say(`warning  ${w}`);
    code = b.rules || null;
  }
  const bad = code && syntaxOf(code, codeFile);
  if (bad) { say(`ERROR    ${bad}`); return 1; }
  const file = scenario || (fs.existsSync(path.join(dir, 'scenario.json')) && !/\.(zip|js)$/i.test(src) ? path.join(dir, 'scenario.json') : null);
  let sc = {};
  if (file) {
    try { sc = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { say(`ERROR    ${path.basename(file)}: ${err.message}`); return 1; }
    const bad2 = isObj(sc) ? Object.keys(sc).filter((k) => !['players', 'seed', 'rules', 'steps', 'note'].includes(k)) : ['(not an object)'];
    if (bad2.length) { say(`ERROR    ${path.basename(file)}: unknown field ${bad2.join(', ')} — known: players, seed, rules, steps, note`); return 1; }
    say(`scenario ${path.basename(file)}: ${(sc.steps || []).length} steps`);
  }
  if (players) sc.players = Array.from({ length: players }, (_, k) => sc.players?.[k] ?? `P${k + 1}`); // (the scenario's own names stay; more are P3, P4, …)
  if (seed !== undefined) sc.seed = seed;
  if (!rules) sc.rules = false;
  let fails;
  try { fails = play(box, sc, { say, trace, rules: rules ? code : null }); } catch (err) { say(`ERROR    ${err.message}`); return 1; }
  say(fails ? `FAILED   ${fails} problem${fails === 1 ? '' : 's'}` : 'OK');
  return fails;
}
/** `pack`: folder `dir` as the .zip a person uploads — game.json and the files it names, nothing else. Resolves the zip's path. */
export async function pack(dir, out, say = console.log) {
  const L = await loadBox(dir), files = Object.fromEntries([L.main, ...L.used.filter((p) => p !== L.main)].map((p) => [p === L.main ? 'game.json' : p, L.files[p]]));
  const file = out || path.join(path.dirname(path.resolve(dir)), `${path.basename(path.resolve(dir))}.zip`), buf = zip(files);
  fs.writeFileSync(file, buf);
  say(`packed   ${file} (${buf.length.toLocaleString('en-US')} bytes): ${Object.keys(files).join(', ')}`);
  return file;
}

const USAGE = `usage: node box.mjs check <folder | game.json | box.zip | rules.js> [scenario.json] [--players N] [--seed N] [--no-rules] [--trace]
       node box.mjs pack  <folder> [out.zip]`;
/** The command line: resolves the exit status. */
async function main(argv) {
  const flags = new Set(argv.filter((a) => /^--[a-z-]+$/.test(a))), opt = (k) => { const i = argv.indexOf(k); return i < 0 ? undefined : Number(argv[i + 1]); };
  const args = argv.filter((a, k) => !a.startsWith('--') && !['--players', '--seed'].includes(argv[k - 1]));
  const [cmd, src, extra] = args;
  if (!src || !['check', 'pack'].includes(cmd) || !fs.existsSync(src)) { console.error(src && !fs.existsSync(src) ? `no such file or folder: ${src}` : USAGE); return 2; }
  if (cmd === 'pack') return pack(src, extra).then(() => 0, (err) => { console.log(`ERROR    ${err.message}`); return 1; });
  return (await check(src, { scenario: extra, players: opt('--players'), seed: opt('--seed'), rules: !flags.has('--no-rules'), trace: flags.has('--trace') })) ? 1 : 0;
}
/** Whether this file is the script Node was started with — by its real path, so that a link to it (or to a folder above it) still runs it. */
const isMain = () => !!process.argv[1] && fs.existsSync(process.argv[1]) && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
if (isMain()) {
  process.on('unhandledRejection', (err) => { console.error('box.mjs failed:', err); process.exit(2); });
  process.exitCode = await main(process.argv.slice(2));
}
