import { loadScript } from './ui.js';

const RULES = { chess: { files: ['/assets/js/chess-engine.js', '/assets/js/chess-model.js'], get: () => window.ChessRules } };

export const rulesFor = async (g) => {
  if (!RULES[g]) return null;
  for (const f of RULES[g].files) await loadScript(f);
  return RULES[g].get() || null;
};
