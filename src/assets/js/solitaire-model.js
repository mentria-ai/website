(() => {
  'use strict';
  const Deals = globalThis.SolitaireDeals || {};
  const KINDS = ['klondike', 'spider', 'freecell'];
  const OPTIONS = { klondike: [1, 3], spider: [1, 2, 4], freecell: [0] };
  const SPIDER = { 1: [0, 0, 0, 0, 0, 0, 0, 0], 2: [0, 1, 0, 1, 0, 1, 0, 1], 4: [0, 1, 2, 3, 0, 1, 2, 3] };
  const NEVER = 11982;
  const CLASSIC = 32000;
  const TOP = 999999;
  const CODE = '0123456789abcdefghwxyzv';
  const TOKEN = /^(s|![0-9]|\*[a-d]|[0-9a-hv-z][1-9a-d][0-9a-hw-z])/;

  function random(seed) {
    let a = (seed * 2654435761) | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(n, seed) {
    const next = random(seed);
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function numbered(seed) {
    let v = BigInt(seed);
    const deck = Array.from({ length: 52 }, (_, i) => i);
    const out = [];
    for (let left = 52; left > 0; left--) {
      v = (v * 214013n + 2531011n) & 0x7fffffffn;
      const j = Number(v >> 16n) % left;
      out.push(deck[j]);
      deck[j] = deck[left - 1];
    }
    const order = [2, 3, 1, 0];
    return out.map((c) => order[c % 4] * 13 + Math.floor(c / 4));
  }

  const names = (letter, n) => Array.from({ length: n }, (_, i) => letter + i);
  const red = (s) => s % 2 === 1;
  const last = (a) => a[a.length - 1];

  function pile(ch) {
    const i = CODE.indexOf(ch);
    if (i < 0 || !ch) return '';
    return i < 10 ? `t${i}` : i < 18 ? `f${i - 10}` : i < 22 ? `c${i - 18}` : 'waste';
  }
  const codeOf = (name) => (name === 'waste' ? 'v' : CODE[{ t: 0, f: 10, c: 18 }[name[0]] + Number(name[1])]);

  function create({ kind, option, deal }) {
    const suits = kind === 'spider' ? SPIDER[option] : [0, 1, 2, 3];
    const cards = [];
    suits.forEach((s) => { for (let r = 1; r <= 13; r++) cards.push({ s, r }); });
    const g = {
      kind, option, deal, cards, up: new Array(cards.length).fill(false), piles: {},
      cols: names('t', { klondike: 7, spider: 10, freecell: 8 }[kind]),
      founds: names('f', kind === 'spider' ? 8 : 4),
      cells: names('c', kind === 'freecell' ? 4 : 0)
    };
    const deck = kind === 'freecell' ? numbered(deal) : shuffle(cards.length, deal);
    [...g.cols, ...g.founds, ...g.cells].forEach((p) => { g.piles[p] = []; });
    if (kind === 'klondike') {
      let at = 0;
      g.cols.forEach((t, i) => { g.piles[t] = deck.slice(at, at + i + 1); at += i + 1; });
      g.piles.stock = deck.slice(at).reverse();
      g.piles.waste = [];
    } else if (kind === 'spider') {
      for (let i = 0; i < 54; i++) g.piles[`t${i % 10}`].push(deck[i]);
      g.piles.stock = deck.slice(54).reverse();
    } else {
      deck.forEach((c, i) => { g.piles[`t${i % 8}`].push(c); });
      g.up.fill(true);
    }
    g.cols.forEach((t) => { g.up[last(g.piles[t])] = true; });
    return g;
  }

  function keep(g) {
    const piles = {};
    for (const p in g.piles) piles[p] = g.piles[p].slice();
    return { piles, up: g.up.slice() };
  }
  function put(g, kept) {
    for (const p in kept.piles) g.piles[p] = kept.piles[p].slice();
    g.up = kept.up.slice();
    return g;
  }
  const clone = (g) => ({ ...g, ...keep(g) });
  const key = (g) => Object.keys(g.piles).map((p) => g.piles[p].map((c) => (g.up[c] ? c + 200 : c)).join()).join('|');

  function runs(g, a, b) {
    const x = g.cards[a];
    const y = g.cards[b];
    if (!g.up[a] || !g.up[b] || x.r !== y.r + 1) return false;
    return g.kind === 'spider' ? x.s === y.s : red(x.s) !== red(y.s);
  }

  function headOf(g, name) {
    const p = g.piles[name];
    let i = p.length - 1;
    while (i > 0 && runs(g, p[i - 1], p[i])) i--;
    return i;
  }

  function lift(g, from, i) {
    const p = g.piles[from];
    if (!p || i < 0 || i >= p.length || !g.up[p[i]]) return null;
    if (from[0] === 't') return i >= headOf(g, from) ? p.slice(i) : null;
    if (from === 'waste' || from[0] === 'c') return i === p.length - 1 ? [p[i]] : null;
    if (from[0] === 'f' && g.kind === 'klondike') return i === p.length - 1 ? [p[i]] : null;
    return null;
  }

  function room(g, to) {
    if (g.kind !== 'freecell') return 99;
    const free = g.cells.filter((c) => !g.piles[c].length).length;
    const open = g.cols.filter((t) => t !== to && !g.piles[t].length).length;
    return (free + 1) * 2 ** open;
  }

  function fits(g, ids, from, to) {
    const p = g.piles[to];
    if (from === to || !ids || !p) return false;
    const c = g.cards[ids[0]];
    if (to[0] === 't') {
      if (ids.length > room(g, to)) return false;
      if (!p.length) return g.kind !== 'klondike' || c.r === 13;
      const d = g.cards[last(p)];
      if (!g.up[last(p)] || d.r !== c.r + 1) return false;
      return g.kind === 'spider' || red(d.s) !== red(c.s);
    }
    if (to[0] === 'f') return g.kind !== 'spider' && ids.length === 1 && to === `f${c.s}` && p.length === c.r - 1;
    return to[0] === 'c' && ids.length === 1 && !p.length;
  }

  function token(g, from, i, to) {
    const ids = lift(g, from, i);
    return fits(g, ids, from, to) ? codeOf(from) + ids.length.toString(36) + codeOf(to) : null;
  }

  function expose(g, out) {
    for (const t of g.cols) {
      const p = g.piles[t];
      if (p.length && !g.up[last(p)]) { g.up[last(p)] = true; out.turned.push(last(p)); }
    }
    return out;
  }

  function refusal(g) {
    const { stock, waste } = g.piles;
    if (!stock) return 'none';
    if (g.kind === 'klondike') return stock.length || waste.length ? '' : 'empty';
    if (!stock.length) return 'empty';
    const lying = g.cols.reduce((n, t) => n + g.piles[t].length, 0);
    return lying >= g.cols.length && g.cols.some((t) => !g.piles[t].length) ? 'gaps' : '';
  }

  function turnStock(g) {
    const { piles } = g;
    if (refusal(g)) return null;
    if (g.kind === 'spider') {
      const ids = g.cols.map((t) => {
        const c = piles.stock.pop();
        g.up[c] = true;
        piles[t].push(c);
        return c;
      });
      return { kind: 'row', ids, from: 'stock', turned: [] };
    }
    if (piles.stock.length) {
      const ids = piles.stock.splice(-g.option).reverse();
      ids.forEach((c) => { g.up[c] = true; piles.waste.push(c); });
      return { kind: 'draw', ids, turned: [] };
    }
    const ids = piles.waste.splice(0).reverse();
    ids.forEach((c) => { g.up[c] = false; });
    piles.stock = ids;
    return { kind: 'recycle', ids, turned: [] };
  }

  function fullRun(g, t) {
    const p = g.piles[t];
    if (!p || p.length < 13) return -1;
    const at = p.length - 13;
    return g.cards[p[at]].r === 13 && g.cards[last(p)].r === 1 && headOf(g, t) <= at ? at : -1;
  }

  function collect(g, t) {
    const at = g.kind === 'spider' ? fullRun(g, t) : -1;
    if (at < 0) return null;
    const to = g.founds.find((f) => !g.piles[f].length);
    const ids = g.piles[t].splice(at);
    g.piles[to] = ids.slice();
    return expose(g, { kind: 'run', ids, from: t, to, turned: [] });
  }

  const open = (g) => g.cols.every((t) => g.piles[t].every((c) => g.up[c]));

  function fetch(g, s) {
    if (g.kind !== 'klondike' || !open(g)) return null;
    const to = `f${s}`;
    const c = s * 13 + g.piles[to].length;
    const from = ['stock', 'waste'].find((p) => g.piles[p].includes(c));
    if (!from || g.piles[to].length > 12) return null;
    g.piles[from].splice(g.piles[from].indexOf(c), 1);
    g.up[c] = true;
    g.piles[to].push(c);
    return { kind: 'fetch', ids: [c], from, to, turned: [] };
  }

  function act(g, t) {
    const found = typeof t === 'string' ? TOKEN.exec(t) : null;
    if (!found || found[0] !== t) return null;
    if (t === 's') return turnStock(g);
    if (t[0] === '!') return collect(g, `t${t[1]}`);
    if (t[0] === '*') return fetch(g, 'abcd'.indexOf(t[1]));
    const from = pile(t[0]);
    const to = pile(t[2]);
    const n = Number.parseInt(t[1], 36);
    if (!g.piles[from] || !g.piles[to]) return null;
    const i = g.piles[from].length - n;
    const ids = lift(g, from, i);
    if (!fits(g, ids, from, to)) return null;
    g.piles[from].splice(i);
    g.piles[to].push(...ids);
    return expose(g, { kind: 'move', ids, from, to, turned: [] });
  }

  const won = (g) => g.founds.reduce((n, f) => n + g.piles[f].length, 0) === g.cards.length;

  function targets(g, from, i) {
    const ids = lift(g, from, i);
    if (!ids) return [];
    const c = g.cards[ids[0]];
    const whole = from[0] === 't' && i === 0;
    const list = [];
    for (const f of g.founds) if (from[0] !== 'f' && fits(g, ids, from, f)) list.push({ to: f, v: 100 });
    for (const t of g.cols) {
      if (!fits(g, ids, from, t)) continue;
      const p = g.piles[t];
      if (!p.length) { if (!whole) list.push({ to: t, v: 20 }); continue; }
      let v = 60;
      if (g.kind === 'spider') {
        const d = g.cards[last(p)];
        v = d.s === c.s ? 80 + (p.length - headOf(g, t)) : 50 - p.length * 0.1;
      }
      list.push({ to: t, v });
    }
    for (const e of g.cells) if (from[0] !== 'c' && fits(g, ids, from, e)) { list.push({ to: e, v: 10 }); break; }
    return list.sort((a, b) => b.v - a.v).map((x) => x.to);
  }

  function tap(g, name, i) {
    const p = g.piles[name];
    if (!p || !p.length || name[0] === 'f' || name === 'stock') return null;
    const tries = [i];
    if (name[0] === 't') {
      const h = headOf(g, name);
      if (i < h) return null;
      if (!tries.includes(h)) tries.push(h);
      if (g.kind !== 'spider') for (let k = Math.max(h, i) + 1; k < p.length; k++) if (!tries.includes(k)) tries.push(k);
    }
    for (const k of tries) {
      const to = targets(g, name, k)[0];
      if (to) return { from: name, i: k, to };
    }
    return null;
  }

  function safe(g, c) {
    const { s, r } = g.cards[c];
    if (r <= 2) return true;
    const other = red(s) ? [0, 2] : [1, 3];
    const up = (x) => g.piles[`f${x}`].length;
    return other.every((o) => up(o) >= r - 1) || (other.every((o) => up(o) >= r - 2) && up((s + 2) % 4) >= r - 3);
  }

  function upward(g, all) {
    if (g.kind === 'spider') return null;
    let best = null;
    for (const from of [...g.cols, ...g.cells, ...(g.piles.waste && (all || g.option === 1) ? ['waste'] : [])]) {
      const p = g.piles[from];
      if (!p.length) continue;
      const c = last(p);
      const to = `f${g.cards[c].s}`;
      if (!fits(g, [c], from, to) || !(all || safe(g, c))) continue;
      if (!best || g.cards[c].r < g.cards[best.c].r) best = { from, i: p.length - 1, to, c };
    }
    return best;
  }

  function due(g, auto) {
    if (g.kind === 'spider') {
      const t = g.cols.find((x) => fullRun(g, x) >= 0);
      return t ? `!${t[1]}` : null;
    }
    const up = auto && !won(g) ? upward(g, false) : null;
    return up ? token(g, up.from, up.i, up.to) : null;
  }

  function within(list, at, draw) {
    const out = new Set(at > 0 ? [at - 1] : []);
    const n = list.length;
    for (let i = at + draw - 1; i < n + draw - 1; i += draw) if (at < n) out.add(Math.min(i, n - 1));
    for (let i = draw - 1; i < n + draw - 1; i += draw) if (n) out.add(Math.min(i, n - 1));
    return out;
  }

  const talon = (g) => (g.kind === 'klondike' ? { list: g.piles.waste.concat(g.piles.stock.slice().reverse()), at: g.piles.waste.length } : { list: [], at: 0 });
  function reachable(g) {
    const { list, at } = talon(g);
    return new Set([...within(list, at, g.option || 1)].map((i) => list[i]));
  }

  function plan(g) {
    if (g.kind === 'spider' || won(g) || !open(g)) return null;
    const h = clone(g);
    let { list, at } = talon(g);
    const out = [];
    while (!won(h)) {
      const up = upward({ ...h, piles: { ...h.piles, waste: null } }, true);
      let t = up && token(h, up.from, up.i, up.to);
      if (!t) {
        const i = [...within(list, at, h.option || 1)].find((k) => h.piles[`f${h.cards[list[k]].s}`].length === h.cards[list[k]].r - 1);
        if (i === undefined) return null;
        t = `*${'abcd'[h.cards[list[i]].s]}`;
        list = list.filter((_, k) => k !== i);
        at = i;
      }
      act(h, t);
      out.push(t);
    }
    return out;
  }

  function moves(g) {
    const out = [];
    for (const from of [...g.cols, ...g.cells, ...g.founds, ...(g.piles.waste ? ['waste'] : [])]) {
      const p = g.piles[from];
      for (let i = p.length - 1; i >= 0 && lift(g, from, i); i--) {
        for (const to of [...g.cols, ...g.founds, ...g.cells]) {
          const t = token(g, from, i, to);
          if (t) out.push(t);
        }
      }
    }
    if (g.piles.stock && !refusal(g)) out.push('s');
    return out;
  }

  function hints(g, seen) {
    return ideas(g).filter((h) => {
      if (h.stock) return true;
      const x = clone(g);
      act(x, token(g, h.from, h.i, h.to));
      return !seen.has(key(x));
    });
  }

  function ideas(g) {
    const out = [];
    const add = (from, i, to, v) => { if (!out.some((x) => x.from === from && x.i === i && x.to === to)) out.push({ from, i, to, v }); };
    const { piles, cards } = g;
    const best = () => out.sort((a, b) => b.v - a.v);
    if (g.kind === 'spider') {
      const gap = g.cols.find((t) => !piles[t].length);
      for (const from of g.cols) {
        const p = piles[from];
        if (!p.length) continue;
        const h = headOf(g, from);
        const over = h > 0 ? p[h - 1] : -1;
        const joined = over >= 0 && g.up[over] && cards[over].r === cards[p[h]].r + 1;
        for (const to of g.cols) {
          if (!piles[to].length || !fits(g, lift(g, from, h), from, to)) continue;
          const same = cards[last(piles[to])].s === cards[p[h]].s;
          if (joined && !same) continue;
          add(from, h, to, (same ? 60 : 30) + (over >= 0 && !g.up[over] ? 25 : 0) + (h === 0 ? 20 : 0) + (p.length - h));
        }
        if (gap && h > 0 && !joined) add(from, h, gap, 12 + (g.up[over] ? 0 : 6) + (p.length - h) * 0.1);
        if (gap && piles.stock.length && p.length > 1) add(from, h || p.length - 1, gap, 1 - p.length * 0.01);
      }
      best();
      if (piles.stock.length && !gap) out.push({ stock: true });
      return out;
    }
    const top = upward(g, false);
    if (top) add(top.from, top.i, top.to, 100);
    for (const from of g.cols) {
      const p = piles[from];
      if (!p.length) continue;
      const h = headOf(g, from);
      for (const to of g.cols) {
        if (!fits(g, p.slice(h), from, to)) continue;
        if (h > 0 && !g.up[p[h - 1]]) add(from, h, to, 80 + h);
        else if (h === 0 && piles[to].length) add(from, h, to, 50);
      }
      const up = `f${cards[last(p)].s}`;
      if (fits(g, [last(p)], from, up)) add(from, p.length - 1, up, 40);
    }
    if (g.kind === 'klondike') {
      const n = piles.waste.length;
      if (n) targets(g, 'waste', n - 1).forEach((to) => add('waste', n - 1, to, to[0] === 'f' ? 45 : 60));
      best();
      const useful = [...reachable(g)].some((c) => [...g.cols, `f${cards[c].s}`].some((to) => fits(g, [c], 'stock', to)));
      if (useful && !refusal(g)) out.push({ stock: true });
      return out;
    }
    g.cells.forEach((e) => { if (piles[e].length) targets(g, e, 0).forEach((to) => add(e, 0, to, 55)); });
    g.cols.forEach((t) => { const n = piles[t].length; if (n) targets(g, t, n - 1).forEach((to) => add(t, n - 1, to, to[0] === 'c' ? 5 : 30)); });
    return best();
  }

  const whereabouts = (g) => {
    const { list } = talon(g);
    return [...g.cols, ...g.founds].map((p) => `${g.piles[p].filter((c) => !g.up[c]).length}:${g.piles[p].join()}`).concat(g.cells.map((c) => g.piles[c].join()).sort(), list.join(), g.kind === 'spider' ? g.piles.stock.length : '').join('|');
  };

  const quiet = (g, t) => /^[a-h]/.test(t) || (g.kind === 'klondike' && t[0] === 's');

  function settle(g, auto) {
    for (let t = due(g, auto); t; t = due(g, auto)) act(g, t);
    return g;
  }

  function route(from, steps, auto) {
    const g = clone(from);
    const map = new Map();
    for (const s of steps) {
      if (s.talon !== undefined && g.piles[s.to].includes(s.talon)) continue;
      if (s.from && g.piles[s.from][s.i] === undefined) continue;
      map.set(whereabouts(g), s.from ? { ...s, card: g.piles[s.from][s.i] } : s);
      if (s.stock) { if (!act(g, 's')) break; }
      else if (s.talon !== undefined) {
        const { list } = talon(g);
        const i = list.indexOf(s.talon);
        if (i < 0) break;
        g.piles.waste = list.slice(0, i + 1);
        g.piles.stock = list.slice(i + 1).reverse();
        g.piles.waste.forEach((c) => { g.up[c] = true; });
        g.piles.stock.forEach((c) => { g.up[c] = false; });
        if (!act(g, token(g, 'waste', i, s.to))) break;
      } else if (!act(g, token(g, s.from, s.i, s.to))) break;
      settle(g, auto && !(s.from && s.from[0] === 'f'));
    }
    return map;
  }

  function plain(g) {
    if (g.kind !== 'klondike') return [];
    const n = g.piles.waste.length;
    const opens = g.cols.map((from) => ({ from, i: headOf(g, from) })).filter(({ from, i }) => i > 0 && !g.up[g.piles[from][i - 1]]).sort((a, b) => b.i - a.i);
    return opens.concat(n ? { from: 'waste', i: n - 1 } : []).map((h) => ({ ...h, to: targets(g, h.from, h.i)[0] })).filter((h) => h.to);
  }

  function after(p, h, auto) {
    const q = { g: clone(p.g), turns: p.turns.slice(), past: [] };
    turn(q, token(q.g, h.from, h.i, h.to));
    for (let t = due(q.g, auto); t; t = due(q.g, auto)) also(q, t);
    return q;
  }

  const lead = (g, h, steps, auto) => route(g, [h.from === 'waste' ? { talon: g.piles.waste[h.i], to: h.to } : h, ...steps], auto);

  function follow(g, map) {
    const s = map && map.get(whereabouts(g));
    if (!s) return null;
    if (s.stock) return refusal(g) ? null : { stock: true };
    if (s.talon !== undefined) {
      const n = g.piles.waste.length;
      if (last(g.piles.waste) === s.talon) return token(g, 'waste', n - 1, s.to) ? { from: 'waste', i: n - 1, to: s.to } : null;
      return reachable(g).has(s.talon) ? { stock: true } : null;
    }
    const from = [...g.cols, ...g.cells, ...g.founds].find((p) => g.piles[p].includes(s.card));
    if (!from) return null;
    const i = g.piles[from].indexOf(s.card);
    const to = s.to[0] === 'c' ? g.cells.find((c) => !g.piles[c].length) : s.to;
    return to && token(g, from, i, to) ? { from, i, to } : null;
  }

  const begin = (what) => ({ g: create(what), turns: [], past: [] });

  function turn(p, t) {
    const before = keep(p.g);
    const out = act(p.g, t);
    if (!out) return null;
    p.past.push(before);
    p.turns.push(t);
    return out;
  }

  function also(p, t) {
    if (!p.turns.length) return null;
    const out = act(p.g, t);
    if (out) p.turns[p.turns.length - 1] += t;
    return out;
  }

  function undo(p) {
    if (!p.turns.length) return false;
    put(p.g, p.past.pop());
    p.turns.pop();
    return true;
  }

  const seen = (p) => new Set(p.past.map((kept) => key({ ...p.g, ...kept })));

  const encode = (p, ms, { hints, again } = {}) => ({ v: 1, option: p.g.option, deal: p.g.deal, log: p.turns.join('.'), ms: Math.round(ms), ...(hints ? { hints } : {}), ...(again ? { again } : {}) });

  function decode(kind, raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1 || !OPTIONS[kind].includes(raw.option) || typeof raw.log !== 'string') return null;
    if (!Number.isInteger(raw.deal) || raw.deal < 1 || raw.deal > TOP) return null;
    const p = begin({ kind, option: raw.option, deal: raw.deal });
    const kept = () => ({ play: p, ms: timeOf(raw.ms), hints: Number.isInteger(raw.hints) && raw.hints > 0 ? raw.hints : 0, again: raw.again === true });
    for (const text of raw.log ? raw.log.split('.') : []) {
      let rest = text;
      let first = true;
      while (rest || first) {
        const m = TOKEN.exec(rest);
        const done = m && (first ? !/[!*]/.test(m[0][0]) && turn(p, m[0]) : also(p, m[0]));
        if (!done) {
          if (!first) undo(p);
          return kept();
        }
        rest = rest.slice(m[0].length);
        first = false;
      }
    }
    return kept();
  }
  function progress(kind, raw) {
    const kept = decode(kind, raw);
    if (!kept) return -1;
    const { g, turns } = kept.play;
    return g.founds.reduce((sum, f) => sum + g.piles[f].length, 0) * 5 + turns.length;
  }
  const timeOf = (ms) => (Number.isFinite(ms) && ms > 0 ? ms : 0);

  const listOf = (kind, option) => (Deals[kind] && Deals[kind][option]) || null;
  function checked(kind, option, deal) {
    const list = listOf(kind, option);
    return list ? list.includes(deal) : kind === 'freecell' && deal >= 1 && deal <= CLASSIC && deal !== NEVER;
  }
  const nth = (kind, option, n) => {
    const list = listOf(kind, option);
    if (list) return list[n % list.length];
    const deal = 1 + (n % CLASSIC);
    return deal === NEVER && kind === 'freecell' ? NEVER + 1 : deal;
  };

  function pick(kind, option, next = Math.random, but = 0) {
    const n = Math.floor(next() * 0xffffffff);
    const deal = nth(kind, option, n);
    return deal === but ? nth(kind, option, n + 1) : deal;
  }

  function dealFor({ kind, option, seed }) {
    const text = String(seed ?? '').trim();
    if (!text) return 0;
    if (/^[-+]?\d+(\.\d+)?$/.test(text)) {
      const n = Number(text);
      return Number.isInteger(n) && n >= 1 && n <= TOP ? n : 0;
    }
    let h = 2166136261;
    for (const c of `${kind} ${option} ${text}`) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    return nth(kind, option, (h ^ (h >>> 16)) >>> 0);
  }

  function stops(g) {
    const out = [];
    for (const t of g.cols) g.piles[t].forEach((c, i) => { if (g.up[c]) out.push({ pile: t, i }); });
    for (const p of [...g.cells, ...(g.kind === 'klondike' ? [...g.founds, 'waste'] : [])]) if (g.piles[p].length) out.push({ pile: p, i: g.piles[p].length - 1 });
    if (g.piles.stock && refusal(g) !== 'empty') out.push({ pile: 'stock', i: g.piles.stock.length - 1 });
    return out;
  }

  const goals = (g, from, i) => {
    const ids = lift(g, from, i);
    return [...g.cols, ...g.founds, ...g.cells].filter((to) => fits(g, ids, from, to)).map((to) => ({ pile: to, i: g.piles[to].length - 1 }));
  };

  function stepTo(list, at, way) {
    const o = list[at];
    const flat = way === 'left' || way === 'right';
    const sign = way === 'left' || way === 'up' ? -1 : 1;
    const along = (s) => (flat ? s.x - o.x : s.y - o.y) * sign;
    const off = (s) => Math.abs(flat ? s.y - o.y : s.x - o.x);
    const others = list.map((s, i) => ({ s, i })).filter((e) => e.i !== at);
    const near = (some, first, then) => some.sort((a, b) => first(a.s) - first(b.s) || then(a.s) - then(b.s) || a.i - b.i)[0];
    const ahead = others.filter((e) => along(e.s) > (flat ? 0.3 : 0.05));
    const mine = (e) => e.s.zone === o.zone;
    let to;
    if (flat) {
      const steps = (s) => Math.round(along(s) * 2);
      to = near(ahead.filter(mine), steps, off) || near(ahead.filter((e) => !mine(e)), off, along) || near(others.filter((e) => mine(e) && along(e.s) < -0.3), (s) => steps(s), off);
    } else {
      to = near(ahead.filter((e) => mine(e) && off(e.s) < 0.5), along, off) || near(ahead.filter((e) => !mine(e)), off, along) || near(ahead, off, along);
    }
    return to ? to.i : at;
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const two = (n) => String(n).padStart(2, '0');
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
  }

  globalThis.SolitaireModel = {
    KINDS, OPTIONS, NEVER, TOP, random, create, clone, key, keep, put, pile, headOf, lift, room, fits, token, act, refusal, won, targets, tap, due, reachable, plan, moves, hints,
    route, plain, after, lead, follow, quiet, begin, turn, also, undo, seen, encode, decode, progress, checked, pick, dealFor, stops, goals, stepTo, fmtTime, red, last
  };
})();
