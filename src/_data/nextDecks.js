const source = require("./source.json");
const deepcuts = require("./deepcuts.json");
const chapters = require("./chapter_list.json");
const stories = require("./stories.json");

const entries = (kind, list) => list.map((deck) => ({ path: "/feed/" + kind + "/" + deck.id + "/", title: kind === "chapter" ? deck.title : deck.subtitle }));
const ring = (list) => Object.fromEntries(list.length > 1 ? list.map((deck, i) => [deck.path, list[(i + 1) % list.length]]) : []);

const all = { ...ring(entries("source", source)), ...ring(entries("deepcuts", deepcuts)), ...ring(entries("story", stories)) };
const english = { ...all, ...ring(entries("chapter", chapters).concat(entries("source", source))) };

module.exports = { all, english };
