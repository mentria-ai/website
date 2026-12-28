(() => {
  'use strict';
  const T = window.PIVOTFALL_I18N;
  const { SIZE, MOUTH, Game, Fall, paceOf, encode, decode, progress, bestOf } = window.PivotModel;
  const { TONES, HUES, mini, css, cellsOf } = window.PivotArt;
  const { layout, Reader, Well, calm } = window.PivotView;
  const Fx = window.PivotFx;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const lang = root.lang || undefined;
  const query = new URLSearchParams(location.search);
  const filming = query.get('replay') === 'turn';
  const rate = filming ? 1 / Math.min(10, Math.max(1, Number(query.get('slow')) || 1)) : 1;
  const SCENE = {
    stack: [[5, 3, 10], [6, 0, 1], [1, 0, 4], [2, 1, -1], [3, 1, 0], [4, 0, 2], [0, 3, 5], [6, 2, 0], [2, 3, 4], [1, 0, 3], [0, 3, 6], [4, 1, 8], [5, 2, 3], [3, 2, 0], [2, 1, -1], [4, 2, 1], [1, 0, 4], [6, 2, 9]],
    lines: 2,
    score: 1240,
    queue: [2, 0, 6, 0, 1, 4, 3, 5],
    plays: ['right right right right right drop', 'spin right right drop', 'right right right right right drop', 'right drop']
  };

  const REPEAT = { wait: 155, each: 36 };
  const EARLY = 380;
  const GUARD = 700;
  const GRACE = { turn: 700, resume: 600 };
  const GAME = 'pivotfall_game';
  const BEST = 'pivotfall_best';
  const GUIDE = 'pivotfall_guide';
  const METHOD = 'pivotfall_last_method';

  const app = $('pf-app');
  const canvas = $('well');
  const help = $('pf-help');
  const cards = { idle: $('card-idle'), pause: $('card-pause'), over: $('card-over') };
  const well = new Well(canvas);
  const fall = new Fall();

  let game = new Game();
  let phase = 'idle';
  let paused = false;
  let turning = false;
  let stalled = false;
  let slamming = false;
  let run = 0;
  let grace = 0;
  let clock = 0;
  let last = 0;
  let raf = 0;
  let ended = 0;
  let best = 0;
  let sizes = null;
  let method = '';
  let asking = false;
  let covered = false;
  let manual = false;
  let newer = false;
  let origin = { pieces: 0, score: 0 };
  const waiting = [];
  const keys = { left: new Set(), right: new Set(), down: new Set(), way: 0, t: 0, stale: false };

  const fill = (text, n) => text.split('{n}').join(n);
  const num = (n) => n.toLocaleString(lang);
  const hueOf = (level) => HUES[(level - 1) % HUES.length];
  const running = () => phase === 'fall' || phase === 'busy';
  const soft = () => keys.down.size > 0 && !keys.stale;

  function say(text) {
    $('pf-live').textContent = '';
    $('pf-live').textContent = text;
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

  const saved = window.GameSave.open({
    key: GAME,
    get: () => storeGet('games', GAME),
    set: (data, opts) => storeSet('games', GAME, data, opts),
    remove: () => storeRemove('games', GAME),
    playing: () => !filming && !newer && running() && !game.spilled(),
    pack: () => encode(game),
    idle: ['piece'],
    progress,
    same: (raw) => raw.pieces >= origin.pieces && raw.score >= origin.score,
    ready: () => !asking,
    show: adopt,
    rest: (on, here) => { if (on || here) pause(on); }
  });
  const save = saved.keep;
  function forget() {
    if (!filming && !newer) saved.drop();
  }

  const shown = {};
  function put(id, text) {
    if (shown[id] === text) return false;
    shown[id] = text;
    $(id).textContent = text;
    return true;
  }

  function paintRing() {
    const n = game.interval;
    if (shown.ring !== n) {
      shown.ring = n;
      const each = 360 / n;
      const at = (deg) => { const a = (deg - 90) * Math.PI / 180; return `${(50 + 43 * Math.cos(a)).toFixed(2)} ${(50 + 43 * Math.sin(a)).toFixed(2)}`; };
      $('ring').innerHTML = Array.from({ length: n }, (_, i) => `<path d="M${at(i * each + 5.5)}A43 43 0 0 1 ${at((i + 1) * each - 5.5)}"/>`).join('');
    }
    [...$('ring').children].forEach((p, i) => p.classList.toggle('is-done', i < n - Math.max(0, game.left)));
  }

  function paintAhead() {
    const c = $('ahead');
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const full = Math.round(sizes.dial * ratio);
    if (c.width !== full) {
      c.width = full;
      c.height = full;
      c.style.width = `${sizes.dial}px`;
      c.style.height = `${sizes.dial}px`;
    }
    const g = c.getContext('2d');
    const k = full / 96;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, 96, 96);
    g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    g.lineWidth = 1.5;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(3.5, 6);
    g.lineTo(3.5, 92.5);
    g.lineTo(92.5, 92.5);
    g.lineTo(92.5, 6);
    g.stroke();
    game.ahead().slice(MOUTH).forEach((row, y) => row.forEach((c2, x) => {
      if (!c2) return;
      g.fillStyle = css(TONES[c2.kind], 0.8);
      g.fillRect(6 + x * 7 + 0.75, 6 + y * 7 + 0.75, 5.5, 5.5);
    }));
  }

  function paintSide() {
    if (!sizes) return;
    mini($('hold-art'), game.hold, sizes.keep, game.held);
    mini($('next-0'), game.queue[0], sizes.mini);
    mini($('next-1'), game.queue[1], sizes.later);
    mini($('next-2'), game.queue[2], sizes.later);
    $('btn-hold').classList.toggle('is-off', game.held);
    paintAhead();
  }

  function paintScore() {
    put('s-score', num(game.score));
    put('s-best', num(Math.max(best, game.score)));
  }

  function hud() {
    paintScore();
    put('s-lines', num(game.lines));
    if (put('s-level', String(game.level)) && !calm.matches && running()) {
      $('s-level').animate([{ opacity: 0, transform: 'translateY(55%)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.18, 0.75, 0.3, 1)' });
    }
    const left = Math.max(0, game.left);
    put('left', String(left));
    put('turn-name', turning ? T.turning : left === 1 ? T.to_turn_one : T.to_turn_many);
    paintRing();
    $('turn').style.setProperty('--hue', css(hueOf(game.level)));
    $('turn').classList.toggle('is-near', turning || (running() && left <= 3));
    paintSide();
  }

  function sign() {
    if (phase !== 'over' && !turning) well.hint(game.left <= 3 ? (4 - Math.max(1, game.left)) / 3 : 0);
  }

  function show(pace) {
    if (game.piece) well.setPiece(game.piece, game.depth(), pace || (soft() ? 40 : paceOf(game.level)));
  }

  function mark() {
    app.dataset.phase = paused ? 'paused' : running() ? 'play' : phase;
    $('btn-pause').disabled = !running();
    $('btn-pause').setAttribute('aria-pressed', paused);
  }

  function deal(name) {
    for (const [key, card] of Object.entries(cards)) card.hidden = key !== name;
  }

  function begin() {
    phase = 'fall';
    fall.begin(game.piece, grace);
    grace = 0;
    keys.stale = keys.down.size > 0;
    well.setRest(0);
    show();
  }

  function enter() {
    game.spawn();
    begin();
    hud();
    sign();
    save();
    const early = waiting.splice(0).filter((w) => clock - w.at < EARLY);
    for (const w of early.slice(-3)) if (phase === 'fall') act(w.name);
  }

  function moved(pace) {
    fall.touched(game.piece);
    well.setRest(fall.setting);
    show(pace);
    return true;
  }

  function act(name) {
    if (paused) return false;
    if (phase === 'busy') {
      if (name !== 'drop' && name !== 'down') waiting.push({ name, at: clock });
      return false;
    }
    if (phase !== 'fall') return false;
    if (name === 'left' || name === 'right') return game.shift(name === 'left' ? -1 : 1) && moved();
    if (name === 'spin' || name === 'back') return game.spin(name === 'spin' ? 1 : -1) && moved();
    if (name === 'down') {
      if (!game.sink()) return false;
      game.score += 1;
      fall.fell = 0;
      fall.wait = 0;
      paintScore();
      return moved(40);
    }
    if (name === 'hold') {
      if (!game.swap()) return false;
      begin();
      hud();
      save();
      return true;
    }
    if (name === 'drop') {
      slam();
      return true;
    }
    return false;
  }

  async function slam() {
    const mine = run;
    const rows = game.depth();
    phase = 'busy';
    slamming = true;
    game.piece = { ...game.piece, y: game.piece.y + rows };
    game.score += rows * 2;
    paintScore();
    await Fx.drop(well, game.piece, rows);
    if (mine === run) land(0.55 + Math.min(rows, 12) / 16);
  }

  function buzz(rows) {
    if (method !== 'touch' || calm.matches || !navigator.vibrate) return;
    try { navigator.vibrate(rows >= 4 ? 40 : 16); } catch (e) { return; }
  }

  const pointsText = (report) => `+${num(report.points)}${report.chain > 1 ? ` ×${report.chain}` : ''}`;

  async function land(force) {
    const mine = run;
    phase = 'busy';
    slamming = false;
    const { kind } = game.piece;
    const cells = game.lock();
    well.setPiece(null);
    well.setStack(game.grid);
    const report = game.clear();
    const lost = game.spilled();
    if (lost) keepBest();
    else save();
    Fx.lock(well, cells, kind, force, report ? report.rows : []);
    if (report) {
      waiting.splice(0, waiting.length, ...waiting.filter((w) => w.name !== 'drop'));
      hud();
      buzz(report.rows.length);
      if (report.rows.length > 1) say(fill(T.a11y_lines, report.rows.length));
      const middle = cells.reduce((a, c) => a + c.x, 0) / cells.length + 0.5;
      await Fx.clear(well, report, game.grid, middle, pointsText(report));
      if (mine !== run) return;
    }
    if (lost) finish();
    else proceed(mine);
  }

  async function proceed(mine) {
    while (game.due()) {
      await advance(mine);
      if (mine !== run) return;
    }
    enter();
  }

  async function advance(mine) {
    turning = true;
    hud();
    say(T.a11y_turning);
    await Fx.warn(well);
    if (mine !== run) return;
    const report = game.pivot();
    save();
    const hue = hueOf(game.level);
    await Fx.turn(well, report, hue);
    if (mine !== run) return;
    turning = false;
    grace = GRACE.turn;
    if (report.bonus) {
      hud();
      buzz(report.bonus.rows.length);
      await Fx.clear(well, report.bonus, game.grid, SIZE / 2, pointsText(report.bonus));
      if (mine !== run) return;
    }
    Fx.level(well, hue, fill(T.level_n, game.level));
    say(fill(T.level_n, game.level));
    hud();
  }

  let record = false;
  function readBest() {
    if (!filming) best = Math.max(best, bestOf(storeGet('games', BEST)));
  }
  function storeBest() {
    readBest();
    if (game.score <= best) return false;
    best = game.score;
    if (!filming) storeSet('games', BEST, best);
    return true;
  }
  function keepBest() {
    forget();
    record = storeBest();
  }

  async function finish() {
    const mine = run;
    phase = 'over';
    waiting.length = 0;
    letGo();
    mark();
    hud();
    await Fx.lights(well);
    if (mine !== run) return;
    ended = performance.now();
    $('o-score').textContent = num(game.score);
    $('o-best').textContent = num(best);
    $('o-best-name').textContent = record ? T.new_best : T.best;
    $('o-record').classList.toggle('is-new', record);
    $('o-lines').textContent = num(game.lines);
    $('o-turns').textContent = num(game.turned);
    deal('over');
    say(fill(T.a11y_over, num(game.score)));
    setTimeout(() => {
      if (mine === run && !blocked() && !helpOpen()) cards.over.querySelector('button').focus({ preventScroll: true });
    }, GUARD);
  }

  function reset(next) {
    run++;
    game = next;
    origin = { pieces: next.pieces, score: next.score };
    paused = false;
    turning = false;
    stalled = false;
    slamming = false;
    record = false;
    grace = 0;
    waiting.length = 0;
    well.reset(game.grid);
    well.look(hueOf(game.level));
  }

  function start() {
    if (running()) storeBest();
    else readBest();
    if (!filming && !newer) saved.claim();
    reset(phase === 'idle' ? game : new Game());
    deal('');
    phase = 'busy';
    canvas.focus({ preventScroll: true });
    if (app.dataset.mode !== 'desk' && !root.classList.contains('is-fullscreen-tool')) app.scrollIntoView({ block: 'start' });
    enter();
    mark();
    wake();
  }

  function pause(on) {
    if (!running() || paused === on) return;
    paused = on;
    mark();
    if (on) {
      letGo();
      reader.clear();
      save();
      cards.pause.querySelector('p').hidden = newer;
      deal('pause');
      say(T.a11y_paused);
      if (!blocked() && !helpOpen()) cards.pause.querySelector('.pf-btn--main').focus({ preventScroll: true });
      return;
    }
    deal('');
    canvas.focus({ preventScroll: true });
    say(T.a11y_resumed);
    if (phase === 'fall') fall.wait = Math.max(fall.wait, GRACE.resume);
    wake();
    if (!stalled) return;
    stalled = false;
    proceed(run);
  }

  async function restart() {
    if (asking) return;
    if (running() && game.score > 0 && window.mentriaConfirm) {
      pause(true);
      asking = true;
      let sure = false;
      try { sure = await window.mentriaConfirm(T.confirm_new, { danger: true, act: 'new_game' }); } catch (e) { sure = false; } finally { asking = false; }
      if (!sure) return;
    }
    start();
  }

  function press(name, by) {
    if (keys[name].has(by)) return;
    keys[name].add(by);
    if (name === 'down') {
      keys.stale = false;
      fall.wait = 0;
      if (phase === 'fall') fall.fell = Math.max(fall.fell, 40);
      return;
    }
    keys.way = name === 'left' ? -1 : 1;
    keys.t = 0;
    act(name);
  }
  function release(name, by) {
    if (!keys[name].delete(by)) return;
    if (name === 'down') {
      if (!keys.down.size) keys.stale = false;
      return;
    }
    const way = keys.left.size ? (keys.right.size ? keys.way : -1) : keys.right.size ? 1 : 0;
    if (way !== keys.way) keys.t = 0;
    keys.way = way;
  }
  function letGo() {
    for (const name of ['left', 'right', 'down']) keys[name].clear();
    keys.way = 0;
    keys.t = 0;
    keys.stale = false;
  }

  function padHolds(name) {
    const pads = window.MentriaGamepad ? window.MentriaGamepad.getPads() : [];
    const button = { left: 14, right: 15, down: 13 }[name];
    const axis = name === 'down' ? 1 : 0;
    const way = name === 'left' ? -1 : 1;
    return pads.some((p) => (p.buttons[button] && p.buttons[button].pressed) || (p.axes.length > axis && p.axes[axis] * way > 0.35));
  }

  function repeat(dt) {
    for (const name of ['left', 'right', 'down']) if (keys[name].has('pad') && !padHolds(name)) release(name, 'pad');
    if (!keys.way) return;
    keys.t += dt;
    if (phase !== 'fall') {
      keys.t = Math.min(keys.t, REPEAT.wait);
      return;
    }
    while (keys.t >= REPEAT.wait) {
      keys.t -= REPEAT.each;
      if (!act(keys.way < 0 ? 'left' : 'right')) {
        keys.t = Math.min(keys.t, REPEAT.wait - 1);
        break;
      }
    }
  }

  function step(dt) {
    clock += dt;
    repeat(dt);
    if (phase === 'fall') {
      const { rows, land: set } = fall.step(game, dt, soft());
      well.setRest(fall.setting);
      if (rows) {
        show();
        if (soft()) paintScore();
      }
      if (set) land(0);
    }
    well.frame(dt);
  }

  function tick(now) {
    raf = 0;
    if (paused || manual) return;
    const dt = Math.min(50, Math.max(0, now - last));
    last = now;
    step(dt * rate);
    if (running() || well.busy) raf = requestAnimationFrame(tick);
  }
  function wake() {
    if (raf || manual) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function touch(name) {
    if (name !== 'drop' || phase !== 'busy') return act(name);
    if (slamming && !paused) waiting.push({ name, at: clock });
    return false;
  }
  const reader = new Reader({
    step: () => well.cell || 24,
    act: touch,
    piece: () => (phase === 'fall' && !paused ? game.piece.id : 0)
  });

  function helpOpen() { try { return help.matches(':popover-open'); } catch (e) { return false; } }
  function blocked() {
    if (asking || covered || saved.away()) return true;
    const dialog = $('m-dialog');
    if (!dialog) return false;
    if (dialog.hasAttribute('data-open')) return true;
    try { return dialog.matches(':popover-open'); } catch (e) { return false; }
  }

  function paintMethod() {
    help.querySelectorAll('[data-input]').forEach((el) => el.classList.toggle('is-active', el.dataset.input.split(' ').includes(method === 'mouse' ? 'pointer' : method)));
  }
  function setMethod(name) {
    if (method === name) return;
    method = name;
    if (!filming) storeSet('tools', METHOD, name);
    paintMethod();
  }

  const guides = document.querySelectorAll('[data-guide]');
  function setGuide(on, quiet) {
    well.setGuide(on);
    for (const b of guides) {
      b.setAttribute('aria-pressed', on);
      b.lastElementChild.textContent = on ? T.on : T.off;
    }
    if (quiet) return;
    storeSet('tools', GUIDE, on);
    say(on ? T.a11y_guide_on : T.a11y_guide_off);
    if (!raf && !manual) well.frame(0);
  }

  const MOVES = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down' };
  const ACTS = { ArrowUp: 'spin', KeyX: 'spin', KeyW: 'spin', KeyZ: 'back', Space: 'drop', KeyC: 'hold', ShiftLeft: 'hold', ShiftRight: 'hold' };

  const nameOf = (e) => (/^[a-z]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.code);
  function inSight() {
    const box = canvas.getBoundingClientRect();
    return box.bottom > box.height * 0.35 && box.top < window.innerHeight * 0.65;
  }
  const tabbing = () => Boolean(window.MentriaUI && typeof window.MentriaUI.tabFocused === 'function' && window.MentriaUI.tabFocused());

  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || blocked() || helpOpen() || !inSight()) return;
    const code = nameOf(e);
    const at = e.target.closest ? e.target : document.body;
    if (at.closest('input, textarea, select, [contenteditable="true"]')) return;
    const enters = code === 'Space' || code === 'Enter' || code === 'NumpadEnter';
    const inCard = at.closest('.pf-card');
    if (enters && at.closest('button, a[href], summary') && (tabbing() || (inCard && (phase !== 'over' || at.closest('#btn-share'))))) return;
    if (phase === 'over' && (MOVES[code] || ACTS[code] || enters || code === 'KeyR') && (cards.over.hidden || performance.now() - ended < GUARD)) {
      e.preventDefault();
      return;
    }
    if ((enters || (phase === 'over' && code === 'KeyR')) && !running()) {
      e.preventDefault();
      setMethod('keyboard');
      if (!e.repeat) start();
      return;
    }
    if (!running()) return;
    if (code === 'KeyP' || code === 'Escape') {
      e.preventDefault();
      setMethod('keyboard');
      if (!e.repeat) pause(!paused);
      return;
    }
    if (code === 'KeyR') {
      if (!e.repeat) restart();
      return;
    }
    if (paused) {
      if (!enters) return;
      e.preventDefault();
      if (!e.repeat) pause(false);
      return;
    }
    if (code === 'KeyG') {
      if (!e.repeat) setGuide(!well.guide);
      return;
    }
    const move = MOVES[code];
    const name = ACTS[code];
    if (!move && !name) return;
    e.preventDefault();
    setMethod('keyboard');
    if (e.repeat) return;
    if (move) press(move, code);
    else act(name);
  }

  function onPadDirection(e) {
    const way = e.detail && e.detail.direction;
    if (!way || blocked()) return;
    setMethod('gamepad');
    if (e.detail.repeat || helpOpen() || paused || !running()) return;
    if (way === 'up') act('spin');
    else press(way, 'pad');
  }
  function onPadButton(e) {
    if (!e.detail || !e.detail.pressed || blocked()) return;
    setMethod('gamepad');
    const { name } = e.detail;
    const yes = name === 'a' || name === 'start';
    if (helpOpen()) { if (yes || name === 'b') help.hidePopover(); return; }
    if (!running()) {
      if (yes && (phase === 'idle' || (!cards.over.hidden && performance.now() - ended >= GUARD))) start();
      return;
    }
    if (name === 'start') { pause(!paused); return; }
    if (paused) { if (yes) pause(false); return; }
    const does = { a: 'spin', b: 'back', x: 'hold', lb: 'hold', rb: 'hold', y: 'drop' }[name];
    if (does) act(does);
  }

  function fit() {
    const mode = window.PIVOTFALL_MODE();
    app.dataset.mode = mode;
    const full = root.classList.contains('is-fullscreen-tool');
    const w = app.clientWidth;
    const h = mode === 'desk' && !full ? Math.min(760, Math.max(470, window.innerHeight - 150)) : app.clientHeight;
    app.style.setProperty('--air', '20px');
    if (w < 40 || h < 40) return;
    sizes = layout({ w, h, mode });
    const cell = well.fit(sizes.cell);
    const set = (name, value) => app.style.setProperty(name, `${value}px`);
    for (const name of ['band', 'acts', 'gap', 'reads', 'hint', 'side', 'dial']) if (sizes[name] !== undefined) set(`--${name}`, sizes[name]);
    set('--mouth', MOUTH * cell + 9);
    if (mode === 'desk' && full) set('--air', Math.max(12, (h - canvas.offsetHeight) / 2));
    app.dataset.hint = sizes.hint ? '1' : '0';
    app.dataset.snug = String(sizes.snug || 0);
    app.dataset.beside = sizes.beside ? '1' : '0';
    app.dataset.short = sizes.reads && sizes.reads < 40 ? '1' : '0';
    paintSide();
  }

  function onTap(e) {
    const b = e.target.closest('[data-do]');
    if (b) {
      if (b.dataset.do === 'resume') pause(false);
      else if (b.dataset.do === 'restart') restart();
      else start();
      return;
    }
    if (e.target.closest('#btn-pause')) pause(!paused);
    else if (e.target.closest('#btn-hold') && e.pointerType !== 'touch' && e.pointerType !== 'pen') {
      act('hold');
      if (running() && !paused && !tabbing()) canvas.focus({ preventScroll: true });
    }
  }

  function wire() {
    for (const type of ['contextmenu', 'selectstart', 'dragstart']) app.addEventListener(type, (e) => e.preventDefault(), true);
    app.addEventListener('pointerdown', (e) => {
      const mouse = e.pointerType === 'mouse';
      if (mouse && e.button) return;
      setMethod(mouse ? 'mouse' : 'touch');
      if (e.target.closest('#btn-hold')) {
        if (mouse) return;
        e.preventDefault();
        act('hold');
        return;
      }
      if (e.target.closest('button, a, .pf-card') || !running() || paused) return;
      e.preventDefault();
      if (mouse && !tabbing()) canvas.focus({ preventScroll: true });
      if (e.isTrusted) app.setPointerCapture(e.pointerId);
      reader.down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    });
    app.addEventListener('pointermove', (e) => {
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const p of list.length ? list : [e]) reader.move(e.pointerId, p.clientX, p.clientY, p.timeStamp);
    });
    app.addEventListener('pointerup', (e) => reader.up(e.pointerId, e.clientX, e.clientY, e.timeStamp));
    app.addEventListener('pointercancel', (e) => reader.cancel(e.pointerId));
    app.addEventListener('click', onTap);
    for (const b of guides) b.addEventListener('click', (e) => {
      if (e.detail) b.blur();
      setGuide(!well.guide);
    });
    window.ScoreShare.wire($('btn-share'), () => fill(T.share_text, num(game.score)));
    document.addEventListener('keydown', onKey);
    window.ResultKeys.watch({ card: cards.over, stage: app, main: () => cards.over.querySelector('.pf-btn--main'), busy: () => blocked() || helpOpen() });
    document.addEventListener('keyup', (e) => {
      for (const code of new Set([nameOf(e), e.code])) if (MOVES[code]) release(MOVES[code], code);
    });
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:direction', onPadDirection);
    window.addEventListener('mentria:gamepad:button', onPadButton);
    window.addEventListener('blur', letGo);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
    document.addEventListener('mentria:overlay', (e) => {
      covered = Boolean(e.detail && e.detail.open);
      if (covered) pause(true);
    });
    help.addEventListener('toggle', (e) => {
      paintMethod();
      if (e.newState === 'open') pause(true);
    });
    new IntersectionObserver((list) => {
      if (list[list.length - 1].intersectionRatio < 0.4) pause(true);
    }, { threshold: [0, 0.4, 0.8] }).observe(canvas);
    let wait = 0;
    const relayout = () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(fit); };
    new ResizeObserver(relayout).observe(app);
    window.addEventListener('resize', relayout);
    new MutationObserver(relayout).observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  function open(raw) {
    const kept = decode(raw);
    if (!kept) return false;
    reset(kept);
    phase = game.piece ? 'fall' : 'busy';
    stalled = !game.piece;
    paused = true;
    fall.begin(game.piece);
    show();
    sign();
    deal('pause');
    mark();
    hud();
    wake();
    well.frame(0);
    return true;
  }

  function idle() {
    deal('idle');
    hud();
    mark();
    well.frame(0);
  }
  function adopt(raw) {
    newer = Boolean(raw && raw.v > 1);
    if (newer && running()) return false;
    letGo();
    reader.clear();
    readBest();
    if (open(raw)) return true;
    forget();
    reset(new Game());
    phase = 'idle';
    idle();
    return false;
  }

  async function film() {
    const hold = (ms) => new Promise((done) => { setTimeout(done, ms / rate); });
    const until = async (test) => { while (!test()) await hold(30); };
    app.inert = true;
    app.dataset.replay = 'ready';
    const scene = new Game({ seed: 1 });
    for (const [kind, r, x] of SCENE.stack) {
      const p = { kind, r, x, y: 0, id: 0 };
      scene.piece = { ...p, y: scene.depth(p) };
      scene.lock();
    }
    Object.assign(scene, { lines: SCENE.lines, left: scene.left - SCENE.lines, score: SCENE.score, hold: 5, queue: SCENE.queue.slice() });
    reset(scene);
    deal('');
    hud();
    sign();
    well.frame(0);
    await hold(1100);
    app.dataset.replay = 'on';
    phase = 'busy';
    enter();
    mark();
    wake();
    for (const play of SCENE.plays) {
      await until(() => phase === 'fall');
      await hold(420);
      for (const name of play.split(' ')) {
        if (name === 'drop') await hold(240);
        act(name);
        await hold(125);
      }
    }
    await until(() => phase === 'fall' && !well.busy);
    await hold(1200);
    paused = true;
    app.dataset.replay = 'done';
  }

  function facts() {
    return { phase, paused, turning, busy: well.busy, score: game.score, lines: game.lines, level: game.level, left: game.left, turned: game.turned, pieces: game.pieces, hold: game.hold, held: game.held, queue: game.queue.slice(0, 3), piece: game.piece && { ...game.piece }, best, cell: well.cell, sizes, save: encode(game), method };
  }

  function check() {
    const wrong = [];
    const same = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) wrong.push(`${what}: ${JSON.stringify(a)} not ${JSON.stringify(b)}`); };
    if (!well.busy) {
      const plain = (list) => list.map((c) => `${c.x},${c.y},${c.kind},${c.links},${c.corners}`).sort();
      if (plain(well.cells).join(' ') !== plain(cellsOf(game.grid)).join(' ')) wrong.push('the blocks on screen differ from the game');
      if (well.painter) wrong.push('a painter was left on');
      same(well.pose, { a: 0, s: 1 }, 'pose');
      if (phase === 'fall') same([well.piece && well.piece.kind, well.piece && well.piece.x, well.piece && well.piece.y, well.piece && well.piece.r], [game.piece.kind, game.piece.x, game.piece.y, game.piece.r], 'piece');
      else if (well.piece) wrong.push('a piece was left on screen');
      if (phase === 'fall') same(well.ghost, game.depth(), 'landing guide');
    }
    same($('s-score').textContent, num(game.score), 'score');
    if (!turning) {
      same($('s-lines').textContent, num(game.lines), 'lines');
      same($('s-level').textContent, String(game.level), 'level');
      same($('left').textContent, String(Math.max(0, game.left)), 'countdown');
      same($('ring').children.length, game.interval, 'ring');
    }
    same($('btn-pause').disabled, !running(), 'pause button');
    if (!filming) same([cards.idle.hidden, cards.pause.hidden], [phase !== 'idle', !paused], 'cards');
    return { ok: !wrong.length, wrong, ...facts() };
  }

  function boot() {
    method = storeGet('tools', METHOD) || '';
    readBest();
    setGuide(!filming && storeGet('tools', GUIDE) === true, true);
    well.reset(game.grid);
    well.look(hueOf(1));
    fit();
    wire();
    paintMethod();
    if (filming) {
      idle();
      film();
    } else saved.begin(adopt(saved.take()));
    if (query.get('qa') !== '1') return;
    window.__pf = { check, facts, open, start, step, act, game: () => game, well, manual: (on) => { manual = on; if (!on) wake(); } };
  }
  boot();
})();
