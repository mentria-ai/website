(() => {
  'use strict';
  const SIZES = {
    easy: { rows: 9, cols: 9, mines: 10 },
    medium: { rows: 14, cols: 14, mines: 32 },
    hard: { rows: 18, cols: 22, mines: 70 },
    extreme: { rows: 20, cols: 30, mines: 125 }
  };
  const known = (diff) => Object.prototype.hasOwnProperty.call(SIZES, diff);

  let map = { rows: 0, cols: 0, near: [] };
  function near(game, idx) {
    const { rows, cols } = game;
    if (map.rows === rows && map.cols === cols) return map.near[idx];
    map = { rows, cols, near: [] };
    for (let i = 0; i < rows * cols; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const list = [];
      for (let y = Math.max(0, r - 1); y <= Math.min(rows - 1, r + 1); y++) {
        for (let x = Math.max(0, c - 1); x <= Math.min(cols - 1, c + 1); x++) if (y !== r || x !== c) list.push(y * cols + x);
      }
      map.near.push(list);
    }
    return map.near[idx];
  }

  function create(diff) {
    const { rows, cols, mines } = SIZES[diff];
    const cells = Array.from({ length: rows * cols }, () => ({ mine: false, open: false, mark: '', n: 0 }));
    return { diff, rows, cols, mines, cells, started: false, over: null, hit: -1 };
  }

  function count(game) {
    game.cells.forEach((c, i) => { c.n = near(game, i).filter((j) => game.cells[j].mine).length; });
  }

  function lay(game, safeIdx, rand = Math.random) {
    const total = game.cells.length;
    const around = [safeIdx, ...near(game, safeIdx)];
    const keep = new Set(total - around.length >= game.mines ? around : [safeIdx]);
    const spots = [];
    for (let i = 0; i < total; i++) {
      game.cells[i].mine = false;
      if (!keep.has(i)) spots.push(i);
    }
    for (let k = 0; k < Math.min(game.mines, spots.length); k++) {
      const j = k + Math.floor(rand() * (spots.length - k));
      [spots[k], spots[j]] = [spots[j], spots[k]];
      game.cells[spots[k]].mine = true;
    }
    count(game);
  }

  function flood(game, starts) {
    const opened = [];
    const queue = [];
    const take = (i) => {
      const c = game.cells[i];
      if (c.open || c.mark === 'flag') return;
      c.open = true;
      c.mark = '';
      opened.push(i);
      queue.push(i);
    };
    starts.forEach(take);
    for (let k = 0; k < queue.length; k++) if (game.cells[queue[k]].n === 0) near(game, queue[k]).forEach(take);
    return opened;
  }

  function lose(game, idx) {
    game.over = 'lost';
    game.hit = idx;
    for (const c of game.cells) if (c.mine && c.mark !== 'flag') { c.open = true; c.mark = ''; }
    return { opened: [idx], hit: true, won: false };
  }

  function won(game) {
    if (game.cells.some((c) => !c.mine && !c.open)) return false;
    game.over = 'won';
    for (const c of game.cells) c.mark = c.mine ? 'flag' : '';
    return true;
  }

  function dig(game, idx, rand) {
    const cell = game.cells[idx];
    if (!cell || game.over || cell.open || cell.mark === 'flag') return { opened: [], hit: false, won: false };
    if (!game.started) {
      lay(game, idx, rand);
      game.started = true;
    }
    if (cell.mine) return lose(game, idx);
    const opened = flood(game, [idx]);
    return { opened, hit: false, won: won(game) };
  }

  function chord(game, idx) {
    const cell = game.cells[idx];
    const idle = { opened: [], hit: false, won: false, blocked: false };
    if (!cell || game.over || !cell.open || !cell.n) return idle;
    const around = near(game, idx);
    if (around.filter((j) => game.cells[j].mark === 'flag').length !== cell.n) return { ...idle, blocked: true };
    const shut = around.filter((j) => !game.cells[j].open && game.cells[j].mark !== 'flag');
    if (!shut.length) return idle;
    const bad = shut.find((j) => game.cells[j].mine);
    if (bad !== undefined) return { ...lose(game, bad), blocked: false };
    const opened = flood(game, shut);
    return { opened, hit: false, won: won(game), blocked: false };
  }

  function cycle(game, idx) {
    const cell = game.cells[idx];
    if (!cell || cell.open || game.over) return '';
    cell.mark = { '': 'flag', flag: 'q', q: '' }[cell.mark];
    return cell.mark;
  }

  const minesLeft = (game) => game.mines - game.cells.filter((c) => c.mark === 'flag').length;

  function encodeSave(game, elapsedMs, paused) {
    const cells = game.cells.map((c) => ((c.mine ? 1 : 0) | (c.open ? 2 : 0) | (c.mark === 'flag' ? 4 : 0) | (c.mark === 'q' ? 8 : 0)).toString(16)).join('');
    return { v: 1, diff: game.diff, cells, elapsed: Math.round(elapsedMs), paused: !!paused };
  }

  function decodeSave(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1 || !known(raw.diff) || typeof raw.cells !== 'string') return null;
    const game = create(raw.diff);
    if (raw.cells.length !== game.cells.length || /[^0-9a-f]/i.test(raw.cells)) return null;
    let mines = 0;
    let open = 0;
    for (const [i, c] of game.cells.entries()) {
      const v = parseInt(raw.cells[i], 16);
      c.mine = !!(v & 1);
      c.open = !!(v & 2);
      c.mark = c.open ? '' : v & 4 ? 'flag' : v & 8 ? 'q' : '';
      if (c.mine && c.open) return null;
      mines += c.mine;
      open += c.open;
    }
    if (mines !== game.mines || !open || open >= game.cells.length - mines) return null;
    count(game);
    game.started = true;
    return { game, elapsed: Number.isFinite(raw.elapsed) && raw.elapsed > 0 ? raw.elapsed : 0, paused: !!raw.paused };
  }

  const bits = (raw) => [...raw.cells].map((c) => parseInt(c, 16));
  function progress(raw) {
    if (!decodeSave(raw)) return -1;
    return bits(raw).reduce((sum, v) => sum + (v & 2 ? 1000 : v & 4 ? 1 : 0), 0);
  }
  const sameBoard = (game, raw) => typeof raw.cells === 'string' && raw.cells.length === game.cells.length && bits(raw).every((v, i) => !!(v & 1) === game.cells[i].mine);

  function bestRead(storeGet, lsGet, lsRemove, storeSet, diff) {
    const key = `msw_best_${diff}`;
    const old = `mentria_${key}`;
    const kept = storeGet ? storeGet(key) : null;
    if (kept !== null && kept !== undefined && Number.isFinite(Number(kept))) return Number(kept);
    const legacy = parseInt(lsGet(old), 10);
    if (Number.isNaN(legacy)) return null;
    if (storeSet) {
      storeSet(key, legacy);
      lsRemove(old);
    }
    return legacy;
  }

  const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  window.MinesModel = { SIZES, create, near, lay, dig, chord, cycle, minesLeft, encodeSave, decodeSave, progress, sameBoard, bestRead, fmtTime };
})();
