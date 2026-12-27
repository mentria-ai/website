(() => {
  'use strict';
  const T = window.RINGBREAK_I18N;
  const here = document.currentScript ? document.currentScript.src : '';
  const { World, SIZE, smooth, pack, unpack, mark, untouched, progress, tickOn } = window.RingModel;
  const { Fx, calm } = window.RingFx;
  const { Painter, Slide } = window.RingView;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const params = new URLSearchParams(location.search);
  const filming = params.get('replay') === 'rally';
  const coarse = window.matchMedia('(pointer: coarse)');

  const GAME = 'ringbreak_game';
  const BEST = 'ringbreak_best';
  const DEAD = 0.2;
  const HEARD = ['arc', 'break', 'crack', 'take', 'lost', 'clear'];
  const CHOICES = { touch: ['slide', 'point'], landing: ['first', 'always', 'never'] };

  const app = $('rb-app');
  const stage = $('stage');
  const card = $('card');
  const veil = $('veil');
  const help = $('rb-help');

  const num = (n) => n.toLocaleString(root.lang || 'en');
  const fill = (text, n) => text.split('{n}').join(n);

  function read(ns, key) {
    if (window.MentriaStore) return window.MentriaStore.get(ns, key);
    try { return JSON.parse(localStorage.getItem(`mentria_${ns}_${key}`)); } catch (e) { return null; }
  }
  function write(ns, key, value, opts) {
    if (filming) return;
    try {
      if (window.MentriaStore) window.MentriaStore.set(ns, key, value, opts);
      else localStorage.setItem(`mentria_${ns}_${key}`, JSON.stringify(value));
    } catch (e) { return; }
  }
  function erase() {
    if (filming) return;
    try {
      if (window.MentriaStore) window.MentriaStore.remove('games', GAME);
      else localStorage.removeItem(`mentria_games_${GAME}`);
    } catch (e) { return; }
  }

  const chosen = (key) => { const v = read('tools', `ringbreak_${key}`); return CHOICES[key].includes(v) ? v : CHOICES[key][0]; };
  const kept = Number(read('games', BEST));

  const State = {
    paused: false, ramp: 1, seen: true, covered: false, asking: false,
    best: !filming && Number.isFinite(kept) && kept > 0 ? Math.floor(kept) : 0, fresh: false,
    method: read('tools', 'ringbreak_last_method') || (coarse.matches ? 'touch' : 'mouse'),
    touch: chosen('touch'), landing: chosen('landing'), sound: read('tools', 'ringbreak_sound') !== false,
    frame: 0, last: 0, held: false, pad: false, clicked: false, serves: 0, saved: null, origin: { level: 1, score: 0 }
  };

  const painter = new Painter($('arena'), { level: (n) => fill(T.level_n, n), number: num });
  const world = new World({ seed: (Date.now() % 100000) + 1, say });
  const fx = new Fx(world);
  const sound = window.RingSound.create({ on: State.sound });
  const saver = window.GameSave.open({
    key: GAME,
    get: () => read('games', GAME),
    set: (data, opts) => write('games', GAME, data, opts),
    remove: erase,
    playing: () => !filming && world.phase !== 'idle' && world.phase !== 'over' && !untouched(world),
    pack: () => pack(world, State.fresh),
    idle: ['fresh', 'a', 'arc', 'balls', 'wide'],
    progress,
    same: (raw) => raw.level >= State.origin.level && raw.score >= State.origin.score,
    ready: () => !State.asking,
    show: reopen,
    rest(on, here) {
      if (on) rest();
      else if (here) pause(false);
    }
  });
  const forget = saver.drop;
  const slide = new Slide({ turn: (rad) => world.turnBy(rad), tap: () => launch() });
  const finger = { id: null };
  const mouse = { x: null, y: null };
  const down = [];

  function put(id, text) {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text;
  }
  function announce(text) {
    $('rb-live').textContent = '';
    $('rb-live').textContent = text;
  }

  function hint() {
    const how = { touch: State.touch === 'point' ? T.hint_point : T.hint_slide, keyboard: T.hint_keys, gamepad: T.hint_pad }[State.method] || T.hint_mouse;
    const quiet = world.phase === 'over' || world.phase === 'play' || world.phase === 'clear';
    put('hint', quiet ? '' : State.serves === 2 ? T.hint_play : how);
    app.classList.toggle('is-quiet', quiet);
    app.dataset.phase = world.phase;
  }

  function save() {
    const game = pack(world, State.fresh);
    if (!game || untouched(world) || mark(game) === State.saved) return;
    State.saved = mark(game);
    saver.keep();
  }
  function keepBest() {
    if (State.fresh && State.best > (Number(read('games', BEST)) || 0)) write('games', BEST, State.best);
  }

  function say(kind, d) {
    fx.say(kind, d);
    painter.say(kind, d);
    if (HEARD.includes(kind)) sound.play(kind, d);
    if (kind === 'score') {
      put('s-score', num(d.score));
      if (d.score > State.best) {
        State.best = d.score;
        State.fresh = true;
      }
      put('s-best', num(State.best));
    } else if (kind === 'level') {
      put('s-level', String(d.level));
      painter.warm(world);
      painter.showLanding = tickOn(State.landing, d.level);
      if (d.level > 1) announce(fill(T.level_n, d.level));
    } else if (kind === 'lives') {
      $('s-lives').querySelectorAll('i').forEach((el, i) => el.classList.toggle('is-on', i < d.lives));
      put('n-lives', String(d.lives));
    } else if (kind === 'serve') {
      State.serves++;
      hint();
      save();
    } else if (kind === 'launch') hint();
    else if (kind === 'lost' && d.last && d.lives) announce(fill(T.a11y_lost, d.lives));
    else if (kind === 'clear') {
      keepBest();
      save();
      hint();
    } else if (kind === 'over') {
      keepBest();
      forget();
      hint();
    } else if (kind === 'ended') ended(d.score);
  }

  function ended(score) {
    put('card-score', num(score));
    put('card-best', num(State.best));
    put('card-best-name', State.fresh ? T.new_best : T.best);
    $('card-record').classList.toggle('is-new', State.fresh);
    card.hidden = false;
    settings(false);
    if (!blocked()) $('btn-again').focus({ preventScroll: true, focusVisible: State.method === 'keyboard' || State.method === 'gamepad' });
    announce(fill(T.a11y_over, num(score)));
  }

  function begin(from) {
    card.hidden = true;
    keepBest();
    slide.clear();
    finger.id = null;
    fx.clear();
    painter.reset();
    State.fresh = !!(from && from.fresh && from.score >= State.best);
    world.arc.half = world.wantHalf(from ? from.level : 1, 0);
    world.arc.owe = 0;
    State.serves = 0;
    if (from) world.resume(from); else world.begin(1, !filming);
    State.saved = from ? mark(pack(world, false)) : null;
    State.origin = from ? { level: from.level, score: from.score } : { level: 1, score: 0 };
    pause(world.phase === 'play', true);
    hint();
    wake();
  }

  function reopen(raw) {
    const game = unpack(raw);
    State.best = Math.max(State.best, Math.floor(Number(read('games', BEST)) || 0));
    put('s-best', num(State.best));
    begin(game);
    return !!game;
  }

  function launch() {
    if (!State.paused && !blocked()) world.launch();
  }

  function pause(on, quiet) {
    if (on === State.paused || (on && world.phase === 'over')) return;
    const held = document.activeElement === document.body || veil.contains(document.activeElement);
    State.paused = on;
    world.arc.dir = 0;
    world.arc.owe = 0;
    down.length = 0;
    slide.clear();
    finger.id = null;
    if (!on) State.ramp = world.phase === 'play' ? 0 : 1;
    veil.hidden = !on;
    $('btn-pause').setAttribute('aria-pressed', on);
    sound.rest(on);
    if (on) {
      save();
      if (held && !quiet && !blocked()) $('btn-resume').focus({ preventScroll: true, focusVisible: State.method === 'keyboard' || State.method === 'gamepad' });
    } else settings(false);
    if (!quiet) announce(on ? T.a11y_paused : T.a11y_resumed);
    wake();
  }
  const rest = () => { if (world.phase === 'play') pause(true, true); };

  async function restart() {
    if (State.asking) return;
    if (world.score && world.phase !== 'over' && window.mentriaConfirm) {
      pause(true, true);
      State.asking = true;
      let yes = false;
      try { yes = await window.mentriaConfirm(T.confirm_new, { danger: true, act: 'new_game' }); } catch (e) { yes = false; }
      State.asking = false;
      if (!yes) return;
    }
    anew();
  }
  function anew() {
    saver.claim();
    begin();
  }

  function blocked() {
    if (State.asking || State.covered || saver.away() || helpOpen()) return true;
    const dialog = $('m-dialog');
    if (!dialog) return false;
    if (dialog.hasAttribute('data-open')) return true;
    try { return dialog.matches(':popover-open'); } catch (e) { return false; }
  }
  function helpOpen() { try { return help.matches(':popover-open'); } catch (e) { return false; } }

  function use(method) {
    if (State.method === method) return;
    State.method = method;
    write('tools', 'ringbreak_last_method', method);
    paintMethod();
    hint();
  }
  function paintMethod() {
    const kind = State.method === 'mouse' ? 'pointer' : State.method;
    help.querySelectorAll('[data-input]').forEach((el) => el.classList.toggle('is-active', el.dataset.input === kind));
  }

  function settings(on) {
    app.classList.toggle('is-setting', on);
    $('btn-set').setAttribute('aria-expanded', on);
  }
  function choose(key, v) {
    if (!CHOICES[key].includes(v)) return;
    State[key] = v;
    write('tools', `ringbreak_${key}`, v);
    paintChoices();
    hint();
  }
  function paintChoices() {
    app.dataset.touch = State.touch;
    for (const key of Object.keys(CHOICES)) $(`set-${key}`).querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === State[key]));
    painter.showLanding = tickOn(State.landing, world.level);
    $('btn-sound').setAttribute('aria-pressed', State.sound);
  }
  function flipSound() {
    State.sound = !State.sound;
    write('tools', 'ringbreak_sound', State.sound);
    sound.set(State.sound);
    paintChoices();
  }

  function fit() {
    if (!painter.size(stage.clientWidth, stage.clientHeight, coarse.matches && !filming)) return false;
    app.style.setProperty('--cy', `${painter.cy}px`);
    app.classList.toggle('is-tight', painter.spare < 34);
    return true;
  }
  function size() {
    if (!fit()) return;
    painter.warm(world);
    painter.draw(world, fx, 0);
  }

  function run(dt) {
    world.advance(dt);
    fx.advance(dt);
  }

  function tick(now) {
    State.frame = 0;
    const dt = Math.min(Math.max(0, now - State.last), 50) / 1000;
    State.last = now;
    if (!State.paused) {
      readPad();
      State.ramp = Math.min(1, State.ramp + dt / 0.6);
      run(dt * smooth(State.ramp));
    }
    painter.draw(world, fx, State.paused ? 0 : dt);
    if (!State.paused && State.seen) wake();
  }
  function wake() {
    if (State.frame || State.held) return;
    State.last = performance.now();
    State.frame = requestAnimationFrame(tick);
  }

  function follow(e) {
    const box = stage.getBoundingClientRect();
    const x = e.clientX - box.left - painter.cx;
    const y = e.clientY - box.top - painter.cy;
    if (Math.hypot(x, y) < SIZE.hub * painter.scale) return;
    world.arc.owe = 0;
    world.arc.want = Math.atan2(y, x);
  }

  const onUi = (el) => !!(el && el.closest && el.closest('button, a, .rb-card, .rb-set, .rb-help'));

  function wireTouch() {
    app.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || onUi(e.target) || blocked()) return;
      if (app.classList.contains('is-setting')) {
        settings(false);
        return;
      }
      if (State.paused) return;
      use('touch');
      drop();
      try { app.setPointerCapture(e.pointerId); } catch (err) { finger.id = null; }
      if (State.touch === 'slide') slide.down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
      else if (finger.id === null) {
        finger.id = e.pointerId;
        follow(e);
      }
    });
    app.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') return;
      if (e.pointerId === finger.id) follow(e); else slide.move(e.pointerId, e.clientX, e.clientY);
    });
    app.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'touch') return;
      if (e.pointerId === finger.id) {
        finger.id = null;
        launch();
      } else slide.up(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    });
    app.addEventListener('pointercancel', (e) => {
      slide.drop(e.pointerId);
      if (e.pointerId === finger.id) finger.id = null;
    });
    ['contextmenu', 'selectstart', 'dragstart'].forEach((type) => app.addEventListener(type, (e) => e.preventDefault()));
  }

  function wireMouse() {
    stage.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button || onUi(e.target) || State.paused || blocked()) return;
      use('mouse');
      drop();
      follow(e);
      launch();
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || (e.clientX === mouse.x && e.clientY === mouse.y)) return;
      const first = mouse.x === null;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      if (first && !stage.contains(e.target)) return;
      if (State.paused || blocked() || world.phase === 'over' || (e.target.closest && e.target.closest('.rb-acts, .rb-set, .terminal-frame__titlebar'))) return;
      if (!down.length && !State.pad) follow(e);
      if (State.method === 'touch') use('mouse');
    });
  }

  function drop() {
    const el = document.activeElement;
    if (el && el !== document.body && el.blur) el.blur();
  }

  const WAY = { arrowleft: 1, arrowright: -1, a: 1, d: -1 };

  function wireKeys() {
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || blocked() || !State.seen) return;
      if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const key = e.key.toLowerCase();
      if (WAY[key]) {
        if (State.paused || world.phase === 'over') return;
        e.preventDefault();
        use('keyboard');
        if (!down.includes(key)) down.push(key);
        world.arc.dir = WAY[key];
      } else if (key === ' ' || key === 'enter') {
        if (onUi(e.target) || (key === 'enter' && e.target !== document.body)) return;
        e.preventDefault();
        if (e.repeat) return;
        use('keyboard');
        if (State.paused) pause(false); else launch();
      } else if (key === 'p') {
        if (e.repeat) return;
        use('keyboard');
        pause(!State.paused);
      } else if (key === 'escape' && (State.paused || world.phase === 'play')) {
        e.preventDefault();
        use('keyboard');
        pause(!State.paused);
      }
    });
    document.addEventListener('keyup', (e) => {
      const i = down.indexOf(e.key.toLowerCase());
      if (i < 0) return;
      down.splice(i, 1);
      world.arc.dir = down.length ? WAY[down[down.length - 1]] : 0;
    });
    window.addEventListener('blur', () => {
      down.length = 0;
      world.arc.dir = 0;
    });
  }

  function readPad() {
    const Pad = window.MentriaGamepad;
    if (!Pad) return;
    let x = 0;
    for (const pad of Pad.getPads()) {
      const on = (i) => (pad.buttons[i] && pad.buttons[i].pressed ? 1 : 0);
      const push = on(15) - on(14) || (Math.abs(pad.axes[0] || 0) > DEAD ? pad.axes[0] : 0);
      if (Math.abs(push) > Math.abs(x)) x = push;
    }
    if (x && !blocked()) {
      State.pad = true;
      use('gamepad');
      world.arc.dir = -x;
    } else if (State.pad) {
      State.pad = false;
      world.arc.dir = down.length ? WAY[down[down.length - 1]] : 0;
    }
  }

  function wirePad() {
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (!e.detail || !e.detail.pressed) return;
      const { name } = e.detail;
      const yes = name === 'a' || name === 'start';
      if (helpOpen()) {
        if (yes || name === 'b') help.hidePopover();
        return;
      }
      if (blocked() || !(yes || name === 'b')) return;
      use('gamepad');
      sound.unlock();
      if (!card.hidden) {
        if (yes) anew();
      } else if (State.paused) pause(false);
      else if (name === 'a') launch();
      else if (name === 'start') pause(true);
    });
  }

  function wireButtons() {
    window.ScoreShare.wire($('btn-share'), () => fill(T.share_text, num(world.score)));
    app.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (e.detail && b.closest('.rb-acts')) b.blur();
      if (b.id === 'btn-pause') pause(!State.paused);
      else if (b.id === 'btn-resume') pause(false);
      else if (b.id === 'btn-restart') restart();
      else if (b.id === 'btn-again') anew();
      else if (b.id === 'btn-sound') flipSound();
      else if (b.id === 'btn-set') {
        const on = !app.classList.contains('is-setting');
        if (on) rest();
        settings(on);
      } else if (b.dataset.v) choose(b.closest('.rb-seg').id.slice(4), b.dataset.v);
    });
  }

  function wireAway() {
    ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'].forEach((type) => window.addEventListener(type, () => sound.unlock(), { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        keepBest();
        save();
        rest();
        sound.rest(true);
      } else sound.rest(State.paused);
    });
    window.addEventListener('pagehide', () => {
      keepBest();
      save();
    });
    document.addEventListener('mentria:overlay', (e) => {
      State.covered = !!(e.detail && e.detail.open);
      if (State.covered) rest();
    });
    const bar = document.querySelector('.terminal-frame__titlebar');
    if (bar) bar.addEventListener('click', (e) => { State.clicked = e.detail > 0; });
    help.addEventListener('toggle', () => {
      if (helpOpen()) rest();
      else if (State.clicked) drop();
    });
    new IntersectionObserver((list) => {
      const seen = list[list.length - 1].intersectionRatio > 0.35;
      if (seen === State.seen) return;
      State.seen = seen;
      if (!seen) rest();
      else if (!State.paused) wake();
    }, { threshold: [0, 0.35, 0.7] }).observe(stage);
    new ResizeObserver(size).observe(stage);
    window.addEventListener('resize', size);
    coarse.addEventListener('change', size);
  }

  function load(src) {
    return new Promise((ok, no) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = ok;
      el.onerror = no;
      document.head.append(el);
    });
  }

  async function film() {
    app.inert = true;
    app.dataset.replay = '1';
    await load(here.replace('ringbreak-app', 'ringbreak-rally'));
    const { LEVELS, STEP, Pilot } = window.RingRally;
    const rate = 1 / Math.min(10, Math.max(1, Number(params.get('slow')) || 1));
    const pilot = new Pilot();
    let last = performance.now();
    let owed = 0;
    let after = 0;
    world.levels = LEVELS;
    State.landing = 'never';
    begin();
    State.held = true;
    cancelAnimationFrame(State.frame);
    const frame = (now) => {
      const dt = Math.min(Math.max(0, now - last), 50) / 1000 * rate;
      last = now;
      for (owed += dt; owed >= STEP; owed -= STEP) {
        if (world.phase === 'clear' && world.t > 1.7) after += STEP;
        else {
          pilot.steer(world, STEP);
          world.advance(STEP);
        }
        fx.advance(STEP);
      }
      painter.draw(world, fx, dt);
      if (after > 1) app.dataset.replay = 'done'; else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function boot() {
    put('s-best', num(State.best));
    paintChoices();
    paintMethod();
    fit();
    if (filming) {
      new ResizeObserver(size).observe(stage);
      film();
    } else {
      wireTouch();
      wireMouse();
      wireKeys();
      wirePad();
      wireButtons();
      wireAway();
      window.ResultKeys.watch({ card, stage, main: () => $('btn-again'), busy: blocked });
      saver.begin(reopen(saver.take()));
    }
    if (document.fonts && document.fonts.load) document.fonts.load('600 20px "JetBrains Mono"').catch(() => null);
    if (params.get('qa') === '1') {
      window.__rb = {
        world, fx, painter, sound, slide, State, calm, begin, pause,
        hold(on) {
          State.held = on;
          if (on) { cancelAnimationFrame(State.frame); State.frame = 0; } else wake();
        },
        step(seconds) {
          for (let i = Math.round(seconds * 120); i > 0; i--) { run(1 / 120); painter.draw(world, fx, 1 / 120); }
        }
      };
    }
  }
  boot();
})();
