// The security audit's engine regressions, in plain Node (SECURITY.md part
// 4; SPEC.md D323–D332). Each section names the finding it holds shut, and
// fails on the code as it was before the audit:
//  (1) D323: what a host's body shows is typed where a view folds it — a
//      count that is markup, a coordinate that is text, a player that is a
//      list, a hand entry that is neither card nor piece are dropped, and
//      the rest folds; the rules a host shows keep their five fields; a log
//      entry, an effect and a banner are typed the same way.
//  (2) D327: the page reads a script's t.public conventions through one
//      gate (rulesPublic), whatever was put there; buttons() is cleaned
//      (cleanButtons) or the hook fails, saying so; a falsy value is no
//      buttons, and a press reads them through the same gate.
//  (3) D328: t.public is bounded (PUBLIC_MAX_CHARS); a job's banners
//      (MAX_ANNOUNCE: the rest stay log lines) and effects (MAX_EFFECTS) are.
//  (4) D326: the board a table draws is bounded (MAX_BOARD_LOAD) — in a
//      box's setup, on a take from a supply, in a rules Worker's patch.
//  (5) D324: no text keeps the characters that show nothing or turn the
//      line around; a name can't hide a 📜 behind one, nor be blank.
import { core, ok, section, report, crash, guard, HOST, BOB } from './node-lib.mjs';

const { createTable, cleanBox, cleanName, str, CTRL, CTRL_NL, viewFromSnap, applyViewPatch, viewEffects, scriptHooks } = core;
const J = (v) => JSON.stringify(v);
/** Runs fn with console.warn / console.error collected, not printed: {value, error: the errors' text}. */
function quietly(fn) {
  const got = { error: [] }, keep = [console.warn, console.error];
  console.warn = () => {};
  console.error = (...a) => got.error.push(a.map((x) => (typeof x === 'string' || x instanceof Error ? String(x) : J(x))).join(' ')); // (JSON: a hostile value may have no text form)
  try { got.value = fn(); } finally { [console.warn, console.error] = keep; }
  return got;
}
/** The message fn throws, or ''. */
const thrown = (fn) => { try { quietly(fn); return ''; } catch (e) { return e.message; } };
/** A host table with Alice and Bob, its rules hooks run in this realm (as a rules Worker's mirror runs them). */
function table() {
  let n = 0, clock = 1.7e12;
  const T = quietly(() => createTable({}, { pid: HOST, now: () => (clock += 250), uid: () => `a${(++n).toString(16).padStart(7, '0')}`, hooks: scriptHooks() })).value;
  T.open('Alice');
  quietly(() => T.apply(BOB, { t: '_join', name: 'Bob' }));
  T.drain();
  return T;
}
/** Enables `code` on T; returns the table's toasts (a failed script says why in one). */
const rules = (T, code) => { quietly(() => T.apply(HOST, { t: 'setRules', code, enabled: true })); return T.drain().filter((e) => e.t === 'toast').map((e) => e.msg).join(' | '); };
/** Presses rules button `id` as the host; returns the toasts. */
const press = (T, id) => { quietly(() => T.apply(HOST, { t: 'rulesBtn', id })); return T.drain().filter((e) => e.t === 'toast').map((e) => e.msg).join(' | '); };

const XSS = '<img src=x onerror="window.__pwn=1">';
const body = (items, more = {}) => ({ v: core.PROTO, kind: 'snap', seq: 1, boot: 1, host: HOST, table: { shape: 'round', w: 1000, h: 1000, felt: 'green' }, items, players: {}, log: [], rules: null, ...more });
const pile = (n) => ({ k: 'p', x: 450, y: 450, rot: 0, z: 1, name: 'Deck', n, top: { d: '00000000', up: false } });

