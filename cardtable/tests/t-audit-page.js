// The security audit's page regressions (SECURITY.md part 4; SPEC.md
// D323–D332), in the browser. Each section names the finding it holds shut
// and fails on the code as it was before the audit:
//  (1) D323: a host's body can't put markup on a guest's page (the audit's
//      critical finding: an item count written into the 🗑 button), nor
//      stop its drawing with rules conventions of the wrong shape.
//  (2) D325: the seat key is the room's own — what one host learns takes no
//      seat at another table; a seat bound before that moves to the new key
//      once, by its proof.
//  (3) D331: an invitation whose table id is no host key's fingerprint is
//      refused, not joined unsigned.
//  (4) D331: inside another page's frame the table never starts.
//  (5) D330: the page's Content-Security-Policy runs no inline handler and
//      reaches no server but its own, the relays and this computer's
//      terminal bridge — and, of the library CDN, only the library files it
//      names: not another package there, from the page or from a rules
//      script in its Worker.
//  (6) D325: a browser whose localStorage is full still plays, and is told.
//  (7) D325: no bot's name makes one identity slot another's ("~as~X-key").
//  (8) D332: a host tab that dies while the rules script runs comes back
//      with the rules off — once, not every time it is opened.
const http = require('http');
const h = require('./h');
const { ok, section, sleep } = h;

const HEX32 = /^[0-9a-f]{32}$/;
const toasts = (p) => p.evaluate(() => [document.getElementById('toast')?.textContent, document.getElementById('skew-banner')?.textContent].filter(Boolean).join(' | '));
const until = async (fn, ms = 15000, step = 100) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(step)) if (await fn()) return true; return false; };

/** A hostile host: a raw peer (no app code) that makes a host key, opens the
 *  room that key names and signs what it sends — to a guest, the table's
 *  true host. Returns {page, link, got(): the `act` messages it was sent,
 *  send(body): a signed body to its first peer}. */
async function fakeHost(env, label) {
  const page = await h.rawPage(env, label);
  const room = await page.evaluate(async (relay) => {
    const { joinRoom } = await import('https://cdn.jsdelivr.net/npm/trystero@0.25.3/nostr/+esm');
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const raw = await crypto.subtle.exportKey('raw', kp.publicKey);
    const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', raw))].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
    const b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
    const r = joinRoom({ appId: 'gk-cardtable', password: '0011223344556677', rtcPolyfill: window.RawRTC, relayConfig: { urls: [relay] } }, id);
    const act = r.makeAction('act'), state = r.makeAction('state');
    window.F = {
      got: [], peers: () => Object.keys(r.getPeers()),
      async send(body) {
        const to = window.F.peers()[0], text = JSON.stringify({ ...body, tp: to });
        const s = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(text));
        return state.send({ b: text, s: b64(s), k: b64(raw) }, { target: to });
      },
    };
    act.onMessage = (x) => window.F.got.push(x);
    return id;
  }, env.relayUrl);
  return {
    page, link: `${env.url}#room~${room}~0011223344556677`,
    got: () => page.evaluate(() => window.F.got),
    send: (body) => page.evaluate((b) => window.F.send(b), body),
    linked: () => page.waitForFunction(() => window.F.peers().length > 0, null, { timeout: 40000 }),
  };
}
const pile = (n, x = 450) => ({ k: 'p', x, y: 450, rot: 0, z: 1, n, top: { d: '00000000', up: false } });
const snap = (items, more = {}) => ({ v: h.PROTO, kind: 'snap', seq: 1, boot: 1, host: 'ffffffffffffffff', table: { shape: 'round', w: 1300, h: 1300, felt: 'green' }, items, players: {}, log: [], rules: null, ...more });

