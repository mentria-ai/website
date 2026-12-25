const fs = require("node:fs");
const path = require("node:path");

const locales = require("./locales.js");
const tools = require("./tools.js");
const extensions = require("./extensions.js");
const chapters = require("./chapter_list.json");
const toolWords = require("./toolWords.json");

const I18N_DIR = path.join(__dirname, "i18n");
const dicts = {};
for (const loc of locales) {
  const file = path.join(I18N_DIR, `${loc.code}.json`);
  try { dicts[loc.code] = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (_) { dicts[loc.code] = {}; }
}

const GAME_WORDS = { en: "game games play", es: "juego juegos jugar", fr: "jeu jeux jouer", ja: "ゲーム 遊ぶ", "pt-BR": "jogo jogos jogar" };

const MORE_WORDS = {
  calculator: { en: "split a bill, tip, share", es: "dividir la cuenta, propina, repartir, por ciento", fr: "partager l'addition, pourboire, pour cent", ja: "割り勘, チップ", "pt-BR": "dividir a conta, gorjeta, rachar, por cento" },
  "coin-flip": { en: "who goes first", es: "quién empieza", fr: "qui commence", ja: "先攻 後攻, 誰が先", "pt-BR": "quem começa" },
  "unit-converter": { en: "cups, litres, liters, millilitres, ounces, lbs, kilos", es: "tazas, litros, mililitros, onzas, kilos", fr: "tasses, litres, millilitres, onces, kilos", ja: "カップ, リットル, ミリリットル, オンス, キロ", "pt-BR": "xícaras, litros, mililitros, onças, quilos" },
  comms: { en: "send a photo from phone to laptop, phone to computer", es: "enviar foto del móvil al ordenador", fr: "envoyer une photo du téléphone à l'ordinateur", ja: "スマホからパソコンへ写真を送る", "pt-BR": "enviar foto do celular para o computador" },
  "annotate-image": { en: "picture, photo, read text", es: "foto, imagen, leer texto", fr: "photo, image, lire du texte", ja: "写真, 画像, 文字を読む", "pt-BR": "foto, imagem, ler texto" },
  "decibel-meter": { en: "measure noise", es: "medir ruido", fr: "mesurer le bruit", ja: "騒音を測る", "pt-BR": "medir barulho" }
};

function lookup(dict, key) {
  return key.split(".").reduce((o, k) => (o == null ? undefined : o[k]), dict);
}

module.exports = function () {
  const byLang = {};
  for (const loc of locales) {
    const items = [];
    const t = key => lookup(dicts[loc.code], key) ?? lookup(dicts.en, key) ?? null;
    const words = (slug, game) => {
      const own = toolWords[slug] || {};
      const more = MORE_WORDS[slug] || {};
      return Array.from(new Set([own[loc.code], more[loc.code], game && GAME_WORDS[loc.code], own.en])).filter(Boolean).join(", ");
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
        tldr: t(`tools.${tool.slug}.tldr`) || "",
        category: tool.category,
        keywords: words(tool.slug, tool.category === "Game"),
        tags: tags([`category.${tool.category}`, `home.launcher.${String(tool.group || "").toLowerCase()}`]),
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
        title: ext.name,
        description: t(`tool.ext_gallery.desc.${ext.id}`) || ext.manifest.description || "",
        tldr: "",
        category: game ? "Game" : "Extension",
        keywords: words("ext:" + ext.id, game),
        tags: tags(["store.kind", "home.launcher.extensions"].concat(game ? ["category.Game", "home.launcher.games"] : []))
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
