(() => {
  'use strict';

  function source() {
    const seat = (s, side) => (side > 0 ? s.first : 1 - s.first);
    const turn = (s) => (s.end ? -1 : seat(s, s.side));
    const result = (s) => (s.end ? { winner: s.won ? seat(s, s.won) : null, reason: s.end } : null);
    const starter = (ctx) => (ctx.first === 1 ? 1 : 0);
    const plainObject = (raw) => typeof raw === 'object' && !Array.isArray(raw);
    const noOptions = (raw) => (raw === undefined || raw === null || plainObject(raw) ? {} : null);
    const tally = (s) => {
      const n = { 1: 0, '-1': 0 };
      for (const v of s.b) if (v) n[v > 0 ? 1 : -1]++;
      return n;
    };

    function best(kit, s, depth, more) {
      const search = (at, left, extra, low, high) => {
        if (at.end) return at.won ? (at.won === at.side ? 1 : -1) * (1000000 + left) : 0;
        const list = kit.board.moves(at);
        const on = left > 0 || (extra > 0 && kit.loud(list));
        if (!on) return kit.worth(at);
        let top = -Infinity;
        for (const m of list) {
          const next = kit.play(at, m);
          const v = next.side === at.side && !next.end ? search(next, left - 1, left > 0 ? extra : extra - 1, low, high) : -search(next, left - 1, left > 0 ? extra : extra - 1, -high, -low);
          if (v > top) top = v;
          if (v > low) low = v;
          if (low >= high) break;
        }
        return top;
      };
      let pick = null;
      let top = -Infinity;
      for (const m of kit.board.moves(s).sort(kit.order)) {
        const next = kit.play(s, m);
        const same = next.side === s.side && !next.end;
        const v = same ? search(next, depth - 1, more, top, Infinity) : -search(next, depth - 1, more, -Infinity, -top);
        if (v > top) { top = v; pick = m; }
      }
      return pick;
    }

    const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    const ALL = [0, 1, 2, 3];
    const rowOf = (i) => i >> 2;
    const colOf = (i) => (i & 3) * 2 + (rowOf(i) % 2 ? 0 : 1);
    const dark = (r, c) => (r < 0 || c < 0 || r > 7 || c > 7 ? -1 : (r << 2) + (c >> 1));
    const NEXT = Array.from({ length: 32 }, (_, i) => DIRS.map(([dr, dc]) => dark(rowOf(i) + dr, colOf(i) + dc)));
    const lastRow = (i, side) => rowOf(i) === (side > 0 ? 0 : 7);
    const ahead = (side) => (side > 0 ? [0, 1] : [2, 3]);

    function takes(b, side, from, intl, out) {
      const piece = b[from];
      const king = piece === 2 || piece === -2;
      const fly = king && intl;
      const dirs = king || intl ? ALL : ahead(side);
      const path = [];
      const caps = [];
      b[from] = 0;
      const walk = (at) => {
        let more = false;
        for (const d of dirs) {
          let hit = NEXT[at][d];
          if (fly) while (hit >= 0 && b[hit] === 0) hit = NEXT[hit][d];
          if (hit < 0 || b[hit] * side >= 0 || caps.includes(hit)) continue;
          let land = NEXT[hit][d];
          while (land >= 0 && b[land] === 0) {
            more = true;
            path.push(land);
            caps.push(hit);
            const crown = !king && lastRow(land, side);
            if ((crown && !intl) || !walk(land)) out.push({ from, path: path.slice(), caps: caps.slice(), crown });
            path.pop();
            caps.pop();
            if (!fly) break;
            land = NEXT[land][d];
          }
        }
        return more;
      };
      walk(from);
      b[from] = piece;
    }

    function slides(b, side, from, intl, out) {
      const king = b[from] === 2 || b[from] === -2;
      for (const d of king ? ALL : ahead(side)) {
        let to = NEXT[from][d];
        while (to >= 0 && b[to] === 0) {
          out.push({ from, path: [to], caps: [], crown: !king && lastRow(to, side) });
          if (!king || !intl) break;
          to = NEXT[to][d];
        }
      }
    }

    function draughts(b, side, intl) {
      let out = [];
      for (let i = 0; i < 32; i++) if (b[i] * side > 0) takes(b, side, i, intl, out);
      if (out.length) {
        if (!intl) return out;
        let most = 0;
        for (const m of out) most = Math.max(most, m.caps.length);
        return out.filter((m) => m.caps.length === most);
      }
      out = [];
      for (let i = 0; i < 32; i++) if (b[i] * side > 0) slides(b, side, i, intl, out);
      return out;
    }

    const checkersBoard = {
      cols: 8,
      rows: 8,
      list: draughts,
      key: (b, side) => placeKey(b, side),
      moves: (s) => (s.end ? [] : draughts(s.b.slice(), s.side, s.intl)),
      cell: (i) => ({ x: colOf(i), y: rowOf(i) }),
      index: (x, y) => ((x + y) % 2 ? dark(y, x) : -1),
      number: (i) => 32 - i,
      count: tally
    };

    const placeKey = (b, side) => b.map((v) => 'KM.mk'[v + 2]).join('') + (side > 0 ? '+' : '-');

    const checkers = {
      id: 'checkers',
      v: 1,
      oldest: 1,
      seats: [2, 2],
      away: true,
      draws: true,
      max: 1000,
      options(raw) {
        if (raw === undefined || raw === null) return { rules: 'classic' };
        if (!plainObject(raw)) return null;
        const rules = raw.rules === undefined ? 'classic' : raw.rules;
        return rules === 'classic' || rules === 'international' ? { rules } : null;
      },
      start(ctx) {
        const b = new Array(32).fill(0);
        for (let i = 0; i < 12; i++) { b[i] = -1; b[31 - i] = 1; }
        const rules = ctx.options && ctx.options.rules;
        return { b, side: 1, first: starter(ctx), intl: rules === 'international', seen: [placeKey(b, 1)], end: '', won: 0 };
      },
      turn,
      dice: () => 0,
      read(s, text) {
        if (typeof text !== 'string' || text.length > 40 || !/^[1-9]\d?(-[1-9]\d?|(x[1-9]\d?)+)$/.test(text)) return null;
        return checkersBoard.moves(s).find((m) => checkers.write(m) === text) || null;
      },
      write: (m) => [m.from].concat(m.path).map((i) => 32 - i).join(m.caps.length ? 'x' : '-'),
      play(s, m) {
        const b = s.b.slice();
        const piece = b[m.from];
        b[m.from] = 0;
        for (const c of m.caps) b[c] = 0;
        b[m.path[m.path.length - 1]] = m.crown ? s.side * 2 : piece;
        const side = -s.side;
        const key = placeKey(b, side);
        const fresh = m.caps.length > 0 || piece === 1 || piece === -1;
        const seen = (fresh ? [] : s.seen).concat(key);
        let end = '';
        let won = 0;
        if (!draughts(b, side, s.intl).length) {
          end = b.some((v) => v * side > 0) ? 'blocked' : 'taken';
          won = -side;
        } else if (seen.length > 80) end = 'quiet';
        else if (seen.filter((k) => k === key).length > 2) end = 'repeat';
        return { b, side, first: s.first, intl: s.intl, seen, end, won };
      },
      result,
      auto: (s) => (s.end ? null : best({
        board: checkersBoard,
        play: checkers.play,
        loud: (list) => list[0].caps.length > 0,
        order: (p, q) => {
          const a = [p.from].concat(p.path);
          const b = [q.from].concat(q.path);
          for (let k = 0; k < a.length && k < b.length; k++) if (a[k] !== b[k]) return b[k] - a[k];
          return a.length - b.length;
        },
        worth(at) {
          let n = 0;
          const king = at.intl ? 300 : 150;
          for (let i = 0; i < 32; i++) {
            const v = at.b[i];
            if (v === 1) n += 100 + (7 - rowOf(i)) * 3;
            else if (v === -1) n -= 100 + rowOf(i) * 3;
            else if (v) n += v > 0 ? king : -king;
          }
          return n * at.side;
        }
      }, s, 3, 6))
    };

    const EIGHT = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
    const RAYS = Array.from({ length: 64 }, (_, i) => EIGHT.map(([dr, dc]) => {
      const ray = [];
      for (let r = (i >> 3) + dr, c = (i & 7) + dc; r >= 0 && c >= 0 && r < 8 && c < 8; r += dr, c += dc) ray.push(r * 8 + c);
      return ray;
    }).filter((ray) => ray.length > 1));

    function reach(b, side, ray) {
      let n = 0;
      while (n < ray.length && b[ray[n]] === -side) n++;
      return n && n < ray.length && b[ray[n]] === side ? n : 0;
    }
    const opens = (b, side, at) => !b[at] && RAYS[at].some((ray) => reach(b, side, ray) > 0);
    function places(b, side) {
      const out = [];
      for (let i = 0; i < 64; i++) if (opens(b, side, i)) out.push({ at: i });
      return out;
    }

    const SPOT = [120, -26, 16, 8, -26, -52, -4, -3, 16, -4, 6, 2, 8, -3, 2, 1];
    const spotOf = (i) => SPOT[Math.min(i >> 3, 7 - (i >> 3)) * 4 + Math.min(i & 7, 7 - (i & 7))];

    const reversiBoard = {
      cols: 8,
      rows: 8,
      rays: RAYS,
      spot: spotOf,
      moves: (s) => (s.end ? [] : places(s.b, s.side)),
      flips(s, at) {
        const out = [];
        for (const ray of RAYS[at]) {
          const n = reach(s.b, s.side, ray);
          for (let k = 0; k < n; k++) out.push({ at: ray[k], step: k + 1, dx: Math.sign((ray[0] & 7) - (at & 7)), dy: Math.sign((ray[0] >> 3) - (at >> 3)) });
        }
        return out;
      },
      cell: (i) => ({ x: i & 7, y: i >> 3 }),
      index: (x, y) => y * 8 + x,
      count: tally
    };

    const reversi = {
      id: 'reversi',
      v: 1,
      oldest: 1,
      seats: [2, 2],
      away: true,
      draws: false,
      max: 80,
      options: noOptions,
      start(ctx) {
        const b = new Array(64).fill(0);
        b[27] = -1;
        b[36] = -1;
        b[28] = 1;
        b[35] = 1;
        return { b, side: 1, first: starter(ctx), end: '', won: 0 };
      },
      turn,
      dice: () => 0,
      read(s, text) {
        if (s.end || typeof text !== 'string' || text.length !== 2 || !/^[a-h][1-8]$/.test(text)) return null;
        const at = (text.charCodeAt(1) - 49) * 8 + text.charCodeAt(0) - 97;
        return opens(s.b, s.side, at) ? { at } : null;
      },
      write: (m) => 'abcdefgh'[m.at & 7] + ((m.at >> 3) + 1),
      play(s, m) {
        const b = s.b.slice();
        b[m.at] = s.side;
        for (const f of reversiBoard.flips(s, m.at)) b[f.at] = s.side;
        const can = (side) => b.some((v, i) => !v && opens(b, side, i));
        const side = can(-s.side) ? -s.side : s.side;
        if (side !== s.side || can(s.side)) return { b, side, first: s.first, end: '', won: 0 };
        const n = tally({ b });
        return { b, side: -s.side, first: s.first, end: b.includes(0) ? 'stuck' : 'full', won: Math.sign(n[1] - n[-1]) };
      },
      result,
      auto: (s) => (s.end ? null : best({
        board: reversiBoard,
        play: reversi.play,
        loud: () => false,
        order: (p, q) => p.at - q.at,
        worth(at) {
          let n = 0;
          for (let i = 0; i < 64; i++) if (at.b[i]) n += at.b[i] * spotOf(i);
          return n * at.side + (places(at.b, at.side).length - places(at.b, -at.side).length) * 11;
        }
      }, s, 2, 0))
    };

    const FOURS = [];
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 7; c++) {
        for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
          const er = r + dr * 3;
          const ec = c + dc * 3;
          if (er < 6 && ec < 7 && ec >= 0) FOURS.push([0, 1, 2, 3].map((k) => (r + dr * k) * 7 + c + dc * k));
        }
      }
    }
    const wonBy = (b, l) => (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]] && b[l[0]] === b[l[3]] ? b[l[0]] : 0);
    const landing = (b, col) => {
      for (let r = 5; r >= 0; r--) if (!b[r * 7 + col]) return r * 7 + col;
      return -1;
    };

    const fourBoard = {
      cols: 7,
      rows: 6,
      fours: FOURS,
      moves: (s) => (s.end ? [] : [0, 1, 2, 3, 4, 5, 6].filter((col) => !s.b[col]).map((col) => ({ col }))),
      drop: (s, col) => landing(s.b, col),
      line(s) {
        const won = FOURS.filter((l) => wonBy(s.b, l));
        return won.length ? [...new Set(won.flat())].sort((a, c) => a - c) : null;
      },
      cell: (i) => ({ x: i % 7, y: Math.floor(i / 7) }),
      index: (x, y) => y * 7 + x,
      count: tally
    };

    const four = {
      id: 'four-in-a-row',
      v: 1,
      oldest: 1,
      seats: [2, 2],
      away: true,
      draws: false,
      max: 60,
      options: noOptions,
      start: (ctx) => ({ b: new Array(42).fill(0), side: 1, first: starter(ctx), end: '', won: 0 }),
      turn,
      dice: () => 0,
      read(s, text) {
        if (s.end || typeof text !== 'string' || !/^[1-7]$/.test(text) || text.length !== 1) return null;
        const col = text.charCodeAt(0) - 49;
        return s.b[col] ? null : { col };
      },
      write: (m) => String(m.col + 1),
      play(s, m) {
        const b = s.b.slice();
        b[landing(b, m.col)] = s.side;
        const won = FOURS.some((l) => wonBy(b, l)) ? s.side : 0;
        return { b, side: -s.side, first: s.first, end: won ? 'four' : b.includes(0) ? '' : 'full', won };
      },
      result,
      auto: (s) => (s.end ? null : best({
        board: fourBoard,
        play: four.play,
        loud: () => false,
        order: (p, q) => p.col - q.col,
        worth(at) {
          let n = 0;
          for (const l of FOURS) {
            let one = 0;
            let two = 0;
            for (const i of l) if (at.b[i] > 0) one++; else if (at.b[i] < 0) two++;
            if (one && !two) n += one * one * one;
            else if (two && !one) n -= two * two * two;
          }
          return n * at.side;
        }
      }, s, 4, 0))
    };

    return {
      rules: { checkers, reversi, 'four-in-a-row': four },
      boards: { checkers: checkersBoard, reversi: reversiBoard, 'four-in-a-row': fourBoard }
    };
  }

  const kit = source();
  window.ClassicsSource = source;
  window.ClassicsRules = kit.rules;
  window.ClassicsBoards = kit.boards;
})();
