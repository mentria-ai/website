const source = require("./source.json");

const SEVERAL = 3;

module.exports = Object.fromEntries(source.map((deck) => {
  const formulas = deck.slides.filter((slide) => slide.equation).length;
  return ["source-" + deck.id, formulas === 0 ? "easy" : formulas >= SEVERAL ? "deeper" : ""];
}));
