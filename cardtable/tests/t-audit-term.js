// The security audit's terminal-tool regressions (SECURITY.md part 4;
// SPEC.md D324, D329). Each section names the finding it holds shut and fails
// on the code as it was before the audit:
//  (1) A request line no URL parser takes ("//") is refused by both bridges
//      (400 from cli.js, 403 from cli.py), which then serve on (cli.js ended
//      on it).
//  (2) What a remote player or host wrote never reaches the terminal with a
//      character it obeys or hides: out() strips them and shows a line break
//      inside a line as ⏎, and the state a bot reads is cleaned all the way
//      down (cli.js and cli.py alike; cah-bot.py prints through out()).
//  (3) A "~cli~" in a link names a port of this computer and a token, or it
//      is ignored and said; a well-formed one connects only after its player
//      allows it, once per tab and bridge.
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const h = require('./h');
const { ok, section, sleep } = h;
const { child, killAll, req, LANGS } = require('./cli-lib');
const { until } = require('./p1-lib');

const APP = path.join(h.APP_ROOT, 'cardtable');
const J = JSON.stringify;
/** A Bridge of `lang` in a child process, which prints each state it is pushed: {c, port, token}. */
async function bridge(lang) {
  const c = lang === 'node'
    ? child('node', ['-e', `const { Bridge } = require(${J(path.join(APP, 'cli.js'))}); new Bridge({ token: 'tok123' }).ready.then((b) => { b.on((s) => console.log('STATE ' + JSON.stringify(s))); console.log('PORT ' + b.port); });`])
    : child('python3', ['-u', '-c', `import sys, json, time\nsys.path.insert(0, ${J(APP)})\nimport cli\nb = cli.Bridge(token='tok123')\nb.on(lambda s, prev=None: print('STATE ' + json.dumps(s, ensure_ascii=False, separators=(',', ':')), flush=True))\nprint('PORT', b.port, flush=True)\ntime.sleep(60)`]);
  if (!(await until(() => /PORT \d+/.test(c.buf), 10000, 100))) throw new Error(`${lang} bridge did not start: ${c.buf}`);
  return { c, port: +c.buf.match(/PORT (\d+)/)[1], token: 'tok123' };
}
/** Sends `text` to a port as it is, and resolves to what came back (or 'ERR …'). */
const raw = (port, text) => new Promise((resolve) => {
  let got = '';
  const s = net.connect(port, '127.0.0.1', () => s.write(text));
  s.on('data', (d) => { got += d; });
  s.on('error', (e) => resolve(`ERR ${e.message}`));
  s.on('close', () => resolve(got));
  setTimeout(() => s.destroy(), 3000);
});
/** What a child of `lang` prints for `js` / `py` (its stdout and stderr). */
async function printed(lang, js, py) {
  const c = lang === 'node' ? child('node', ['-e', `const cli = require(${J(path.join(APP, 'cli.js'))});\n${js}`]) : child('python3', ['-c', `import sys, json\nsys.path.insert(0, ${J(APP)})\nimport cli\n${py}`]);
  await new Promise((res) => c.on('close', res));
  return c.buf;
}

