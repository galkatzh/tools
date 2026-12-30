// Nine Men's Morris in the real app: placing by drag, a mill, the question it asks, a refusal.
// Run: node cardtable/docs/agents/examples/morris/play.js [a folder for the screenshots]
'use strict';
const { open, crash } = require('../../../../tools/play.js');

open(__dirname, ['Ann', 'Bob'], { shots: process.argv[2], phone: ['Bob'] }).then(async (G) => {
  const onSpot = (v, at) => Object.values(v.items).some((it) => it.k === 'g' && it.at === at);
  /** `who` drags a man of their colour from the supply to `at`; resolves once the other player sees it there. */
  const place = async (who, colour, at) => {
    await G.drag(who, (await G.ids(who, { k: 's', type: colour }))[0], at);
    await G.until(who === 'Ann' ? 'Bob' : 'Ann', onSpot, at);
  };
  G.ok((await G.view('Bob')).rules.strict === true, 'the rules run, strict, on the guest too');
  await place('Ann', 'white', 'a7');
  await place('Bob', 'black', 'a1');
  await place('Ann', 'white', 'd7');
  await place('Bob', 'black', 'd1');
  await place('Ann', 'white', 'g7'); // a7 d7 g7: a mill
  await G.until('Ann', (v) => v.ask?.[0]?.id === 'remove');
  G.ok((await G.view('Bob')).ask == null || (await G.view('Bob')).ask.length === 0, 'the question is Ann\'s alone');
  await G.shot('Ann', 'morris-desktop-question');
  await G.shot('Bob', 'morris-phone');
  // Bob is out of turn while Ann decides: the rules refuse, and say why on his screen alone
  await G.drag('Bob', (await G.ids('Bob', { k: 's', type: 'black' }))[0], 'g1');
  await G.pages.Bob.waitForFunction(() => window.__toasts.some((x) => x.msg.includes('Not your turn')), null, { timeout: 10000 });
  G.ok((await G.ids('Ann', { k: 'g', at: 'g1' })).length === 0, 'Bob is told "Not your turn" and nothing lands on g1');
  // Ann answers by tapping the man on a1
  await G.tap('Ann', (await G.ids('Ann', { k: 'g', at: 'a1' }))[0]);
  await G.until('Bob', (v) => !Object.values(v.items).some((it) => it.at === 'a1'));
  G.ok((await G.view('Bob')).rules.public.turn === G.pids.Bob, 'the man on a1 is removed and the turn passes to Bob');
  await G.shot('Ann', 'morris-desktop');
  await G.done();
}).catch(crash);
