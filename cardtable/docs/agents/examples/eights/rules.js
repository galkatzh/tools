// Crazy Eights — a card game with enforced rules, for 2 to 4 players.
// On your turn: play a card of the suit or the rank on top of the Discard
// pile (drag it from your hand onto the table), or tap the Stock to draw one
// card, which ends your turn. An eight goes on anything and names the next
// suit. First out of cards wins the round; if the Stock runs out, the
// fewest cards win.
(() => {
  const HAND = 5, CARDS = 52, SUITS = ['♠', '♥', '♦', '♣'];
  const nameOf = (t, p) => t.players({ all: true }).find((x) => x.id === p)?.name || 'Someone';

  /** A new round: all 52 cards in one shuffled Stock, five each, one turned up to start the Discard pile. */
  function deal(t) {
    const d = t.data, g = t.geom(), players = t.players();
    for (const p of t.players({ all: true })) t.takeHand(p.id, t.piles()[0].id); // hands back onto a pile…
    for (const it of [...t.piles(), ...t.find({ kind: 'card' })]) t.remove(it.id); // …then every pile and stray card goes
    d.stock = t.newPile(Array.from({ length: CARDS }, (_, i) => ({ d: d.deck, i, up: false })), { x: g.cx - 130, y: g.cy - 70, name: 'Stock' });
    t.shuffle(d.stock);
    t.dealToAll(d.stock, HAND);
    const first = t.deal(d.stock, { x: g.cx + 30, y: g.cy - 70, up: true }), c = t.card(first);
    d.discard = t.newPile([{ d: first.d, i: first.i, up: true }], { x: g.cx + 30, y: g.cy - 70, name: 'Discard' });
    t.remove(first.id);
    Object.assign(d, { suit: c.suit, rank: c.rank, over: false, asking: false, turn: players[d.rounds % players.length].id, rounds: d.rounds + 1 });
    t.public.winners = [];
    t.say(`Round ${d.rounds}: ${c.name} is up — ${nameOf(t, d.turn)} starts`);
    show(t);
  }
  /** What every screen shows: whose turn it is, and the rounds each player has won. */
  function show(t) {
    const d = t.data;
    t.public.turn = d.over ? null : d.turn;
    t.public.badges = Object.fromEntries(t.players().map((p) => [p.id, d.wins[p.id] ? `★ ${d.wins[p.id]}` : '']));
  }
  function pass(t) {
    t.data.turn = t.nextSeat(t.data.turn); // the next seated player who is online
    show(t);
  }
  function end(t, winners, why) {
    const d = t.data;
    d.over = true;
    for (const p of winners) d.wins[p] = (d.wins[p] || 0) + 1;
    t.win(winners, why);
    show(t);
  }

  return {
    name: 'Crazy Eights',
    strict: true, // only what handle() does itself can happen: no peeking at the Stock, no moving piles

    setup(t) {
      const d = t.data;
      if (d.deck) return show(t); // (enabled again with its state kept)
      const box = t.boxes().find((b) => b.name === 'Crazy Eights');
      Object.assign(d, { deck: t.box(box.id).decks.Cards, wins: {}, rounds: 0 });
      deal(t);
    },
    /** Does the two moves of the game itself. Returning true means "done, engine: do nothing more"; a text refuses. */
    handle(t, a) {
      const d = t.data;
      if (a.t !== 'draw' && a.t !== 'play' && a.t !== 'handPile') return undefined; // (strict refuses the rest)
      if (d.over) return 'The round is over — press New round';
      if (a.p !== d.turn) return 'Not your turn';
      if (d.asking) return 'Name a suit first';
      if (a.t === 'draw') {
        if (a.id !== d.stock) return 'Draw from the Stock';
        t.draw(a.p, d.stock);
        if (!t.item(d.stock)?.cards.length) { // the Stock is gone: the fewest cards win
          const least = Math.min(...t.players().map((p) => p.handCount));
          end(t, t.players().filter((p) => p.handCount === least).map((p) => p.id), 'The Stock ran out — fewest cards win');
        } else pass(t);
        return true;
      }
      const hand = t.hand(a.p);
      let idx = hand.findIndex((c) => c.d === a.d && c.i === a.i); // the card the action names…
      if (idx < 0 && a.d === undefined) idx = a.idx; // …or its place in the hand
      const c = hand[idx] && t.card(hand[idx]);
      if (!c) return 'That card is not in your hand';
      if (c.rank !== '8' && c.rank !== d.rank && c.suit !== d.suit) return `Play a ${d.suit}${d.rank === '8' ? '' : `, a ${d.rank}`} or an 8`;
      const pile = t.item(d.discard);
      t.toPile(t.playFromHand(a.p, idx, { x: pile.x, y: pile.y, up: true }), d.discard);
      Object.assign(d, { suit: c.suit, rank: c.rank });
      if (!t.hand(a.p).length) end(t, [a.p], `${nameOf(t, a.p)} is out of cards`);
      else if (c.rank === '8') {
        d.asking = true;
        t.ask(a.p, { id: 'suit', prompt: 'Your eight: name the suit to follow', options: SUITS });
      } else pass(t);
      return true;
    },
    onAnswer(t, p, id, suit) {
      if (id !== 'suit') return;
      Object.assign(t.data, { suit, asking: false });
      t.announce(`${nameOf(t, p)} names ${suit}`);
      pass(t);
    },
    buttons(t) { return t.data.over ? [{ id: 'deal', label: 'New round' }] : []; },
    onButton(t, id) { if (id === 'deal') deal(t); },
    /** The player to move left: their question goes, the turn passes. */
    onLeave(t, p) {
      const d = t.data;
      if (p !== d.turn || d.over) return;
      t.cancelAsk(p);
      d.asking = false;
      pass(t);
    },
  };
})()
