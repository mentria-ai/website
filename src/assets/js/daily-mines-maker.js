(() => {
  'use strict';
  const Model = window.MinesModel;
  const ROWS = 12;
  const COLS = 10;
  const MINES = 20;
  const HITS = 3;
  Model.SIZES.daily = { rows: ROWS, cols: COLS, mines: MINES };

  function solve(game, start, spy) {
    const total = game.cells.length;
    const open = new Array(total).fill(false);
    const mine = new Array(total).fill(false);
    const near = (i) => Model.near(game, i);
    const count = { plain: 0, pairs: 0, last: 0 };
    let shut = total;
    let found = 0;

    function dig(i, why) {
      if (open[i] || mine[i]) return;
      if (spy) spy(i, open, mine, why);
      if (game.cells[i].mine) throw new Error(`mine at ${i}`);
      const queue = [i];
      open[i] = true;
      shut--;
      for (let k = 0; k < queue.length; k++) {
        if (game.cells[queue[k]].n) continue;
        for (const j of near(queue[k])) if (!open[j] && !mine[j]) { open[j] = true; shut--; queue.push(j); }
      }
    }
    function flag(i) { if (!mine[i] && !open[i]) { mine[i] = true; found++; } }

    function facts() {
      const list = [];
      for (let i = 0; i < total; i++) {
        if (!open[i] || !game.cells[i].n) continue;
        const cells = near(i).filter((j) => !open[j] && !mine[j]);
        if (cells.length) list.push({ cells, need: game.cells[i].n - near(i).filter((j) => mine[j]).length });
      }
      return list;
    }

    function plain(list) {
      for (const f of list) {
        if (f.need === 0) { dig(f.cells[0], 'plain'); return true; }
        if (f.need === f.cells.length) { f.cells.forEach(flag); return true; }
      }
      return false;
    }

    function pairs(list) {
      for (const a of list) {
        for (const b of list) {
          if (a === b) continue;
          const extra = a.cells.filter((i) => !b.cells.includes(i));
          if (extra.length === a.cells.length || a.need - b.need !== extra.length) continue;
          const free = b.cells.filter((i) => !a.cells.includes(i));
          if (!extra.length && !free.length) continue;
          extra.forEach(flag);
          if (free.length) dig(free[0], 'pairs');
          return true;
        }
      }
      return false;
    }

    function last() {
      const rest = open.map((v, i) => i).filter((i) => !open[i] && !mine[i]);
      if (MINES - found === 0 && rest.length) { dig(rest[0], 'last'); return true; }
      return false;
    }

    dig(start, 'start');
    const opening = total - shut;
    while (shut > MINES) {
      const list = facts();
      if (plain(list)) count.plain++;
      else if (pairs(list)) count.pairs++;
      else if (last()) count.last++;
      else return { ok: false, opening, ...count };
    }
    return { ok: true, opening, ...count };
  }

  function make(random) {
    for (let tries = 1; tries <= 20000; tries++) {
      const game = Model.create('daily');
      const start = (2 + Math.floor(random() * (ROWS - 4))) * COLS + 2 + Math.floor(random() * (COLS - 4));
      Model.lay(game, start, random);
      const s = solve(game, start);
      if (!s.ok || s.last || s.opening < 12 || s.opening > 34 || s.pairs < 3 || s.pairs > 9) continue;
      return { start, mines: game.cells.map((c, i) => (c.mine ? i : -1)).filter((i) => i >= 0), tries };
    }
    throw new Error('no board');
  }

  function build(puzzle) {
    const game = Model.create('daily');
    puzzle.mines.forEach((i) => { game.cells[i].mine = true; });
    game.cells.forEach((c, i) => { c.n = Model.near(game, i).filter((j) => game.cells[j].mine).length; });
    game.started = true;
    return game;
  }

  window.DailyMinesMaker = { ROWS, COLS, MINES, HITS, make, build, solve };
})();
