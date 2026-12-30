import { loadScript } from './ui.js';
import { GAMES } from './games.js';

export const rulesFor = async (g) => {
  if (!Object.hasOwn(GAMES, g)) return null;
  const have = GAMES[g].rules();
  if (have) return have;
  for (const f of GAMES[g].files) await loadScript(f);
  return GAMES[g].rules() || null;
};
