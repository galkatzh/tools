// Noughts and Crosses in the real app: two browsers, real drags, two screenshots.
// Run: node cardtable/docs/agents/examples/noughts/play.js [a folder for the screenshots]
'use strict';
const { open, crash } = require('../../../../tools/play.js');

open(__dirname, ['Ann', 'Bob'], { shots: process.argv[2], phone: ['Bob'] }).then(async (G) => {
  const onSpot = (v, at) => Object.values(v.items).some((it) => it.k === 'g' && it.at === at);
  // Ann, at a desktop, drags a cross from her supply onto the centre square
  await G.drag('Ann', (await G.ids('Ann', { k: 's', type: 'cross' }))[0], 'b2');
  await G.until('Bob', onSpot, 'b2');
  G.ok(true, "Bob's phone shows Ann's cross on b2");
  // Bob, on a phone, drags a nought with his finger
  await G.drag('Bob', (await G.ids('Bob', { k: 's', type: 'nought' }))[0], 'a1');
  await G.until('Ann', onSpot, 'a1');
  G.ok(true, "Ann's screen shows Bob's nought on a1");
  // a piece moves again by hand
  await G.drag('Ann', (await G.ids('Ann', { k: 'g', at: 'b2' }))[0], 'c3');
  await G.until('Bob', onSpot, 'c3');
  G.ok((await G.ids('Bob', { k: 'g', at: 'b2' })).length === 0, 'the cross went from b2 to c3 on both screens');
  await G.shot('Ann', 'noughts-desktop');
  await G.shot('Bob', 'noughts-phone');
  await G.done();
}).catch(crash);
