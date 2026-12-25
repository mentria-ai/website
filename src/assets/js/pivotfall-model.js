(() => {
  'use strict';
  const SIZE = 12;
  const MOUTH = 2;
  const HIGH = SIZE + MOUTH;
  const FIRST = 6;
  const EVERY = 10;
  const N = 1;
  const E = 2;
  const S = 4;
  const W = 8;

  const KINDS = [
    { key: 'bar', box: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
    { key: 'block', box: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    { key: 'tee', box: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
    { key: 'ess', box: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    { key: 'zed', box: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
    { key: 'jay', box: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
    { key: 'ell', box: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] }
  ];

  const turned = (cells, box) => cells.map(([x, y]) => [box - 1 - y, x]);
  const linksOf = (cells) => {
    const has = (x, y) => cells.some(([a, b]) => a === x && b === y);
    return cells.map(([x, y]) => (has(x, y - 1) ? N : 0) | (has(x + 1, y) ? E : 0) | (has(x, y + 1) ? S : 0) | (has(x - 1, y) ? W : 0));
  };
  const FORMS = KINDS.map((k) => {
    const list = [k.cells];
    for (let r = 1; r < 4; r++) list.push(turned(list[r - 1], k.box));
    return list.map((cells) => {
      const links = linksOf(cells);
      return cells.map(([x, y], i) => ({ x, y, links: links[i] }));
    });
  });

  const NUDGES = [[0, 0], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, -2]];
  const LINE_POINTS = [0, 100, 250, 450, 700];
  const CHAIN_POINTS = 50;
  const BONUS_POINTS = 200;
  const REST = { slow: 500, held: 170, nudges: 14 };
  const SOFT = 40;

  const paceOf = (level) => Math.max(60, Math.round(800 * 0.9 ** (level - 1)));
  const empty = () => Array.from({ length: HIGH }, () => new Array(SIZE).fill(null));

  function random(seed) {
    let a = seed | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function fullRows(grid) {
    const rows = [];
    grid.forEach((row, y) => { if (row.every(Boolean)) rows.push(y); });
    return rows;
  }

  function clearRows(grid, rows) {
    const gone = new Set(rows);
    const kept = [];
    grid.forEach((row, y) => {
      if (gone.has(y)) return;
      kept.push({ from: y, row: row.map((c) => {
        if (!c) return null;
        let links = c.links;
        if (gone.has(y - 1)) links &= ~N;
        if (gone.has(y + 1)) links &= ~S;
        return { ...c, links };
      }) });
    });
    const falls = kept.map(({ from }) => ({ from, by: rows.filter((y) => y > from).length }));
    while (kept.length < grid.length) kept.unshift({ row: new Array(SIZE).fill(null) });
    return { grid: kept.map((k) => k.row), falls };
  }

  function rotateGrid(grid) {
    const next = empty();
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const c = grid[y + MOUTH][x];
        if (c) next[x + MOUTH][SIZE - 1 - y] = { ...c, links: ((c.links << 1) | (c.links >> 3)) & 15 };
      }
    }
    return next;
  }

  function settleGrid(grid) {
    const drop = grid.map((row) => row.map(() => 0));
    for (let x = 0; x < SIZE; x++) {
      let gaps = 0;
      for (let y = HIGH - 1; y >= 0; y--) {
        if (grid[y][x]) drop[y][x] = gaps;
        else gaps++;
      }
    }
    const next = empty();
    const moves = [];
    for (let y = 0; y < HIGH; y++) {
      for (let x = 0; x < SIZE; x++) {
        const c = grid[y][x];
        if (!c) continue;
        let links = c.links;
        if (links & E && drop[y][x + 1] !== drop[y][x]) links &= ~E;
        if (links & W && drop[y][x - 1] !== drop[y][x]) links &= ~W;
        next[y + drop[y][x]][x] = { ...c, links };
        moves.push({ x, y, by: drop[y][x] });
      }
    }
    return { grid: next, moves };
  }

  class Game {
    constructor({ seed = Date.now() } = {}) {
      this.rnd = random(seed);
      this.grid = empty();
      this.queue = [];
      this.hold = null;
      this.held = false;
      this.piece = null;
      this.score = 0;
      this.lines = 0;
      this.level = 1;
      this.left = FIRST;
      this.turned = 0;
      this.pieces = 0;
      this.chain = 0;
      this.fill();
    }
    get interval() {
      return this.turned ? EVERY : FIRST;
    }
    fill() {
      while (this.queue.length < 7) {
        const bag = KINDS.map((_, i) => i);
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(this.rnd() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        this.queue.push(...bag);
      }
    }
    enter(kind) {
      this.piece = { kind, r: 0, x: Math.floor((SIZE - KINDS[kind].box) / 2), y: 0, id: ++this.pieces };
      return this.piece;
    }
    spawn() {
      this.held = false;
      const kind = this.queue.shift();
      this.fill();
      return this.enter(kind);
    }
    swap() {
      if (!this.piece || this.held) return false;
      const out = this.piece.kind;
      const back = this.hold;
      this.hold = out;
      if (back === null) this.spawn();
      else this.enter(back);
      this.held = true;
      return true;
    }
    cells(p = this.piece) {
      return FORMS[p.kind][p.r].map((c) => ({ x: p.x + c.x, y: p.y + c.y, links: c.links }));
    }
    fits(p) {
      return FORMS[p.kind][p.r].every((c) => {
        const x = p.x + c.x;
        const y = p.y + c.y;
        return x >= 0 && x < SIZE && y >= 0 && y < HIGH && !this.grid[y][x];
      });
    }
    shift(dx) {
      const p = { ...this.piece, x: this.piece.x + dx };
      if (!this.fits(p)) return false;
      this.piece = p;
      return true;
    }
    sink() {
      const p = { ...this.piece, y: this.piece.y + 1 };
      if (!this.fits(p)) return false;
      this.piece = p;
      return true;
    }
    spin(way) {
      const { piece } = this;
      if (KINDS[piece.kind].key === 'block') return true;
      const r = (piece.r + (way > 0 ? 1 : 3)) % 4;
      for (const [nx, ny] of NUDGES) {
        const p = { ...piece, r, x: piece.x + nx * way, y: piece.y + ny };
        if (this.fits(p)) {
          this.piece = p;
          return true;
        }
      }
      return false;
    }
    landed() {
      return !this.fits({ ...this.piece, y: this.piece.y + 1 });
    }
    depth(p = this.piece) {
      let d = 0;
      while (this.fits({ ...p, y: p.y + d + 1 })) d++;
      return d;
    }
    lock() {
      const { piece } = this;
      const cells = this.cells();
      for (const c of cells) this.grid[c.y][c.x] = { kind: piece.kind, id: piece.id, links: c.links };
      this.piece = null;
      return cells;
    }
    clear(bonus = false) {
      const rows = fullRows(this.grid);
      const n = rows.length;
      if (!n) {
        if (!bonus) this.chain = 0;
        return null;
      }
      const before = this.grid;
      const { grid, falls } = clearRows(before, rows);
      this.grid = grid;
      if (!bonus) this.chain++;
      const points = (bonus ? n * BONUS_POINTS : LINE_POINTS[Math.min(n, 4)] + (this.chain - 1) * CHAIN_POINTS) * this.level;
      this.score += points;
      this.lines += n;
      this.left -= n;
      return { rows, before, falls, points, chain: bonus ? 1 : this.chain };
    }
    due() {
      return this.left <= 0;
    }
    pivot() {
      this.level++;
      this.turned++;
      this.left = Math.max(1, this.left + EVERY);
      const before = this.grid;
      const { grid, moves } = settleGrid(rotateGrid(before));
      this.grid = grid;
      return { before, moves, settled: grid, bonus: this.clear(true) };
    }
    ahead() {
      return settleGrid(rotateGrid(this.grid)).grid;
    }
    spilled() {
      return this.grid.slice(0, MOUTH).some((row) => row.some(Boolean));
    }
  }

  class Fall {
    constructor() {
      this.begin(null);
    }
    begin(piece, grace = 0) {
      this.wait = grace;
      this.fell = 0;
      this.rest = 0;
      this.setting = 0;
      this.nudges = 0;
      this.lowest = piece ? piece.y : 0;
    }
    touched(piece) {
      if (piece.y > this.lowest) {
        this.lowest = piece.y;
        this.nudges = 0;
      } else if (this.nudges >= REST.nudges) return;
      else this.nudges++;
      this.rest = 0;
      this.setting = 0;
    }
    step(game, dt, soft) {
      if (soft) this.wait = 0;
      if (this.wait > 0) {
        this.wait -= dt;
        return { rows: 0, land: false };
      }
      if (game.landed()) {
        const limit = soft ? REST.held : REST.slow;
        this.fell = 0;
        this.rest += dt;
        this.setting = Math.min(1, this.rest / limit);
        return { rows: 0, land: this.rest >= limit };
      }
      this.setting = 0;
      const pace = paceOf(game.level);
      const rate = soft ? Math.min(SOFT, pace) : pace;
      this.fell += dt;
      let rows = 0;
      while (this.fell >= rate && game.sink()) {
        this.fell -= rate;
        rows++;
        if (game.piece.y > this.lowest) {
          this.lowest = game.piece.y;
          this.nudges = 0;
          this.rest = 0;
        }
      }
      if (soft) game.score += rows;
      return { rows, land: false };
    }
  }

  function encode(game) {
    const { piece } = game;
    return {
      v: 1,
      grid: game.grid.map((row) => row.map((c) => (c ? `${c.kind}${c.links.toString(16)}` : '..')).join('')).join(''),
      queue: game.queue.slice(),
      hold: game.hold,
      held: game.held,
      piece: piece && { ...piece },
      score: game.score,
      lines: game.lines,
      level: game.level,
      left: game.left,
      turned: game.turned,
      pieces: game.pieces,
      chain: game.chain
    };
  }

  const whole = (n, low, high = Infinity) => Number.isInteger(n) && n >= low && n <= high;
  const kindOk = (k) => whole(k, 0, KINDS.length - 1);

  function decode(raw, seed = Date.now()) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    if (typeof raw.grid !== 'string' || !/^(?:\.\.|[0-6][0-9a-f])*$/.test(raw.grid) || raw.grid.length !== HIGH * SIZE * 2) return null;
    if (!Array.isArray(raw.queue) || raw.queue.length < 3 || raw.queue.length > 14 || !raw.queue.every(kindOk)) return null;
    if (raw.hold !== null && !kindOk(raw.hold)) return null;
    if (![raw.score, raw.lines, raw.turned, raw.pieces, raw.chain].every((n) => whole(n, 0))) return null;
    if (raw.level !== raw.turned + 1 || !whole(raw.left, -3, EVERY)) return null;
    const game = new Game({ seed });
    game.grid = Array.from({ length: HIGH }, (_, y) => Array.from({ length: SIZE }, (_c, x) => {
      const at = (y * SIZE + x) * 2;
      return raw.grid[at] === '.' ? null : { kind: Number(raw.grid[at]), id: 0, links: parseInt(raw.grid[at + 1], 16) };
    }));
    if (game.spilled()) return null;
    if (raw.piece !== null) {
      const p = raw.piece;
      if (!p || typeof p !== 'object' || !kindOk(p.kind) || !whole(p.r, 0, 3) || !whole(p.x, -3, SIZE) || !whole(p.y, -3, HIGH)) return null;
      const piece = { kind: p.kind, r: p.r, x: p.x, y: p.y, id: raw.pieces };
      if (!game.fits(piece)) return null;
      game.piece = piece;
    }
    const { hold, score, lines, level, left, turned: turns, pieces, chain } = raw;
    Object.assign(game, { hold, score, lines, level, left, pieces, chain, turned: turns, held: raw.held === true, queue: raw.queue.slice() });
    return game;
  }

  function progress(raw) {
    if (raw && raw.v > 1) return Infinity;
    return decode(raw) ? raw.score * 1000 + raw.pieces : -1;
  }

  const bestOf = (value) => (typeof value === 'number' && value > 0 && Number.isFinite(value) ? Math.floor(value) : 0);

  window.PivotModel = { SIZE, MOUTH, HIGH, FIRST, EVERY, KINDS, FORMS, N, E, S, W, Game, Fall, paceOf, random, encode, decode, progress, bestOf };
})();
