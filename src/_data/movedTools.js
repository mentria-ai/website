const locales = require("./locales.js");
const catalog = require("./toolCatalog.json");

module.exports = catalog.flatMap((tool) => (tool.was || []).flatMap((old) => locales.map((loc) => ({
  title: tool.title,
  lang: loc.code,
  from: `${loc.pathPrefix}/tools/${old}/`,
  to: loc.pathPrefix + (tool.url || `/tools/${tool.slug}/`)
}))));