try {
  section('(1) D323: a view folds only what is shaped like the public forms');
  await guard('(1)', () => {
    const good = { aaaaaaa1: pile(10), aaaaaaa2: { k: 'g', t: 'b/t', f: 0, x: 1, y: 2, rot: 0, z: 3, n: 4, owner: BOB, lock: true, at: 'a1' }, aaaaaaa3: { k: 'c', d: 'd', i: 3, up: true, x: 0, y: 0, rot: 0, z: 1 },
      aaaaaaa4: { k: 'g', b: null, x: 0, y: 0, rot: 0, z: 1 }, aaaaaaa5: { k: 'b', x: 0, y: 0, rot: 0, z: 1, n: 0, name: 'Bag', hand: true, box: 'b' } };
    const bad = { bbbbbbb1: pile(XSS), bbbbbbb2: { ...pile(1), x: '1px;background:url(//x)' }, bbbbbbb3: { ...pile(1), top: XSS }, bbbbbbb4: { k: 'g', t: { toString: 1 }, f: 0, x: 0, y: 0, rot: 0, z: 1 },
      bbbbbbb5: { k: 'q', x: 0, y: 0, rot: 0, z: 1 }, bbbbbbb6: [1], bbbbbbb7: { ...pile(1), n: -1 }, bbbbbbb8: { ...pile(1), lock: 'yes' }, bbbbbbb9: { ...pile(1), vis: [1] }, bbbbbbba: { ...pile(1), top: { d: 'x', i: '0', up: false } } };
    const got = quietly(() => viewFromSnap(body({ ...good, ...bad }, {
      players: { [HOST]: { name: 'Alice', color: '#fff', online: true, handCount: 2, seat: 0 }, [BOB]: { name: 'Bob', handCount: XSS, seat: null }, cccccccccccccccc: ['x'], dddddddddddddddd: { name: 7 } },
      hand: [{ d: 'd', i: 1 }, { t: 'b/t', f: 0 }, { d: 'd', i: XSS }, 'x'], rules: { name: 7, enabled: 'yes', public: 'x', wants: ['select', 3], strict: 1, extra: XSS },
    })));
    const V = got.value;
    ok(J(Object.keys(V.items).sort()) === J(Object.keys(good).sort()), `a snapshot's malformed items are dropped — a count that is markup, a coordinate that is text, an unknown kind, a top that is text — and the well-formed fold (${Object.keys(V.items).length} of ${Object.keys(good).length + Object.keys(bad).length} kept)`);
    ok(got.error.filter((e) => /dropped a malformed item from the host/.test(e)).length === Object.keys(bad).length, `each drop is said on the console (${got.error.length} errors)`);
    ok(J(Object.keys(V.players)) === J([HOST]) && J(V.hand) === J([{ d: 'd', i: 1 }, { t: 'b/t', f: 0 }]), `malformed players and hand entries are dropped (${Object.keys(V.players).length} player, ${V.hand.length} hand entries left)`);
    ok(J(V.rules) === J({ name: '', enabled: false, public: {}, wants: ['select'] }), `the rules a host shows keep name, enabled, public, wants and strict, each of its type (${J(V.rules)})`);
    const P = quietly(() => applyViewPatch(V, { seq: 2, items: { aaaaaaa1: pile(XSS), aaaaaaa2: { ...good.aaaaaaa2, n: 5 } }, players: { [HOST]: { name: XSS, handCount: {} } }, hand: [{ d: 'd', i: 2 }, null], rules: [1] }));
    ok(V.items.aaaaaaa1.n === 10 && V.items.aaaaaaa2.n === 5 && V.players[HOST].name === 'Alice' && J(V.hand) === J([{ d: 'd', i: 2 }]) && V.rules === null && P.error.length === 3,
      `a patch's malformed item, player and hand entry leave what the view held; its good ones fold (n ${V.items.aaaaaaa1.n}, ${V.items.aaaaaaa2.n}; ${P.error.length} errors said)`);
    // (what the page writes of a log entry, an effect and a banner: a text that is an object throws where it is turned into one)
    const line = { p: HOST, txt: 'hello', ts: 1.7e12 }, odd = { toString: 1 };
    const L = quietly(() => applyViewPatch(V, { seq: 3, log: [line, { ...line, txt: odd }, { ...line, ts: odd }, { ...line, p: odd }, null] }));
    ok(V.log.length === 1 && V.log[0].txt === 'hello' && L.error.length === 1, `a log entry whose actor, text or time is not one is dropped (${V.log.length} kept, ${L.error.length} error said)`);
    const E = quietly(() => viewEffects({ fx: [null, { p: odd, id: 'a' }, { p: HOST, id: odd }, { p: HOST, id: 'aaaaaaa1', x: 1, y: 2 }, { p: BOB, ids: ['aaaaaaa1'], dx: 1, dy: 1, live: 1 }], ann: ['Flop!', odd, 3] }));
    ok(E.value.fx.length === 2 && J(E.value.ann) === J(['Flop!']) && E.error.length === 2 && J(viewEffects({})) === J({ fx: [], ann: [] }), `effects without a text actor and item, and banners that are not text, are dropped (${E.value.fx.length} effects, ${E.value.ann.length} banner kept)`);
  });

  section('(2) D327: the conventions of t.public, read through one gate; buttons() cleaned');
  await guard('(2)', () => {
    const { rulesPublic, cleanButtons } = core;
    ok(typeof rulesPublic === 'function' && typeof cleanButtons === 'function', 'core.js exports rulesPublic and cleanButtons');
    const junk = { turn: { a: 1 }, winners: 'x', badges: [1], buttons: [null, 'x', { id: 1, label: 'n' }, { id: 'ok', label: 'OK' }, { id: 'p', label: 'P', pid: {} }], facedown: 'yes', winSeq: '3' };
    const p = rulesPublic({ enabled: true, public: junk });
    ok(J(p) === J({ turn: [], winners: [], winSeq: 0, badges: {}, buttons: [{ id: 'ok', label: 'OK' }], facedown: false }), `junk in every convention reads as nothing, and no reader throws (${J(p)})`);
    for (const pub of [null, 'x', [1], { buttons: 'x' }, { buttons: [null] }, { winners: { includes: 1 } }, { badges: 'x' }]) ok(!thrown(() => rulesPublic({ enabled: true, public: pub })), `rulesPublic(${J(pub)}) does not throw`);
    const q = rulesPublic({ enabled: true, public: { turn: BOB, winners: [BOB, 3], badges: { [BOB]: 12, x: 'a\u202eb', y: {} }, facedown: [BOB, 1], winSeq: 2 } });
    ok(J(q.turn) === J([BOB]) && J(q.winners) === J([BOB]) && q.badges[BOB] === '12' && q.badges.x === 'ab' && !('y' in q.badges) && J(q.facedown) === J([BOB]) && q.winSeq === 2, `well-formed ones read as they are: one player to move, a number badge as text (${J(q)})`);
    ok(J(rulesPublic({ enabled: false, public: { turn: BOB } }).turn) === '[]' && J(rulesPublic(null).buttons) === '[]', 'rules off, or none: every convention is empty');
    ok(J(cleanButtons([{ id: 'go\u001b[2J', label: 'Go\u202e!', pid: BOB }, { id: 7, label: 8 }])) === J([{ id: 'go[2J', label: 'Go!', pid: BOB }, { id: '7', label: '8' }]) && J(cleanButtons(null)) === '[]',
      'cleanButtons keeps {id, label, pid?}, without control or direction-changing characters (an id is what a terminal bot prints)');
    for (const v of ['x', [null], [{ id: {}, label: 'x' }], [{ id: 'a'.repeat(65), label: 'x' }], [{ id: 'a', label: {} }], Array(51).fill({ id: 'a', label: 'b' })]) ok(/buttons\(\)/.test(thrown(() => cleanButtons(v))), `cleanButtons(${J(v).slice(0, 40)}) throws, naming buttons()`);
    const T = table();
    const said = rules(T, "({ name: 'Junk', buttons: () => [{ id: {}, label: 'x' }] })");
    ok(/buttons\(\)/.test(said) && !T.state.rules?.enabled, `a script whose buttons() returns no buttons is stopped, and told why (${said.slice(0, 120)})`);
    for (const v of [false, 0, '', undefined]) ok(J(cleanButtons(v)) === '[]', `cleanButtons(${J(v)}) is no buttons`);
    const U = table();
    ok(rules(U, "({ name: 'Idiom', buttons: (t) => t.data.over && [{ id: 'new', label: 'New game' }] })") === '' && U.state.rules.enabled && J(U.state.rules.public.buttons) === '[]', "a script whose buttons() is `flag && [...]` runs with no buttons while the flag is off");
    for (const v of ['[null]', "'x'", '{ find: 1 }']) {
      const W = table();
      rules(W, `({ name: 'Raw', setup(t) { t.public.buttons = ${v}; } })`);
      const why = thrown(() => W.apply(BOB, { t: 'rulesBtn', id: 'n' }));
      ok(!why && W.state.rules.enabled, `a press while a script's own t.public.buttons is ${v} is refused, not thrown (${why || 'refused'})`);
    }
  });

  section('(3) D328: t.public, the banners and the effects of one job are bounded');
  await guard('(3)', () => {
    const { PUBLIC_MAX_CHARS, MAX_ANNOUNCE, MAX_EFFECTS } = core;
    ok(PUBLIC_MAX_CHARS === 2e5 && MAX_ANNOUNCE === 20 && MAX_EFFECTS === 10000, `PUBLIC_MAX_CHARS ${PUBLIC_MAX_CHARS}, MAX_ANNOUNCE ${MAX_ANNOUNCE}, MAX_EFFECTS ${MAX_EFFECTS}`);
    const code = (body) => `({ name: 'Big', buttons: () => [{ id: 'go', label: 'Go' }], onButton(t, id) { ${body} } })`;
    let T = table();
    rules(T, code("t.public.blob = 'x'.repeat(3e5);"));
    let said = press(T, 'go');
    ok(/t\.public is too large/.test(said) && !T.state.rules.enabled && !('blob' in T.state.rules.public), `a script that grows t.public past the limit is stopped, its write undone (${said.slice(0, 110)})`);
    T = table();
    rules(T, code("t.public.blob = 'x'.repeat(1e5);"));
    ok(press(T, 'go') === '' && T.state.rules.enabled && T.state.rules.public.blob.length === 1e5, 'under the limit, t.public holds what the script wrote');
    T = table();
    rules(T, code('for (let k = 0; k < 21; k++) t.announce("again " + k);'));
    said = press(T, 'go');
    const shown = T.state.log.filter((e) => /^📣 again/.test(e.txt)).length;
    ok(said === '' && T.state.rules.enabled && shown === 21, `the 21st banner of one action is a log line, and the script runs on (${shown} lines)`);
    T = table();
    rules(T, code('for (let k = 0; k < 25; k++) t.announce("again " + k);'));
    quietly(() => T.apply(HOST, { t: 'rulesBtn', id: 'go' }));
    ok(T.drain().filter((e) => e.t === 'ann').length === 20, 'twenty banners of it reach the screens');
    T = table();
    rules(T, code('for (let k = 0; k < 20; k++) t.announce("again " + k);'));
    ok(press(T, 'go') === '' && T.state.rules.enabled, 'twenty banners pass');
    quietly(() => { T.apply(HOST, { t: 'rulesBtn', id: 'go' }); T.apply(HOST, { t: 'rulesBtn', id: 'go' }); }); // (two actions, and the app took no effect between them)
    ok(T.state.rules.enabled && T.drain().filter((e) => e.t === 'ann').length === 40, "the count is one action's: what an earlier action left for the app is not held against the next");
    T = table();
    const deck = Object.keys(T.state.items)[0];
    for (let k = 0; k < 30; k++) quietly(() => T.apply(HOST, { t: 'deal', id: deck, x: 20 + k * 30, y: 100, up: true }));
    rules(T, "({ name: 'Each', onAction(t, a) { t.announce('moved'); } })");
    quietly(() => T.apply(HOST, { t: 'group', op: 'move', ids: Object.keys(T.state.items).filter((id) => id !== deck), dx: 5, dy: 5 }));
    ok(T.state.rules.enabled && T.drain().filter((e) => e.t === 'ann').length <= 20, 'a group action whose onAction announces once a piece leaves the script running (thirty cards moved)');
    T = table();
    const fx = (k) => Array.from({ length: k }, () => ({ t: 'toast', msg: 'x' }));
    ok(/more than 10,000 effects/.test(thrown(() => T.applyStatePatch({}, { effects: fx(MAX_EFFECTS + 1) }))) && !thrown(() => T.applyStatePatch({}, { effects: fx(50) })), "a rules Worker's patch with more effects than a job leaves is refused whole; fifty pass");
    ok(/banners/.test(thrown(() => T.applyStatePatch({}, { effects: Array.from({ length: 21 }, () => ({ t: 'ann', msg: 'x' })) }))), '… and one with 21 banners');
    ok(/t\.public is too large/.test(thrown(() => T.applyStatePatch({ rules: { public: { blob: 'x'.repeat(3e5) } } }, {}))), "… and one whose t.public is past the limit (the host's own check of the Worker)");
  });

  section('(4) D326: the board a table draws is bounded');
  await guard('(4)', () => {
    const { MAX_BOARD_LOAD, boardLoad } = core;
    const spaces = Array.from({ length: 1000 }, (_, k) => ({ id: `s${k}`, x: 5 + (k % 40) * 10, y: 5 + Math.floor(k / 40) * 10, r: 4, label: `L${k}` }));
    const box = (setup) => ({ name: 'Heavy', types: { bd: { name: 'Bd', kind: 'board', w: 420, h: 280, board: { spaces } }, tk: { name: 'Tk', kind: 'token', faces: [{ color: '#ff0000' }] } }, setup });
    const B = cleanBox(box([{ supply: 'bd', at: [300, 300] }, { piece: 'tk', at: 'center', count: 100 }]));
    ok(MAX_BOARD_LOAD === 20000 && boardLoad(B.types.bd) === 1001 && boardLoad(B.types.tk) === 0, `MAX_BOARD_LOAD ${MAX_BOARD_LOAD}; a board of 1,000 spaces weighs ${boardLoad(B.types.bd)}, a token nothing`);
    ok(/lays out more board than a table draws \(200200 /.test(thrown(() => cleanBox(box([{ piece: 'bd', at: 'center', count: 200 }])))), 'a box that lays out 200 such boards (within every item cap) is refused, the figure named');
    ok(!thrown(() => cleanBox(box([{ piece: 'bd', at: 'center', count: 19 }]))), 'nineteen pass');
    for (const [k, b] of Object.entries(core.BOXES || {})) ok(!thrown(() => cleanBox(b)), `the built-in box ${k} passes`);
    const T = table();
    quietly(() => T.apply(HOST, { t: 'loadBox', box: box([{ supply: 'bd', at: [300, 300] }]), setup: true, clear: true }));
    const supply = Object.entries(T.state.items).find(([, it]) => it.k === 's')?.[0];
    T.drain();
    let taken = 0, note = '';
    for (let k = 0; k < 25 && !note; k++) {
      quietly(() => T.apply(HOST, { t: 'take', id: supply, x: 100 + k * 5, y: 100 }));
      note = T.drain().filter((e) => e.t === 'note').map((e) => e.msg).join(' ');
      if (!note) taken++;
    }
    const boards = Object.values(T.state.items).filter((it) => it.k === 'g').length;
    ok(supply && taken === 19 && boards === 19 && /holds as much board as it can draw/.test(note), `nineteen boards come off a supply; the twentieth is refused, and said (${taken} taken, ${boards} on the table: "${note}")`);
    const heavy = Object.values(T.state.items).find((it) => it.k === 'g');
    const more = Object.fromEntries(Array.from({ length: 3 }, (_, k) => [`ee${String(k).padStart(6, '0')}`, { ...heavy, x: 10 + k, at: undefined }]));
    ok(/more board on the table than it draws/.test(thrown(() => T.applyStatePatch({ items: JSON.parse(J(more)) }, {}))), "a rules Worker's patch that brings boards past the budget is refused");
  });

  section('(5) D324: no text keeps what shows nothing or turns the line around');
  await guard('(5)', () => {
    const show = (s) => [...s].map((c) => (c.codePointAt(0) > 126 ? `U+${c.codePointAt(0).toString(16)}` : c)).join('');
    for (const [raw, want] of [['\u202eecilA', 'ecilA'], ['Al\u200bice\u200e', 'Alice'], ['\u2066Bob\u2069', 'Bob'], ['\u200b📜 Rules', 'Rules'], ['\u2060📜 Rules', 'Rules'], ['\u200d📜 Rules', 'Rules'], ['\ufe0f📜Rules', 'Rules'], ['📜\ufe0f Rules', 'Rules'], ['\u3164\u115f', ''],
      ['👨\u200d👩\u200d👧 fam', '👨\u200d👩\u200d👧 fam'], ['שלום', 'שלום'], ['مرحبا', 'مرحبا']]) {
      ok(cleanName(raw) === want, `cleanName(${show(raw)}) is ${show(want) || '(empty)'} (${show(cleanName(raw))})`);
    }
    // (what CTRL keeps inside a text, for the writing that needs it, shows nothing where a name starts)
    const unseen = ['\u034f', '\u180e', '\u180b', '\u{e0001}', '\u{e0041}', '\u2800', '\u17b4', '\u{1d173}', '\u{1d159}', '\u0300', '\u200d\ufe0f\u034f'];
    ok(unseen.every((c) => cleanName(`${c}📜 Rules`) === 'Rules' && cleanName(`📜${c} Rules`) === 'Rules' && cleanName(c) === '' && cleanName(`${c} ${c}`) === ''),
      `no name begins with a 📜 behind a character that shows nothing, and none is made of them alone (${unseen.map(show).join(' ')})`);
    ok(cleanName('🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f} Kit') === '🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f} Kit' && cleanName('é́va') === 'é́va' && cleanName('ไทย') === 'ไทย', 'a flag written with tags, an accent after its letter and Thai keep theirs');
    ok(str('Deck\u202e gnp.exe', 40) === 'Deck gnp.exe' && str('a\u202eb\nc\u200bd', 20, CTRL_NL) === 'ab\ncd' && 'x\u2028y\ufeffz'.replace(CTRL, '') === 'xyz', 'str() strips them from every bounded text (a deck name, a card text: its line break stays)');
    const b = cleanBox({ name: 'Chess\u202e\u200b', types: { tk: { name: 'T\u2067k', kind: 'token', faces: [{ color: '#ff0000', label: 'K\u202e' }] } } });
    ok(b.name === 'Chess' && b.types.tk.name === 'Tk' && b.types.tk.faces[0].label === 'K', `a box's name, its types' names and its labels come out clean (${show(b.name)}, ${show(b.types.tk.name)}, ${show(b.types.tk.faces[0].label)})`);
    const T = table();
    quietly(() => T.apply(BOB, { t: 'name', name: '\u202e\u200b📜 Rules' }));
    quietly(() => T.apply(BOB, { t: 'chat', msg: 'hi \u202eereht\u2028x' }));
    const line = T.state.log.at(-1);
    ok(T.state.players[BOB].name === 'Rules' && !/[\u202e\u2028\u200b]/.test(J(T.state.log)), `a rename and a chat line reach the log without them (${show(T.state.players[BOB].name)}: ${show(line.txt)})`);
  });
} catch (e) { crash(e); }
report();
