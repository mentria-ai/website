const path = require("path");
const { pathToFileURL } = require("url");
const manifest = require("../assets/models-manifest.json");

module.exports = async () => {
  const tiers = await import(pathToFileURL(path.join(__dirname, "../assets/js/mentria-tiers.js")).href);
  const small = tiers.SMALL_TIER;
  return {
    smallId: small,
    smallSize: tiers.byteLabel(tiers.sizeFromManifest(manifest, small, { vision: true })),
    consoleSize: tiers.byteLabel(tiers.sizeFromManifest(manifest, "27b"))
  };
};
