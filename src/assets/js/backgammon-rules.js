(() => {
  'use strict';

  function source() {
    const OFF = 26;
    const BAR = 25;
    const START = [0, -2, 0, 0, 0, 0, 5, 0, 3, 0, 0, 0, -5, 5, 0, 0, 0, -3, 0, -5, 0, 0, 0, 0, 2, 0, 0, 0];
    const WORTH = { off: 1, passed: 1, gammon: 2, backgammon: 3 };
    const ROLLS = [];
    for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) ROLLS.push({ dice: [b, a], odds: a === b ? 1 : 2 });

    const abs = (seat, r) => (seat ? 25 - r : r);
    const rel = (seat, point) => (seat ? 25 - point : point);
    const expand = (a, b) => (a === b ? [a, a, a, a] : [a, b]);
    const without = (dice, die) => {
      const i = dice.indexOf(die);
      return dice.slice(0, i).concat(dice.slice(i + 1));
    };

    function count(at, seat, r) {
      if (r === BAR) return seat ? at[0] : at[25];
      if (r < 1) return at[OFF + seat];
      return seat ? -at[25 - r] : at[r];
    }

    function put(at, seat, r, n) {
      if (r === BAR) at[seat ? 0 : 25] += n;
      else if (r < 1) at[OFF + seat] += n;
      else if (seat) at[25 - r] -= n;
      else at[r] += n;
    }

    function deepest(at, seat) {
      for (let r = BAR; r > 0; r--) if (count(at, seat, r) > 0) return r;
      return 0;
    }

    function lands(at, seat, from, die, deep) {
      if (count(at, seat, from) < 1 || (deep === BAR && from !== BAR)) return -1;
      const to = from - die;
      if (to >= 1) return count(at, seat, to) >= -1 ? to : -1;
      if (deep > 6) return -1;
      return to === 0 || from === deep ? 0 : -1;
    }

    function apply(at, seat, from, to) {
      put(at, seat, from, -1);
      const hit = to > 0 && count(at, seat, to) === -1;
      if (hit) {
        put(at, 1 - seat, 25 - to, -1);
        put(at, 1 - seat, BAR, 1);
      }
      put(at, seat, to, 1);
      return hit;
    }

    const home = (at, seat) => at[OFF + seat] === 15;

    function singles(at, seat, dice) {
      const out = [];
      const deep = deepest(at, seat);
      dice.forEach((die, i) => {
        if (dice.indexOf(die) !== i) return;
        for (let r = deep; r > 0; r--) {
          const to = lands(at, seat, r, die, deep);
          if (to >= 0) out.push({ from: r, to, die });
          if (r === BAR) break;
        }
      });
      return out;
    }

    function row(at, seat, die, n) {
      let edge = [at];
      for (let k = 0; k < n; k++) {
        const next = new Map();
        for (const p of edge) {
          for (const s of singles(p, seat, [die])) {
            const q = p.slice();
            apply(q, seat, s.from, s.to);
            if (home(q, seat)) return n;
            next.set(q.join(), q);
          }
        }
        if (!next.size) return k;
        edge = [...next.values()];
      }
      return n;
    }

    function reach(at, seat, dice) {
      if (!dice.length || home(at, seat)) return dice.length;
      if (dice.length > 1 && dice[0] === dice[1]) return row(at, seat, dice[0], dice.length);
      let best = 0;
      for (const s of singles(at, seat, dice)) {
        if (dice.length === 1) return 1;
        const q = at.slice();
        apply(q, seat, s.from, s.to);
        best = Math.max(best, 1 + reach(q, seat, without(dice, s.die)));
        if (best === dice.length) break;
      }
      return best;
    }

    function steps(at, seat, dice) {
      const most = reach(at, seat, dice);
      if (!most || home(at, seat)) return [];
      const list = singles(at, seat, dice).filter((s) => {
        if (most === 1) return true;
        const q = at.slice();
        apply(q, seat, s.from, s.to);
        return 1 + reach(q, seat, without(dice, s.die)) === most;
      });
      if (most > 1 || dice.length !== 2 || dice[0] === dice[1]) return list;
      const high = Math.max(dice[0], dice[1]);
      const ends = list.filter((s) => {
        const q = at.slice();
        apply(q, seat, s.from, s.to);
        return home(q, seat);
      });
      if (ends.length) return ends;
      return list.some((s) => s.die === high) ? list.filter((s) => s.die === high) : list;
    }

    function plays(at, seat, dice) {
      const found = new Map();
      if (dice.length > 2) {
        const most = reach(at, seat, dice);
        let edge = new Map([[at.join(), { at, steps: [] }]]);
        for (let k = 0; k < most; k++) {
          const next = new Map();
          for (const p of edge.values()) {
            for (const s of singles(p.at, seat, [dice[0]])) {
              const q = p.at.slice();
              apply(q, seat, s.from, s.to);
              const key = q.join();
              const list = p.steps.concat([[s.from, s.to]]);
              if (home(q, seat)) found.set(key, { at: q, steps: list });
              else if (!next.has(key)) next.set(key, { at: q, steps: list });
            }
          }
          edge = next;
        }
        edge.forEach((p, key) => { if (!found.has(key)) found.set(key, p); });
        return [...found.values()];
      }
      const walk = (q, left, list) => {
        const next = steps(q, seat, left);
        if (!next.length) {
          const key = q.join();
          if (!found.has(key)) found.set(key, { at: q, steps: list });
          return;
        }
        for (const s of next) {
          const n = q.slice();
          apply(n, seat, s.from, s.to);
          walk(n, without(left, s.die), list.concat([[s.from, s.to]]));
        }
      };
      walk(at.slice(), dice, []);
      return [...found.values()];
    }

    function follow(at, seat, left, list) {
      const next = steps(at, seat, left);
      if (!list.length) return next.length ? null : [];
      const [from, to] = list[0];
      for (const s of next) {
        if (s.from !== from || s.to !== to) continue;
        const q = at.slice();
        apply(q, seat, from, to);
        const rest = follow(q, seat, without(left, s.die), list.slice(1));
        if (rest) return [s.die].concat(rest);
      }
      return null;
    }

    function pips(at, seat) {
      let n = 0;
      for (let r = 1; r <= BAR; r++) n += Math.max(0, count(at, seat, r)) * r;
      return n;
    }

    function how(at, seat) {
      const foe = 1 - seat;
      if (at[OFF + foe] > 0) return 'off';
      for (let r = 19; r <= BAR; r++) if (count(at, foe, r) > 0) return 'backgammon';
      return 'gammon';
    }

    const isDie = (v) => v === 1 || v === 2 || v === 3 || v === 4 || v === 5 || v === 6;
    const pairOf = (dice) => (Array.isArray(dice) && dice.length === 2 && isDie(dice[0]) && isDie(dice[1]) ? [dice[0], dice[1]] : null);

    function mayDouble(s, seat) {
      return s.cube && s.crawford !== 1 && s.value < 64 && (s.owner < 0 || s.owner === seat) && s.score[seat] + s.value < s.to;
    }

    function hand(s, seat) {
      s.seat = seat;
      s.roll = null;
      s.phase = mayDouble(s, seat) ? 'choose' : 'move';
      return s;
    }

    function deal(s, seat, roll) {
      const point = s.cube && Math.max(s.score[0], s.score[1]) === s.to - 1;
      s.at = START.slice();
      s.game += 1;
      s.value = 1;
      s.owner = -1;
      s.crawford = point && s.crawford === 0 ? 1 : s.crawford ? 2 : 0;
      s.seat = seat;
      s.phase = 'move';
      s.roll = roll;
      return s;
    }

    function finish(s, winner, reason) {
      const points = WORTH[reason] * s.value;
      s.score[winner] += points;
      s.last = { winner, points, how: reason };
      s.roll = null;
      s.seat = 1 - winner;
      s.phase = s.score[winner] >= s.to ? 'over' : 'open';
      return s;
    }

    const nameOf = (r) => (r === BAR ? 'bar' : r === 0 ? 'off' : String(r));
    const textOf = (list) => list.map(([from, to]) => `${nameOf(from)}/${nameOf(to)}`).join(',') || '.';
    const TURN = /^(bar|[1-9]\d?)\/(off|[1-9]\d?)(,(bar|[1-9]\d?)\/(off|[1-9]\d?)){0,3}$/;
    const parse = (text) => text.split(',').map((part) => part.split('/').map((v) => (v === 'bar' ? BAR : v === 'off' ? 0 : Number(v))));
    const WORDS = { R: 'roll', D: 'double', T: 'take', P: 'pass', O: 'open' };
    const LETTERS = { roll: 'R', double: 'D', take: 'T', pass: 'P', open: 'O' };
    const ASKS = { choose: 'RD', answer: 'TP', open: 'O' };
    const TO = [1, 3, 5, 7];

    function guess(at, seat) {
      const foe = 1 - seat;
      let v = (pips(at, foe) - pips(at, seat)) * 2 + at[OFF + seat] * 6 + count(at, foe, BAR) * 30 - count(at, seat, BAR) * 30;
      let far = 0;
      for (let r = 1; r <= BAR; r++) if (count(at, foe, r) > 0) far = r;
      for (let r = 1; r <= 24; r++) {
        const n = count(at, seat, r);
        if (n === 1 && 25 - r < far) v -= 6 + (25 - r);
        if (n > 1 && r < 13) v += r > 3 && r < 9 ? 14 : 7;
        if (n > 3) v -= (n - 3) * 4;
      }
      return v;
    }

    const rules = {
      id: 'backgammon',
      v: 1,
      oldest: 1,
      seats: [2, 2],
      away: true,
      draws: false,
      max: 2000,
      opening: 2,
      options(raw) {
        if (raw === undefined || raw === null) return { to: 3, cube: false };
        if (typeof raw !== 'object' || Array.isArray(raw)) return null;
        const to = raw.to === undefined ? 3 : raw.to;
        const cube = raw.cube === undefined ? false : raw.cube;
        return TO.includes(to) && typeof cube === 'boolean' ? { to, cube } : null;
      },
      start(ctx) {
        const { to, cube } = rules.options(ctx.options) || rules.options();
        const roll = pairOf(ctx.opening);
        const first = roll && roll[0] !== roll[1];
        const seat = first ? (roll[0] > roll[1] ? 0 : 1) : ctx.first === 1 ? 1 : 0;
        return deal({ to, cube, score: [0, 0], crawford: 0, game: 0, last: null }, seat, first ? roll : null);
      },
      turn: (s) => (s.phase === 'over' ? -1 : s.seat),
      dice: (s) => ((s.phase === 'move' && !s.roll) || s.phase === 'open' ? 2 : 0),
      read(s, text, dice) {
        if (typeof text !== 'string' || !text || text.length > 40) return null;
        const letters = ASKS[s.phase];
        if (letters) {
          if (text.length !== 1 || !letters.includes(text)) return null;
          return text === 'O' && !pairOf(dice) ? null : { kind: WORDS[text] };
        }
        if (s.phase !== 'move') return null;
        const pair = s.roll || pairOf(dice);
        if (!pair || !(text === '.' || TURN.test(text))) return null;
        const list = text === '.' ? [] : parse(text);
        if (textOf(list) !== text || !follow(s.at, s.seat, expand(pair[0], pair[1]), list)) return null;
        return { kind: 'move', steps: list };
      },
      write: (m) => (m.kind === 'move' ? textOf(m.steps) : LETTERS[m.kind]),
      play(s, m, dice) {
        const n = { ...s, at: s.at.slice(), score: s.score.slice(), roll: s.roll && s.roll.slice(), last: s.last && { ...s.last } };
        if (m.kind === 'roll') {
          n.phase = 'move';
          return n;
        }
        if (m.kind === 'double') {
          n.phase = 'answer';
          n.seat = 1 - s.seat;
          return n;
        }
        if (m.kind === 'take') {
          n.value = s.value * 2;
          n.owner = s.seat;
          n.phase = 'move';
          n.seat = 1 - s.seat;
          return n;
        }
        if (m.kind === 'pass') return finish(n, 1 - s.seat, 'passed');
        if (m.kind === 'open') {
          const [a, b] = pairOf(dice);
          return a === b ? n : deal(n, a > b ? 0 : 1, [a, b]);
        }
        for (const [from, to] of m.steps) apply(n.at, s.seat, from, to);
        return home(n.at, s.seat) ? finish(n, s.seat, how(n.at, s.seat)) : hand(n, 1 - s.seat);
      },
      skip(s) {
        const n = { ...s, at: s.at.slice(), score: s.score.slice(), roll: null, last: s.last && { ...s.last } };
        if (s.phase === 'over') return n;
        if (s.phase !== 'open') return hand(n, 1 - s.seat);
        n.seat = 1 - s.seat;
        return n;
      },
      result: (s) => (s.phase === 'over' ? { winner: s.last.winner, reason: s.last.how } : null),
      auto(s, dice) {
        if (s.phase === 'choose') return { kind: 'roll' };
        if (s.phase === 'open') return { kind: 'open' };
        if (s.phase === 'answer') return { kind: pips(s.at, s.seat) * 10 > pips(s.at, 1 - s.seat) * 13 ? 'pass' : 'take' };
        const pair = s.roll || pairOf(dice);
        let best = null;
        let top = 0;
        for (const p of plays(s.at, s.seat, expand(pair[0], pair[1]))) {
          const v = guess(p.at, s.seat);
          if (!best || v >= top) { top = v; best = p; }
        }
        return { kind: 'move', steps: best.steps };
      }
    };

    const board = { START, OFF, BAR, ROLLS, count, abs, rel, singles, steps, plays, apply, expand, without, follow, home, pips, how, mayDouble, textOf };
    return { rules, board };
  }

  const kit = source();
  window.BackgammonSource = source;
  window.BackgammonRules = kit.rules;
  window.BackgammonBoard = kit.board;
})();
