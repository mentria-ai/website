(() => {
  'use strict';
  const build = () => {
    const FULL = 511;
    const COUNT = new Uint8Array(512);
    const LOW = new Uint8Array(512);
    for (let m = 1; m < 512; m++) {
      COUNT[m] = COUNT[m >> 1] + (m & 1);
      LOW[m] = m & 1 ? 1 : LOW[m >> 1] + 1;
    }
    const range = (n) => Array.from({ length: n }, (_, k) => k);
    const rowOf = (i) => Math.floor(i / 9);
    const colOf = (i) => i % 9;
    const boxOf = (i) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
    const rows = range(9).map((k) => range(9).map((i) => k * 9 + i));
    const cols = range(9).map((k) => range(9).map((i) => i * 9 + k));
    const boxes = range(9).map((k) => range(81).filter((i) => boxOf(i) === k));
    const lines = [...rows, ...cols];
    const units = [...lines, ...boxes];
    const peers = range(81).map((i) => range(81).filter((j) => j !== i && (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || boxOf(j) === boxOf(i))));
    const sees = range(81).map((i) => { const s = new Uint8Array(81); peers[i].forEach((j) => { s[j] = 1; }); return s; });

    function random(seed) {
      let a = seed | 0;
      return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    function shuffle(list, rnd) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    }

    const used = [new Uint16Array(9), new Uint16Array(9), new Uint16Array(9)];
    const grid = new Uint8Array(81);
    const open = new Uint8Array(81);
    function search(start, limit, rnd, keep) {
      const [r, c, b] = used;
      r.fill(0); c.fill(0); b.fill(0);
      let n = 0;
      for (let i = 0; i < 81; i++) {
        const v = start[i];
        grid[i] = v;
        if (!v) { open[n++] = i; continue; }
        const m = 1 << (v - 1);
        r[rowOf(i)] |= m; c[colOf(i)] |= m; b[boxOf(i)] |= m;
      }
      let found = 0;
      const step = (left) => {
        if (!left) { found++; if (keep && found === 1) keep.set(grid); return found >= limit; }
        let best = 10; let at = 0; let mask = 0;
        for (let k = 0; k < left; k++) {
          const i = open[k];
          const m = FULL & ~(r[rowOf(i)] | c[colOf(i)] | b[boxOf(i)]);
          const q = COUNT[m];
          if (q < best) { best = q; at = k; mask = m; if (q < 2) break; }
        }
        if (!best) return false;
        const i = open[at];
        open[at] = open[left - 1];
        const x = rowOf(i); const y = colOf(i); const z = boxOf(i);
        let order = null;
        if (rnd) order = shuffle(range(9).filter((d) => mask & (1 << d)), rnd);
        for (let k = 0; mask; k++) {
          const bit = order ? 1 << order[k] : mask & -mask;
          mask &= ~bit;
          grid[i] = LOW[bit];
          r[x] |= bit; c[y] |= bit; b[z] |= bit;
          const stop = step(left - 1);
          r[x] &= ~bit; c[y] &= ~bit; b[z] &= ~bit;
          if (stop) return true;
        }
        grid[i] = 0;
        open[left - 1] = open[at];
        open[at] = i;
        return false;
      };
      step(n);
      return found;
    }

    const val = new Uint8Array(81);
    const cand = new Uint16Array(81);
    let left = 0;
    function begin(puzzle) {
      left = 81;
      cand.fill(FULL);
      val.fill(0);
      for (let i = 0; i < 81; i++) if (puzzle[i]) put(i, puzzle[i]);
    }
    function put(i, d) {
      val[i] = d;
      cand[i] = 0;
      left--;
      const keep = ~(1 << (d - 1));
      for (const j of peers[i]) cand[j] &= keep;
    }
    function strike(cells, mask, skip) {
      let hit = false;
      for (const i of cells) if (cand[i] & mask && !skip.includes(i)) { cand[i] &= ~mask; hit = true; }
      return hit;
    }
    function strikeSeen(list, bit, skip) {
      let hit = false;
      for (const i of peers[list[0]]) {
        if (!(cand[i] & bit) || skip.includes(i)) continue;
        if (list.every((j) => sees[i][j])) { cand[i] &= ~bit; hit = true; }
      }
      return hit;
    }

    function nakedSingle() {
      let hit = false;
      for (let i = 0; i < 81; i++) if (COUNT[cand[i]] === 1) { put(i, LOW[cand[i]]); hit = true; }
      return hit;
    }
    function hiddenSingle() {
      let hit = false;
      for (const u of units) {
        let once = 0; let more = 0;
        for (const i of u) { more |= once & cand[i]; once |= cand[i]; }
        once &= ~more;
        if (!once) continue;
        for (const i of u) { const m = cand[i] & once; if (m) { put(i, LOW[m]); hit = true; } }
      }
      return hit;
    }
    function pointing() {
      let hit = false;
      for (const u of boxes) for (let d = 0; d < 9; d++) {
        const bit = 1 << d;
        const at = u.filter((i) => cand[i] & bit);
        if (at.length < 2 || at.length > 3) continue;
        if (at.every((i) => rowOf(i) === rowOf(at[0]))) hit = strike(rows[rowOf(at[0])], bit, at) || hit;
        else if (at.every((i) => colOf(i) === colOf(at[0]))) hit = strike(cols[colOf(at[0])], bit, at) || hit;
      }
      return hit;
    }
    function boxLine() {
      let hit = false;
      for (const u of lines) for (let d = 0; d < 9; d++) {
        const bit = 1 << d;
        const at = u.filter((i) => cand[i] & bit);
        if (at.length < 2 || at.length > 3) continue;
        if (at.every((i) => boxOf(i) === boxOf(at[0]))) hit = strike(boxes[boxOf(at[0])], bit, at) || hit;
      }
      return hit;
    }
    function choose(list, size, fn) {
      const out = [];
      const go = (from) => {
        if (out.length === size) return fn(out);
        for (let k = from; k <= list.length - size + out.length; k++) {
          out.push(list[k]);
          if (go(k + 1)) return true;
          out.pop();
        }
        return false;
      };
      return go(0);
    }
    const naked = (size) => () => units.some((u) => choose(u.filter((i) => cand[i] && COUNT[cand[i]] <= size), size, (at) => {
      const mask = at.reduce((m, i) => m | cand[i], 0);
      return COUNT[mask] === size && strike(u, mask, at);
    }));
    const hidden = (size) => () => units.some((u) => {
      const spots = [];
      for (let d = 0; d < 9; d++) {
        let m = 0;
        for (let k = 0; k < 9; k++) if (cand[u[k]] & (1 << d)) m |= 1 << k;
        if (m && COUNT[m] <= size) spots.push([1 << d, m]);
      }
      return choose(spots, size, (at) => {
        let where = 0; let mask = 0;
        for (const [bit, m] of at) { mask |= bit; where |= m; }
        if (COUNT[where] !== size) return false;
        let hit = false;
        for (let k = 0; k < 9; k++) if (where & (1 << k) && cand[u[k]] & ~mask) { cand[u[k]] &= mask; hit = true; }
        return hit;
      });
    });
    const fish = (size) => () => {
      for (let d = 0; d < 9; d++) {
        const bit = 1 << d;
        for (const [base, cover] of [[rows, cols], [cols, rows]]) {
          const lists = [];
          base.forEach((u, k) => {
            let m = 0;
            for (let x = 0; x < 9; x++) if (cand[u[x]] & bit) m |= 1 << x;
            if (COUNT[m] >= 2 && COUNT[m] <= size) lists.push([k, m]);
          });
          if (choose(lists, size, (at) => {
            const m = at.reduce((q, [, p]) => q | p, 0);
            if (COUNT[m] !== size) return false;
            const on = at.map(([k]) => k);
            let hit = false;
            for (let x = 0; x < 9; x++) {
              if (!(m & (1 << x))) continue;
              for (let y = 0; y < 9; y++) {
                const i = cover[x][y];
                if (!on.includes(y) && cand[i] & bit) { cand[i] &= ~bit; hit = true; }
              }
            }
            return hit;
          })) return true;
        }
      }
      return false;
    };
    function xyWing() {
      for (let i = 0; i < 81; i++) {
        if (COUNT[cand[i]] !== 2) continue;
        const arms = peers[i].filter((j) => COUNT[cand[j]] === 2 && COUNT[cand[j] & cand[i]] === 1);
        for (let a = 0; a < arms.length; a++) for (let b = a + 1; b < arms.length; b++) {
          const p = cand[arms[a]]; const q = cand[arms[b]];
          const z = p & q & ~cand[i];
          if (z && (p | q | cand[i]) === (z | cand[i]) && (p & cand[i]) !== (q & cand[i]) && strikeSeen([arms[a], arms[b]], z, [i])) return true;
        }
      }
      return false;
    }
    function xyzWing() {
      for (let i = 0; i < 81; i++) {
        if (COUNT[cand[i]] !== 3) continue;
        const arms = peers[i].filter((j) => COUNT[cand[j]] === 2 && !(cand[j] & ~cand[i]));
        for (let a = 0; a < arms.length; a++) for (let b = a + 1; b < arms.length; b++) {
          const z = cand[arms[a]] & cand[arms[b]];
          if (COUNT[z] === 1 && strikeSeen([arms[a], arms[b], i], z, [])) return true;
        }
      }
      return false;
    }
    function pairsOf(bit) {
      const links = [];
      for (const u of units) {
        const at = u.filter((i) => cand[i] & bit);
        if (at.length === 2 && !links.some(([a, b]) => a === at[0] && b === at[1])) links.push(at);
      }
      return links;
    }
    function colouring() {
      for (let d = 0; d < 9; d++) {
        const bit = 1 << d;
        const links = pairsOf(bit);
        const hue = new Uint8Array(81);
        for (const [root] of links) {
          if (hue[root]) continue;
          const sides = [[root], []];
          hue[root] = 1;
          for (let grew = true; grew;) {
            grew = false;
            for (const [a, b] of links) for (const [p, q] of [[a, b], [b, a]]) {
              const side = sides.findIndex((s) => s.includes(p));
              if (side < 0 || hue[q]) continue;
              hue[q] = 1;
              sides[1 - side].push(q);
              grew = true;
            }
          }
          for (const side of sides) if (side.some((a) => side.some((b) => sees[a][b]))) { side.forEach((i) => { cand[i] &= ~bit; }); return true; }
          let hit = false;
          for (let i = 0; i < 81; i++) if (cand[i] & bit && !sides[0].includes(i) && !sides[1].includes(i) && sides.every((s) => s.some((j) => sees[i][j]))) { cand[i] &= ~bit; hit = true; }
          if (hit) return true;
        }
      }
      return false;
    }
    function linkedPairs() {
      for (let d = 0; d < 9; d++) {
        const bit = 1 << d;
        const links = pairsOf(bit).flatMap(([a, b]) => [[a, b], [b, a]]);
        for (const [a, b] of links) for (const [c, e] of links) {
          if (a === c || a === e || b === c || b === e || !sees[b][c]) continue;
          if (strikeSeen([a, e], bit, [b, c])) return true;
        }
      }
      return false;
    }
    const LEVELS = ['easy', 'medium', 'hard', 'expert'];
    const GIVEN = [40, 32, 28, 24];
    const LADDER = [
      [1, 'nakedSingle', nakedSingle], [1, 'hiddenSingle', hiddenSingle],
      [2, 'pointing', pointing], [2, 'boxLine', boxLine], [2, 'nakedPair', naked(2)], [2, 'hiddenPair', hidden(2)],
      [3, 'nakedTriple', naked(3)], [3, 'hiddenTriple', hidden(3)], [3, 'xWing', fish(2)], [3, 'linkedPairs', linkedPairs], [3, 'nakedQuad', naked(4)], [3, 'hiddenQuad', hidden(4)],
      [4, 'xyWing', xyWing], [4, 'xyzWing', xyzWing], [4, 'swordfish', fish(3)], [4, 'colouring', colouring]
    ];

    function solve(puzzle, top = LEVELS.length) {
      begin(puzzle);
      const used = new Set();
      let rung = 1;
      while (left) {
        const move = LADDER.find(([r, , run]) => r <= top && run());
        if (!move) break;
        used.add(move[1]);
        rung = Math.max(rung, move[0]);
      }
      return { solved: !left, rung, techniques: LADDER.map(([, name]) => name).filter((name) => used.has(name)), values: Array.from(val), marks: Array.from(cand) };
    }
    const countSolutions = (puzzle, limit = 2) => search(puzzle, limit);
    function grade(puzzle) {
      if (countSolutions(puzzle, 2) !== 1) return { level: null, solved: false, techniques: [], solution: null };
      const { solved, rung, techniques } = solve(puzzle);
      const solution = new Uint8Array(81);
      search(puzzle, 1, null, solution);
      return { level: solved ? LEVELS[rung - 1] : null, solved, techniques, solution: Array.from(solution) };
    }

    function dig(target, rnd) {
      const solution = new Uint8Array(81);
      search(new Uint8Array(81), 1, rnd, solution);
      const puzzle = Uint8Array.from(solution);
      let givens = 81;
      for (const i of shuffle(range(41), rnd)) {
        if (givens <= target) break;
        const j = 80 - i;
        puzzle[i] = 0;
        puzzle[j] = 0;
        if (search(puzzle, 2) === 1) givens -= i === j ? 1 : 2;
        else {
          puzzle[i] = solution[i];
          puzzle[j] = solution[j];
        }
      }
      return { puzzle, solution, givens };
    }
    function seedFor(text) {
      let h = 2166136261;
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return h ^ (h >>> 16);
    }
    function newPuzzle({ level, seed } = {}) {
      const rung = LEVELS.indexOf(level) + 1;
      if (!rung) throw new RangeError(`unknown level ${level}`);
      if (seed === undefined || seed === null || seed === '') throw new TypeError('a seed is needed');
      const rnd = random(seedFor(`${level} ${seed}`));
      for (;;) {
        const { puzzle, solution, givens } = dig(GIVEN[rung - 1], rnd);
        const done = solve(puzzle, rung);
        if (done.solved && done.rung === rung) return { level, seed, puzzle: Array.from(puzzle), solution: Array.from(solution), givens, techniques: done.techniques };
      }
    }
    return { LEVELS, newPuzzle, grade, solve, countSolutions };
  };

  const maker = build();

  const PATIENCE = 2000;
  function hire() {
    const jobs = new Map();
    let worker = null;
    let count = 0;
    let timer = 0;
    const watch = () => {
      clearTimeout(timer);
      timer = jobs.size ? setTimeout(quit, PATIENCE) : 0;
    };
    const alone = (job) => { try { job.done(maker.newPuzzle(job.ask)); } catch (e) { job.fail(e); } };
    const quit = () => {
      if (worker) worker.terminate();
      worker = null;
      const list = [...jobs.values()];
      jobs.clear();
      watch();
      list.forEach((job, k) => { if (k) setTimeout(alone, k, job); else alone(job); });
    };
    try {
      const url = URL.createObjectURL(new Blob([`const maker = (${build})();\nonmessage = (e) => postMessage({ id: e.data.id, made: maker.newPuzzle(e.data.ask) });`], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = (e) => {
        const job = jobs.get(e.data.id);
        jobs.delete(e.data.id);
        watch();
        if (job) job.done(e.data.made);
      };
      worker.onerror = (e) => { e.preventDefault(); quit(); };
    } catch (e) { worker = null; }
    return {
      make: (ask) => new Promise((done, fail) => {
        const job = { ask, done, fail };
        if (!worker) { alone(job); return; }
        jobs.set(++count, job);
        if (jobs.size === 1) watch();
        worker.postMessage({ id: count, ask });
      })
    };
  }

  window.SudokuMaker = { ...maker, hire };
})();
