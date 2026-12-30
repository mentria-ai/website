(function (root) {
  var STOP = {
    en: "a an the i i'm im me my we our you your it its is are was be been am do does did can could would should will may to of in on at for from with without by and or but if so as that this these those there here what which who whom when where why how want wants wanted need needs like please help find get got give make making made use using used show tell let some any all more most very just also about into out up down not no one two thing things something someone way best good free online app apps tool tools website site browser know many much too while today tonight tomorrow now go going goes really around new",
    es: "a al de del el la los las lo un una unos unas y e o u que qué como cómo con sin entre por para en es son ser estar está mi mis tu tus su sus me se te yo quiero quisiera querría necesito puedo puede podría hay cual cuál cuales donde dónde cuando cuándo hacer hago haz crear algo alguna algún más muy ver usar gratis online linea línea app aplicación herramienta herramientas web página sitio navegador saber cuánto cuántos cuánta cuántas he ha hoy ahora mucho muchos demasiado pasar mientras nuevo nueva",
    fr: "a à au aux de des du d le la les l un une et ou que qu qui quoi quel quelle comment avec sans entre par pour en dans sur est sont être mon ma mes ton ta tes son sa ses me se te je j tu il elle on nous vous veux voudrais voudrait besoin ai peux peut puis faire fais créer c ce cet cette ces plus très y où quand n ne pas gratuit gratuite ligne appli application outil outils site web navigateur savoir combien aujourd'hui maintenant trop beaucoup chez pendant nouveau nouvelle",
    'pt-BR': "a à ao aos as às o os de do da dos das um uma uns umas e ou que como com sem entre por para pra em no na nos nas é são ser estar está meu minha meus minhas seu sua se me te eu quero queria gostaria preciso posso pode há qual quais onde quando fazer faço criar algo alguma algum mais muito ver usar grátis gratis online app aplicativo ferramenta ferramentas web página site navegador saber quanto quantos quanta quantas hoje agora demais enquanto passar novo nova",
    ja: "を に の は が と で も へ や か な ね よ から まで より など し する した して したい たい たく て た だ です ます でし まし ました ましょう ください ほしい 欲しい こと もの ため よう 用 方法 やり方 方 できる でき いる ある い なる れる られる せる ない 無料 オンライン アプリ ツール サイト ブラウザ 私 自分 何 どう どこ いい 作る 作り 使う 使い 教え 今日 今 たくさん"
  };
  var CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\u30fc]/;
  var KANJI = /^[\u3400-\u9fff\uf900-\ufaff]+$/;
  var WORDS = /[\p{Script=Latin}\p{N}]+(?:['\u2019][\p{Script=Latin}]+)?|[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]+/gu;
  var FIELDS = [['title', 10], ['keywords', 9], ['slug', 6], ['tags', 4], ['category', 2], ['description', 3], ['tldr', 1.2]];
  var STRONG = { title: 1, keywords: 1, slug: 1, tags: 1 };
  var ENDING = /^(?:e?s|x|ing|e?d|'s)$/;
  var HIRAGANA = /^[\u3041-\u3096\u30fc]{3,}$/;
  var SURE = 0.45;
  var WEAK = 0.4;
  var NEAR = 3;
  var stopSets = {};
  var prepared = typeof WeakMap === 'function' ? new WeakMap() : null;

  function fold(s) {
    return String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/\u2019/g, "'");
  }

  function langOf(code) {
    var want = String(code || 'en').toLowerCase();
    var keys = Object.keys(STOP);
    for (var i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === want || keys[i].slice(0, 2) === want.slice(0, 2)) return keys[i];
    return 'en';
  }

  function stopSet(code) {
    var lang = langOf(code);
    if (!stopSets[lang]) stopSets[lang] = new Set(fold(STOP[lang]).split(/\s+/));
    return stopSets[lang];
  }

  function cjkWords(run, code) {
    try {
      if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        return Array.from(new Intl.Segmenter(langOf(code) === 'ja' ? 'ja' : 'zh', { granularity: 'word' }).segment(run)).map(function (x) { return x.segment; });
      }
    } catch (_) {}
    return run.match(/[\u4e00-\u9fff]+|[\u30a0-\u30ff\u30fc]+|[\u3040-\u309f]+/g) || [run];
  }

  function joinSingles(list) {
    var out = [];
    list.forEach(function (w) {
      var last = out[out.length - 1];
      if (last && KANJI.test(last) && KANJI.test(w) && (last.length === 1 || w.length === 1)) out[out.length - 1] = last + w;
      else out.push(w);
    });
    return out;
  }

  function words(text, code) {
    var out = [];
    (fold(text).match(WORDS) || []).forEach(function (w) {
      if (CJK.test(w)) out = out.concat(joinSingles(cjkWords(w, code)));
      else out.push(plain(w, code));
    });
    return out;
  }

  function plain(word, code) {
    return langOf(code) === 'fr' ? word.replace(/^(?:[cdjlmnst]|qu)'(?=.)/, '') : word;
  }

  function terms(query, code) {
    var stop = stopSet(code);
    var all = words(query, code);
    var kept = all.filter(function (w) {
      if (stop.has(w) || /^\p{N}+$/u.test(w)) return false;
      return !/^[\u3040-\u309f\u30fc]{1,2}$/.test(w);
    });
    return Array.from(new Set(kept.length ? kept : all.filter(function (w) { return !/^\u30fc+$/.test(w); })));
  }

  function toKatakana(s) {
    return s.replace(/[\u3041-\u3096]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) + 96); });
  }

  function prep(entry, code) {
    var hit = prepared && prepared.get(entry);
    if (hit) return hit;
    var made = FIELDS.map(function (f) {
      var text = fold(entry[f[0]]);
      return { name: f[0], weight: f[1], text: text, tight: CJK.test(text) ? text.replace(/\s+/g, '') : text, words: Array.from(new Set((text.match(WORDS) || []).map(function (w) { return plain(w, code); }))) };
    });
    if (prepared) prepared.set(entry, made);
    return made;
  }

  function shared(a, b) {
    var n = 0;
    while (n < a.length && n < b.length && a[n] === b[n]) n++;
    return n;
  }

  function near(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return false;
    var before = [];
    var prev = [];
    for (var j = 0; j <= b.length; j++) prev.push(j);
    for (var i = 1; i <= a.length; i++) {
      var cur = [i];
      var low = i;
      for (var k = 1; k <= b.length; k++) {
        cur.push(Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)));
        if (i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) cur[k] = Math.min(cur[k], before[k - 2] + 1);
        if (cur[k] < low) low = cur[k];
      }
      if (low > limit) return false;
      before = prev;
      prev = cur;
    }
    return prev[b.length] <= limit;
  }

  function typo(term, word) {
    return term.length >= 5 && word.length >= 5 && term[0] === word[0] && near(term, word, Math.min(term.length, word.length) < 8 ? 1 : 2);
  }

  function wordMatch(term, word, inside) {
    if (term === word) return 1;
    if (term.length >= 2 && word.indexOf(term) === 0) return term.length >= 3 ? 0.45 + 0.35 * term.length / word.length : 0.5;
    if (word.length >= 4 && term.indexOf(word) === 0 && term.length - word.length <= 3) return ENDING.test(term.slice(word.length)) ? 0.75 : WEAK;
    var n = shared(term, word);
    if (n >= 5 && n >= 0.7 * Math.max(term.length, word.length)) return WEAK;
    if (inside && term.length >= 4 && word.indexOf(term) > 0) return WEAK;
    return 0;
  }

  function fieldMatch(term, field, loose) {
    if (CJK.test(term)) return field.tight.indexOf(term) >= 0 ? (term.length > 1 ? 1 : 0.5) : 0;
    var best = 0;
    for (var i = 0; i < field.words.length && best < 1; i++) {
      var q = wordMatch(term, field.words[i], STRONG[field.name]);
      if (term.length === 1 && field.name === 'title' && field.words[i].indexOf(term) === 0) q = 0.5;
      if (!q && loose && STRONG[field.name] && typo(term, field.words[i])) q = WEAK;
      if (q > best) best = q;
    }
    return best;
  }

  function matchAll(term, pool, loose, phrase) {
    var df = 0;
    var lone = CJK.test(term) && term.length === 1 && term !== phrase;
    var hits = pool.map(function (fields) {
      var score = 0;
      var best = 0;
      var named = 0;
      var listed = 0;
      fields.forEach(function (f) {
        var q = fieldMatch(term, f, loose);
        if (!q) return;
        if (STRONG[f.name] && !lone) listed = Math.max(listed, q);
        if (STRONG[f.name] && f.name !== 'tags') named = Math.max(named, q);
        best = Math.max(best, f.name === 'tldr' ? 0.5 * q : q);
        score = Math.max(score, f.weight * q) + 0.08 * Math.min(score, f.weight * q);
      });
      if (score) df++;
      return { score: score, best: best, named: named, listed: listed };
    });
    return { df: df, hits: hits, loose: loose };
  }

  function isTool(entry) {
    return entry.type === 'tool' || entry.type === 'extension';
  }

  function readings(phrase, code) {
    if (!HIRAGANA.test(phrase)) return [{ phrase: phrase, list: typed(phrase, code) }];
    var loud = toKatakana(phrase);
    return [{ phrase: phrase, list: [phrase] }, { phrase: loud, list: typed(loud, code) }, { phrase: phrase, list: typed(phrase, code).filter(function (t) { return t.length > 2; }) }];
  }

  function clean(query) {
    return fold(query).trim().replace(/\s+/g, ' ');
  }

  function typed(phrase, code) {
    var list = terms(phrase, code);
    return list.length > 1 && /(?:^|\s)[a-z]$/.test(phrase) ? list.filter(function (t) { return t.length > 1; }) : list;
  }

  function weigh(phrase, list, entries, code) {
    var pool = entries.map(function (e) { return prep(e, code); });
    var per = list.map(function (t) {
      var m = matchAll(t, pool, false, phrase);
      return m.df ? m : matchAll(t, pool, true, phrase);
    }).filter(function (m) { return m.df; });
    var rarity = per.map(function (m) { return Math.log(1 + pool.length / m.df); });
    var total = rarity.reduce(function (a, b) { return a + b; }, 0) || 1;
    var rows = [];
    var tight = CJK.test(phrase);
    var said = tight ? phrase.replace(/\s+/g, '') : phrase;
    var gap = tight ? ',' : ', ';
    entries.forEach(function (entry, i) {
      var score = 0;
      var covered = 0;
      var listed = 0;
      var count = 0;
      var named = 0;
      per.forEach(function (m, t) {
        var h = m.hits[i];
        if (!h.score) return;
        score += h.score * rarity[t];
        covered += rarity[t] * Math.min(1, h.best + 0.2);
        if (h.best >= SURE) count++;
        if (h.listed >= SURE) listed += rarity[t];
        if (h.named) named = Math.max(named, h.named);
      });
      var title = tight ? pool[i][0].tight : pool[i][0].text;
      var keys = gap + (tight ? pool[i][1].tight : pool[i][1].text) + ',';
      var exact = keys.indexOf(gap + said + ',') >= 0;
      var opens = list.length > 1 && keys.indexOf(gap + said) >= 0;
      var titled = list.every(function (t) { return fieldMatch(t, pool[i][0], false) >= SURE; });
      if (!score && !exact && !opens) return;
      var cover = Math.max(covered / total, exact ? 1 : 0);
      if (title === said) score += 200;
      else if (title.indexOf(said) === 0) score += exact ? 63 : 60;
      else if (entry.type !== 'post' && (' ' + title + ' ').indexOf(' ' + said + ' ') >= 0) score += 30;
      else if (list.length > 1 && title.indexOf(said) >= 0) score += 30;
      if (exact && title !== said) score += 25 - Math.min(10, keys.slice(0, keys.indexOf(gap + said + ',')).split(',').length);
      else if (opens) score += 12;
      if ((isTool(entry) || entry.type === 'page') && (named >= SURE || exact || opens)) score *= 1.5;
      rows.push({ entry: entry, score: score * (0.35 + 0.65 * cover), cover: cover, count: count, named: named, listed: listed / total, titled: titled, said: exact || opens || (said.length > 1 && title.indexOf(said) === 0) });
    });
    rows.sort(function (a, b) {
      return b.score - a.score || String(a.entry.title).length - String(b.entry.title).length || (String(a.entry.slug) < String(b.entry.slug) ? -1 : 1);
    });
    return { rows: rows, known: per.length, loose: per.some(function (m) { return m.loose; }) };
  }

  function apart(rows, list, code) {
    if (list.length < 2) return rows;
    var picked = rows.slice(0, 1);
    list.forEach(function (t) {
      var own = rows.find(function (r) { return prep(r.entry, code).some(function (f) { return STRONG[f.name] && fieldMatch(t, f, false) >= SURE; }); });
      if (own && picked.indexOf(own) === -1) picked.push(own);
    });
    return picked.concat(rows.filter(function (r) { return picked.indexOf(r) === -1; }));
  }

  function counted(phrase, list, entries, code) {
    var digits = phrase.split(' ').filter(function (w) { return /^\p{N}+$/u.test(w); });
    if (list.length !== 1 || digits.length !== 1 || digits[0] === list[0]) return [];
    return entries.filter(function (e) {
      return e.category === 'Game' && prep(e, code).some(function (f) { return (f.name === 'title' || f.name === 'keywords') && f.words.indexOf(digits[0]) >= 0; });
    });
  }

  function sort(phrase, list, entries, code) {
    var got = weigh(phrase, list, entries, code);
    var size = list.length;
    var miss = size > 5 ? 2 : size > 3 ? 1 : 0;
    var filler = stopSet(code);
    var idle = list.every(function (t) { return filler.has(t); });
    var hits = [];
    var rest = [];
    got.rows.forEach(function (r) {
      if (r.said || (idle ? r.titled : size - r.count <= miss && r.listed >= 0.5)) hits.push(r);
      else if (!idle && r.cover >= 0.3) rest.push(r);
    });
    var own = function (r) { return r.entry; };
    var games = hits.length && hits[0].named === 1 ? [] : counted(phrase, list, entries, code);
    if (games.length) return { hits: games.concat(hits.map(own).filter(function (e) { return games.indexOf(e) === -1; })), near: [] };
    return { hits: hits.map(own), near: apart(rest, list, code).slice(0, NEAR).map(own) };
  }

  function find(query, entries, code) {
    var phrase = clean(query);
    var got = seek(phrase, entries, code);
    var split = got.hits.length ? phrase : phrase.replace(/(^|\s)(\p{Script=Latin}{3,})(\p{N}+)(?=\s|$)/gu, '$1$2 $3');
    if (split === phrase) return got;
    var games = counted(split, typed(split, code), entries, code);
    return games.length ? { hits: games, near: [] } : got;
  }

  function seek(phrase, entries, code) {
    var best = { hits: [], near: [] };
    if (!phrase) return best;
    readings(phrase, code).some(function (r) {
      if (!r.list.length) return false;
      var got = sort(r.phrase, r.list, entries, code);
      if (got.hits.length || !best.near.length) best = got;
      return got.hits.length > 0;
    });
    return best;
  }

  function opens(entry, phrase) {
    return fold(entry.title).indexOf(phrase) === 0;
  }

  function leads(query, entry, tools) {
    var phrase = clean(query);
    if (!entry.leads || fold(entry.keywords).split(/\s*,\s*/).indexOf(phrase) === -1) return false;
    var tight = CJK.test(phrase);
    return !tools.some(function (t) {
      var name = clean(t.title);
      return tight ? phrase.indexOf(name) >= 0 : (' ' + phrase + ' ').indexOf(' ' + name + ' ') >= 0;
    });
  }

  function join(query, tools, others) {
    var phrase = clean(query);
    var named = tools.length && opens(tools[0], phrase);
    var first = others.filter(function (e) { return leads(query, e, tools) || (!named && opens(e, phrase)); });
    return { first: first, last: others.filter(function (e) { return first.indexOf(e) === -1; }) };
  }

  function rank(query, entries, code) {
    var pages = entries.filter(function (e) { return e.type === 'page'; });
    var rest = pages.length ? entries.filter(function (e) { return e.type !== 'page'; }) : entries;
    var pool = rest.filter(isTool);
    var tools = pool.length ? find(query, pool, code) : { hits: [], near: [] };
    var got = mixed(clean(query), rest, tools, code);
    var found = pages.length ? find(query, pages, code).hits : [];
    if (!found.length) return got;
    var place = join(query, tools.hits, found);
    var at = got.results.lastIndexOf(tools.hits[tools.hits.length - 1]) + 1;
    var results = got.close === true ? got.results : [];
    return { results: place.first.concat(results.slice(0, at), place.last, results.slice(at)), close: true };
  }

  function mixed(phrase, entries, tools, code) {
    if (phrase.length === 1 && !CJK.test(phrase)) return { results: entries.some(isTool) ? tools.hits : find(phrase, entries, code).hits, close: true };
    var got = { results: [], close: true };
    var size = 0;
    readings(phrase, code).some(function (r) {
      var next = rankPhrase(r.phrase, r.list, entries, code);
      if (next.results.length || !got.results.length) { got = next; size = r.list.length; }
      return next.close === true && next.results.length > 0;
    });
    var sure = tools.hits;
    if (got.close !== true) {
      if (sure.length) return { results: sure, close: true };
      if (tools.near.length) return { results: tools.near, close: 'near' };
      return got;
    }
    var found = got.results.filter(isTool);
    var posts = got.results.length > found.length;
    var known = sure.concat(tools.near.filter(function (e) { return found.indexOf(e) !== -1; }));
    var weak = known.slice(sure.length).concat(found.filter(function (e) { return size > 1 && known.indexOf(e) === -1; }));
    if (!sure.length && !posts) return { results: weak, close: weak.length ? 'near' : got.close };
    var queue = size === 1 ? sure.slice() : sure.concat(weak);
    var out = [];
    var last = 0;
    got.results.forEach(function (e) {
      if (!isTool(e)) { out.push(e); return; }
      if (!queue.length) return;
      out.push(queue.shift());
      last = out.length;
    });
    out.splice.apply(out, [last, 0].concat(queue));
    return { results: size === 1 ? out.concat(weak) : out, close: true };
  }

  function rankPhrase(phrase, list, entries, code) {
    if (!phrase || !list.length) return { results: [], close: true };
    var got = weigh(phrase, list, entries, code);
    var scored = got.rows;
    if (!scored.length) return { results: [], close: list.length === 1 };
    var known = got.known;
    var partial = known * 2 <= list.length;
    var need = Math.ceil(known / 2);
    var good = partial && list.length > 2 ? [] : scored.filter(function (s) {
      return s.count >= need && s.count && (list.length < 3 || (s.cover >= 0.4 && (s.named || s.count === known)));
    });
    if (!good.length || (list.length > 2 && good[0].count * 2 < list.length)) {
      var only = entries.some(isTool);
      var close = scored.filter(function (s) { return (!only || isTool(s.entry)) && s.named >= WEAK; }).slice(0, NEAR);
      return { results: close.map(function (s) { return s.entry; }), close: close.length ? 'near' : false };
    }
    var top = good[0].score;
    var mostly = known > 1 && good.some(function (s) { return s.count === known; });
    var kept = good.filter(function (s) { return s.score >= top * (partial ? 0.5 : known === 1 ? 0.04 : mostly ? 0.3 : 0.4); });
    return { results: kept.map(function (s) { return s.entry; }), close: partial ? 'near' : true };
  }

  var api = { find: find, rank: rank, leads: leads, terms: terms, fold: fold };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MentriaSearchRank = api;
})(typeof window !== 'undefined' ? window : globalThis);
