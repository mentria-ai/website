(function (root) {
  var STOP = {
    en: "a an the i i'm im me my we our you your it its is are was be been am do does did can could would should will may to of in on at for from with without by and or but if so as that this these those there here what which who whom when where why how want wants wanted need needs like please help find get got give make making made use using used show tell let some any all more most very just also about into out up down not no one two thing things something someone way best good free online app apps tool tools website site browser know many much too while today tonight tomorrow now going goes really around new",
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
      return { name: f[0], weight: f[1], text: text, words: Array.from(new Set((text.match(WORDS) || []).map(function (w) { return plain(w, code); }))) };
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
    var prev = [];
    for (var j = 0; j <= b.length; j++) prev.push(j);
    for (var i = 1; i <= a.length; i++) {
      var cur = [i];
      var low = i;
      for (var k = 1; k <= b.length; k++) {
        cur.push(Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)));
        if (cur[k] < low) low = cur[k];
      }
      if (low > limit) return false;
      prev = cur;
    }
    return prev[b.length] <= limit;
  }

  function wordMatch(term, word, inside) {
    if (term === word) return 1;
    if (term.length >= 2 && word.indexOf(term) === 0) return term.length >= 3 ? 0.45 + 0.35 * term.length / word.length : 0.5;
    if (word.length >= 4 && term.indexOf(word) === 0 && term.length - word.length <= 3) return 0.75;
    var n = shared(term, word);
    if (n >= 5 && n >= 0.7 * Math.max(term.length, word.length)) return 0.6;
    if (inside && term.length >= 4 && word.indexOf(term) > 0) return 0.45;
    return 0;
  }

  function fieldMatch(term, field, loose) {
    if (CJK.test(term)) return field.text.indexOf(term) >= 0 ? (term.length > 1 ? 1 : 0.5) : 0;
    var best = 0;
    for (var i = 0; i < field.words.length && best < 1; i++) {
      var q = wordMatch(term, field.words[i], STRONG[field.name]);
      if (!q && loose && term.length >= 5 && STRONG[field.name] && near(term, field.words[i], term.length >= 8 ? 2 : 1)) q = 0.5;
      if (q > best) best = q;
    }
    return best;
  }

  function matchAll(term, pool, loose) {
    var df = 0;
    var hits = pool.map(function (fields) {
      var score = 0;
      var best = 0;
      var named = 0;
      fields.forEach(function (f) {
        var q = fieldMatch(term, f, loose);
        if (!q) return;
        if (STRONG[f.name] && f.name !== 'tags') named = Math.max(named, q);
        best = Math.max(best, f.name === 'tldr' ? 0.5 * q : q);
        score = Math.max(score, f.weight * q) + 0.08 * Math.min(score, f.weight * q);
      });
      if (score) df++;
      return { score: score, best: best, named: named };
    });
    return { df: df, hits: hits };
  }

  function isTool(entry) {
    return entry.type === 'tool' || entry.type === 'extension';
  }

  function rank(query, entries, code) {
    var phrase = fold(query).trim().replace(/\s+/g, ' ');
    if (/^[\u3041-\u3096\u30fc]{3,}$/.test(phrase)) {
      var loud = rankPhrase(toKatakana(phrase), entries, code);
      if (loud.results.length) return loud;
    }
    return rankPhrase(phrase, entries, code);
  }

  function rankPhrase(phrase, entries, code) {
    var list = terms(phrase, code);
    if (!phrase || !list.length) return { results: [], close: true };
    var pool = entries.map(function (e) { return prep(e, code); });
    var per = list.map(function (t) {
      var m = matchAll(t, pool, false);
      return m.df ? m : matchAll(t, pool, true);
    }).filter(function (m) { return m.df; });
    if (!per.length) return { results: [], close: list.length === 1 };
    var rarity = per.map(function (m) { return Math.log(1 + pool.length / m.df); });
    var total = rarity.reduce(function (a, b) { return a + b; }, 0);
    var scored = [];
    entries.forEach(function (entry, i) {
      var score = 0;
      var covered = 0;
      var count = 0;
      var named = 0;
      per.forEach(function (m, t) {
        var h = m.hits[i];
        if (!h.score) return;
        score += h.score * rarity[t];
        covered += rarity[t] * Math.min(1, h.best + 0.2);
        if (h.best >= 0.45) count++;
        if (h.named) named = Math.max(named, h.named);
      });
      if (!score) return;
      var title = pool[i][0].text;
      var cover = covered / total;
      if (title === phrase) score += 200;
      else if (title.indexOf(phrase) === 0) score += (', ' + pool[i][1].text + ',').indexOf(', ' + phrase + ',') >= 0 ? 63 : 60;
      else if (list.length > 1 && title.indexOf(phrase) >= 0) score += 30;
      if (isTool(entry)) score *= 1.5;
      scored.push({ entry: entry, score: score * (0.35 + 0.65 * cover), cover: cover, count: count, named: named });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    var known = per.length;
    var partial = known * 2 <= list.length;
    var need = Math.ceil(known / 2);
    var good = partial && list.length > 2 ? [] : scored.filter(function (s) {
      return s.count >= need && (list.length < 3 || (s.cover >= 0.4 && (s.named || s.count === known)));
    });
    if (!good.length || (list.length > 2 && good[0].count * 2 < list.length)) {
      var near = scored.filter(function (s) { return isTool(s.entry) && s.named >= 0.6; }).slice(0, 3);
      return { results: near.map(function (s) { return s.entry; }), close: near.length ? 'near' : false };
    }
    var top = good[0].score;
    var mostly = known > 1 && good.some(function (s) { return s.count === known; });
    var kept = good.filter(function (s) { return s.score >= top * (partial ? 0.5 : known === 1 ? 0.04 : mostly ? 0.3 : 0.4); });
    return { results: kept.map(function (s) { return s.entry; }), close: partial ? 'near' : true };
  }

  var api = { rank: rank, terms: terms, fold: fold };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MentriaSearchRank = api;
})(typeof window !== 'undefined' ? window : globalThis);
