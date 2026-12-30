const { execSync } = require("child_process");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const toolsCatalog = require("./src/_data/tools.js");
const chapterCatalog = require("./src/_data/chapter_list.json");
const extensionCatalog = require("./src/_data/extensions.js");
const relatedPairs = require("./src/_data/relatedPairs.json");
const RETIRED_TOOLS = ["tetris", "breakout"];

module.exports = function(eleventyConfig) {
  const readBuildHash = () => {
    try {
      return execSync("git rev-parse --short HEAD").toString().trim();
    } catch {
      return Date.now().toString(36);
    }
  };
  const readEnglishOnlyUrls = () => {
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      if (entry.isDirectory()) return entry.name === "assets" || entry.name.startsWith("_") ? [] : walk(path.join(dir, entry.name));
      return /\.(njk|md)$/.test(entry.name) ? [path.join(dir, entry.name)] : [];
    });
    const urls = [];
    for (const file of walk(path.join(__dirname, "src"))) {
      const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(file, "utf8"));
      if (!head || !/^englishOnly:\s*true\s*$/m.test(head[1])) continue;
      const link = /^permalink:\s*["']?([^"'\r\n]+)/m.exec(head[1]);
      if (link) urls.push(link[1].trim().replace(/index\.html$/, ""));
    }
    return urls.sort();
  };
  let buildHash = readBuildHash();
  let englishOnlyUrls = readEnglishOnlyUrls();
  eleventyConfig.addGlobalData("buildHash", () => buildHash);
  eleventyConfig.addGlobalData("releaseTag", process.env.RELEASE_TAG || "");
  eleventyConfig.addGlobalData("englishOnlyUrls", () => englishOnlyUrls);

  // Inline SVG sprite content so it can be injected directly into the HTML.
  // iOS Safari PWA has a sticky cache layer for external `<use href="X.svg#id">`
  // references that JS can't clear; inlining sidesteps it entirely.
  //
  // The source file uses style="display:none" which works for external <use> but
  // BREAKS <use> resolution when the SVG is inlined into a host document — Safari
  // and Firefox won't resolve <use> to a descendant of a display:none ancestor.
  // The visually-hidden-but-rendered pattern (position:absolute + width/height 0)
  // keeps symbols reachable while taking no layout space.
  eleventyConfig.addGlobalData("toolIconsSvg", () => {
    const raw = fs.readFileSync(
      path.join(__dirname, "src/assets/img/tool-icons.svg"),
      "utf8"
    );
    return raw.replace(
      'style="display:none"',
      'aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden"'
    );
  });

  const modelsVersion = (() => {
    try {
      const parts = [];
      const walk = (dir) => {
        if (!fs.existsSync(dir)) return;
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          const p = path.join(dir, ent.name);
          if (ent.isDirectory()) walk(p);
          else if (p.includes(path.join("mentria", "dist") + path.sep)) parts.push(path.relative(__dirname, p) + ":" + crypto.createHash("sha1").update(fs.readFileSync(p)).digest("hex").slice(0, 12));
          else parts.push(path.relative(__dirname, p) + ":" + fs.statSync(p).size);
        }
      };
      walk(path.join(__dirname, "src", "assets", "mentria", "models"));
      walk(path.join(__dirname, "src", "assets", "mentria", "loras"));
      walk(path.join(__dirname, "src", "assets", "mentria", "dist"));
      parts.sort();
      return crypto.createHash("sha1").update(parts.join("|")).digest("hex").slice(0, 12);
    } catch {
      return "0";
    }
  })();
  eleventyConfig.addGlobalData("modelsVersion", modelsVersion);
  eleventyConfig.addGlobalData("engineFiles", (() => {
    const dir = path.join(__dirname, "src", "assets", "mentria", "dist");
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((name) => name.endsWith(".mjs")).sort().map((name) => "/assets/mentria/dist/" + name);
  })());

  const I18N_DIR = path.join(__dirname, "src", "_data", "i18n");
  const DEFAULT_LANG = "en";
  const localesData = require("./src/_data/locales.js");
  const dictionaries = {};
  const loadDictionaries = () => {
    const next = {};
    for (const file of fs.readdirSync(I18N_DIR)) {
      if (!file.endsWith(".json")) continue;
      next[file.replace(/\.json$/, "")] = JSON.parse(fs.readFileSync(path.join(I18N_DIR, file), "utf8"));
    }
    if (!next[DEFAULT_LANG]) {
      throw new Error(`Missing default i18n dictionary: src/_data/i18n/${DEFAULT_LANG}.json`);
    }
    for (const code of Object.keys(dictionaries)) delete dictionaries[code];
    Object.assign(dictionaries, next);
  };
  loadDictionaries();
  let builds = 0;
  eleventyConfig.on("eleventy.before", () => {
    if (builds++ === 0) return;
    buildHash = readBuildHash();
    englishOnlyUrls = readEnglishOnlyUrls();
    loadDictionaries();
  });

  function lookupKey(dict, key) {
    return key.split(".").reduce((o, k) => (o == null ? undefined : o[k]), dict);
  }
  function findLocale(code) {
    return localesData.find(l => l.code === code);
  }
  function stripLocalePrefix(url) {
    for (const loc of localesData) {
      if (!loc.pathPrefix) continue;
      if (url === loc.pathPrefix || url === loc.pathPrefix + "/") return "/";
      if (url.startsWith(loc.pathPrefix + "/")) return url.slice(loc.pathPrefix.length);
    }
    return url;
  }

  const I18N_S0 = "\uE000", I18N_S1 = "\uE001", I18N_S2 = "\uE002";

  function tResolve(lang, key) {
    let str = lookupKey(dictionaries[lang] || {}, key);
    if (str == null) str = lookupKey(dictionaries[DEFAULT_LANG], key);
    return str;
  }
  function escAttr(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function missingKey(key, lang) {
    if (process.env.CI) throw new Error(`[i18n] Missing key: ${key} (lang=${lang})`);
    console.warn(`[i18n] Missing key: ${key} (lang=${lang})`);
    return key;
  }

  // {{ "nav.tools" | t }} — uses the page's `lang`, fallback to English.
  // The output is wrapped in invisible sentinels so the build transform can
  // turn every translation into a client-switchable marker.
  eleventyConfig.addFilter("t", function (key, langArg) {
    const lang = langArg || (this.ctx && this.ctx.lang) || DEFAULT_LANG;
    const str = tResolve(lang, key);
    if (str == null) return missingKey(key, lang);
    return I18N_S0 + key + I18N_S1 + str + I18N_S2;
  });

  eleventyConfig.addFilter("dump", function (value, spaces) {
    const json = JSON.stringify(value, null, spaces);
    if (json === undefined) return json;
    return json.replace(/[<>&\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  });

  eleventyConfig.addFilter("traw", function (key) {
    const lang = (this.ctx && this.ctx.lang) || DEFAULT_LANG;
    const str = tResolve(lang, key);
    return str == null ? key : str;
  });

  eleventyConfig.addFilter("opener", function (text) {
    const parts = String(text == null ? "" : text).split(/(?<=[.!?])\s+|(?<=[。！？])/);
    const enough = /[。！？]/.test(text) ? 12 : 24;
    let out = parts.shift() || "";
    while (out.length < enough && parts.length) out += (/[。！？]$/.test(out) ? "" : " ") + parts.shift();
    return out;
  });

  eleventyConfig.addFilter("tsub", function (prefix) {
    const lang = (this.ctx && this.ctx.lang) || DEFAULT_LANG;
    const merge = (a, b) => {
      const out = Object.assign({}, a);
      for (const k of Object.keys(b || {})) {
        out[k] = b[k] && typeof b[k] === "object" && out[k] && typeof out[k] === "object" ? merge(out[k], b[k]) : b[k];
      }
      return out;
    };
    return merge(lookupKey(dictionaries[DEFAULT_LANG], prefix) || {}, lookupKey(dictionaries[lang] || {}, prefix) || {});
  });

  eleventyConfig.addFilter("extName", function (ext, langArg) {
    return tResolve(langArg || (this.ctx && this.ctx.lang) || DEFAULT_LANG, "tool.ext_gallery.name." + ext.id) || ext.name;
  });

  eleventyConfig.addFilter("hasKey", function (key) {
    const lang = (this.ctx && this.ctx.lang) || DEFAULT_LANG;
    return tResolve(lang, key) != null;
  });

  eleventyConfig.addShortcode("tvar", function (key, varName, varKey) {
    const lang = (this.ctx && this.ctx.lang) || DEFAULT_LANG;
    const base = tResolve(lang, key);
    const inject = tResolve(lang, varKey);
    const text = String(base == null ? key : base).split("{" + varName + "}").join(inject == null ? varKey : inject);
    return `<i18n-t data-k="${escAttr(key)}" data-vars="${escAttr(varName + "=" + varKey)}">${escAttr(text)}</i18n-t>`;
  });

  eleventyConfig.addFilter("tlang", function (key, lang) {
    const str = tResolve(lang, key);
    return str == null ? missingKey(key, lang) : str;
  });

  const FR_SIZE_UNITS = { KB: "Ko", MB: "Mo", GB: "Go" };
  eleventyConfig.addFilter("sizeLabel", function (label) {
    const lang = (this.ctx && this.ctx.lang) || DEFAULT_LANG;
    const m = /^\s*(\d+(?:\.\d+)?)\s*(KB|MB|GB)\s*$/i.exec(String(label == null ? "" : label));
    if (!m) return String(label == null ? "" : label);
    const dot = m[1].indexOf(".");
    const digits = dot < 0 ? 0 : m[1].length - dot - 1;
    const unit = m[2].toUpperCase();
    let num;
    try {
      num = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(parseFloat(m[1]));
    } catch (_) {
      num = m[1];
    }
    return num + "\u00a0" + (lang.startsWith("fr") ? FR_SIZE_UNITS[unit] : unit);
  });
  eleventyConfig.addFilter("fileSize", function (bytes) {
    const lang = (this.ctx && this.ctx.lang) || DEFAULT_LANG;
    const big = bytes >= 1024 * 1024;
    const value = big ? bytes / (1024 * 1024) : Math.max(1, Math.round(bytes / 1024));
    const digits = big ? 1 : 0;
    const unit = big ? "MB" : "KB";
    let num;
    try {
      num = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
    } catch {
      num = value.toFixed(digits);
    }
    return num + "\u00a0" + (lang.startsWith("fr") ? FR_SIZE_UNITS[unit] : unit);
  });

  eleventyConfig.addTransform("hoistBodyStyles", function (content) {
    if (!this.page.outputPath || !this.page.outputPath.endsWith(".html")) return content;
    const headEnd = content.indexOf("</head>");
    if (headEnd === -1) return content;
    const bodyPart = content.slice(headEnd);
    const styles = [];
    const cleanedBody = bodyPart.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style>[\s\S]*?<\/style>/g, m => {
      if (m.startsWith("<script")) return m;
      styles.push(m);
      return "";
    });
    if (!styles.length) return content;
    return content.slice(0, headEnd) + styles.join("\n") + cleanedBody;
  });

  eleventyConfig.addTransform("preloadBodyFiles", function (content) {
    if (!this.page.outputPath || !this.page.outputPath.endsWith(".html")) return content;
    const headEnd = content.indexOf("</head>");
    if (headEnd === -1 || !content.slice(0, headEnd).includes('http-equiv="Content-Security-Policy"')) return content;
    const body = content.slice(headEnd);
    const contentEnd = body.indexOf("</main>");
    const links = new Map();
    for (const m of body.matchAll(/<!--[\s\S]*?-->|<template\b[\s\S]*?<\/template>|<noscript\b[\s\S]*?<\/noscript>|<script\b([^>]*)>[\s\S]*?<\/script>|<link\b([^>]*)>/g)) {
      const script = m[1] !== undefined;
      const attrs = script ? m[1] : m[2];
      if (!attrs || (script ? /\s(?:defer|async)\b|type="module"/.test(attrs) : !/rel="stylesheet"/.test(attrs))) continue;
      const url = (script ? /\ssrc="(\/[^"]+)"/ : /\shref="(\/[^"]+)"/).exec(attrs);
      if (!url || links.has(url[1])) continue;
      const low = contentEnd !== -1 && m.index > contentEnd ? ' fetchpriority="low"' : "";
      links.set(url[1], `<link rel="preload" as="${script ? "script" : "style"}" href="${url[1]}"${low}>`);
    }
    const at = content.slice(0, headEnd).search(/<link rel="(?:preload" href="\/assets\/fonts\/|stylesheet")/);
    if (!links.size || at === -1) return content;
    return content.slice(0, at) + [...links.values()].join("\n    ") + "\n    " + content.slice(at);
  });

  eleventyConfig.addFilter("chapterExists", function (chapterId) {
    return chapterCatalog.some(ch => ch.id === chapterId);
  });

  eleventyConfig.addFilter("relatedTools", function (pageUrl) {
    if (!pageUrl) return [];
    const current = toolsCatalog.find(t =>
      t.url ? pageUrl.includes(t.url) : pageUrl.includes("/tools/" + t.slug + "/"));
    if (!current) return [];
    const ofSlug = (slug) => {
      if (!slug.startsWith("ext:")) return toolsCatalog.find(t => t.slug === slug);
      const ext = extensionCatalog.find(e => e.id === slug.slice(4));
      return ext && { slug, ext: true, id: ext.id, name: ext.name, url: "/extensions/" + ext.id + "/" };
    };
    const picked = (current.related || relatedPairs[current.slug] || []).map(ofSlug).filter(Boolean);
    if (picked.length >= 3) return picked.slice(0, 4);
    const taken = new Set([current.slug, ...RETIRED_TOOLS].concat(picked.map(t => t.slug)));
    const same = toolsCatalog.filter(t => !taken.has(t.slug) && t.category === current.category);
    const rest = toolsCatalog.filter(t => !taken.has(t.slug) && t.category !== current.category && t.group === current.group);
    return picked.concat(same, rest).slice(0, 4);
  });

  eleventyConfig.addFilter("localeUrl", function (urlPath, lang) {
    const useLang = lang || (this.ctx && this.ctx.lang) || DEFAULT_LANG;
    const loc = findLocale(useLang);
    if (!loc || loc.isDefault) return urlPath;
    if (!urlPath.startsWith("/")) urlPath = "/" + urlPath;
    return loc.pathPrefix + urlPath;
  });

  // {{ page.url | switchLocale("es") }} — returns the equivalent URL in
  // the target locale (used by the language switcher and hreflang tags).
  eleventyConfig.addFilter("switchLocale", function (currentUrl, targetLang) {
    const target = findLocale(targetLang);
    if (!target) return currentUrl;
    const basePath = stripLocalePrefix(currentUrl);
    if (target.isDefault) return basePath;
    return target.pathPrefix + (basePath === "/" ? "/" : basePath);
  });

  // {{ "es" | findLocale }} — returns the locale object for a given code.
  eleventyConfig.addFilter("findLocale", function (code) {
    return findLocale(code);
  });

  eleventyConfig.addNunjucksFilter("startsWith", function(str = "", prefix = "") {
    if (typeof str !== "string") return false;
    return str.startsWith(prefix);
  });

  const coverThumbs = new Set(require("./src/_data/coverThumbs.json"));
  eleventyConfig.addFilter("coverThumb", function (url) {
    if (typeof url !== "string") return url;
    const thumb = url.replace(/\/00_cover\.webp$/, "/00_cover.thumb.webp");
    return coverThumbs.has(thumb) ? thumb : url;
  });

  const siteUrl = require("./src/_data/site.json").siteUrl;
  eleventyConfig.addFilter("deckImages", function (deck, lang, coverCaption) {
    if (!deck) return [];
    const pick = (value) => {
      if (value == null) return "";
      if (typeof value === "string") return value;
      return value[lang] || value.en || value[Object.keys(value)[0]] || "";
    };
    const seen = new Set();
    const out = [];
    const add = (url, caption) => {
      if (!url || typeof url !== "string") return;
      const abs = url.startsWith("/") ? siteUrl + url : url;
      if (seen.has(abs)) return;
      seen.add(abs);
      out.push({ url: abs, caption: pick(caption) });
    };
    add(deck.cover_image, coverCaption != null ? coverCaption : deck.subtitle || deck.title);
    (deck.slides || []).forEach((slide) => {
      if (slide && slide.image && slide.image_status !== "pending") add(slide.image, slide.caption);
    });
    return out;
  });

  eleventyConfig.addFilter("contains", function (value, part) {
    return String(value == null ? "" : value).indexOf(part) !== -1;
  });

  let gitDates = null;
  const readGitDates = () => {
    const dates = new Map();
    try {
      const log = execSync("git log --format=@%cs --name-only -- src", { maxBuffer: 64 * 1024 * 1024 }).toString();
      let current = "";
      for (const line of log.split("\n")) {
        if (line.startsWith("@")) current = line.slice(1);
        else if (line && !dates.has(line)) dates.set(line, current);
      }
    } catch {}
    return dates;
  };
  eleventyConfig.addFilter("gitDate", function (inputPath) {
    if (!inputPath) return "";
    if (!gitDates) gitDates = readGitDates();
    return gitDates.get(String(inputPath).replace(/^\.\//, "")) || "";
  });

  eleventyConfig.addFilter("where", function (array, key, value) {
    return Array.isArray(array) ? array.filter((item) => item && item[key] === value) : [];
  });

  eleventyConfig.addFilter("head", function(array, n) {
    if (!Array.isArray(array)) return [];
    if (n < 0) {
      return array.slice(n);
    }
    return array.slice(0, n);
  });

  eleventyConfig.addFilter("date", function(dateObj, locale) {
    if (!dateObj) return "";
    try {
      return new Intl.DateTimeFormat(locale || "en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric"
      }).format(new Date(dateObj));
    } catch (err) {
      return "";
    }
  });

  eleventyConfig.addFilter("htmlDecode", function(value) {
    return String(value ?? "")
      .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)))
      .replace(/&#x([0-9a-fA-F]+);/g, (m, n) => String.fromCodePoint(parseInt(n, 16)))
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
  });

  eleventyConfig.addFilter("isNew", function(dateStr, days) {
    if (!dateStr) return false;
    try {
      const age = Date.now() - new Date(dateStr).getTime();
      return age >= 0 && age < (days || 21) * 86400000;
    } catch (err) {
      return false;
    }
  });

  eleventyConfig.addFilter("isoDate", function(dateObj) {
    if (!dateObj) return "";
    try {
      return new Date(dateObj).toISOString().slice(0, 10);
    } catch (err) {
      return "";
    }
  });

  eleventyConfig.addFilter("emph", function (value) {
    return String(value == null ? "" : value)
      .replace(/\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])/g, "$1<em>$2</em>");
  });

  eleventyConfig.addFilter("tloc", function(value, lang) {
    if (value == null) return "";
    if (typeof value === "string") return value;
    if (typeof value !== "object") return String(value);
    return value[lang] || value["en"] || value[Object.keys(value)[0]] || "";
  });

  const katex = require("katex");
  eleventyConfig.addFilter("katex", function(tex) {
    if (!tex) return "";
    try {
      const out = katex.renderToString(String(tex), { displayMode: true, throwOnError: false, output: "mathml" });
      const m = out.match(/<math[\s\S]*<\/math>/);
      return m ? m[0] : out;
    } catch (e) {
      return '<code class="deck__eq-raw">' + String(tex) + "</code>";
    }
  });

  // Passthrough copy for assets
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.setServerOptions({
    middleware: [(req, res, next) => {
      if (req.url && req.url.startsWith("/assets/vendor/")) res.setHeader("Access-Control-Allow-Origin", "*");
      next();
    }]
  });
  eleventyConfig.ignores.add("src/assets/**");
  eleventyConfig.addPassthroughCopy({ "src/games/wingline": "tools/wingline/play" });
  eleventyConfig.ignores.add("src/games/**");
  // Passthrough copy for PWA files (sw.js is now a Nunjucks template)
  eleventyConfig.addPassthroughCopy({ "src/manifest.json": "manifest.json" });
  eleventyConfig.addPassthroughCopy({ "src/favicon.ico": "favicon.ico" });

  const PH0 = "\uF000", PH1 = "\uF001";
  const SENT_RE = new RegExp(I18N_S0 + "([^" + I18N_S1 + "]*)" + I18N_S1 + "([\\s\\S]*?)" + I18N_S2, "g");
  const PH_RE = new RegExp(PH0 + "(\\d+)" + PH1, "g");

  function phStrip(s, tokens) {
    return s.replace(PH_RE, (m, i) => tokens[+i].val);
  }
  function phTag(tag, tokens) {
    if (tag.indexOf(PH0) === -1) return tag;
    const ann = [];
    const newTag = tag.replace(/([a-zA-Z_:][\w:.-]*)\s*=\s*"([^"]*)"/g, (m, name, val) => {
      if (val.indexOf(PH0) === -1) return m;
      let firstKey = null;
      const plain = val.replace(PH_RE, (mm, i) => {
        if (firstKey === null) firstKey = tokens[+i].key;
        return tokens[+i].val;
      });
      if (firstKey !== null) ann.push(name.toLowerCase() + "=" + firstKey);
      return name + '="' + plain + '"';
    });
    if (!ann.length) return newTag;
    const attr = ' data-i18na="' + ann.join(";") + '"';
    return /\/>$/.test(newTag) ? newTag.replace(/\/>$/, attr + " />") : newTag.replace(/>$/, attr + ">");
  }
  function phText(html, tokens) {
    return html.replace(PH_RE, (m, i) => {
      const tok = tokens[+i];
      const isHtml = /<[a-z!\/]/i.test(tok.val);
      return '<i18n-t data-k="' + tok.key + '"' + (isHtml ? " data-html" : "") + ">" + tok.val + "</i18n-t>";
    });
  }
  function instrumentBody(body, tokens) {
    body = body.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, (b) => phStrip(b, tokens));
    body = body.replace(/<[a-zA-Z][^>]*>/g, (t) => phTag(t, tokens));
    return phText(body, tokens);
  }
  function instrumentHead(head, tokens) {
    const spec = {};
    head = head.replace(/<title>([\s\S]*?)<\/title>/i, (m, inner) => {
      const mm = inner.match(new RegExp("^([\\s\\S]*?)" + PH0 + "(\\d+)" + PH1 + "([\\s\\S]*)$"));
      if (mm) spec.title = { prefix: phStrip(mm[1], tokens), key: tokens[+mm[2]].key, suffix: phStrip(mm[3], tokens) };
      return "<title>" + phStrip(inner, tokens) + "</title>";
    });
    const dm = head.match(/<meta[^>]+name="description"[^>]*>/i);
    if (dm) {
      const pm = dm[0].match(new RegExp(PH0 + "(\\d+)" + PH1));
      if (pm) spec.desc = { key: tokens[+pm[1]].key };
    }
    head = phStrip(head, tokens);
    return head + '<script type="application/json" id="m-i18n-head">' + JSON.stringify(spec) + "</script>";
  }
  eleventyConfig.addTransform("i18nInstrument", function (content) {
    const op = (this.page && this.page.outputPath) || arguments[1];
    if (!op || typeof op !== "string") return content;
    if (op.endsWith(".js")) return content.indexOf(I18N_S0) === -1 ? content : content.replace(SENT_RE, (m, key, val) => val);
    if (!op.endsWith(".html")) return content;
    if (content.indexOf(I18N_S0) === -1) return content;
    const tokens = [];
    const tokenized = content.replace(SENT_RE, (m, key, val) => {
      const i = tokens.length;
      tokens.push({ key, val });
      return PH0 + i + PH1;
    });
    const headEnd = tokenized.indexOf("</head>");
    if (headEnd === -1) return instrumentBody(tokenized, tokens);
    return instrumentHead(tokenized.slice(0, headEnd), tokens) + instrumentBody(tokenized.slice(headEnd), tokens);
  });

  function moduleMapper(out, fileHash) {
    const files = [];
    const walk = (rel) => {
      for (const e of fs.readdirSync(path.join(out, rel), { withFileTypes: true })) {
        const child = rel + "/" + e.name;
        if (child === "assets/mentria" || child.startsWith("assets/vendor/three-")) continue;
        if (e.isDirectory()) walk(child);
        else if (/\.m?js$/.test(e.name)) files.push("/" + child);
      }
    };
    walk("assets");
    const known = new Set(files);
    const LITERAL = /(['"`])((?:\/|\.{1,2}\/)[^'"`?\s$]*\.m?js)(?:\?[^'"`]*)?\1/g;
    const JOINED = /\bimport\s*\(\s*(['"])((?:\/|\.{1,2}\/)[^'"]*)\1\s*\+[^;)]*?\+\s*(['"])([^'"]*\.m?js)\3\s*\)/g;
    const IMPORTED = /(?:\bfrom\s*|\bimport\s*\(?\s*)(['"`])((?:\/|\.{1,2}\/)[^'"`?\s$]*\.m?js)\1/g;
    const MODULE = /^\s*(?:import\b(?!\s*\()|export\b)/m;
    const resolve = (ref, from) => new URL(ref, "https://mentria.ai" + from).pathname;
    const scan = (text, from) => {
      const reach = new Set();
      const imported = new Set();
      for (const m of text.matchAll(LITERAL)) reach.add(resolve(m[2], from));
      for (const m of text.matchAll(IMPORTED)) imported.add(resolve(m[2], from));
      for (const m of text.matchAll(JOINED)) {
        const start = resolve(m[2], from);
        files.filter((f) => f.startsWith(start) && f.endsWith(m[4])).forEach((f) => { reach.add(f); imported.add(f); });
      }
      return { reach: [...reach].filter((f) => known.has(f)), imported };
    };
    const scanned = new Map();
    const inline = new Map();
    const read = (file) => {
      if (!scanned.has(file)) {
        const text = fs.readFileSync(path.join(out, file), "utf8");
        scanned.set(file, Object.assign(scan(text, file), { module: MODULE.test(text) }));
      }
      return scanned.get(file);
    };
    const marker = /<script type="importmap" data-modules>([\s\S]*?)<\/script>/;
    return (html) => {
      const tag = marker.exec(html);
      if (!tag) return html;
      const seen = new Set();
      const wanted = new Set();
      for (const [script] of html.matchAll(/<script\b[\s\S]*?<\/script>/g)) {
        if (!inline.has(script)) inline.set(script, scan(script, "/"));
        inline.get(script).reach.forEach((f) => seen.add(f));
        inline.get(script).imported.forEach((f) => wanted.add(f));
      }
      const queue = [...seen];
      while (queue.length) {
        const file = queue.pop();
        const found = read(file);
        if (found.module) wanted.add(file);
        found.imported.forEach((f) => wanted.add(f));
        found.reach.forEach((f) => { if (!seen.has(f)) { seen.add(f); queue.push(f); } });
      }
      const map = JSON.parse(tag[1]);
      for (const file of [...wanted].sort()) {
        if (known.has(file) && !map.imports[file]) map.imports[file] = file + "?v=" + fileHash(file.slice(1));
      }
      return html.replace(marker, () => Object.keys(map.imports).length ? '<script type="importmap">' + JSON.stringify(map) + "</script>" : "");
    };
  }

  function stabilizeVersions(out) {
    const token = "?v=" + buildHash;
    const known = new Map();
    const fileHash = (rel) => {
      if (!known.has(rel)) {
        let h = null;
        try { h = crypto.createHash("sha1").update(fs.readFileSync(path.join(out, rel))).digest("hex").slice(0, 10); } catch {}
        known.set(rel, h);
      }
      return known.get(rel);
    };
    const refRe = new RegExp("(/[A-Za-z0-9_\\-./%~]+)\\?v=" + buildHash + "(?![A-Za-z0-9])", "g");
    const rewrite = (rel, extra) => {
      const file = path.join(out, rel);
      let s;
      try { s = fs.readFileSync(file, "utf8"); } catch { return; }
      if (s.indexOf(token) === -1) return;
      let next = s.replace(refRe, (m, ref) => {
        let target = ref.replace(/^\//, "");
        try { target = decodeURIComponent(target); } catch {}
        const h = fileHash(target);
        return h ? ref + "?v=" + h : m;
      });
      if (extra) next = extra(next);
      if (next !== s) {
        fs.writeFileSync(file, next);
        known.delete(rel);
      }
    };
    const list = (rel, re) => {
      try { return fs.readdirSync(path.join(out, rel)).filter((n) => re.test(n)).sort().map((n) => rel + "/" + n); } catch { return []; }
    };
    const fragments = list("fragments", /\.html$/);
    fragments.forEach((rel) => rewrite(rel));
    const fragHash = crypto.createHash("sha1");
    fragments.forEach((rel) => { try { fragHash.update(fs.readFileSync(path.join(out, rel))); } catch {} });
    const fragV = fragHash.digest("hex").slice(0, 10);
    list("assets/js", /^site-[a-z]+\.[a-z-]+\.js$/).forEach((rel) => rewrite(rel, (s) => s.split(".html" + token).join(".html?v=" + fragV)));
    const version = '"softwareVersion": "' + buildHash + '"';
    const pages = [];
    const walk = (rel) => {
      for (const e of fs.readdirSync(path.join(out, rel), { withFileTypes: true })) {
        const child = rel ? rel + "/" + e.name : e.name;
        if (e.isDirectory()) { if (child !== "fragments") walk(child); }
        else if (e.name.endsWith(".html")) pages.push(child);
      }
    };
    walk("");
    const withModules = moduleMapper(out, fileHash);
    pages.forEach((rel) => rewrite(rel, (page) => {
      const s = withModules(page);
      if (s.indexOf(version) === -1) return s;
      const blank = s.split(version).join('"softwareVersion": ""');
      const v = crypto.createHash("sha1").update(blank).digest("hex").slice(0, 10);
      return s.split(version).join('"softwareVersion": "' + v + '"');
    }));
    rewrite("sw.js");
    return fragV;
  }

  function writeClientDictionaries(out) {
    const dir = path.join(out, "assets", "i18n");
    fs.mkdirSync(dir, { recursive: true });
    for (const file of fs.readdirSync(I18N_DIR)) {
      if (!file.endsWith(".json")) continue;
      const dict = JSON.parse(fs.readFileSync(path.join(I18N_DIR, file), "utf8"));
      if (dict.tool) { delete dict.tool.finance; delete dict.tool.comms; delete dict.tool.scanner; }
      delete dict.guide_llm;
      fs.writeFileSync(path.join(dir, file), JSON.stringify(dict));
    }
  }

  eleventyConfig.on("eleventy.after", ({ directories, dir }) => {
    const out = (directories && directories.output) || (dir && dir.output) || "build";
    writeClientDictionaries(out);
    const fragV = stabilizeVersions(out);
    const swPath = path.join(out, "sw.js");
    let sw;
    try { sw = fs.readFileSync(swPath, "utf8"); } catch { return; }
    const marker = "/*REVISIONS*/";
    const start = sw.indexOf("const ASSETS = [");
    if (start === -1 || sw.indexOf(marker) === -1) return;
    const list = sw.slice(start, sw.indexOf("];", start));
    const revisions = {};
    for (const m of list.matchAll(/'([^']+)'/g)) {
      const url = m[1];
      if (url.indexOf("?") !== -1) continue;
      if (url.startsWith("/fragments/")) { revisions[url] = fragV; continue; }
      let file = path.join(out, decodeURIComponent(url));
      if (url.endsWith("/")) file = path.join(file, "index.html");
      try { revisions[url] = crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex").slice(0, 10); } catch {}
    }
    let next = sw.replace(marker, JSON.stringify(revisions).slice(1, -1));
    if (process.env.ELEVENTY_RUN_MODE === "build") {
      const precached = new Set(Object.keys(revisions));
      const deckKey = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:feed|learn)\//;
      const core = {};
      const decks = {};
      for (const [key, sha] of Object.entries(integrityMap(out))) (deckKey.test(key) && !precached.has(key) ? decks : core)[key] = sha;
      const deckJson = JSON.stringify(decks);
      const deckSha = crypto.createHash("sha256").update(deckJson).digest("base64url");
      const deckUrl = "/assets/integrity/decks-" + deckSha.slice(0, 16).replace(/[-_]/g, "0") + ".json";
      fs.rmSync(path.join(out, "assets", "integrity"), { recursive: true, force: true });
      fs.mkdirSync(path.join(out, "assets", "integrity"), { recursive: true });
      fs.writeFileSync(path.join(out, deckUrl), deckJson);
      next = next.replace("/*INTEGRITY*/null", JSON.stringify(core)).replace("/*DECKS*/null", JSON.stringify({ url: deckUrl, sha: deckSha }));
    }
    fs.writeFileSync(swPath, next);
  });

  function integrityMap(out) {
    const media = /\.(png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|mp3|ogg|oga|opus|wav|m4a|aac|flac|mp4|webm|mov|m4v|glb|bin|torrent|zip|gz|br|pdf|safetensors)$/i;
    const map = {};
    const walk = (rel) => {
      for (const e of fs.readdirSync(path.join(out, rel), { withFileTypes: true })) {
        const child = rel ? rel + "/" + e.name : e.name;
        if (e.isDirectory()) { if (child !== "assets/integrity") walk(child); continue; }
        if (child === "sw.js" || media.test(e.name)) continue;
        const key = "/" + (e.name === "index.html" ? child.slice(0, -10) : child);
        map[key] = crypto.createHash("sha256").update(fs.readFileSync(path.join(out, child))).digest("base64url");
      }
    };
    walk("");
    return map;
  }

  return {
    dir: {
      input: "src",
      output: "build",  // Output to 'build' to match existing workflow
      includes: "_includes",
      data: "_data"
    }
  };
};

