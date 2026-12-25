(() => {
  'use strict';
  const { numberOf, weekday, random } = window.MentriaDaily;
  const Mines = window.DailyMinesMaker;
  const Mate = window.DailyMate;
  const Maker = window.SudokuMaker;
  const problems = window.DailyChessProblems;
  const weekend = (date) => weekday(date) > 4;

  function chess(date) {
    const n = numberOf(date) - 1;
    const [, board, turn, cas, ep, ...moves] = problems[((n % problems.length) + problems.length) % problems.length].split(' ');
    const before = Mate.read(`${board} ${turn} ${cas} ${ep}`);
    const setup = Mate.move(before, moves[0]);
    return { before, setup, pos: applyMove(before, setup), line: moves.slice(1), mate: moves.length / 2 };
  }
  const sudokuAsk = (date) => ({ level: weekend(date) ? 'hard' : 'medium', seed: `daily-${date}` });
  const MAKE = {
    minesweeper: (date) => Mines.make(random(`mentria/minesweeper/${date}`)),
    chess,
    sudoku: (date) => Maker.newPuzzle(sudokuAsk(date))
  };

  const facts = (date) => ({ mate: weekend(date) ? 3 : 2, level: sudokuAsk(date).level });

  const made = new Map();
  const key = ({ game, date }) => `${game} ${date}`;
  function keep(ask, puzzle) {
    const full = { ...puzzle, game: ask.game, date: ask.date };
    made.set(key(ask), full);
    if (made.size > 12) made.delete(made.keys().next().value);
    return full;
  }
  const now = (ask) => made.get(key(ask)) || keep(ask, MAKE[ask.game](ask.date));

  let crew = null;
  async function of(ask) {
    if (made.has(key(ask)) || ask.game !== 'sudoku') return now(ask);
    crew = crew || Maker.hire();
    return keep(ask, await crew.make(sudokuAsk(ask.date)));
  }

  function code(ask) {
    const p = now(ask);
    const text = ask.game === 'minesweeper' ? `${p.start}:${p.mines.join(',')}` : ask.game === 'chess' ? `${p.before.b.join('')}${p.before.turn}${sqName(p.setup.from)}${sqName(p.setup.to)}${p.line.join('')}` : p.puzzle.join('');
    return Math.floor(random(text)() * 4294967296).toString(36);
  }

  window.DailyPuzzles = { now, of, facts, code };
})();
