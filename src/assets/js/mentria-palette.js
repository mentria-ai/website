(function () {
  'use strict';

  var STORAGE_KEY = 'mentria_tool_usage';
  var DAY = 86400000;
  var LIST_ID = 'm-palette-listbox';

  var built = false;
  var root = null;
  var card = null;
  var input = null;
  var listEl = null;
  var statusEl = null;
  var modalCtl = null;
  var prevFocus = null;

  var labels = {};
  var model = { tools: [], nav: [], recents: [], gallery: [], extensions: [], quick: [], kwNote: ['note'], kwTimer: ['timer'] };
  var optionEls = [];
  var activeIndex = -1;
  var idSeq = 0;

  function data() {
    return window.MENTRIA_PALETTE_DATA || null;
  }

  function norm(v) {
    return String(v == null ? '' : v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u2019/g, "'");
  }

  function clip(s, n, more) {
    var chars = Array.from(String(s));
    return chars.length > n ? chars.slice(0, n).join('') + (more || '') : String(s);
  }

  function kwString(kw) {
    if (kw == null) return '';
    if (Object.prototype.toString.call(kw) === '[object Array]') return kw.join(' ');
    return String(kw);
  }

  function usageMap() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch (_) { return {}; }
  }

  function usageScore(entry) {
    if (!entry) return 0;
    return (entry.count || 0) + 6 / (1 + (Date.now() - (entry.last || 0)) / DAY);
  }

  function buildExtensions(prefix, local) {
    var out = [];
    try {
      var S = window.MentriaStore;
      if (!S || typeof S.get !== 'function') return out;
      var reg = S.get('ext', 'registry');
      if (!Array.isArray(reg)) return out;
      for (var i = 0; i < reg.length; i++) {
        var e = reg[i];
        if (!e || !e.enabled || !e.manifest) continue;
        var m = e.manifest;
        var id = m.id;
        var cmds = m.mounts && m.mounts.commands;
        if (typeof id !== 'string' || !Array.isArray(cmds)) continue;
        for (var j = 0; j < cmds.length; j++) {
          var c = cmds[j];
          if (!c || typeof c.name !== 'string') continue;
          var name = m.name || id;
          var desc = typeof c.description === 'string' ? c.description : '';
          if (local && typeof local[id + ' ' + c.name] === 'string') desc = local[id + ' ' + c.name];
          var plain = clip(desc, 80);
          var title = plain ? plain.charAt(0).toUpperCase() + plain.slice(1) : c.name;
          out.push({
            title: title,
            hint: name,
            href: prefix + '/tools/extensions/run/?id=' + encodeURIComponent(id) + '#cmd=' + encodeURIComponent(c.name),
            titleN: norm(title + ' ' + name),
            hayN: norm(c.name + ' ' + name + ' ' + desc),
            usage: 0
          });
        }
      }
    } catch (_) {}
    return out;
  }

  function extLabel() {
    return labels.extensions || 'Extensions';
  }

  function buildGallery(list, prefix) {
    var out = [];
    var kind = labels.extKind || '';
    for (var i = 0; i < list.length; i++) {
      var g = list[i];
      if (!g || typeof g.id !== 'string') continue;
      var title = g.title || g.id;
      out.push({
        title: title,
        hint: kind || extLabel(),
        href: prefix + '/extensions/' + g.id + '/',
        titleN: norm(title),
        hayN: norm(title + ' ' + g.id + ' ' + kwString(g.keywords) + ' ' + (g.group || '') + ' ' + kind + ' ' + extLabel()),
        usage: 0
      });
    }
    return out;
  }

  function words(list, base) {
    var raw = String(list || '').split(',').concat(base);
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var w = norm(raw[i]).trim();
      if (w && out.indexOf(w) === -1) out.push(w);
    }
    return out;
  }

  function quickEntry(id, title, kw, fn) {
    var t = norm(title).trim();
    while (t && (t.slice(-1) === '\u2026' || t.slice(-1) === '.')) t = t.slice(0, -1);
    return { id: id, title: title, hint: labels.actions || 'Actions', titleN: t.trim(), kw: kw, action: fn, usage: 0, quick: true };
  }

  function buildModel() {
    var d = data();
    var prefix = (d && d.prefix) || '';
    labels = (d && d.labels) || {};
    var usage = usageMap();
    var tools = (d && d.tools) || [];
    var nav = (d && d.nav) || [];

    var bySlug = {};
    var normTools = [];
    var i;
    for (i = 0; i < tools.length; i++) {
      var t = tools[i];
      if (!t || !t.slug) continue;
      var phone = t.requires === 'motion' && !!window.MentriaCaps && window.MentriaCaps.motion === false;
      var title = t.title || t.slug;
      var cat = t.category || '';
      var entry = {
        title: title,
        hint: phone ? labels.onPhone || cat : cat,
        phone: phone,
        href: prefix + (t.url || '/tools/' + t.slug + '/'),
        titleN: norm(title),
        hayN: norm(title + ' ' + t.slug + ' ' + kwString(t.keywords) + ' ' + cat + ' ' + (t.group || '')),
        usage: usageScore(usage[t.slug])
      };
      normTools.push(entry);
      if (!phone) bySlug[t.slug] = entry;
    }

    var normNav = [];
    for (i = 0; i < nav.length; i++) {
      var n = nav[i];
      if (!n || !n.href) continue;
      var navTitle = n.title || n.href;
      normNav.push({
        title: navTitle,
        hint: '',
        href: (n.raw ? '' : prefix) + n.href,
        titleN: norm(navTitle),
        hayN: norm(kwString(n.keywords)),
        usage: 0
      });
    }

    var slugs = Object.keys(usage);
    slugs.sort(function (a, b) { return usageScore(usage[b]) - usageScore(usage[a]); });
    var recents = [];
    for (i = 0; i < slugs.length && recents.length < 6; i++) {
      if (bySlug[slugs[i]]) recents.push(bySlug[slugs[i]]);
    }

    var kwNote = words(labels.kwNote, ['note']);
    var kwTimer = words(labels.kwTimer, ['timer']);
    var quick = [
      quickEntry('note', labels.actNoteNew || 'New note\u2026', kwNote, function () { stage(kwNote[0] + ': '); }),
      quickEntry('timer', labels.actTimerNew || 'Start a timer\u2026', kwTimer, function () { stage(kwTimer[0] + ' '); }),
      quickEntry('flip', labels.actFlip || 'Flip a coin', words(labels.kwFlip, ['flip', 'coin']), flipCoin)
    ];

    return { tools: normTools, nav: normNav, recents: recents, gallery: buildGallery((d && d.gallery) || [], prefix), extensions: buildExtensions(prefix, d && d.extCmds), quick: quick, kwNote: kwNote, kwTimer: kwTimer };
  }

  function applyLabels() {
    if (labels.placeholder) {
      input.setAttribute('placeholder', labels.placeholder);
      input.setAttribute('aria-label', labels.placeholder);
      card.setAttribute('aria-label', labels.placeholder);
    }
    if (labels.listLabel) listEl.setAttribute('aria-label', labels.listLabel);
  }

  function clearList() {
    optionEls = [];
    activeIndex = -1;
    idSeq = 0;
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
  }

  var currentActions = [];

  function makeOption(entry) {
    var el = document.createElement('div');
    el.className = 'm-palette__opt';
    el.setAttribute('role', 'option');
    el.id = 'm-palette-opt-' + (idSeq++);
    el.setAttribute('aria-selected', 'false');
    if (entry.href) el.setAttribute('data-href', entry.href);
    if (entry.action) {
      currentActions.push(entry);
      el.setAttribute('data-action-idx', String(currentActions.length - 1));
    }
    var title = document.createElement('span');
    title.className = 'm-palette__opt-title';
    title.textContent = entry.title;
    el.appendChild(title);
    if (entry.hint) {
      var hint = document.createElement('span');
      hint.className = 'm-palette__opt-hint';
      hint.textContent = entry.hint;
      el.appendChild(hint);
    }
    optionEls.push(el);
    return el;
  }

  function makeGroup(labelText) {
    var g = document.createElement('div');
    g.className = 'm-palette__group';
    g.setAttribute('role', 'group');
    if (labelText) g.setAttribute('aria-label', labelText);
    var head = document.createElement('div');
    head.className = 'm-palette__section';
    head.setAttribute('aria-hidden', 'true');
    head.textContent = labelText || '';
    g.appendChild(head);
    return g;
  }

  function renderEmptyState() {
    var i, j;
    if (model.recents.length) {
      var rg = makeGroup(labels.recents || 'Recents');
      for (i = 0; i < model.recents.length; i++) rg.appendChild(makeOption(model.recents[i]));
      listEl.appendChild(rg);
    }
    var qa = makeGroup(labels.actions || 'Actions');
    for (i = 0; i < model.quick.length; i++) qa.appendChild(makeOption({ title: model.quick[i].title, hint: '', action: model.quick[i].action }));
    listEl.appendChild(qa);
    if (model.nav.length) {
      var ng = makeGroup(labels.pages || 'Pages');
      for (i = 0; i < model.nav.length; i++) ng.appendChild(makeOption(model.nav[i]));
      listEl.appendChild(ng);
    }
    var order = [];
    var byCat = {};
    for (i = 0; i < model.tools.length; i++) {
      if (model.tools[i].phone) continue;
      var c = model.tools[i].hint || '';
      if (!byCat[c]) { byCat[c] = []; order.push(c); }
      byCat[c].push(model.tools[i]);
    }
    for (i = 0; i < order.length; i++) {
      var g = makeGroup(order[i]);
      var arr = byCat[order[i]];
      for (j = 0; j < arr.length; j++) g.appendChild(makeOption(arr[j]));
      listEl.appendChild(g);
    }
    var ext = model.gallery.concat(model.extensions);
    if (ext.length) {
      var eg = makeGroup(extLabel());
      for (i = 0; i < ext.length; i++) eg.appendChild(makeOption(ext[i]));
      listEl.appendChild(eg);
    }
  }

  function tierOf(hayTitleIndex, hasFullMatch) {
    if (hayTitleIndex === 0) return 0;
    if (hayTitleIndex > 0) return 1;
    if (hasFullMatch) return 2;
    return -1;
  }

  function subseqSpan(hay, q) {
    var best = -1;
    for (var st = hay.indexOf(q.charAt(0)); st !== -1; st = hay.indexOf(q.charAt(0), st + 1)) {
      var j = 1, i = st + 1;
      for (; i < hay.length && j < q.length; i++) if (hay.charAt(i) === q.charAt(j)) j++;
      if (j === q.length && (best < 0 || i - st < best)) best = i - st;
    }
    return best;
  }

  function fuzzyResults(qN) {
    var qS = qN.replace(/\s+/g, '');
    var out = [];
    if (qS.length < 3) return out;
    var pools = [model.tools, model.nav, model.gallery, model.extensions];
    for (var p = 0; p < pools.length; p++) {
      for (var i = 0; i < pools[p].length; i++) {
        var span = subseqSpan(pools[p][i].titleN.replace(/\s+/g, ''), qS);
        if (span > 0 && span <= qS.length * 2) out.push({ e: pools[p][i], tier: span });
      }
    }
    return out;
  }

  function keyHit(kw, qN) {
    for (var i = 0; i < kw.length; i++) {
      if (kw[i] === qN || (qN.length >= 4 && kw[i].indexOf(qN) === 0)) return true;
    }
    return false;
  }

  function renderResults(qN, skip) {
    var out = [];
    var i, e, idx, tier;
    for (i = 0; i < model.quick.length; i++) {
      e = model.quick[i];
      if (skip.indexOf(e.id) !== -1) continue;
      idx = e.titleN.indexOf(qN);
      if (idx === 0) tier = 0;
      else if ((idx > 0 && qN.length >= 2) || keyHit(e.kw, qN)) tier = 3;
      else continue;
      out.push({ e: e, tier: tier });
    }
    var pools = [model.tools, model.gallery, model.extensions];
    for (var p = 0; p < pools.length; p++) {
      for (i = 0; i < pools[p].length; i++) {
        e = pools[p][i];
        tier = tierOf(e.titleN.indexOf(qN), e.hayN.indexOf(qN) !== -1);
        if (tier < 0) continue;
        out.push({ e: e, tier: tier });
      }
    }
    for (i = 0; i < model.nav.length; i++) {
      e = model.nav[i];
      idx = e.titleN.indexOf(qN);
      tier = tierOf(idx, e.hayN.indexOf(qN) !== -1);
      if (tier < 0) continue;
      out.push({ e: e, tier: tier });
    }
    var fuzzy = !out.length;
    if (fuzzy) out = fuzzyResults(qN);
    out.sort(function (a, b) {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (!a.e.quick !== !b.e.quick) return a.e.quick ? 1 : -1;
      if (b.e.usage !== a.e.usage) return b.e.usage - a.e.usage;
      return a.e.titleN < b.e.titleN ? -1 : (a.e.titleN > b.e.titleN ? 1 : 0);
    });
    if (fuzzy) out = out.slice(0, 6);
    for (i = 0; i < out.length; i++) listEl.appendChild(makeOption(out[i].e));
  }

  function setStatus(msg) {
    statusEl.textContent = msg || '';
  }

  function render(query) {
    clearList();
    currentActions = [];
    var qN = norm(query).trim();
    var cmd = parseCommand(query);
    var acts = buildActions(cmd);
    var used = [];
    if (acts.length) {
      var ag = makeGroup(labels.actions || 'Actions');
      for (var ai = 0; ai < acts.length; ai++) {
        ag.appendChild(makeOption(acts[ai]));
        used.push(acts[ai].id);
      }
      listEl.appendChild(ag);
    }
    if (cmd.staged) {
      input.setAttribute('aria-expanded', 'false');
      setActive(-1);
      setStatus(cmd.staged === 'note' ? (labels.hintNote || 'Type your note') : (labels.hintTimer || 'Type a time, like 5m, 90s or 1h'));
      return;
    }
    if (qN) {
      renderResults(qN, used);
      var sq = String(query || '').trim();
      var shown = clip(sq, 40, '…');
      listEl.appendChild(makeOption({
        title: fmtLabel(labels.searchSite || 'Search the site for “{q}”', { q: shown }),
        hint: '',
        href: ((data() && data().prefix) || '') + '/tools/search/?q=' + encodeURIComponent(sq)
      }));
    } else {
      renderEmptyState();
    }
    if (optionEls.length) {
      input.setAttribute('aria-expanded', 'true');
      setStatus('');
      setActive(0);
    } else {
      input.setAttribute('aria-expanded', 'false');
      setActive(-1);
      setStatus(labels.noResults || 'No results');
    }
  }

  function setActive(i) {
    if (activeIndex >= 0 && optionEls[activeIndex]) {
      optionEls[activeIndex].setAttribute('aria-selected', 'false');
    }
    if (i < 0 || !optionEls.length) {
      activeIndex = -1;
      input.removeAttribute('aria-activedescendant');
      return;
    }
    if (i >= optionEls.length) i = optionEls.length - 1;
    activeIndex = i;
    var el = optionEls[i];
    el.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', el.id);
    if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }

  function move(delta) {
    if (!optionEls.length) return;
    var n = optionEls.length;
    var next = activeIndex < 0 ? (delta > 0 ? 0 : n - 1) : (activeIndex + delta + n) % n;
    setActive(next);
  }

  function fmtLabel(tpl, vars) {
    return String(tpl || '').replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
  }

  function toast(msg) {
    if (window.MentriaUI && window.MentriaUI.toast) window.MentriaUI.toast(msg);
    else setStatus(msg);
  }

  function saveQuickNote(text) {
    try {
      var S = window.MentriaStore;
      if (!S) return false;
      var inbox = S.get('quick_notes', 'inbox');
      if (!Array.isArray(inbox)) inbox = [];
      var now = Date.now();
      inbox.push({
        id: now.toString(36) + Math.random().toString(36).slice(2, 7),
        title: '',
        body: text,
        createdAt: now,
        updatedAt: now
      });
      return S.set('quick_notes', 'inbox', inbox);
    } catch (_) { return false; }
  }

  function parseDuration(raw) {
    var s = String(raw || '').trim().toLowerCase().replace(/[\uff10-\uff19]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); }).replace(',', '.');
    var m = s.match(/^(\d+(?:\.\d+)?)\s*([hms][a-z\u00e0-\u00ff]*|\u6642\u9593|\u5206|\u79d2)?$/);
    if (!m) return null;
    var n = parseFloat(m[1]);
    if (!isFinite(n) || n <= 0) return null;
    var u = m[2] || 'm';
    var unit = (u.charAt(0) === 'h' || u === '\u6642\u9593') ? 'h' : (u.charAt(0) === 's' || u === '\u79d2') ? 's' : 'm';
    var secs = Math.round(unit === 'h' ? n * 3600 : unit === 's' ? n : n * 60);
    if (secs < 1 || secs > 99 * 3600) return null;
    return { secs: secs, label: m[1] + unit };
  }

  function trimSep(s) {
    var i = 0;
    while (i < s.length && ' \t\u3000:\uff1a'.indexOf(s.charAt(i)) !== -1) i++;
    return s.slice(i);
  }

  function afterWord(q, kws) {
    var f = norm(q);
    for (var i = 0; i < kws.length; i++) {
      var k = kws[i];
      if (!k || f.indexOf(k) !== 0 || norm(q.slice(0, k.length)) !== k) continue;
      var rest = q.slice(k.length);
      if (!rest || ' \t\u3000:\uff1a'.indexOf(rest.charAt(0)) !== -1) return rest;
    }
    return null;
  }

  function pathOf(q) {
    var d = data();
    var t = String(q || '').trim();
    if (!d || !d.beta || t.charAt(0) !== '/' || t.charAt(1) === '/' || t.charAt(1) === '\\') return '';
    try {
      var u = new URL(t, location.origin);
      return u.origin === location.origin ? u.pathname + u.search + u.hash : '';
    } catch (_) { return ''; }
  }

  function parseCommand(rawQuery) {
    var q = String(rawQuery || '').trimStart();
    var cmd = { note: '', timer: '', flip: norm(q).trim() === 'flip', staged: '', path: pathOf(q) };
    var rest = afterWord(q, model.kwNote);
    if (rest !== null) {
      cmd.note = trimSep(rest).trim();
      if (!cmd.note && rest) cmd.staged = 'note';
    }
    rest = afterWord(q, model.kwTimer);
    if (rest !== null) {
      cmd.timer = trimSep(rest).trim();
      if (!cmd.timer && rest) cmd.staged = 'timer';
    }
    return cmd;
  }

  function buildActions(cmd) {
    var out = [];
    if (cmd.note) {
      var text = cmd.note;
      out.push({
        id: 'note',
        title: fmtLabel(labels.actNote || 'Save note: \u201c{text}\u201d', { text: clip(text, 40, '\u2026') }),
        hint: '',
        action: function () {
          if (saveQuickNote(text)) { toast(labels.actNoteDone || 'Note saved'); close(); }
          else toast(labels.actNoteFail || "Couldn't save the note");
        }
      });
    }
    if (cmd.timer) {
      var dur = parseDuration(cmd.timer);
      if (dur) {
        out.push({
          id: 'timer',
          title: fmtLabel(labels.actTimer || 'Start a {dur} timer', { dur: dur.label }),
          hint: '',
          href: ((data() && data().prefix) || '') + '/tools/countdown-timer/?start=' + dur.secs
        });
      }
    }
    if (cmd.flip) {
      out.push({ id: 'flip', title: labels.actFlip || 'Flip a coin', hint: '', action: flipCoin });
    }
    if (cmd.path) {
      out.push({ id: 'path', title: fmtLabel(labels.openPath || 'Open {path}', { path: clip(cmd.path, 48, '\u2026') }), hint: '', href: cmd.path });
    }
    return out;
  }

  function flipCoin() {
    var b = new Uint8Array(1);
    try { crypto.getRandomValues(b); } catch (_) { b[0] = Math.random() * 256; }
    var result = b[0] < 128 ? (labels.actHeads || 'Heads') : (labels.actTails || 'Tails');
    toast('\uD83E\uDE99 ' + result);
    setStatus(result);
  }

  function stage(prefix) {
    input.value = prefix;
    render(prefix);
    input.focus();
    try { input.setSelectionRange(prefix.length, prefix.length); } catch (_) {}
  }

  function navigate(el) {
    var idx = el.getAttribute('data-action-idx');
    if (idx != null && currentActions[+idx]) {
      var a = currentActions[+idx];
      if (a.action) { a.action(); return; }
    }
    var href = el.getAttribute('data-href');
    if (href) window.location.href = href;
  }

  function activateCurrent() {
    if (activeIndex < 0 || !optionEls[activeIndex]) return;
    navigate(optionEls[activeIndex]);
  }

  function onInputKey(e) {
    if (e.isComposing || e.keyCode === 229) return;
    var k = e.key;
    if (k === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (k === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (k === 'Enter') { e.preventDefault(); activateCurrent(); }
  }

  function onListClick(e) {
    var opt = e.target.closest ? e.target.closest('[role="option"]') : null;
    if (opt) navigate(opt);
  }

  function onListPointer(e) {
    var opt = e.target.closest ? e.target.closest('[role="option"]') : null;
    if (!opt) return;
    var idx = optionEls.indexOf(opt);
    if (idx >= 0 && idx !== activeIndex) setActive(idx);
  }

  function build() {
    if (built) return;
    built = true;

    root = document.createElement('div');
    root.className = 'm-palette';
    root.hidden = true;

    card = document.createElement('div');
    card.className = 'm-modal__card m-palette__card';

    input = document.createElement('input');
    input.type = 'text';
    input.className = 'm-input m-palette__input';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', LIST_ID);
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('enterkeyhint', 'go');

    listEl = document.createElement('div');
    listEl.className = 'm-palette__list';
    listEl.id = LIST_ID;
    listEl.setAttribute('role', 'listbox');

    statusEl = document.createElement('div');
    statusEl.className = 'm-palette__empty';
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');

    card.appendChild(input);
    card.appendChild(listEl);
    card.appendChild(statusEl);
    root.appendChild(card);
    document.body.appendChild(root);

    input.addEventListener('input', function () { render(input.value); });
    input.addEventListener('keydown', onInputKey);
    listEl.addEventListener('click', onListClick);
    listEl.addEventListener('pointermove', onListPointer);
    root.addEventListener('mousedown', function (e) { if (e.target === root) { e.preventDefault(); close(); } });

    if (window.MentriaUI && typeof window.MentriaUI.modal === 'function') {
      modalCtl = window.MentriaUI.modal(root);
    }
  }

  function isOpen() {
    return built && root && !root.hidden;
  }

  function onFallbackKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeFallback(); }
  }

  function openFallback() {
    prevFocus = document.activeElement;
    root.hidden = false;
    document.addEventListener('keydown', onFallbackKey, true);
    input.focus();
  }

  function closeFallback() {
    root.hidden = true;
    document.removeEventListener('keydown', onFallbackKey, true);
    if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (_) {} }
    prevFocus = null;
  }

  function blockingOverlayOpen() {
    var dlg = document.getElementById('m-dialog');
    if (dlg && dlg.hasAttribute('data-open')) return true;
    try { if (dlg && dlg.matches(':popover-open')) return true; } catch (_) {}
    if (root && root.closest && root.closest('[inert]')) return true;
    return false;
  }

  function open() {
    if (!data()) return;
    if (blockingOverlayOpen()) return;
    build();
    model = buildModel();
    applyLabels();
    input.value = '';
    render('');
    if (modalCtl) modalCtl.open();
    else openFallback();
  }

  function close() {
    if (!isOpen()) return;
    if (modalCtl) modalCtl.close();
    else closeFallback();
  }

  function toggle() {
    if (isOpen()) close(); else open();
  }

  document.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
      if (!data()) return;
      e.preventDefault();
      toggle();
    }
  });

  window.addEventListener('mentria:gamepad:button', function (e) {
    if (window.mentriaPadCapture) return;
    var d = e && e.detail;
    if (!d || d.pressed === false) return;
    if ((d.name === 'start' || d.button === 'start') && data()) toggle();
  });

  document.addEventListener('click', function (e) {
    var trigger = e.target.closest ? e.target.closest('[data-palette-open]') : null;
    if (trigger && data()) { e.preventDefault(); open(); }
  });

  window.addEventListener('pageshow', function (e) {
    if (e.persisted && isOpen()) close();
  });

  function swapData(code) {
    var d = data();
    if (!code || (d && d.locale === code)) return;
    var L = window.MENTRIA_LOCALES || [];
    var src = '';
    for (var i = 0; i < L.length; i++) if (L[i].code === code) src = L[i].palette || '';
    if (!src) return;
    var s = document.createElement('script');
    s.src = src;
    s.onload = s.onerror = function () {
      s.remove();
      var I = window.MentriaI18n;
      var cur = I && typeof I.locale === 'function' ? I.locale() : code;
      if (cur !== code) swapData(cur);
    };
    document.head.appendChild(s);
  }

  document.addEventListener('mentria:localechange', function (e) {
    swapData(e.detail && e.detail.code);
  });

  window.MentriaPalette = { open: open, close: close, toggle: toggle };
})();
