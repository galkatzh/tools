// Liar's Dice in the real app: each screen shows its own dice only; a bid by button and questions; the reveal.
// Run: node cardtable/docs/agents/examples/liars-dice/play.js [a folder for the screenshots]
'use strict';
const { open, crash } = require('../../../../tools/play.js');

open(__dirname, ['Ann', 'Bob'], { shots: process.argv[2], phone: ['Bob'] }).then(async (G) => {
  /** How many dice a view shows the faces of, and how many only the backs of. */
  const count = (v) => { const dice = Object.values(v.items).filter((it) => it.k === 'g' && (it.b !== undefined || (it.t || '').endsWith('/die'))); return { open: dice.filter((it) => it.f !== undefined).length, backs: dice.filter((it) => it.f === undefined).length }; };
  await G.until('Bob', (v) => Object.keys(v.items).length === 11 && v.rules?.enabled);
  const a = count(await G.view('Ann')), b = count(await G.view('Bob'));
  G.ok(a.open === 5 && a.backs === 5 && b.open === 5 && b.backs === 5, `each player sees 5 dice and 5 backs (Ann ${JSON.stringify(a)}, Bob ${JSON.stringify(b)})`);
  await G.press('Ann', 'Bid');
  await G.answer('Ann', 2); // how many dice
  await G.until('Ann', (v) => v.ask?.[0]?.id === 'face');
  await G.shot('Ann', 'liars-dice-desktop-question');
  await G.answer('Ann', '⚂'); // which face: a click on the option
  await G.logHas('Bob', 'Ann bids 2 × ⚂');
  G.ok(true, 'the bid is in the log on Bob\'s phone');
  await G.shot('Bob', 'liars-dice-phone');
  await G.press('Bob', 'Call liar');
  await G.until('Ann', (v) => Object.values(v.items).filter((it) => (it.t || '').endsWith('/die') && it.f !== undefined).length === 10);
  G.ok(count(await G.view('Bob')).open === 10, 'after the call every die shows on both screens');
  await G.shot('Ann', 'liars-dice-desktop-reveal');
  await G.press('Ann', 'Next round');
  await G.until('Bob', (v) => Object.values(v.items).filter((it) => it.k === 'g' && it.b !== undefined).length >= 4);
  const c = count(await G.view('Bob'));
  G.ok(c.open + c.backs === 9 && c.backs >= 4, `the next round: nine dice, the other player's hidden again (Bob ${JSON.stringify(c)})`);
  await G.done();
}).catch(crash);
