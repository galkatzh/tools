// Liar's Dice — hidden dice, bids and a reveal, for 2 to 4 players.
// Each player's dice lie under their cup, a private area of the mat: only they see the
// faces. In turn a player raises the bid ("at least N dice on the table show
// this face") or calls the last bidder a liar; then every die is shown and
// whoever was wrong loses a die. The last player with dice wins.
// The dice belong to a seat, so nobody may change seats while their dice or the
// seat's are in play: a secret tied to a seat passes to whoever takes it.
// Players never touch the dice: strict rules, buttons and questions only.
(() => {
  const SEATS = ['south', 'west', 'north', 'east'], FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅']; // (the seats in turn order, clockwise)
  const playerOf = (t, seat) => t.players().find((p) => p.seatId === seat);
  const nameOf = (t, seat) => playerOf(t, seat)?.name ?? seat;
  const diceOf = (t, seat) => t.find({ kind: 'die', owner: `seat:${seat}` });
  /** The dice of one seat, as the box's setup lays them (game.json), to lay them again for a rematch. */
  const DICE = [{ forEachSeat: [{ piece: 'die', at: { seat: [-132, 220] }, count: 5, spread: [66, 0], owner: 'seat' }] }];
  /** The next seat after `seat`, clockwise, that still has dice. */
  const next = (t, seat) => { const k = SEATS.indexOf(seat); return [1, 2, 3, 4].map((n) => SEATS[(k + n) % 4]).find((s) => t.data.dice[s] > 0); };

  /** A new round: every die under its owner's cup, then rolled there. Hide first, roll second: a roll in the open would be
   *  seen. All the hiding, then all the rolling: the log folds a run of like lines into one. */
  function roll(t) {
    const dice = t.find({ kind: 'die' });
    for (const die of dice) t.hide(die.id, [die.owner]);
    for (const die of dice) t.roll(die.id);
    Object.assign(t.data, { bid: null, shown: false, loser: null });
  }
  /** A new game, over the dice on the mat: those of empty seats leave, the first seat in play bids first. */
  function begin(t) {
    const d = t.data;
    Object.assign(d, { dice: {}, over: false });
    t.public.winners = [];
    for (const seat of SEATS) {
      const dice = diceOf(t, seat).map((x) => x.id);
      if (playerOf(t, seat)) d.dice[seat] = dice.length;
      else t.remove(dice); // nobody sits there: its dice leave the game
    }
    d.turn = SEATS.find((s) => d.dice[s]);
    roll(t);
  }
  /** What every screen shows: whose turn it is, the dice each player has left, the standing bid. */
  function show(t) {
    const d = t.data;
    t.public.turn = d.over || d.shown ? null : playerOf(t, d.turn)?.id ?? null;
    t.public.badges = Object.fromEntries(t.players().filter((p) => p.seatId).map((p) => [p.id, `· ${d.dice[p.seatId] || 0} dice${d.bid?.by === p.seatId ? ` · bid ${d.bid.n}×${FACES[d.bid.face - 1]}` : ''}`]));
  }

  return {
    name: "Liar's Dice",
    strict: true, // no table action at all: the dice are moved by the rules alone

    setup(t) {
      if (!t.data.dice) begin(t); // (enabled again with its state kept: the game goes on)
      show(t);
    },
    /** Strict rules do not cover sitting down and standing up: without this, a player could stand up and another take
     *  the seat, and with it see the dice under that cup. */
    validate(t, a) {
      if (a.t !== 'seat' || t.data.over) return undefined;
      const mine = t.players().find((x) => x.id === a.p)?.seatId;
      if (t.data.dice[mine] > 0 || t.data.dice[a.id] > 0) return 'Keep your seat until the game is over';
      return undefined;
    },
    /** The buttons, worked out again after every action: the player to move may bid or call. */
    buttons(t) {
      const d = t.data, mover = playerOf(t, d.turn), pid = mover?.id;
      if (d.over) return [{ id: 'new', label: 'New game' }];
      if (d.shown) return [{ id: 'next', label: 'Next round' }];
      if (!mover?.online) return [{ id: 'skip', label: 'Skip absent player' }];
      return [{ id: 'bid', label: d.bid ? 'Raise the bid' : 'Bid', pid }, ...(d.bid ? [{ id: 'call', label: 'Call liar', pid }] : [])];
    },
    onButton(t, id, p) {
      const d = t.data, total = t.find({ kind: 'die' }).length;
      if (id === 'bid') {
        const min = !d.bid ? 1 : d.bid.face === 6 ? d.bid.n + 1 : d.bid.n; // the same count needs a higher face
        if (min > total) return t.tell(p, 'No higher bid is left — call');
        t.ask(p, { id: 'count', prompt: `How many dice? (${total} on the table)`, pick: 'number', min, max: total });
      } else if (id === 'call') {
        t.cancelAsk(p); // a question of a half-made bid may be waiting: calling withdraws it
        const dice = t.find({ kind: 'die' }), count = dice.filter((x) => x.f + 1 === d.bid.face).length;
        for (const x of dice) t.reveal(x.id);
        Object.assign(d, { shown: true, loser: count >= d.bid.n ? d.turn : d.bid.by });
        t.announce(`${count} × ${FACES[d.bid.face - 1]}: ${nameOf(t, d.loser)} loses a die`);
        show(t);
      } else if (id === 'skip' && !d.shown && !d.over && !playerOf(t, d.turn)?.online) {
        const gone = playerOf(t, d.turn);
        if (gone) t.cancelAsk(gone.id);
        d.turn = next(t, d.turn);
        show(t);
      } else if (id === 'new' && d.over) {
        t.remove(t.find({ kind: 'die' }).map((die) => die.id));
        t.layout(t.boxes().find((b) => b.name === "Liar's Dice").id, DICE);
        begin(t);
        show(t);
      } else if (id === 'next' && d.shown) {
        t.remove(diceOf(t, d.loser)[0].id);
        d.dice[d.loser]--;
        const left = SEATS.filter((s) => d.dice[s] > 0);
        if (left.length === 1) {
          d.over = true;
          t.win(playerOf(t, left[0])?.id, `${nameOf(t, left[0])} wins`);
        } else {
          d.turn = d.dice[d.loser] ? d.loser : next(t, d.loser);
          roll(t);
        }
        show(t);
      }
    },
    /** Two questions make a bid: how many dice, then which face. */
    onAnswer(t, p, id, v) {
      const d = t.data;
      if (d.shown || d.over || playerOf(t, d.turn)?.id !== p) return; // the bidding has moved on: a stale answer counts for nothing
      if (id === 'count') {
        const from = d.bid && v === d.bid.n ? d.bid.face + 1 : 1;
        d.n = v;
        t.ask(p, { id: 'face', prompt: `${v} dice showing which face?`, options: FACES.slice(from - 1).map((label, k) => ({ label, value: from + k })) });
      } else if (id === 'face') {
        d.bid = { n: d.n, face: v, by: d.turn };
        t.say(`${nameOf(t, d.turn)} bids ${d.n} × ${FACES[v - 1]}`);
        d.turn = next(t, d.turn);
        show(t);
      }
    },
    onJoin(t) { show(t); },
    onLeave(t) { show(t); },
  };
})()
