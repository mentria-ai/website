(() => {
  'use strict';
  const LEVELS = ['easy', 'medium', 'hard', 'expert'];
  const SHOWS = ['live', 'check', 'off'];
  const HINTS = 3;
  const LIMIT = 3;
  const ALL = Array.from({ length: 81 }, (_, i) => i);
  const rowOf = (i) => Math.floor(i / 9);
  const colOf = (i) => i % 9;
  const boxOf = (i) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
  const gap = (a, b) => Math.hypot(rowOf(a) - rowOf(b), colOf(a) - colOf(b));

  const units = [['row', rowOf], ['column', colOf], ['box', boxOf]].flatMap(([kind, of]) => Array.from({ length: 9 }, (_, k) => ({ kind, cells: ALL.filter((i) => of(i) === k) })));
  const unitsOf = ALL.map((i) => units.filter((u) => u.cells.includes(i)));
  const peers = unitsOf.map((list, i) => [...new Set(list.flatMap((u) => u.cells))].filter((j) => j !== i));
  const none = (v) => new Array(81).fill(v);

  function create({ puzzle, solution }) {
    return { sol: solution.slice(), puzzle: puzzle.slice(), val: puzzle.slice(), given: puzzle.map((v) => v > 0), hint: none(false), note: none(0), flag: none(false) };
  }
  const copy = (g) => ({ ...g, val: g.val.slice(), hint: g.hint.slice(), note: g.note.slice(), flag: g.flag.slice() });

  function put(g, i, d) {
    g.val[i] = d;
    g.note[i] = 0;
    g.flag[i] = false;
    if (d) for (const j of peers[i]) g.note[j] &= ~(1 << d);
  }

  function marks(g, show) {
    const wrong = none(false);
    const clash = none(false);
    if (show === 'off') return { wrong, clash };
    for (const i of ALL) if (g.val[i] && !g.given[i]) wrong[i] = show === 'live' ? g.val[i] !== g.sol[i] : g.flag[i];
    for (const i of ALL) if (wrong[i]) for (const j of peers[i]) if (g.val[j] === g.val[i] && !wrong[j]) clash[j] = true;
    return { wrong, clash };
  }

  function finished(g, i, show) {
    return unitsOf[i].filter((u) => {
      const seen = new Set(u.cells.map((j) => g.val[j]));
      return seen.size === 9 && !seen.has(0) && (show !== 'live' || u.cells.every((j) => g.val[j] === g.sol[j]));
    });
  }

  const full = (g) => g.val.every(Boolean);
  const solved = (g) => g.val.every((v, i) => v === g.sol[i]);
  function counts(g) {
    const n = new Array(10).fill(0);
    g.val.forEach((v) => { n[v]++; });
    return n;
  }
  function hintSpot(g, sel) {
    if (sel >= 0 && g.val[sel] !== g.sol[sel]) return sel;
    const empty = g.val.indexOf(0);
    return empty >= 0 ? empty : ALL.findIndex((i) => g.val[i] !== g.sol[i]);
  }
  const beaten = (s) => s.lost >= LIMIT && !s.free;

  function packUndo(list, now) {
    let next = now;
    return list.slice().reverse().map(({ g, sel }) => {
      const after = next;
      next = g;
      return ALL.filter((i) => g.val[i] !== after.val[i] || g.note[i] !== after.note[i] || g.hint[i] !== after.hint[i] || g.flag[i] !== after.flag[i])
        .reduce((step, i) => step.concat(i, g.val[i], g.note[i], (g.hint[i] ? 1 : 0) + (g.flag[i] ? 2 : 0)), [sel]);
    });
  }
  function readUndo(raw, now) {
    if (!Array.isArray(raw)) return [];
    const list = [];
    let next = now;
    for (const step of raw) {
      if (!Array.isArray(step) || step.length % 4 !== 1 || !step.every(Number.isInteger) || step[0] < -1 || step[0] > 80) return [];
      const g = copy(next);
      for (let k = 1; k < step.length; k += 4) {
        const [i, v, note, bits] = step.slice(k, k + 4);
        if (i < 0 || i > 80 || g.given[i] || v < 0 || v > 9 || note < 0 || note > 1022 || note % 2 || bits < 0 || bits > 3) return [];
        g.val[i] = v;
        g.note[i] = note;
        g.hint[i] = !!(bits & 1);
        g.flag[i] = !!(bits & 2);
      }
      list.unshift({ g, sel: step[0] });
      next = g;
    }
    return list;
  }

  function encodeSave({ g, level, show, lost, hints, seconds, mode, paused, free, undo = [] }) {
    return {
      diff: level,
      solution: g.sol,
      puzzle: g.puzzle,
      grid: g.val,
      given: g.given.map((on, i) => on || g.hint[i]),
      notes: g.note.map((m) => ALL.slice(1, 10).filter((d) => m & (1 << d))),
      flag: g.flag,
      errMode: show,
      mistakes: Math.min(lost, LIMIT - 1),
      misses: lost,
      hints,
      elapsed: Math.floor(seconds),
      notesMode: mode === 'note',
      paused: !!paused,
      ...(free ? { free: true } : {}),
      ...(undo.length ? { undo: packUndo(undo, g) } : {})
    };
  }

  const digits = (list, low) => Array.isArray(list) && list.length === 81 && list.every((v) => Number.isInteger(v) && v >= low && v <= 9);
  const count = (v, other) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : other);

  function decodeSave(raw) {
    if (!raw || typeof raw !== 'object' || !digits(raw.grid, 0) || !digits(raw.solution, 1)) return null;
    const { grid, solution } = raw;
    if (units.some((u) => new Set(u.cells.map((i) => solution[i])).size !== 9)) return null;
    const locked = Array.isArray(raw.given) && raw.given.length === 81 ? raw.given : null;
    const puzzle = digits(raw.puzzle, 0) ? raw.puzzle : grid.map((v, i) => (!locked || locked[i] ? v : 0));
    if (puzzle.some((v, i) => v && (v !== solution[i] || grid[i] !== v))) return null;
    const g = create({ puzzle, solution });
    g.val = grid.slice();
    if (solved(g)) return null;
    g.hint = ALL.map((i) => !!locked && !!locked[i] && !puzzle[i] && grid[i] === solution[i]);
    g.note = ALL.map((i) => {
      const list = !grid[i] && Array.isArray(raw.notes) && Array.isArray(raw.notes[i]) ? raw.notes[i] : [];
      return list.reduce((m, d) => (Number.isInteger(d) && d > 0 && d < 10 ? m | (1 << d) : m), 0);
    });
    if (Array.isArray(raw.flag) && raw.flag.length === 81) g.flag = raw.flag.map(Boolean);
    return {
      g,
      level: LEVELS.includes(raw.diff) ? raw.diff : 'medium',
      show: SHOWS.includes(raw.errMode) ? raw.errMode : 'live',
      lost: count(raw.misses, count(raw.mistakes, 0)),
      hints: Math.min(HINTS, count(raw.hints, HINTS)),
      seconds: count(raw.elapsed, 0),
      mode: raw.notesMode ? 'note' : 'number',
      paused: !!raw.paused,
      free: !!raw.free,
      undo: readUndo(raw.undo, g)
    };
  }

  function progress(raw) {
    const kept = decodeSave(raw);
    if (!kept) return -1;
    const { g } = kept;
    return ALL.filter((i) => g.val[i] === g.sol[i] && !g.puzzle[i]).length * 1000 + g.note.filter(Boolean).length;
  }

  const bestKey = (level) => (level === 'easy' ? 'sudoku_best_easy' : `sudoku_best_graded_${level}`);
  function bestRead(storeGet, lsGet, lsRemove, storeSet, level) {
    const key = bestKey(level);
    const old = `mentria_${key}`;
    const known = storeGet ? storeGet(key) : null;
    const kept = known === null || known === undefined || known === '' || !Number.isFinite(Number(known)) ? null : Number(known);
    const legacy = parseInt(lsGet(old), 10);
    if (Number.isNaN(legacy)) return kept;
    const best = kept === null ? legacy : Math.min(kept, legacy);
    if (storeSet) {
      if (best !== kept) storeSet(key, best);
      lsRemove(old);
    }
    return best;
  }

  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function padStep(at, way, cols) {
    if (way === 'left') return (at + 9) % 10;
    if (way === 'right') return (at + 1) % 10;
    if (cols >= 10) return at;
    if (cols === 5) return (at + 5) % 10;
    if (at === 9) return way === 'up' ? 7 : 1;
    const next = at + (way === 'up' ? -3 : 3);
    return next < 0 || next > 8 ? 9 : next;
  }

  window.SudokuModel = { LEVELS, SHOWS, HINTS, LIMIT, ALL, rowOf, colOf, boxOf, gap, units, unitsOf, peers, create, copy, put, marks, finished, full, solved, counts, hintSpot, beaten, encodeSave, decodeSave, progress, bestKey, bestRead, fmtTime, padStep };
})();
