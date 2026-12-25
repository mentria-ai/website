(() => {
  'use strict';

  function brain({ board: B }) {
    const { ROLLS, START, BAR, OFF, count, pips, home, plays, expand, textOf } = B;
    const WORTH = { off: 1, gammon: 2, backgammon: 3 };
    const W = {
      pip: 1, risk: 1.37, sent: 1.18, board: 1.8,
      make: [0, 0.24, 0.91, 5.22, 3.98, 9.87, 6.75, 3.86, 3.19, 1.97, 0.91, 0.75, 0.64],
      prime: [0, 0, 0, 2.93, 7.44, 6.83, 34.31], hold: 1.56,
      anchor: 2.6, high: 3.64, back: 1.35, stack: 0.78, slot: 0.73,
      bar: 7.87, dance: 11.96, off: 0.63, trap: 0.26, spare: 1.09, lone: 3.5
    };
    const LEVELS = [
      { near: 11, slip: 0.3, deep: 0 },
      { near: 2.5, slip: 0.05, deep: 0 },
      { near: 0, slip: 0, deep: 7 }
    ];
    const OPENINGS = {
      21: [[13, 11], [6, 5]], 31: [[8, 5], [6, 5]], 32: [[24, 21], [13, 11]], 41: [[24, 23], [13, 9]], 42: [[8, 4], [6, 4]],
      43: [[13, 9], [13, 10]], 51: [[13, 8], [24, 23]], 52: [[13, 8], [13, 11]], 53: [[8, 3], [6, 3]], 54: [[24, 20], [13, 8]],
      61: [[13, 7], [8, 7]], 62: [[24, 18], [13, 11]], 63: [[24, 18], [13, 10]], 64: [[8, 2], [6, 2]], 65: [[24, 18], [18, 13]]
    };
    const opening = (at, left) => (left.length === 2 && at.join() === START.join() ? OPENINGS[Math.max(left[0], left[1]) * 10 + Math.min(left[0], left[1])] : null);

    function deepest(at, seat) {
      for (let r = BAR; r > 0; r--) if (count(at, seat, r) > 0) return r;
      return 0;
    }
    const contact = (at) => deepest(at, 0) + deepest(at, 1) > BAR;

    function race(at, seat) {
      const c = [0, 1, 2, 3, 4, 5, 6].map((r) => Math.max(0, count(at, seat, r || 1)));
      let left = 0;
      for (let r = 1; r <= BAR; r++) left += Math.max(0, count(at, seat, r));
      let n = pips(at, seat) + Math.max(0, c[1] - 1) * 2 + Math.max(0, c[2] - 1) + Math.max(0, c[3] - 3);
      if (left > 6) for (const r of [4, 5, 6]) if (!c[r]) n += 1;
      return n + left * 0.9;
    }

    function shots(at, seat, closed) {
      const foe = 1 - seat;
      const blots = [];
      for (let r = 1; r <= 24; r++) if (count(at, seat, r) === 1) blots.push(r);
      if (!blots.length) return 0;
      const stuck = Math.max(0, count(at, foe, BAR));
      const cost = (r) => (25 - r) * W.sent + closed * W.board + 3;
      const has = (x) => x <= 25 && x > 0 && count(at, foe, x) > 0 && (x === 25 || !stuck);
      const free = (x) => x > 0 && x < 25 && count(at, foe, x) >= -1;
      let sum = 0;
      for (const { dice: [a, b], odds } of ROLLS) {
        let worst = 0;
        for (const r of blots) {
          const spot = 25 - r;
          let hit = false;
          if (a === b) {
            for (let n = 1; n <= 4 && !hit; n++) {
              if (n > 1 && !free(spot + a * (n - 1))) break;
              if (stuck && spot + a * n !== 25) hit = free(25 - a) && n + stuck <= 4 && count(at, foe, spot + a * n) > 0;
              else if (has(spot + a * n)) hit = stuck <= 1 || n + stuck - 1 <= 4;
            }
          } else if (!stuck) hit = has(spot + a) || has(spot + b) || (has(spot + a + b) && (free(spot + a) || free(spot + b)));
          else if (stuck === 1) {
            for (const [x, y] of [[a, b], [b, a]]) {
              if (!free(25 - x)) continue;
              if (25 - x === spot || spot + y === 25 - x || (spot + y < 25 && count(at, foe, spot + y) > 0)) hit = true;
            }
          } else hit = 25 - a === spot || 25 - b === spot;
          if (hit) worst = Math.max(worst, cost(r));
        }
        sum += worst * odds;
      }
      return sum / 36;
    }

    function shape(at, seat) {
      const foe = 1 - seat;
      let s = 0;
      let closed = 0;
      let run = 0;
      let best = 0;
      let end = 0;
      for (let r = 1; r <= 24; r++) {
        const c = count(at, seat, r);
        if (c > 1) {
          if (r <= 12) s += W.make[r];
          if (r <= 6) closed++;
          run++;
          if (run > best) { best = run; end = r; }
          if (c > 3) s -= Math.pow(c - 3, 1.4) * W.stack * (r < 7 ? 1.15 : 1);
          if (c === 3 && r > 3 && r < 12) s += W.spare;
        } else {
          run = 0;
          if (c === 1 && r < 12 && r > 3) s += W.slot;
        }
        if (r < 19) continue;
        if (c > 1) s += W.anchor + (r <= 22 ? W.high : 0);
        else if (c === 1) s -= W.back * 0.5;
        if (c > 2) s -= (c - 2) * W.back;
        if (c > 0) {
          let wall = 0;
          for (let k = 1; k <= 6; k++) if (count(at, seat, r - k) < -1) wall++;
          s -= Math.min(3, c) * wall * wall * W.trap * (r === 24 ? 1.15 : 1);
          if (c > 1 && r > 22) s -= W.lone;
        }
      }
      const bar = Math.max(0, count(at, foe, BAR));
      let caught = bar;
      for (let r = 1; r < end - best + 1; r++) caught += Math.max(0, -count(at, seat, r));
      if (best > 2) s += W.prime[Math.min(6, best)] * (0.4 + W.hold * Math.min(2, caught) * 0.5);
      if (bar) s += bar * W.bar + W.dance * Math.pow(closed / 6, 2);
      return { s: s + at[OFF + seat] * W.off, closed };
    }

    function worth(at, seat) {
      const foe = 1 - seat;
      if (home(at, seat)) return 200 + 60 * WORTH[B.how(at, seat)];
      if (home(at, foe)) return -200 - 60 * WORTH[B.how(at, foe)];
      if (!contact(at)) return (race(at, foe) - race(at, seat) - 4) * 1.35;
      const me = shape(at, seat);
      const it = shape(at, foe);
      const lead = pips(at, foe) - pips(at, seat) - 4;
      return lead * W.pip + me.s - it.s - shots(at, seat, it.closed) * W.risk + shots(at, foe, me.closed) * W.risk * 0.42;
    }

    function best(at, seat, dice) {
      let pick = null;
      let top = -Infinity;
      for (const p of plays(at, seat, dice)) {
        const v = worth(p.at, seat);
        if (v > top) { top = v; pick = p; }
      }
      return { pick, v: top };
    }

    function reply(at, seat) {
      let sum = 0;
      for (const { dice: [a, b], odds } of ROLLS) sum += best(at, seat, expand(a, b)).v * odds;
      return sum / 36;
    }

    function finish(at, seat, left, level, rnd = Math.random) {
      const known = LEVELS[level].deep ? opening(at, left) : null;
      if (known) return known.map((step) => step.slice());
      const list = plays(at, seat, left).map((p) => ({ ...p, v: worth(p.at, seat) })).sort((a, b) => b.v - a.v);
      const { near, slip, deep } = LEVELS[level];
      if (list.length < 2) return list[0].steps;
      if (rnd() < slip) return list[Math.floor(rnd() * Math.min(list.length, 8))].steps;
      if (near) {
        for (const p of list) p.v += (rnd() - 0.5) * near;
        return list.sort((a, b) => b.v - a.v)[0].steps;
      }
      if (!contact(at)) return list[0].steps;
      const few = list.slice(0, deep).filter((p) => p.v > list[0].v - 14);
      if (few.length < 2) return few[0].steps;
      for (const p of few) p.v = -reply(p.at, 1 - seat);
      return few.sort((a, b) => b.v - a.v)[0].steps;
    }

    const move = (s, dice, level, rnd) => textOf(finish(s.at, s.seat, expand(...(s.roll || dice)), level, rnd));

    function outlook(s, seat, games = 90, rnd = Math.random) {
      let points = 0;
      let wins = 0;
      const die = () => 1 + Math.floor(rnd() * 6);
      for (let i = 0; i < games; i++) {
        let { at } = s;
        let who = seat;
        for (let n = 0; n < 400; n++) {
          at = best(at, who, expand(die(), die())).pick.at;
          if (home(at, who)) {
            const p = WORTH[B.how(at, who)];
            points += who === seat ? p : -p;
            wins += who === seat ? 1 : 0;
            break;
          }
          who = 1 - who;
        }
      }
      return { win: wins / games, points: points / games };
    }

    function doubles(s, rnd) {
      if (outlook(s, s.seat, 24, rnd).win < 0.6) return false;
      const { win } = outlook(s, s.seat, 90, rnd);
      return win > 0.7 && win < 0.92;
    }

    const takes = (s, rnd) => outlook(s, 1 - s.seat, 90, rnd).points < 0.5;

    return { LEVELS, worth, move, finish, outlook, doubles, takes };
  }

  window.BackgammonBot = {
    ...brain({ board: window.BackgammonBoard }),
    source: () => `Object.assign(jobs, (${brain})((${window.BackgammonSource})()));`
  };
})();
