(() => {
  'use strict';

  function brain(kit) {
    const RAYS = kit.boards.reversi.rays;
    const FOURS = kit.boards['four-in-a-row'].fours;
    const four = kit.boards['four-in-a-row'];
    const rowOf = (i) => kit.boards.checkers.cell(i).y;
    const colOf = (i) => kit.boards.checkers.cell(i).x;
    const WIN = 100000;
    const now = () => (typeof performance === 'undefined' ? Date.now() : performance.now());
    const STOP = { stop: true };

    function seeded(seed) {
      let a = seed;
      return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return (t ^ (t >>> 14)) | 0;
      };
    }

    class Memo {
      constructor(bits) {
        const n = 1 << bits;
        this.mask = n - 1;
        this.tag = new Int32Array(n);
        this.score = new Int32Array(n);
        this.depth = new Int8Array(n).fill(-1);
        this.flag = new Int8Array(n);
        this.move = new Int32Array(n);
      }
      slot(a, b) {
        const i = a & this.mask;
        return this.depth[i] >= 0 && this.tag[i] === b ? i : -1;
      }
      put(a, b, depth, score, flag, move) {
        const i = a & this.mask;
        this.tag[i] = b;
        this.depth[i] = Math.max(0, Math.min(120, depth));
        this.score[i] = score;
        this.flag[i] = flag;
        this.move[i] = move;
      }
    }

    function table(count, kinds, seed) {
      const r = seeded(seed);
      return Int32Array.from({ length: count * kinds }, r);
    }

    class Search {
      constructor(limit) {
        this.nodes = 0;
        this.end = now() + limit;
        this.done = 0;
      }
      tick() {
        if ((++this.nodes & 1023) === 0 && this.done && now() > this.end) throw STOP;
      }
    }

    function deepen(s, list, cfg, probe) {
      const started = now();
      let order = list.map((m, i) => ({ m, i, score: 0 }));
      let kept = order;
      let reached = 0;
      for (let depth = cfg.from || 1; depth <= cfg.depth; depth++) {
        let best = -Infinity;
        const round = [];
        try {
          for (const o of order) {
            const score = probe(o.m, depth, best - cfg.loose * 2 - 1);
            round.push({ m: o.m, i: o.i, score });
            if (score > best) best = score;
          }
        } catch (e) {
          if (e !== STOP) throw e;
          if (round.length > 1 && round[0].score > -WIN / 2) {
            const top = round.reduce((a, b) => (b.score > a.score ? b : a));
            kept = [top].concat(kept.filter((o) => o.i !== top.i));
          }
          break;
        }
        round.sort((a, b) => b.score - a.score);
        order = round;
        kept = round;
        reached = depth;
        s.done = depth;
        if (list.length === 1 && depth >= Math.min(cfg.depth, 6)) break;
        if (Math.abs(best) > WIN / 2 && depth >= 2) break;
        if (now() - started > (s.end - started) * 0.6) break;
      }
      return { kept, reached };
    }

    function choose(kept, cfg, rnd) {
      const top = kept[0].score;
      if (Math.abs(top) > WIN / 2 && !cfg.miss) return kept[0];
      if (cfg.wild && rnd() < cfg.wild) return kept[Math.floor(rnd() * kept.length)];
      if (!cfg.loose) return kept[0];
      let best = null;
      let mark = -Infinity;
      for (const o of kept) {
        const v = o.score + (rnd() - 0.5) * 2 * cfg.loose;
        if (o.score >= top - cfg.loose * 2 && v > mark) { mark = v; best = o; }
      }
      return best || kept[0];
    }

    const same = (m) => `${m.from}-${m.to}-${m.caps.slice().sort((a, c) => a - c).join('.')}`;
    function draughtsMoves(b, side, intl) {
      const list = kit.boards.checkers.list(b, side, intl);
      for (const m of list) m.to = m.path[m.path.length - 1];
      if (list.length < 2 || list[0].caps.length < 2) return list;
      const met = new Set();
      return list.filter((m) => {
        const k = same(m);
        if (met.has(k)) return false;
        met.add(k);
        return true;
      });
    }

    const DRAUGHTS = [
      { depth: 1, ms: 200, loose: 60, wild: 0.18, miss: true },
      { depth: 2, ms: 400, loose: 50, wild: 0.16 },
      { depth: 2, ms: 700, loose: 25, wild: 0.05 },
      { depth: 40, ms: 1100, loose: 1 },
      { depth: 6, ms: 700, loose: 3 }
    ];

    function drafter(pos, cfg, rnd) {
      const b = Int8Array.from(pos.b);
      const intl = pos.intl;
      const Z = table(32, 5, 77);
      const memo = new Memo(17);
      const s = new Search(cfg.ms);
      const seen = new Set(pos.seen);
      const hist = new Int32Array(1024);
      const tag = (m) => m.from * 32 + m.to;
      const CENTRE = Int8Array.from({ length: 32 }, (_, i) => 6 - Math.round(Math.abs(rowOf(i) - 3.5) + Math.abs(colOf(i) - 3.5)));
      const kingWorth = intl ? 290 : 145;
      let ha = 0;
      let hb = 0;
      const mix = (i, v) => { ha ^= Z[i * 5 + v + 2]; hb ^= Math.imul(Z[i * 5 + v + 2], 0x9e3779b1); };
      for (let i = 0; i < 32; i++) if (b[i]) mix(i, b[i]);

      function worth(side) {
        let score = 0;
        let mine = 0;
        let theirs = 0;
        let kings = 0;
        let near = 0;
        for (let i = 0; i < 32; i++) {
          const v = b[i];
          if (!v) continue;
          const own = v * side > 0;
          const way = own ? 1 : -1;
          if (v === 1 || v === -1) {
            const r = v > 0 ? 7 - (i >> 2) : i >> 2;
            let w = 100 + r * 2 + (r >= 5 ? (r - 4) * 5 : 0) + CENTRE[i];
            if (r === 0) w += (i & 1) === (v > 0 ? 1 : 0) ? 9 : 5;
            score += way * w;
          } else {
            score += way * (kingWorth + CENTRE[i] * 3);
            kings += way;
          }
          if (own) mine++; else theirs++;
        }
        if (mine !== theirs) {
          const lead = Math.sign(mine - theirs);
          score += lead * (24 - mine - theirs) * 3;
          const strong = lead > 0 ? side : -side;
          for (let i = 0; i < 32; i++) {
            if (b[i] * strong !== 2) continue;
            for (let j = 0; j < 32; j++) if (b[j] * strong < 0) near += Math.max(Math.abs((i >> 2) - (j >> 2)), Math.abs(colOf(i) - colOf(j)));
          }
          score -= lead * near;
        }
        return score + kings * 4;
      }

      function make(m, side) {
        const piece = b[m.from];
        mix(m.from, piece);
        b[m.from] = 0;
        const lost = [];
        for (const c of m.caps) { lost.push(b[c]); mix(c, b[c]); b[c] = 0; }
        b[m.to] = m.crown ? side * 2 : piece;
        mix(m.to, b[m.to]);
        return { piece, lost };
      }
      function undo(m, u) {
        mix(m.to, b[m.to]);
        b[m.to] = 0;
        m.caps.forEach((c, k) => { b[c] = u.lost[k]; mix(c, b[c]); });
        b[m.from] = u.piece;
        mix(m.from, u.piece);
      }

      function search(side, depth, alpha, beta, ply) {
        s.tick();
        const list = draughtsMoves(b, side, intl);
        if (!list.length) return -WIN + ply;
        if (depth <= 0 && !list[0].caps.length) return worth(side);
        if (ply > 60) return worth(side);
        const ka = side > 0 ? ha : ~ha;
        const slot = memo.slot(ka, hb);
        let first = -1;
        if (slot >= 0) {
          first = memo.move[slot];
          if (memo.depth[slot] >= depth && depth > 0) {
            const v = memo.score[slot];
            const f = memo.flag[slot];
            if (Math.abs(v) < WIN / 2 && (f === 0 || (f === 1 && v >= beta) || (f === 2 && v <= alpha))) return v;
          }
        }
        if (list.length > 1 && depth > 1) {
          for (const m of list) m.rank = tag(m) === first ? 1e9 : hist[tag(m)] + m.caps.length * 1e6;
          list.sort((p, q) => q.rank - p.rank);
        }
        const next = list.length === 1 && ply < 30 ? depth : depth - 1;
        let best = -Infinity;
        let pick = 0;
        let low = alpha;
        for (const m of list) {
          const u = make(m, side);
          const v = -search(-side, next, -beta, -low, ply + 1);
          undo(m, u);
          if (v > best) { best = v; pick = tag(m); }
          if (v > low) low = v;
          if (low >= beta) {
            if (!m.caps.length && depth > 0) hist[tag(m)] += depth * depth;
            break;
          }
        }
        memo.put(ka, hb, depth, best, best >= beta ? 1 : best <= alpha ? 2 : 0, pick);
        return best;
      }

      const list = draughtsMoves(b, pos.side, intl);
      const { kept, reached } = deepen(s, list, cfg, (m, depth, floor) => {
        const u = make(m, pos.side);
        let v = -search(-pos.side, depth - 1, -Infinity, -floor, 1);
        if (seen.has(kit.boards.checkers.key(Array.from(b), -pos.side)) && Math.abs(v) < WIN / 2) v = v > 0 ? v >> 1 : v + 40;
        undo(m, u);
        return v;
      });
      const got = choose(kept, cfg, rnd);
      return { move: got.m, score: got.score, depth: reached, nodes: s.nodes, scale: 260 };
    }

    const FLIP = [
      { depth: 1, ms: 200, loose: 90, wild: 0.12, miss: true, finish: 0 },
      { depth: 1, ms: 400, loose: 50, wild: 0.05, finish: 4 },
      { depth: 2, ms: 800, loose: 60, wild: 0.04, finish: 6 },
      { depth: 30, ms: 1200, loose: 1, finish: 14 },
      { depth: 4, ms: 800, loose: 4, finish: 9 }
    ];

    const SPOT = (() => {
      const quarter = [
        [120, -26, 16, 8],
        [-26, -52, -4, -3],
        [16, -4, 6, 2],
        [8, -3, 2, 1]
      ];
      return Int16Array.from({ length: 64 }, (_, i) => {
        const r = i >> 3;
        const c = i & 7;
        return quarter[Math.min(r, 7 - r)][Math.min(c, 7 - c)];
      });
    })();
    const NEAR = Array.from({ length: 64 }, (_, i) => {
      const out = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const r = (i >> 3) + dr;
        const c = (i & 7) + dc;
        if ((dr || dc) && r >= 0 && c >= 0 && r < 8 && c < 8) out.push(r * 8 + c);
      }
      return out;
    });
    const CORNERS = [[0, 1, 8, 9], [7, 6, 15, 14], [56, 57, 48, 49], [63, 62, 55, 54]];
    const VISIT = Array.from({ length: 64 }, (_, i) => i).sort((a, b) => SPOT[b] - SPOT[a]);

    function flipper(pos, cfg, rnd) {
      const b = Int8Array.from(pos.b);
      const Z = table(64, 3, 991);
      const memo = new Memo(17);
      const s = new Search(cfg.ms);
      let ha = 0;
      let hb = 0;
      const mix = (i, v) => { ha ^= Z[i * 3 + v + 1]; hb ^= Math.imul(Z[i * 3 + v + 1], 0x9e3779b1); };
      for (let i = 0; i < 64; i++) if (b[i]) mix(i, b[i]);
      const trail = new Int16Array(64 * 20);
      let top = 0;

      function gather(side, at, take) {
        if (b[at]) return 0;
        let n = 0;
        const rays = RAYS[at];
        for (let k = 0; k < rays.length; k++) {
          const ray = rays[k];
          let j = 0;
          while (j < ray.length && b[ray[j]] === -side) j++;
          if (!j || j === ray.length || b[ray[j]] !== side) continue;
          n += j;
          if (!take) return n;
          for (let q = 0; q < j; q++) trail[top + n - j + q] = ray[q];
        }
        return n;
      }
      function make(side, at, n) {
        b[at] = side;
        mix(at, side);
        for (let k = 0; k < n; k++) {
          const t = trail[top + k];
          mix(t, -side);
          b[t] = side;
          mix(t, side);
        }
        top += n;
      }
      function undo(side, at, n) {
        top -= n;
        for (let k = 0; k < n; k++) {
          const t = trail[top + k];
          mix(t, side);
          b[t] = -side;
          mix(t, -side);
        }
        mix(at, side);
        b[at] = 0;
      }

      function worth(side) {
        let place = 0;
        let mine = 0;
        let theirs = 0;
        let mob = 0;
        let edge = 0;
        let empty = 0;
        for (let i = 0; i < 64; i++) {
          const v = b[i];
          if (!v) {
            empty++;
            if (gather(side, i, false)) mob++;
            if (gather(-side, i, false)) mob--;
            continue;
          }
          const own = v === side;
          if (own) mine++; else theirs++;
          place += own ? SPOT[i] : -SPOT[i];
          for (let k = 0; k < NEAR[i].length; k++) if (!b[NEAR[i][k]]) { edge += own ? 1 : -1; break; }
        }
        for (const [corner, x, y, d] of CORNERS) {
          if (!b[corner]) continue;
          for (const q of [x, y, d]) if (b[q]) place += (b[q] === side ? -1 : 1) * (SPOT[q] - 6);
        }
        if (!mine) return -WIN / 2;
        const late = empty < 14 ? (mine - theirs) * (14 - empty) * 0.6 : 0;
        return Math.round(place + mob * 11 - edge * 5 + late);
      }

      function tally(side) {
        let n = 0;
        for (let i = 0; i < 64; i++) n += b[i];
        n *= side;
        return n ? Math.sign(n) * (WIN / 2 + Math.abs(n) * 100) : 0;
      }

      function search(side, depth, alpha, beta, ply, passed, exact) {
        s.tick();
        if (depth <= 0) return exact ? tally(side) : worth(side);
        const ka = side > 0 ? ha : ~ha;
        const slot = memo.slot(ka, hb);
        let first = -1;
        if (slot >= 0) {
          first = memo.move[slot];
          if (memo.depth[slot] >= depth) {
            const v = memo.score[slot];
            const f = memo.flag[slot];
            if (f === 0 || (f === 1 && v >= beta) || (f === 2 && v <= alpha)) return v;
          }
        }
        let best = -Infinity;
        let pick = -1;
        let low = alpha;
        for (let k = -1; k < 64; k++) {
          const at = k < 0 ? first : VISIT[k];
          if (at < 0 || (k >= 0 && at === first)) continue;
          const n = gather(side, at, true);
          if (!n) continue;
          make(side, at, n);
          const v = -search(-side, depth - 1, -beta, -low, ply + 1, false, exact);
          undo(side, at, n);
          if (v > best) { best = v; pick = at; }
          if (v > low) low = v;
          if (low >= beta) break;
        }
        if (pick < 0) {
          if (passed) return tally(side);
          return -search(-side, exact ? depth : depth - 1, -beta, -alpha, ply + 1, true, exact);
        }
        memo.put(ka, hb, depth, best, best >= beta ? 1 : best <= alpha ? 2 : 0, pick);
        return best;
      }

      const list = kit.boards.reversi.moves(pos);
      const empty = pos.b.filter((v) => !v).length;
      const plan = { ...cfg };
      if (empty <= cfg.finish) { plan.depth = empty; plan.loose = 0; plan.ms = cfg.ms * 2; s.end = now() + plan.ms; }
      const { kept, reached } = deepen(s, list, plan, (m, depth, floor) => {
        const n = gather(pos.side, m.at, true);
        make(pos.side, m.at, n);
        const v = -search(-pos.side, depth - 1, -Infinity, -floor, 1, false, depth >= empty);
        undo(pos.side, m.at, n);
        return v;
      });
      const got = choose(kept, plan, rnd);
      return { move: got.m, score: got.score, depth: reached, nodes: s.nodes, scale: 150 };
    }

    const LINE = [
      { depth: 1, ms: 200, loose: 30, wild: 0.2, miss: true, blind: 0.35 },
      { depth: 2, ms: 400, loose: 14, wild: 0.19 },
      { depth: 3, ms: 700, loose: 10, wild: 0.06 },
      { depth: 42, ms: 1200, loose: 0 },
      { depth: 6, ms: 700, loose: 2 }
    ];
    const MIDDLE = [3, 2, 4, 1, 5, 0, 6];

    function dropper(pos, cfg, rnd) {
      const b = Int8Array.from(pos.b);
      const Z = table(42, 3, 4242);
      const memo = new Memo(18);
      const s = new Search(cfg.ms);
      const tall = new Int8Array(7);
      let left = 0;
      let ha = 0;
      let hb = 0;
      for (let i = 0; i < 42; i++) {
        if (!b[i]) { left++; continue; }
        tall[i % 7]++;
        ha ^= Z[i * 3 + b[i] + 1];
        hb ^= Math.imul(Z[i * 3 + b[i] + 1], 0x9e3779b1);
      }
      const starter = left % 2 === 0 ? pos.side : -pos.side;

      function run(at, side, dr, dc) {
        let n = 0;
        let r = Math.floor(at / 7) + dr;
        let c = at % 7 + dc;
        while (r >= 0 && r < 6 && c >= 0 && c < 7 && b[r * 7 + c] === side) { n++; r += dr; c += dc; }
        return n;
      }
      const wins = (at, side) => run(at, side, 1, 0) >= 3
        || run(at, side, 0, 1) + run(at, side, 0, -1) >= 3
        || run(at, side, 1, 1) + run(at, side, -1, -1) >= 3
        || run(at, side, 1, -1) + run(at, side, -1, 1) >= 3;
      const spot = (c) => (tall[c] < 6 ? (5 - tall[c]) * 7 + c : -1);

      function make(c, side) {
        const at = spot(c);
        b[at] = side;
        tall[c]++;
        left--;
        ha ^= Z[at * 3 + side + 1];
        hb ^= Math.imul(Z[at * 3 + side + 1], 0x9e3779b1);
        return at;
      }
      function undo(at, side) {
        b[at] = 0;
        tall[at % 7]--;
        left++;
        ha ^= Z[at * 3 + side + 1];
        hb ^= Math.imul(Z[at * 3 + side + 1], 0x9e3779b1);
      }

      function worth(side) {
        let score = 0;
        for (let k = 0; k < FOURS.length; k++) {
          const l = FOURS[k];
          let one = 0;
          let two = 0;
          let hole = -1;
          for (let j = 0; j < 4; j++) {
            const v = b[l[j]];
            if (v === 1) one++;
            else if (v === -1) two++;
            else hole = l[j];
          }
          if (one && two) continue;
          const n = one || two;
          if (!n) continue;
          const who = one ? 1 : -1;
          let w = n === 1 ? 1 : n === 2 ? 5 : 22;
          if (n === 3) {
            const up = 6 - Math.floor(hole / 7);
            const good = who === starter ? up % 2 === 1 : up % 2 === 0;
            if (good) w += 26 - up * 2;
          }
          score += who === side ? w : -w;
        }
        return score;
      }

      function search(side, depth, alpha, beta, ply) {
        s.tick();
        if (!left) return 0;
        let must = -1;
        let threats = 0;
        for (let c = 0; c < 7; c++) {
          const at = spot(c);
          if (at < 0) continue;
          if (wins(at, side)) return WIN - ply - 1;
          if (wins(at, -side)) { threats++; must = c; }
        }
        if (threats > 1) return -WIN + ply + 2;
        if (depth <= 0 && !threats) return worth(side);
        const ka = side > 0 ? ha : ~ha;
        const slot = memo.slot(ka, hb);
        let first = -1;
        if (slot >= 0) {
          first = memo.move[slot];
          if (memo.depth[slot] >= depth && depth > 0) {
            const v = memo.score[slot];
            const f = memo.flag[slot];
            if (Math.abs(v) < WIN / 2 && (f === 0 || (f === 1 && v >= beta) || (f === 2 && v <= alpha))) return v;
          }
        }
        let best = -Infinity;
        let pick = -1;
        let low = alpha;
        const next = threats ? depth : depth - 1;
        for (let k = -1; k < 7; k++) {
          const c = k < 0 ? first : MIDDLE[k];
          if (c < 0 || (k >= 0 && c === first) || (threats && c !== must) || spot(c) < 0) continue;
          const at = make(c, side);
          const above = spot(c);
          const v = above >= 0 && wins(above, -side) ? -WIN + ply + 2 : -search(-side, next, -beta, -low, ply + 1);
          undo(at, side);
          if (v > best) { best = v; pick = c; }
          if (v > low) low = v;
          if (low >= beta) break;
        }
        memo.put(ka, hb, depth, best, best >= beta ? 1 : best <= alpha ? 2 : 0, pick);
        return best;
      }

      const list = four.moves(pos).map((m) => ({ col: m.col, at: four.drop(pos, m.col) })).sort((a, c) => Math.abs(a.col - 3) - Math.abs(c.col - 3));
      if (cfg.blind) {
        const now4 = list.find((m) => wins(m.at, pos.side));
        if (now4) return { move: now4, score: WIN - 1, depth: 1, nodes: 1, scale: 60 };
        const block = list.find((m) => wins(m.at, -pos.side));
        if (block && rnd() > cfg.blind) return { move: block, score: worth(pos.side), depth: 1, nodes: 1, scale: 60 };
      }
      const plan = { ...cfg, depth: Math.min(cfg.depth, left) };
      const { kept, reached } = deepen(s, list, plan, (m, depth, floor) => {
        if (wins(m.at, pos.side)) return WIN - 1;
        make(m.col, pos.side);
        const v = -search(-pos.side, depth - 1, -Infinity, -floor, 1);
        undo(m.at, pos.side);
        return v;
      });
      const got = choose(kept, plan, rnd);
      return { move: got.m, score: got.score, depth: reached, nodes: s.nodes, scale: 60 };
    }

    const LEVELS = { checkers: DRAUGHTS, reversi: FLIP, 'four-in-a-row': LINE };
    const PLAYERS = { checkers: drafter, reversi: flipper, 'four-in-a-row': dropper };

    function think(id, state, level, opts = {}) {
      if (state.end) return null;
      const cfg = { ...LEVELS[id][level], ...opts.cfg };
      if (opts.ms) cfg.ms = opts.ms;
      const began = now();
      const out = PLAYERS[id](state, cfg, opts.rnd || Math.random);
      return { text: kit.rules[id].write(out.move), score: out.score, depth: out.depth, nodes: out.nodes, scale: out.scale, time: Math.round(now() - began) };
    }
    return { think, levels: LEVELS };
  }

  const listen = "self.onmessage = (e) => { const d = e.data; self.postMessage({ job: d.job, ...kit.think(d.id, d.state, d.level) }); };";
  window.ClassicsEngine = {
    ...brain({ rules: window.ClassicsRules, boards: window.ClassicsBoards }),
    analysis: 4,
    source: () => `const kit = (${brain})((${window.ClassicsSource})());\n${listen}`
  };
})();
