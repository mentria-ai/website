(() => {
  'use strict';
  const Model = window.SudokuModel;
  const Fx = window.SudokuFx;
  const { Board } = window.SudokuView;
  const { timeText, wording } = window.MentriaDaily;
  const { W } = window.DailyCard;
  const T = window.DAILY_SETUP.sudoku;
  const S = wording(T, window.DAILY_SETUP.lang);
  const { HINTS, ALL } = Model;
  const HOLD = 420;
  const DEEP = 60;
  const coarse = window.matchMedia('(pointer: coarse)');

  function mount(o) {
    const { root, daily } = o;
    const $ = (sel) => root.querySelector(sel);
    const stage = $('.dy-stage');
    const zones = $('.dy-zones');
    const board = new Board($('.ds-board'));
    const pad = $('.sk-pad');
    const keys = [...pad.children];
    const veil = $('.dy-veil');
    const State = { date: '', puzzle: null, level: '', lost: 0, hints: HINTS, bad: new Set(), helped: new Set(), undo: [], mode: 'number', begun: false, over: false, paused: false, live: false, from: 0, kept: 0, timer: 0, run: 0, padOpen: false, padAt: 0 };
    const zoneOf = (i) => Model.boxOf(i);

    const elapsed = () => (State.timer ? performance.now() - State.from : State.kept);
    const seconds = () => Math.floor(elapsed() / 1000);
    function write(sel, text) {
      const el = $(sel);
      if (el.textContent !== text) el.textContent = text;
    }
    function tell(text) { write('[data-live]', ''); write('[data-live]', text); }
    const paintTime = () => write('[data-time]', timeText(seconds()));

    let sayTimer = 0;
    function rest() {
      clearTimeout(sayTimer);
      sayTimer = 0;
      const { method } = root.dataset;
      write('[data-say]', State.over ? '' : method === 'gamepad' ? T.idle_pad : coarse.matches ? T.idle_touch : method === 'keyboard' ? T.idle_keys : T.idle_mouse);
    }
    function say(text) {
      clearTimeout(sayTimer);
      write('[data-say]', text);
      tell(text);
      sayTimer = setTimeout(rest, 3600);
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
    const running = () => State.live && State.begun && !State.over;
    const ready = () => State.live && !State.over && !State.paused && !o.covered();

    function begin() {
      if (State.begun) return true;
      if (o.stale(State.date)) return false;
      State.begun = true;
      startClock(0);
      save();
      return true;
    }

    const list = (g, on) => ALL.filter((i) => on(i));
    function pack(more) {
      const g = board.state;
      return { v: g.val.join(''), n: g.note, i: list(g, (i) => g.hint[i]), l: State.lost, x: State.hints, b: [...State.bad], h: [...State.helped], ...more };
    }
    function save() {
      if (running()) daily.keep('sudoku', State.date, pack({ t: Math.round(elapsed()), k: State.mode === 'note' ? 1 : 0 }));
    }
    function sane(p) {
      const { puzzle } = State.puzzle;
      return !!p && typeof p.v === 'string' && /^\d{81}$/.test(p.v) && puzzle.every((v, i) => !v || Number(p.v[i]) === v) && Array.isArray(p.n) && p.n.length === 81 && p.n.every((m) => Number.isInteger(m) && m >= 0 && m < 1024) && Array.isArray(p.i) && Array.isArray(p.b) && Array.isArray(p.h);
    }
    function unpack(p) {
      const g = board.state;
      const { solution } = State.puzzle;
      g.val = [...p.v].map(Number);
      g.note = p.n.map((m, i) => (g.val[i] ? 0 : m));
      p.i.forEach((i) => { if (g.val[i] === solution[i] && !g.given[i]) g.hint[i] = true; });
      const boxes = (a) => new Set(a.filter((z) => Number.isInteger(z) && z >= 0 && z < 9));
      Object.assign(State, { lost: p.l > 0 ? Math.floor(p.l) : 0, hints: Number.isInteger(p.x) ? Math.min(HINTS, Math.max(0, p.x)) : 0, bad: boxes(p.b), helped: boxes(p.h) });
    }

    function light(b, on) {
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    }
    function paint() {
      root.dataset.over = State.over ? '1' : '0';
      root.dataset.paused = State.paused ? '1' : '0';
      root.dataset.phase = State.over ? 'done' : State.begun ? 'on' : 'ready';
      veil.hidden = !State.paused;
      board.host.inert = State.paused;
      write('[data-level]', State.level);
      write('[data-lost]', String(State.lost));
      $('[data-lost]').classList.toggle('is-many', State.lost > 0);
      write('[data-hints]', S.say('hint', { n: State.hints }));
      write('[data-hints-text]', State.hints ? S.count('hint_label', State.hints) : T.hint_label_none);
      $('[data-act="hint"]').disabled = !State.hints || State.over || State.paused;
      $('[data-act="undo"]').disabled = !State.undo.length || State.over || State.paused;
      const hold = $('.sk-acts [data-act="pause"]');
      hold.disabled = !State.begun || State.over;
      hold.setAttribute('aria-pressed', State.paused);
      root.querySelectorAll('.sk-mode button').forEach((b) => light(b, b.dataset.mode === State.mode));
      pad.classList.toggle('is-note', State.mode === 'note');
      const counts = Model.counts(board.state);
      const same = board.sel >= 0 ? board.state.val[board.sel] : 0;
      keys.forEach((key, k) => {
        const d = Number(key.dataset.d);
        key.classList.toggle('is-padsel', State.padOpen && k === State.padAt);
        if (!d) return;
        const left = Math.max(0, 9 - counts[d]);
        key.querySelector('small').textContent = left || '';
        key.lastElementChild.textContent = left ? S.count('pad_key_aria', left, { n: d, left }) : S.say('pad_key_done', { n: d });
        key.classList.toggle('is-done', !left);
        key.classList.toggle('is-same', d === same);
      });
    }
    function labelOf(i) {
      const g = board.state;
      const spot = S.say('a11y_pos', { r: Model.rowOf(i) + 1, c: Model.colOf(i) + 1 });
      const v = g.val[i];
      if (v) return [spot, v, g.given[i] ? T.a11y_given : g.hint[i] ? T.a11y_hint : '', board.marks.wrong[i] ? T.a11y_wrong : ''].filter(Boolean).join(', ');
      const notes = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => g.note[i] & (1 << d));
      return `${spot}, ${notes.length ? S.say('a11y_notes', { list: notes.join(' ') }) : T.a11y_empty}`;
    }
    function names() {
      const tab = board.sel >= 0 ? board.sel : 40;
      board.cells.forEach(({ el }, i) => {
        const label = labelOf(i);
        if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
        el.setAttribute('aria-selected', i === board.sel);
        el.tabIndex = i === tab ? 0 : -1;
      });
    }
    function settle() {
      names();
      paint();
      save();
    }

    const focusSel = () => board.cells[board.sel >= 0 ? board.sel : 40].el.focus({ preventScroll: true });
    function pick(i, focus) {
      if (!ready() || !begin()) return;
      if (i !== board.sel) {
        board.select(i);
        names();
        paint();
      }
      if (focus) focusSel();
    }
    function step(way) {
      if (!ready()) return;
      const [r, c] = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[way];
      const at = board.sel;
      pick(at < 0 ? 40 : ((Model.rowOf(at) + r + 9) % 9) * 9 + (Model.colOf(at) + c + 9) % 9, true);
    }

    function remember() {
      State.undo.push({ g: Model.copy(board.state), sel: board.sel });
      if (State.undo.length > DEEP) State.undo.shift();
    }

    function press(d, asNote) {
      if (!ready()) return;
      const i = board.sel;
      if (i < 0) { say(T.say_pick); return; }
      if (!begin()) return;
      const g = board.state;
      if (g.given[i] || g.hint[i]) { say(g.hint[i] ? T.say_locked : T.say_given); return; }
      if (d && (asNote || State.mode === 'note')) {
        if (g.val[i]) { say(T.say_erase_first); return; }
        remember();
        board.act((s) => { s.note[i] ^= 1 << d; });
        tell(S.say(g.note[i] & (1 << d) ? 'a11y_note_on' : 'a11y_note_off', { n: d }));
        settle();
        return;
      }
      if (g.val[i] === d && (d || !g.note[i])) return;
      remember();
      board.act((s) => Model.put(s, i, d));
      if (!d) tell(T.a11y_erased);
      else if (board.marks.wrong[i]) {
        board.warn(i);
        State.lost++;
        State.bad.add(zoneOf(i));
        say(State.lost === 1 ? T.say_wrong_one : S.say('say_wrong_many', { n: State.lost }));
      } else if (Model.solved(g)) win(i);
      else good(i, d);
      settle();
    }
    function good(i, d, wait) {
      const units = Model.finished(board.state, i, 'live');
      if (units.length) board.ripple(i, units, wait);
      if (!d) return;
      rest();
      tell([S.say('a11y_placed', { n: d }), ...units.map((u) => T[`a11y_${u.kind}_done`])].join(' '));
    }

    async function win(i) {
      const run = ++State.run;
      stopClock();
      State.over = true;
      State.padOpen = false;
      rest();
      const rows = Array.from({ length: 3 }, (_, r) => Array.from({ length: 3 }, (c, k) => (State.bad.has(r * 3 + k) ? 'r' : State.helped.has(r * 3 + k) ? 'y' : 'g')).join(''));
      const made = { s: 1, r: rows.join('/'), t: seconds(), m: State.lost, x: HINTS - State.hints };
      const kept = daily.finish('sudoku', State.date, made);
      if (kept) daily.seal('sudoku', State.date, pack());
      tell(S.say('a11y_win', { time: timeText(made.t) }));
      board.ripple(i, Model.unitsOf[i]);
      await board.solve(i, 520).done;
      if (run !== State.run) return;
      if (!kept) { o.onLate(); return; }
      if (kept.r !== made.r) { o.onEnd('sudoku', State.date, kept, null); return; }
      await tint(made.r.replaceAll('/', ''), i);
      if (run === State.run) o.onEnd('sudoku', State.date, kept, [...zones.children]);
    }

    async function tint(colours, origin) {
      const cells = [...colours].map((c, z) => {
        const el = document.createElement('i');
        el.className = `sq sq--${c} dy-zone`;
        el.style.cssText = `left:${(z % 3) * 100 / 3}%;top:${Math.floor(z / 3) * 100 / 3}%;width:${100 / 3}%;height:${100 / 3}%`;
        return el;
      });
      zones.replaceChildren(...cells);
      if (Fx.calm.matches || document.hidden) return;
      const at = zoneOf(origin);
      const far = (z) => Math.hypot(z % 3 - at % 3, Math.floor(z / 3) - Math.floor(at / 3));
      await Promise.all(cells.map((el, z) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: far(z) * 90, easing: 'ease-out', fill: 'backwards' }).finished.catch(() => null)));
      await Fx.wait(420);
    }

    function undo() {
      if (!ready()) return;
      const was = State.undo.pop();
      if (!was) { say(T.say_no_undo); return; }
      board.sel = was.sel;
      board.act((g) => { Object.assign(g, { val: was.g.val, note: was.g.note, hint: was.g.hint, flag: was.g.flag }); }, { quiet: true });
      board.moveRing(was.sel);
      rest();
      tell(T.a11y_undo);
      settle();
    }

    function hint() {
      if (!ready()) return;
      if (!State.hints) { say(T.say_no_hints); return; }
      const i = Model.hintSpot(board.state, board.sel);
      if (i < 0 || !begin()) return;
      board.select(i);
      remember();
      State.hints--;
      State.helped.add(zoneOf(i));
      board.act((s) => {
        Model.put(s, i, s.sol[i]);
        s.hint[i] = true;
      }, { hint: i });
      if (Model.solved(board.state)) win(i);
      else {
        good(i, 0, 640);
        say(State.hints ? S.count('say_hint', State.hints) : T.say_hint_last);
      }
      settle();
    }

    function pause(on) {
      if (!running() || on === State.paused) return;
      const held = document.activeElement === document.body || root.contains(document.activeElement);
      if (on) {
        stopClock();
        board.stop();
        State.padOpen = false;
      }
      State.paused = on;
      paint();
      if (!on) {
        startClock(State.kept);
        board.deal();
      }
      save();
      if (!held || o.covered()) return;
      if (on) $('[data-act="resume"]').focus({ preventScroll: true });
      else focusSel();
    }

    function useMode(mode) {
      if (State.over || State.paused) return;
      State.mode = mode;
      settle();
    }
    const flipMode = () => useMode(State.mode === 'note' ? 'number' : 'note');

    function openPad(on) {
      if (on && !ready()) return;
      if (on && board.sel < 0) pick(40, true);
      State.padOpen = on;
      paint();
      tell(on ? T.a11y_pad_open : T.a11y_pad_closed);
    }
    function movePad(way) {
      const cols = getComputedStyle(pad).gridTemplateColumns.split(' ').length;
      State.padAt = Model.padStep(State.padAt, way, cols);
      paint();
      tell(keys[State.padAt].lastElementChild.textContent);
    }

    const active = () => State.live && !State.over;
    function key(e) {
      if (!active()) return false;
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        if (State.padOpen) openPad(false);
        else if (State.paused) pause(false);
        else return false;
        return true;
      }
      const way = { arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down' }[k];
      if (way) {
        if (State.paused) return false;
        if (State.padOpen) movePad(way);
        else step(way);
        return true;
      }
      if (e.repeat) return false;
      const code = e.shiftKey ? null : /^Digit(\d)$/.exec(e.code || '');
      const digit = /^\d$/.test(k) ? k : code && code[1];
      const run = digit ? () => press(Number(digit)) : { backspace: () => press(0), delete: () => press(0), n: flipMode, h: hint, u: undo, p: () => pause(!State.paused) }[k];
      if (!run) return false;
      run();
      return true;
    }
    function padKey(name, way) {
      if (!active()) return false;
      if (State.paused) { if (['a', 'b', 'start'].includes(name)) pause(false); return true; }
      if (way) {
        if (State.padOpen) movePad(way);
        else step(way);
      } else if (name === 'start' && State.begun) pause(true);
      else if (name === 'a') { if (State.padOpen) press(Number(keys[State.padAt].dataset.d)); else openPad(true); }
      else if (name === 'b') { if (State.padOpen) openPad(false); else press(0); }
      else if (name === 'x') flipMode();
      else if (name === 'y') hint();
      else if (name === 'lb') undo();
      else return false;
      return true;
    }

    function open(puzzle) {
      board.stop();
      State.run++;
      clearInterval(State.timer);
      zones.replaceChildren();
      Object.assign(State, { date: puzzle.date, puzzle, level: T[`diff_${puzzle.level}`], lost: 0, hints: HINTS, bad: new Set(), helped: new Set(), undo: [], mode: 'number', begun: false, over: false, paused: false, live: true, kept: 0, timer: 0, padOpen: false });
      board.load(Model.create(puzzle));
      const done = daily.result('sudoku', puzzle.date);
      const raw = daily.play('sudoku', puzzle.date);
      const kept = sane(raw) ? raw : null;
      if (done) {
        Object.assign(State, { begun: true, over: true, kept: (done.t || 0) * 1000, lost: done.m || 0, hints: HINTS - (done.x || 0) });
        if (kept && kept.f) unpack(kept);
        else board.state.val = puzzle.solution.slice();
        ALL.forEach((i) => board.lit.add(i));
      } else if (kept && !kept.f && kept.v !== puzzle.solution.join('')) {
        unpack(kept);
        Object.assign(State, { begun: true, paused: true, kept: kept.t > 0 ? kept.t : 0, mode: kept.k ? 'note' : 'number' });
      }
      board.sync();
      names();
      paint();
      paintTime();
      rest();
      fit();
      if (done) { o.onEnd('sudoku', puzzle.date, done, null); return; }
      if (State.paused) $('[data-act="resume"]').focus({ preventScroll: true });
      else {
        board.deal();
        if (!coarse.matches) board.cells[40].el.focus({ preventScroll: true });
      }
    }
    function close() {
      if (running() && !State.paused) { stopClock(); save(); }
      board.stop();
      clearTimeout(sayTimer);
      State.live = false;
      State.run++;
    }

    function fit() {
      const s = o.room(stage);
      if (s.w < 50) return;
      board.size(Math.floor(Fx.clamp((Math.min(s.w, s.h) - 12) / 9, 24, 64)));
    }

    let timer = 0;
    let held = false;
    const lift = () => { clearTimeout(timer); timer = 0; };
    pad.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.sk-key');
      held = false;
      lift();
      if (!b || e.button || b.dataset.d === '0') return;
      timer = setTimeout(() => {
        held = true;
        press(Number(b.dataset.d), true);
        if (navigator.vibrate) navigator.vibrate(12);
      }, HOLD);
    });
    ['pointerup', 'pointerleave'].forEach((type) => pad.addEventListener(type, lift));
    pad.addEventListener('pointercancel', () => { lift(); held = false; });
    ['contextmenu', 'selectstart', 'dragstart'].forEach((type) => root.addEventListener(type, (e) => e.preventDefault()));
    board.grid.addEventListener('click', (e) => {
      const el = e.target.closest('.c');
      if (el) pick(Number(el.dataset.i), true);
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.d) {
        if (held) { held = false; return; }
        press(Number(b.dataset.d));
      } else if (b.dataset.mode) useMode(b.dataset.mode);
      else if (b.dataset.act === 'undo') undo();
      else if (b.dataset.act === 'hint') hint();
      else if (b.dataset.act === 'pause') pause(!State.paused);
      else if (b.dataset.act === 'resume') pause(false);
    });
    new ResizeObserver(() => { if (State.live) fit(); }).observe(stage);
    window.addEventListener('resize', () => { if (State.live) fit(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && State.live) board.stop(); });
    window.SudokuArt.ready.then(() => { if (State.live) board.warm(); });

    function check() {
      const wrong = [];
      const g = board.state;
      const busy = board.busy();
      const home = board.grid.getBoundingClientRect();
      let off = 0;
      board.cells.forEach((cell, i) => {
        const r = cell.el.getBoundingClientRect();
        off = Math.max(off, Math.abs(r.left - home.left - Model.colOf(i) * board.s), Math.abs(r.top - home.top - Model.rowOf(i) * board.s));
        if (cell.n.textContent !== (g.val[i] ? String(g.val[i]) : '')) wrong.push(`${i}: shows ${cell.n.textContent}`);
        const notes = [...cell.el.querySelectorAll('.p i')].reduce((m, el, k) => (el.classList.contains('on') ? m | (1 << (k + 1)) : m), 0);
        if (notes !== (g.val[i] ? 0 : g.note[i])) wrong.push(`${i}: notes`);
        if (cell.el.getAttribute('aria-label') !== labelOf(i)) wrong.push(`${i}: label`);
        if (g.given[i] && g.val[i] !== State.puzzle.puzzle[i]) wrong.push(`${i}: given changed`);
      });
      if (off > 0.5) wrong.push(`cells ${off}px off`);
      if (!busy && getComputedStyle(board.canvas).display !== 'none') wrong.push('canvas left on');
      return { wrong, busy, begun: State.begun, over: State.over, paused: State.paused, lost: State.lost, hints: State.hints, size: board.s, sel: board.sel, seconds: seconds(), val: g.val.join(''), notes: g.note.slice() };
    }

    return { open, close, pause, key, pad: padKey, save, check, begun: () => State.begun, over: () => State.over, board: () => board.host, clear: () => zones.replaceChildren(), state: State, grid: board };
  }

  function thumb(puzzle, done) {
    const parts = [];
    for (let k = 0; k <= 9; k++) {
      const bold = k % 3 === 0;
      parts.push(`<path d="M${k * 10 + 1} 1V91M1 ${k * 10 + 1}H91" stroke="${bold ? 'rgba(103,232,249,0.55)' : 'rgba(255,255,255,0.1)'}" stroke-width="${bold ? 0.7 : 0.4}" fill="none"/>`);
    }
    const values = done ? puzzle.solution : puzzle.puzzle;
    values.forEach((d, i) => { if (d) parts.push(`<text x="${i % 9 * 10 + 6}" y="${Math.floor(i / 9) * 10 + 8.4}" text-anchor="middle" font-size="6.6" fill="${done ? 'var(--accent)' : '#e2e8f0'}">${d}</text>`); });
    return `<svg class="dy-thumb dy-thumb--sudoku" viewBox="0 0 92 92" font-family="JetBrains Mono, monospace" aria-hidden="true" focusable="false"><rect width="92" height="92" rx="2" fill="#060708"/>${parts.join('')}</svg>`;
  }

  window.DailySudoku = { mount, thumb };
})();
