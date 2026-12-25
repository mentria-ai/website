import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const at = (p) => new URL(p, import.meta.url);
globalThis.window = globalThis.self = globalThis;
Math.random = Date.now = () => { throw new Error('a daily puzzle may not use chance or the clock'); };
for (const n of ['minesweeper-model', 'sudoku-maker', 'chess-engine', 'daily-core', 'daily-mines-maker', 'daily-chess-mate', 'daily-chess-problems', 'daily-puzzles']) (0, eval)(readFileSync(at(`../src/assets/js/${n}.js`), 'utf8'));
const { MentriaDaily: D, DailyPuzzles: P, DailyChessProblems: list } = globalThis;
const DAYS = { minesweeper: 800, chess: 420, sudoku: 800 };
const text = { minesweeper: (p) => `${p.start}:${p.mines}`, chess: (p) => p.before.b.join('') + p.before.turn + p.line, sudoku: (p) => p.puzzle.join('') };
const now = Object.fromEntries(D.GAMES.map((game) => [game, Array.from({ length: DAYS[game] }, (_, i) => createHash('sha256').update(text[game](P.now({ game, date: D.dateOf(i + 1) }))).digest('hex').slice(0, 8))]));
if (process.argv.includes('--write')) writeFileSync(at('daily-pins.json'), JSON.stringify(now), { flag: 'wx' });
const pins = JSON.parse(readFileSync(at('daily-pins.json'), 'utf8'));
const bad = list.length % 7 || list.length < 420 ? ['the chess list is not whole weeks'] : [];
for (const game of D.GAMES) { const i = pins[game].findIndex((v, k) => v !== now[game][k]); if (i >= 0) bad.push(`${game} #${i + 1} (${D.dateOf(i + 1)}) is a different puzzle`); }
console.log(bad.length ? bad.join('\n') : 'daily puzzles unchanged');
process.exit(bad.length ? 1 : 0);
