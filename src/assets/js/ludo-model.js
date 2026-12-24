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
  const isSafe = (p, pos) => pos >= 0 && pos <= LAST && SAFE.includes(spot(p, pos));

  const current = (g) => g.seats[g.at];
  const isHuman = (g, p) => g.mode === 'hotseat' || p === 0;
  const goal = (g) => (g.quick ? 2 : 4);
  const homeCount = (g, p) => g.pos[p].filter((v) => v === HOME).length;
  const begun = (g) => g.pos.some((list) => list.some((v) => v >= 0));

  function create({ mode = 'ai', count = 4, quick = false } = {}) {
    return {
      mode, count, quick: !!quick,
      seats: SEATS[count].slice(),
      pos: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]),
      at: 0, sixes: 0, rolled: false, die: 0, rolls: 0, takes: 0, won: -1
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

  function roll(g, value) {
    g.die = value;
    g.rolled = true;
    g.rolls++;
    g.sixes = value === 6 ? g.sixes + 1 : 0;
    return { bust: g.sixes > 2, moves: moves(g) };
  }

  function pass(g) {
    g.at = (g.at + 1) % g.seats.length;
    g.sixes = 0;
    g.rolled = false;
    g.die = 0;
  }

  function play(g, m) {
    m.hits.forEach((h) => { g.pos[h.p][h.t] = -1; });
    g.pos[m.p][m.t] = m.to;
    if (isHuman(g, m.p)) g.takes += m.hits.length;
    const why = m.to === HOME ? 'home' : m.hits.length ? 'capture' : g.die === 6 ? 'six' : '';
    g.rolled = false;
    g.die = 0;
    if (homeCount(g, m.p) >= goal(g)) g.won = m.p;
    else if (!why) pass(g);
    return { why, won: g.won >= 0 };
  }

  function pick(g, list, rand = Math.random) {
    let best = list[0];
    let top = -Infinity;
    for (const m of list) {
      let s = 100 * m.hits.length;
      if (m.to === HOME) s += 80;
      if (m.from < 0) s += 40;
      if (m.to > LAST) s += 25;
      if (isSafe(m.p, m.to)) s += 15;
      s += m.to * 0.4;
      s += rand() * 3;
      if (s > top) { top = s; best = m; }
    }
    return best;
  }

  const standing = (m) => (m.from < 0 ? SLOTS[m.p][m.t] : point(m.p, m.from));
  const WAYS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

  function step(list, from, direction) {
    const [dx, dy] = WAYS[direction];
    const [x, y] = standing(list[from]);
    const far = list.map((m, i) => {
      const [a, b] = standing(m);
      const along = (a - x) * dx + (b - y) * dy;
      return { i, along, cost: along + 2 * Math.abs((a - x) * dy + (b - y) * dx) };
    }).filter((o) => o.i !== from);
    if (!far.length) return from;
    const ahead = far.filter((o) => o.along > 0.25).sort((a, b) => a.cost - b.cost || a.i - b.i);
    if (ahead.length) return ahead[0].i;
    return far.sort((a, b) => a.along - b.along || a.i - b.i)[0].i;
  }

  function encodeSave(g) {
    return {
      mode: g.mode, numPlayers: g.count, active: g.seats.slice(), tokens: g.pos.map((list) => list.slice()),
      turnIdx: g.at, sixStreak: g.sixes, finishers: [], rolled: g.rolled, dice: g.rolled ? g.die : 0,
      quick: g.quick, rolls: g.rolls, takes: g.takes
    };
  }

  const whole = (v, from, to) => Number.isInteger(v) && v >= from && v <= to;

  function decodeSave(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.active) || !Array.isArray(raw.tokens) || raw.tokens.length !== 4) return null;
    const count = raw.active.length;
    if (!SEATS[count] || SEATS[count].some((p, i) => raw.active[i] !== p)) return null;
    if (!raw.tokens.every((list) => Array.isArray(list) && list.length === 4 && list.every((v) => whole(v, -1, HOME)))) return null;
    const g = create({ mode: raw.mode === 'hotseat' ? 'hotseat' : 'ai', count, quick: raw.quick === true });
    g.seats.forEach((p) => { g.pos[p] = raw.tokens[p].slice(); });
    if (g.seats.some((p) => homeCount(g, p) >= goal(g))) return null;
    g.at = whole(raw.turnIdx, 0, count - 1) ? raw.turnIdx : 0;
    g.rolled = raw.rolled === true && whole(raw.dice, 1, 6);
    g.die = g.rolled ? raw.dice : 0;
    g.sixes = whole(raw.sixStreak, 0, 3) ? raw.sixStreak : 0;
    g.rolls = whole(raw.rolls, 0, 1e6) ? raw.rolls : 0;
    g.takes = whole(raw.takes, 0, 1e6) ? raw.takes : 0;
    return g;
  }

  const REPLAY = {
    save: { mode: 'ai', active: [0, 1, 2, 3], tokens: [[14, -1, 53, -1], [22, 30, -1, 56], [45, 17, -1, -1], [36, -1, 54, -1]], turnIdx: 0, sixStreak: 0, rolled: false, dice: 0 },
    steps: [{ roll: 6, t: 1 }, { roll: 5, t: 0 }, { roll: 3, t: 2 }]
  };

  window.LudoModel = { TRACK, LANE, SLOTS, YARD, REST, WEDGE, SAFE, STARTS, SEATS, HOME, spot, point, isSafe, create, current, isHuman, goal, homeCount, begun, roll, moves, choices, play, pass, pick, standing, step, encodeSave, decodeSave, REPLAY };
})();
