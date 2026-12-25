(() => {
  'use strict';
  const Rules = window.BackgammonRules;
  const Board = window.BackgammonBoard;
  const sum = (list) => list.reduce((s, v) => s + v, 0);
  const faces = (dice) => `${dice[0]}${dice[1]}`;
  const isPair = (d) => Array.isArray(d) && d.length === 2 && d.every((v) => Number.isInteger(v) && v > 0 && v < 7);

  const place = (r) => (r === Board.BAR ? 'bar' : r === 0 ? 'off' : String(r));

  function notation(at, seat, steps) {
    const p = at.slice();
    const legs = [];
    for (const [from, to] of steps) {
      const hit = Board.apply(p, seat, from, to);
      const leg = legs.find((l) => l.to === from) || { from, stops: [] };
      if (!leg.stops.length) legs.push(leg);
      leg.stops.push({ to, hit });
      leg.to = to;
    }
    const out = new Map();
    for (const l of legs.sort((a, b) => b.from - a.from || b.to - a.to)) {
      const stops = l.stops.filter((s, i) => s.hit || i === l.stops.length - 1);
      const text = place(l.from) + stops.map((s) => `/${place(s.to)}${s.hit ? '*' : ''}`).join('');
      out.set(text, (out.get(text) || 0) + 1);
    }
    return [...out].map(([text, n]) => (n > 1 ? `${text}(${n})` : text)).join(' ');
  }

  function begin(m, dice) {
    const left = Board.expand(dice[0], dice[1]);
    m.turn = { dice: dice.slice(), at: m.state.at.slice(), left, ways: [left], steps: [], past: [] };
  }

  function create({ options, opening, v = Rules.v } = {}) {
    const clean = Rules.options(options);
    const m = { v, options: clean, opening: opening.slice(), log: [], rolls: [], list: [], turn: null };
    m.state = Rules.start({ v, options: clean, seats: 2, first: 0, opening });
    begin(m, m.state.roll);
    return m;
  }

  function throwDice(m, dice) {
    if (m.turn || m.state.phase !== 'move' || !isPair(dice)) return false;
    begin(m, m.state.roll || dice);
    return true;
  }

  function nexts(at, seat, ways) {
    const out = new Map();
    for (const left of ways) for (const s of Board.steps(at, seat, left)) if (!out.has(`${s.from}/${s.to}`)) out.set(`${s.from}/${s.to}`, s);
    return [...out.values()];
  }

  function after(at, seat, ways, from, to) {
    const out = new Map();
    for (const left of ways) {
      for (const s of Board.steps(at, seat, left)) {
        if (s.from !== from || s.to !== to) continue;
        const rest = Board.without(left, s.die);
        if (!out.has(rest.join())) out.set(rest.join(), { rest, die: s.die });
      }
    }
    return [...out.values()].sort((a, b) => sum(b.rest) - sum(a.rest));
  }

  const legal = (m) => (m.turn ? nexts(m.turn.at, m.state.seat, m.turn.ways) : []);

  function reach(m, from) {
    const out = new Map();
    if (!m.turn) return out;
    const { seat } = m.state;
    let edge = [{ at: m.turn.at, ways: m.turn.ways, r: from, path: [] }];
    while (edge.length) {
      const next = [];
      for (const e of edge) {
        for (const s of nexts(e.at, seat, e.ways)) {
          if (s.from !== e.r) continue;
          const ways = after(e.at, seat, e.ways, s.from, s.to);
          const at = e.at.slice();
          const hit = Board.apply(at, seat, s.from, s.to);
          const path = e.path.concat({ from: s.from, to: s.to, die: ways[0].die, hit });
          const old = out.get(s.to);
          if (!old) out.set(s.to, { path, at, two: false });
          else if (old.path.length === path.length && old.at.join() !== at.join()) old.two = true;
          if (s.to > 0) next.push({ at, ways: ways.map((w) => w.rest), r: s.to, path });
        }
      }
      edge = next;
    }
    return out;
  }

  function put(t, seat, from, to) {
    const ways = after(t.at, seat, t.ways, from, to);
    if (!ways.length) return false;
    Board.apply(t.at, seat, from, to);
    t.ways = ways.map((w) => w.rest);
    t.left = t.ways[0];
    t.steps.push([from, to]);
    return true;
  }

  function step(m, from, to) {
    const way = m.turn && reach(m, from).get(to);
    if (!way || way.two) return null;
    m.turn.past.push(m.turn.steps.length);
    way.path.forEach((s) => put(m.turn, m.state.seat, s.from, s.to));
    return way.path;
  }

  function back(m) {
    if (!m.turn || !m.turn.past.length) return false;
    const { dice, steps, past } = m.turn;
    const keep = past.pop();
    begin(m, dice);
    steps.slice(0, keep).forEach(([from, to]) => put(m.turn, m.state.seat, from, to));
    m.turn.past = past;
    return true;
  }

  function add(m, text, dice = []) {
    const pre = m.state;
    const move = Rules.read(pre, text, dice);
    if (!move) return null;
    const rolled = move.kind === 'move' ? faces(pre.roll || dice) : move.kind === 'open' ? faces(dice) : '';
    const post = Rules.play(pre, move, dice);
    m.log.push(text);
    m.rolls.push(rolled);
    m.turn = null;
    m.state = post;
    const row = { game: pre.game, seat: pre.seat, kind: move.kind, dice: rolled, text: '' };
    if (move.kind === 'move') row.text = notation(pre.at, pre.seat, move.steps);
    if (move.kind === 'double') row.text = String(pre.value * 2);
    if (move.kind !== 'roll' && move.kind !== 'open') m.list.push(row);
    if (post.phase === 'move' && post.roll) begin(m, post.roll);
    return { text, move, pre, post };
  }

  function close(m) {
    if (!m.turn || legal(m).length) return null;
    return add(m, Board.textOf(m.turn.steps), m.state.roll ? [] : m.turn.dice);
  }

  const rows = (m) => m.list;

  const encode = (m, extra) => ({ v: 1, rules: m.v, options: m.options, opening: m.opening, log: m.log.slice(), rolls: m.rolls.slice(), turn: m.turn && { dice: m.turn.dice, steps: m.turn.steps }, ...extra });

  function decode(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    if (!Number.isInteger(raw.rules) || raw.rules < Rules.oldest || raw.rules > Rules.v) return null;
    const options = Rules.options(raw.options);
    if (!options || !isPair(raw.opening) || raw.opening[0] === raw.opening[1]) return null;
    if (!Array.isArray(raw.log) || !Array.isArray(raw.rolls) || raw.log.length !== raw.rolls.length || raw.log.length > Rules.max) return null;
    const m = create({ options, opening: raw.opening, v: raw.rules });
    for (let i = 0; i < raw.log.length; i++) {
      const roll = raw.rolls[i];
      if (typeof roll !== 'string' || !/^([1-6]{2})?$/.test(roll) || !add(m, raw.log[i], [...roll].map(Number)) || m.rolls[i] !== roll) return null;
    }
    const t = raw.turn;
    if (!t || typeof t !== 'object' || m.state.phase !== 'move' || !(m.turn || throwDice(m, t.dice))) return m;
    for (const s of Array.isArray(t.steps) ? t.steps : []) {
      const start = m.turn.steps.length;
      if (!Array.isArray(s) || !put(m.turn, m.state.seat, s[0], s[1])) break;
      m.turn.past.push(start);
    }
    return m;
  }

  const parse = (text) => (text === '.' ? [] : text.split(',').map((part) => part.split('/').map((v) => (v === 'bar' ? Board.BAR : v === 'off' ? 0 : Number(v)))));

  const CLIP = {
    opening: [6, 1],
    from: 40,
    log: '13/7,8/7 13/9,9/8 13/8,13/8,8/3,8/3 13/7,7/2 24/23,24/18 bar/24,8/7,6/5,6/5 bar/23,23/18 bar/23,24/23 18/14,14/11 13/8,6/5 23/21,21/16 8/3,5/2 16/13,13/7 8/6,6/3 6/4,7/4 24/23,24/23,8/7,8/7 6/1,11/7 13/8,13/11 13/7,13/7,7/1,7/1 11/10,10/9,9/8,2/1 6/5,5/1 8/3,3/1 7/1,4/1 23/21,21/15 bar/21,8/7 15/13,13/8 21/15,8/6 23/17,8/6 7/5,7/5,7/5,5/3 17/14,14/8 15/13,13/9 8/3,6/2 9/3,6/1 8/4,7/4 6/5,6/off 7/4,4/2 1/off,3/1 23/21,21/18 5/1,5/1,5/1,3/off 18/12,12/10 3/2,3/2,1/off,1/off bar/22,6/5 2/off,2/off,1/off,1/off 22/20,20/17 1/off,1/off 17/16,10/5 1/off,1/off,1/off,1/off'.split(' '),
    rolls: '61 41 55 65 16 11 25 21 43 51 25 53 36 23 23 11 54 52 66 11 14 52 63 62 14 25 62 62 22 36 24 54 65 43 16 32 12 32 44 62 11 13 22 23 43 15 11'.split(' ')
  };

  window.BackgammonMatch = { CLIP, parse, create, throwDice, legal, reach, step, back, close, add, rows, notation, encode, decode };
})();
