(function () {
  'use strict';
  var KINDS = ['news', 'support'];
  var BLOCKERS = ['playing', 'typing', 'dialog', 'update', 'install', 'undo', 'bar', 'hidden'];
  var GAP = 14 * 86400000;
  var MOMENTS = 3;
  var DAYS = 2;
  var NOES = 2;
  var DAY = /^\d{4}-\d{2}-\d{2}$/;

  function dayKey(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function isDay(v) { return typeof v === 'string' && DAY.test(v); }

  function read(raw, today) {
    var o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    var no = {};
    KINDS.forEach(function (k) {
      var n = o.no && typeof o.no === 'object' ? Number(o.no[k]) : 0;
      if (n > 0) no[k] = Math.min(NOES, Math.floor(n));
    });
    return {
      first: isDay(o.first) ? o.first : today,
      n: o.n > 0 ? Math.min(MOMENTS, Math.floor(o.n)) : 0,
      days: Array.isArray(o.days) ? o.days.filter(isDay).slice(0, DAYS) : [],
      at: typeof o.at === 'number' && o.at > 0 ? o.at : 0,
      last: KINDS.indexOf(o.last) >= 0 ? o.last : '',
      no: no,
      stop: Array.isArray(o.stop) ? KINDS.filter(function (k) { return o.stop.indexOf(k) >= 0; }) : [],
      card: o.card === 1 ? 1 : 0
    };
  }

  function change(s, more) { return Object.assign({}, s, more); }
  function moment(s, day) {
    return change(s, { n: Math.min(MOMENTS, s.n + 1), days: s.days.indexOf(day) >= 0 || s.days.length >= DAYS ? s.days : s.days.concat(day) });
  }
  function shown(s, kind, now) { return change(s, { at: now, last: kind }); }
  function notNow(s, kind) {
    var no = Object.assign({}, s.no);
    no[kind] = Math.min(NOES, (no[kind] || 0) + 1);
    return change(s, { no: no });
  }
  function stop(s, kind) { return s.stop.indexOf(kind) >= 0 ? s : change(s, { stop: s.stop.concat(kind) }); }
  function closed(s, kind) { return s.stop.indexOf(kind) >= 0 || (s.no[kind] || 0) >= NOES; }
  function pick(s, can) {
    var order = s.last === 'news' ? ['support', 'news'] : ['news', 'support'];
    return order.filter(function (k) { return can[k] && !closed(s, k); })[0] || null;
  }

  function decide(s, env, day, now, can) {
    if (day <= s.first) return { why: 'first-day' };
    if (s.n < MOMENTS || s.days.length < DAYS) return { why: 'moments' };
    if (s.at && now - s.at < GAP) return { why: 'recent' };
    var kind = pick(s, can);
    if (!kind) return { why: 'done' };
    var why = BLOCKERS.filter(function (k) { return env[k]; })[0];
    if (why) return { why: why };
    return env.toast ? { wait: true } : { show: kind };
  }

  window.AudienceModel = { dayKey: dayKey, read: read, moment: moment, shown: shown, notNow: notNow, stop: stop, closed: closed, decide: decide };
})();

(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var M = window.AudienceModel;
  var S = window.MentriaStore;
  var UI = window.MentriaUI;
  var news = window.MentriaPush && window.MentriaPush.news;
  if (!S || !UI || !news) return;

  var AFTER = 1500;
  var AGAIN = 400;
  var PATIENCE = 12;
  var NUDGE = 24;
  var QUIET_KEYS = ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock'];
  var STROKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var ICONS = {
    news: STROKE + '<path d="M6 10a6 6 0 0 1 12 0c0 4.5 1.6 5.8 2.3 6.6H3.7C4.4 15.8 6 14.5 6 10z"/><path d="M10 19.6a2.2 2.2 0 0 0 4 0"/></svg>',
    support: STROKE + '<path d="M12 20c-5.4-4-8.4-7.2-8.4-10.8A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 8.4 2.6C20.4 12.8 17.4 16 12 20z"/></svg>'
  };

  function say(key) {
    var I = window.MentriaI18n;
    var v = I && typeof I.t === 'function' ? I.t('audience.' + key) : null;
    return typeof v === 'string' ? v : (window.MentriaAudienceCopy || {})[key] || '';
  }
  function today() { return M.dayKey(new Date()); }
  function works() { return S.status() === 'ok'; }
  function load() { return M.read(S.get('ui', 'audience'), today()); }
  function save(s) { if (works()) S.set('ui', 'audience', s); }
  function url(path) { return UI.localePrefix() + path; }
  function tell() { document.dispatchEvent(new CustomEvent('mentria:newschange')); }

  function trouble(r) { return r === 'denied' ? say('denied') : r === 'failed' ? say('failed') : ''; }
  function turnOn() {
    return news.on().then(function (r) {
      if (r === 'on') save(M.stop(load(), 'news'));
      tell();
      return r;
    });
  }
  function turnOff() { return news.off().then(tell); }
  function speak(r) { if (trouble(r)) UI.toast(trouble(r), { duration: 5000 }); }

  function seen(el) {
    if (!el.isConnected || !el.getClientRects().length) return false;
    var cs = getComputedStyle(el);
    return cs.visibility === 'visible' && Number(cs.opacity) > 0.1;
  }
  function covered(card) {
    if (document.querySelector('main[inert], body.is-tools-open')) return true;
    return Array.prototype.some.call(document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [popover]'), function (el) {
      if (card && (card.contains(el) || el.contains(card))) return false;
      if (el.closest('[aria-hidden="true"]')) return false;
      if (el.hasAttribute('popover')) { try { if (!el.matches(':popover-open')) return false; } catch (_) {} }
      return seen(el);
    });
  }
  function around(card) {
    var at = document.activeElement;
    var has = function (q) { return !!document.querySelector(q); };
    return {
      playing: card ? !seen(card) : document.body.classList.contains('is-game'),
      typing: !!at && at.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])'),
      dialog: covered(card),
      update: document.documentElement.classList.contains('m-update-on'),
      install: has('.pwa-install-banner--visible'),
      undo: has('.m-toast--undo:not(.m-toast--hide)'),
      bar: has('.m-ubar:not(.m-invite), .m-unote'),
      hidden: document.visibilityState !== 'visible',
      toast: has('.m-toast:not(.m-toast--undo):not(.m-toast--hide)')
    };
  }

  function moves(fn, root) {
    var inside = function (e) { return !!root && root.contains(e.target); };
    var from = window.scrollY;
    var list = [
      ['pointerdown', function (e) { if (!inside(e)) fn(); }],
      ['wheel', function () { fn(); }],
      ['touchmove', function (e) { if (!inside(e)) fn(); }],
      ['keydown', function (e) { if (e.key === 'Escape') fn(true); else if (!inside(e) && QUIET_KEYS.indexOf(e.key) < 0) fn(); }],
      ['scroll', function () { if (Math.abs(window.scrollY - from) > NUDGE) fn(); }],
      ['mentria:gamepad:button', function () { fn(); }],
      ['mentria:gamepad:direction', function () { fn(); }]
    ];
    list.forEach(function (l) { window.addEventListener(l[0], l[1], { capture: true, passive: true }); });
    return function () { list.forEach(function (l) { window.removeEventListener(l[0], l[1], { capture: true }); }); };
  }

  var due = null;
  function drop() {
    if (!due) return;
    clearTimeout(due.timer);
    due.off();
    due = null;
  }
  function wait(card) {
    drop();
    var tries = 0;
    var look = function () {
      var r = M.decide(load(), around(card), today(), Date.now(), { news: news.state() === 'off', support: true });
      if (r.wait && tries++ < PATIENCE) { due.timer = setTimeout(look, AGAIN); return; }
      drop();
      if (r.show) show(r.show, card);
    };
    due = { off: moves(drop), timer: setTimeout(look, AFTER) };
  }

  var bar = null;
  function hide(how) {
    if (!bar) return;
    var b = bar;
    bar = null;
    b.off();
    clearInterval(b.watch);
    document.removeEventListener('mentria:localechange', b.paint);
    if (how === 'no' || how === 'back') save(M.notNow(load(), b.kind));
    b.root.classList.remove('is-in');
    setTimeout(function () { b.root.remove(); }, 180);
    if (b.back && how !== 'back') setTimeout(b.back.release, how === 'away' ? AGAIN : 0);
  }

  function covers(root, card) {
    var r = root.getBoundingClientRect();
    return Array.prototype.some.call(card.querySelectorAll('button, a[href], input, select'), function (el) {
      var q = el.getBoundingClientRect();
      return seen(el) && q.left < r.right && q.right > r.left && q.top < r.bottom + 10 && q.bottom > r.top - 10;
    });
  }
  function show(kind, card) {
    hide();
    var root = document.createElement('div');
    root.className = 'm-update m-ubar m-invite';
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');
    root.dataset.kind = kind;
    root.innerHTML = '<span class="m-ubar__icon" aria-hidden="true">' + ICONS[kind] + '</span><span class="m-update__text"></span>' +
      '<span class="m-invite__acts"><button type="button" class="m-update__btn" data-yes></button><button type="button" class="m-update__btn m-invite__no" data-no></button></span>';
    var yes = root.querySelector('[data-yes]');
    var paint = function () {
      root.querySelector('.m-update__text').textContent = say(kind === 'news' ? 'news_title' : 'bar_support');
      yes.textContent = say(kind === 'news' ? 'turn_on' : 'bar_support_go');
      root.querySelector('[data-no]').textContent = say('not_now');
    };
    document.body.appendChild(root);
    paint();
    if (card && covers(root, card)) {
      root.classList.add('is-top');
      var head = document.querySelector('.site-header');
      if (head && !document.documentElement.classList.contains('is-fullscreen-tool')) root.style.top = Math.max(12, head.getBoundingClientRect().bottom + 10) + 'px';
      if (covers(root, card)) { root.remove(); return; }
    }
    save(M.shown(load(), kind, Date.now()));
    document.addEventListener('mentria:localechange', paint);
    document.documentElement.style.setProperty('--m-ubar-h', root.offsetHeight + 'px');
    var asking = false;
    bar = {
      kind: kind, root: root, paint: paint,
      back: UI.backDismiss(function () { hide('back'); }),
      off: moves(function (no) { if (!asking) hide(no ? 'no' : 'away'); }, root),
      watch: setInterval(function () {
        var env = around(card);
        if (!asking && ['playing', 'typing', 'dialog', 'update', 'install', 'undo', 'bar'].some(function (k) { return env[k]; })) hide();
      }, 200)
    };
    root.querySelector('[data-no]').addEventListener('click', function () { hide('no'); });
    yes.addEventListener('click', function () {
      if (asking) return;
      if (kind === 'support') {
        hide('go');
        setTimeout(function () { UI.afterBack(function () { location.href = url('/support/'); }); }, 0);
        return;
      }
      asking = true;
      root.setAttribute('aria-busy', 'true');
      turnOn().then(function (r) {
        hide('go');
        if (r === 'on') UI.toast(say('is_on'), { duration: 4000 });
        else speak(r);
      });
    });
    void root.offsetWidth;
    root.classList.add('is-in');
  }

  window.addEventListener('mentria:goodmoment', function (e) {
    if (window.self !== window.top || !works()) return;
    save(M.moment(load(), today()));
    wait((e.detail && e.detail.card) || null);
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) { drop(); hide(); } });

  function followRow() {
    var t = document.getElementById('m-follow');
    return t && t.content.firstElementChild ? t.content.firstElementChild.cloneNode(true) : null;
  }

  function wantsCard() {
    var s = load();
    var st = news.state();
    return works() && !s.card && today() > s.first && !M.closed(s, 'news') && st !== 'on' && st !== 'blocked';
  }
  function homeCard() {
    var root = document.createElement('section');
    root.className = 'feed-card stream-card stream-card--note stream-card--updates';
    root.innerHTML = '<div class="stream-note"><p class="stream-chip stream-chip--today"></p><h2 class="stream-note__title"></h2><p class="stream-note__text"></p>' +
      '<button type="button" class="pack-btn pack-btn--primary stream-card__cta" data-yes></button><div class="stream-updates__follow"></div>' +
      '<a class="stream-updates__hint" hidden></a><button type="button" class="stream-updates__no" data-no></button></div>';
    var part = function (q) { return root.querySelector(q); };
    var yes = part('[data-yes]');
    var no = part('[data-no]');
    var row = followRow();
    if (row) part('.stream-updates__follow').appendChild(row);
    var busy = false;
    var paint = function () {
      var st = news.state();
      var push = st === 'on' || st === 'off';
      part('.stream-chip').textContent = say('updates');
      part('.stream-note__title').textContent = say(st === 'on' ? 'is_on' : 'news_title');
      part('.stream-note__text').textContent = say(st === 'on' ? 'on_text' : push ? 'news_text' : 'follow_text');
      yes.textContent = say('turn_on');
      yes.hidden = st !== 'off';
      part('.stream-updates__follow').hidden = push;
      part('.stream-updates__hint').textContent = say('install_hint');
      part('.stream-updates__hint').href = url('/support/') + '#updates';
      part('.stream-updates__hint').hidden = st !== 'install';
      no.textContent = say(st === 'on' ? 'turn_off' : 'no_thanks');
    };
    yes.addEventListener('click', function () {
      if (busy) return;
      busy = true;
      yes.setAttribute('aria-busy', 'true');
      turnOn().then(function (r) {
        busy = false;
        yes.removeAttribute('aria-busy');
        speak(r);
        if (r === 'on') no.focus({ preventScroll: true });
      });
    });
    no.addEventListener('click', function () {
      if (news.state() === 'on') { turnOff(); return; }
      save(M.stop(Object.assign(load(), { card: 1 }), 'news'));
      root.classList.add('is-leaving');
      setTimeout(function () { root.remove(); }, 200);
    });
    document.addEventListener('mentria:newschange', paint);
    document.addEventListener('mentria:localechange', paint);
    paint();
    return root;
  }

  function menuRows() {
    var st = news.state();
    var push = st === 'on' || st === 'off';
    return [
      push
        ? { icon: ICONS.news, color: 'mark', label: say('updates'), hint: say('news_title'), on: st === 'on', toggle: function () { return (news.state() === 'on' ? turnOff() : turnOn()).then(function (r) { return { on: news.state() === 'on', hint: trouble(r) || say(news.state() === 'on' ? 'is_on' : r === 'dismissed' ? 'news_title' : 'is_off') }; }); } }
        : { icon: ICONS.news, color: 'mark', label: say('follow_mentria'), hint: say(st === 'install' ? 'install_hint' : 'news_title'), run: function () { location.href = url('/support/') + (st === 'install' ? '#updates' : '#follow'); } },
      { icon: ICONS.support, color: 'mark', label: say('support'), hint: say('support_hint'), run: function () { location.href = url('/support/'); } }
    ];
  }

  function wireSwitch(box) {
    var btn = box.querySelector('[data-updates-switch]');
    var note = box.querySelector('[data-updates-note]');
    var install = box.querySelector('[data-updates-install]');
    var paint = function () {
      var st = news.state();
      var push = st === 'on' || st === 'off';
      btn.hidden = !push;
      btn.setAttribute('aria-checked', st === 'on' ? 'true' : 'false');
      note.textContent = say({ on: 'on_text', off: 'news_text', install: 'install_hint', blocked: 'denied' }[st] || 'none_text');
      install.hidden = st !== 'install';
      box.hidden = false;
    };
    btn.addEventListener('click', function () {
      if (btn.getAttribute('aria-busy') === 'true') return;
      btn.setAttribute('aria-busy', 'true');
      var done = function () { btn.removeAttribute('aria-busy'); };
      (news.state() === 'on' ? turnOff() : turnOn()).then(function (r) { done(); speak(r); }, done);
    });
    document.addEventListener('mentria:newschange', paint);
    document.addEventListener('mentria:localechange', paint);
    paint();
  }

  if (works() && !S.get('ui', 'audience')) save(load());
  if (document.querySelector('[data-support-page]')) save(M.stop(load(), 'support'));
  Array.prototype.forEach.call(document.querySelectorAll('[data-updates]'), wireSwitch);
  (window.requestIdleCallback || function (fn) { setTimeout(fn, 3000); })(function () { news.refresh().then(function (moved) { if (moved) tell(); }); }, { timeout: 8000 });

  window.MentriaAudience = { wantsCard: wantsCard, homeCard: homeCard, menuRows: menuRows };
})();
