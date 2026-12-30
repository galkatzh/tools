// Crazy Eights in the real app: hands dealt in private, a card dragged out of a hand, a draw from the Stock on a phone.
// Run: node cardtable/docs/agents/examples/eights/play.js [a folder for the screenshots]
'use strict';
const { open, crash, sleep } = require('../../../../tools/play.js');
const h = require('../../../../tests/h.js');

open(__dirname, ['Ann', 'Bob'], { shots: process.argv[2], phone: ['Bob'] }).then(async (G) => {
  await G.until('Ann', (v) => v.hand.length === 5);
  await G.until('Bob', (v) => v.hand.length === 5);
  const start = await G.view('Bob');
  G.ok(start.players[G.pids.Ann].handCount === 5 && !JSON.stringify(start.items).includes('"cards"'), 'Bob knows Ann holds 5 cards, and no pile tells its cards');
  G.ok(start.rules.public.turn === G.pids.Ann, 'it is Ann\'s turn on Bob\'s screen');
  await G.shot('Ann', 'eights-desktop');
  await G.shot('Bob', 'eights-phone');
  // Ann drags each card of her hand onto the table until the rules take one; if none fits, she taps the Stock
  let played = false;
  for (let k = 0; k < 5 && !played; k++) {
    await h.playFromHand(G.pages.Ann, k, 0.5, 0.3);
    await sleep(700);
    played = (await G.view('Ann')).hand.length === 4;
  }
  const stock = (await G.view('Ann')).items, stockId = Object.keys(stock).find((id) => stock[id].name === 'Stock');
  if (!played) await G.dbl('Ann', stockId); // (a double-click on a pile draws from it)
  if (played && (await G.view('Ann')).ask?.length) await G.answer('Ann', '♥'); // she played an eight: name a suit
  await G.until('Bob', (v, bob) => v.rules.public.turn === bob, G.pids.Bob);
  G.ok(true, `Ann ${played ? 'played a card from her hand' : 'had no card that fits and drew'}: the turn is Bob's`);
  // Bob, on a phone, taps the Stock and presses Draw on the bar that opens (at a desktop a double-click on the pile draws)
  await G.use('Bob', stockId, 'draw');
  await G.until('Bob', (v) => v.hand.length === 6);
  await G.until('Ann', (v, ann) => v.rules.public.turn === ann, G.pids.Ann);
  G.ok(true, 'Bob drew with the Stock\'s Draw button, and the turn came back to Ann');
  await G.shot('Bob', 'eights-phone-after');
  await G.done();
}).catch(crash);
