(() => {
  'use strict';
  const T = window.TABLES_I18N;
  const { calm } = window.TablesFx;
  const $ = (id) => document.getElementById(id);
  const all = (q, el = document) => [...el.querySelectorAll(q)];
  const params = new URLSearchParams(location.search);
  const app = $('tb-app');
  const board = $('board');
  const phone = window.matchMedia('(max-width: 559px), (max-width: 640px) and (min-height: 501px), (max-width: 960px) and (orientation: portrait)');
  const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), text);

  const S = { filming: false, apart: false, held: false, method: 'pointer', last: '', hooks: {} };

  function get(ns, key) {
    if (S.filming) return null;
    try { return window.MentriaStore ? window.MentriaStore.get(ns, key) : JSON.parse(localStorage.getItem(`mentria_${ns}_${key}`)); } catch (e) { return null; }
  }
  function set(ns, key, value) {
    if (S.filming) return;
    try {
      if (window.MentriaStore) window.MentriaStore.set(ns, key, value);
      else localStorage.setItem(`mentria_${ns}_${key}`, JSON.stringify(value));
    } catch (e) { return; }
  }

  function saves(key, reopen) {
    const tab = Math.random().toString(36).slice(2, 8);
    let count = 0;
    let held = '';
    const read = () => get('games', key);
    const stamp = (raw) => (raw && typeof raw === 'object' ? String(raw.w) : '');
    const moved = () => { const now = stamp(read()); return now !== '' && now !== held; };
    function take() {
      const raw = read();
      held = stamp(raw);
      return raw;
    }
    function check() { if (!S.filming && !S.apart && moved()) reopen(take()); }
    function put(data) {
      if (S.filming || S.apart) return;
      if (moved()) {
        setTimeout(check, 0);
        return;
      }
      set('games', key, { ...data, w: `${tab}.${++count}` });
      held = stamp(read());
    }
    window.addEventListener('storage', (e) => { if (!e.key || e.key.endsWith(key)) check(); });
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    return { take, put, check };
  }

  function say(text) {
    const live = $('tb-live');
    const again = live.textContent === text;
    live.textContent = '';
    live.textContent = again ? `${text}\u00a0` : text;
  }

  function engine(sources, fallback) {
    const code = `const jobs = {};\n${sources.join('\n')}\nself.onmessage = (e) => { const d = e.data; self.postMessage({ job: d.job, out: jobs[d.kind](...d.args) }); };`;
    const jobs = new Map();
    const me = { out: false, jobs, worker: null };
    let url = '';
    let serial = 0;
    const answer = (j) => {
      try { j.go(fallback[j.kind](...j.args)); } catch (e) { j.go(null); }
    };
    function giveUp() {
      me.out = true;
      if (me.worker) me.worker.terminate();
      me.worker = null;
      jobs.forEach(answer);
      jobs.clear();
    }
    function wake() {
      try {
        url = url || URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        const worker = new Worker(url);
        me.worker = worker;
        worker.onmessage = (e) => {
          const j = jobs.get(e.data.job);
          jobs.delete(e.data.job);
          if (j) j.go(e.data.out);
        };
        worker.onerror = () => { if (worker === me.worker) giveUp(); };
      } catch (e) { giveUp(); }
    }
    me.ask = (kind, ...args) => new Promise((go) => {
      if (!me.worker && !me.out) wake();
      const j = { kind, args, go };
      if (me.out) { setTimeout(answer, 0, j); return; }
      jobs.set(++serial, j);
      me.worker.postMessage({ job: serial, kind, args });
    });
    me.hush = () => {
      if (!jobs.size) return;
      jobs.forEach((j) => j.go(null));
      jobs.clear();
      if (me.worker) me.worker.terminate();
      me.worker = null;
    };
    me.fail = giveUp;
    return me;
  }

  let noteTimer = 0;
  function quiet() {
    clearTimeout(noteTimer);
    $('note').classList.remove('is-on');
  }
  function note(text, ms = 0) {
    quiet();
    if (!text) return;
    $('note').textContent = text;
    $('note').classList.add('is-on');
    say(text.replace(/\n/g, '. '));
    if (ms) noteTimer = setTimeout(quiet, ms);
  }

  const byKeys = () => S.method !== 'pointer';
  const free = () => document.activeElement === document.body || !document.activeElement || board.contains(document.activeElement);
  function focus(el) {
    all('.is-cursor', app).forEach((e) => e.classList.remove('is-cursor'));
    if (!el) return;
    el.focus({ preventScroll: true });
    if (byKeys()) el.classList.add('is-cursor');
  }

  function button(label, act, cls, tone) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    if (tone !== undefined) b.dataset.tone = tone;
    b.textContent = label;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      act();
    });
    return b;
  }

  function pills(list, tone = 0) {
    const host = $('pills');
    const had = host.contains(document.activeElement);
    host.textContent = '';
    host.append(...list.map(([label, act, main]) => button(label, act, `tb-go${main ? ' tb-go--on' : ''}`, tone)));
    host.hidden = !list.length;
    if (list.length && (had || (byKeys() && free())) && !modal()) focus(host.firstChild);
    else if (!list.length && had) board.focus({ preventScroll: true });
  }

  function hits(list, keep) {
    const host = $('hits');
    const active = host.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const old = new Map([...host.children].map((b) => [b.dataset.key, b]));
    const next = list.map((h) => {
      let b = old.get(h.key);
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'tb-hit';
        b.dataset.key = h.key;
      }
      b.setAttribute('aria-label', h.label);
      const { x, y, w, h: tall } = h.area;
      Object.assign(b.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${tall}px` });
      b.textContent = '';
      if (h.grab) {
        const i = document.createElement('i');
        Object.assign(i.style, { left: `${h.grab.x - x}px`, top: `${h.grab.y - y}px`, width: `${h.grab.w}px`, height: `${h.grab.h}px` });
        b.append(i);
      }
      return b;
    });
    host.replaceChildren(...next);
    if (!list.length || modal()) return;
    const back = next.find((b) => b.dataset.key === (keep === undefined ? active : keep));
    if (byKeys() && free() && $('pills').hidden) focus(back || next[0]);
    else if (active && back) back.focus({ preventScroll: true });
  }

  let open = null;
  function card({ tone = '', title, line = '', stats = [], buttons, close = null }) {
    dismiss();
    const el = document.createElement('div');
    el.className = `tb-card${stats.length > 3 ? ' is-wide' : ''}`;
    el.id = 'card';
    el.dataset.tone = tone;
    el.tabIndex = -1;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-labelledby', 'card-title');
    const h = document.createElement('h2');
    h.id = 'card-title';
    h.textContent = title;
    el.append(h);
    if (line) {
      const p = document.createElement('p');
      p.id = 'card-line';
      p.textContent = line;
      el.setAttribute('aria-describedby', 'card-line');
      el.append(p);
    }
    if (stats.length) {
      const dl = document.createElement('dl');
      dl.style.setProperty('--n', stats.length);
      dl.classList.toggle('is-four', stats.length > 3);
      dl.append(...stats.map(([label, value, on]) => {
        const div = document.createElement('div');
        div.classList.toggle('is-on', !!on);
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = label;
        dd.textContent = value;
        div.append(dt, dd);
        return div;
      }));
      el.append(dl);
    }
    const row = document.createElement('div');
    row.className = 'tb-card-row';
    row.append(...buttons.map(([label, act, main]) => button(label, act, `tb-pill${main ? ' tb-pill--on' : ''}`)));
    el.append(row);
    openSheet(false);
    openSettings(false);
    open = { el, close };
    board.append(el);
    if (!S.filming && !blocked() && !helpOpen()) focus(row.firstChild);
    return el;
  }
  function cardNews(text) {
    if (!open) return;
    let p = open.el.querySelector('.tb-card-news');
    if (!p) {
      p = document.createElement('p');
      p.className = 'tb-card-news';
      open.el.querySelector('.tb-card-row').before(p);
    }
    p.textContent = text;
    p.hidden = !text;
    if (text) say(text);
  }
  function dismiss() {
    if (!open) return;
    const inside = open.el.contains(document.activeElement);
    open.el.remove();
    open = null;
    if (inside) board.focus({ preventScroll: true });
  }

  const help = $('tb-help');
  const NATIVE = typeof help.showPopover === 'function';
  const helpOpen = () => (NATIVE ? help.matches(':popover-open') : help.classList.contains('is-open'));
  function openHelp(on) {
    if (on === helpOpen()) return;
    if (!NATIVE) help.classList.toggle('is-open', on);
    else if (on) help.showPopover();
    else help.hidePopover();
  }

  function openSettings(on) {
    const el = $('settings');
    if (el.hidden === !on) return;
    const inside = el.contains(document.activeElement);
    el.hidden = !on;
    $('scrim').hidden = !on;
    $('btn-settings').setAttribute('aria-expanded', on);
    if (on) {
      openSheet(false);
      $('btn-settings-close').focus({ preventScroll: true });
    } else if (inside) $('btn-settings').focus({ preventScroll: true });
    if (S.hooks.chrome) S.hooks.chrome();
    trackBack();
  }

  const sheet = $('sheet');
  const strip = sheet.querySelector('.tb-sheet-bar');
  let sheetOpen = false;
  let sheetTimer = 0;
  const stepBack = window.MentriaUI && window.MentriaUI.backLayer ? window.MentriaUI.backLayer(() => { openSettings(false); openSheet(false); }) : () => {};
  const trackBack = () => stepBack(phone.matches && (sheetOpen || !$('settings').hidden));
  function openSheet(on) {
    const slides = phone.matches && !calm() && (on !== sheetOpen || sheet.classList.contains('is-drag'));
    sheetOpen = on;
    clearTimeout(sheetTimer);
    sheet.classList.toggle('is-moving', slides);
    const settle = () => {
      sheet.classList.remove('is-moving');
      sheet.classList.toggle('is-rest', !sheetOpen);
    };
    if (slides) sheetTimer = setTimeout(settle, 340);
    sheet.classList.remove('is-drag');
    sheet.style.transform = '';
    sheet.classList.toggle('is-open', on);
    if (on) sheet.classList.remove('is-rest');
    else if (!slides) sheet.classList.add('is-rest');
    $('btn-sheet').setAttribute('aria-expanded', on);
    $('btn-sheet').setAttribute('aria-label', on ? T.panel_close : T.panel_open);
    trackBack();
  }

  function wireSheet() {
    let slide = null;
    strip.addEventListener('pointerdown', (e) => {
      if (!phone.matches || e.button || !e.isPrimary) return;
      const full = sheet.offsetHeight - strip.offsetHeight;
      const from = sheetOpen ? 0 : full;
      slide = { y: e.clientY, last: e.clientY, id: e.pointerId, full, from, now: from, on: false, way: 0 };
    });
    window.addEventListener('pointermove', (e) => {
      if (!slide || slide.id !== e.pointerId) return;
      if (!slide.on) {
        if (Math.abs(e.clientY - slide.y) < 7) return;
        slide.on = true;
        sheet.classList.add('is-drag');
        sheet.classList.remove('is-rest');
        strip.setPointerCapture(e.pointerId);
      }
      if (e.clientY !== slide.last) slide.way = Math.sign(e.clientY - slide.last);
      slide.last = e.clientY;
      slide.now = Math.max(0, Math.min(slide.full, slide.from + e.clientY - slide.y));
      sheet.style.transform = `translateY(${slide.now}px)`;
    });
    const letGo = (e) => {
      if (!slide || slide.id !== e.pointerId) return;
      const s = slide;
      slide = null;
      if (!s.on) return;
      openSheet(s.way ? s.way < 0 : s.now < s.full / 2);
      strip.dataset.moved = '1';
      setTimeout(() => { delete strip.dataset.moved; }, 60);
    };
    window.addEventListener('pointerup', letGo);
    window.addEventListener('pointercancel', letGo);
    phone.addEventListener('change', () => {
      openSheet(false);
      trackBack();
    });
  }

  function openTab(name, lift = true) {
    app.dataset.tab = name;
    all('[data-tab]', sheet).forEach((b) => b.classList.toggle('is-on', b.dataset.tab === name));
    if (lift && phone.matches) openSheet(true);
  }

  let asking = false;
  let covered = false;
  function blocked() {
    if (asking || covered) return true;
    const dialog = $('m-dialog');
    if (!dialog) return false;
    if (dialog.hasAttribute('data-open')) return true;
    try { return dialog.matches(':popover-open'); } catch (e) { return false; }
  }
  const modal = () => !!open || S.held || !$('settings').hidden;

  async function sure(text, words = { act: 'new_match' }) {
    if (asking) return false;
    if (typeof window.mentriaConfirm !== 'function') return true;
    asking = true;
    try { return !!(await window.mentriaConfirm(text, { danger: true, ...words })); } catch (e) { return false; } finally { asking = false; }
  }

  function hold(on) {
    if (S.held === on) return;
    const inside = $('saved').contains(document.activeElement);
    S.held = on;
    $('saved').hidden = !on;
    $('actions').inert = on;
    if (inside) board.focus({ preventScroll: true });
  }

  function press(list, test) {
    list.forEach((b) => {
      const on = test(b);
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on);
    });
  }

  function setMethod(method) {
    if (S.last !== method) {
      S.last = method;
      set('tools', 'tables_last_input', method);
      paintMethod();
    }
    if (S.method === method) return;
    S.method = method;
    if (method === 'pointer') all('.is-cursor', app).forEach((e) => e.classList.remove('is-cursor'));
  }
  function paintMethod() {
    all('.tb-help__method').forEach((el) => el.classList.toggle('is-active', el.dataset.method === S.last));
  }

  function step(points, from, direction) {
    const wide = direction === 'left' || direction === 'right';
    const way = direction === 'right' || direction === 'down' ? 1 : -1;
    const rows = [];
    points.map((p, i) => ({ ...p, i })).sort((a, b) => a.y - b.y).forEach((p) => {
      const row = rows[rows.length - 1];
      if (row && p.y - row[0].y < 26) row.push(p);
      else rows.push([p]);
    });
    rows.forEach((row) => row.sort((a, b) => a.x - b.x));
    if (wide) {
      const line = rows.flat();
      const at = line.findIndex((p) => p.i === from);
      return line[(at + way + line.length) % line.length].i;
    }
    const at = rows.findIndex((row) => row.some((p) => p.i === from));
    const row = rows[(at + way + rows.length) % rows.length];
    return row.reduce((a, b) => (Math.abs(b.x - points[from].x) < Math.abs(a.x - points[from].x) ? b : a)).i;
  }

  function stops() {
    if (open) return all('button:not(:disabled)', open.el);
    if (S.held) return [$('btn-resume'), $('btn-saved-new')];
    return [...$('pills').children, ...$('hits').children];
  }
  function hop(direction) {
    const list = stops();
    if (!list.length) return;
    const from = list.indexOf(document.activeElement);
    if (from < 0) { focus(list[0]); return; }
    focus(list[step(list.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }), from, direction)]);
  }
  function act() {
    const list = stops();
    if (list.includes(document.activeElement)) document.activeElement.click();
    else if (open || S.held || (!$('pills').hidden && !$('hits').children.length)) list[0].click();
    else focus(list[0]);
  }

  function goBack() {
    if (open) {
      if (open.close) open.close();
    } else if (!$('settings').hidden) openSettings(false);
    else if (sheetOpen) openSheet(false);
    else return !!S.hooks.back && S.hooks.back();
    return true;
  }

  const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  function onKey(e) {
    if (S.filming || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || blocked()) return;
    const from = e.target.closest ? e.target : document.body;
    if (e.key === 'Escape' && sheetOpen && phone.matches && from.closest('#sheet')) {
      e.preventDefault();
      openSheet(false);
      return;
    }
    if (from.closest('input, textarea, select, [contenteditable="true"]')) return;
    const k = e.key;
    if (helpOpen()) {
      if (k === 'Escape' && !NATIVE) {
        e.preventDefault();
        openHelp(false);
      }
      return;
    }
    if (NATIVE && document.querySelector(':popover-open')) return;
    if (k === 'Escape') {
      if (goBack()) e.preventDefault();
      return;
    }
    if (open && k === 'Tab') {
      e.preventDefault();
      const list = stops();
      focus(list[(list.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + list.length) % list.length]);
      return;
    }
    if (!$('settings').hidden) {
      window.MentriaUI.keepTab(e, $('settings'));
      return;
    }
    if (ARROWS[k]) {
      if (from.closest('#list, #friend-panel')) return;
      e.preventDefault();
      setMethod('keyboard');
      hop(ARROWS[k]);
      return;
    }
    if (k === 'Enter' || k === ' ') {
      if (e.repeat) { e.preventDefault(); return; }
      setMethod('keyboard');
      if (from !== board && from !== document.body && from.closest('button, a, summary')) return;
      e.preventDefault();
      act();
      return;
    }
    if (e.repeat || open || (e.shiftKey && k !== '?')) return;
    const key = k.toLowerCase();
    if (key === '?') openHelp(true);
    else if (key === 'n') S.hooks.fresh();
    else if (S.held) return;
    else if (key === 'u') S.hooks.undo();
    else if (key === 'h') S.hooks.hint();
  }

  function wirePad() {
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:direction', (e) => {
      const direction = e.detail && e.detail.direction;
      if (!direction || blocked()) return;
      setMethod('gamepad');
      if (!helpOpen() && $('settings').hidden) hop(direction);
    });
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (!e.detail || !e.detail.pressed || blocked()) return;
      const n = e.detail.name;
      if (!['a', 'b', 'x', 'y', 'start'].includes(n)) return;
      setMethod('gamepad');
      if (helpOpen()) {
        if (n !== 'x' && n !== 'y') openHelp(false);
      } else if (n === 'start') openHelp(true);
      else if (n === 'b') goBack();
      else if (!$('settings').hidden) return;
      else if (n === 'a') act();
      else if (open || S.held) return;
      else if (n === 'x') S.hooks.undo();
      else S.hooks.hint();
    });
  }

  const BUTTONS = {
    'btn-settings': () => openSettings($('settings').hidden),
    'btn-settings-close': () => openSettings(false),
    'btn-sheet': () => openSheet(!sheetOpen),
    'btn-resume': () => S.hooks.resume(),
    'btn-saved-new': () => S.hooks.fresh()
  };
  function onClick(e) {
    const b = e.target.closest('button');
    if (!b) {
      if (e.target === $('scrim')) openSettings(false);
      return;
    }
    if (strip.contains(b) && strip.dataset.moved) return;
    if (b.closest('#friend-panel')) return;
    if (b.dataset.act) S.hooks[{ new: 'fresh', undo: 'undo', hint: 'hint', resign: 'resign' }[b.dataset.act]]();
    else if (b.dataset.tab) { if (sheetOpen && app.dataset.tab === b.dataset.tab) openSheet(false); else openTab(b.dataset.tab); }
    else if (BUTTONS[b.id]) BUTTONS[b.id]();
    else if (!b.classList.contains('tb-hit')) S.hooks.set(b.dataset);
  }

  const finger = { on: null, down: false, at: -Infinity };
  const alone = (e) => e.detail === 0 || (!finger.down && e.timeStamp - finger.at > 700);

  function wirePress() {
    document.addEventListener('pointerdown', (e) => {
      setMethod('pointer');
      Object.assign(finger, { on: e.target.closest('button'), down: true, at: e.timeStamp });
    }, true);
    for (const name of ['pointerup', 'pointercancel']) document.addEventListener(name, (e) => Object.assign(finger, { down: false, at: e.timeStamp }), true);
    app.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b === finger.on || alone(e)) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  function wireAside() {
    const stage = app.querySelector('.tb-stage');
    let shut = false;
    stage.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;
      shut = phone.matches && sheetOpen;
      if (!shut) return;
      e.stopPropagation();
      openSheet(false);
    }, true);
    stage.addEventListener('click', (e) => {
      if (!shut || alone(e)) return;
      shut = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  function wire(hooks) {
    S.hooks = hooks;
    board.tabIndex = -1;
    wirePress();
    app.addEventListener('click', onClick);
    board.addEventListener('click', (e) => { if (open && !e.target.closest('button')) focus(open.el.querySelector('button')); });
    $('hits').addEventListener('click', (e) => {
      const b = e.target.closest('.tb-hit');
      if (b && alone(e)) hooks.hit(b.dataset.key);
    });
    document.addEventListener('keydown', onKey);
    document.addEventListener('mentria:overlay', (e) => { covered = !!(e.detail && e.detail.open); });
    all('.tb-top, .tb-under, .tb-side').forEach((zone) => {
      let timer = 0;
      zone.addEventListener('pointerdown', () => {
        clearTimeout(timer);
        zone.classList.add('is-awake');
        timer = setTimeout(() => zone.classList.remove('is-awake'), 3500);
      });
    });
    if (!NATIVE) {
      help.classList.add('tb-help--fallback');
      document.querySelector('.terminal-frame__help').addEventListener('click', () => openHelp(!helpOpen()));
      $('btn-help-close').addEventListener('click', () => openHelp(false));
    }
    wireSheet();
    wireAside();
    wirePad();
  }

  function boot() {
    S.last = get('tools', 'tables_last_input') || '';
    paintMethod();
    openSheet(false);
  }

  const drag = () => {
    let d = null;
    return {
      get: () => d,
      start(e, more) {
        d = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, ...more };
        try { board.setPointerCapture(e.pointerId); } catch (err) { return d; }
        return d;
      },
      moved: (e) => Math.hypot(e.clientX - d.x, e.clientY - d.y),
      end() {
        const was = d;
        d = null;
        app.classList.remove('is-dragging');
        return was;
      }
    };
  };
  const spot = (e) => {
    const r = board.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  window.TablesShell = {
    S, T, $, all, params, app, board, phone, fill, get, set, saves, say, engine, note, quiet, pills, hits, card, cardNews, dismiss, cardOpen: () => !!open,
    settingsOpen: () => !$('settings').hidden, openSettings, openSheet, openTab, sure, hold, press, wire, boot, step, stops, drag, spot, blocked
  };
})();
