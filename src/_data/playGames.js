const fs = require("node:fs");
const path = require("node:path");
const locales = require("./locales.js");

const GAMES = ["chess", "backgammon", "ludo"];
const sprite = fs.readFileSync(path.join(__dirname, "../assets/img/tool-icons.svg"), "utf8");
const artOf = (slug) => {
  const m = new RegExp(`<symbol id="tool-${slug}" viewBox="([^"]+)">([\\s\\S]*?)</symbol>`).exec(sprite);
  return m ? `<svg class="pp-art" viewBox="${m[1]}" aria-hidden="true" focusable="false">${m[2]}</svg>` : "";
};

module.exports = {
  slugs: GAMES,
  art: Object.fromEntries(GAMES.map((slug) => [slug, artOf(slug)])),
  pages: locales.flatMap((locale) => GAMES.map((slug) => ({ locale, slug, art: artOf(slug) })))
};
