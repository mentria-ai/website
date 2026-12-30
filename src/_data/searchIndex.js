const fs = require("node:fs");
const path = require("node:path");

const locales = require("./locales.js");
const tools = require("./tools.js");
const extensions = require("./extensions.js");
const chapters = require("./chapter_list.json");
const toolWords = require("./toolWords.json");
const pageWords = require("./pageWords.json");

const I18N_DIR = path.join(__dirname, "i18n");
const dicts = {};
for (const loc of locales) {
  const file = path.join(I18N_DIR, `${loc.code}.json`);
  try { dicts[loc.code] = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (_) { dicts[loc.code] = {}; }
}

const GAME_WORDS = { en: "game games play", es: "juego juegos jugar", fr: "jeu jeux jouer", ja: "ゲーム 遊ぶ", "pt-BR": "jogo jogos jogar" };

const PAGES = [
  { slug: "play", path: "/play/", title: "play.title", description: "play.lede", leads: true },
  { slug: "support", path: "/support/", title: "support.title", description: "support.lede", quiet: true },
  { slug: "install", path: "/about/#install", title: "pwa.banner_title", description: "pwa.menu_hint", quiet: true, leads: true },
  { slug: "sync", path: "/about/#add-device", title: "about.sync_section_title", description: "about.find_device_text", quiet: true },
  { slug: "backup", path: "/about/#backup", title: "about.data_export_title", description: "about.find_backup_text", quiet: true }
];

const MORE_WORDS = {
  calculator: { es: "por ciento", fr: "pour cent", "pt-BR": "por cento" },
  "coin-flip": { en: "who goes first", es: "quién empieza", fr: "qui commence", ja: "先攻 後攻, 誰が先", "pt-BR": "quem começa" },
  comms: { en: "send a photo from phone to laptop, phone to computer", es: "enviar foto del móvil al ordenador", fr: "envoyer une photo du téléphone à l'ordinateur", ja: "スマホからパソコンへ写真を送る", "pt-BR": "enviar foto do celular para o computador" },
  "unit-converter": { en: "cups, litres, liters, millilitres, ounces, lbs, kilos", es: "tazas, litros, mililitros, onzas, kilos", fr: "tasses, litres, millilitres, onces, kilos", ja: "カップ, リットル, ミリリットル, オンス, キロ", "pt-BR": "xícaras, litros, mililitros, onças, quilos" }
};

function lookup(dict, key) {
  return key.split(".").reduce((o, k) => (o == null ? undefined : o[k]), dict);
}

module.exports = function () {
  const byLang = {};
  for (const loc of locales) {
    const items = [];
    const t = key => lookup(dicts[loc.code], key) ?? lookup(dicts.en, key) ?? null;
    const words = (slug, game, called) => {
      const own = toolWords[slug] || {};
      const more = MORE_WORDS[slug] || {};
      return Array.from(new Set([own[loc.code], more[loc.code], game && GAME_WORDS[loc.code], called, own.en])).filter(Boolean).join(", ");
    };
    const tags = keys => Array.from(new Set(keys.map(t).filter(v => typeof v === "string" && v))).join(" ");
    for (const tool of tools) {
      items.push({
        type: "tool",
        lang: loc.code,
        slug: tool.slug,
        url: tool.url ? loc.pathPrefix + tool.url : `${loc.pathPrefix}/tools/${tool.slug}/`,
        title: t(`tools.${tool.slug}.title`) || tool.title,
        description: t(`tools.${tool.slug}.lede`) || tool.summary,
        category: tool.category,
        keywords: words(tool.slug, tool.category === "Game"),
        tags: tags([`category.${tool.category}`, `home.launcher.${String(tool.group || "").toLowerCase()}`]),
        path: tool.url,
        requires: tool.requires
      });
    }
    for (const ext of extensions) {
      const game = ext.schemaCategory === "GameApplication";
      items.push({
        type: "extension",
        lang: loc.code,
        slug: ext.id,
        url: `${loc.pathPrefix}/extensions/${ext.id}/`,
        title: t(`tool.ext_gallery.name.${ext.id}`) || ext.name,
        description: t(`tool.ext_gallery.desc.${ext.id}`) || ext.manifest.description || "",
        category: game ? "Game" : "Extension",
        keywords: words("ext:" + ext.id, game, t(`tool.ext_gallery.name.${ext.id}`) === ext.name ? "" : ext.name),
        tags: tags(["store.kind", "home.launcher.extensions"].concat(game ? ["category.Game", "home.launcher.games"] : []))
      });
    }
    for (const page of PAGES) {
      const own = pageWords[page.slug];
      items.push({
        type: "page",
        lang: loc.code,
        slug: page.slug,
        url: loc.pathPrefix + page.path,
        path: page.path,
        title: t(page.title),
        description: t(page.description),
        keywords: Array.from(new Set([own[loc.code], own.en])).join(", "),
        quiet: page.quiet,
        leads: page.leads
      });
    }
    for (const ch of chapters) {
      items.push({
        type: "chapter",
        lang: loc.code,
        slug: ch.id,
        url: `${loc.pathPrefix}/feed/chapter/${ch.id}/`,
        title: ch.title,
        description: ch.subtitle || "",
        tldr: (ch.concept_tags || []).join(" "),
        category: "chapter"
      });
    }
    byLang[loc.code] = items;
  }
  return byLang;
};
