(() => {
  'use strict';
  const Model = window.MinesModel;
  const View = window.MinesView;
  const Fx = window.MinesFx;
  const Art = window.MinesArt;
  const { ROWS, COLS, HITS, build: lay } = window.DailyMinesMaker;
  const { timeText } = window.MentriaDaily;
  const { W } = window.DailyCard;
  const T = window.DAILY_SETUP.mines;
  const ZONES = { rows: 4, cols: 5 };
  const PACE = [7000, 18000];
  const coarse = window.matchMedia('(pointer: coarse)');
  const zoneOf = (i) => Math.floor(Math.floor(i / COLS) / 3) * ZONES.cols + Math.floor((i % COLS) / 2);
  const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), text);

  function mount(o) {
    const { root, daily } = o;
    const $ = (sel) => root.querySelector(sel);
    const stage = $('.dy-stage');
    const field = $('.ms-field');
    const board = $('.ms-board');
    const layer = $('.ms-fx');
    const zones = $('.dy-zones');
    const veil = $('.dy-veil');
    const State = { date: '', puzzle: null, game: null, begun: false, hits: [], spent: [], mark: 0, from: 0, kept: 0, timer: 0, paused: false, mode: 'dig', spot: 0, live: false, run: 0, film: false };
    let tiles = [];
    let edge = [];
    let bare = [];

    const running = () => State.live && State.begun && !State.game.over;
    const elapsed = () => (State.timer ? performance.now() - State.from : State.kept);
    const seconds = () => Math.floor(elapsed() / 1000);
    const elsOf = (list) => list.map((i) => tiles[i]);
    const near = (i) => Model.near(State.game, i);
    const isHit = (i) => State.hits.includes(i);

    function write(sel, text) {
      const el = $(sel);
      if (el.textContent !== text) el.textContent = text;
    }
    function say(text) { write('[data-live]', ''); write('[data-live]', text); }
    const paintTime = () => write('[data-time]', timeText(seconds()));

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
      const { cells, over } = State.game;
      const c = cells[i];
      if (isHit(i)) return 'scar';
      if (over === 'won' && c.mine) return 'lit';
      if (over === 'lost') {
        if (c.mine && c.open) return 'mine';
        if (!c.mine && c.mark === 'flag') return 'wrong';
      }
      return c.mark;
    }

    function stateText(i) {
      const c = State.game.cells[i];
      if (isHit(i)) return W.say('a11y_hit');
      if (c.open) return c.mine ? T.a11y_mine : c.n ? fill(T.a11y_count, { n: c.n }) : T.a11y_empty;
      if (!State.begun && i === State.puzzle.start) return W.say('a11y_start');
      return c.mark === 'flag' ? T.a11y_flagged : c.mark === 'q' ? T.a11y_question : T.a11y_hidden;
    }
    const labelOf = (i) => `${fill(T.a11y_pos, { r: Math.floor(i / COLS) + 1, c: i % COLS + 1 })}, ${stateText(i)}`;

    function paint(i, keep) {
      const el = tiles[i];
      const c = State.game.cells[i];
      el.classList.toggle('is-open', c.open || isHit(i));
      el.classList.toggle('is-flagged', c.mark === 'flag' && !isHit(i));
      el.classList.toggle('is-hit', isHit(i));
      if (c.open && !c.mine && c.n && !el.querySelector('.num')) {
        const num = document.createElement('b');
        num.className = 'num';
        num.style.color = `var(${Art.TONE[c.n]})`;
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
        const open = c.open || isHit(i);
        bare[i] = open;
        const on = !game.over && (open ? edge[i] && !dug : c.mark !== 'flag' && near(i).some((j) => game.cells[j].open));
        if (on === edge[i]) return;
        edge[i] = on;
        tiles[i].classList.toggle('is-edge', on);
        if (on) fresh.push(i);
        else if (!dug) gone.push(i);
      });
      return { fresh, gone };
    }

    const shutAround = (i) => near(i).filter((j) => !State.game.cells[j].open && State.game.cells[j].mark !== 'flag');

    const view = View.create({
      stage,
      board: field,
      ready: () => State.live && !State.film && !State.game.over && !State.paused && !o.covered(),
      portrait: () => false,
      room: () => o.room(stage),
      onFit(tile, down) { stage.style.setProperty('--need', `${Math.ceil(tile * down) + 4}px`); },
      onTurn: order,
      onZoom() { root.dataset.zoomed = view.zoomed() ? '1' : '0'; },
      lit(i) {
        const c = State.game.cells[i];
        if (!State.begun) return i === State.puzzle.start ? [tiles[i]] : [];
        if (isHit(i)) return [];
        if (!c.open) return [tiles[i]];
        return c.n ? elsOf(shutAround(i)) : [];
      },
      onTap: act,
      onHold(i) {
        if (!State.begun || State.game.cells[i].open || isHit(i)) return false;
        reach(i);
        return mark(i);
      },
      onMenu(i) {
        if (!State.begun || isHit(i)) return;
        reach(i);
        mark(i);
      }
    });

    function order() {
      board.replaceChildren(...Array.from({ length: ROWS }, (_, y) => {
        const line = document.createElement('div');
        line.className = 'ms-line';
        line.setAttribute('role', 'row');
        line.append(...tiles.slice(y * COLS, y * COLS + COLS));
        return line;
      }));
    }

    function build() {
      tiles = State.game.cells.map((c, i) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'tile';
        el.setAttribute('role', 'gridcell');
        el.tabIndex = -1;
        el.dataset.idx = i;
        el.innerHTML = '<i class="lid"></i>';
        return el;
      });
      edge = tiles.map(() => false);
      bare = tiles.map(() => false);
      zones.replaceChildren();
      view.setBoard(ROWS, COLS);
      tiles.forEach((el, i) => paint(i));
      edges();
      tiles[State.puzzle.start].classList.toggle('is-start', !State.begun);
      State.spot = State.puzzle.start;
      reach(State.puzzle.start);
      paintReads();
      paintTime();
    }

    function idle() {
      if (State.game.over) return '';
      if (!State.begun) return W.say('mines_start');
      return W.say(coarse.matches ? 'mines_play' : 'mines_play_mouse');
    }
    function paintReads() {
      write('[data-mines]', String(Model.minesLeft(State.game)));
      root.querySelectorAll('.dy-lives .ms-art').forEach((el, i) => el.classList.toggle('is-used', i < State.hits.length));
      $('.dy-lives').setAttribute('aria-label', W.say('hits_label', { n: State.hits.length, max: HITS }));
      root.dataset.phase = State.game.over ? 'done' : State.begun ? 'on' : 'ready';
      root.dataset.over = State.game.over ? '1' : '0';
      root.dataset.paused = State.paused ? '1' : '0';
      veil.hidden = !State.paused;
      write('[data-hint]', idle());
    }

    function reach(i, focus) {
      const old = tiles[State.spot];
      if (old) { old.tabIndex = -1; old.classList.remove('is-cursor'); }
      State.spot = i;
      tiles[i].tabIndex = 0;
      tiles[i].classList.add('is-cursor');
      if (focus) tiles[i].focus({ preventScroll: true });
    }

    const pack = () => State.game.cells.map((c) => (c.open ? 1 : c.mark === 'flag' ? 2 : c.mark === 'q' ? 3 : 0)).join('');
    function save() {
      if (running() && !State.film) daily.keep('minesweeper', State.date, { c: pack(), h: State.hits, t: Math.round(elapsed()), m: Math.round(State.mark), z: State.spent.map(Math.round) });
    }
    const sane = (p) => !!p && typeof p.c === 'string' && p.c.length === ROWS * COLS && Array.isArray(p.h) && p.h.every((i) => State.puzzle.mines.includes(i));
    function unpack(text) {
      [...text].forEach((v, i) => {
        const c = State.game.cells[i];
        c.open = v === '1';
        c.mark = v === '2' ? 'flag' : v === '3' ? 'q' : '';
      });
    }

    function note(i) {
      const t = elapsed();
      State.spent[zoneOf(i)] += t - State.mark;
      State.mark = t;
    }

    function reveal(opened, origin) {
      const { game } = State;
      opened.forEach((i) => paint(i, true));
      const delays = Fx.rippleDelays(opened, origin, game.cols, game.rows);
      const due = new Map(opened.map((i, k) => [i, delays[k]]));
      const end = Math.max(...delays) + Fx.DUR.digMax;
      const { fresh, gone } = edges();
      return {
        end,
        runs: [
          Fx.flood(elsOf(opened), delays),
          Fx.edges(elsOf(fresh), fresh.map((i) => Math.min(...near(i).filter((j) => due.has(j)).map((j) => due.get(j)), end) + 60), true),
          Fx.edges(elsOf(gone), gone.map(() => end), false, 300)
        ]
      };
    }

    function settle(result, origin) {
      const { end, runs } = reveal(result.opened, origin);
      paintReads();
      if (result.won) { finish(true, end, runs, origin); return; }
      say(stateText(origin));
      save();
    }

    function hit(i) {
      const { game } = State;
      State.hits.push(i);
      game.cells[i].mark = 'flag';
      paint(i, true);
      const { gone } = edges();
      if (navigator.vibrate) navigator.vibrate(40);
      const runs = [Fx.loss(layer, [tiles[i]], i, [0], 0), Fx.edges(elsOf(gone), gone.map(() => 60), false, 300)];
      if (State.hits.length >= HITS) { finish(false, 0, runs, i); return; }
      save();
      paintReads();
      const text = W.say(State.hits.length === 1 ? 'mines_hit' : 'mines_hit_last');
      write('[data-hint]', text);
      say(text);
    }

    function result(isWin) {
      const bad = new Set(State.hits.map(zoneOf));
      const seen = new Set(State.game.cells.map((c, i) => (c.open && !c.mine ? zoneOf(i) : -1)));
      const rows = Array.from({ length: ZONES.rows }, (_, r) => Array.from({ length: ZONES.cols }, (c, k) => {
        const z = r * ZONES.cols + k;
        if (bad.has(z)) return 'r';
        if (!isWin && !seen.has(z)) return 'k';
        return State.spent[z] <= PACE[0] ? 'g' : State.spent[z] <= PACE[1] ? 'y' : 'o';
      }).join(''));
      return { s: isWin ? 1 : 0, r: rows.join('/'), t: seconds(), m: State.hits.length };
    }

    async function finish(isWin, end, runs, origin) {
      const { game } = State;
      const run = ++State.run;
      stopClock();
      const made = result(isWin);
      if (isWin) game.cells.forEach((c) => { c.mark = c.mine ? 'flag' : ''; });
      else {
        game.over = 'lost';
        game.cells.forEach((c, i) => { if (c.mine && c.mark !== 'flag' && !isHit(i)) c.open = true; });
      }
      let kept = made;
      if (!State.film) {
        kept = daily.finish('minesweeper', State.date, made);
        if (kept) daily.seal('minesweeper', State.date, { c: pack(), h: State.hits });
      }
      const mines = game.cells.map((c, i) => i).filter((i) => !isHit(i) && (isWin ? game.cells[i].mine : game.cells[i].mine !== (game.cells[i].mark === 'flag')));
      const away = Fx.rippleDelays(mines, origin, COLS, ROWS);
      const sorted = mines.map((i, k) => [i, away[k]]).sort((a, b) => a[1] - b[1]).map(([i]) => i);
      sorted.forEach((i) => paint(i, true));
      const { gone } = edges();
      paintReads();
      say(W.say(isWin ? 'solved' : 'mines_out'));
      await view.fitNow(true);
      if (isWin) runs.push(Fx.win(elsOf(sorted), end));
      else runs.push(Fx.loss(layer, elsOf(sorted), -1, Fx.lossDelays(sorted, origin, COLS, ROWS).map((d) => d + 420), 0));
      runs.push(Fx.edges(elsOf(gone), gone.map(() => 60), false, 420));
      await Promise.all(runs);
      if (run !== State.run) return;
      if (!kept) { o.onLate(); return; }
      if (kept.r !== made.r) { o.onEnd('minesweeper', State.date, kept, null); return; }
      await tint(made.r.replaceAll('/', ''), origin);
      if (run === State.run) o.onEnd('minesweeper', State.date, kept, [...zones.children]);
    }

    async function tint(colours, origin) {
      const cells = [...colours].map((c, z) => {
        const el = document.createElement('i');
        el.className = `sq sq--${c} dy-zone`;
        el.style.cssText = `left:${(z % ZONES.cols) * 20}%;top:${Math.floor(z / ZONES.cols) * 25}%;width:20%;height:25%`;
        return el;
      });
      zones.replaceChildren(...cells);
      if (Fx.calm() || document.hidden) return;
      const at = zoneOf(origin);
      const far = (z) => Math.hypot(z % ZONES.cols - at % ZONES.cols, Math.floor(z / ZONES.cols) - Math.floor(at / ZONES.cols));
      await Promise.all(cells.map((el, z) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: far(z) * 70, easing: 'ease-out', fill: 'backwards' }).finished.catch(() => null)));
      await new Promise((res) => setTimeout(res, 420));
    }

    function begin() {
      State.begun = true;
      State.mark = 0;
      tiles[State.puzzle.start].classList.remove('is-start');
      startClock(0);
    }

    function dig(i) {
      const { game } = State;
      if (!State.begun) {
        if (i !== State.puzzle.start) { nudge(); return; }
        if (!State.film && o.stale(State.date)) return;
        begin();
      } else {
        if (game.cells[i].open || game.cells[i].mark === 'flag') return;
        note(i);
      }
      if (game.cells[i].mine) { hit(i); return; }
      const res = Model.dig(game, i);
      if (res.opened.length) settle(res, i);
    }

    function nudge() {
      if (!Fx.calm()) tiles[State.puzzle.start].animate([{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }], { duration: 420, easing: 'ease-in-out' });
      say(W.say('mines_start'));
    }

    function chord(i) {
      const { game } = State;
      const c = game.cells[i];
      if (!c.n) return;
      const num = tiles[i].querySelector('.num');
      const shut = shutAround(i);
      if (near(i).filter((j) => game.cells[j].mark === 'flag').length !== c.n) { Fx.chord(num, false, elsOf(shut)); return; }
      if (!shut.length) return;
      note(i);
      const bad = shut.find((j) => game.cells[j].mine);
      if (bad !== undefined) { hit(bad); return; }
      const res = Model.chord(game, i);
      if (!res.opened.length) return;
      settle(res, i);
      Fx.chord(num, true);
    }

    function mark(i) {
      const { game } = State;
      if (!running() || State.paused || game.cells[i].open || isHit(i)) return false;
      note(i);
      const to = Model.cycle(game, i);
      Fx.mark(tiles[i], to);
      paint(i);
      const { fresh, gone } = edges();
      Fx.edges(elsOf(fresh), fresh.map(() => 90), true);
      Fx.edges(elsOf(gone), gone.map(() => 60), false, 180);
      say(stateText(i));
      paintReads();
      save();
      return true;
    }

    const stillClosed = (i) => Fx.busy() && Number(getComputedStyle(tiles[i].querySelector('.lid')).opacity) > 0.5;

    function act(i) {
      const { game } = State;
      if (!State.live || game.over || State.paused || isHit(i)) return;
      reach(i);
      const { open } = game.cells[i];
      if (State.begun && State.mode === 'flag' && !open) { mark(i); return; }
      const early = open && stillClosed(i);
      Fx.cancelAll();
      if (early) return;
      if (open) chord(i);
      else dig(i);
    }

    function pause(on) {
      if (!running() || on === State.paused || State.film) return;
      const held = document.activeElement === document.body || root.contains(document.activeElement);
      State.paused = on;
      if (on) { Fx.cancelAll(); stopClock(); }
      else startClock(State.kept);
      save();
      paintReads();
      if (!held || o.covered()) return;
      if (on) $('[data-act="resume"]').focus({ preventScroll: true });
      else reach(State.spot, true);
    }

    function useMode(mode) {
      State.mode = mode;
      root.querySelectorAll('.dy-mode [data-mode]').forEach((b) => {
        const on = b.dataset.mode === mode;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on);
      });
    }
    const flipMode = () => useMode(State.mode === 'dig' ? 'flag' : 'dig');

    function open(puzzle, film) {
      Fx.cancelAll();
      State.run++;
      clearInterval(State.timer);
      Object.assign(State, { date: puzzle.date, puzzle, game: lay(puzzle), begun: false, hits: [], spent: new Array(ZONES.rows * ZONES.cols).fill(0), mark: 0, kept: 0, timer: 0, paused: false, live: true, film: !!film });
      const done = film ? null : daily.result('minesweeper', puzzle.date);
      const raw = film ? null : daily.play('minesweeper', puzzle.date);
      const kept = sane(raw) ? raw : null;
      if (done) {
        State.begun = true;
        State.kept = (done.t || 0) * 1000;
        if (kept && kept.f) { unpack(kept.c); State.hits = kept.h.slice(); }
        else State.game.cells.forEach((c) => { c.open = !c.mine; c.mark = c.mine ? 'flag' : ''; });
        State.game.over = done.s ? 'won' : 'lost';
      } else if (kept && !kept.f && kept.h.length < HITS) {
        unpack(kept.c);
        const z = Array.isArray(kept.z) && kept.z.length === State.spent.length ? kept.z.map((v) => (v > 0 ? v : 0)) : State.spent;
        Object.assign(State, { begun: true, hits: kept.h.slice(), spent: z, mark: kept.m > 0 ? kept.m : 0, kept: kept.t > 0 ? kept.t : 0, paused: true });
      }
      useMode('dig');
      build();
      if (done) o.onEnd('minesweeper', puzzle.date, done, null);
      else if (State.paused) $('[data-act="resume"]').focus({ preventScroll: true });
      else if (!coarse.matches && !film) reach(State.puzzle.start, true);
    }

    function close() {
      if (running() && !State.paused) { stopClock(); save(); }
      Fx.cancelAll();
      State.live = false;
      State.run++;
    }

    const STEPS = { left: -1, right: 1, up: -COLS, down: COLS };
    function step(way) {
      const by = STEPS[way];
      const to = State.spot + by;
      if (to < 0 || to >= tiles.length || (Math.abs(by) === 1 && Math.floor(to / COLS) !== Math.floor(State.spot / COLS))) return;
      reach(to, true);
      view.reveal(to);
    }
    function around() {
      if (!running() || State.paused || !State.game.cells[State.spot].open || stillClosed(State.spot)) return;
      Fx.cancelAll();
      chord(State.spot);
    }
    const active = () => State.live && !State.game.over;

    function key(e) {
      if (!active()) return false;
      const k = e.key.toLowerCase();
      if (k === 'p' && !e.repeat) { pause(!State.paused); return true; }
      if (k === 'escape' && State.paused) { pause(false); return true; }
      if (State.paused) return false;
      const way = { arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down' }[k];
      const free = board.contains(e.target) || e.target === document.body;
      if (way && free) { step(way); return true; }
      if (!board.contains(e.target)) return false;
      if (k === 'enter' || k === ' ') { if (!e.repeat) act(State.spot); return true; }
      if (e.repeat) return false;
      if (k === 'f') { mark(State.spot); return true; }
      if (k === 'c') { around(); return true; }
      return false;
    }
    function pad(name, way) {
      if (!active()) return false;
      if (State.paused) { if (['a', 'b', 'start'].includes(name)) pause(false); return true; }
      if (way) step(way);
      else if (name === 'a') act(State.spot);
      else if (name === 'b') mark(State.spot);
      else if (name === 'x') around();
      else if (name === 'y') flipMode();
      else if (name === 'start' && State.begun) pause(true);
      else return false;
      return true;
    }

    ['contextmenu', 'selectstart', 'dragstart'].forEach((type) => stage.addEventListener(type, (e) => e.preventDefault(), true));
    ['pointerdown', 'mousedown'].forEach((type) => veil.addEventListener(type, (e) => e.stopPropagation()));
    board.addEventListener('focusin', (e) => {
      const el = e.target.closest('.tile');
      if (el && Number(el.dataset.idx) !== State.spot) reach(Number(el.dataset.idx));
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.dataset.idx) return;
      if (b.dataset.mode) useMode(b.dataset.mode);
      else if (b.dataset.act === 'fit') view.fitNow(true);
      else if (b.dataset.act === 'pause') pause(true);
      else if (b.dataset.act === 'resume') pause(false);
    });

    let wait = 0;
    const relayout = () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(() => { if (State.live) view.layout(true); }); };
    new ResizeObserver(relayout).observe(stage);
    window.addEventListener('resize', relayout);
    Fx.mount({ layer, ring: $('.ms-ring'), grid: view.size, spot: view.spot });
    $('.dy-lives').innerHTML = Array.from({ length: HITS }, () => Art.svg('mine')).join('');

    async function film(puzzle) {
      const nap = (ms) => new Promise((r) => setTimeout(r, ms));
      open(puzzle, true);
      await nap(700);
      const steps = [];
      window.DailyMinesMaker.solve(lay(puzzle), puzzle.start, (i) => steps.push(i));
      for (const i of steps) {
        if (State.game.over) return;
        if (State.game.cells[i].open) continue;
        dig(i);
        await nap(170);
      }
    }

    function check() {
      const wrong = [];
      const busy = Fx.busy();
      const { tile } = view.size();
      const box = board.getBoundingClientRect();
      let off = 0;
      tiles.forEach((el, i) => {
        const c = State.game.cells[i];
        const r = el.getBoundingClientRect();
        off = Math.max(off, Math.abs(r.left - box.left - (i % COLS) * tile), Math.abs(r.top - box.top - Math.floor(i / COLS) * tile));
        const arts = [...el.querySelectorAll('.ms-box:not(.is-gone)')].map((b) => b.dataset.kind).join('+');
        if (el.classList.contains('is-open') !== (c.open || isHit(i))) wrong.push(`${i}: open is not ${c.open}`);
        if (arts !== kindOf(i)) wrong.push(`${i}: shows ${arts || 'nothing'}, not ${kindOf(i) || 'nothing'}`);
        const num = el.querySelector('.num');
        if ((num ? num.textContent : '') !== (c.open && !c.mine && c.n ? String(c.n) : '')) wrong.push(`${i}: number`);
        if (!busy && el.querySelector('.is-gone, .need')) wrong.push(`${i}: leftovers`);
      });
      if (off > 0.5) wrong.push(`tiles ${off.toFixed(2)}px off`);
      if (tiles.length !== ROWS * COLS) wrong.push('tile count');
      return { wrong, busy, tile, hits: State.hits.length, open: State.game.cells.filter((c) => c.open).length, paused: State.paused, over: State.game.over, begun: State.begun, seconds: seconds() };
    }

    return { open, close, pause, key, pad, save, film, check, begun: () => State.begun, over: () => !!State.game && !!State.game.over, board: () => field, clear: () => zones.replaceChildren(), state: State };
  }

  function thumb(puzzle) {
    const parts = [];
    for (let i = 0; i < ROWS * COLS; i++) {
      const on = i === puzzle.start;
      parts.push(`<rect x="${(i % COLS * 10 + 0.6).toFixed(1)}" y="${(Math.floor(i / COLS) * 10 + 0.6).toFixed(1)}" width="8.8" height="8.8" rx="1.3" fill="${on ? '#0f3a44' : '#0e171b'}" stroke="${on ? '#67e8f9' : 'rgba(34,211,238,0.27)'}" stroke-width="${on ? 0.7 : 0.35}"/>`);
    }
    return `<svg class="dy-thumb dy-thumb--mines" viewBox="0 0 ${COLS * 10} ${ROWS * 10}" aria-hidden="true" focusable="false"><rect width="${COLS * 10}" height="${ROWS * 10}" rx="1.6" fill="#060708"/>${parts.join('')}</svg>`;
  }

  window.DailyMines = { mount, thumb };
})();
