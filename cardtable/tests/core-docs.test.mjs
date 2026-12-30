// The documentation for agents who write games (cardtable/docs/agents,
// cardtable/llms.txt) and the checker they use (cardtable/tools/box.mjs), in
// plain Node. What the documents say is run, not trusted:
//  (1) The checker: a good box, a bad one (the error names the file and the
//      field; exit status 1), a .zip and `pack`, a rules script alone, the
//      warnings (a field the app ignores, a file nothing names), a syntax
//      error with its line, a hook that throws, the scenario grammar (every
//      step key), the exit statuses of the command itself.
//  (2) Every example under docs/agents/examples: it passes the checker with
//      no warning, its scenario has steps, it has its README and its play.js,
//      and its packed .zip checks the same.
//  (3) Every code block of the documents: a `json box=NAME` block is a
//      complete game.json, `js rules=NAME` its rules (or, with no such box,
//      a rules script alone), `json scenario=NAME` a scenario that must pass;
//      `json errors=NAME` rows [path, value, error] — the box with that field
//      set must be refused with exactly that text; a `sh` block of
//      `node cardtable/tools/…` commands followed by a `text` block must
//      print it. A block with any other label fails: nothing goes unchecked
//      by a typo.
//  (4) The drift guard: every method and property of the rules' `t`, every
//      hook, every action type and every game.json field the code knows is
//      named in the references — and the checker's own field lists
//      (FIELDS) are the code's. It fails when the code gains one.
//  (5) llms.txt and the documents' links: every file they point to exists.
// (3b) does (3) for the pages for people: each <pre data-check> of docs/*.html
// runs, or is letter for letter a block (3) ran; their links exist.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ok, section, report, crash, guard, APP_ROOT } from './node-lib.mjs';

const ROOT = path.join(APP_ROOT, 'cardtable'), DOCS = path.join(ROOT, 'docs/agents'), EXAMPLES = path.join(DOCS, 'examples'), TOOL = path.join(ROOT, 'tools/box.mjs');
const load = (rel) => import(`${pathToFileURL(path.join(ROOT, rel)).href}?v=1`); // (the instance box.mjs itself imports)
const core = await load('core.js');
const tool = await import(pathToFileURL(TOOL).href);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-docs-'));
const read = (f) => fs.readFileSync(f, 'utf8');
/** `check` of `src`, its report collected: {fails, out (the lines), text}. */
async function check(src, o = {}) {
  const out = [], fails = await tool.check(src, { ...o, say: (l) => out.push(l) });
  return { fails, out, text: out.join('\n') };
}
/** A box folder under TMP: {game.json: object | text, 'rules.js': text, …} → its path. */
function folder(name, files) {
  const dir = path.join(TMP, name);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [p, v] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v, null, 2));
  }
  return dir;
}
/** The command itself, from the checkout's root: {status, stdout, stderr}. */
const run = (...args) => spawnSync(process.execPath, [TOOL, ...args], { cwd: APP_ROOT, encoding: 'utf8' });
const BOARD = { name: 'Tiny', pieces: [{ id: 'board', kind: 'board', w: 300, grid: { type: 'square', cols: 3, rows: 3, cell: 100 } }, { id: 'pawn', kind: 'token', faces: [{ color: '#c00' }] }],
  setup: [{ piece: 'board', at: 'center' }, { piece: 'pawn', at: '1,1' }] };

