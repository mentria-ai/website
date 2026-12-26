(() => {
  'use strict';
  const PATH = [
    [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 7], [0, 8],
    [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14], [8, 14],
    [8, 13], [8, 12], [8, 11], [8, 10], [8, 9], [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8], [14, 7], [14, 6],
    [13, 6], [12, 6], [11, 6], [10, 6], [9, 6], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0], [7, 0], [6, 0]
  ];
  const STARTS = [0, 13, 26, 39];
  const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
  const SEATS = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };
  const HOME = 56;
  const LAST = 50;

  const spin = ([x, y], k) => {
    let p = [x, y];
    for (let i = 0; i < k % 4; i++) p = [15 - p[1], p[0]];
    return p;
  };
  const seat = (p, at) => spin(at, p + 3);
  const TRACK = PATH.map(([r, c]) => spin([c + 0.5, r + 0.5], 3));
  const LANE = [0, 1, 2, 3].map((p) => [1.5, 2.5, 3.5, 4.5, 5.5].map((x) => seat(p, [x, 7.5])));
  const SLOTS = [0, 1, 2, 3].map((p) => [[1.95, 1.95], [4.05, 1.95], [1.95, 4.05], [4.05, 4.05]].map((s) => seat(p, s)).sort((a, b) => a[1] - b[1] || a[0] - b[0]));
  const YARD = [0, 1, 2, 3].map((p) => seat(p, [3, 3]));
  const REST = [0, 1, 2, 3].map((p) => [[6.43, 7.5], [6.43, 6.84], [6.43, 8.16], [6.98, 7.5]].map((s) => seat(p, s)));
  const WEDGE = [0, 1, 2, 3].map((p) => [[6, 6], [6, 9], [7.5, 7.5]].map((s) => seat(p, s)));

  const spot = (p, pos) => (STARTS[p] + pos) % 52;
  const point = (p, pos) => (pos <= LAST ? TRACK[spot(p, pos)] : pos < HOME ? LANE[p][pos - LAST - 1] : REST[p][0]);
  function facing(k) {
    k = ((Math.trunc(k) || 0) % 4 + 4) % 4;
    const turn = (list) => list.map((_, p) => list[(p + k) % 4]);
    return {
      TRACK: TRACK.map((_, i) => TRACK[(i + 13 * k) % 52]),
      LANE: turn(LANE), SLOTS: turn(SLOTS), YARD: turn(YARD), REST: turn(REST), WEDGE: turn(WEDGE),
      point: (p, pos) => point((p + k) % 4, pos)
    };
  }
  const LOCAL = facing(0);
  const isSafe = (p, pos) => pos >= 0 && pos <= LAST && SAFE.includes(spot(p, pos));

  const current = (g) => g.seats[g.at];
  const goal = (g) => (g.quick ? 2 : 4);
  const homeCount = (g, p) => g.pos[p].filter((v) => v === HOME).length;
  const begun = (g) => g.pos.some((list) => list.some((v) => v >= 0));
  const seated = (mode) => [0, 1, 2, 3].map((p) => (mode === 'hotseat' || p === 0 ? 'local' : 'bot'));

  function create({ count = 4, quick = false } = {}) {
    return {
      count, quick: !!quick,
      seats: SEATS[count].slice(),
      pos: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]),
      at: 0, sixes: 0, rolled: false, die: 0, why: '', rolls: 0, takes: [0, 0, 0, 0], won: -1,
      base: null, log: ''
    };
  }

  function hitsAt(g, p, to) {
    if (to > LAST || isSafe(p, to)) return [];
    const cell = spot(p, to);
    const out = [];
    for (const o of g.seats) {
      if (o === p) continue;
      g.pos[o].forEach((pos, t) => { if (pos >= 0 && pos <= LAST && spot(o, pos) === cell) out.push({ p: o, t }); });
    }
    return out;
  }

  function moves(g) {
    if (!g.rolled || g.sixes > 2 || g.won >= 0) return [];
    const p = current(g);
    const out = [];
    g.pos[p].forEach((from, t) => {
      if (from === HOME || (from < 0 && g.die !== 6)) return;
      const to = from < 0 ? 0 : from + g.die;
      if (to <= HOME) out.push({ p, t, from, to, hits: from < 0 ? [] : hitsAt(g, p, to) });
    });
    return out;
  }

  const choices = (list) => list.filter((m, i) => list.findIndex((o) => o.from === m.from) === i);
  const whole = (v, from, to) => Number.isInteger(v) && v >= from && v <= to;

  function next(g) {
    g.at = (g.at + 1) % g.seats.length;
    g.sixes = 0;
    g.why = '';
  }

  function rolling(g, value) {
    if (g.rolled || g.won >= 0 || !whole(value, 1, 6)) return null;
    return { ...g, die: value, rolled: true, why: '', rolls: g.rolls + 1, sixes: value === 6 ? g.sixes + 1 : 0, log: g.log + value };
  }

  function passing(g) {
    if (!g.rolled || g.won >= 0 || moves(g).length) return null;
    const out = { ...g, rolled: false, die: 0, log: `${g.log}.` };
    next(out);
    return out;
  }

  function moving(g, a) {
    const m = moves(g).find((o) => o.p === a.p && o.t === a.t && o.from === a.from && o.to === a.to);
    if (!m) return null;
    const out = { ...g, pos: g.pos.map((list) => list.slice()), rolled: false, die: 0, log: g.log + 'abcd'[m.t] };
    m.hits.forEach((h) => { out.pos[h.p][h.t] = -1; });
    out.pos[m.p][m.t] = m.to;
    out.takes = g.takes.map((n, p) => (p === m.p ? n + m.hits.length : n));
    out.why = m.to === HOME ? 'home' : m.hits.length ? 'capture' : g.die === 6 ? 'six' : '';
    if (homeCount(out, m.p) >= goal(out)) out.won = m.p;
    else if (!out.why) next(out);
    return out;
  }

  function apply(g, action) {
    if (!action) return null;
    if (action.kind === 'roll') return rolling(g, action.value);
    if (action.kind === 'move') return moving(g, action);
    return action.kind === 'pass' ? passing(g) : null;
  }

  function read(g, letter) {
    if (letter === '.') return { kind: 'pass' };
    if (whole(Number(letter), 1, 6)) return { kind: 'roll', value: Number(letter) };
    const m = moves(g).find((o) => 'abcd'[o.t] === letter);
    return m ? { kind: 'move', p: m.p, t: m.t, from: m.from, to: m.to } : null;
  }

  const rebase = (g) => ({ ...g, base: snapshot(g), log: '' });
  const start = (g) => (g.base ? place(g.base) : create(g));

  function walk(g, seen) {
    let at = start(g);
    for (const letter of g.log) {
      const action = at && read(at, letter);
      at = action && apply(at, action);
      if (!at) return null;
      if (seen) seen.push(action);
    }
    return at;
  }

  function back(g) {
    const cut = g.log.search(/\d\D*$/);
    if (cut < 0) return null;
    const log = g.log.slice(0, cut);
    const at = walk({ ...g, log });
    return at && { game: { ...at, base: g.base, log }, die: Number(g.log[cut]) };
  }

  function history(g) {
    const out = [];
    walk(g, out);
    return out;
  }

  function pick(g, list, luck) {
    let best = list[0];
    let top = -Infinity;
    for (const m of list) {
      let s = 100 * m.hits.length;
      if (m.to === HOME) s += 80;
      if (m.from < 0) s += 40;
      if (m.to > LAST) s += 25;
      if (isSafe(m.p, m.to)) s += 15;
      s += m.to * 0.4;
      s += luck() * 3;
      if (s > top) { top = s; best = m; }
    }
    return best;
  }

  const standing = (m, geo = LOCAL) => (m.from < 0 ? geo.SLOTS[m.p][m.t] : geo.point(m.p, m.from));
  const WAYS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

  function step(list, from, direction, geo) {
    const [dx, dy] = WAYS[direction];
    const [x, y] = standing(list[from], geo);
    const far = list.map((m, i) => {
      const [a, b] = standing(m, geo);
      const along = (a - x) * dx + (b - y) * dy;
      return { i, along, cost: along + 2 * Math.abs((a - x) * dy + (b - y) * dx) };
    }).filter((o) => o.i !== from);
    if (!far.length) return from;
    const ahead = far.filter((o) => o.along > 0.25).sort((a, b) => a.cost - b.cost || a.i - b.i);
    if (ahead.length) return ahead[0].i;
    return far.sort((a, b) => a.along - b.along || a.i - b.i)[0].i;
  }

  function snapshot(g) {
    return {
      numPlayers: g.count, active: g.seats.slice(), tokens: g.pos.map((list) => list.slice()),
      turnIdx: g.at, sixStreak: g.sixes, finishers: [], rolled: g.rolled, dice: g.rolled ? g.die : 0,
      quick: g.quick, rolls: g.rolls, takes: g.takes.slice(), why: g.why
    };
  }

  function place(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.active) || !Array.isArray(raw.tokens) || raw.tokens.length !== 4) return null;
    const count = raw.active.length;
    if (!SEATS[count] || SEATS[count].some((p, i) => raw.active[i] !== p)) return null;
    if (!raw.tokens.every((list) => Array.isArray(list) && list.length === 4 && list.every((v) => whole(v, -1, HOME)))) return null;
    const g = create({ count, quick: raw.quick === true });
    g.seats.forEach((p) => { g.pos[p] = raw.tokens[p].slice(); });
    if (g.seats.some((p) => homeCount(g, p) >= goal(g))) return null;
    g.at = whole(raw.turnIdx, 0, count - 1) ? raw.turnIdx : 0;
    g.rolled = raw.rolled === true && whole(raw.dice, 1, 6);
    g.die = g.rolled ? raw.dice : 0;
    g.sixes = whole(raw.sixStreak, 0, 3) ? raw.sixStreak : 0;
    g.why = ['six', 'capture', 'home'].includes(raw.why) ? raw.why : '';
    g.rolls = whole(raw.rolls, 0, 1e6) ? raw.rolls : 0;
    if (Array.isArray(raw.takes) && raw.takes.length === 4 && raw.takes.every((n) => whole(n, 0, 1e6))) g.takes = raw.takes.slice();
    return g;
  }

  function told(raw, g) {
    if (typeof raw.log !== 'string' || (raw.base !== null && typeof raw.base !== 'object')) return rebase(g);
    const out = { ...g, base: raw.base, log: raw.log };
    const end = walk(out);
    return end && JSON.stringify(snapshot(end)) === JSON.stringify(snapshot(g)) ? out : rebase(g);
  }

  const encodeSave = (g, { mode, who }) => ({ mode, who: who.slice(), ...snapshot(g), base: g.base, log: g.log });

  function decodeSave(raw) {
    const g = place(raw);
    if (!g) return null;
    const mode = raw.mode === 'hotseat' ? 'hotseat' : 'ai';
    const known = Array.isArray(raw.who) && raw.who.length === 4 && raw.who.every((kind) => typeof kind === 'string' && kind && kind.length < 25);
    return { game: told(raw, g), mode, who: known ? raw.who.slice() : seated(mode) };
  }

  const REPLAY = {
    save: { mode: 'ai', active: [0, 1, 2, 3], tokens: [[14, -1, 53, -1], [22, 30, -1, 56], [45, 17, -1, -1], [36, -1, 54, -1]], turnIdx: 0, sixStreak: 0, rolled: false, dice: 0 },
    steps: [{ roll: 6, t: 1 }, { roll: 5, t: 0 }, { roll: 3, t: 2 }]
  };

  window.LudoModel = { TRACK, LANE, SLOTS, YARD, REST, WEDGE, SAFE, STARTS, SEATS, HOME, LAST, spot, point, facing, isSafe, create, seated, current, goal, homeCount, begun, moves, choices, apply, back, history, rebase, pick, standing, step, encodeSave, decodeSave, REPLAY };
})();
