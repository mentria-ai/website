(function () {
  'use strict';

  const T = window.COUNTER_WORDS;
  const UI = window.MentriaUI;
  const Store = window.MentriaStore;
  const Model = window.CounterModel;
  const Paper = window.CounterPaper;
  const survey = window.CounterSurvey;
  const $ = (id) => document.getElementById(id);
  const text = $('cc-text');
  if (!text || !Model || !Paper || !survey) return;

  const LANG = document.documentElement.lang || 'en';
  const JA = LANG === 'ja';
  const KEEP = 100000;
  const NOW = 20000;
  const HERE = 50000;
  const PATIENCE = 2000;
  const COLS = Paper.COLS;
  const UNITS = ['chars', 'solid', 'wide', 'words', 'utf8', 'sjis', 'sheets', 'post', 'sms'];
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (all, k) => (k in o ? String(o[k]) : all));
  const num = (n) => UI.formatNumber(n, Number.isInteger(n) ? 0 : 1, LANG);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const touch = window.matchMedia('(pointer: coarse)');

  const prefs = Object.assign({ limit: null, dir: 'v', size: 400, pair: true, crlf: false, paper: JA, large: true }, (() => {
    const p = Store && Store.get('tools', 'counter_prefs');
    return p && typeof p === 'object' ? p : {};
  })());
  const whole = (n, low) => Number.isInteger(n) && n >= low && n <= 1e9;
  if (prefs.limit) {
    const l = prefs.limit;
    if (typeof l !== 'object' || !UNITS.includes(l.unit) || (l.unit !== 'sms' && !whole(l.max, 1))) prefs.limit = null;
    else if (!whole(l.min, 1) || l.min >= l.max) delete l.min;
  }
  if (prefs.dir !== 'h') prefs.dir = 'v';
  if (prefs.size !== 200) prefs.size = 400;
  const savePrefs = () => { if (Store) Store.set('tools', 'counter_prefs', prefs); };

  const app = { made: null, of: null, stale: false, composing: false, dirty: false, kept: true };
  const ask = () => ({ limit: prefs.limit, crlf: prefs.crlf, rows: prefs.size / COLS, pair: prefs.pair });

  let worker = null;
  let turn = 0;
  let waiting = 0;
  let running = false;
  let again = false;
  let soon = 0;
  let pause = 0;

  function done(made, source) {
    app.made = made;
    app.of = source;
    app.stale = false;
    draw();
  }
  const here = () => { const t = text.value; done(survey(t, ask()), t); };
  function away() {
    const source = text.value;
    const id = ++turn;
    if (worker === null) {
      try {
        const own = document.querySelector('script[src*="/counter-app.js"]');
        const v = own ? new URL(own.src).search : '';
        worker = new Worker('/assets/js/counter-worker.js' + v);
        worker.onmessage = (e) => {
          clearTimeout(waiting);
          if (e.data.started) return;
          running = false;
          if (again) {
            again = false;
            if (app.stale && text.value.length > HERE) away();
          } else if (e.data.id === turn && app.asked === text.value) done(e.data.made, app.asked);
        };
        worker.onerror = (e) => { e.preventDefault(); giveUp(); };
      } catch (_) { worker = false; }
    }
    if (!worker) { here(); return; }
    if (running) { again = true; return; }
    running = true;
    app.asked = source;
    clearTimeout(waiting);
    waiting = setTimeout(giveUp, PATIENCE);
    worker.postMessage({ id, text: source, ask: ask() });
  }
  function giveUp() {
    clearTimeout(waiting);
    if (worker) worker.terminate();
    worker = false;
    running = false;
    again = false;
    turn++;
    if (app.stale) here();
  }
  function look() {
    cancelAnimationFrame(soon);
    clearTimeout(pause);
    turn++;
    app.stale = true;
    const size = text.value.length;
    if (size <= NOW && !document.hidden) soon = requestAnimationFrame(here);
    else if (size <= HERE) pause = setTimeout(here, 60);
    else { $('cc').classList.add('is-late'); pause = setTimeout(away, 140); }
  }

  const put = (id, value) => { const el = $(id); if (el.textContent !== value) el.textContent = value; };
  const show = (id, on) => { const el = $(id); if (el.hidden === !!on) el.hidden = !on; };
  const plural = new Intl.PluralRules(LANG);
  const many = (key, n) => fill(T[key + (plural.select(n) === 'one' ? '_one' : '_other')], { n: num(n) });
  function sheetWords(lines) {
    const rows = prefs.size / COLS;
    const full = Math.floor(lines / rows);
    const rest = lines % rows;
    if (full && rest) return fill(T.join, { a: many('sheets', full), b: many('lines', rest) });
    return rest ? many('lines', rest) : many('sheets', full);
  }
  const limitName = (l) => {
    if (!l) return T.limit_none;
    if (l.unit === 'sms') return fill(T.limit_is, { x: T.g_sms });
    if (l.unit === 'post') return fill(T.limit_is, { x: T.p_post + ' ' + num(l.max) });
    return fill(T.limit_is, { x: l.unit === 'sheets' ? many('sheets', l.max) : fill(T['x_' + l.unit], { n: num(l.max) }) });
  };

  const counted = (l, n) => (!JA ? num(n) : l.unit === 'sheets' ? many('sheets', n) : fill(T['x_' + l.unit] || T.x_chars, { n: num(n) }).split('（')[0]);

  function room(made) {
    const l = prefs.limit;
    if (!l) return null;
    if (l.unit === 'sms') {
      const s = made.sms;
      const many = s.messages > 1;
      return { left: fill(many ? T.sms_left : T.sms_empty, { n: num(s.left) }), of: fill(T.sms_count, { n: num(s.messages) }), part: (s.per - s.left) / s.per, over: false };
    }
    if (l.unit === 'sheets') {
      const total = l.max * prefs.size / COLS;
      const lines = made.paper.lines;
      return { left: fill(lines > total ? T.over : T.left, { n: sheetWords(Math.abs(total - lines)) }), of: fill(T.of, { n: many('sheets', l.max) }), part: lines / total, over: lines > total };
    }
    const over = made.value > l.max;
    const gap = counted(l, Math.abs(l.max - made.value));
    return { left: fill(over ? T.over : T.left, { n: gap }), of: fill(T.of, { n: num(l.max) }), part: made.value / l.max, over };
  }

  function under(l) {
    const unit = l ? l.unit : 'chars';
    if (JA) return unit === 'solid' ? ['chars', 'wide'] : unit === 'wide' ? ['chars', 'solid'] : ['solid', 'wide'];
    return unit === 'words' ? ['chars', 'solid'] : unit === 'solid' ? ['chars', 'words'] : ['words', 'solid'];
  }

  const lostLine = (lost) => fill(T.lost, { list: lost.slice(0, 12).map((x) => x[0]).join(' ') + (lost.length > 12 ? ' …' : '') });
  function remark(made) {
    const l = prefs.limit;
    if (!l) return '';
    if (l.unit === 'sms') {
      const s = made.sms;
      if (s.plain) return '';
      const c = s.odd[0];
      if (s.messages > s.instead) return fill(s.instead === 1 ? T.sms_odd : T.sms_odd_more, { c, n: num(s.messages), m: num(s.instead) });
      return s.messages === 1 ? fill(T.sms_odd_same, { c }) : '';
    }
    if (l.unit === 'sjis' && made.counts.lost.length) return lostLine(made.counts.lost);
    if (!l.min) return '';
    const have = l.unit === 'sheets' ? made.paper.sheets : made.value;
    return have < l.min ? fill(T.need, { min: counted(l, l.min), n: counted(l, l.min - have) }) : '';
  }

  function besideLimit(made) {
    const l = prefs.limit;
    const on = !!prefs.paper && !(l && l.unit === 'sheets');
    show('cc-also-paper', on);
    if (!on) return '';
    const more = !!l && l.unit === 'chars' && made.value <= l.max && made.paper.lines > Math.ceil(l.max / COLS);
    put('cc-also-paper-n', sheetWords(made.paper.lines));
    $('cc-also-paper').classList.toggle('is-more', more);
    return more ? $('cc-also-paper').textContent.trim().replace(/\s+/g, ' ') : '';
  }

  let earlier = '';
  let fitted = 0;
  let wasOver = false;
  function draw() {
    const made = app.made;
    const l = prefs.limit;
    const n = made.counts;
    const r = room(made);
    $('cc').classList.remove('is-late');
    put('cc-label', T['unit_' + (l ? l.unit : 'chars')]);
    put('cc-big', l && l.unit === 'sheets' ? sheetWords(made.paper.lines) : num(made.value));
    $('cc-big').classList.toggle('is-words', !!l && l.unit === 'sheets');
    show('cc-room', !!r);
    show('cc-bar', !!r);
    if (r) {
      put('cc-left', r.left);
      put('cc-of', r.of);
      $('cc-fill').style.transform = `scaleX(${Math.max(0, Math.min(1, r.part))})`;
    }
    const over = !!r && r.over;
    $('cc-head').classList.toggle('is-over', over);
    show('cc-where', over);
    const guide = !!l && l.guide && l.unit === 'chars';
    show('cc-mark-a', !!l && (guide || !!l.min));
    show('cc-mark-b', guide);
    if (guide) { $('cc-mark-a').style.insetInlineStart = '80%'; $('cc-mark-b').style.insetInlineStart = '90%'; } else if (l && l.min) $('cc-mark-a').style.insetInlineStart = `${(100 * l.min) / l.max}%`;
    under(l).forEach((unit, i) => {
      const side = i ? 'b' : 'a';
      put(`cc-also-${side}-name`, T['also_' + unit]);
      put(`cc-also-${side}`, num(n[unit]));
    });
    besideLimit(made);
    const say = remark(made);
    put('cc-say', say);
    show('cc-say', !!say);
    put('cc-limit-name', limitName(l));

    put('cc-row-chars', num(n.chars));
    put('cc-row-solid', num(n.solid));
    put('cc-row-breaks', num(n.chars + n.breaks));
    put('cc-row-wide', num(n.wide));
    put('cc-row-full', num(n.full));
    put('cc-row-half', num(n.half));
    put('cc-row-words', num(n.words));
    put('cc-row-lines', num(n.lines));
    put('cc-row-paragraphs', num(n.paragraphs));
    put('cc-row-utf8', num(n.utf8));
    put('cc-row-sjis', num(n.sjis));
    put('cc-row-paper', sheetWords(made.paper.lines));
    show('cc-words-note', !JA && n.spaceless > 0);
    show('cc-hidden', n.hidden > 0);
    if (n.hidden) put('cc-hidden', fill(T.hidden, { n: num(n.hidden) }));
    show('cc-lost', n.lost.length > 0);
    if (n.lost.length) put('cc-lost', lostLine(n.lost));
    const finds = n.half > 0 && (JA || n.spaceless > 0);
    show('cc-half-btn', finds);
    if (!finds) closeHalf();
    else if (!$('cc-half').hidden) listHalf();

    const some = app.of.length > 0;
    $('cc-copy').disabled = !some;
    $('cc-send').disabled = !app.of.trim();
    show('cc-clear', some || !!earlier);
    keptLine();
    if (fitted && fitted !== $('cc-head').offsetHeight) fitKeyboard();
    drawPaper();
    picked();
    if (app.told !== undefined && over !== wasOver) tell(0);
    wasOver = over;
  }

  let telling = 0;
  function tell(after) {
    clearTimeout(telling);
    telling = setTimeout(() => {
      if (!app.made || app.stale) { tell(400); return; }
      const r = room(app.made);
      const line = [`${$('cc-label').textContent}: ${$('cc-big').textContent}`, r && r.left, besideLimit(app.made), remark(app.made)].filter(Boolean).join('. ');
      if (line !== app.told) { app.told = line; $('cc-live').textContent = line; }
    }, after);
  }

  let reading = 0;
  function picked() {
    const a = text.selectionStart;
    const b = text.selectionEnd;
    const on = b > a && document.activeElement === text;
    if (!on) { show('cc-picked', false); return; }
    cancelAnimationFrame(reading);
    reading = requestAnimationFrame(() => {
      const unit = prefs.limit && prefs.limit.unit !== 'sheets' ? prefs.limit.unit : 'chars';
      put('cc-picked', fill(T.selected, { n: num(Model.measure(text.value.slice(a, b), unit, { crlf: prefs.crlf })) }));
      show('cc-picked', true);
    });
  }
  for (const type of ['select', 'keyup', 'pointerup', 'focus', 'blur']) text.addEventListener(type, picked);
  document.addEventListener('selectionchange', () => { if (document.activeElement === text) picked(); });

  let saving = 0;
  function keptLine() {
    const long = text.value.length > KEEP;
    put('cc-kept', long ? T.too_long : !app.kept ? T.not_kept : text.value ? T.kept : T.kept_empty);
    $('cc-kept').classList.toggle('is-bad', long || !app.kept);
  }
  function save() {
    clearTimeout(saving);
    if (!app.dirty) return;
    const now = text.value;
    if (now.length > KEEP) return;
    if (!Store) { app.kept = false; keptLine(); return; }
    if (now) app.kept = Store.set('tools', 'counter_draft', now) !== false;
    else { Store.remove('tools', 'counter_draft'); app.kept = Store.status() !== 'blocked'; }
    if (app.kept) app.dirty = false;
    keptLine();
  }
  function touched() {
    app.dirty = true;
    clearTimeout(saving);
    saving = setTimeout(save, 500);
    look();
    keptLine();
    tell(1500);
  }

  text.addEventListener('compositionstart', () => { app.composing = true; });
  text.addEventListener('compositionend', () => { app.composing = false; });
  text.addEventListener('input', () => { app.follow = true; touched(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else if (app.stale) look(); });
  window.addEventListener('pagehide', save);

  const HOLD = 'mentria.counter.keep';
  document.addEventListener('mentria:localereload', () => {
    save();
    if (!app.dirty || !text.value) return;
    try { sessionStorage.setItem(HOLD, JSON.stringify({ t: Date.now(), text: text.value })); } catch (_) {}
  });
  try {
    const held = JSON.parse(sessionStorage.getItem(HOLD) || 'null');
    sessionStorage.removeItem(HOLD);
    if (held && Date.now() - held.t < 120000 && typeof held.text === 'string') { text.value = held.text; app.dirty = true; }
  } catch (_) {}

  const readEarlier = () => { const was = Store && Store.get('tools', 'counter_earlier'); return typeof was === 'string' ? was : ''; };
  function setEarlier(next, only) {
    earlier = next;
    show('cc-earlier', !!next);
    show('cc-clear', !!next || !!text.value);
    if (only || !Store) return;
    if (next && next.length <= KEEP) Store.set('tools', 'counter_earlier', next);
    else Store.remove('tools', 'counter_earlier');
  }
  function catchUp() {
    if (!Store || app.dirty || app.composing) return;
    const now = Store.get('tools', 'counter_draft');
    const next = typeof now === 'string' ? now : '';
    setEarlier(readEarlier(), true);
    if (next === text.value) return;
    text.value = next;
    look();
  }
  window.addEventListener('storage', (e) => {
    if (/^mentria\.store\.tools\.counter_(draft|earlier)$/.test(e.key || '') && !(document.hasFocus() && document.activeElement === text)) catchUp();
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) catchUp(); });

  function replaceText(next, message, aside) {
    const before = text.value;
    const was = earlier;
    text.value = next;
    setEarlier(aside(before, was));
    touched();
    save();
    if ((!before || before === next) && was === earlier) return;
    UI.undoToast(message, () => {
      const since = text.value;
      text.value = since && since !== next ? (before ? before + '\n' + since : since) : before;
      setEarlier(was);
      touched();
      save();
    });
  }

  $('cc-clear').addEventListener('click', () => {
    replaceText('', T.cleared, () => '');
    if (!touch.matches) text.focus();
  });
  $('cc-earlier').addEventListener('click', () => replaceText(earlier, T.replaced, (before) => before));
  $('cc-copy').addEventListener('click', () => {
    UI.copyText(text.value).then((ok) => UI.toast(ok ? T.copied : T.copy_failed));
  });
  UI.sendMenu($('cc-send'), () => (text.value.trim() ? { text: text.value } : null));
  UI.consumeShared(null, (shared) => replaceText(shared, T.replaced, (before, was) => (before && before !== shared ? before : was)));

  if (navigator.clipboard && navigator.clipboard.readText) {
    show('cc-paste', true);
    $('cc-paste').addEventListener('click', () => {
      navigator.clipboard.readText().then((got) => {
        if (!got) { UI.toast(T.paste_failed); return; }
        const small = got.length <= NOW;
        if (!touch.matches) text.focus();
        if (touch.matches || !small || !document.execCommand('insertText', false, got)) {
          text.setRangeText(got, text.selectionStart, text.selectionEnd, 'end');
          touched();
        }
      }).catch(() => { UI.toast(T.paste_failed); });
    });
  }

  function reveal(index) {
    const mirror = document.createElement('div');
    mirror.className = 'cc__mirror';
    mirror.setAttribute('aria-hidden', 'true');
    const cs = getComputedStyle(text);
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'paddingLeft', 'paddingRight', 'paddingTop', 'tabSize', 'wordBreak', 'overflowWrap']) mirror.style[k] = cs[k];
    mirror.style.width = text.clientWidth + 'px';
    mirror.textContent = text.value.slice(0, index);
    const spot = document.createElement('span');
    spot.textContent = '\u200B' + text.value.slice(index, index + 40);
    mirror.appendChild(spot);
    text.parentNode.appendChild(mirror);
    const top = spot.offsetTop;
    mirror.remove();
    if (top < text.scrollTop + 8 || top > text.scrollTop + text.clientHeight - 48) text.scrollTop = Math.max(0, top - Math.min(text.clientHeight / 3, Math.max(8, text.clientHeight - 48)));
  }
  const frame = $('cc').closest('.terminal-frame__body');
  function backToText(smooth) {
    const behavior = smooth ? 'smooth' : 'auto';
    if (document.documentElement.classList.contains('is-fullscreen-tool')) frame.scrollTo({ top: 0, behavior });
    else $('cc-head').scrollIntoView({ block: 'start', behavior });
  }
  function select(a, b) {
    text.focus({ preventScroll: true });
    text.setSelectionRange(a, b);
    reveal(a);
    const top = text.getBoundingClientRect().top;
    if (top < $('cc-head').getBoundingClientRect().bottom - 8 || top < 0 || top > window.innerHeight - 120) backToText(!calm.matches);
    picked();
  }
  $('cc-where').addEventListener('click', () => {
    if (app.stale) here();
    if (app.made.over >= 0) select(app.made.over, text.value.length);
  });

  const half = $('cc-half');
  let halves = '';
  function closeHalf() {
    if (half.hidden) return;
    half.hidden = true;
    $('cc-half-btn').setAttribute('aria-expanded', 'false');
  }
  function listHalf() {
    const list = Model.half(app.of).slice(0, 80);
    const key = JSON.stringify(list);
    if (key === halves) return;
    halves = key;
    const box = $('cc-half-list');
    const at = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.char : null;
    box.textContent = '';
    for (const [c, times] of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cc__chip cc__chip--char';
      b.dataset.char = c;
      const name = document.createElement('b');
      name.textContent = c === '\t' ? T.name_tab : /^\s$/.test(c) ? T.name_space : c;
      const count = document.createElement('span');
      count.textContent = '× ' + num(times);
      b.append(name, ' ', count);
      box.appendChild(b);
      if (c === at) b.focus();
    }
  }
  $('cc-half-btn').addEventListener('click', () => {
    if (!half.hidden) { closeHalf(); return; }
    half.hidden = false;
    $('cc-half-btn').setAttribute('aria-expanded', 'true');
    listHalf();
  });
  $('cc-half-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-char]');
    if (!b) return;
    const c = b.dataset.char;
    const from = app.halfAt && app.halfAt.char === c && text.selectionStart === app.halfAt.at ? text.selectionEnd : 0;
    const hit = Model.halfAt(text.value, c, from);
    if (!hit) return;
    app.halfAt = { char: c, at: hit[0] };
    select(hit[0], hit[1]);
  });

  const limits = $('cc-limits');
  const own = { max: $('cc-own-max'), min: $('cc-own-min'), unit: $('cc-own-unit') };
  const keyOf = (l) => (!l ? 'none' : l.own ? 'own' : l.unit === 'sms' ? 'sms-0' : `${l.unit}-${l.max}${l.guide ? '-jp' : ''}`);
  limits.querySelectorAll('[data-limit]').forEach((b) => {
    const [unit, max] = b.dataset.limit.split('-');
    if (unit === 'none' || unit === 'sms' || unit === 'sheets') return;
    const n = document.createElement(b.firstChild ? 'b' : 'span');
    n.textContent = b.firstChild ? num(Number(max)) : fill(T['x_' + unit], { n: num(Number(max)) });
    if (b.firstChild) b.append(' ');
    b.appendChild(n);
  });
  const markLimit = () => limits.querySelectorAll('[data-limit]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.limit === keyOf(prefs.limit))));
  function setLimit(l) {
    prefs.limit = l;
    savePrefs();
    markLimit();
    limits.hidePopover();
    look();
    tell(300);
  }
  limits.addEventListener('beforetoggle', (e) => {
    $('cc-limit').setAttribute('aria-expanded', String(e.newState === 'open'));
    if (e.newState !== 'open') return;
    const l = prefs.limit;
    own.max.value = l && l.own ? String(l.max) : '';
    own.min.value = l && l.own && l.min ? String(l.min) : '';
    own.unit.value = l && l.own ? l.unit : JA || !l || l.unit !== 'words' ? 'chars' : 'words';
    show('cc-own-bad', false);
    for (const f of [own.max, own.min]) f.removeAttribute('aria-invalid');
  });
  limits.addEventListener('click', (e) => {
    const b = e.target.closest('[data-limit]');
    if (!b) return;
    const [unit, max, guide] = b.dataset.limit.split('-');
    if (unit === 'none') { setLimit(null); return; }
    const l = { unit, max: Number(max) };
    if (guide) l.guide = true;
    setLimit(l);
  });
  const readNumber = (s) => {
    const t = s.normalize('NFKC').replace(/[\s,.'’_]/g, '');
    return /^\d+$/.test(t) ? Number(t) : NaN;
  };
  $('cc-own').addEventListener('submit', (e) => {
    e.preventDefault();
    const max = readNumber(own.max.value);
    const min = own.min.value.trim() ? readNumber(own.min.value) : 0;
    const badMax = !whole(max, 1);
    const badMin = own.min.value.trim() !== '' && (!whole(min, 1) || (!badMax && min >= max));
    own.max.setAttribute('aria-invalid', String(badMax));
    own.min.setAttribute('aria-invalid', String(badMin));
    show('cc-own-bad', badMax || badMin);
    if (badMax || badMin) { (badMax ? own.max : own.min).focus(); return; }
    const l = { unit: own.unit.value, max, own: true };
    if (min) l.min = min;
    if (JA && ['chars', 'solid', 'wide'].includes(l.unit) && !min) l.guide = l.unit === 'chars';
    setLimit(l);
  });

  const paper = $('cc-paper');
  const strip = $('cc-strip');
  const reel = $('cc-reel');
  const sheets = new Map();
  const HALF = 10;
  let size = null;
  const total = () => Math.max(1, app.made ? app.made.paper.sheets : 1);

  function measureSheet() {
    const wide = strip.clientWidth;
    const lines = prefs.size / COLS;
    const upright = prefs.dir === 'v';
    const across = upright ? lines * 1.32 + 0.32 + 0.9 : COLS + 0.9;
    const fit = (units) => Math.max(10, Math.min(upright ? 24 : 26, Math.floor(((wide - 2) / units) * 4) / 4));
    const tight = upright && lines > HALF && fit(across) < 18;
    show('cc-large-row', tight);
    const cell = tight && prefs.large ? fit(HALF * 1.32 + 0.32 + 0.9) : fit(across);
    const gap = cell * 0.32;
    const pad = cell * 0.45;
    const block = lines * (cell + gap) + gap;
    const inline = COLS * cell;
    size = { cell, gap, pad, width: (upright ? block : inline) + pad * 2 + 2, height: (upright ? inline : block) + pad * 2 + 2, step: 0, wide };
    size.step = size.width + 14;
    strip.style.setProperty('--c', cell + 'px');
    strip.style.setProperty('--g', gap + 'px');
    strip.style.setProperty('--p', pad + 'px');
  }

  function pair(s) {
    if (s.length < 2 || s.charCodeAt(0) > 0x10FF) return false;
    let n = 0;
    Model.clusters(s, () => { n++; });
    return n === 2;
  }
  function lineMark(line, over) {
    let s = '';
    for (const c of line) s += `${c.at}\u0001${c.text}\u0002${c.hung}\u0003${over >= 0 && c.at >= over ? 1 : 0}`;
    return s;
  }
  function fillLine(el, line, over) {
    const key = lineMark(line, over);
    if (el._key === key) return;
    el._key = key;
    const cells = el.children;
    for (let i = 0; i < COLS; i++) {
      const cell = cells[i];
      const c = line[i];
      const kind = !c ? '' : [c.hung ? 'h m' + Math.min(4, c.hung.length) : pair(c.text) ? 'p' : /^。[」』]$/.test(c.text) ? 'd' : /^[…‥―—–]$/.test(c.text) ? 's' : '', over >= 0 && c.at >= over ? 'o' : ''].filter(Boolean).join(' ');
      if (cell.className !== kind) cell.className = kind;
      if (!c) { if (cell.firstChild) cell.textContent = ''; continue; }
      const shared = kind[0] === 'd';
      cell.textContent = shared ? '。' : /^\s$/.test(c.text) ? '' : c.text;
      const more = shared ? c.text.slice(1) : c.hung;
      if (!more) continue;
      const b = document.createElement('b');
      for (const mark of more) { const u = document.createElement('u'); u.textContent = mark; b.appendChild(u); }
      cell.appendChild(b);
    }
  }
  function drawSheet(k) {
    const rows = prefs.size / COLS;
    let el = sheets.get(k);
    if (!el || el._rows !== rows) {
      if (el) el.remove();
      el = document.createElement('div');
      el.className = 'cc__sheet';
      el._rows = rows;
      for (let n = 0; n < rows; n++) {
        const line = document.createElement('div');
        line.className = 'cc__line';
        line.dataset.n = String(k * rows + n);
        for (let i = 0; i < COLS; i++) line.appendChild(document.createElement('i'));
        el.appendChild(line);
      }
      sheets.set(k, el);
      reel.appendChild(el);
    }
    el.style[prefs.dir === 'v' ? 'right' : 'left'] = k * size.step + 'px';
    const g = app.made.paper;
    for (let n = 0; n < rows; n++) fillLine(el.children[n], Paper.line(app.of, g, k * rows + n), app.made.over);
  }

  const placeNow = () => Math.abs(strip.scrollLeft);
  const slack = () => strip.scrollWidth - strip.clientWidth;
  const slide = (x, smooth) => strip.scrollTo({ left: prefs.dir === 'v' ? -x : x, behavior: smooth && !calm.matches ? 'smooth' : 'auto' });
  const goTo = (k, smooth) => slide(Math.max(0, Math.min(total() - 1, k)) * size.step, smooth);
  const rest = () => Math.max(0, size.width - size.wide);
  function turnTo(way) {
    const from = placeNow();
    const k = Math.floor(from / size.step);
    const stops = [k - 1, k, k + 1, k + 2].filter((n) => n >= 0 && n < total()).flatMap((n) => [n * size.step, n * size.step + rest()]);
    const to = way > 0 ? stops.find((x) => x > from + 2) : stops.filter((x) => x < from - 2).pop();
    slide(to === undefined ? (way > 0 ? slack() : 0) : to, true);
  }
  function drawVisible() {
    if (!size || !app.made) return;
    const from = placeNow();
    const n = total();
    const a = Math.max(0, Math.floor(from / size.step) - 1);
    const b = Math.min(n - 1, Math.floor((from + size.wide) / size.step) + 1);
    for (const [k, el] of sheets) if (k < a || k > b) { el.remove(); sheets.delete(k); }
    for (let k = a; k <= b; k++) drawSheet(k);
    const room = slack();
    const end = room > 2 && from >= room - 2;
    show('cc-turn', room > 2 && app.made.paper.lines > 0);
    const near = rest() ? Math.floor((from + size.wide / 2) / size.step) : Math.round(from / size.step);
    put('cc-at', fill(T.sheet_of, { a: num(end ? n : Math.min(n, near + 1)), b: num(n) }));
    $('cc-prev').disabled = from <= 2;
    $('cc-next').disabled = end;
  }
  function drawPaper() {
    const made = app.made;
    put('cc-sheets', sheetWords(made.paper.lines));
    put('cc-grid', JA ? `（${T['grid_' + prefs.size]}）` : `(${T['grid_' + prefs.size]})`);
    const simple = Math.round((made.counts.chars / prefs.size) * 10) / 10;
    put('cc-simple', fill(T.simple, { n: JA ? num(simple) : simple === 1 ? many('sheets', 1) : fill(T.sheets_other, { n: num(simple) }), a: num(made.counts.chars), b: num(prefs.size) }));
    show('cc-paper-empty', !made.paper.lines);
    if (paper.hidden) return;
    if (!size || size.wide !== strip.clientWidth) measureSheet();
    strip.dataset.dir = prefs.dir;
    reel.style.width = total() * size.step - 14 + 'px';
    reel.style.height = size.height + 'px';
    if (app.follow && made.paper.lines) {
      const spot = Paper.find(made.paper, text.selectionEnd);
      const x = spot.sheet * size.step;
      const from = placeNow();
      if (rest()) {
        const edge = x + size.pad + (spot.line % (prefs.size / COLS)) * (size.cell + size.gap);
        const end = edge + size.cell + size.gap * 2;
        if (edge < from || end > from + size.wide) slide(end > x + size.wide ? x + rest() : x, false);
      } else if (x < from - 1) slide(x, false);
      else if (x + size.width > from + size.wide + 1) slide(x + size.width - size.wide, false);
    }
    app.follow = false;
    drawVisible();
  }
  let scrolling = 0;
  strip.addEventListener('scroll', () => { cancelAnimationFrame(scrolling); scrolling = requestAnimationFrame(drawVisible); }, { passive: true });
  $('cc-prev').addEventListener('click', () => { if (size) turnTo(-1); });
  $('cc-next').addEventListener('click', () => { if (size) turnTo(1); });
  strip.addEventListener('click', (e) => {
    const line = e.target.closest('.cc__line');
    if (!line || !app.made) return;
    if (app.stale) here();
    const cell = e.target.closest('i');
    const square = cell ? [...line.children].indexOf(cell) : 0;
    const at = Paper.place(app.of, app.made.paper, Number(line.dataset.n), square);
    select(at, at);
  });
  if (window.ResizeObserver) new ResizeObserver(() => {
    if (paper.hidden || !app.made || (size && size.wide === strip.clientWidth)) return;
    const at = size ? Math.round(placeNow() / size.step) : 0;
    measureSheet();
    drawPaper();
    goTo(at, false);
  }).observe(strip);

  function openPaper(on, go) {
    paper.hidden = !on;
    $('cc-paper-btn').setAttribute('aria-expanded', String(on));
    $('cc-paper-btn').classList.toggle('is-on', on);
    if (app.made) besideLimit(app.made);
    if (!on) { sheets.forEach((el) => el.remove()); sheets.clear(); size = null; return; }
    if (app.made) drawPaper();
    if (go) paper.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  }
  function paperShows() {
    const box = paper.getBoundingClientRect();
    const head = $('cc-head').getBoundingClientRect();
    const top = head.top < box.top ? Math.max(0, head.bottom) : 0;
    return Math.min(box.bottom, window.innerHeight) - Math.max(box.top, top) >= Math.min(160, box.height);
  }
  function setPaper(on) {
    prefs.paper = on;
    savePrefs();
    openPaper(on, true);
  }
  $('cc-paper-btn').addEventListener('click', () => {
    if (paper.hidden || paperShows()) setPaper(paper.hidden);
    else paper.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  });
  $('cc-paper-hide').addEventListener('click', () => {
    setPaper(false);
    $('cc-paper-btn').focus({ preventScroll: true });
  });
  const redo = () => { savePrefs(); sheets.forEach((el) => el.remove()); sheets.clear(); size = null; strip.scrollLeft = 0; look(); };
  UI.segmented($('cc-dir'), (v) => { prefs.dir = v; strip.dataset.dir = v; redo(); }).set(prefs.dir);
  UI.segmented($('cc-size'), (v) => { prefs.size = Number(v); redo(); }).set(String(prefs.size));
  $('cc-pair').checked = prefs.pair;
  $('cc-pair').addEventListener('change', (e) => { prefs.pair = e.target.checked; savePrefs(); look(); });
  $('cc-large').checked = prefs.large;
  $('cc-large').addEventListener('change', (e) => { prefs.large = e.target.checked; redo(); });
  $('cc-crlf').checked = prefs.crlf;
  $('cc-crlf').addEventListener('change', (e) => { prefs.crlf = e.target.checked; savePrefs(); look(); });

  const view = window.visualViewport;
  const ENOUGH = 100;
  function resizeText(height) {
    text.style.height = height;
    text.style.minHeight = height;
  }
  function fitKeyboard() {
    const tall = Math.max(window.innerHeight, document.documentElement.clientHeight);
    const open = touch.matches && document.activeElement === text && view.scale < 1.05 && tall - view.height > 140;
    if (!open) {
      if (fitted) {
        $('cc').classList.remove('is-low');
        resizeText('');
      }
      fitted = 0;
      return;
    }
    if (view.offsetTop) window.scrollTo(0, 0);
    const full = document.documentElement.classList.contains('is-fullscreen-tool');
    const top = full ? frame.getBoundingClientRect().top : 0;
    const head = $('cc-head');
    const under = view.height - top - head.offsetHeight - 26;
    const low = under < ENOUGH;
    $('cc').classList.toggle('is-low', low);
    if (low) {
      resizeText(Math.max(48, Math.floor(view.height - top - 12)) + 'px');
      const by = text.getBoundingClientRect().top - top - 6;
      if (full) frame.scrollTop += by; else window.scrollBy(0, by);
    } else {
      backToText(false);
      resizeText(Math.floor(view.height - text.getBoundingClientRect().top - 10) + 'px');
    }
    fitted = head.offsetHeight;
    reveal(text.selectionEnd);
  }
  if (view) {
    view.addEventListener('resize', fitKeyboard);
    for (const type of ['focus', 'blur']) text.addEventListener(type, () => setTimeout(fitKeyboard, 60));
  }

  setEarlier(readEarlier(), true);
  strip.dataset.dir = prefs.dir;
  markLimit();
  openPaper(!!prefs.paper, false);
  if (text.value.length <= HERE) here(); else look();
  app.told = '';
})();
