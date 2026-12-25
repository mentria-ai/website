(() => {
  'use strict';
  const worker = typeof importScripts === 'function';
  if (worker) importScripts(`/assets/js/solitaire-model.js${self.location.search}`);
  const Model = globalThis.SolitaireModel;

  class Heap {
    constructor() { this.a = []; }
    push(n) {
      const { a } = this;
      let i = a.push(n) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].f <= n.f) break;
        a[i] = a[p];
        i = p;
      }
      a[i] = n;
    }
    pop() {
      const { a } = this;
      const top = a[0];
      const n = a.pop();
      if (!a.length) return top;
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= a.length) break;
        if (k + 1 < a.length && a[k + 1].f < a[k].f) k++;
        if (a[k].f >= n.f) break;
        a[i] = a[k];
        i = k;
      }
      a[i] = n;
      return top;
    }
  }

  const rank = (c) => (c % 13) + 1;
  const suit = (c) => Math.floor(c / 13);
  const odd = (c) => suit(c) % 2;
  const chars = (a) => String.fromCharCode(...a.map((c) => c + 48));
  const end = (a) => a[a.length - 1];

  function trace(n) {
    const out = [];
    for (; n.from; n = n.from) if (n.step) out.push(...n.step.slice().reverse());
    return out.reverse();
  }

  function search(start, api, way, limit, until) {
    const heap = new Heap();
    const seen = new Set();
    start.f = 0;
    heap.push(start);
    seen.add(api.key(start));
    let n = 0;
    while (heap.a.length && n < limit) {
      if ((++n & 255) === 0 && performance.now() > until) break;
      const at = heap.pop();
      if (api.won(at)) return { steps: trace(at), nodes: n };
      for (const next of api.grow(at)) {
        const k = api.key(next);
        if (seen.has(k)) continue;
        seen.add(k);
        next.from = at;
        next.d = at.d + 1;
        next.f = api.score(next, way) + next.d * way.lean;
        heap.push(next);
      }
    }
    return { steps: null, nodes: n, whole: !heap.a.length };
  }

  const cell = {
    ways: [{ lean: 0.5 }, { lean: 1.6 }, { lean: 4 }, { lean: 0 }],
    start(g) {
      const n = { t: g.cols.map((t) => g.piles[t].slice()), c: g.cells.map((c) => (g.piles[c].length ? g.piles[c][0] : -1)), up: g.founds.map((f) => g.piles[f].length), step: [], d: 0 };
      return cell.raise(n);
    },
    key: (n) => `${n.t.map(chars).sort().join('|')}#${chars(n.c.filter((x) => x >= 0).sort((a, b) => a - b))}`,
    won: (n) => n.up[0] + n.up[1] + n.up[2] + n.up[3] === 52,
    copy: (n) => ({ t: n.t.slice(), c: n.c.slice(), up: n.up.slice(), step: [] }),
    raise(n) {
      for (let again = true; again;) {
        again = false;
        const look = (c, from, i) => {
          const s = suit(c);
          const r = rank(c);
          if (n.up[s] !== r - 1) return false;
          const a = n.up[(s + 1) % 4];
          const b = n.up[(s + 3) % 4];
          if (!(r <= 2 || (a >= r - 1 && b >= r - 1) || (a >= r - 2 && b >= r - 2 && n.up[(s + 2) % 4] >= r - 3))) return false;
          n.up[s]++;
          n.step.push({ from, i, to: `f${s}` });
          again = true;
          return true;
        };
        for (let i = 0; i < 8; i++) {
          const p = n.t[i];
          if (p.length && look(end(p), `t${i}`, p.length - 1)) n.t[i] = p.slice(0, -1);
        }
        for (let i = 0; i < 4; i++) if (n.c[i] >= 0 && look(n.c[i], `c${i}`, 0)) n.c[i] = -1;
      }
      return n;
    },
    grow(n) {
      const out = [];
      const free = n.c.filter((x) => x < 0).length;
      const gaps = n.t.filter((p) => !p.length).length;
      const gap = n.t.findIndex((p) => !p.length);
      const slot = n.c.indexOf(-1);
      const go = (step, change) => {
        const m = cell.copy(n);
        change(m);
        m.step.push(step);
        out.push(cell.raise(m));
      };
      for (let i = 0; i < 8; i++) {
        const p = n.t[i];
        if (!p.length) continue;
        const c = end(p);
        const from = `t${i}`;
        const cut = (k) => (m) => { m.t[i] = p.slice(0, k); };
        if (n.up[suit(c)] === rank(c) - 1) go({ from, i: p.length - 1, to: `f${suit(c)}` }, (m) => { cut(-1)(m); m.up[suit(c)]++; });
        let h = p.length - 1;
        while (h > 0 && rank(p[h - 1]) === rank(p[h]) + 1 && odd(p[h - 1]) !== odd(p[h])) h--;
        for (let j = 0; j < 8; j++) {
          const q = n.t[j];
          if (j === i || !q.length) continue;
          const k = h + (rank(p[h]) - rank(end(q)) + 1);
          if (k < h || k >= p.length || odd(p[k]) === odd(end(q)) || p.length - k > (free + 1) * 2 ** gaps) continue;
          go({ from, i: k, to: `t${j}` }, (m) => { cut(k)(m); m.t[j] = q.concat(p.slice(k)); });
        }
        if (gap >= 0) {
          for (const k of new Set([p.length - 1, Math.max(h, p.length - (free + 1) * 2 ** (gaps - 1))])) {
            if (k) go({ from, i: k, to: `t${gap}` }, (m) => { cut(k)(m); m.t[gap] = p.slice(k); });
          }
        }
        if (slot >= 0) go({ from, i: p.length - 1, to: `c${slot}` }, (m) => { cut(-1)(m); m.c[slot] = c; });
      }
      for (let e = 0; e < 4; e++) {
        const c = n.c[e];
        if (c < 0) continue;
        if (n.up[suit(c)] === rank(c) - 1) go({ from: `c${e}`, i: 0, to: `f${suit(c)}` }, (m) => { m.c[e] = -1; m.up[suit(c)]++; });
        for (let j = 0; j < 8; j++) {
          const q = n.t[j];
          if (q.length ? rank(end(q)) !== rank(c) + 1 || odd(end(q)) === odd(c) : j !== gap) continue;
          go({ from: `c${e}`, i: 0, to: `t${j}` }, (m) => { m.c[e] = -1; m.t[j] = q.concat(c); });
        }
      }
      return out;
    },
    score(n) {
      let h = (52 - n.up[0] - n.up[1] - n.up[2] - n.up[3]) * 4;
      for (const p of n.t) {
        let low = 99;
        for (let i = 0; i < p.length; i++) {
          const r = rank(p[i]);
          if (r > low) h += 2;
          if (i > 0 && !(rank(p[i - 1]) === r + 1 && odd(p[i - 1]) !== odd(p[i]))) h += 1;
          low = Math.min(low, r);
          if (n.up[suit(p[i])] === r - 1) h += (p.length - 1 - i) * 3;
        }
        if (!p.length) h -= 3;
      }
      for (const c of n.c) if (c >= 0) h += 3;
      return h;
    }
  };

  const klondike = {
    ways: [{ lean: 0.12 }, { lean: 1 }],
    start: (g) => ({
      t: g.cols.map((t) => g.piles[t].slice()), dn: g.cols.map((t) => g.piles[t].filter((c) => !g.up[c]).length),
      s: g.piles.waste.concat(g.piles.stock.slice().reverse()), w: g.piles.waste.length, draw: g.option, up: g.founds.map((f) => g.piles[f].length), step: [], d: 0
    }),
    key: (n) => `${n.t.map((p, i) => n.dn[i] + chars(p)).sort().join('|')}#${chars(n.s)}#${n.w}`,
    won: (n) => n.dn.every((x) => !x) && !n.s.length,
    copy: (n) => ({ t: n.t.slice(), dn: n.dn.slice(), s: n.s, w: n.w, up: n.up.slice(), step: [], draw: n.draw }),
    open(n, i) { if (n.t[i].length && n.dn[i] >= n.t[i].length) n.dn[i] = n.t[i].length - 1; },
    reach(n) {
      const out = new Set();
      const N = n.s.length;
      if (n.w > 0) out.add(n.w - 1);
      if (N) {
        for (let i = n.w + n.draw - 1; i < N; i += n.draw) out.add(i);
        for (let i = n.draw - 1; i < N; i += n.draw) out.add(i);
        out.add(N - 1);
      }
      return out;
    },
    grow(n) {
      const out = [];
      const gap = n.t.findIndex((p) => !p.length);
      const go = (step, change) => {
        const m = klondike.copy(n);
        change(m);
        m.step.push(step);
        out.push(m);
      };
      for (let i = 0; i < 7; i++) {
        const p = n.t[i];
        if (!p.length) continue;
        const c = end(p);
        if (n.up[suit(c)] === rank(c) - 1) go({ from: `t${i}`, i: p.length - 1, to: `f${suit(c)}` }, (m) => { m.t[i] = p.slice(0, -1); m.up[suit(c)]++; klondike.open(m, i); });
        const h = n.dn[i];
        for (let j = 0; j < 7; j++) {
          const q = n.t[j];
          if (j === i) continue;
          let k = h;
          if (!q.length) {
            if (j !== gap || rank(p[h]) !== 13 || h === 0) continue;
          } else {
            k = h + (rank(p[h]) - rank(end(q)) + 1);
            if (k < h || k >= p.length || odd(p[k]) === odd(end(q))) continue;
            if (k > h && n.up[suit(p[k - 1])] !== rank(p[k - 1]) - 1) continue;
          }
          go({ from: `t${i}`, i: k, to: `t${j}` }, (m) => { m.t[i] = p.slice(0, k); m.t[j] = q.concat(p.slice(k)); klondike.open(m, i); });
        }
      }
      for (const at of klondike.reach(n)) {
        const c = n.s[at];
        const take = (to, change) => go({ talon: c, to }, (m) => { m.s = n.s.slice(0, at).concat(n.s.slice(at + 1)); m.w = at; change(m); });
        if (n.up[suit(c)] === rank(c) - 1) take(`f${suit(c)}`, (m) => { m.up[suit(c)]++; });
        for (let j = 0; j < 7; j++) {
          const q = n.t[j];
          if (q.length ? rank(end(q)) !== rank(c) + 1 || odd(end(q)) === odd(c) : j !== gap || rank(c) !== 13) continue;
          take(`t${j}`, (m) => { m.t[j] = q.concat(c); });
        }
      }
      for (let s = 0; s < 4; s++) {
        const r = n.up[s];
        if (r < 3) continue;
        const c = s * 13 + r - 1;
        for (let j = 0; j < 7; j++) {
          const q = n.t[j];
          if (q.length && rank(end(q)) === r + 1 && odd(end(q)) !== odd(c)) go({ from: `f${s}`, i: r - 1, to: `t${j}` }, (m) => { m.up[s]--; m.t[j] = q.concat(c); });
        }
      }
      return out;
    },
    score(n) {
      let h = n.s.length * 3;
      n.dn.forEach((x, i) => {
        h += x * (6 + i * 0.4);
        const p = n.t[i];
        for (let k = 0; k < x; k++) for (let j = k + 1; j < x; j++) if (rank(p[j]) > rank(p[k]) && suit(p[j]) === suit(p[k])) h += 1;
      });
      return h + (52 - n.up[0] - n.up[1] - n.up[2] - n.up[3]) * 1.5;
    }
  };

  const joins = (a, b) => a === b + 1 && b % 13 !== 12;
  const spider = {
    ways: [
      { lean: 0.3, down: 10, crack: 4, gap: 12, done: 40, row: 18 },
      { lean: 0.6, down: 8, crack: 5, gap: 16, done: 30, row: 10 },
      { lean: 0.1, down: 14, crack: 3, gap: 8, done: 50, row: 25 }
    ],
    more: [
      { lean: 0.02, down: 10, crack: 6, gap: 20, done: 60, row: 8 },
      { lean: 0.3, down: 6, crack: 6, gap: 10, done: 20, row: 4 },
      { lean: 0.15, down: 12, crack: 5, gap: 24, done: 40, row: 30 }
    ],
    start(g) {
      const v = (id) => g.cards[id].s * 13 + g.cards[id].r - 1;
      return spider.tidy({ t: g.cols.map((t) => g.piles[t].map(v)), dn: g.cols.map((t) => g.piles[t].filter((c) => !g.up[c]).length), s: g.piles.stock.map(v), done: g.founds.filter((f) => g.piles[f].length).length, step: [], d: 0 });
    },
    key: (n) => `${n.t.map((p, i) => n.dn[i] + chars(p)).sort().join('|')}#${n.s.length}`,
    won: (n) => n.done === 8,
    copy: (n) => ({ t: n.t.slice(), dn: n.dn.slice(), s: n.s, done: n.done, step: [] }),
    head(p, down) {
      let i = p.length - 1;
      while (i > down && joins(p[i - 1], p[i])) i--;
      return i;
    },
    tidy(n) {
      for (let i = 0; i < 10; i++) {
        const p = n.t[i];
        if (p.length > 12 && rank(end(p)) === 1 && p.length - spider.head(p, n.dn[i]) > 12) {
          n.t[i] = p.slice(0, -13);
          n.done++;
        }
        if (n.t[i].length && n.dn[i] >= n.t[i].length) n.dn[i] = n.t[i].length - 1;
      }
      return n;
    },
    grow(n) {
      const out = [];
      const gap = n.t.findIndex((p) => !p.length);
      const go = (i, k, j) => {
        const p = n.t[i];
        const m = spider.copy(n);
        m.t[i] = p.slice(0, k);
        m.t[j] = n.t[j].concat(p.slice(k));
        m.step.push({ from: `t${i}`, i: k, to: `t${j}` });
        out.push(spider.tidy(m));
      };
      for (let i = 0; i < 10; i++) {
        const p = n.t[i];
        if (!p.length) continue;
        const h = spider.head(p, n.dn[i]);
        for (let j = 0; j < 10; j++) {
          const q = n.t[j];
          if (j === i || !q.length) continue;
          const k = h + (rank(p[h]) - rank(end(q)) + 1);
          if (k < h || k >= p.length) continue;
          if (k > h && (!joins(end(q), p[k]) || q.length - spider.head(q, n.dn[j]) <= k - h)) continue;
          go(i, k, j);
        }
        if (gap < 0) continue;
        if (h > 0) go(i, h, gap);
        if (n.s.length && h < p.length - 1) go(i, p.length - 1, gap);
      }
      if (n.s.length && (gap < 0 || n.t.reduce((sum, p) => sum + p.length, 0) < 10)) {
        const m = spider.copy(n);
        m.s = n.s.slice(0, -10);
        for (let i = 0; i < 10; i++) m.t[i] = m.t[i].concat(n.s[n.s.length - 1 - i]);
        m.step.push({ stock: true });
        out.push(spider.tidy(m));
      }
      return out;
    },
    score(n, way) {
      let h = (n.s.length / 10) * way.row - n.done * way.done;
      for (let i = 0; i < 10; i++) {
        const p = n.t[i];
        if (!p.length) { h -= way.gap; continue; }
        h += n.dn[i] * way.down;
        for (let k = Math.max(1, n.dn[i]); k < p.length; k++) if (!joins(p[k - 1], p[k])) h += way.crack;
      }
      return h;
    }
  };

  function solve(g, { nodes = 30000, ms = 1400, deep = false } = {}) {
    const api = { klondike, spider, freecell: cell }[g.kind];
    const start = api.start(g);
    const before = start.step;
    const ways = deep && api.more ? api.ways.concat(api.more) : api.ways;
    const t0 = performance.now();
    let spent = 0;
    let out = null;
    for (const [i, way] of ways.entries()) {
      out = search({ ...start, step: [] }, api, way, nodes, t0 + (ms * (i + 1)) / ways.length);
      spent += out.nodes;
      if (out.steps || out.whole || performance.now() - t0 > ms) break;
    }
    return { steps: out.steps ? before.concat(out.steps) : null, nodes: spent, whole: !!out.whole };
  }

  globalThis.SolitaireSolver = { solve };

  if (worker) {
    self.onmessage = (e) => {
      const { id, kind, save, ms } = e.data;
      const kept = Model.decode(kind, save);
      self.postMessage({ id, ...(kept ? solve(kept.play.g, { ms }) : { steps: null }) });
    };
  }
})();
