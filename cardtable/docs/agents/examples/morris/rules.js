// Nine Men's Morris — the full rules, enforced. Players only ever take a man
// from their own supply (placing) or drag a man to a point (moving); the
// script checks each of those, asks which man to remove after a mill, and
// ends the game. Everything the game must remember lives in t.data, so a
// reload of the host's tab goes on where it was.
(() => {
  // The 16 lines of three points ("mills"): the sides of the three squares, and the four cross lines.
  const MILLS = ['a7 d7 g7', 'g7 g4 g1', 'g1 d1 a1', 'a1 a4 a7', 'b6 d6 f6', 'f6 f4 f2', 'f2 d2 b2', 'b2 b4 b6',
    'c5 d5 e5', 'e5 e4 e3', 'e3 d3 c3', 'c3 c4 c5', 'd7 d6 d5', 'g4 f4 e4', 'd1 d2 d3', 'a4 b4 c4'].map((m) => m.split(' '));
  const POINTS = [...new Set(MILLS.flat())];
  const other = (colour) => (colour === 'white' ? 'black' : 'white');
  /** The colour a player plays: the id of the seat they sit in ('white' or 'black'). */
  const colourOf = (t, p) => t.players().find((x) => x.id === p)?.seatId;
  /** The player in a colour's seat now, or undefined. */
  const playerOf = (t, colour) => t.players().find((x) => x.seatId === colour);
  /** The colour of the man on point `a`, or null. */
  const colourAt = (t, a) => t.at(a)[0]?.t.split('/')[1] ?? null;
  /** A colour's men on the board. */
  const men = (t, colour) => t.find({ kind: 'piece', type: colour }).filter((m) => t.where(m.id));
  const inMill = (t, a, colour) => MILLS.some((m) => m.includes(a) && m.every((x) => colourAt(t, x) === colour));
  const empty = (t) => POINTS.filter((a) => !t.at(a).length);

  /** A new game: every man off the board, white to place first. */
  function start(t) {
    t.remove(t.find({ kind: 'piece' }).filter((m) => m.t.split('/')[1] !== 'board').map((m) => m.id));
    for (const p of t.players({ all: true })) t.cancelAsk(p.id);
    Object.assign(t.data, { phase: 'place', turn: 'white', placed: { white: 0, black: 0 }, removing: false });
    t.public.winners = [];
    t.say('New game — White places first');
  }
  /** What every screen shows: whose turn it is, and how many men each still has to place. */
  function show(t) {
    const d = t.data;
    t.public.turn = d.phase === 'over' ? null : playerOf(t, d.turn)?.id ?? null;
    t.public.badges = Object.fromEntries(t.players().map((p) => [p.id, d.phase === 'place' && p.seatId ? `· ${9 - d.placed[p.seatId]} to place` : '']));
  }
  /** The turn passes; the player to move loses with fewer than three men, or with no move left. */
  function pass(t) {
    const d = t.data, mover = other(d.turn);
    d.turn = mover;
    if (d.phase === 'move') {
      const mine = men(t, mover), stuck = mine.length > 3 && !mine.some((m) => t.linked(t.where(m.id)).some((a) => !t.at(a).length));
      if (mine.length < 3 || stuck) {
        d.phase = 'over';
        const winner = playerOf(t, other(mover));
        t.win(winner?.id, `${winner?.name ?? other(mover)} wins${stuck ? ' — no move left' : ''}`);
      }
    }
    show(t);
  }

  return {
    name: "Nine Men's Morris",
    strict: true, // every table action is refused…
    allow: ['take', 'move'], // …but these two, which validate() judges

    setup(t) {
      if (!t.data.phase) start(t); // (enabled again with its state kept: the game goes on)
      show(t);
    },
    /** Returns the reason a take or a move is refused; nothing when it is legal. */
    validate(t, a) {
      const d = t.data, me = colourOf(t, a.p);
      if (d.phase === 'over') return 'The game is over — press New game';
      if (me !== d.turn) return 'Not your turn';
      if (d.removing) return "First remove one of your opponent's men";
      if (t.item(a.id)?.t.split('/')[1] !== me) return 'That is not yours';
      if (!a.to || t.at(a.to).length) return 'Set it on an empty point';
      if (a.t === 'take') return d.phase === 'place' ? undefined : 'All men are placed: move one along a line';
      if (d.phase !== 'move') return 'First place all nine men';
      if (!a.from) return 'That man is not on the board';
      if (men(t, me).length > 3 && !t.linked(a.from).includes(a.to)) return 'Move along a line to the next point';
      return undefined;
    },
    /** A legal take or move was made: count it, look for a mill, pass the turn. */
    onAction(t, a) {
      if (a.t !== 'take' && a.t !== 'move') return;
      const d = t.data, me = colourOf(t, a.p), foe = other(me);
      if (a.t === 'take') d.placed[me]++;
      if (d.phase === 'place' && d.placed.white === 9 && d.placed.black === 9) {
        d.phase = 'move';
        t.say('All men are placed — now move them along the lines');
      }
      if (inMill(t, a.to, me)) {
        const foes = men(t, foe), free = foes.filter((m) => !inMill(t, t.where(m.id), foe));
        d.removing = true; // the turn passes once they have answered
        t.ask(a.p, { id: 'remove', prompt: `A mill! Remove one of ${foe}'s men`, pick: 'item', among: (free.length ? free : foes).map((m) => m.id) });
        return show(t);
      }
      pass(t);
    },
    onAnswer(t, p, id, man) {
      if (id !== 'remove') return;
      t.remove(man);
      t.data.removing = false;
      pass(t);
    },
    /** A tap on a man or a supply: show where it may go. */
    onSelect(t, p, id) {
      const d = t.data, it = t.item(id), me = colourOf(t, p);
      if (!it || me !== d.turn || d.removing || d.phase === 'over' || it.t.split('/')[1] !== me) return t.hint(p, null);
      if (it.k === 's') return t.hint(p, d.phase === 'place' ? { spaces: empty(t) } : null);
      const from = t.where(id);
      if (d.phase !== 'move' || !from) return t.hint(p, null);
      t.hint(p, { spaces: men(t, me).length > 3 ? t.linked(from).filter((a) => !t.at(a).length) : empty(t) });
    },
    buttons(t) { return t.data.phase === 'over' ? [{ id: 'new', label: 'New game' }] : []; },
    onButton(t, id) { if (id === 'new') { start(t); show(t); } },
    onJoin(t) { show(t); },
    onLeave(t) { show(t); },
  };
})()
