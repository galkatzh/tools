// Card Table — the documentation for agents (docs/agents), in the real app:
// every example's play.js (two browsers, one of them a phone, the box
// uploaded through the 📦 dialog), the guide's first game saved the way its
// reader saves it, and the image tool (an SVG drawn to a PNG, checked, and
// shown on a guest's screen). core-docs.test.mjs is the half that needs no
// browser. Each play is a process of its own, as an author runs it.
//   node t-docs.js [a folder that keeps the screenshots]
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const h = require('./h.js');

const ROOT = path.join(h.APP_ROOT, 'cardtable'), DOCS = path.join(ROOT, 'docs/agents'), EXAMPLES = path.join(DOCS, 'examples'), TOOLS = path.join(ROOT, 'tools');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-docs-')), SHOTS = process.argv[2] ? path.resolve(process.argv[2]) : path.join(TMP, 'shots');
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true })); // (on every way out: report() and crash() exit the process)
const read = (f) => fs.readFileSync(f, 'utf8');
/** `node file ...args` from the checkout's root: {status, out (stdout and stderr)}. */
function node(file, ...args) {
  const r = spawnSync(process.execPath, [file, ...args], { cwd: h.APP_ROOT, encoding: 'utf8', timeout: 240000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}
/** The body of the one fenced block of `text` whose label is exactly `label` ("js play"). */
function block(text, label) {
  const found = [...text.matchAll(/^```([^\n`]*)\n([\s\S]*?)^```\s*$/gm)].filter((m) => m[1].trim() === label);
  if (found.length !== 1) throw new Error(`${found.length} blocks labelled "${label}" (one is wanted)`);
  return found[0][2];
}
/** A PNG's width and height from its header, or null when `file` is no PNG. */
function pngSize(file) {
  const b = fs.readFileSync(file);
  return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null;
}
/** Runs play script `file` and checks its end: every check passed, no error in a browser, screenshots written to the new folder `shots`. */
function play(what, file, shots) {
  const r = node(file, shots), checks = (r.out.match(/^ {2}✓/gm) || []).length;
  h.ok(r.status === 0 && r.out.includes('ALL TESTS PASSED') && checks >= 2 && !/PAGEERROR|WATCHDOG|TEST CRASHED/.test(r.out),
    `${what}: its play.js passes in the real app (${checks} checks)${r.status === 0 ? '' : `\n${r.out.split('\n').filter((l) => /✗|PAGEERROR|CRASH|Error|console\.error/.test(l)).slice(0, 12).join('\n')}`}`);
  const made = fs.existsSync(shots) ? fs.readdirSync(shots).filter((f) => f.endsWith('.png')) : [];
  h.ok(made.length >= 2 && made.every((f) => pngSize(path.join(shots, f))), `${what}: it wrote screenshots (${made.join(', ')})`);
}

try {
  h.section('(1) The examples, each played by its own play.js');
  for (const name of fs.readdirSync(EXAMPLES).filter((n) => fs.statSync(path.join(EXAMPLES, n)).isDirectory()).sort()) {
    play(`examples/${name}`, path.join(EXAMPLES, name, 'play.js'), path.join(SHOTS, name));
  }

  h.section('(2) The guide\'s first game, saved as its reader saves it');
  {
    const guide = read(path.join(DOCS, 'README.md')), dir = path.join(TMP, 'my-game');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'game.json'), block(guide, 'json box=first'));
    fs.writeFileSync(path.join(dir, 'rules.js'), block(guide, 'js rules=first'));
    fs.writeFileSync(path.join(dir, 'scenario.json'), block(guide, 'json scenario=first'));
    // the guide's folder lies beside cardtable/; this one does not, so its one path to the tool is made absolute
    const script = block(guide, 'js play'), there = "require('../cardtable/tools/play.js')";
    h.ok(script.includes(there), `the guide's play.js reaches the tool by ${there}`);
    fs.writeFileSync(path.join(dir, 'play.js'), script.replace(there, `require(${JSON.stringify(path.join(TOOLS, 'play.js'))})`));
    play('the guide\'s first game', path.join(dir, 'play.js'), path.join(dir, 'shots')); // (into the box folder, as the guide says)
    const zip = path.join(dir, 'three-in-a-row.zip'), packed = node(path.join(TOOLS, 'box.mjs'), 'pack', dir, zip);
    const again = node(path.join(TOOLS, 'box.mjs'), 'check', dir), zipped = node(path.join(TOOLS, 'box.mjs'), 'check', zip, path.join(dir, 'scenario.json'));
    h.ok(packed.status === 0 && again.status === 0 && !again.out.includes('warning') && zipped.status === 0 && zipped.out.trim().endsWith('OK'),
      'with its screenshots and its packed .zip in the folder, the folder still checks clean, and so does the .zip');
    if (process.argv[2]) fs.cpSync(path.join(dir, 'shots'), path.join(SHOTS, 'first'), { recursive: true });
  }

  h.section('(3) art.md: an SVG drawn to a PNG, checked, and seen on a guest\'s screen');
  {
    const dir = path.join(TMP, 'art-game'), svg = block(read(path.join(DOCS, 'art.md')), 'text');
    fs.mkdirSync(path.join(dir, 'art'), { recursive: true });
    h.ok(svg.trim().startsWith('<svg') && svg.includes('viewBox'), 'art.md shows an SVG with a viewBox');
    fs.writeFileSync(path.join(dir, 'art/star.svg'), svg);
    const drew = node(path.join(TOOLS, 'svg2png.js'), path.join(dir, 'art/star.svg'), path.join(dir, 'art/star.png'), '240');
    const size = drew.status === 0 && pngSize(path.join(dir, 'art/star.png'));
    h.ok(size && size[0] === 240 && size[1] === 240 && /^drew {5}.*star\.png \(240 × 240 px, [\d,]+ bytes\)\s*$/.test(drew.out), `svg2png.js draws a 240 × 240 PNG and says so (${drew.out.trim()})`);
    h.ok(node(path.join(TOOLS, 'svg2png.js')).status === 2 && node(path.join(TOOLS, 'svg2png.js'), path.join(dir, 'art/none.svg'), path.join(dir, 'x.png')).status === 1, 'its exit status: 2 for a bad command, 1 for a file it cannot draw');
    fs.writeFileSync(path.join(dir, 'game.json'), JSON.stringify({ name: 'Star', table: { shape: 'rect', w: 800, h: 800 },
      pieces: [{ id: 'star', name: 'Star', kind: 'token', w: 160, stack: 'none', faces: [{ img: 'art/star.png' }] }], setup: [{ piece: 'star', at: [320, 320] }] }, null, 2));
    const checked = node(path.join(TOOLS, 'box.mjs'), 'check', dir);
    h.ok(checked.status === 0 && checked.out.includes('files    game.json, art/star.png') && !checked.out.includes('warning'), 'the checker takes the PNG as a piece\'s image, and does not warn about the SVG beside it');
    fs.writeFileSync(path.join(dir, 'play.js'), `'use strict';
const { open, crash } = require(${JSON.stringify(path.join(TOOLS, 'play.js'))});
open(__dirname, ['Ann', 'Bob'], { shots: process.argv[2], phone: ['Bob'] }).then(async (G) => {
  const [id] = await G.ids('Bob', { k: 'g', type: 'star' });
  await G.pages.Bob.waitForFunction((x) => document.querySelector(\`.item[data-id="\${x}"] .pimg img\`)?.naturalWidth > 0, id, { timeout: 15000 });
  G.ok(true, 'the guest\\'s phone shows the piece with its image decoded');
  await G.drag('Ann', id, { x: 500, y: 200 });
  await G.until('Bob', (v, x) => v.items[x].y < 300, id);
  G.ok(true, 'and sees it move');
  await G.shot('Ann', 'art-desktop');
  await G.shot('Bob', 'art-phone');
  await G.done();
}).catch(crash);
`);
    play('a box with a drawn image', path.join(dir, 'play.js'), path.join(SHOTS, 'art'));
  }
} catch (e) {
  h.crash(e);
}
h.report();
