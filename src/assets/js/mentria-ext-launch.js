(function () {
  'use strict';
  var pages = document.querySelector('.launcher__pages');
  if (!pages || !window.MentriaStore) return;

  var palette = window.MENTRIA_PALETTE_DATA || {};
  var prefix = (typeof palette.prefix === 'string') ? palette.prefix : '';
  var L = window.MentriaLauncher || null;
  var manage = document.getElementById('launcher-manage');
  var moreGrid = document.getElementById('launcher-more-row');
  var hiddenStore = {};
  var hashes = {};
  var earlierHashes = {};
  try { hashes = JSON.parse(document.getElementById('launcher-ext-hashes').textContent) || {}; } catch (_) { hashes = {}; }
  try { earlierHashes = JSON.parse(document.getElementById('launcher-ext-history').textContent) || {}; } catch (_) { earlierHashes = {}; }

  function own(map, id) {
    return Object.prototype.hasOwnProperty.call(map, id) ? map[id] : null;
  }

  function published(id) {
    var h = own(hashes, id);
    var earlier = Array.isArray(own(earlierHashes, id)) ? own(earlierHashes, id) : [];
    return (h && typeof h.sha256 === 'string' ? [h.sha256] : []).concat(earlier);
  }

  function listed(id) {
    var list = (window.MENTRIA_PALETTE_DATA || palette).gallery || [];
    for (var i = 0; i < list.length; i++) if (list[i].slug === id) return list[i];
    return null;
  }

  function nameInto(el, m) {
    var known = listed(m.id);
    if (!known) { el.textContent = m.name; return; }
    var t = document.createElement('i18n-t');
    t.setAttribute('data-k', 'tool.ext_gallery.name.' + m.id);
    t.textContent = known.title;
    el.appendChild(t);
  }

  function accessLabel() {
    var i18n = window.MentriaI18n;
    return (i18n && i18n.t && i18n.t('store.full_access_badge')) || pages.getAttribute('data-label-access') || 'full access';
  }

  function label(name) {
    return (manage && manage.getAttribute('data-label-' + name)) || '';
  }

  function escapeSlug(id) {
    return (window.CSS && CSS.escape) ? CSS.escape(id) : id.replace(/[^a-z0-9-]/g, '');
  }

  function boxOf(tile) {
    return tile.parentNode && tile.parentNode.classList.contains('launch-slot') ? tile.parentNode : tile;
  }

  function recount(section) {
    var count = section && section.querySelector('.launcher__count');
    if (count) count.textContent = String(section.querySelectorAll('.launch-tile').length);
  }

  function undoBar(msg, undo) {
    var UI = window.MentriaUI;
    if (UI && UI.undoToast) UI.undoToast(msg, undo);
  }

  function failText(e) {
    var blocked = false;
    try { blocked = !window.localStorage || window.MentriaStore.status() === 'blocked'; } catch (_) { blocked = true; }
    if (blocked || (e && e.name === 'SecurityError') || (e && e.code === 'storage-blocked')) return label('ext-blocked');
    if (e && (e.name === 'QuotaExceededError' || e.code === 'storage-full')) return label('ext-full');
    if (e && e.code === 'mismatch') return label('ext-mismatch');
    return label('ext-failed');
  }

  var storeTiles = Array.prototype.slice.call(pages.querySelectorAll('.launch-tile[data-store]'));
  storeTiles.forEach(function (tile, i) { tile.setAttribute('data-order', String(i)); });

  function storeBox(id) {
    var tile = pages.querySelector('.launch-tile[data-store="' + escapeSlug(id) + '"]');
    return tile ? boxOf(tile) : null;
  }

  function restoreStoreTiles(keep) {
    Object.keys(hiddenStore).forEach(function (id) {
      if (keep.indexOf(id) !== -1) return;
      var spot = hiddenStore[id];
      delete hiddenStore[id];
      var grid = spot.parent.isConnected ? spot.parent : moreGrid;
      if (!grid) return;
      var order = Number(spot.tile.getAttribute('data-order'));
      var next = null;
      var listed = grid.querySelectorAll('.launch-tile[data-store]');
      for (var i = 0; i < listed.length; i++) {
        if (Number(listed[i].getAttribute('data-order')) > order) { next = boxOf(listed[i]); break; }
      }
      grid.insertBefore(spot.box, next);
    });
  }

  function hideStoreTile(id) {
    if (hiddenStore[id]) return;
    var box = storeBox(id);
    if (!box || !box.parentNode) return;
    var tile = box.querySelector('.launch-tile') || box;
    hiddenStore[id] = { box: box, tile: tile, parent: box.parentNode };
    box.parentNode.removeChild(box);
  }

  function addExtension(X, id, box) {
    var entry = null;
    var tag = box.querySelector('.launch-tile__label');
    var name = tag ? tag.textContent.trim() : id;
    try { entry = X.getEntry(id); } catch (_) {}
    if (entry) {
      if (entry.enabled) return;
      X.setEnabled(id, true);
      undoBar(label('added').replace('{name}', name), function () { X.setEnabled(id, false); });
      return;
    }
    var edit = box.querySelector('.launch-edit');
    if (box.classList.contains('is-busy')) return;
    box.classList.add('is-busy');
    if (edit) edit.disabled = true;
    var h = own(hashes, id);
    X.addFromCatalog(id, h && h.sha256 ? h.sha256 : '', { extra: [prefix + '/extensions/' + id + '/'] }).then(function () {
      undoBar(label('added').replace('{name}', name), function () { X.uninstall(id); });
    }, function (e) {
      var UI = window.MentriaUI;
      var msg = failText(e);
      if (UI && UI.toast && msg) UI.toast(msg, { duration: 6000 });
    }).then(function () {
      box.classList.remove('is-busy');
      if (edit) edit.disabled = false;
    });
  }

  function removeExtension(X, id, name) {
    var undo = null;
    try { undo = X.uninstall(id); } catch (_) { undo = null; }
    if (!undo) return;
    undoBar(label('removed').replace('{name}', name), function () { undo(); });
  }

  var inGroup = [];
  function render(X) {
    var registry = [];
    try { registry = X.getRegistry(); } catch (_) { registry = []; }
    var withTool = registry.filter(function (e) { return e.enabled && e.manifest.mounts && e.manifest.mounts.tool; });
    var old = pages.querySelector('.launcher__cat--extensions');
    if (old) old.remove();
    inGroup.forEach(function (box) { box.remove(); });
    inGroup = [];
    restoreStoreTiles(withTool.map(function (e) { return e.manifest.id; }));
    withTool.forEach(function (e) { hideStoreTile(e.manifest.id); });
    pages.querySelectorAll('.launcher__cat').forEach(recount);
    if (!withTool.length) { if (L) L.refresh(); return; }
    var section = document.createElement('section');
    section.className = 'launcher__cat launcher__cat--extensions';
    section.setAttribute('data-group', 'Extensions');
    var heading = document.createElement('h2');
    heading.className = 'launcher__label';
    var i18n = window.MentriaI18n;
    heading.textContent = (i18n && i18n.t && i18n.t('home.launcher.extensions')) || 'Extensions';
    var grid = document.createElement('div');
    grid.className = 'launcher__grid';
    withTool.forEach(function (e) {
      var m = e.manifest;
      var a = document.createElement('a');
      a.className = 'launch-tile';
      a.setAttribute('data-slug', 'ext-' + m.id);
      a.setAttribute('data-group', 'Extensions');
      a.setAttribute('data-search', m.name + ' ' + (m.description || '') + ' extension');
      a.href = prefix + '/tools/extensions/run/?id=' + encodeURIComponent(m.id);
      var icon = document.createElement('span');
      icon.className = 'launch-tile__icon launch-tile__icon--ext';
      icon.setAttribute('aria-hidden', 'true');
      if (/^data:image\//.test(m.icon || '')) {
        var img = document.createElement('img');
        img.src = m.icon; img.alt = '';
        icon.appendChild(img);
      } else {
        icon.textContent = m.icon || '🧩';
      }
      var lab = document.createElement('span');
      lab.className = 'launch-tile__label';
      nameInto(lab, m);
      a.appendChild(icon); a.appendChild(lab);
      var verified = false;
      try { verified = X.isVerified(e, published(m.id)); } catch (_) {}
      if (!verified) {
        var access = document.createElement('span');
        access.className = 'launch-tile__access';
        access.textContent = accessLabel();
        a.appendChild(access);
      }
      var spot = hiddenStore[m.id];
      var kept = spot && spot.parent !== moreGrid && spot.parent.isConnected ? spot.parent : null;
      (kept || grid).appendChild(a);
      var box = L ? L.adopt(a, { pin: true, add: false, edit: function () { removeExtension(X, m.id, lab.textContent); } }) : a;
      if (kept) { inGroup.push(box); recount(kept.closest('.launcher__cat')); }
    });
    if (!grid.children.length) { if (L) L.refresh(); return; }
    var head = document.createElement('div');
    head.className = 'launcher__head';
    var count = document.createElement('span');
    count.className = 'launcher__count';
    count.textContent = String(grid.children.length);
    head.appendChild(heading);
    head.appendChild(count);
    section.appendChild(head);
    section.appendChild(grid);
    var more = moreGrid ? moreGrid.closest('.launcher__cat') : null;
    if (more && more.parentNode === pages) pages.insertBefore(section, more);
    else pages.appendChild(section);
    if (L) L.refresh();
  }

  import('/assets/js/mentria-extensions.js').then(function (X) {
    if (L) {
      storeTiles.forEach(function (tile) {
        var id = tile.getAttribute('data-store');
        L.adopt(tile, { pin: false, add: true, edit: function (box) { addExtension(X, id, box); } });
      });
    }
    var timer = 0;
    var checked = {};
    var ready = false;
    function later() {
      if (!ready) return;
      clearTimeout(timer);
      timer = setTimeout(function () { render(X); }, 0);
    }
    function verify() {
      var list = [];
      var waits = [];
      try { list = X.getRegistry(); } catch (_) { list = []; }
      list.forEach(function (e) {
        var id = e.manifest.id;
        if (checked[id] || !e.enabled || !published(id).length) return;
        checked[id] = true;
        var done;
        try { done = X.checkSource(id, published(id)).catch(function () {}); } catch (_) { return; }
        var ok = false;
        try { ok = X.isVerified(e, published(id)); } catch (_) {}
        if (!ok) waits.push(done);
      });
      return Promise.all(waits);
    }
    verify().then(function () { ready = true; render(X); });
    window.addEventListener('mentria:write', function (e) {
      var d = (e && e.detail) || {};
      if (d.ns === 'ext' && d.key === 'registry') later();
    });
    window.addEventListener('storage', function (e) {
      if (e.key === null || e.key === 'mentria.store.ext.registry') later();
    });
  }).catch(function (err) {
    console.warn('[mentria-ext] launch integration failed:', err);
  });
})();
