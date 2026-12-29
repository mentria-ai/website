(function () {
  'use strict';
  var P = window.MentriaPacks, S = window.MentriaStore, M = window.MentriaStream;
  var scroller = document.getElementById('stream');
  var dyn = document.getElementById('stream-dynamic');
  var tailEl = document.getElementById('stream-tail');
  var more = document.getElementById('stream-more');
  if (!P || !S || !M || !scroller || !dyn || !tailEl) return;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  var tail = M.packs, byId = M.byId, prefix = M.prefix, lang = M.lang;
  var t = M.t, tx = M.tx, seededOrder = M.seededOrder, metaFor = M.metaFor;
  var hero = M.hero.state;
  var daily = window.MENTRIA_STREAM_DAILY || [];
  var tools = (window.MENTRIA_STREAM_TOOLS || []).filter(function (x) { return !window.MentriaApps || window.MentriaApps.has(x.slug); });
  var MAX_PACKS = 6, PAGE = 24;
  var shown = {};
  var uid = 0;

  function coverCard(item, kind, label) {
    var sec = el('section', 'feed-card stream-card stream-card--cover');
    sec.dataset.packId = item.id;
    if (item.cover) sec.style.setProperty('--feed-card-bg', 'url("' + item.cover + '")');
    var href = item.href || (prefix + '/learn/' + item.id + '/');
    var n = ++uid;
    sec.innerHTML =
      (item.cover ? '<img class="feed-card__media" src="' + esc(item.cover) + '" alt="' + esc(tx(item.title)) + '" aria-hidden="true" loading="lazy" decoding="async">' : '<div class="feed-card__color-bg stream-card__blank"></div>') +
      '<div class="feed-card__gradient"></div>' +
      '<div class="stream-chip stream-chip--' + kind + '">' + esc(label) + '</div>' +
      '<div class="feed-card__info">' +
        '<p class="feed-card__caption">' + esc(item.meta || '') + '</p>' +
        '<h2 class="feed-card__title" id="sc-t' + n + '">' + esc(tx(item.title)) + '</h2>' +
        '<a class="pack-btn pack-btn--primary stream-card__cta" id="sc-a' + n + '" aria-labelledby="sc-a' + n + ' sc-t' + n + '" href="' + esc(href) + '">' + esc(item.cta || t('open')) + '</a>' +
      '</div>';
    if (!item.cover && window.MentriaBackdrop) { var bl = sec.querySelector('.stream-card__blank'); window.MentriaBackdrop.apply(bl, 'cover/' + item.id); sec.style.setProperty('--feed-card-bg', bl.style.backgroundImage); }
    if (item.cover) blankOnError(sec.querySelector('.feed-card__media'), 'cover/' + item.id);
    return sec;
  }

  function blankOnError(img, seed) {
    if (!img) return;
    var swap = function () {
      var sec = img.closest('.feed-card');
      var blank = el('div', 'feed-card__color-bg stream-card__blank');
      img.replaceWith(blank);
      if (!window.MentriaBackdrop) return;
      window.MentriaBackdrop.apply(blank, seed);
      if (sec) sec.style.setProperty('--feed-card-bg', blank.style.backgroundImage);
    };
    if (img.classList.contains('is-broken')) swap();
    else img.addEventListener('error', swap);
  }

  var currentIo = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { e.target.classList.toggle('is-current', e.isIntersecting && e.intersectionRatio > 0.55); });
  }, { root: scroller, threshold: [0.55] }) : null;
  var nearIo = currentIo ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) { e.target.setAttribute('data-near', ''); nearIo.unobserve(e.target); } });
  }, { root: scroller, rootMargin: '100% 0px' }) : null;
  function watchCurrent(root) {
    var cards = (root || scroller).querySelectorAll('.feed-card');
    if (!currentIo) { Array.prototype.forEach.call(cards, function (c) { c.setAttribute('data-near', ''); }); return; }
    Array.prototype.forEach.call(cards, function (c) { if (!c.dataset.watched) { c.dataset.watched = '1'; currentIo.observe(c); nearIo.observe(c); } });
  }
  function ambient(sec, url) {
    if (url) sec.style.setProperty('--feed-card-bg', 'url("' + url + '")');
  }

  function loadNative(id) {
    return fetch('/learn/' + encodeURIComponent(id) + '/pack.json', { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  function firstPacks(list, rankOf) {
    if (list.length <= MAX_PACKS) return list;
    return list.map(function (x, i) { return { x: x, i: i, k: rankOf(x) }; })
      .sort(function (a, b) { return (a.k.due - b.k.due) || (b.k.open - a.k.open) || (b.k.last - a.k.last) || (b.k.added - a.k.added) || (a.i - b.i); })
      .slice(0, MAX_PACKS)
      .sort(function (a, b) { return a.i - b.i; })
      .map(function (o) { return o.x; });
  }

  function activePacks() {
    var touched = S.list('packs').filter(function (k) { return k.indexOf('p.') === 0; }).map(function (k) { return k.slice(2); });
    return P.list().then(function (allRows) {
      var now = Date.now();
      var rank = function (id, total, added) {
        var pr = P.getProgress(id), due = Infinity;
        Object.keys(pr.cards || {}).forEach(function (k) { var c = pr.cards[k]; if (P.isDue(c, now) && c.d < due) due = c.d; });
        return { due: due, open: P.doneCount(pr) < total ? 1 : 0, last: pr.last || 0, added: added || 0 };
      };
      var byCourse = {};
      allRows.forEach(function (r) { var cid = P.courseOf(r); if (cid) (byCourse[cid] = byCourse[cid] || []).push(r); });
      var rows = allRows.filter(function (r) { return !P.courseOf(r); });
      Object.keys(byCourse).forEach(function (cid) {
        var packs = byCourse[cid].sort(function (a, b) { return (a.course.order || 0) - (b.course.order || 0); });
        var picked = false;
        packs.forEach(function (r) {
          var pr = P.getProgress(r.id);
          var seen = P.doneCount(pr);
          var due = Object.keys(pr.cards || {}).some(function (id) { return P.isDue(pr.cards[id], now); });
          if (!picked && seen < r.cards) { picked = true; rows.push(r); }
          else if (due) rows.push(r);
        });
      });
      var importedIds = allRows.map(function (r) { return r.id; });
      var nativeIds = touched.filter(function (id) { return byId[id] && importedIds.indexOf(id) < 0; });
      nativeIds.sort(function (a, b) { return (P.getProgress(b).last || 0) - (P.getProgress(a).last || 0); });
      var jobs = [];
      firstPacks(rows, function (r) { return rank(r.id, r.cards, r.updated || r.added); }).forEach(function (r) { jobs.push(P.get(r.id).then(function (row) { return row && row.pack ? { pack: P.normalize(row.pack), native: false, meta: row } : null; })); });
      firstPacks(nativeIds, function (id) { return rank(id, byId[id].cards, 0); }).forEach(function (id) { jobs.push(loadNative(id).then(function (p) { return p ? { pack: P.normalize(p), native: true, meta: byId[id] } : null; })); });
      return Promise.all(jobs).then(function (list) { return list.filter(Boolean); });
    });
  }

  function orderedCards(pack) {
    var map = {}; pack.cards.forEach(function (c) { map[c.id] = c; });
    var out = [];
    pack.sections.forEach(function (s) { s.cards.forEach(function (id) { if (map[id]) out.push(map[id]); }); });
    return out;
  }

  function buildDynamic(packs) {
    var now = Date.now();
    var dailyItems = [], toolItems = [];
    var items = [];
    var due = [], open = [];
    packs.forEach(function (entry) {
      if (entry.pack.id === hero.contId) return;
      var progress = P.getProgress(entry.pack.id);
      var readMode = progress.mode === 'read';
      var cards = orderedCards(entry.pack);
      if (cards.some(function (c) { return P.isDue(progress.cards[c.id], now); })) due.push(entry);
      else if (cards.some(function (c) { return readMode ? !progress.cards[c.id] : !P.isDone(c, progress.cards[c.id]); })) open.push(entry);
    });
    due.forEach(function (entry) { items.push({ kind: 'review', entry: entry }); });

    var todayKey = P.dayKey();
    daily.filter(function (d) { return d.date === todayKey; }).forEach(function (d) { dailyItems.push({ kind: 'daily', item: d }); });
    var puzzleDay = Math.floor((now - Date.UTC(2026, 11, 28)) / 86400000) + 1;
    var puzzleDate = new Date(now).toISOString().slice(0, 10);
    var played = ['minesweeper', 'chess', 'sudoku'].filter(function (g) { return S.get('games', 'daily_' + g + '_' + puzzleDate); }).length;
    if (puzzleDay > 0 && played < 3) dailyItems.push({ kind: 'daily', item: { kind: 'puzzles', title: t('puzzles_title'), text: t('puzzles_text'), href: prefix + '/daily/', cta: t('puzzles_cta'), chip: t('puzzles_chip', { n: puzzleDay }) } });
    if (tools.length) {
      var tool = seededOrder(tools, 1)[0];
      toolItems.push({ kind: 'daily', item: { kind: 'tool', title: tx(tool.title), text: tx(tool.summary), href: prefix + '/tools/' + tool.slug + '/', cta: t('open_tool'), chip: t('try_tool') } });
    }
    if (new Date().getDay() === 6) toolItems.push({ kind: 'daily', item: { kind: 'lab', title: t('lab_title'), text: t('lab_text'), href: prefix + '/tools/ai-chat/', cta: t('open_tool'), chip: t('lab') } });

    var picks = [];
    var busy = {};
    packs.forEach(function (e) { busy[e.pack.id] = true; });
    if (hero.pickId) busy[hero.pickId] = true;
    seededOrder(tail, 2).some(function (x) {
      if (busy[x.id]) return false;
      var pr = P.getProgress(x.id);
      if (P.doneCount(pr) >= x.cards) return false;
      picks.push(x);
      return picks.length >= 2;
    });
    picks.forEach(function (x) { items.push({ kind: 'today', pick: x }); });
    items = items.concat(dailyItems);
    open.forEach(function (entry) { items.push({ kind: 'next', entry: entry }); });
    items = items.concat(toolItems);
    if (window.MentriaAudience && window.MentriaAudience.wantsCard()) items.push({ kind: 'updates' });
    return { items: items, packs: packs };
  }

  function localHref(href) {
    var path = href.split('#')[0].split('?')[0];
    if (path.charAt(0) !== '/' || path.charAt(1) === '/' || path.indexOf('/assets/') === 0 || path.slice(-1) !== '/') return href;
    (window.MENTRIA_LOCALES || []).some(function (l) {
      if (!l.prefix || path.indexOf(l.prefix + '/') !== 0) return false;
      href = href.slice(l.prefix.length);
      path = path.slice(l.prefix.length);
      return true;
    });
    return (window.MENTRIA_EN_ONLY || []).indexOf(path) < 0 ? prefix + href : href;
  }

  function renderDynamic(res) {
    var renderedAt = Date.now();
    var frag = document.createDocumentFragment();
    res.items.forEach(function (it) {
      if (it.kind === 'today') {
        shown[it.pick.id] = true;
        var again = packSection(tailEl, it.pick.id);
        if (again) again.remove();
        frag.appendChild(coverCard({ id: it.pick.id, title: it.pick.title, cover: it.pick.cover, meta: metaFor(it.pick), cta: t('start') }, 'today', t('today')));
        return;
      }
      if (it.kind === 'updates') {
        var ask = window.MentriaAudience.homeCard();
        if (window.MentriaBackdrop) { window.MentriaBackdrop.apply(ask, 'daily/updates', { dim: 0.8 }); ask.style.setProperty('--feed-card-bg', ask.style.backgroundImage); }
        frag.appendChild(ask);
        return;
      }
      if (it.kind === 'daily') {
        var d = it.item, href = localHref(tx(d.href)), n = ++uid;
        var note = el('section', 'feed-card stream-card stream-card--note stream-card--daily');
        if (d.image) { note.classList.add('stream-card--cover'); note.classList.remove('stream-card--note'); note.style.setProperty('--feed-card-bg', 'url("' + d.image + '")'); }
        var chip = '<p class="stream-chip stream-chip--today">' + esc(tx(d.chip) || t('today')) + '</p>';
        note.innerHTML =
          (d.image ? '<img class="feed-card__media" src="' + esc(d.image) + '" alt="' + esc(tx(d.title)) + '" aria-hidden="true" loading="lazy" decoding="async"><div class="feed-card__gradient"></div>' + chip : '') +
          '<div class="' + (d.image ? 'feed-card__info' : 'stream-note') + '">' +
            (d.image ? '' : chip) +
            '<h2 class="' + (d.image ? 'feed-card__title' : 'stream-note__title') + '" id="sc-t' + n + '">' + esc(tx(d.title)) + '</h2>' +
            (d.text ? '<p class="' + (d.image ? 'feed-card__caption stream-card__text' : 'stream-note__text') + '">' + esc(tx(d.text)) + '</p>' : '') +
            (href ? '<a class="pack-btn pack-btn--primary stream-card__cta" id="sc-a' + n + '" aria-labelledby="sc-a' + n + ' sc-t' + n + '" href="' + esc(href) + '">' + esc(tx(d.cta) || t('open')) + '</a>' : '') +
          '</div>';
        if (!d.image && window.MentriaBackdrop) { window.MentriaBackdrop.apply(note, 'daily/' + (d.kind || 'note') + '/' + tx(d.title), { dim: 0.8 }); note.style.setProperty('--feed-card-bg', note.style.backgroundImage); }
        if (d.image) { ambient(note, d.image); blankOnError(note.querySelector('.feed-card__media'), 'daily/' + (d.kind || 'note') + '/' + tx(d.title)); }
        frag.appendChild(note);
        return;
      }
      var entry = it.entry, pack = entry.pack;
      var x = byId[pack.id] || { source: 'import', cards: pack.cards.length };
      var href = entry.native ? prefix + '/learn/' + pack.id + '/' : prefix + '/learn/play/?id=' + encodeURIComponent(pack.id);
      var cover = (byId[pack.id] && byId[pack.id].cover) || pack.cover || (entry.meta && entry.meta.cover) || '';
      shown[pack.id] = true;
      var twin = packSection(tailEl, pack.id);
      if (twin) twin.remove();
      frag.appendChild(coverCard({ id: pack.id, title: pack.title, cover: cover, meta: metaFor(x, P.getProgress(pack.id)), cta: t('continue'), href: href }, it.kind, it.kind === 'review' ? t('review') : t('continue')));
    });
    dyn.appendChild(frag);
    watchCurrent(dyn);
  }

  function refreshTail() {
    Array.prototype.forEach.call(tailEl.querySelectorAll('.stream-card'), function (s) {
      var x = byId[s.dataset.packId];
      var cap = s.querySelector('.feed-card__caption');
      if (x && cap) cap.textContent = metaFor(x, P.getProgress(s.dataset.packId));
    });
  }

  function reorderTail() {
    var order = seededOrder(tail, 3);
    var existing = {};
    Array.prototype.forEach.call(tailEl.querySelectorAll('.stream-card'), function (s) { existing[s.dataset.packId] = s; });
    var frag = document.createDocumentFragment();
    var pending = [];
    order.forEach(function (x) {
      if (existing[x.id]) { frag.appendChild(existing[x.id]); }
      else pending.push(x);
    });
    tailEl.innerHTML = '';
    tailEl.appendChild(frag);
    refreshTail();
    if (!pending.length || !more) return;
    var io = new IntersectionObserver(function (entries) {
      if (!entries.some(function (e) { return e.isIntersecting; })) return;
      var batch = pending.splice(0, PAGE);
      var f = document.createDocumentFragment();
      batch.forEach(function (x) { if (shown[x.id]) return; f.appendChild(coverCard({ id: x.id, title: x.title, cover: x.cover, meta: metaFor(x, P.getProgress(x.id)) }, x.collection, x.collection === 'source' ? 'Source' : 'Deep Cuts')); });
      tailEl.appendChild(f);
      watchCurrent(tailEl);
      if (!pending.length) { io.disconnect(); more.remove(); }
    }, { root: scroller, rootMargin: '200% 0px' });
    io.observe(more);
  }

  Array.prototype.forEach.call(document.querySelectorAll('#stream-tail .stream-card__blank'), function (b) { var sec = b.closest('.stream-card'); if (window.MentriaBackdrop && sec) { window.MentriaBackdrop.apply(b, 'cover/' + sec.dataset.packId); sec.style.setProperty('--feed-card-bg', b.style.backgroundImage); } });
  Array.prototype.forEach.call(tailEl.querySelectorAll('img.feed-card__media'), function (img) { var sec = img.closest('.stream-card'); if (sec) blankOnError(img, 'cover/' + sec.dataset.packId); });

  function importedContinue(packs) {
    if (hero.contId) return;
    var imported = null, last = -1;
    packs.forEach(function (e) {
      if (e.native) return;
      var pr = P.getProgress(e.pack.id), seen = P.doneCount(pr), total = e.pack.cards.length;
      if (seen && seen < total && (pr.last || 0) > last) { last = pr.last || 0; imported = { id: e.pack.id, title: e.pack.title, cover: e.pack.cover || (e.meta && e.meta.cover), total: total, seen: seen, collection: 'import', href: prefix + '/learn/play/?id=' + encodeURIComponent(e.pack.id) }; }
    });
    if (imported) M.hero.render(imported);
  }

  function packSection(root, id) {
    for (var n = root.firstElementChild; n; n = n.nextElementSibling) {
      if (n.dataset.packId === id) return n;
    }
    return null;
  }

  function land(id) {
    var target = packSection(dyn, id) || packSection(tailEl, id);
    if (!target) return;
    scroller.scrollTop = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  }

  var openedPack = null;
  scroller.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var sec = a.closest('.stream-card[data-pack-id]');
    openedPack = sec ? sec.dataset.packId : null;
  });

  (function () {
    var root = document.documentElement;
    var offline = document.getElementById('m-offline');
    var armed = false, away = false, lastY = 0, run = 0;
    function setAway(v) {
      if (v && offline && !offline.hidden) v = false;
      if (v === away) return;
      away = v;
      root.classList.toggle('is-chrome-away', v);
    }
    function arm() {
      if (armed) return;
      armed = true;
      lastY = scroller.scrollTop;
      run = 0;
    }
    ['touchstart', 'pointerdown', 'wheel', 'keydown'].forEach(function (t) {
      window.addEventListener(t, arm, { passive: true });
    });
    scroller.addEventListener('scroll', function () {
      var y = scroller.scrollTop;
      var d = y - lastY;
      lastY = y;
      if (!armed) return;
      if (y < 48 || y + scroller.clientHeight > scroller.scrollHeight - 48) { run = 0; setAway(false); return; }
      if ((d > 0) !== (run > 0)) run = 0;
      run += d;
      if (run > 40) setAway(true);
      else if (run < -24) setAway(false);
    }, { passive: true });
    Array.prototype.forEach.call(document.querySelectorAll('.site-header, .app-bar'), function (el) {
      el.addEventListener('focusin', function () { setAway(false); });
    });
    scroller.addEventListener('click', function (e) {
      if (!away || e.defaultPrevented) return;
      var hit = e.target.closest ? e.target.closest('a, button, input, textarea, select, label, summary, [role="button"], [tabindex]') : null;
      if (hit && hit !== scroller && scroller.contains(hit)) return;
      setAway(false);
    });
    if (window.matchMedia && window.matchMedia('(hover: hover)').matches) {
      window.addEventListener('mousemove', function (e) {
        if (away && (e.clientY < 10 || e.clientY > window.innerHeight - 10)) setAway(false);
      }, { passive: true });
    }
  })();

  watchCurrent();
  reorderTail();
  activePacks().then(function (packs) {
    importedContinue(packs);
    return buildDynamic(packs);
  }).then(renderDynamic).catch(function (e) { console.error('stream', e); });
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    var back = openedPack;
    openedPack = null;
    M.hero.render(M.hero.nativeContinue());
    refreshTail();
    activePacks().then(function (packs) {
      importedContinue(packs);
      return buildDynamic(packs);
    }).then(function (res) {
      dyn.innerHTML = '';
      renderDynamic(res);
      if (back) land(back);
    }).catch(function () {});
  });
})();
