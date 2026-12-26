const games = new Set(require('../_data/extensionCatalog.json').filter((ext) => ext.schemaCategory === 'GameApplication').map((ext) => ext.id));

module.exports = {
  eleventyComputed: {
    zoom: (data) => (games.has(data.pair && data.pair.ext ? data.pair.ext.id : data.page.fileSlug) ? false : data.zoom)
  }
};
