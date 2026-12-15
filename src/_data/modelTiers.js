const path = require("path");
const { pathToFileURL } = require("url");

module.exports = async () => {
  const tiers = await import(pathToFileURL(path.join(__dirname, "../assets/js/mentria-tiers.js")).href);
  const small = tiers.TIERS[tiers.SMALL_TIER];
  return { smallId: tiers.SMALL_TIER, smallSize: small ? small.sizeLabel : "" };
};