try {
  // ---------------------------------------------------------------------------
  section('(1) The checker');
  await guard('a good box', async () => {
    const r = await check(folder('tiny', { 'game.json': BOARD }));
    ok(r.fails === 0 && r.out.at(-1) === 'OK', `a box with no rules and no scenario is read, validated and laid out: ${r.out.at(-1)}`);
    ok(r.out[0] === 'box      «Tiny» — 2 piece types, 0 decks, 2 setup entries, no rules' && r.out[1] === 'files    game.json', `the first lines say what was read: ${r.out.slice(0, 2).join(' / ')}`);
    ok(r.text.includes('layout   2 players (P1, P2): 2 items on a round table, 1300 × 1300'), 'the layout line counts the items on the table');
  });
  await guard('a bad box', async () => {
    const bad = structuredClone(BOARD);
    bad.pieces[1].w = 'wide';
    const r = await check(folder('bad', { 'game.json': bad }));
    ok(r.fails === 1 && r.out.at(-1) === 'ERROR    game.json: pieces[1] («pawn»): w must be a number', `a wrong value is an error naming the file and the field: ${r.out.at(-1)}`);
    const r2 = await check(folder('bad2', { 'game.json': '{ "name": "x", ' }));
    ok(r2.fails === 1 && r2.out[0].startsWith('ERROR    game.json is not valid JSON:'), `a game.json that is not JSON says so: ${r2.out[0]}`);
    const r3 = await check(folder('bad3', { 'game.json': { ...BOARD, pieces: [{ ...BOARD.pieces[0], img: 'art/board.png' }, BOARD.pieces[1]] } }));
    ok(r3.out.at(-1) === 'ERROR    game.json: pieces[0].img names "art/board.png", which isn\'t in the upload', `a missing image names the field and the file: ${r3.out.at(-1)}`);
    const r4 = await check(folder('bad4', { 'game.json': { ...BOARD, setup: [{ piece: 'pawn', at: 'z9' }] } }));
    ok(r4.fails === 1 && r4.out.at(-1).includes('setup[0]: at must be [x, y], "center", "seat", {seat: [dx, dy]}, an address on a board of the box or {board, at}'), `a setup entry on no address: ${r4.out.at(-1)}`);
  });
  await guard('warnings', async () => {
    const def = structuredClone(BOARD);
    Object.assign(def, { colour: 'red' });
    def.pieces[1].colour = 'red';
    def.setup[1].facing = 1;
    const kept = { 'README.md': 'x', 'scenario.json': { steps: [] }, 'play.js': '', 'art/pawn.svg': '<svg/>', 'shots/desk.png': Buffer.from([1, 2, 3]), 'tiny.zip': Buffer.from('PK'), '.notes': 'x' };
    const r = await check(folder('warn', { 'game.json': def, 'notes.png': Buffer.from([1, 2, 3]), ...kept }));
    ok(r.fails === 0, 'a field the app does not know is no error (the app ignores it)…');
    for (const at of ['colour', 'pieces[1].colour', 'setup[1].facing']) ok(r.text.includes(`warning  game.json: ${at} is not a field the app knows — it is ignored (a typo?)`), `…but a warning names it: ${at}`);
    ok(r.out.filter((l) => l.startsWith('warning')).length === 4 && r.text.includes('warning  notes.png is in the folder but game.json never names it (pack leaves it out)'),
      `a file nothing names is a warning; what an author keeps beside a game is not (${Object.keys(kept).join(', ')})`);
  });
  await guard('rules', async () => {
    const rules = (body) => `({ name: 'T', ${body} })`, def = { ...BOARD, rules: 'rules.js' };
    let r = await check(folder('r1', { 'game.json': def, 'rules.js': "({ name: 'T',\n  setup(t) { t.say('hi' }\n})" }));
    ok(r.fails === 1 && /^ERROR {4}rules\.js:2: /.test(r.out.at(-1)), `a syntax error names the rules file and the line: ${r.out.at(-1)}`);
    r = await check(folder('r2', { 'game.json': def, 'rules.js': rules("setup(t) { t.nope(); }") }));
    ok(r.fails >= 1 && r.text.includes("the rules' setup() threw: t.nope is not a function"), `a hook that throws fails the check, with the hook and the message: ${r.out.find((l) => l.includes('✗'))}`);
    r = await check(folder('r3', { 'game.json': def, 'rules.js': '42' }));
    ok(r.fails >= 1 && r.text.includes('script must evaluate to an ({...}) object'), `a script that is no object: ${r.out.find((l) => l.includes('✗'))}`);
    r = await check(folder('r4', { 'game.json': def, 'rules.js': rules('setup(t) { t.data.f = () => 1; }') }));
    ok(r.fails >= 1 && r.text.includes('t.data, t.public and t.secret hold JSON only'), `a function left in t.data: ${r.out.find((l) => l.includes('✗'))}`);
    r = await check(folder('r5', { 'game.json': def, 'rules.js': rules("setup(t) { t.say('up'); }, buttons() { return [{ id: 'go', label: 'Go' }]; }") }));
    ok(r.fails === 0 && r.text.includes('rules    «T» started, buttons: Go'), 'good rules start, and their buttons are listed');
    r = await check(folder('r5', { 'game.json': def, 'rules.js': rules("setup(t) { t.say('up'); }") }), { rules: false });
    ok(r.fails === 0 && !r.text.includes('rules    «T»'), '--no-rules lays the box out without them');
    const alone = path.join(TMP, 'alone.js');
    fs.writeFileSync(alone, rules("setup(t) { t.data.n = t.piles()[0].cards.length; }"));
    fs.writeFileSync(path.join(TMP, 'alone.json'), JSON.stringify({ steps: [{ expect: 'data.n === 52' }] }));
    r = await check(alone, { scenario: path.join(TMP, 'alone.json') });
    ok(r.fails === 0 && r.out[0].includes('a rules script alone, over the table a new room opens with (one standard deck of 52 cards)'), 'a rules script alone runs over a new room\'s table: one standard deck');
  });
  await guard('the scenario grammar', async () => {
    const code = `({ name: 'S', strict: true, allow: ['move'],
      setup(t) { t.data.n = 0; t.public.turn = t.players()[0].id; },
      validate(t, a) { if (a.to === 'a1') return 'Not there'; },
      onAction(t, a) { t.data.n++; },
      buttons(t) { return [{ id: 'ask', label: 'Ask me' }, { id: 'boom', label: 'Boom' }]; },
      onButton(t, id, p) { if (id === 'boom') throw new Error('kaboom'); t.ask(p, { id: 'q', prompt: 'Which?', options: ['One', 'Two'] }); },
      onAnswer(t, p, id, v) { t.tell(p, 'You said ' + v); t.announce('Answered'); },
      onSelect(t, p, id) { t.hint(p, { spaces: ['b2'] }); },
      onChat(t, msg, p) { t.say('heard ' + msg); },
      onTimer(t, tag) { t.say('timer ' + tag); },
      onJoin(t, p) { t.say('joined'); }, onLeave(t, p) { t.say('left'); } })`;
    const def = { ...BOARD, pieces: [{ ...BOARD.pieces[0], grid: { ...BOARD.pieces[0].grid, labels: 'chess' } }, BOARD.pieces[1]], setup: [BOARD.setup[0], { piece: 'pawn', at: 'b2' }], rules: 'rules.js' };
    const steps = [
      { note: 'a move by address', as: 'Ann', move: 'b2', to: 'c3', log: 'b2 → c3', expect: ['data.n === 1', "t.where(id('c3')) === 'c3'", 'pub.turn === P.Ann'] },
      { as: 'Bob', move: { type: 'pawn' }, to: 'a1', refused: 'Not there' },
      { as: 'Bob', move: 'c3', to: [650, 650], expect: "t.at('b2').length === 1" },
      { as: 'Bob', act: { t: 'flip', id: 'b2' }, refused: true },
      { as: 'Ann', press: 'Ask me', expect: "view('Ann').asks.length === 1 && view('Bob').asks.length === 0" },
      { as: 'Ann', answer: 'Two', ask: 'q', told: 'You said Two', expect: "last.said[0] === 'Answered' && last.notes.Ann[0] === 'You said Two'" },
      { as: 'Bob', select: 'b2', expect: "view('Bob').hint.spaces[0] === 'b2'" },
      { as: 'Bob', say: 'hello', log: 'heard hello' },
      { act: { t: 'chat', msg: '=String(1 + 1)' }, log: 'heard 2' },
      { join: 'Cy', log: 'joined' }, { leave: 'Cy', log: 'left' },
      { reload: true, expect: 'data.n === 6' }, // two moves, a button, an answer and two chat lines reached onAction
      { print: 'data.n' },
      { as: 'Ann', press: 'Boom', throws: 'kaboom' },
    ];
    const dir = folder('gram', { 'game.json': def, 'rules.js': code, 'scenario.json': { players: ['Ann', 'Bob'], steps } });
    let r = await check(dir);
    ok(r.fails === 0 && r.out.filter((l) => l.startsWith('  ✓')).length === steps.length, `every kind of step runs and passes (${r.out.filter((l) => l.includes('✗')).join(' | ') || 'no failure'})`);
    ok(r.text.includes('  = data.n → 6'), 'print shows a value');
    ok(JSON.stringify(Object.keys(Object.assign({}, ...steps)).sort()) === JSON.stringify(read(TOOL).match(/const STEP_KEYS = \[(.*?)\]/)[1].replace(/'/g, '').split(', ').filter((k) => k !== 'wait').sort()),
      'that scenario uses every step key the checker knows but wait');
    const failing = [
      [{ as: 'Ann', move: 'b2', to: 'c3', refused: true }, 'expected a refusal, got none'],
      [{ as: 'Bob', move: 'b2', to: 'a1' }, 'refused: 🚫 Not there'],
      [{ as: 'Ann', move: 'b2', to: 'c3', expect: 'data.n === 7' }, 'expect data.n === 7 → false'],
      [{ as: 'Ann', move: 'b2', to: 'c3', expect: 'data.n' }, 'expect data.n → 1'],
      [{ as: 'Ann', move: 'b2', to: 'c3', log: 'nothing like it' }, 'no log line with "nothing like it"'],
      [{ as: 'Ann', press: 'Boom' }, "the rules' onButton() threw: kaboom"],
      [{ as: 'Ann', press: 'Ask me', throws: 'kaboom' }, 'expected a hook to throw "kaboom", and none threw'],
      [{ as: 'Ann', press: 'Nope' }, 'Ann has no button "Nope" (buttons: Ask me, Boom)'],
      [{ as: 'Ann', answer: 'One' }, 'Ann has no question waiting'],
      [{ as: 'Zed', say: 'x' }, '"as": no player "Zed" (players: Ann, Bob)'],
      [{ as: 'Ann', move: 'c1', to: 'c3' }, 'no piece at "c1"'],
      [{ as: 'Ann', move: 'b2', to: 'k9' }, '"to": no board on the table has the address "k9"'],
      [{ as: 'Ann', moev: 'b2' }, 'unknown field moev — known: note, as, move'],
      [{ expect: 'nope.x' }, 'expect nope.x threw: nope is not defined'],
    ];
    for (const [step, want] of failing) {
      r = await check(dir, { scenario: (fs.writeFileSync(path.join(TMP, 'f.json'), JSON.stringify({ players: ['Ann', 'Bob'], steps: [step] })), path.join(TMP, 'f.json')) });
      ok(r.fails >= 1 && r.out.some((l) => l.startsWith('  ✗') && l.includes(want)) && r.out.at(-1).startsWith('FAILED'), `a failing step says why: ${want}`);
    }
    fs.writeFileSync(path.join(TMP, 'w.json'), JSON.stringify({ players: ['Ann', 'Bob'], steps: [{ note: 'time passes', wait: 5 }] }));
    const timed = folder('timed', { 'game.json': def, 'rules.js': "({ name: 'W', setup(t) { t.schedule(10, 'ding'); }, onTimer(t, tag) { t.say('timer ' + tag); } })", 'scenario.json': { steps: [{ wait: 2, expect: '!log.includes("timer ding")' }, { wait: 8, log: 'timer ding' }] } }); // (every step is one second by itself)
    r = await check(timed);
    ok(r.fails === 0, `wait moves the clock: a timer set for 10 s rings after it, not before (${r.out.filter((l) => l.includes('✗')).join(' | ') || 'ok'})`);
    r = await check(dir, { scenario: (fs.writeFileSync(path.join(TMP, 'u.json'), JSON.stringify({ stpes: [] })), path.join(TMP, 'u.json')) });
    ok(r.fails === 1 && r.out.at(-1) === 'ERROR    u.json: unknown field stpes — known: players, seed, rules, steps, note', 'a scenario file with an unknown field is refused');
    const a = await check(dir, { seed: 5, players: 3 });
    ok(a.text.includes('layout   3 players (Ann, Bob, P3)'), '--players sets how many play, keeping the names the scenario gave');
  });
  await guard('seat steps, refused presses, linked paths', async () => {
    const def = { name: 'S', table: { shape: 'rect', w: 800, h: 800 }, seats: [{ id: 'a', name: 'A', edge: 'bottom' }, { id: 'b', name: 'B', edge: 'top' }], pieces: [{ id: 'p', kind: 'token', w: 50, faces: [{ color: 'red' }] }], setup: [], rules: 'rules.js' };
    const code = "({ name: 'S', buttons: (t) => [{ id: 'go', label: 'Go', pid: t.players()[0]?.id }], onButton(t) { t.say('went'); } })";
    const dir = folder('seatsteps', { 'game.json': def, 'rules.js': code, 'scenario.json': { players: ['Ann', 'Bob'], steps: [
      { as: 'Bob', press: 'Go', refused: 'not available' },
      { as: 'Bob', act: { t: 'seat', watch: true } },
      { as: 'Bob', act: { t: 'seat', id: 'b' }, expect: "t.players().find((p) => p.name === 'Bob').seatId === 'b'" },
    ] } });
    const r = await check(dir);
    ok(r.fails === 0, `a seat's id is not an item reference, and another player's button can be pressed to see it refused (${r.out.filter((l) => l.includes('✗')).join(' | ') || 'ok'})`);
    fs.symlinkSync(ROOT, path.join(TMP, 'linked'));
    const c = spawnSync(process.execPath, [path.join(TMP, 'linked/tools/box.mjs'), 'check', dir], { encoding: 'utf8' });
    ok(c.status === 0 && c.stdout.trimEnd().endsWith('OK'), 'the command runs when reached through a link');
  });
  await guard('pack, a zip, the command', async () => {
    const dir = folder('pk', { 'game.json': { ...BOARD, rules: 'rules.js' }, 'rules.js': "({ name: 'P' })", 'notes.txt': 'x', 'scenario.json': { steps: [{ expect: 't.items().length === 2' }] } });
    const out = [], zip = await tool.pack(dir, path.join(TMP, 'pk.zip'), (l) => out.push(l));
    ok(Object.keys(tool.unzip(fs.readFileSync(zip))).join() === 'game.json,rules.js', `pack writes game.json and the files it names, nothing else: ${out[0]}`);
    const r = await check(zip);
    ok(r.fails === 0 && r.text.includes('rules    «P» started'), 'the .zip checks as the folder does');
    ok(Buffer.compare(fs.readFileSync(zip), fs.readFileSync(await tool.pack(dir, path.join(TMP, 'pk2.zip'), () => {}))) === 0, 'the same folder packs to the same bytes');
    let c = run('check', dir);
    ok(c.status === 0 && c.stdout.trimEnd().endsWith('OK') && c.stdout.includes('scenario scenario.json: 1 steps'), 'the command: status 0 and OK for a good box; its scenario.json is run without being named');
    c = run('check', folder('bad', { 'game.json': { name: 'x' } }));
    ok(c.status === 1 && c.stdout.includes('ERROR    game.json: pieces needs at least 1 entry (or the box a deck)') === false && c.stdout.startsWith('ERROR    game.json: '), `status 1 for a box that is refused: ${c.stdout.trim()}`);
    c = run('check', path.join(TMP, 'no-such'));
    ok(c.status === 2 && c.stderr.includes('no such file or folder'), 'status 2 for a path that does not exist');
    c = run('frobnicate');
    ok(c.status === 2 && c.stderr.startsWith('usage: node box.mjs check'), 'status 2 and the usage for a bad command');
    c = run('pack', dir, path.join(TMP, 'pk3.zip'));
    ok(c.status === 0 && c.stdout.startsWith('packed   ') && fs.existsSync(path.join(TMP, 'pk3.zip')), 'pack from the command line');
  });

  // ---------------------------------------------------------------------------
  section('(2) The examples');
  const examples = fs.readdirSync(EXAMPLES).filter((n) => fs.statSync(path.join(EXAMPLES, n)).isDirectory()).sort();
  ok(['eights', 'liars-dice', 'morris', 'noughts'].every((n) => examples.includes(n)), `the four examples are there: ${examples.join(', ')}`);
  for (const name of examples) {
    await guard(name, async () => {
      const dir = path.join(EXAMPLES, name), r = await check(dir), sc = JSON.parse(read(path.join(dir, 'scenario.json')));
      ok(r.fails === 0 && r.out.at(-1) === 'OK', `${name}: passes the checker (${r.out.filter((l) => l.includes('✗') || l.startsWith('ERROR')).join(' | ') || 'OK'})`);
      ok(!r.out.some((l) => l.startsWith('warning') || l.startsWith('  !')), `${name}: no warning, no slow step`);
      ok(sc.steps.length >= 8 && r.out.filter((l) => l.startsWith('  ✓')).length === sc.steps.length, `${name}: its scenario's ${sc.steps.length} steps all ran`);
      const lines = read(path.join(dir, 'README.md')).trim().split('\n').filter((l) => l.trim()).length;
      ok(lines >= 5 && lines <= 14 && read(path.join(dir, 'README.md')).includes(`node cardtable/tools/box.mjs check cardtable/docs/agents/examples/${name}`), `${name}: a short README (${lines} lines) with its check command`);
      ok(read(path.join(dir, 'play.js')).includes("require('../../../../tools/play.js')"), `${name}: a play.js that drives it in the real app (tests/t-docs.js runs it)`);
      for (const extra of fs.readdirSync(dir).filter((f) => /^scenario-.+\.json$/.test(f))) {
        const e = await check(dir, { scenario: path.join(dir, extra) });
        ok(e.fails === 0 && e.out.at(-1) === 'OK', `${name}: ${extra} passes (${e.out.filter((l) => l.includes('✗') || l.startsWith('ERROR')).join(' | ') || 'OK'})`);
      }
      const z = await check(await tool.pack(dir, path.join(TMP, `${name}.zip`), () => {}), { scenario: path.join(dir, 'scenario.json') });
      ok(z.fails === 0, `${name}: its packed .zip passes the same scenario`);
      const def = JSON.parse(read(path.join(dir, 'game.json')));
      ok(!JSON.stringify(def).includes('data:') && Object.keys(def).every((k) => tool.FIELDS.box.includes(k)), `${name}: game.json holds only fields the app knows`);
    });
  }

  // ---------------------------------------------------------------------------
  section('(3) The documents\' code blocks');
  const docs = fs.readdirSync(DOCS).filter((f) => f.endsWith('.md')).sort();
  ok(['README.md', 'art.md', 'checking.md', 'game-json.md', 'pitfalls.md', 'recipes.md', 'rules.md'].every((f) => docs.includes(f)), `the documents are there: ${docs.join(', ')}`);
  /** The fenced blocks of markdown `text`: [{lang, attrs: {key: value | true}, body, line}]. */
  const blocks = (text) => [...text.matchAll(/^```([^\n`]*)\n([\s\S]*?)^```\s*$/gm)].map((m) => {
    const [lang = '', ...rest] = m[1].trim().split(/\s+/);
    return { lang, attrs: Object.fromEntries(rest.map((a) => { const k = a.indexOf('='); return k < 0 ? [a, true] : [a.slice(0, k), a.slice(k + 1)]; })), body: m[2], line: text.slice(0, m.index).split('\n').length };
  });
  /** `obj` with the field at dotted `at` ("pieces.0.w") set to `v` (the string "<absent>": removed). */
  function withField(obj, at, v) {
    const o = structuredClone(obj), keys = at.split('.');
    let x = o;
    for (const k of keys.slice(0, -1)) x = x[k];
    if (v === '<absent>') delete x[keys.at(-1)]; else x[keys.at(-1)] = v;
    return o;
  }
  const KNOWN = { json: ['box', 'scenario', 'errors', 'fragment'], js: ['rules', 'fragment', 'play'], sh: [], text: ['output'], '': [] };
  let ran = { box: 0, rules: 0, scenario: 0, errors: 0, sh: 0 };
  for (const f of docs) {
    const all = blocks(read(path.join(DOCS, f))), boxes = {}, rules = {}, at = (b) => `${f}:${b.line}`;
    for (const b of all) {
      const extra = Object.keys(b.attrs).filter((k) => !(KNOWN[b.lang] || []).includes(k));
      if (!(b.lang in KNOWN) || extra.length || (b.lang === 'json' && !Object.keys(b.attrs).length) || (b.lang === 'js' && !Object.keys(b.attrs).length)) {
        ok(false, `${at(b)}: a block labelled "${b.lang} ${Object.keys(b.attrs).join(' ')}" is not one this test runs (json box= | scenario= | errors= | fragment; js rules= | fragment | play; sh; text; text output; text output=)`);
      }
      if (b.lang === 'json' && b.attrs.box) boxes[b.attrs.box] = b;
      if (b.lang === 'js' && b.attrs.rules) rules[b.attrs.rules] = b;
      if (b.lang === 'json' && b.attrs.fragment) { try { JSON.parse(b.body); } catch (err) { ok(false, `${at(b)}: a JSON fragment that is not JSON (${err.message})`); } }
      if (b.lang === 'js' && (b.attrs.fragment || b.attrs.play)) { try { new Function(b.body); } catch (err) { ok(false, `${at(b)}: a JavaScript fragment that does not parse (${err.message})`); } }
    }
    /** The folder (or the lone rules file) that blocks `name` of this document make. */
    const made = (name) => {
      if (!boxes[name]) return fs.writeFileSync(path.join(TMP, `${name}.js`), rules[name].body) ?? path.join(TMP, `${name}.js`);
      return folder(`doc-${name}`, { 'game.json': boxes[name].body, ...(rules[name] && { 'rules.js': rules[name].body }) });
    };
    for (const [name, b] of Object.entries(boxes)) {
      await guard(at(b), async () => {
        const r = await check(made(name));
        ran.box++;
        ok(r.fails === 0 && !r.out.some((l) => l.startsWith('warning')), `${at(b)}: the box «${name}» is valid, with no warning (${r.out.filter((l) => /^(ERROR|warning|FAILED)| ✗/.test(l)).join(' | ') || 'OK'})`);
        ok(!!rules[name] === (typeof JSON.parse(b.body).rules === 'string'), `${at(b)}: «${name}» names rules.js exactly when the document gives its rules`);
      });
    }
    for (const [name, b] of Object.entries(rules)) {
      if (all.some((x) => x.attrs.scenario === name)) continue; // (run with its scenario, below)
      await guard(at(b), async () => { const r = await check(made(name)); ran.rules++; ok(r.fails === 0, `${at(b)}: the rules «${name}» start (${r.out.filter((l) => /^ERROR| ✗/.test(l)).join(' | ') || 'OK'})`); });
    }
    for (const b of all.filter((x) => x.attrs.scenario)) {
      await guard(at(b), async () => {
        const name = b.attrs.scenario;
        if (!boxes[name] && !rules[name]) return ok(false, `${at(b)}: a scenario for «${name}», which this document neither gives as a box nor as rules`);
        const file = path.join(TMP, 'doc-scenario.json');
        fs.writeFileSync(file, b.body);
        const r = await check(made(name), { scenario: file }), n = JSON.parse(b.body).steps.length;
        ran.scenario++;
        return ok(r.fails === 0 && r.out.filter((l) => l.startsWith('  ✓')).length === n, `${at(b)}: the scenario of «${name}» passes, ${n} steps (${r.out.filter((l) => /^ERROR| ✗/.test(l)).join(' | ') || 'OK'})`);
      });
    }
    for (const b of all.filter((x) => x.attrs.errors)) {
      await guard(at(b), async () => {
        const base = JSON.parse(boxes[b.attrs.errors].body), rows = JSON.parse(b.body), wrong = [];
        for (const [field, value, error] of rows) {
          const r = await check(folder('doc-err', { 'game.json': withField(base, field, value) }), { rules: false });
          if (r.out.at(-1) !== `ERROR    ${error}`) wrong.push(`${field} = ${JSON.stringify(value)} → "${r.out.at(-1)}", the document says "ERROR    ${error}"`);
        }
        ran.errors += rows.length;
        ok(!wrong.length, `${at(b)}: ${rows.length} wrong values are each refused with the text the document gives${wrong.length ? `: ${wrong.join(' ;; ')}` : ''}`);
      });
    }
    for (const b of all.filter((x) => x.lang === 'text' && typeof x.attrs.output === 'string')) {
      await guard(at(b), async () => { // the folder as a reader makes it: game.json, rules.js and scenario.json side by side
        const name = b.attrs.output, sc = all.find((x) => x.attrs.scenario === name);
        const r = await check(folder(`doc-out-${name}`, { 'game.json': boxes[name].body, ...(rules[name] && { 'rules.js': rules[name].body }), ...(sc && { 'scenario.json': sc.body }) }));
        ran.sh++;
        ok(r.text.trim() === b.body.trim(), `${at(b)}: checking «${name}» prints what the document shows${r.text.trim() === b.body.trim() ? '' : `\n--- got\n${r.text}\n--- the document\n${b.body}`}`);
      });
    }
    for (const [k, b] of all.entries()) {
      if (b.lang !== 'sh') continue;
      const cmds = b.body.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')), next = all[k + 1], mine = cmds.filter((c) => c.startsWith('node cardtable/tools/box.mjs '));
      if (!mine.length || next?.lang !== 'text' || next.attrs.output !== true) continue; // (other commands — serving the app, a browser — are t-docs.js's)
      const got = mine.map((c) => spawnSync('sh', ['-c', c], { cwd: APP_ROOT, encoding: 'utf8' }).stdout).join('');
      ran.sh++;
      ok(got.trim() === next.body.trim(), `${at(b)}: \`${mine.join(' ; ')}\` prints what the document shows${got.trim() === next.body.trim() ? '' : `\n--- got\n${got}\n--- the document\n${next.body}`}`);
    }
  }
  ok(ran.box >= 8 && ran.scenario >= 12 && ran.errors >= 40 && ran.sh >= 3, `the documents' blocks ran: ${JSON.stringify(ran)}`);
  const shown = blocks(read(path.join(DOCS, 'checking.md'))).find((b) => b.attrs.play)?.body.trim();
  ok(shown === read(path.join(EXAMPLES, 'noughts/play.js')).trim(), 'checking.md shows the noughts example\'s play.js as it is (tests/t-docs.js runs that file, and the guide\'s own play block)');

  // ---------------------------------------------------------------------------
  section('(3b) The code blocks of the pages for people (docs/*.html, <pre data-check="…">)');
  const PAGES = path.join(ROOT, 'docs'), pages = fs.readdirSync(PAGES).filter((f) => f.endsWith('.html')).sort();
  const unescape = (x) => x.replace(/&(lt|gt|quot|amp);/g, (_, e) => ({ lt: '<', gt: '>', quot: '"', amp: '&' }[e]));
  /** Every checked block of every page, by its label (a label names one block). */
  const shownOnPages = Object.fromEntries(pages.flatMap((f) => [...read(path.join(PAGES, f)).matchAll(/<pre[^>]*data-check="([^"]+)"><code>([\s\S]*?)<\/code>/g)].map((m) => [m[1], unescape(m[2]).trim()])));
  const agentBlocks = docs.flatMap((f) => blocks(read(path.join(DOCS, f))).map((b) => b.body.trim()));
  const art = fs.readFileSync(path.join(EXAMPLES, 'eights/art/back.png'));
  const onPage = async (label, files) => {
    const r = await check(folder(`page-${label.replace(/\W+/g, '-')}`, files));
    ok(r.fails === 0 && !r.out.some((l) => l.startsWith('warning')), `the pages' block «${label}» checks (${r.out.filter((l) => /^(ERROR|warning|FAILED)| ✗/.test(l)).join(' | ') || 'OK'})`);
  };
  for (const [label, body] of Object.entries(shownOnPages)) {
    await guard(label, async () => {
      if (label === 'json image-box') return onPage(label, { 'game.json': body, 'chart.png': art, 'star.png': art });
      if (label.startsWith('json box=') && label !== 'json box=reference') return onPage(label, { 'game.json': body });
      if (label === 'js rules=highcard') { const file = path.join(TMP, 'highcard.js'); fs.writeFileSync(file, body); const r = await check(file); return ok(r.fails === 0, `the pages' block «${label}» starts`); }
      if (label === 'js rules=turns') return onPage(label, { 'game.json': { ...JSON.parse(shownOnPages['json box=board']), rules: 'rules.js' }, 'rules.js': body, 'scenario.json': shownOnPages['json scenario=turns'] });
      if (label === 'json scenario=turns') return undefined; // (run with its rules, above)
      return ok(agentBlocks.includes(body), `the pages' block «${label}» is, letter for letter, a tested block of docs/agents`);
    });
  }
  ok(Object.keys(shownOnPages).length >= 18, `${Object.keys(shownOnPages).length} blocks of the pages were checked`);
  for (const f of pages) {
    const text = read(path.join(PAGES, f));
    const lost = [...text.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1]).filter((u) => !/^(https?:|data:|mailto:)/.test(u)).filter((u) => {
      const [to, anchor] = u.split('#'), file = path.join(PAGES, to || f), target = to.endsWith('/') ? path.join(file, 'index.html') : file;
      return !fs.existsSync(target) || (anchor && target.endsWith('.html') && !read(target).includes(`id="${anchor}"`));
    });
    ok(!lost.length, `${f}: every relative link, picture and section of it exists${lost.length ? ` — lost: ${lost.join(', ')}` : ''}`);
  }

  // ---------------------------------------------------------------------------
  section('(4) The drift guard: what the code knows, the references name');
  const src = read(path.join(ROOT, 'core.js')), rulesDoc = read(path.join(DOCS, 'rules.md')), jsonDoc = read(path.join(DOCS, 'game-json.md'));
  const named = (doc, w) => doc.includes(`\`${w}\``) || new RegExp(`\`[^\`\\n]*\\b${w.replace(/[$]/g, '\\$')}\\b[^\`\\n]*\``).test(doc);
  const lack = (doc, words) => words.filter((w) => !named(doc, w));
  // the facade: every own property of a table's `t`
  const api = core.createTable({}, { pid: 'a'.repeat(16), now: () => 0, random: Math.random, uid: () => 'x', hooks: { load: () => '', has: () => false, flag: () => undefined, call() {} } }).api;
  const members = Object.getOwnPropertyNames(api).sort();
  ok(members.length >= 60, `the rules' t has ${members.length} methods and properties`);
  const undocumented = members.filter((m) => !new RegExp(`\`t\\.${m}\\b`).test(rulesDoc));
  ok(!undocumented.length, `rules.md names every one as \`t.name\`${undocumented.length ? ` — missing: ${undocumented.join(', ')}` : ''}`);
  const invented = [...new Set([...rulesDoc.matchAll(/`t\.([A-Za-z]\w*)/g)].map((m) => m[1]))].filter((m) => !members.includes(m));
  ok(!invented.length, `…and names none that does not exist${invented.length ? ` — ${invented.join(', ')}` : ''}`);
  // the hooks: every name the engine calls or asks the script for
  const hooks = [...new Set([/hooks\.(?:has|call|flag\??\.?)\(\s*'(\w+)'/g, /\b(?:tryHook|afterHook)\(\s*'(\w+)'/g, /\[\s*'(on[A-Z]\w+)'/g, /then\.push\(\[?\s*'(\w+)'/g].flatMap((re) => [...src.matchAll(re)].map((m) => m[1])))].sort();
  ok(hooks.length >= 14 && ['setup', 'handle', 'validate', 'onAction', 'buttons', 'onTimer', 'strict', 'allow'].every((x) => hooks.includes(x)), `the engine knows ${hooks.length} hooks and flags: ${hooks.join(', ')}`);
  ok(!lack(rulesDoc, hooks).length, `rules.md names every hook${lack(rulesDoc, hooks).length ? ` — missing: ${lack(rulesDoc, hooks).join(', ')}` : ''}`);
  // the actions
  const actions = [...new Set([...core.PUBLIC_ACTIONS, ...core.HOST_ACTIONS, ...core.GROUP_OPS])].sort();
  ok(actions.length >= 40 && !lack(rulesDoc, actions).length, `rules.md names every one of the ${actions.length} action types${lack(rulesDoc, actions).length ? ` — missing: ${lack(rulesDoc, actions).join(', ')}` : ''}`);
  // game.json: the fields each validator reads, against the checker's lists and the reference
  /** The source of function `name` in `text` (to its closing brace at the same indent). */
  const fn = (text, name) => { const m = new RegExp(`^( *)(?:export )?(?:async )?function ${name}\\(`, 'm').exec(text); return text.slice(m.index, text.indexOf(`\n${m[1]}}\n`, m.index)); };
  const reads = (code, vars) => [...new Set([...code.matchAll(new RegExp(`\\b(?:${vars})\\.(?:has|get|num|int|count|one|bool|text|color|list|map|pair|json|fail)\\(\\s*'(\\w+)'`, 'g'))].map((m) => m[1]))].sort();
  const F = tool.FIELDS, same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  const flags = Object.keys(Object.fromEntries([...fn(src, 'cleanBox').matchAll(/FLAGS/g)].length ? [...src.match(/const FLAG_READ = \{([\s\S]*?)\n\};/)[1].matchAll(/(\w+): \(R\)/g)].map((m) => [m[1], 1]) : []));
  const board = fn(src, 'cleanBoard'), setup = fn(src, 'cleanSetup'), deckOf = fn(read(path.join(ROOT, 'boxio.js')), 'deckOf'), fromDef = fn(src, 'boxFromDef');
  const struct = fromDef.match(/STRUCT = \[(.*?)\]/)[1].replace(/'/g, '').split(', ');
  const levels = [
    ['face', reads(fn(src, 'cleanFace'), 'R'), F.face],
    ['piece', [...reads(fn(src, 'cleanType'), 'R').filter((k) => k !== 'board'), ...struct, 'id', 'img'], F.piece],
    ['back', [...flags, 'id', 'face', ...fromDef.match(/for \(const \{ id, (.*?), face, \.\.\.flags \}/)[1].split(', ')], F.back],
    ['grid', reads(fn(src, 'cleanGrid'), 'R'), F.grid],
    ['board', reads(board, 'R'), struct],
    ['space', reads(board, 'S'), F.space],
    ['zone', reads(board, 'Z'), F.zone],
    ['table', reads(fn(src, 'cleanTable'), 'R'), F.table],
    ['seat', reads(fn(src, 'cleanSeats'), 'R').filter((k) => k !== 'seats'), F.seat],
    ['entry', reads(setup, 'R').filter((k) => !['deck', 'piece', 't'].includes(k)).concat(['piece', 'supply', 'deck', 'forEachSeat', 'group']), F.entry],
    ['member', reads(setup, 'M').concat(['f', 'up', 't']), F.member], // (a bag member's own t, f and up are read without the M() reader)
    ['box', reads(fn(src, 'cleanBox'), 'R').filter((k) => !['imgs', 'types'].includes(k)).concat(['pieces', 'id']), F.box],
    ['card', [...new Set([...deckOf.matchAll(/\be\.(\w+)\b/g)].map((m) => m[1]))], F.card],
    ['deck', [...new Set([...deckOf.matchAll(/\bm\.(\w+)\b/g)].map((m) => m[1])), 'id'], F.deck],
  ];
  for (const [level, code, listed] of levels) {
    const a = [...new Set(code)], more = a.filter((k) => !listed.includes(k)), less = listed.filter((k) => !a.includes(k));
    ok(same(a, listed), `game.json ${level}: the checker's field list is the code's (${a.length} fields)${more.length ? ` — the code also reads: ${more.join(', ')}` : ''}${less.length ? ` — the code no longer reads: ${less.join(', ')}` : ''}`);
  }
  for (const [level, list] of Object.entries(F)) ok(!lack(jsonDoc, list).length, `game-json.md names every ${level} field${lack(jsonDoc, list).length ? ` — missing: ${lack(jsonDoc, list).join(', ')}` : ''}`);
  const consts = { MAX_TYPES: core.MAX_TYPES, MAX_FACES: core.MAX_FACES, MAX_SPACES: core.MAX_SPACES, MAX_ZONES: core.MAX_ZONES, MAX_LINKS: core.MAX_LINKS, MAX_SEATS: core.MAX_SEATS, MAX_SETUP_ITEMS: core.MAX_SETUP_ITEMS,
    MAX_ITEMS: core.MAX_ITEMS, MAX_RULES_CHARS: core.MAX_RULES_CHARS, DATA_MAX_CHARS: core.DATA_MAX_CHARS, ASK_MAX: core.ASK_MAX, HINT_MAX: core.HINT_MAX, MAX_TIMERS: core.MAX_TIMERS, MAX_DECK_CARDS: core.MAX_DECK_CARDS };
  const both = jsonDoc + rulesDoc, off = Object.entries(consts).filter(([, v]) => !both.includes(v.toLocaleString('en-US')) && !both.includes(String(v)));
  ok(!off.length, `the references give the limits the code has${off.length ? ` — not found: ${off.map(([k, v]) => `${k} = ${v}`).join(', ')}` : ''}`);
  const watchdog = Number(read(path.join(ROOT, 'app.js')).match(/RULES_TIMEOUT_MS = (\d+)/)[1]);
  ok(rulesDoc.includes(`${watchdog / 1000} seconds`) && read(TOOL).includes(`WATCHDOG_MS = ${watchdog}`), `the watchdog's ${watchdog} ms is the documents' and the checker's`);

  // ---------------------------------------------------------------------------
  section('(5) llms.txt and the links');
  const llms = read(path.join(ROOT, 'llms.txt'));
  for (const f of [...docs.map((d) => `docs/agents/${d}`), 'tools/box.mjs', 'tools/play.js', 'tools/svg2png.js', ...examples.map((e) => `docs/agents/examples/${e}/`)]) {
    ok(llms.includes(`cardtable/${f}`) && llms.includes(`https://tools.galk.cc/cardtable/${f}`), `llms.txt gives ${f} by its path in the repository and by its address`);
  }
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const unlisted = walk(EXAMPLES).map((x) => path.relative(ROOT, x).split(path.sep).join('/')).filter((x) => !llms.includes(`https://tools.galk.cc/cardtable/${x}`));
  ok(!unlisted.length, `llms.txt links every file of every example${unlisted.length ? ` — missing: ${unlisted.join(', ')}` : ''}`);
  for (const f of [...docs.map((d) => path.join(DOCS, d)), path.join(ROOT, 'llms.txt')]) {
    const links = [...read(f).matchAll(/\]\(([^)#\s]*)(?:#([^)\s]*))?\)/g)].map((m) => ({ to: m[1], anchor: m[2], file: m[1] ? path.resolve(path.dirname(f), m[1]) : f })).filter((l) => !/^https?:/.test(l.to));
    const dead = links.filter((l) => !fs.existsSync(l.file)).map((l) => l.to);
    ok(!dead.length, `${path.basename(f)}: every relative link leads to a file${dead.length ? ` — dead: ${dead.join(', ')}` : ''}`);
    /** The anchors of markdown file `file`: its headings, lower case, punctuation dropped, spaces as hyphens (as the site that shows it makes them). */
    const anchors = (file) => [...read(file).matchAll(/^#+ (.*)$/gm)].map((m) => m[1].toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-'));
    const lost = links.filter((l) => l.anchor && fs.existsSync(l.file) && l.file.endsWith('.md') && !anchors(l.file).includes(l.anchor)).map((l) => `${l.to}#${l.anchor}`);
    ok(!lost.length, `${path.basename(f)}: every link to a section names a heading that exists${lost.length ? ` — lost: ${lost.join(', ')}` : ''}`);
    const away = [...new Set([...read(f).matchAll(/https:\/\/tools\.galk\.cc\/cardtable\/([^\s)>`'"]*)/g)].map((m) => m[1].replace(/[.,;]$/, '')))].filter((u) => u && !u.includes('$') && !(fs.existsSync(path.join(ROOT, u)) && fs.statSync(path.join(ROOT, u)).isFile()));
    ok(!away.length, `${path.basename(f)}: every address under the deployed app is a file of the repository${away.length ? ` — not a file: ${away.join(', ')}` : ''}`);
    const jargon = read(f).match(/\b(?:D\d{2,3}|[Pp]hase \d|spec §\w+|§\d\w*)\b/g);
    ok(!jargon, `${path.basename(f)}: no internal jargon (decision ids, phase numbers, spec sections)${jargon ? ` — ${[...new Set(jargon)].join(', ')}` : ''}`);
  }
} catch (e) { crash(e); } finally { fs.rmSync(TMP, { recursive: true, force: true }); }
report();
