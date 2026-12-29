(() => {
  'use strict';
  const Rules = window.BackgammonRules;
  const Board = window.BackgammonBoard;
  const LONGEST = 6000;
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
    const row = { game: pre.game, seat: pre.seat, kind: move.kind, dice: [...rolled].sort().reverse().join(''), text: '' };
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

  const turned = (dice) => dice.slice().reverse();
  const none = (v) => v || 0;

  function flip(s) {
    const { OFF, BAR } = Board;
    const at = s.at.slice();
    for (let i = 1; i < BAR; i++) at[i] = none(-s.at[BAR - i]);
    [at[0], at[BAR], at[OFF], at[OFF + 1]] = [s.at[BAR], s.at[0], s.at[OFF + 1], s.at[OFF]];
    return { ...s, at, score: turned(s.score), owner: s.owner < 0 ? s.owner : 1 - s.owner, seat: 1 - s.seat, roll: s.roll && turned(s.roll), last: s.last && { ...s.last, winner: 1 - s.last.winner } };
  }

  function pass(m) {
    m.state = Rules.skip(m.state);
    m.turn = null;
  }

  function follow({ options, version, opening, entries, seat }) {
    const see = (dice) => (seat ? turned(dice) : dice.slice());
    const m = create({ options, opening: see(opening), v: version });
    return entries.every((e) => heed(m, e, seat)) ? m : null;
  }

  function heed(m, e, seat) {
    if (e.kind === 'seat') {
      if (e.passed) pass(m);
      return true;
    }
    if (e.kind !== 'move') return true;
    const dice = e.dice || [];
    return !!add(m, e.text, seat && e.text === 'O' ? turned(dice) : dice);
  }

  const encode = (m, extra) => ({ v: 1, rules: m.v, options: m.options, opening: m.opening, log: m.log.slice(), rolls: m.rolls.slice(), turn: m.turn && { dice: m.turn.dice, steps: m.turn.steps }, ...extra });

  function decode(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    if (!Number.isInteger(raw.rules) || raw.rules < Rules.oldest || raw.rules > Rules.v) return null;
    const options = Rules.options(raw.options);
    if (!options || !isPair(raw.opening) || raw.opening[0] === raw.opening[1]) return null;
    if (!Array.isArray(raw.log) || !Array.isArray(raw.rolls) || raw.log.length !== raw.rolls.length || raw.log.length > LONGEST) return null;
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
    from: 34,
    log: '13/7,8/7 13/9,9/8 13/7,7/6 6/2,8/2 13/8,8/3,8/3,8/3 13/11,8/2 7/2,7/3 6/2,11/8 6/4,6/4,6/4,4/2 6/5,8/5 13/9,13/10 13/11,11/6 10/5,6/5 13/8,13/9 24/18,9/4 9/7,8/5 bar/21,24/22 8/3,8/6 bar/22,21/15 . 22/17,17/14 . 15/9,14/11 . 9/3,11/6 . 6/off,4/off . 6/4,6/4,4/2,2/off . 5/3,5/off bar/24,6/4 4/2,3/off 24/18,24/18,18/12,18/12 4/1,4/1,3/off,3/off bar/20,12/6 3/off,3/off,3/off,2/off 6/1,12/10 2/off,2/off,1/off,1/off'.split(' '),
    rolls: '61 14 61 46 55 26 54 43 22 13 43 25 51 54 65 23 24 52 63 25 53 66 63 43 65 54 64 54 22 32 25 12 23 66 33 56 55 52 44'.split(' ')
  };

  window.BackgammonMatch = { CLIP, parse, create, throwDice, legal, reach, step, back, close, add, rows, notation, encode, decode, flip, follow, heed };
})();
