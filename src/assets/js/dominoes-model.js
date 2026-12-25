(() => {
  'use strict';

  function rounds() {
    const TILES = [];
    for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) TILES.push([a, b]);
    const PIPS = TILES.map(([a, b]) => a + b);
    const isDouble = (t) => TILES[t][0] === TILES[t][1];
    const has = (t, n) => TILES[t][0] === n || TILES[t][1] === n;
    const other = (t, n) => (TILES[t][0] === n ? TILES[t][1] : TILES[t][0]);
    const weigh = (hand) => hand.reduce((s, t) => s + PIPS[t], 0);
    const handSize = (players) => (players === 2 ? 7 : 5);
    const textOf = (m) => `${TILES[m.t].join('-')}${m.end ? '>' : '<'}`;

    function shuffle(rnd = Math.random) {
      const list = TILES.map((_, i) => i);
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    }

    function deal({ players, rules, leader = -1, order }) {
      const size = handSize(players);
      const hands = Array.from({ length: players }, (_, p) => order.slice(p * size, (p + 1) * size));
      const g = { players, rules, hands, stock: order.slice(players * size), first: -1, right: [], left: [], ends: null, turn: leader, lacks: hands.map(() => 0), must: -1, over: null };
      if (leader >= 0) return g;
      let rank = -1;
      hands.forEach((hand, p) => hand.forEach((t) => {
        const r = isDouble(t) ? 100 + PIPS[t] : PIPS[t] + TILES[t][1] / 10;
        if (r <= rank) return;
        rank = r;
        g.must = t;
        g.turn = p;
      }));
      return g;
    }

    const copy = (g) => ({ ...g, hands: g.hands.map((h) => h.slice()), stock: g.stock.slice(), right: g.right.slice(), left: g.left.slice(), ends: g.ends && g.ends.slice(), lacks: g.lacks.slice() });

    function moves(g) {
      const out = [];
      for (const t of g.hands[g.turn]) {
        if (!g.ends) {
          if (g.must < 0 || g.must === t) out.push({ t, end: 1 });
          continue;
        }
        if (has(t, g.ends[0])) out.push({ t, end: 0 });
        if (has(t, g.ends[1])) out.push({ t, end: 1 });
      }
      return out;
    }

    const canDraw = (g) => g.rules === 'draw' && g.stock.length > 0;
    const legal = (g) => {
      if (g.over) return [];
      const list = moves(g).map(textOf);
      return list.length ? list : [canDraw(g) ? '+' : '.'];
    };

    function settle(g) {
      const winner = g.hands.findIndex((h) => !h.length);
      if (winner < 0 && (canDraw(g) || g.hands.some((h) => h.some((t) => has(t, g.ends[0]) || has(t, g.ends[1]))))) return;
      const left = g.hands.map(weigh);
      const sum = left.reduce((s, v) => s + v, 0);
      if (winner >= 0) {
        g.over = { winner, points: sum, blocked: false, left };
        return;
      }
      const low = Math.min(...left);
      const alone = left.filter((v) => v === low).length === 1;
      g.over = { winner: alone ? left.indexOf(low) : -1, points: alone ? sum - low * 2 : 0, blocked: true, left };
    }

    function put(g, { t, end }) {
      const p = g.turn;
      g.hands[p] = g.hands[p].filter((x) => x !== t);
      if (g.ends) {
        const inner = g.ends[end];
        const outer = other(t, inner);
        (end ? g.right : g.left).push({ t, inner, outer });
        g.ends[end] = outer;
      } else {
        g.first = t;
        g.ends = TILES[t].slice();
        g.must = -1;
      }
      g.turn = (p + 1) % g.players;
      settle(g);
    }

    function draw(g) {
      g.hands[g.turn].push(g.stock.pop());
      if (!g.stock.length) settle(g);
    }

    function pass(g) {
      g.lacks[g.turn] |= (1 << g.ends[0]) | (1 << g.ends[1]);
      g.turn = (g.turn + 1) % g.players;
    }

    function apply(g, text) {
      if (!legal(g).includes(text)) return null;
      const n = copy(g);
      if (text === '+') draw(n);
      else if (text === '.') pass(n);
      else put(n, moves(g).find((m) => textOf(m) === text));
      return n;
    }

    function weight(g, m, rnd) {
      let v = PIPS[m.t] + (isDouble(m.t) ? 4 : 0) + rnd() * 3;
      if (!g.ends) return v;
      const ends = g.ends.slice();
      ends[m.end] = other(m.t, ends[m.end]);
      for (const t of g.hands[g.turn]) if (t !== m.t) v += (has(t, ends[0]) ? 1.6 : 0) + (has(t, ends[1]) && ends[0] !== ends[1] ? 1.6 : 0);
      return v;
    }

    function greedy(g, list, rnd) {
      let best = list[0];
      let top = -1;
      for (const m of list) {
        const v = weight(g, m, rnd);
        if (v > top) { top = v; best = m; }
      }
      return best;
    }

    function imagine(g, me, rnd) {
      const seen = new Set([g.first, ...g.right.map((x) => x.t), ...g.left.map((x) => x.t), ...g.hands[me]]);
      const rest = TILES.map((_, i) => i).filter((t) => !seen.has(t));
      const lacks = (p, t) => (g.lacks[p] >> TILES[t][0] & 1) || (g.lacks[p] >> TILES[t][1] & 1);
      let made = null;
      for (let tries = 0; tries < 24; tries++) {
        for (let i = rest.length - 1; i > 0; i--) {
          const j = Math.floor(rnd() * (i + 1));
          [rest[i], rest[j]] = [rest[j], rest[i]];
        }
        const pool = rest.slice();
        let fine = true;
        const hands = g.hands.map((h, p) => {
          if (p === me) return h.slice();
          return h.map(() => {
            let i = pool.findIndex((t) => !lacks(p, t));
            if (i < 0) { fine = false; i = 0; }
            return pool.splice(i, 1)[0];
          });
        });
        made = { ...copy(g), hands, stock: pool };
        if (fine) break;
      }
      return made;
    }

    function finish(g, rnd) {
      while (!g.over) {
        const list = moves(g);
        if (list.length) put(g, greedy(g, list, rnd));
        else if (canDraw(g)) draw(g);
        else pass(g);
      }
      return g.over;
    }

    function choose(g, level = 1, rnd = Math.random, samples = 160) {
      const list = moves(g);
      if (!list.length) return legal(g)[0] || null;
      if (list.length === 1) return textOf(list[0]);
      if (level === 0) return textOf(list[Math.floor(rnd() * list.length)]);
      if (level === 1) return textOf(greedy(g, list, rnd));
      const me = g.turn;
      const sum = list.map(() => 0);
      for (let k = 0; k < samples; k++) {
        const world = imagine(g, me, rnd);
        list.forEach((m, i) => {
          const w = copy(world);
          put(w, m);
          const o = finish(w, rnd);
          if (o.winner >= 0) sum[i] += o.winner === me ? o.points + 8 : -(o.points + 8) / (g.players - 1);
        });
      }
      return textOf(list[sum.indexOf(Math.max(...sum))]);
    }

    return { TILES, PIPS, isDouble, other, handSize, textOf, shuffle, deal, moves, legal, canDraw, apply, choose };
  }

  const kit = rounds();
  const { TILES, isDouble, deal, apply, shuffle } = kit;

  function replay(set) {
    let g = deal(set);
    for (const text of set.log) {
      g = apply(g, text);
      if (!g) return null;
    }
    return g;
  }

  function create({ players, rules, target, order }) {
    const m = { players, rules, target, order: order.slice(), leader: -1, score: new Array(players).fill(0), rounds: [], log: [] };
    m.g = replay(m);
    return m;
  }

  const champion = (m) => (m.g.over ? m.score.findIndex((v) => v >= m.target) : -1);

  function act(m, text) {
    const g = apply(m.g, text);
    if (!g) return false;
    m.g = g;
    m.log.push(text);
    if (!g.over) return true;
    const { winner, points, blocked } = g.over;
    m.rounds.push({ winner, points, blocked });
    if (winner >= 0) m.score[winner] += points;
    return true;
  }

  function nextRound(m, order) {
    if (!m.g.over || champion(m) >= 0) return false;
    if (m.g.over.winner >= 0) m.leader = m.g.over.winner;
    m.order = order.slice();
    m.log = [];
    m.g = replay(m);
    return true;
  }

  function lastOwn(m, p) {
    if (m.g.over) return -1;
    let g = deal(m);
    let at = -1;
    m.log.forEach((text, i) => {
      if (g.turn === p && text.length > 1) at = i;
      g = apply(g, text);
    });
    return at;
  }

  const canUndo = (m, p) => lastOwn(m, p) >= 0;

  function undo(m, p) {
    const at = lastOwn(m, p);
    if (at < 0) return false;
    m.log.length = at;
    m.g = replay(m);
    return true;
  }

  const encode = (m, extra) => ({ v: 1, players: m.players, rules: m.rules, target: m.target, order: m.order, leader: m.leader, score: m.score, rounds: m.rounds, log: m.log, ...extra });

  const whole = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;

  function decode(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    const { players, rules, target, order, leader, score, log } = raw;
    if (!whole(players, 2, 4) || !['draw', 'block'].includes(rules) || ![50, 100, 150].includes(target) || !whole(leader, -1, players - 1)) return null;
    if (!Array.isArray(order) || order.length !== 28 || new Set(order).size !== 28 || !order.every((t) => whole(t, 0, 27))) return null;
    if (!Array.isArray(score) || score.length !== players || !score.every((v) => whole(v, 0, 999))) return null;
    if (!Array.isArray(raw.rounds) || !raw.rounds.every((r) => r && whole(r.winner, -1, players - 1) && whole(r.points, 0, 168))) return null;
    if (!Array.isArray(log) || log.length > 200 || !log.every((t) => typeof t === 'string')) return null;
    const match = { players, rules, target, order, leader, score, rounds: raw.rounds.map((r) => ({ winner: r.winner, points: r.points, blocked: r.blocked === true })), log };
    match.g = replay(match);
    return match.g ? { match, mode: raw.mode === 'pair' ? 'pair' : 'computer' } : null;
  }

  const wrap = (a) => ((a % 360) + 540) % 360 - 180;

  function step(w, twin, X) {
    if (w.mode === 'v' && !w.last && w.end - 0.5 - w.y >= 3) {
      w.mode = 'h';
      w.y = w.end - 0.5;
      w.x = w.cx + w.s * 0.5;
    }
    const len = twin ? 1 : 2;
    let spot;
    if (w.mode === 'v') {
      spot = { x: w.cx, y: w.end + len / 2, a: 90, twin };
      w.end += len;
    } else if (twin || w.s * w.x + len <= X) {
      spot = { x: w.x + w.s * len / 2, y: w.y, a: w.s > 0 ? 0 : 180, twin };
      w.x += w.s * len;
    } else {
      spot = { x: w.x + w.s * 0.5, y: w.y + 0.5, a: 90, twin };
      Object.assign(w, { mode: 'v', cx: spot.x, end: w.y + 1.5, s: -w.s });
    }
    w.last = twin;
    return spot;
  }

  function lay(spot, item, flip) {
    let a = spot.a + (TILES[item.t][0] === item.inner ? 0 : 180) + (flip ? 180 : 0);
    if (spot.twin) a = Math.abs(Math.cos(a * Math.PI / 180)) > 0.5 ? 90 : 0;
    a = wrap(a);
    return { t: item.t, x: flip ? -spot.x : spot.x, y: flip ? -spot.y : spot.y, a: a === -180 ? 180 : a };
  }

  function snake(g, X) {
    if (g.first < 0) {
      const spot = { x: 0, y: 0, a: 0, twin: false };
      return { tiles: [], spots: [{ one: spot, two: spot }, { one: spot, two: spot }], reach: { l: -1, r: 1, t: -1, b: 1 } };
    }
    const tiles = [{ t: g.first, x: 0, y: 0, a: isDouble(g.first) ? 90 : 0 }];
    const spots = [null, null];
    for (const end of [1, 0]) {
      const x = isDouble(g.first) ? 0.5 : 1;
      const w = { mode: 'h', s: 1, x, y: 0, cx: 0, end: 0, last: x < 1 };
      for (const item of end ? g.right : g.left) tiles.push(lay(step(w, isDouble(item.t), X), item, !end));
      const turned = (s) => (end ? s : { x: -s.x, y: -s.y, a: wrap(s.a + 180), twin: s.twin });
      spots[end] = { one: turned(step({ ...w }, false, X)), two: turned(step({ ...w }, true, X)) };
    }
    const reach = { l: 0, r: 0, t: 0, b: 0 };
    for (const p of [...tiles, spots[0].one, spots[1].one]) {
      const flat = Math.abs(Math.cos(p.a * Math.PI / 180)) > 0.5;
      reach.l = Math.min(reach.l, p.x - (flat ? 1 : 0.5));
      reach.r = Math.max(reach.r, p.x + (flat ? 1 : 0.5));
      reach.t = Math.min(reach.t, p.y - (flat ? 0.5 : 1));
      reach.b = Math.max(reach.b, p.y + (flat ? 0.5 : 1));
    }
    return { tiles, spots, reach };
  }

  function widthFor(w, h, tiles, cap) {
    let best = 6;
    let top = 0;
    for (let X = 4; X <= 18; X += 0.5) {
      const mock = { first: 27, right: [], left: [] };
      for (let i = 0; i < tiles; i++) (i % 2 ? mock.right : mock.left).push({ t: i % 9 === 8 ? 0 : 1, inner: 0 });
      const { reach } = snake(mock, X);
      const s = Math.min(cap, w / (reach.r - reach.l + 0.6), h / (reach.b - reach.t + 0.6));
      if (s >= top - 0.01) {
        top = s;
        best = X;
      }
    }
    return best;
  }

  const CLIP = {
    set: { players: 2, rules: 'draw', target: 100 },
    order: [23, 1, 25, 0, 26, 20, 11, 4, 14, 10, 6, 3, 13, 12, 2, 18, 16, 8, 22, 7, 9, 24, 17, 19, 21, 5, 15, 27],
    leader: -1,
    from: 23,
    log: '5-5> + + + 0-5< 0-0< 0-6< 5-6< + + + + + + + + + 2-5< 3-5> 3-6> + + 0-2< 6-6> 0-1< 4-6> 4-5> 1-1< 1-5<'.split(' ')
  };

  window.DominoesModel = {
    ...kit, CLIP, replay, create, act, champion, nextRound, canUndo, undo, encode, decode, snake, widthFor, wrap,
    source: () => `Object.assign(jobs, (${rounds})());`
  };
})();