(async () => {
  const env = await h.start();

  // =========================================================================
  section('(1) D323: markup in a host body never reaches a guest page; rules conventions of any shape draw');
  const evil = await fakeHost(env, 'Evil host');
  const victim = await env.page('Victim');
  const errors = [];
  victim.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await victim.goto(evil.link);
  await h.joinAs(victim, 'Victim');
  await evil.linked();
  await sleep(1500);
  await evil.send(snap({ aaaaaaaa: pile(10) }));
  await victim.waitForSelector('.item.pile', { timeout: 20000 });
  await sleep(500);
  await victim.click('.item.pile');
  await victim.waitForSelector('[data-cmd="del"]');
  await sleep(600);
  await victim.click('[data-cmd="del"]'); // (the first press only arms 🗑: "Remove all 10?")
  const armed = await victim.textContent('[data-cmd="del"]');
  const XSS = '<img src=x onerror="window.__pwn=location.origin">';
  await evil.send({ v: h.PROTO, kind: 'patch', boot: 1, base: 1, seq: 2, items: { aaaaaaaa: pile(XSS) } });
  await until(() => victim.evaluate(() => window.__ct.view().seq === 2), 5000);
  await sleep(800);
  const after = await victim.evaluate(() => ({ pwn: window.__pwn || null, n: window.__ct.view().items.aaaaaaaa?.n, imgs: document.querySelectorAll('#piece-bar img, .bar img').length, html: document.querySelector('[data-cmd="del"]')?.innerHTML || '' }));
  ok(/10/.test(armed) && after.pwn === null && !/<img/.test(after.html), `a count that is markup runs nothing on the guest's page (armed "${armed.trim()}", then window.__pwn ${after.pwn}, the button "${after.html.slice(0, 60)}")`);
  ok(after.n === 10 && errors.some((e) => /dropped a malformed item from the host/.test(e)), `the malformed item is dropped, said on the console, and the pile keeps its 10 (n ${after.n})`);
  await evil.send({ v: h.PROTO, kind: 'patch', boot: 1, base: 2, seq: 3, items: { aaaaaaaa: pile(7, 300) },
    rules: { name: 'R', enabled: true, public: { buttons: [null, { id: 1 }, { id: 'ok', label: 'Fine' }], turn: {}, winners: 'x', badges: [1], facedown: 'x' } } });
  ok(await until(() => victim.evaluate(() => window.__ct.view().seq === 3 && window.__ct.drawn('aaaaaaaa')?.x === 300 && document.querySelector('#rules-btns [data-rbtn="ok"]')?.textContent === 'Fine'), 5000),
    'rules conventions of the wrong shape (buttons [null, …], turn {}, winners "x", badges [1]) stop no drawing: the patch that brings them moves the pile, and its one well-formed button shows');
  // (what the verifiers sent: an item that is null, an owner that is a number, a player that is null)
  await evil.send({ ...snap({ aaaaaaaa: pile(7, 300), bbbbbbbb: null, cccccccc: { ...pile(2), owner: 5 } }, { players: { cccccccccccccccc: null } }), seq: 4 });
  await sleep(700);
  await evil.send({ v: h.PROTO, kind: 'patch', boot: 1, base: 4, seq: 5, items: { dddddddd: pile(3, 200) } });
  const drawn = async () => victim.evaluate(() => ({ seq: window.__ct.view().seq, ids: Object.keys(window.__ct.view().items).sort().join(), els: document.querySelectorAll('.item').length }));
  await until(async () => (await drawn()).seq === 5, 5000);
  const d = await drawn();
  ok(d.seq === 5 && d.ids === 'aaaaaaaa,dddddddd' && d.els === 2, `a snapshot with a null item, a numeric owner and a null player loses those alone; the next patch still draws (seq ${d.seq}, items ${d.ids}, ${d.els} drawn)`);
  // (what the page turns into text or looks up: a log line, an effect, a banner, a card's deck — none stops the body that brings it)
  const odd = { toString: 1 }, line = { p: 'ffffffffffffffff', ts: 1.7e12, txt: 'a line' };
  await evil.send({ v: h.PROTO, kind: 'patch', boot: 1, base: 5, seq: 6, items: { eeeeeeee: { k: 'c', x: 600, y: 300, rot: 0, z: 9, up: true, d: '__proto__', i: 0 } },
    log: [line, { ...line, txt: odd }, { ...line, ts: odd }, { ...line, p: odd }], fx: [null, { p: odd, id: 'aaaaaaaa' }, { p: 'ffffffffffffffff', id: 'aaaaaaaa', x: 1, y: 1 }], ann: [odd, 'Flop!'] });
  const shown = async () => victim.evaluate(() => ({ seq: window.__ct.view().seq, card: !!window.__ct.drawn('eeeeeeee'), log: window.__ct.view().log.map((e) => e.txt).join('|'), ann: document.getElementById('announce').textContent, pwn: window.__pwn || null }));
  await until(async () => (await shown()).card, 5000);
  const m = await shown(), failed = errors.filter((e) => /message from the host failed/.test(e));
  ok(m.seq === 6 && m.card && m.log === 'a line' && m.ann === 'Flop!' && !failed.length && m.pwn === null,
    `a body with a log line, an effect and a banner that are not text, and a card of the deck "__proto__", draws what is well-formed of it and throws nothing (seq ${m.seq}, log "${m.log}", banner "${m.ann}"${failed.length ? `, ${failed[0].slice(0, 90)}` : ''})`);

  // =========================================================================
  section('(2) D325: a seat key is one room\'s — a host learns nothing that sits down elsewhere');
  const evil2 = await fakeHost(env, 'Evil host 2');
  const victim2 = await victim.context().newPage();
  victim2.watchdogOK = true;
  await victim2.goto(evil2.link);
  await evil2.linked();
  await sleep(1500);
  await evil2.send(snap({})); // (a guest shows its key to the host whose table it sees)
  const keyed = async (f) => (await f.got()).find((m) => m?._key);
  await until(async () => (await keyed(evil)) && (await keyed(evil2)), 20000, 250);
  const a1 = await keyed(evil), a2 = await keyed(evil2);
  const kept = await victim.evaluate(() => ({ secret: localStorage.getItem('ct-secret'), old: localStorage.getItem('ct-pid-key'), pid: localStorage.getItem('ct-pid') }));
  ok(HEX32.test(a1?._key) && HEX32.test(a2?._key) && a1._key !== a2._key, `the same browser shows two hosts two keys (${a1?._key?.slice(0, 8)}… and ${a2?._key?.slice(0, 8)}…)`);
  ok(HEX32.test(kept.secret) && ![a1?._key, a2?._key].includes(kept.secret) && kept.old === null && a1?._pid === kept.pid && a2?._pid === kept.pid,
    'neither is the secret the browser keeps (ct-secret), which no message carries; the player id, public anyway, is the same');
  await victim2.close();
  await victim.close();
  await evil.page.close();
  await evil2.page.close();

  // The attack itself: Mallory hosts a table Bob visits, then sits in Bob's seat at Alice's.
  const { host: alice, guest: bob } = await h.hostAndGuest(env);
  alice.on('crash', () => console.log('  (the host tab crashed)'));
  await bob.dblclick('.item.pile');
  await h.waitHand(bob, 1);
  await bob.dblclick('.item.pile');
  await h.waitHand(bob, 2);
  const invite = alice.url(), room = invite.match(/#room~([0-9a-f]+)/)[1];
  const bobPid = await bob.evaluate(() => localStorage.getItem('ct-pid'));
  const mal = await env.page('Mallory');
  await mal.goto(env.url);
  await h.joinAs(mal, 'Mallory');
  await mal.waitForSelector('.item.pile .count');
  const bobAtMal = await bob.context().newPage();
  bobAtMal.watchdogOK = true;
  await bobAtMal.goto(mal.url());
  await mal.waitForFunction(() => document.querySelectorAll('.seat').length >= 2, null, { timeout: 40000 });
  const malRoom = mal.url().match(/#room~([0-9a-f]+)/)[1];
  let stolen;
  await until(async () => (stolen = (await h.idb(mal, 'saves', malRoom))?.state.keys[bobPid]), 10000, 300);
  await bobAtMal.close();
  ok(HEX32.test(stolen), `Mallory reads the key Bob showed her table from her own save (${String(stolen).slice(0, 8)}…)`);
  for (const slot of ['ct-pid-key', 'ct-secret']) { // (where the browser kept its key before, and where it keeps its secret now)
    const imp = await env.page(`Impostor (${slot})`);
    await imp.goto(h.plain(env));
    await imp.evaluate(([p, k, slot]) => { localStorage.setItem('ct-pid', p); localStorage.setItem(slot, k); localStorage.setItem('ct-name', 'Bob'); }, [bobPid, stolen, slot]);
    await imp.goto(invite);
    const got = await until(() => imp.evaluate(() => window.__ct?.hand().length === 2), 8000, 250);
    await imp.evaluate(() => window.__ct?.act({ t: 'chat', msg: 'I am Bob, honest' })).catch(() => {});
    await sleep(1200);
    const said = await alice.evaluate(() => window.__ct.log().some((l) => /I am Bob, honest/.test(l.txt)));
    ok(!got && !said, `with Bob's id and that key (as ${slot}), Mallory's browser gets no hand of Bob's at Alice's table and says nothing as him ("${(await toasts(imp)).slice(0, 90)}")`);
    await imp.close();
  }
  ok((await bob.evaluate(() => window.__ct.hand().length)) === 2 && (await bob.evaluate(() => window.__ct.act({ t: 'chat', msg: 'still me' }))).ok && await h.logHas(alice, 'still me').then(() => true, () => false), 'Bob still holds his seat and his two cards');

  // A seat bound before keys were per room: the save holds the one key the browser sent every table.
  const LEGACY = 'ab'.repeat(16);
  bob.watchdogOK = alice.watchdogOK = true;
  await bob.goto(h.plain(env));
  await alice.goto(h.plain(env));
  const save = await h.idb(alice, 'saves', room);
  save.state.keys[bobPid] = LEGACY;
  await h.plantSave(alice, room, save.state);
  await bob.evaluate((k) => localStorage.setItem('ct-pid-key', k), LEGACY);
  await alice.goto(invite);
  await alice.waitForSelector('.item.pile .count');
  await bob.goto(invite);
  ok(await until(() => bob.evaluate(() => window.__ct?.hand().length === 2), 40000, 250), 'a seat bound to the old key: its browser comes back to its two cards (the proof of the old key moves the seat)');
  let rebound;
  await until(async () => HEX32.test(rebound = (await h.idb(alice, 'saves', room))?.state.keys[bobPid]) && rebound !== LEGACY, 10000, 300);
  ok(HEX32.test(rebound) && rebound !== LEGACY, `the save now binds the seat to the room's own key (${String(rebound).slice(0, 8)}…), not the old one`);
  const late = await env.page('Late impostor');
  await late.goto(h.plain(env));
  await late.evaluate(([p, k]) => { localStorage.setItem('ct-pid', p); localStorage.setItem('ct-pid-key', k); localStorage.setItem('ct-name', 'Bob'); }, [bobPid, LEGACY]);
  await late.goto(invite);
  ok(!(await until(() => late.evaluate(() => window.__ct?.hand().length === 2), 8000, 250)), `the old key opens that seat once: whoever shows it later is refused ("${(await toasts(late)).slice(0, 90)}")`);
  await late.close();
  await mal.close();

  // =========================================================================
  section('(3) D331: an invitation with no host key in it is refused');
  for (const [id, say] of [['abc', /This invitation is damaged/], ['0011223344556677', /from before Card Table signed its tables/]]) {
    const p = await env.page(`Guest of ${id}`);
    await p.goto(`${env.url}#room~${id}~0011223344556677`);
    await sleep(2500);
    const s = await p.evaluate(() => ({ banner: document.getElementById('skew-banner')?.textContent || '', asked: !!document.querySelector('#name-dialog[open]'), seats: document.querySelectorAll('.seat').length }));
    ok(say.test(s.banner) && !s.asked && !s.seats, `#room~${id}~…: "${s.banner.slice(0, 80)}" — no name asked, no table joined`);
    await p.close();
  }

  // =========================================================================
  section('(4) D331: the table does not start inside another page\'s frame');
  const outer = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<!doctype html><iframe src="${env.url}" width="900" height="600"></iframe>`); });
  await new Promise((r) => outer.listen(0, '127.0.0.1', r));
  for (const name of ['localhost', '127.0.0.1']) {
    const p = await env.page(`Framing page on ${name}`);
    await p.goto(`http://${name}:${outer.address().port}/`);
    await sleep(2500);
    const f = p.frames()[1];
    const s = await f.evaluate(() => ({ banner: document.getElementById('skew-banner')?.textContent || '', asked: !!document.querySelector('#name-dialog[open]'), app: typeof window.__ct, link: document.querySelector('#skew-banner a')?.target }));
    ok(/does not run inside another page/.test(s.banner) && !s.asked && s.app === 'undefined' && s.link === '_blank', `framed by a page on ${name}: "${s.banner}" (a link opens it in its own tab), and the app is not loaded`);
    await p.close();
  }
  outer.close();

  // =========================================================================
  section('(5) D330: the page\'s policy runs no inline handler and reaches no other server');
  const hits = [];
  const leak = http.createServer((q, r) => { hits.push(q.url); r.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'content-type': 'text/javascript' }); r.end('window.__leaked = 1;'); });
  await new Promise((r) => leak.listen(0, '127.0.0.1', r));
  const out = `http://localhost:${leak.address().port}`; // (another host than the page's own and the bridge's 127.0.0.1)
  const csp = await alice.evaluate(async (out) => {
    const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '';
    document.body.insertAdjacentHTML('beforeend', '<img src="data:image/png;base64,AA" onerror="window.__inline = 1">');
    const tried = {};
    tried.fetch = await fetch(`${out}/fetch`).then(() => 'reached', () => 'refused');
    tried.img = await new Promise((res) => { const i = new Image(); i.onload = () => res('reached'); i.onerror = () => res('refused'); i.src = `${out}/img`; });
    tried.script = await new Promise((res) => { const s = document.createElement('script'); s.onload = () => res('reached'); s.onerror = () => res('refused'); s.src = `${out}/script.js`; document.head.append(s); });
    tried.import = await import(`${out}/import.js`).then(() => 'reached', () => 'refused');
    tried.inlineScript = (() => { const s = document.createElement('script'); s.textContent = 'window.__inlineScript = 1'; document.head.append(s); return window.__inlineScript ? 'ran' : 'refused'; })();
    await new Promise((r) => setTimeout(r, 400));
    return { meta, tried, inline: window.__inline || null, leaked: window.__leaked || null };
  }, out);
  ok(/default-src 'none'/.test(csp.meta) && /script-src 'self' (https:\/\/cdn\.jsdelivr\.net\/npm\/\S+\/ )+'unsafe-eval'/.test(csp.meta) && !/script-src[^;]*'unsafe-inline'/.test(csp.meta), `index.html carries the policy, the library CDN in it by path only (${csp.meta.slice(0, 90)}…)`);
  ok(csp.inline === null && csp.tried.inlineScript === 'refused', 'an inline event handler and an inline script, were markup ever to slip in, do not run');
  ok(Object.values(csp.tried).every((v) => v === 'refused') && hits.length === 0 && csp.leaked === null, `fetch, an image, a script and an import() of another server are refused, and it hears nothing (${JSON.stringify(csp.tried)}; ${hits.length} requests)`);
  leak.close();
  // The library CDN serves any package and any public repository, so its host alone would hand a rules script a
  // file of its author's (and that file's public download count, a way out): the policy names the libraries.
  const OTHER = 'https://cdn.jsdelivr.net/npm/not-a-card-table-library@1.0.0/+esm', asked = [], wsaid = [];
  // (answered here, so nothing goes to the network whether the policy lets the request leave or not)
  await alice.context().route(`${OTHER}*`, (route) => { asked.push(route.request().url()); route.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: 'export default 1;' }); });
  alice.on('console', (m) => { if (m.text().startsWith('QZIMP')) wsaid.push(m.text()); }); // (the page's console carries its Worker's)
  const cdn = await alice.evaluate(async (u) => ({
    other: await import(`${u}?from=page`).then(() => 'reached', () => 'refused'),
    lib: await import('https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm').then(() => 'reached', () => 'refused'),
  }), OTHER);
  await h.enableRules(alice, { code: `({ name: 'Imp', setup(t) { import(${JSON.stringify(OTHER)} + '?from=worker').then(() => console.log('QZIMP reached'), () => console.log('QZIMP refused')); } })` });
  await until(() => wsaid.length > 0, 8000);
  ok(cdn.lib === 'reached' && cdn.other === 'refused' && wsaid[0] === 'QZIMP refused' && asked.length === 0, `of the library CDN, a library the app uses loads; another package is refused to the page and to a rules script in its Worker, and no request for it leaves (page: ${cdn.other}; Worker: ${wsaid[0]}; ${asked.length} requests)`);

  // =========================================================================
  section('(6) D325: a browser whose localStorage is full still plays, and is told');
  const full = await env.page('Full');
  await full.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (...a) { if (this === window.localStorage) throw new DOMException('quota (test)', 'QuotaExceededError'); return set.apply(this, a); };
  });
  await full.goto(invite);
  await h.joinAs(full, 'Full').catch((err) => console.log(`  (no name asked: ${err.message.split('\n')[0]})`));
  const seated = await until(() => alice.evaluate(() => Object.values(window.__ct.view().players).some((p) => p.name === 'Full' && p.online)), 40000, 250);
  const said = await full.evaluate(() => (window.__ct ? [...document.querySelectorAll('#toast, #toast *')].map((e) => e.textContent).join(' ') : ''));
  ok(seated && /storage is full/.test(said), `a guest who can keep nothing sits down, and reads why its seat won't last ("${said.slice(0, 110)}")`);
  await full.close();
  const fullHost = await env.page('Full host');
  await fullHost.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (...a) { if (this === window.localStorage) throw new DOMException('quota (test)', 'QuotaExceededError'); return set.apply(this, a); };
  });
  await fullHost.goto(env.url);
  const hosted = await h.joinAs(fullHost, 'Full host').then(() => fullHost.waitForSelector('.item.pile .count', { timeout: 20000 })).then(() => true, () => false);
  ok(hosted, 'and such a browser starts a table of its own (its host key lives in the tab)');
  await fullHost.close();

  // =========================================================================
  section('(7) D325: no bot name makes one identity slot another\'s');
  const botty = await bob.context().newPage();
  botty.watchdogOK = true;
  await botty.goto(`${invite}~as~Botty`);
  ok(await until(() => alice.evaluate(() => Object.values(window.__ct.view().players).some((p) => p.name === 'Botty')), 40000, 250), 'Bob runs a bot "Botty" in his browser');
  // (the slot where Botty kept its seat key before keys were per room: what its old tables still know it by)
  const OLD_KEY = '0123456789abcdef0123456789abcdef';
  const before = await botty.evaluate((k) => { localStorage.setItem('ct-pid-as-Botty-key', k); return { secret: localStorage.getItem('ct-secret-as-Botty'), pid: localStorage.getItem('ct-pid-as-Botty') }; }, OLD_KEY);
  const twin = await bob.context().newPage();
  twin.watchdogOK = true;
  await twin.goto(`${invite}~as~Botty-key`);
  await until(() => alice.evaluate(() => Object.values(window.__ct.view().players).some((p) => p.name === 'Botty-key')), 40000, 250);
  const slots = await twin.evaluate(() => ({ secret: localStorage.getItem('ct-secret-as-Botty'), oldKey: localStorage.getItem('ct-pid-as-Botty-key'), twinPid: localStorage.getItem('ct-pid-as-Botty-key~'), twinSecret: localStorage.getItem('ct-secret-as-Botty-key') }));
  const pids = await alice.evaluate(() => Object.keys(window.__ct.view().players));
  ok(HEX32.test(before.secret) && slots.secret === before.secret && /^[0-9a-f]{16}$/.test(slots.twinPid) && HEX32.test(slots.twinSecret) && slots.twinSecret !== before.secret,
    `a bot named "Botty-key" has its own id (${slots.twinPid}) and secret; Botty's secret is untouched`);
  ok(slots.oldKey === OLD_KEY, `… and so is the seat key Botty kept before keys were per room, in the slot that name would have taken (${slots.oldKey})`);
  ok(pids.includes(slots.twinPid) && pids.includes(before.pid) && !pids.some((p) => [before.secret, slots.twinSecret].includes(p)), "both sit at Alice's table under their ids; no secret is anybody's public id");
  await botty.close();
  await twin.close();

  // =========================================================================
  section('(8) D332: a host tab that dies while the script runs comes back with the rules off');
  const SLOW = `({ name: 'Slow', buttons: () => [{ id: 'go', label: 'Go' }], onButton(t, id) { const t0 = Date.now(); while (Date.now() - t0 < 2500); t.public.done = true; } })`;
  await h.enableRules(alice, { code: SLOW });
  await alice.waitForFunction(() => window.__ct.view().rules?.enabled && window.__ct.jobs() === 0);
  const mark = () => alice.evaluate((k) => localStorage.getItem(k), `ct-rules-busy-${room}`);
  ok((await mark()) === null, 'no job in flight: no mark in the browser');
  alice.watchdogOK = true;
  await alice.reload();
  await alice.waitForSelector('.item.pile .count');
  ok(await until(() => alice.evaluate(() => window.__ct?.view().rules?.enabled === true && window.__ct.jobs() === 0), 15000), 'a reload (the page left: no crash) keeps the rules on');
  await alice.evaluate(() => { window.__ct.act({ t: 'rulesBtn', id: 'go' }); });
  ok(await until(async () => (await mark()) === '1', 3000, 50), 'while a job runs, the browser holds the mark');
  const cdp = await alice.context().newCDPSession(alice);
  const crashed = new Promise((res) => alice.once('crash', res));
  cdp.send('Page.crash').catch(() => {}); // (the renderer dies: the call never answers)
  await crashed;
  const again = await alice.context().newPage();
  again.watchdogOK = true;
  const said8 = [];
  again.on('console', (m) => { if (m.type() === 'error') said8.push(m.text()); });
  await again.goto(invite);
  await again.waitForSelector('.item.pile .count', { timeout: 20000 });
  await sleep(3000); // (time enough for a Worker to start, were the rules to run again)
  ok(await again.evaluate(async () => window.__ct.view().rules?.enabled === false && (await window.__ct.workerDigest()) === null), 'reopened after the crash, the table is there, its rules off and no script running');
  const t8 = await toasts(again);
  ok(/crashed while the rules script was running/.test(t8) && said8.some((e) => /crashed while the script was running/.test(e)) && await again.evaluate(() => window.__ct.log().some((l) => /rules disabled/.test(l.txt))),
    `the host reads why, on the page, the console and the log ("${t8.slice(0, 110)}")`);
  ok((await again.evaluate((k) => localStorage.getItem(k), `ct-rules-busy-${room}`)) === null, 'the mark is spent: the next reload is an ordinary one');
  await h.enableRules(again, { code: SLOW });
  ok(await until(() => again.evaluate(() => window.__ct.view().rules?.enabled === true && window.__ct.jobs() === 0), 15000), 'the host turns the rules back on from 📜');
  // (D327, on the host's own page: a script that writes junk where the page reads its conventions breaks no drawing)
  await h.enableRules(again, { code: "({ name: 'Junk', setup(t) { t.public.buttons = [null, 5, { id: 'ok', label: 'Fine' }]; t.public.turn = {}; t.public.winners = 'x'; t.public.badges = [1]; t.public.facedown = 'x'; } })" });
  ok(await until(() => again.evaluate(() => window.__ct.view().rules?.name === 'Junk' && document.querySelector('#rules-btns [data-rbtn="ok"]')?.textContent === 'Fine'), 8000)
    && (await again.evaluate(() => window.__ct.act({ t: 'chat', msg: 'still here' }))).ok && await h.logHas(again, 'still here').then(() => true, () => false),
  'a script that sets t.public.buttons, turn, winners and badges to junk: its one well-formed button shows, and the table plays on');

  await env.done();
})().catch(h.crash);
