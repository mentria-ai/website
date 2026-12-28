(function () {
  'use strict';
  var launcher = document.querySelector('.launcher');
  var pages = document.querySelector('.launcher__pages');
  var pinnedBand = document.getElementById('launcher-pinned');
  var pinnedRow = document.getElementById('launcher-pinned-row');
  var band = document.getElementById('launcher-recents');
  var row = document.getElementById('launcher-recents-row');
  var find = document.getElementById('tools-find');
  var none = document.getElementById('launcher-nomatch');
  if (!launcher || !pages) return;

  function getPins() {
    var v = window.MentriaStore ? window.MentriaStore.get('ui', 'pinned_tools') : null;
    return Array.isArray(v) ? v : [];
  }
  function setPins(pins) {
    if (window.MentriaStore) window.MentriaStore.set('ui', 'pinned_tools', pins);
  }

  function tileName(tile) {
    var l = tile.querySelector('.launch-tile__label');
    return l ? l.textContent.trim() : tile.getAttribute('data-slug');
  }

  function gated(tile) {
    var req = tile.getAttribute('data-requires') || tile.getAttribute('data-needs');
    return !!req && document.documentElement.classList.contains('mentria-no-' + req);
  }

  function pinLabel(tile, pinned) {
    var tpl = pinnedBand ? pinnedBand.getAttribute(pinned ? 'data-label-unpin' : 'data-label-pin') : '';
    return (tpl || (pinned ? 'Unpin {name}' : 'Pin {name}')).replace('{name}', tile.getAttribute('data-name') || tileName(tile));
  }

  function renderPinned() {
    if (!pinnedBand || !pinnedRow) return;
    var pins = getPins();
    pinnedRow.innerHTML = '';
    var added = 0;
    pins.forEach(function (slug) {
      var tile = pages.querySelector('.launch-tile[data-slug="' + slug + '"]:not([data-store])');
      if (tile && !gated(tile)) {
        pinnedRow.appendChild(tile.cloneNode(true));
        added++;
      }
    });
    pinnedBand.hidden = !added;
    pages.querySelectorAll('.launch-pin').forEach(function (btn) {
      var tile = btn.previousElementSibling;
      var on = pins.indexOf(btn.getAttribute('data-slug')) !== -1;
      btn.classList.toggle('is-pinned', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', pinLabel(tile, on));
      btn.textContent = on ? '★' : '☆';
    });
  }

  function togglePin(slug) {
    var pins = getPins();
    var i = pins.indexOf(slug);
    if (i === -1) pins.push(slug); else pins.splice(i, 1);
    setPins(pins);
    renderPinned();
  }

  function slotFor(tile) {
    if (tile.parentNode && tile.parentNode.classList.contains('launch-slot')) return tile.parentNode;
    var slot = document.createElement('div');
    slot.className = 'launch-slot';
    if (tile.hasAttribute('data-requires')) slot.setAttribute('data-requires', tile.getAttribute('data-requires'));
    if (tile.parentNode) tile.parentNode.insertBefore(slot, tile);
    slot.appendChild(tile);
    return slot;
  }
  function addPin(slot, tile) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'launch-pin';
    btn.setAttribute('data-slug', tile.getAttribute('data-slug'));
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      togglePin(tile.getAttribute('data-slug'));
    });
    slot.appendChild(btn);
  }

  if (pinnedBand && window.MentriaStore) {
    pages.querySelectorAll('.launch-tile:not([data-store])').forEach(function (tile) {
      addPin(slotFor(tile), tile);
    });
    renderPinned();
    document.addEventListener('mentria:localechange', renderPinned);
  }

  var Apps = window.MentriaApps;
  var moreGrid = document.getElementById('launcher-more-row');
  var manage = document.getElementById('launcher-manage');
  var manageBtn = manage ? manage.querySelector('.launcher__manage-btn') : null;
  var homes = [];
  function boxOf(tile) {
    return tile.parentNode && tile.parentNode.classList.contains('launch-slot') ? tile.parentNode : tile;
  }
  function firstStoreBox(grid) {
    var t = grid.querySelector('.launch-tile[data-store], .launch-tile[data-slug^="ext-"]');
    return t ? boxOf(t) : null;
  }
  function placeTiles() {
    homes.forEach(function (h) {
      var box = boxOf(h.tile);
      var want = Apps.has(h.slug) ? h.grid : moreGrid;
      if (box.parentNode === want) return;
      var next = null;
      for (var k = 0; k < homes.length; k++) {
        if (homes[k].i > h.i && boxOf(homes[k].tile).parentNode === want) { next = boxOf(homes[k].tile); break; }
      }
      want.insertBefore(box, next || firstStoreBox(want));
    });
  }
  function setEdit(b, tile, on) {
    var tpl = manage.getAttribute(on ? 'data-label-remove' : 'data-label-add') || '';
    b.textContent = on ? '\u2212' : '+';
    b.classList.toggle('is-add', !on);
    b.setAttribute('aria-label', tpl.replace('{name}', tile.getAttribute('data-name') || tileName(tile)));
  }
  function editButton(box, run) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'launch-edit';
    b.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      run();
    });
    box.appendChild(b);
    return b;
  }
  function syncEdits() {
    homes.forEach(function (h) {
      if (h.edit) setEdit(h.edit, h.tile, Apps.has(h.slug));
    });
  }
  if (Apps && moreGrid && manage && manageBtn && pinnedBand && window.MentriaStore) {
    pages.querySelectorAll('.launcher__cat:not(.launcher__cat--more) .launch-tile:not([data-store])').forEach(function (tile, i) {
      var box = boxOf(tile);
      var h = { tile: tile, slug: tile.getAttribute('data-slug'), grid: box.parentNode, i: i, edit: null };
      if (box !== tile) {
        h.edit = editButton(box, function () {
          var on = Apps.has(h.slug);
          var undo = on ? Apps.remove(h.slug) : Apps.add(h.slug);
          var UI = window.MentriaUI;
          var msg = (manage.getAttribute(on ? 'data-label-removed' : 'data-label-added') || '').replace('{name}', h.tile.getAttribute('data-name') || tileName(h.tile));
          if (UI && UI.undoToast) UI.undoToast(msg, undo);
        });
      }
      homes.push(h);
    });
    window.MentriaLauncher = {
      adopt: function (tile, opts) {
        var box = slotFor(tile);
        if (opts.pin && !box.querySelector('.launch-pin')) addPin(box, tile);
        var b = box.querySelector('.launch-edit');
        if (!b && opts.edit) b = editButton(box, function () { opts.edit(box); });
        if (b) setEdit(b, tile, !opts.add);
        return box;
      },
      refresh: function () {
        renderPinned();
        renderRecents();
        filter();
      }
    };
    placeTiles();
    syncEdits();
    manage.hidden = false;
    manageBtn.addEventListener('click', function () {
      var on = !launcher.classList.contains('is-managing');
      launcher.classList.toggle('is-managing', on);
      manageBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      manageBtn.textContent = manage.getAttribute(on ? 'data-label-done' : 'data-label-manage') || manageBtn.textContent;
    });
    document.addEventListener('mentria:toolschange', function () {
      placeTiles();
      syncEdits();
      renderPinned();
      renderRecents();
      filter();
    });
  }

  function renderRecents() {
    if (!band || !row) return;
    var usage = {};
    try { usage = JSON.parse(localStorage.getItem('mentria_tool_usage')) || {}; } catch (_) {}
    var pinsNow = getPins();
    var slugs = Object.keys(usage).filter(function (s) { return pinsNow.indexOf(s) === -1 && (!Apps || Apps.has(s)); });
    slugs.sort(function (a, b) { return (usage[b].last || 0) - (usage[a].last || 0); });
    row.innerHTML = '';
    var added = 0;
    slugs.forEach(function (slug) {
      if (added >= 6) return;
      var tile = pages.querySelector('.launch-tile[data-slug="' + slug + '"]:not([data-store])');
      if (tile && !gated(tile)) {
        row.appendChild(tile.cloneNode(true));
        added++;
      }
    });
    band.hidden = !added;
  }
  renderRecents();

  var near = document.getElementById('launcher-near');
  var nearRow = document.getElementById('launcher-near-row');
  var nearSearch = document.getElementById('launcher-near-search');
  var nearPages = document.getElementById('launcher-near-pages');
  var leadBox = document.getElementById('launcher-lead');
  function say(key, attr) {
    var I = window.MentriaI18n;
    return (I && typeof I.t === 'function' && I.t(key)) || near.getAttribute(attr) || '';
  }
  function phoneOnly(tile, box, on) {
    var note = tile.querySelector('.launch-tile__note');
    [tile, box].forEach(function (el) {
      var need = el.getAttribute(on ? 'data-requires' : 'data-needs');
      if (!need) return;
      el.removeAttribute(on ? 'data-requires' : 'data-needs');
      el.setAttribute(on ? 'data-needs' : 'data-requires', need);
    });
    if (!on && note) note.remove();
    if (!on || note || !near) return;
    note = document.createElement('span');
    note.className = 'launch-tile__note';
    note.textContent = say('tools_page.on_phone', 'data-label-phone');
    tile.appendChild(note);
  }
  function offerNear(raw, others, close) {
    if (!near || !nearRow || !nearSearch) return;
    near.hidden = !raw;
    nearRow.innerHTML = '';
    if (!raw) return;
    var found = window.MentriaUI.pageLinks(nearPages, raw);
    others.concat(found ? [] : close).slice(0, 3).forEach(function (from) {
      var tile = from.cloneNode(true);
      tile.style.viewTransitionName = 'none';
      tile.hidden = false;
      phoneOnly(tile, tile, gated(tile));
      nearRow.appendChild(tile);
    });
    near.querySelector('.launcher__head').hidden = !nearRow.children.length;
    nearSearch.textContent = say('palette.search_site', 'data-label-search').split('{q}').join(raw);
    nearSearch.search = '?q=' + encodeURIComponent(raw);
  }

  function catalogue() {
    var d = window.MENTRIA_PALETTE_DATA || {};
    var bySlug = {};
    (d.tools || []).forEach(function (e) { bySlug[e.slug] = e; });
    (d.gallery || []).forEach(function (e) { bySlug['ext-' + e.slug] = e; });
    return { bySlug: bySlug, locale: d.locale || 'en' };
  }

  var firstHit = null;
  var shelf = 'all';
  var filters = document.getElementById('launcher-filters');
  function setShelf(name) {
    if (!filters) return;
    shelf = name;
    filters.querySelectorAll('[data-shelf]').forEach(function (b) {
      var on = b.getAttribute('data-shelf') === shelf;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    launcher.classList.toggle('is-filtered', shelf !== 'all');
    filter();
  }
  function tileBox(tile) {
    return tile.parentNode && tile.parentNode.classList.contains('launch-slot') ? tile.parentNode : tile;
  }
  function filter() {
    var raw = find ? find.value.trim() : '';
    var Rank = window.MentriaSearchRank;
    var q = !!raw && !!Rank;
    var from = catalogue();
    var tiles = Array.prototype.slice.call(pages.querySelectorAll('.launcher__cat .launch-tile'));
    var entries = tiles.map(function (tile) {
      var slug = tile.getAttribute('data-slug');
      return from.bySlug[slug] || { type: 'extension', slug: slug, title: tileName(tile), description: tile.getAttribute('data-search') || '' };
    });
    var found = q ? Rank.find(raw, entries, from.locale) : { hits: [], near: [] };
    launcher.classList.toggle('is-searching', q);
    var stats = new Map();
    pages.querySelectorAll('.launcher__cat').forEach(function (cat) { stats.set(cat, { shown: 0, place: tiles.length }); });
    firstHit = null;
    var shown = 0;
    var top = tiles.length;
    tiles.forEach(function (tile, i) {
      var place = q ? found.hits.indexOf(entries[i]) : (gated(tile) ? -1 : 0);
      if (shelf !== 'all' && (tile.getAttribute('data-shelf') || 'tools') !== shelf) place = -1;
      var box = tileBox(tile);
      var st = stats.get(tile.closest('.launcher__cat'));
      phoneOnly(tile, box, q && place !== -1 && gated(tile));
      box.hidden = place === -1;
      box.style.order = q && place !== -1 ? String(place) : '';
      if (place === -1) return;
      st.shown++;
      st.place = Math.min(st.place, place);
      shown++;
      if (q && place < top) { top = place; firstHit = tile; }
    });
    if (window.MentriaUI.pageLinks(leadBox, q && shown ? raw : '', found.hits)) firstHit = leadBox.querySelector('a');
    stats.forEach(function (st, cat) {
      cat.hidden = st.shown === 0;
      cat.style.order = q && st.shown ? String(st.place) : '';
      var count = cat.querySelector('.launcher__count');
      if (count) count.textContent = String(st.shown);
    });
    if (none) {
      none.hidden = !q || shown > 0;
      var I = window.MentriaI18n;
      var tpl = (I && typeof I.t === 'function' && I.t('tools_page.no_match')) || none.getAttribute('data-label') || '';
      none.textContent = none.hidden ? '' : tpl.split('{q}').join(raw);
      var tileOf = function (e) { return tiles[entries.indexOf(e)]; };
      offerNear(none.hidden ? '' : raw, found.hits.map(tileOf), found.near.map(tileOf));
    }
  }

  if (filters) {
    filters.addEventListener('click', function (e) {
      var b = e.target.closest('[data-shelf]');
      if (!b) return;
      setShelf(b.getAttribute('data-shelf'));
      var panel = launcher.closest('.tools-popup__panel');
      if (panel) panel.scrollTop = 0;
    });
    document.addEventListener('mentria:overlay', function (e) {
      if (e.detail && e.detail.open && e.detail.kind === 'tools' && shelf !== 'all') setShelf('all');
    });
  }
  if (find) {
    find.addEventListener('input', filter);
    find.addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' && firstHit) {
        e.preventDefault();
        firstHit.click();
      } else if (e.key === 'Escape' && find.value) {
        e.preventDefault();
        e.stopPropagation();
        find.value = '';
        filter();
      }
    });
  }
  function forget() {
    if (find && find.value) { find.value = ''; filter(); }
  }
  window.addEventListener('pagehide', forget);
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    forget();
    renderRecents();
  });
  function labelExtensions() {
    var I = window.MentriaI18n;
    var label = pages.querySelector('.launcher__cat--extensions .launcher__label');
    if (!label || !I || typeof I.t !== 'function') return;
    var v = I.t('home.launcher.extensions');
    if (typeof v === 'string' && v && label.textContent !== v) label.textContent = v;
  }
  document.addEventListener('mentria:localechange', labelExtensions);
  if (window.MentriaI18n && typeof window.MentriaI18n.ready === 'function') window.MentriaI18n.ready().then(labelExtensions);

  if (window.MutationObserver) {
    new MutationObserver(function () {
      labelExtensions();
      if (find && find.value.trim()) filter();
    }).observe(pages, { childList: true });
    var root = document.documentElement;
    var capsKey = function () {
      var out = [];
      for (var i = 0; i < root.classList.length; i++) if (root.classList[i].indexOf('mentria-no-') === 0) out.push(root.classList[i]);
      return out.join(' ');
    };
    var caps = capsKey();
    new MutationObserver(function () {
      var now = capsKey();
      if (now === caps) return;
      caps = now;
      renderPinned();
      renderRecents();
      filter();
    }).observe(root, { attributes: true, attributeFilter: ['class'] });
  }
  filter();
})();
