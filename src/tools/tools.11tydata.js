const catalog = require('../_data/toolCatalog.json');

const unlisted = new Set(catalog.filter((tool) => tool.held).map((tool) => tool.slug).concat(['extensions-run']));
const games = new Set(catalog.filter((tool) => tool.group === 'Games').map((tool) => tool.slug));

module.exports = {
  eleventyComputed: {
    zoom: (data) => (games.has(data.page.fileSlug) ? false : data.zoom),
    eleventyExcludeFromSitemap: (data) => unlisted.has(data.page.fileSlug) || data.eleventyExcludeFromSitemap,
    robots: (data) => (unlisted.has(data.page.fileSlug) ? 'noindex, nofollow' : data.robots)
  }
};
