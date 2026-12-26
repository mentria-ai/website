# Credits

## Chess problems for the daily puzzles

`src/assets/js/daily-chess-problems.js` holds 420 positions from the Lichess open database, https://database.lichess.org/#puzzles, released under Creative Commons CC0 1.0 (public domain dedication).

They come from the first 8 MB of `lichess_db_puzzle.csv.zst` (file dated 1 December 2026). Kept for each one: its five-letter id, the position and the moves. No player names and no links to games.

Each problem was checked again with Mentria's own search before it was added: every move but the last is the only one that forces mate in time. A problem can be looked up at https://lichess.org/training/ followed by its id.
