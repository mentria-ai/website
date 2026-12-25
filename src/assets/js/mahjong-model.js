(() => {
  'use strict';

  const row = (y, from, to, z) => {
    const list = [];
    for (let x = from; x <= to; x++) list.push([x * 2, y * 2, z]);
    return list;
  };
  const block = (x1, x2, y1, y2, z) => {
    const list = [];
    for (let y = y1; y <= y2; y++) list.push(...row(y, x1, x2, z));
    return list;
  };

  const SHAPES = {
    pebble: [
      ...row(0, 1, 4, 0), ...block(0, 5, 1, 3, 0), ...row(4, 1, 4, 0),
      ...row(1, 1.5, 3.5, 1), ...row(2, 1, 4, 1), ...row(3, 1.5, 3.5, 1),
      ...block(2, 3, 1.5, 2.5, 2)
    ],
    courtyard: [
      ...block(0, 7, 0, 1, 0), ...block(0, 1, 2, 4, 0), ...block(6, 7, 2, 4, 0), ...block(0, 7, 5, 6, 0), ...row(3, 3, 4, 0),
      ...block(0, 1, 0, 1, 1), ...block(6, 7, 0, 1, 1), ...block(0, 1, 5, 6, 1), ...block(6, 7, 5, 6, 1),
      ...row(0.5, 3, 4, 1), ...row(5.5, 3, 4, 1), ...row(3, 0.5, 0.5, 1), ...row(3, 6.5, 6.5, 1),
      ...row(0.5, 0.5, 0.5, 2), ...row(0.5, 6.5, 6.5, 2), ...row(5.5, 0.5, 0.5, 2), ...row(5.5, 6.5, 6.5, 2)
    ],
    hills: [
      ...row(0, 1, 3, 0), ...row(0, 6, 8, 0), ...block(0, 9, 1, 6, 0), ...row(7, 1, 3, 0), ...row(7, 6, 8, 0),
      ...block(1, 3, 1.5, 5.5, 1), ...block(6, 8, 1.5, 5.5, 1),
      ...block(1.5, 2.5, 2.5, 4.5, 2), ...block(6.5, 7.5, 2.5, 4.5, 2),
      ...row(3.5, 2, 2, 3), ...row(3.5, 7, 7, 3)
    ],
    turtle: [
      ...row(0, 1, 12, 0), ...row(1, 3, 10, 0), ...row(2, 2, 11, 0), ...block(1, 12, 3, 4, 0), ...row(5, 2, 11, 0), ...row(6, 3, 10, 0), ...row(7, 1, 12, 0),
      ...row(3.5, 0, 0, 0), ...row(3.5, 13, 14, 0),
      ...block(4, 9, 1, 6, 1), ...block(5, 8, 2, 5, 2), ...block(6, 7, 3, 4, 3), ...row(3.5, 6.5, 6.5, 4)
    ]
  };

  function shape(slots) {
    const above = [];
    const below = slots.map(() => []);
    const left = [];
    const right = [];
    slots.forEach(([x, y, z], i) => {
      above[i] = [];
      left[i] = [];
      right[i] = [];
      slots.forEach(([u, v, w], j) => {
        if (i === j || Math.abs(v - y) > 1) return;
        if (w > z && Math.abs(u - x) < 2) { above[i].push(j); below[j].push(i); }
        else if (w === z && u === x - 2) left[i].push(j);
        else if (w === z && u === x + 2) right[i].push(j);
      });
    });
    return { slots, n: slots.length, above, below, left, right };
  }

  const LAYOUTS = Object.entries(SHAPES).map(([key, slots]) => ({ key, ...shape(slots) }));
  const layoutOf = (key) => LAYOUTS.find((l) => l.key === key) || null;

  const FACES = [];
  for (const suit of ['dot', 'bam', 'chr']) for (let n = 1; n <= 9; n++) FACES.push(`${suit}${n}`);
  FACES.push('windE', 'windS', 'windW', 'windN', 'red', 'green', 'white', 'plum', 'orchid', 'mum', 'leaf', 'spring', 'summer', 'autumn', 'winter');
  const FACE = Object.fromEntries(FACES.map((key, i) => [key, i]));
  const KIND = FACES.map((key, i) => (i < 34 ? i : i < 38 ? 34 : 35));
  const QUADS = [];
  for (let k = 0; k < 34; k++) QUADS.push([k, k, k, k]);
  QUADS.push([34, 35, 36, 37], [38, 39, 40, 41]);

  function random(seed) {
    let a = seed | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(text) {
    let h = 1779033703 ^ text.length;
    for (let i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) | 0;
  }
  function mix(list, rnd) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  const none = (list, at) => { for (let k = 0; k < list.length; k++) if (at[list[k]] >= 0) return false; return true; };
  const covered = (s, at, i) => !none(s.above[i], at);
  const isFree = (s, at, i) => at[i] >= 0 && none(s.above[i], at) && (none(s.left[i], at) || none(s.right[i], at));
  function holders(s, at, i) {
    const up = s.above[i].filter((j) => at[j] >= 0);
    return up.length ? up : [...s.left[i], ...s.right[i]].filter((j) => at[j] >= 0);
  }
  function freeSlots(s, at) {
    const list = [];
    for (let i = 0; i < s.n; i++) if (isFree(s, at, i)) list.push(i);
    return list;
  }
  function byKind(list, kindOf) {
    const groups = Array.from({ length: 36 }, () => []);
    list.forEach((item) => groups[kindOf(item)].push(item));
    return groups.filter((g) => g.length);
  }
  const same = (faces, t, u) => KIND[faces[t]] === KIND[faces[u]];
  function openPairs(s, at, faces) {
    const out = [];
    byKind(freeSlots(s, at), (i) => KIND[faces[at[i]]]).forEach((l) => { for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) out.push([l[a], l[b]]); });
    return out;
  }

  function strip(s, used, rnd) {
    const at = Int16Array.from({ length: s.n }, (_, i) => (used[i] ? 0 : -1));
    const order = [];
    let left = 0;
    for (let i = 0; i < s.n; i++) if (at[i] >= 0) left++;
    while (left) {
      const open = freeSlots(s, at);
      if (open.length < 2) return null;
      const a = open.splice(Math.floor(rnd() * open.length), 1)[0];
      const b = open[Math.floor(rnd() * open.length)];
      at[a] = -1;
      at[b] = -1;
      order.push([a, b]);
      left -= 2;
    }
    return order;
  }
  function stripSome(s, used, rnd, tries) {
    for (let k = 0; k < tries; k++) {
      const order = strip(s, used, rnd);
      if (order) return order;
    }
    return null;
  }
  const stripAll = (s, rnd) => stripSome(s, new Array(s.n).fill(true), rnd, Infinity);

  function newDeal({ layout, seed }) {
    const s = layoutOf(layout);
    if (!s) throw new Error(`No layout called ${layout}`);
    const rnd = random(hash(`${layout} ${seed}`));
    const quads = mix([...QUADS], rnd).slice(0, s.n / 4);
    const pairs = mix(quads.flatMap((q) => { const m = mix([...q], rnd); return [[m[0], m[1]], [m[2], m[3]]]; }), rnd);
    const order = stripAll(s, rnd);
    const faces = new Array(s.n);
    order.forEach(([a, b], k) => { [faces[a], faces[b]] = pairs[k]; });
    return { layout, seed, faces, at: faces.map((f, i) => i), order };
  }

  function shuffle(s, at, faces, rnd) {
    const groups = byKind(at.filter((t) => t >= 0), (t) => KIND[faces[t]]);
    const pairs = mix(groups.flatMap((g) => { const m = mix(g, rnd); const out = []; for (let k = 0; k + 1 < m.length; k += 2) out.push([m[k], m[k + 1]]); return out; }), rnd);
    let order = stripSome(s, at.map((t) => t >= 0), rnd, 400);
    const moved = !order;
    if (moved) order = stripAll(s, rnd).slice(-pairs.length);
    const next = new Array(s.n).fill(-1);
    order.forEach(([a, b], k) => { [next[a], next[b]] = pairs[k]; });
    return { at: next, order, moved };
  }

  const PAIRINGS = [[1, 2, 3], [2, 1, 3], [3, 1, 2]];
  const LOW = Array.from({ length: 36 }, (_, k) => (k < 30 ? 1 << k : 0));
  const HIGH = Array.from({ length: 36 }, (_, k) => (k < 30 ? 0 : 1 << (k - 30)));
  function seeker(s, at, faces, rnd) {
    const { n, above, below, left, right } = s;
    const kind = new Int8Array(n).fill(-1);
    const sets = Array.from({ length: 36 }, () => []);
    at.forEach((t, i) => { if (t >= 0) { kind[i] = KIND[faces[t]]; sets[kind[i]].push(i); } });
    const load = (lists) => Uint8Array.from(lists, (l, i) => (kind[i] < 0 ? 0 : l.filter((j) => kind[j] >= 0).length));
    const [up0, lo0, ro0] = [above, left, right].map(load);
    const up = new Uint8Array(n);
    const lo = new Uint8Array(n);
    const ro = new Uint8Array(n);
    const gone = new Uint8Array(n);
    const mate = new Int16Array(n);
    const plain = new Int16Array(n).fill(-1);
    sets.forEach((l) => { if (l.length === 2) { [plain[l[1]], plain[l[0]]] = l; } });
    const fours = sets.filter((l) => l.length === 4);
    const heat = new Float64Array(36);
    const work = [];
    let order = [];
    let low = 0;
    let high = 0;
    let runs = 0;
    let fuel = 0;

    const open = (i) => !gone[i] && !up[i] && (!lo[i] || !ro[i]);
    const wake = (i) => { if (kind[i] >= 0 && open(i)) work.push(i); };
    function lift(i) {
      gone[i] = 1;
      for (const j of below[i]) { up[j]--; wake(j); }
      for (const j of right[i]) { lo[j]--; wake(j); }
      for (const j of left[i]) { ro[j]--; wake(j); }
    }
    function stray() {
      for (let q = fours.length - 1; q >= 0; q--) {
        const l = fours[q];
        if (mate[l[0]] >= 0) continue;
        let out = 0;
        let next = -1;
        for (const t of l) if (gone[t]) out++; else if (open(t)) next = t;
        if (out && next >= 0) return next;
      }
      return -1;
    }
    function blame() {
      low = 0;
      high = 0;
      for (const l of fours) {
        if (mate[l[0]] < 0 || (gone[l[0]] && gone[l[1]] && gone[l[2]] && gone[l[3]])) continue;
        low |= LOW[kind[l[0]]];
        high |= HIGH[kind[l[0]]];
      }
      return null;
    }
    function run(plan) {
      runs++;
      up.set(up0);
      lo.set(lo0);
      ro.set(ro0);
      mate.set(plan);
      gone.fill(0);
      work.length = 0;
      order = [];
      const bent = [];
      let rest = 0;
      for (let i = 0; i < n; i++) if (kind[i] >= 0) { rest++; wake(i); }
      for (;;) {
        while (work.length) {
          const i = work.pop();
          if (gone[i]) continue;
          let j = mate[i];
          if (j < 0) {
            let out = 0;
            for (const t of sets[kind[i]]) if (gone[t]) out++; else if (t !== i && open(t)) j = t;
            if (j < 0 || out & 1) continue;
          } else if (gone[j] || !open(j)) continue;
          lift(i);
          lift(j);
          order.push([i, j]);
          rest -= 2;
        }
        if (!rest) return bent;
        const i = stray();
        if (i < 0) return blame();
        if (!bent.includes(kind[i])) bent.push(kind[i]);
        lift(i);
        rest--;
      }
    }
    function settle(plan, k, [a, b, c]) {
      const next = plan.slice();
      const l = sets[k];
      next[l[0]] = l[a];
      next[l[a]] = l[0];
      next[l[b]] = l[c];
      next[l[c]] = l[b];
      return next;
    }
    const blamed = (k) => (low & LOW[k]) | (high & HIGH[k]);
    function* dig(plan, bent) {
      const k = bent.reduce((best, now, i) => (heat[now] * 100 + i >= heat[best] * 100 + bent.indexOf(best) ? now : best));
      const kids = [];
      let a = 0;
      let b = 0;
      for (const pairing of PAIRINGS) {
        const next = settle(plan, k, pairing);
        const more = run(next);
        if (more && !more.length) return true;
        if (more) kids.push([next, more, rnd()]);
        else {
          if (!blamed(k)) return false;
          heat[k]++;
          a |= low;
          b |= high;
        }
        yield;
      }
      kids.sort((u, v) => u[1].length - v[1].length || u[2] - v[2]);
      for (const [next, more] of kids) {
        if (yield* dig(next, more)) return true;
        if (runs > fuel || !blamed(k)) return false;
        heat[k]++;
        a |= low;
        b |= high;
      }
      low = a & ~LOW[k];
      high = b & ~HIGH[k];
      return false;
    }
    function* search() {
      const bent = run(plain);
      if (!bent) return null;
      if (!bent.length) return order;
      for (let size = 100; ; size *= 1.2) {
        fuel = runs + size;
        if (yield* dig(plain, bent)) return order;
        if (runs <= fuel) return null;
      }
    }
    const path = search();
    return { step() { const r = path.next(); return r.done ? r.value : undefined; } };
  }

  function check(s, at, faces, order) {
    const now = [...at];
    for (const [a, b] of order) {
      if (a === b || !isFree(s, now, a) || !isFree(s, now, b) || !same(faces, now[a], now[b])) return false;
      now[a] = -1;
      now[b] = -1;
    }
    return now.every((t) => t < 0);
  }

  function follow(s, at, faces, way, a, b) {
    const i = way.findIndex((p) => p.includes(a));
    const j = way.findIndex((p) => p.includes(b));
    if (i < 0 || j < 0) return null;
    const rest = way.filter((p, k) => k !== i && k !== j);
    if (i === j) return rest;
    const other = (p, slot) => (p[0] === slot ? p[1] : p[0]);
    const pair = [other(way[i], a), other(way[j], b)];
    for (let k = Math.max(i, j) - 1; k <= rest.length; k++) {
      const next = [...rest.slice(0, k), pair, ...rest.slice(k)];
      if (check(s, at, faces, next)) return next;
    }
    return null;
  }

  const WAYS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  function step(list, from, way) {
    const [sx, sy] = WAYS[way];
    const here = list[from];
    let best = from;
    let least = Infinity;
    list.forEach((t, i) => {
      const along = (t.x - here.x) * sx + (t.y - here.y) * sy;
      const across = Math.abs((t.x - here.x) * sy) + Math.abs((t.y - here.y) * sx);
      if (i === from) return;
      const tier = along <= 0 ? 1000 : across > along ? 500 : 0;
      const far = tier + along + across * 1.4;
      if (far < least) { least = far; best = i; }
    });
    return best;
  }

  const whole = (v) => Number.isInteger(v) && v >= 0;
  const flat = (way) => way.flat();
  function wayOf(s, at, faces, list) {
    if (!Array.isArray(list) || !list.length || list.length % 2 || !list.every((v) => whole(v) && v < s.n)) return null;
    const way = [];
    for (let k = 0; k < list.length; k += 2) way.push([list[k], list[k + 1]]);
    return check(s, at, faces, way) ? way : null;
  }
  function encodeSave(g) {
    return {
      v: 1, layout: g.layout, seed: g.seed, faces: [...g.faces],
      past: g.past.map((p) => (p.to ? [...p.to] : p.pair.map(([slot]) => slot))),
      ways: g.past.flatMap((p, i) => (p.way ? [[i, ...flat(p.way)]] : [])),
      way: g.way ? flat(g.way) : null,
      ms: Math.round(g.ms), hints: g.hints, shuffles: g.shuffles, again: !!g.again
    };
  }
  function decodeSave(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1 || !Array.isArray(raw.faces) || !Array.isArray(raw.past)) return null;
    const s = layoutOf(raw.layout);
    if (!s || raw.faces.length !== s.n || !raw.faces.every((f) => whole(f) && f < FACES.length)) return null;
    if (!whole(raw.ms) || !whole(raw.hints) || !whole(raw.shuffles)) return null;
    const faces = [...raw.faces];
    if (byKind(faces, (f) => KIND[f]).some((g) => g.length !== 4)) return null;
    const ways = new Map((Array.isArray(raw.ways) ? raw.ways : []).filter(Array.isArray).map(([i, ...list]) => [i, list]));
    let at = faces.map((f, i) => i);
    const past = [];
    for (const [k, p] of raw.past.entries()) {
      if (!Array.isArray(p) || !p.every(Number.isInteger)) return null;
      const way = wayOf(s, at, faces, ways.get(k));
      if (p.length === 2) {
        const [a, b] = p;
        if (a === b || !isFree(s, at, a) || !isFree(s, at, b) || !same(faces, at[a], at[b])) return null;
        past.push({ pair: [[a, at[a]], [b, at[b]]], way });
        at[a] = -1;
        at[b] = -1;
      } else {
        const here = new Set(at.filter((t) => t >= 0));
        const there = p.filter((t) => t >= 0);
        if (p.length !== s.n || there.length !== here.size || new Set(there).size !== here.size || !there.every((t) => here.has(t))) return null;
        past.push({ from: at, to: [...p], way });
        at = [...p];
      }
    }
    if (at.every((t) => t < 0)) return null;
    return { layout: s.key, seed: raw.seed, faces, at, past, way: wayOf(s, at, faces, raw.way), ms: raw.ms, hints: raw.hints, shuffles: raw.shuffles, again: raw.again === true };
  }

  function progress(raw) {
    const kept = decodeSave(raw);
    return kept ? kept.past.filter((p) => p.pair).length : -1;
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const two = (v) => String(v).padStart(2, '0');
    const h = Math.floor(s / 3600);
    return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
  }

  window.MahjongModel = { LAYOUTS, layoutOf, shape, FACES, FACE, KIND, random, isFree, covered, holders, freeSlots, openPairs, same, newDeal, shuffle, seeker, check, follow, step, encodeSave, decodeSave, progress, fmtTime };
})();
