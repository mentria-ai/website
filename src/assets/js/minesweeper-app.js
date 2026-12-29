(() => {
  'use strict';
  const T = window.MINESWEEPER_I18N;
  const Model = window.MinesModel;
  const View = window.MinesView;
  const Fx = window.MinesFx;
  const { TONE } = window.MinesArt;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const phone = window.matchMedia('(max-width: 760px), (max-height: 500px) and (pointer: coarse)');
  const coarse = window.matchMedia('(pointer: coarse)');

  const app = $('msw-app');
  const stage = $('stage');
  const field = $('field');
  const board = $('board');
  const layer = $('fx-layer');
  const card = $('card');
  const veil = $('pause-veil');
  const help = $('msw-help');
  const GAME = 'msw_game';
  const METHOD = 'minesweeper_last_method';

  const State = { game: null, diff: 'medium', mode: 'dig', method: '', spot: 0, run: 0, paused: false, from: 0, kept: 0, timer: 0 };
  let tiles = [];
  let edge = [];
  let bare = [];
  let asking = false;
  let covered = false;

  const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), text);
  const running = () => State.game.started && !State.game.over;

  function say(text) {
    $('msw-live').textContent = '';
    $('msw-live').textContent = text;
  }

  function storeGet(ns, key) {
    if (window.MentriaStore) return window.MentriaStore.get(ns, key);
    try { return JSON.parse(localStorage.getItem(`mentria_${ns}_${key}`)); } catch (e) { return null; }
  }
  function storeSet(ns, key, value, opts) {
    if (window.MentriaStore) { window.MentriaStore.set(ns, key, value, opts); return; }
    try { localStorage.setItem(`mentria_${ns}_${key}`, JSON.stringify(value)); } catch (e) { return; }
  }
  function storeRemove(ns, key) {
    if (window.MentriaStore) { window.MentriaStore.remove(ns, key); return; }
    try { localStorage.removeItem(`mentria_${ns}_${key}`); } catch (e) { return; }
  }
  const lsGet = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const lsRemove = (key) => { try { localStorage.removeItem(key); } catch (e) { return; } };

  function best(diff) {
    const kept = !!window.MentriaStore;
    return Model.bestRead(kept ? (k) => storeGet('games', k) : null, lsGet, lsRemove, kept ? (k, v) => storeSet('games', k, v) : null, diff);
  }
  function keepBest(diff, sec) {
    if (window.MentriaStore) { storeSet('games', `msw_best_${diff}`, sec); return; }
    try { localStorage.setItem(`mentria_msw_best_${diff}`, String(sec)); } catch (e) { return; }
  }

  const saved = window.GameSave.open({
    key: GAME,
    get: () => storeGet('games', GAME),
    set: (data, opts) => storeSet('games', GAME, data, opts),
    remove: () => storeRemove('games', GAME),
    playing: running,
    pack: () => Model.encodeSave(State.game, elapsed(), State.paused),
    idle: ['elapsed', 'paused'],
    clock(raw) {
      State.kept = Math.max(elapsed(), Number(raw.elapsed) || 0);
      State.from = performance.now() - State.kept;
      paintTime();
    },
    progress: Model.progress,
    same: (raw) => Model.sameBoard(State.game, raw),
    ready: () => !asking,
    show: (raw) => open(raw, true),
    rest: (on, here) => { if (on || here) setPaused(on); }
  });
  const save = saved.keep;
  const forget = saved.drop;

  const elapsed = () => (State.timer ? performance.now() - State.from : State.kept);
  const seconds = () => Math.floor(elapsed() / 1000);

  function write(id, text) {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text;
  }
  const paintTime = () => write('s-time', Model.fmtTime(seconds()));
  function paintLeft() {
    const left = Model.minesLeft(State.game);
    write('s-mines', String(left));
    $('s-mines').classList.toggle('is-over', left < 0);
  }
  function paintBest() {
    const b = best(State.diff);
    write('s-best', b === null ? '–' : Model.fmtTime(b));
  }

  function startClock(ms) {
    clearInterval(State.timer);
    State.from = performance.now() - ms;
    State.timer = setInterval(paintTime, 250);
    paintTime();
  }
  function stopClock() {
    if (!State.timer) return;
    State.kept = elapsed();
    clearInterval(State.timer);
    State.timer = 0;
    paintTime();
  }

  function kindOf(i) {
    const { cells, over, hit } = State.game;
    const c = cells[i];
    if (over === 'won' && c.mine) return 'lit';
    if (over === 'lost') {
      if (i === hit) return 'scar';
      if (c.mine && c.open) return 'mine';
      if (!c.mine && c.mark === 'flag') return 'wrong';
    }
    return c.mark;
  }

  function stateText(i) {
    const c = State.game.cells[i];
    if (c.open) return c.mine ? T.a11y_mine : c.n ? fill(T.a11y_count, { n: c.n }) : T.a11y_empty;
    if (c.mark === 'q') return T.a11y_question;
    if (c.mark === 'flag') return State.game.over === 'lost' && !c.mine ? T.a11y_wrong : T.a11y_flagged;
    return T.a11y_hidden;
  }
  function labelOf(i) {
    const p = view.spot(i);
    return `${fill(T.a11y_pos, { r: p.y + 1, c: p.x + 1 })}, ${stateText(i)}`;
  }

  function paint(i, keep) {
    const el = tiles[i];
    const c = State.game.cells[i];
    el.classList.toggle('is-open', c.open);
    el.classList.toggle('is-flagged', c.mark === 'flag');
    el.classList.toggle('is-hit', i === State.game.hit);
    if (c.open && !c.mine && c.n && !el.querySelector('.num')) {
      const num = document.createElement('b');
      num.className = 'num';
      num.style.color = `var(${TONE[c.n]})`;
      num.textContent = c.n;
      el.prepend(num);
    }
    Fx.put(el, kindOf(i), keep);
    el.setAttribute('aria-label', labelOf(i));
  }

  function edges() {
    const { game } = State;
    const fresh = [];
    const gone = [];
    game.cells.forEach((c, i) => {
      const dug = bare[i];
      bare[i] = c.open;
      const on = !game.over && (c.open ? edge[i] && !dug : c.mark !== 'flag' && Model.near(game, i).some((j) => game.cells[j].open));
      if (on === edge[i]) return;
      edge[i] = on;
      tiles[i].classList.toggle('is-edge', on);
      if (on) fresh.push(i);
      else if (!dug) gone.push(i);
    });
    return { fresh, gone };
  }

  const elsOf = (list) => list.map((i) => tiles[i]);

  function order() {
    const { cols, rows } = view.size();
    const held = board.contains(document.activeElement) ? document.activeElement : null;
    const lines = Array.from({ length: rows }, (_, y) => {
      const line = document.createElement('div');
      line.className = 'ms-line';
      line.setAttribute('role', 'row');
      line.append(...Array.from({ length: cols }, (c, x) => tiles[view.at(x, y)]));
      return line;
    });
    Fx.cancelAll();
    board.replaceChildren(...lines);
    tiles.forEach((el, i) => el.setAttribute('aria-label', labelOf(i)));
    if (held && tiles.includes(held)) held.focus({ preventScroll: true });
  }

  const full = () => phone.matches || root.classList.contains('is-fullscreen-tool');

  const view = View.create({
    stage,
    board: field,
    ready: () => !State.game.over && !State.paused && !blocked() && !helpOpen(),
    portrait: () => phone.matches && window.innerHeight > window.innerWidth,
    room() {
      if (full()) stage.style.height = '';
      return { w: stage.clientWidth, h: full() ? stage.clientHeight : Math.max(420, window.innerHeight - 320) };
    },
    onFit(tile, down) { if (!full()) stage.style.height = `${Math.ceil(tile * down) + 4}px`; },
    onTurn: order,
    onZoom() {
      const on = view.zoomed();
      app.dataset.zoomed = on ? '1' : '0';
      $('btn-fit').tabIndex = on ? 0 : -1;
      $('btn-fit').setAttribute('aria-hidden', on ? 'false' : 'true');
    },
    lit(i) {
      const { game } = State;
      const c = game.cells[i];
      if (!c.open) return [tiles[i]];
      return c.n ? elsOf(shutAround(i)) : [];
    },
    onTap: act,
    onHold(i) {
      if (State.game.cells[i].open) return false;
      reach(i);
      return mark(i);
    },
    onMenu(i) {
      reach(i);
      mark(i);
    }
  });

  const shutAround = (i) => Model.near(State.game, i).filter((j) => !State.game.cells[j].open && State.game.cells[j].mark !== 'flag');

  const blank = document.createElement('template');
  blank.innerHTML = '<button type="button" class="tile" role="gridcell" tabindex="-1"><i class="lid"></i></button>';

  function build() {
    const { rows, cols, cells } = State.game;
    tiles = cells.map((c, i) => {
      const el = blank.content.firstChild.cloneNode(true);
      el.dataset.idx = i;
      return el;
    });
    edge = cells.map(() => false);
    bare = cells.map(() => false);
    State.spot = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
    view.setBoard(rows, cols);
    cells.forEach((c, i) => { if (c.open || c.mark) paint(i); });
    edges();
    reach(State.spot);
    app.dataset.over = '0';
    app.dataset.diff = State.diff;
    $('diff-tabs').querySelectorAll('button').forEach((b) => {
      const on = b.dataset.diff === State.diff;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
    paintLeft();
    paintTime();
    paintBest();
    paintPause();
  }

  function fresh() {
    const held = [board, card, veil].some((el) => el.contains(document.activeElement));
    Fx.cancelAll();
    State.run++;
    stopClock();
    forget();
    hideCard();
    State.kept = 0;
    State.paused = false;
    State.game = Model.create(State.diff);
    build();
    if (held) reach(State.spot, true);
  }

  function reach(i, focus) {
    const old = tiles[State.spot];
    if (old) {
      old.tabIndex = -1;
      old.classList.remove('is-cursor');
    }
    State.spot = i;
    tiles[i].tabIndex = 0;
    tiles[i].classList.add('is-cursor');
    if (focus) tiles[i].focus({ preventScroll: true });
  }

  function reveal(opened, origin) {
    const { game } = State;
    opened.forEach((i) => paint(i, true));
    const delays = Fx.rippleDelays(opened, origin, game.cols, game.rows);
    const due = new Map(opened.map((i, k) => [i, delays[k]]));
    const end = Math.max(...delays) + Fx.DUR.digMax;
    const { fresh: woken, gone } = edges();
    const runs = [
      Fx.flood(elsOf(opened), delays),
      Fx.edges(elsOf(woken), woken.map((i) => Math.min(...Model.near(game, i).filter((j) => due.has(j)).map((j) => due.get(j)), end) + 60), true),
      Fx.edges(elsOf(gone), gone.map(() => end), false, 300)
    ];
    return { end, runs };
  }

  function settle(result, origin) {
    if (result.hit) { lose(); return; }
    const { end, runs } = reveal(result.opened, origin);
    if (result.won) { win(origin, end, runs); return; }
    say(stateText(origin));
    save();
  }

  function endGame(isWin) {
    stopClock();
    forget(isWin);
    app.dataset.over = '1';
    paintLeft();
    paintPause();
    say(isWin ? T.a11y_won : T.a11y_lost);
    const wait = view.zoomed() && !Fx.calm() ? Fx.DUR.fit : 0;
    view.fitNow(true);
    return wait;
  }

  async function finish(runs, isWin, isBest) {
    const { run } = State;
    await Promise.all(runs);
    if (run !== State.run) return;
    showCard(isWin, isBest);
    if (isWin) window.MentriaUI.goodMoment('minesweeper', card);
  }

  function lose() {
    const { game } = State;
    const wait = endGame(false);
    const list = game.cells.map((c, i) => i).filter((i) => game.cells[i].mine !== (game.cells[i].mark === 'flag'));
    list.forEach((i) => paint(i, true));
    const { gone } = edges();
    finish([
      Fx.loss(layer, elsOf(list), game.hit, Fx.lossDelays(list, game.hit, game.cols, game.rows), wait),
      Fx.edges(elsOf(gone), gone.map(() => wait + 60), false, 420)
    ], false, false);
  }

  function win(origin, end, runs) {
    const { game } = State;
    const wait = Math.max(endGame(true), end);
    const sec = seconds();
    const record = best(State.diff);
    const isBest = record === null || sec < record;
    if (isBest) keepBest(State.diff, sec);
    paintBest();
    const mines = game.cells.map((c, i) => i).filter((i) => game.cells[i].mine);
    const away = Fx.rippleDelays(mines, origin, game.cols, game.rows);
    const sorted = mines.map((i, k) => [i, away[k]]).sort((a, b) => a[1] - b[1]).map(([i]) => i);
    sorted.forEach((i) => paint(i, true));
    finish([...runs, Fx.win(elsOf(sorted), wait)], true, isBest);
  }

  function dig(i) {
    const { game } = State;
    const first = !game.started;
    const result = Model.dig(game, i);
    if (!result.opened.length) return;
    if (first) {
      startClock(0);
      paintPause();
    }
    settle(result, i);
  }

  function chord(i) {
    const num = tiles[i].querySelector('.num');
    const result = Model.chord(State.game, i);
    if (result.blocked) {
      Fx.chord(num, false, elsOf(shutAround(i)));
      say(T.a11y_chord_blocked);
      return;
    }
    if (!result.opened.length) return;
    settle(result, i);
    if (!result.hit) Fx.chord(num, true);
  }

  function mark(i) {
    const { game } = State;
    if (game.over || State.paused || game.cells[i].open) return false;
    const to = Model.cycle(game, i);
    Fx.mark(tiles[i], to);
    paint(i);
    const { fresh: woken, gone } = edges();
    Fx.edges(elsOf(woken), woken.map(() => 90), true);
    Fx.edges(elsOf(gone), gone.map(() => 60), false, 180);
    say(to === 'flag' ? T.a11y_flagged : to === 'q' ? T.a11y_question : T.a11y_unflagged);
    paintLeft();
    save();
    return true;
  }

  const stillClosed = (i) => Fx.busy() && Number(getComputedStyle(tiles[i].querySelector('.lid')).opacity) > 0.5;

  function act(i) {
    const { game } = State;
    if (game.over || State.paused) return;
    reach(i, State.method === 'mouse');
    const { open } = game.cells[i];
    if (State.mode === 'flag' && !open) { mark(i); return; }
    const early = open && stillClosed(i);
    Fx.cancelAll();
    if (early) return;
    if (open) chord(i);
    else dig(i);
  }

  const cardButtons = () => [$('btn-card-see'), $('btn-card-main')];

  function showCard(isWin, isBest) {
    const record = best(State.diff);
    card.className = `ms-card ${isWin ? 'is-win' : 'is-loss'}`;
    write('card-title', isWin ? T.title_won : T.title_lost);
    write('card-time', Model.fmtTime(seconds()));
    $('card-record').hidden = !isWin;
    $('card-record').classList.toggle('is-new', isBest);
    write('card-best-name', isBest ? T.new_best : T.best);
    write('card-best', record === null ? '–' : Model.fmtTime(record));
    write('btn-card-main', isWin ? T.btn_new_game : T.btn_try_again);
    card.hidden = false;
    if (!blocked() && !helpOpen()) $('btn-card-main').focus({ preventScroll: true });
  }
  function hideCard() { card.hidden = true; }
  function seeBoard() {
    hideCard();
    reach(State.spot, true);
  }

  function paintPause() {
    app.dataset.paused = State.paused ? '1' : '0';
    veil.hidden = !State.paused;
    $('btn-pause').disabled = !running();
    $('btn-pause').setAttribute('aria-pressed', State.paused);
  }

  function setPaused(on) {
    if (!running() || on === State.paused) return;
    const held = document.activeElement === document.body || [board, veil].some((el) => el.contains(document.activeElement));
    State.paused = on;
    if (on) {
      Fx.cancelAll();
      stopClock();
    } else startClock(State.kept);
    paintPause();
    if (held && !blocked()) {
      if (on) $('btn-resume').focus({ preventScroll: true });
      else reach(State.spot, true);
    }
    say(on ? T.a11y_paused : T.a11y_resumed);
    save();
  }

  function togglePause() {
    if (State.game.over) fresh();
    else if (!State.game.started) openHelp();
    else setPaused(!State.paused);
  }

  function useMode(mode) {
    State.mode = mode;
    app.dataset.mode = mode;
    $('mode').querySelectorAll('button').forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
  }
  const flipMode = () => useMode(State.mode === 'dig' ? 'flag' : 'dig');

  function blocked() {
    if (asking || covered || saved.away()) return true;
    const dialog = $('m-dialog');
    if (!dialog) return false;
    if (dialog.hasAttribute('data-open')) return true;
    try { return dialog.matches(':popover-open'); } catch (e) { return false; }
  }
  function helpOpen() { try { return help.matches(':popover-open'); } catch (e) { return false; } }
  function openHelp() { if (help.showPopover && !helpOpen()) help.showPopover(); }

  async function sure() {
    if (!running() || !window.mentriaConfirm) return true;
    if (asking) return false;
    asking = true;
    try { return !!(await window.mentriaConfirm(T.confirm_new, { danger: true, act: 'new_game' })); } catch (e) { return false; } finally { asking = false; }
  }
  async function restart() { if (await sure()) fresh(); }
  async function pick(diff) {
    if (diff === State.diff && !State.game.over) return;
    if (!(await sure())) return;
    State.diff = diff;
    storeSet('games', 'msw_diff', diff);
    fresh();
  }

  function paintMethod() {
    const kind = State.method === 'mouse' ? 'pointer' : State.method;
    help.querySelectorAll('[data-input]').forEach((el) => el.classList.toggle('is-active', el.dataset.input.split(' ').includes(kind)));
    const text = { keyboard: T.hint_keys, gamepad: T.hint_pad, touch: T.hint_touch }[coarse.matches ? 'touch' : State.method] || T.hint_mouse;
    write('hint', text);
  }
  function setMethod(method) {
    app.dataset.method = method;
    if (State.method === method) return;
    State.method = method;
    storeSet('tools', METHOD, method);
    paintMethod();
  }

  function step(dx, dy) {
    const p = view.spot(State.spot);
    const next = view.at(p.x + dx, p.y + dy);
    reach(next < 0 ? State.spot : next, true);
    view.reveal(State.spot);
  }

  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  function onCardKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      seeBoard();
      return true;
    }
    if (e.key !== 'Tab') return false;
    e.preventDefault();
    const list = cardButtons();
    list[(list.indexOf(document.activeElement) + (e.shiftKey ? list.length - 1 : 1)) % list.length].focus();
    return true;
  }

  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || blocked() || helpOpen()) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (!card.hidden && onCardKey(e)) return;
    const k = e.key;
    const key = k.toLowerCase();
    const onTile = board.contains(e.target);
    const free = onTile || e.target === document.body || e.target === root;
    if (k === 'Escape') {
      if (!State.paused) return;
      e.preventDefault();
      setPaused(false);
      return;
    }
    if (free && !State.paused && card.hidden) {
      const way = ARROWS[k];
      if (way || (onTile && (k === 'Home' || k === 'End'))) {
        e.preventDefault();
        setMethod('keyboard');
        if (way) step(...way);
        else step(k === 'Home' ? -view.spot(State.spot).x : view.size().cols - 1 - view.spot(State.spot).x, 0);
        return;
      }
      if (onTile && (k === 'Enter' || k === ' ')) {
        e.preventDefault();
        setMethod('keyboard');
        if (!e.repeat) act(State.spot);
        return;
      }
    }
    if (e.repeat) return;
    if (k === '?') openHelp();
    else if (key === 'p') { setMethod('keyboard'); togglePause(); }
    else if (key === 'r') { setMethod('keyboard'); restart(); }
    else if (State.paused || !card.hidden) return;
    else if (key === 'f') { setMethod('keyboard'); if (onTile) mark(State.spot); else flipMode(); }
    else if (key === 'c' && onTile) { setMethod('keyboard'); chordAt(State.spot); }
  }

  function chordAt(i) {
    if (State.game.over || State.paused || !State.game.cells[i].open || stillClosed(i)) return;
    Fx.cancelAll();
    chord(i);
  }

  function wirePad() {
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:direction', (e) => {
      const way = e.detail && { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[e.detail.direction];
      if (!way || blocked()) return;
      setMethod('gamepad');
      if (helpOpen() || !card.hidden || State.paused) return;
      step(...way);
    });
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (!e.detail || !e.detail.pressed || blocked()) return;
      setMethod('gamepad');
      const n = e.detail.name;
      const yes = n === 'a' || n === 'b' || n === 'start';
      if (helpOpen()) { if (yes) help.hidePopover(); return; }
      if (!card.hidden) {
        if (n === 'b') seeBoard();
        else if (n === 'a' || n === 'start') fresh();
        return;
      }
      if (State.paused) { if (yes) setPaused(false); return; }
      if (n === 'start') togglePause();
      else if (n === 'a') act(State.spot);
      else if (n === 'b') mark(State.spot);
      else if (n === 'x') chordAt(State.spot);
      else if (n === 'y') flipMode();
    });
  }

  function wire() {
    ['contextmenu', 'selectstart', 'dragstart'].forEach((type) => app.addEventListener(type, (e) => e.preventDefault(), true));
    stage.addEventListener('pointerdown', (e) => setMethod(e.pointerType === 'mouse' ? 'mouse' : 'touch'), true);
    app.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.dataset.idx) return;
      if (b.dataset.diff) pick(b.dataset.diff);
      else if (b.dataset.mode) useMode(b.dataset.mode);
      else if (b.id === 'btn-fit') view.fitNow(true);
      else if (b.id === 'btn-restart') restart();
      else if (b.id === 'btn-pause') togglePause();
      else if (b.id === 'btn-resume') setPaused(false);
      else if (b.id === 'btn-card-main') fresh();
      else if (b.id === 'btn-card-see') seeBoard();
    });
    board.addEventListener('focusin', (e) => {
      const el = e.target.closest('.tile');
      if (!el) return;
      const i = Number(el.dataset.idx);
      if (i !== State.spot) reach(i);
      if (el.matches(':focus-visible')) view.reveal(i);
    });
    board.addEventListener('keyup', (e) => { if (e.key === ' ') e.preventDefault(); });
    document.addEventListener('keydown', onKey);
    window.ResultKeys.watch({ card, stage, main: () => $('btn-card-main'), busy: () => blocked() || helpOpen() });
    wirePad();

    let wait = 0;
    let wide = full();
    const relayout = () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(() => view.layout(true)); };
    new ResizeObserver(relayout).observe(stage);
    window.addEventListener('resize', relayout);
    new MutationObserver(() => {
      if (full() === wide) return;
      wide = full();
      relayout();
    }).observe(root, { attributes: true, attributeFilter: ['class'] });

    document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
    document.addEventListener('mentria:overlay', (e) => {
      covered = !!(e.detail && e.detail.open);
      if (covered) setPaused(true);
    });
    window.addEventListener('pagehide', save);
    help.addEventListener('toggle', paintMethod);
    coarse.addEventListener('change', paintMethod);
  }

  function facts() {
    const { game } = State;
    return { diff: game.diff, started: game.started, over: game.over, paused: State.paused, zoomed: view.zoomed(), turned: view.turned(), tile: view.size().tile, ms: elapsed(), spot: State.spot, busy: Fx.busy(), code: Model.encodeSave(game, 0, false).cells };
  }

  function check(brief) {
    if (brief) return facts();
    const { game } = State;
    const wrong = [];
    const busy = Fx.busy();
    const { cols, rows, tile } = view.size();
    const box = board.getBoundingClientRect();
    let off = 0;
    tiles.forEach((el, i) => {
      const c = game.cells[i];
      const arts = [...el.querySelectorAll('.ms-box:not(.is-gone)')].map((b) => b.dataset.kind).join('+');
      const num = el.querySelector('.num');
      const r = el.getBoundingClientRect();
      const p = view.spot(i);
      const far = Math.max(Math.abs(r.left - box.left - p.x * tile), Math.abs(r.top - box.top - p.y * tile), Math.abs(r.width - tile), Math.abs(r.height - tile));
      off = Math.max(off, far);
      if (el.classList.contains('is-open') !== c.open) wrong.push(`${i}: open is not ${c.open}`);
      if (arts !== kindOf(i)) wrong.push(`${i}: shows ${arts || 'nothing'}, not ${kindOf(i) || 'nothing'}`);
      if ((num ? num.textContent : '') !== (c.open && !c.mine && c.n ? String(c.n) : '')) wrong.push(`${i}: number ${num && num.textContent}, not ${c.n}`);
      if (el.getAttribute('aria-label') !== labelOf(i)) wrong.push(`${i}: label ${el.getAttribute('aria-label')}`);
      if (far > 0.5) wrong.push(`${i}: ${far.toFixed(2)}px off`);
      if (busy) return;
      if (el.querySelector('.is-gone, .need')) wrong.push(`${i}: leftovers`);
      if (el.getAnimations({ subtree: true }).some((a) => !(a instanceof CSSTransition))) wrong.push(`${i}: still moving`);
      if (Math.abs(getComputedStyle(el.querySelector('.lid')).opacity - (c.open ? 0 : 1)) > 0.01) wrong.push(`${i}: lid ${c.open ? 'left on' : 'missing'}`);
    });
    if (board.children.length !== rows || board.querySelectorAll('.tile').length !== game.cells.length || tiles.length !== game.cells.length || cols * rows !== game.cells.length) wrong.push('tile count');
    if (!busy && getComputedStyle(layer).display !== 'none') wrong.push('canvas left on');
    if ($('s-mines').textContent !== String(Model.minesLeft(game))) wrong.push('mines left');
    return { ok: !wrong.length, wrong, off, ...facts() };
  }

  function open(raw, away) {
    const kept = Model.decodeSave(raw);
    const diff = storeGet('games', 'msw_diff');
    Fx.cancelAll();
    State.run++;
    stopClock();
    hideCard();
    if (kept) State.diff = kept.game.diff;
    else if (typeof diff === 'string' && Object.keys(Model.SIZES).includes(diff)) State.diff = diff;
    State.game = kept ? kept.game : Model.create(State.diff);
    State.kept = kept ? kept.elapsed : 0;
    State.paused = !!kept && (away || kept.paused || document.hidden);
    if (!kept) forget();
    else if (!State.paused) startClock(kept.elapsed);
    build();
    return !!kept;
  }

  function boot() {
    State.method = storeGet('tools', METHOD) || '';
    Fx.mount({ layer, ring: $('ring'), grid: view.size, spot: view.spot });
    useMode('dig');
    saved.begin(open(saved.take()));
    paintMethod();
    wire();
    if (new URLSearchParams(location.search).get('qa') === '1') window.__mswCheck = check;
  }
  boot();
})();