(async () => {
  const env = await h.start();
  try {
    // =======================================================================
    section('(1) a request line that is no URL: refused, and the bridge serves on');
    const B = {};
    for (const lang of LANGS) {
      const b = B[lang] = await bridge(lang);
      const first = await raw(b.port, 'GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
      await sleep(300);
      const alive = b.c.exitCode === null;
      const next = await req(b.port, `/state?token=${b.token}`, { method: 'POST', body: J({ name: 'Al\u001b[2Jice\u202e', log: [{ txt: 'hi\u200b \u001b]0;owned\u0007there' }], 'k\u001b': 1 }) }).done;
      ok(/^HTTP\/1\.[01] 4\d\d/.test(first) && alive && next.status === 200, `${lang}: "GET //" is refused (${first.split('\r\n')[0] || first}), the bridge lives on and takes the next request (${next.status})`);
    }

    // =======================================================================
    section('(2) table text reaches a terminal without what it obeys or hides');
    for (const lang of LANGS) {
      const b = B[lang];
      await until(() => /STATE /.test(b.c.buf), 5000, 100);
      const state = (b.c.buf.match(/STATE (.*)/) || [])[1];
      ok(state === J({ name: 'Al[2Jice', log: [{ txt: 'hi ]0;ownedthere' }], k: 1 }), `${lang}: the state a bot reads is cleaned all the way down, keys too (${state})`);
      const text = await printed(lang,
        "cli.out('a\\x1b[2Jb\\u202ec\\u200bd\\nFAKE: the table says so'); console.log(JSON.stringify(cli.clean({ t: ['x\\x1b]0;t\\x07', { n: 'A\\u202eB', keep: 'l1\\nl2', num: 3, nul: null, yes: true }] })));",
        "cli.out('a\\x1b[2Jb\\u202ec\\u200bd\\nFAKE: the table says so')\nprint(json.dumps(cli.clean({ 't': ['x\\x1b]0;t\\x07', { 'n': 'A\\u202eB', 'keep': 'l1\\nl2', 'num': 3, 'nul': None, 'yes': True }] }), separators=(',', ':')))");
      const [line, cleaned] = text.split('\n');
      ok(line === 'a[2Jbcd ⏎ FAKE: the table says so', `${lang}: out() prints one line — no escape, no direction mark, a line break as ⏎ (${J(line)})`);
      ok(cleaned === J({ t: ['x]0;t', { n: 'AB', keep: 'l1\nl2', num: 3, nul: null, yes: true }] }), `${lang}: clean() keeps every value's type and a card text's own line break (${cleaned})`);
    }
    const bot = fs.readFileSync(path.join(APP, 'cah-bot.py'), 'utf8');
    const prints = bot.split('\n').filter((l) => /\bprint\(/.test(l) && /state|choice|\bname\b|text/.test(l));
    ok(/^from cli import Bridge, out$/m.test(bot) && prints.length === 0, `cah-bot.py prints what the table says through out(), never print() (${prints.length} such print() left)`);

    // =======================================================================
    section('(3) "~cli~" in a link: a local port and a token, and the player\'s yes');
    const seen = [];
    const fake = http.createServer((q, r) => {
      let body = '';
      q.on('data', (d) => { body += d; });
      q.on('end', () => {
        seen.push(`${q.method} ${q.url.split('?')[0]}`);
        r.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'content-type': 'application/json' });
        if (q.method === 'GET') setTimeout(() => r.end('[]'), 800); // (a long poll, as the bridges hold theirs)
        else r.end('"ok"');
      });
    });
    await new Promise((r) => fake.listen(0, '127.0.0.1', r));
    const P = fake.address().port;
    const host = await env.page('Alice');
    await host.goto(env.url);
    await h.joinAs(host, 'Alice');
    await host.waitForSelector('.item.pile .count');
    const invite = host.url();
    const toast = (p) => p.evaluate(() => document.getElementById('toast').textContent);
    const guest = await env.page('Bob', { askCli: true });
    await guest.goto(invite);
    await h.joinAs(guest, 'Bob');
    await guest.waitForFunction(() => window.__ct?.view().seq > 0, null, { timeout: 40000 });
    for (const bad of [`${P}/admin/run?cmd=x&y=-tok123`, `${P}@evil.example-tok123`, `0${P}-tok123`, `${P}-tok 123`, '99999-tok123', `${P}-`]) {
      const p = await guest.context().newPage();
      p.watchdogOK = true;
      await p.goto(`${invite}~cli~${encodeURIComponent(bad)}`);
      await p.waitForFunction(() => window.__ct?.view().seq > 0, null, { timeout: 40000 });
      await sleep(1200);
      const s = { asked: await p.evaluate(() => !!document.querySelector('#cli-ask[open]')), toast: await toast(p) };
      ok(!s.asked && seen.length === 0 && /Ignored a malformed "~cli~"/.test(s.toast), `~cli~${bad}: ignored and said, nothing asked, nothing sent (${seen.length} requests; "${s.toast.slice(0, 60)}")`);
      await p.close();
    }
    const tab = await guest.context().newPage();
    tab.watchdogOK = true;
    await tab.goto(`${invite}~cli~${P}-tok123`);
    const asked = await tab.waitForSelector('#cli-ask[open]', { timeout: 40000 }).then(() => true, () => false);
    await sleep(1500);
    const words = asked ? await tab.evaluate(() => document.getElementById('cli-ask').textContent.replace(/\s+/g, ' ')) : '';
    ok(asked && seen.length === 0 && words.includes(String(P)) && /Bob/.test(words), `a well-formed link asks first, naming the port and the seat, and sends nothing meanwhile (${seen.length} requests; "${words.slice(0, 130)}")`);
    if (asked) await tab.click('#cli-ask button[value="deny"]');
    await sleep(1500);
    ok(seen.length === 0 && /Terminal bridge not connected: you declined/.test(await toast(tab)), `"No": nothing is sent, and the tab plays as an ordinary one ("${(await toast(tab)).slice(0, 70)}")`);
    await tab.reload();
    const again = await tab.waitForSelector('#cli-ask[open]', { timeout: 40000 }).then(() => true, () => false);
    ok(again && seen.length === 0, 'a "No" is not remembered: the reloaded tab asks again');
    if (again) await tab.click('#cli-ask button[value="allow"]');
    ok(await until(() => seen.some((s) => s === 'POST /state') && seen.some((s) => s === 'GET /poll'), 10000, 100), `"Allow": the tab pushes its state and polls (${[...new Set(seen)].join(', ')})`);
    seen.length = 0;
    await tab.reload();
    await tab.waitForFunction(() => window.__ct?.view().seq > 0, null, { timeout: 40000 });
    ok(await until(() => seen.includes('POST /state'), 10000, 100) && !(await tab.evaluate(() => !!document.querySelector('#cli-ask[open]'))), 'the yes holds for this tab and this bridge: its reload connects without asking');
    const other = await guest.context().newPage();
    other.watchdogOK = true;
    await other.goto(`${invite}~cli~${P}-tok999`);
    ok(await other.waitForSelector('#cli-ask[open]', { timeout: 40000 }).then(() => true, () => false), 'another tab, or another token, is asked afresh');
    fake.close();
  } finally { killAll(); }
  await env.done();
})().catch((e) => { killAll(); h.crash(e); });
