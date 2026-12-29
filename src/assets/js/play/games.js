export const GAMES = {
  chess: { files: ['/assets/js/chess-engine.js', '/assets/js/chess-model.js'], rules: () => window.ChessRules, seats: 2 },
  backgammon: { files: ['/assets/js/backgammon-rules.js'], rules: () => window.BackgammonRules, seats: 2 },
  ludo: { files: ['/assets/js/ludo-model.js', '/assets/js/ludo-rules.js'], rules: () => window.LudoRules, seats: 4 }
};
