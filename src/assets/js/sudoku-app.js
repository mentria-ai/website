(() => {
  'use strict';
  const T = window.SUDOKU_I18N;
  const Maker = window.SudokuMaker;
  const Model = window.SudokuModel;
  const Fx = window.SudokuFx;
  const { Board, Marks } = window.SudokuView;
  const { LIMIT, HINTS } = Model;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const params = new URLSearchParams(location.search);
  const filming = params.get('replay') === 'solve';
  const coarse = window.matchMedia('(pointer: coarse)');
  const slim = window.matchMedia('(max-width: 800px), (max-width: 1100px) and (orientation: portrait)');
  const low = window.matchMedia('(max-height: 500px) and (pointer: coarse) and (min-width: 560px)');
  const HOLD = 420;
  const DEEP = 60;

  const app = $('sk-app');
  const card = $('card');
  const help = $('sudoku-help');
  const pad = $('pad');
  const keys = [...pad.children];
  const frame = app.parentElement;
  const board = new Board($('board'));
  const pips = new Marks($('pips'), LIMIT);

  const S = {
    level: 'medium', show: 'live', mode: 'number', lost: 0, hints: HINTS, free: false, carried: false, undo: [],
    spent: 0, from: 0, running: false, started: false, over: null, paused: false, waiting: true,
    epoch: 0, method: '', padOpen: false, padAt: 0, result: null
  };
  let asking = false;
  let covered = false;
  let shade = false;

  const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), text);

  const rules = new Intl.PluralRules(root.lang || 'en');
  const plural = (key, n, values) => fill(n && rules.select(n) === 'one' ? T[`${key}_one`] : T[key], values);

  function storeGet(ns, key) {
    if (window.MentriaStore) return window.MentriaStore.get(ns, key);
    try { return JSON.parse(localStorage.getItem(`mentria_${key}`)); } catch (e) { return null; }
  }
  function storeSet(ns, key, value, opts) {
    if (filming) return;
    if (window.MentriaStore) { window.MentriaStore.set(ns, key, value, opts); return; }
    try { localStorage.setItem(`mentria_${key}`, JSON.stringify(value)); } catch (e) { return; }
  }
  function storeRemove(ns, key) {
    if (filming) return;
    if (window.MentriaStore) { window.MentriaStore.remove(ns, key); return; }
    try { localStorage.removeItem(`mentria_${key}`); } catch (e) { return; }
  }
  const lsGet = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const lsRemove = (key) => { try { localStorage.removeItem(key); } catch (e) { return; } };

  function best(level) {
    const kept = !!window.MentriaStore;
    return Model.bestRead(kept ? (k) => storeGet('games', k) : null, lsGet, lsRemove, kept ? (k, v) => storeSet('games', k, v) : null, level);
  }
  function savedGame(raw) {
    const kept = Model.decodeSave(raw);
    if (kept) return kept;
    try { return Model.decodeSave(JSON.parse(lsGet('mentria_sudoku_v1'))); } catch (e) { return null; } finally { if (window.MentriaStore) lsRemove('mentria_sudoku_v1'); }
  }

  const elapsed = () => S.spent + (S.running ? (performance.now() - S.from) / 1000 : 0);
  const saved = window.GameSave.open({
    key: 'sudoku',
    get: () => storeGet('games', 'sudoku'),
    set: (data, opts) => storeSet('games', 'sudoku', data, opts),
    remove: () => storeRemove('games', 'sudoku'),
    playing: () => !S.waiting && S.over !== 'won',
    pack: () => Model.encodeSave({ g: board.state, level: S.level, show: S.show, lost: S.lost, hints: S.hints, seconds: elapsed(), mode: S.mode, paused: S.paused, free: S.free, undo: S.undo }),
    idle: ['elapsed', 'paused', 'notesMode', 'errMode'],
    clock(raw) {
      S.spent = Math.max(elapsed(), Number(raw.elapsed) || 0);
      S.from = performance.now();
      paintTime();
    },
    progress: Model.progress,
    same: (raw) => String(raw.solution) === String(board.state.sol),
    ready: () => !asking,
    show: reopen,
    rest: (on, here) => { if (on || here) setPaused(on); }
  });
  const save = saved.keep;

  function write(id, text) {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text;
  }
  function tell(text) {
    $('sk-live').textContent = '';
    $('sk-live').textContent = text;
  }
  let sayTimer = 0;
  function idle() {
    if (S.over || filming) return '';
    if (S.method === 'controller') return T.idle_pad;
    if (coarse.matches) return T.idle_touch;
    return S.method === 'keyboard' ? T.idle_keys : T.idle_mouse;
  }
  function rest() {
    clearTimeout(sayTimer);
    sayTimer = 0;
    write('say', idle());
  }
  function say(text) {
    clearTimeout(sayTimer);
    write('say', text);
    tell(text);
    sayTimer = setTimeout(rest, 3600);
  }

  function go() {
    if (S.running || S.over || S.paused || S.waiting) return;
    S.started = true;
    S.running = true;
    S.from = performance.now();
    $('btn-pause').disabled = false;
  }
  function hold() {
    if (!S.running) return;
    S.spent = elapsed();
    S.running = false;
  }
  const paintTime = () => write('time', Model.fmtTime(elapsed()));

  function light(b, on) {
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on);
  }
  function paint() {
    const live = S.show === 'live';
    const over = !!S.over;
    app.dataset.over = over ? '1' : '0';
    app.dataset.paused = S.paused ? '1' : '0';
    app.dataset.level = S.level;
    document.querySelectorAll('#level-tabs button').forEach((b) => light(b, b.dataset.level === S.level));
    document.querySelectorAll('#mode button').forEach((b) => light(b, b.dataset.mode === S.mode));
    document.querySelectorAll('#show-seg button').forEach((b) => light(b, b.dataset.show === S.show));
    const record = filming ? null : best(S.level);
    write('best', record === null ? '–' : Model.fmtTime(record));
    paintTime();
    const marked = live && !S.free;
    $('pips').hidden = !marked;
    const lost = marked ? fill(T.mistakes_of, { n: S.lost, max: LIMIT }) : String(S.lost);
    $('miss-count').classList.toggle('is-many', live && S.lost > 0);
    write('miss-count', live ? lost : '–');
    write('miss-text', live ? lost : T.mistakes_off);
    write('hint-name', fill(T.hint, { n: S.hints }));
    write('hint-left', S.hints ? plural('hint_label', S.hints, { n: S.hints }) : T.hint_label_none);
    $('btn-hint').disabled = !S.hints || over || S.paused;
    $('btn-undo').disabled = !S.undo.length || over || S.paused;
    $('btn-check').hidden = S.show !== 'check';
    $('btn-check').disabled = over || S.paused;
    const pause = $('btn-pause');
    pause.disabled = !S.started || over;
    pause.setAttribute('aria-pressed', S.paused);
    $('veil').hidden = !S.paused;
    board.host.inert = S.paused;
    pad.classList.toggle('is-note', S.mode === 'note');
    const counts = Model.counts(board.state);
    const same = board.sel >= 0 ? board.state.val[board.sel] : 0;
    keys.forEach((key, k) => {
      const d = Number(key.dataset.d);
      key.classList.toggle('is-padsel', S.padOpen && k === S.padAt);
      if (!d) return;
      const left = Math.max(0, 9 - counts[d]);
      key.querySelector('small').textContent = left || '';
      key.lastElementChild.textContent = left ? plural('pad_key_aria', left, { n: d, left }) : fill(T.pad_key_done, { n: d });
      key.classList.toggle('is-done', !left);
      key.classList.toggle('is-same', d === same);
    });
  }
  function labelOf(i) {
    const g = board.state;
    const at = fill(T.a11y_pos, { r: Model.rowOf(i) + 1, c: Model.colOf(i) + 1 });
    const v = g.val[i];
    if (v) return [at, v, g.given[i] ? T.a11y_given : g.hint[i] ? T.a11y_hint : '', board.marks.wrong[i] ? T.a11y_wrong : ''].filter(Boolean).join(', ');
    const notes = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => g.note[i] & (1 << d));
    return `${at}, ${notes.length ? fill(T.a11y_notes, { list: notes.join(' ') }) : T.a11y_empty}`;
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

  function blocked() {
    if (asking || covered || saved.away()) return true;
    const dialog = $('m-dialog');
    if (!dialog) return false;
    if (dialog.hasAttribute('data-open')) return true;
    try { return dialog.matches(':popover-open'); } catch (e) { return false; }
  }
  function helpOpen() { try { return help.matches(':popover-open'); } catch (e) { return false; } }
  function openHelp() { if (help.showPopover && !helpOpen()) help.showPopover(); }
  const playing = () => !S.over && !S.paused && !S.waiting && card.hidden;

  function focusSel() {
    const cell = board.cells[board.sel >= 0 ? board.sel : 40];
    cell.el.focus({ preventScroll: true });
  }
  function pick(i, focus) {
    if (!playing()) return;
    go();
    if (i !== board.sel) {
      board.select(i);
      names();
      paint();
    }
    if (focus) focusSel();
  }
  function step(way) {
    if (!playing()) return;
    const [r, c] = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[way];
    const from = board.sel;
    pick(from < 0 ? 40 : ((Model.rowOf(from) + r + 9) % 9) * 9 + (Model.colOf(from) + c + 9) % 9, true);
  }

  function remember() {
    S.undo.push({ g: Model.copy(board.state), sel: board.sel });
    if (S.undo.length > DEEP) S.undo.shift();
  }

  function press(d, asNote) {
    if (!playing()) return;
    const i = board.sel;
    if (i < 0) { say(T.say_pick); return; }
    go();
    const g = board.state;
    if (g.given[i] || g.hint[i]) { say(g.hint[i] ? T.say_locked : T.say_given); return; }
    if (d && (asNote || S.mode === 'note')) {
      if (g.val[i]) { say(T.say_erase_first); return; }
      remember();
      board.act((s) => { s.note[i] ^= 1 << d; });
      tell(fill(g.note[i] & (1 << d) ? T.a11y_note_on : T.a11y_note_off, { n: d }));
      settle();
      return;
    }
    if (g.val[i] === d && (d || !g.note[i])) return;
    remember();
    board.act((s) => Model.put(s, i, d));
    if (!d) tell(T.a11y_erased);
    else if (board.marks.wrong[i]) miss(i);
    else if (Model.solved(g)) win(i);
    else good(i, d);
    settle();
  }

  function good(i, d, wait) {
    const units = Model.finished(board.state, i, S.show);
    if (units.length) board.ripple(i, units, wait);
    if (Model.full(board.state)) { say(T.say_full); return; }
    if (!d) return;
    rest();
    tell([fill(T.a11y_placed, { n: d }), ...units.map((u) => T[`a11y_${u.kind}_done`])].join(' '));
  }
  function miss(i) {
    board.warn(i);
    S.lost++;
    if (S.free) { say(fill(T.say_wrong_many, { n: S.lost })); return; }
    const track = pips.lose();
    if (S.lost < LIMIT) say(S.lost === 1 ? T.say_wrong_one : T.say_wrong_two);
    else lose(track);
  }

  function finish(how) {
    hold();
    S.over = how;
    closePad(true);
    rest();
  }
  async function win(i) {
    finish('won');
    const seconds = Math.floor(S.spent);
    const record = filming ? null : best(S.level);
    const fresh = !filming && !S.free && !S.carried && (record === null || seconds < record);
    if (fresh) storeSet('games', Model.bestKey(S.level), seconds);
    saved.drop(true);
    S.result = { seconds, record: fresh ? seconds : record, fresh };
    const { epoch } = S;
    board.ripple(i, Model.unitsOf[i]);
    const track = board.solve(i, 520);
    tell(fill(T.a11y_win, { time: Model.fmtTime(seconds) }));
    await track.done;
    if (epoch !== S.epoch) return;
    showCard();
    window.MentriaUI.goodMoment('sudoku', card);
  }
  async function lose(track) {
    finish('lost');
    const { epoch } = S;
    tell(T.a11y_over);
    await track.done;
    await Fx.wait(180);
    if (epoch === S.epoch && S.over === 'lost') showCard();
  }
  function keepGoing() {
    S.free = true;
    S.over = null;
    hideCard();
    go();
    settle();
    rest();
    focusSel();
  }

  function cardFacts() {
    const { seconds, record, fresh } = S.result;
    const lost = S.show === 'live' || S.lost ? S.lost : '–';
    const time = Model.fmtTime(seconds);
    const used = [[T.mistakes, lost], [T.hints_used, HINTS - S.hints]];
    if (fresh) return [[T.new_best, time, 'is-new'], ...used];
    if (S.free || S.carried || record === null) return [[T.time, time], ...used];
    return [[T.time, time], [T.best, Model.fmtTime(record)], used[0]];
  }
  function showCard() {
    const won = S.over === 'won';
    card.className = `sk-card ${won ? 'is-win' : 'is-lost'}`;
    write('card-title', won ? T.won_title : T.lost_title);
    $('card-facts').hidden = !won;
    $('card-facts').replaceChildren(...(won ? cardFacts() : []).map(([name, value, cls]) => {
      const row = document.createElement('div');
      row.className = cls || '';
      row.append(Object.assign(document.createElement('dt'), { textContent: name }), Object.assign(document.createElement('dd'), { textContent: value }));
      return row;
    }));
    const text = !won ? T.lost_text : S.free ? T.free_note : S.carried ? T.carried_note : '';
    $('card-text').hidden = !text;
    write('card-text', text);
    $('card-go').hidden = won;
    $('card-new').classList.toggle('sk-btn--main', won);
    after(false);
    card.hidden = false;
    Fx.rise(card);
    card.scrollIntoView({ block: 'nearest' });
    if (!blocked() && !helpOpen() && !filming) $(won ? 'card-new' : 'card-go').focus({ preventScroll: true });
  }
  function hideCard() {
    card.hidden = true;
    after(false);
  }
  function after(on) {
    app.classList.toggle('has-after', on);
    $('after').hidden = !on;
    $('after-go').hidden = S.over !== 'lost';
    $('after-new').classList.toggle('sk-btn--main', S.over === 'won');
  }
  function seeBoard() {
    card.hidden = true;
    after(true);
    $('after-result').focus({ preventScroll: true });
  }
  const choices = () => (card.hidden ? ['after-result', 'after-new', 'after-go'] : S.over === 'lost' ? ['card-new', 'card-go', 'card-see'] : ['card-see', 'card-new']).map($).filter((b) => !b.hidden);
  function cycle(by) {
    const list = choices();
    const at = list.indexOf(document.activeElement);
    list[at < 0 ? 0 : (at + by + list.length) % list.length].focus({ preventScroll: true });
  }

  const crew = Maker.hire();
  const shelf = new Map();
  const order = (level) => crew.make({ level, seed: `${Date.now()} ${Math.random()}` });
  function take(level) {
    const next = shelf.get(level) || order(level);
    shelf.delete(level);
    return next;
  }
  function stock() {
    for (const level of [S.level, ...Model.LEVELS]) if (!shelf.has(level)) shelf.set(level, order(level));
  }

  function begin(made) {
    Object.assign(S, { lost: 0, hints: HINTS, free: false, carried: false, undo: [], spent: 0, running: false, started: false, over: null, paused: false, waiting: false, padOpen: false, result: null });
    app.classList.remove('is-busy');
    hideCard();
    pips.set(0);
    board.load(Model.create(made));
    board.deal();
    rest();
    settle();
  }
  async function start(level) {
    const epoch = ++S.epoch;
    const held = [board.host, card, $('veil'), $('after')].some((el) => el.contains(document.activeElement));
    hold();
    S.waiting = true;
    S.level = level;
    if (storeGet('games', 'sudoku_diff') !== level) storeSet('games', 'sudoku_diff', level);
    const slow = setTimeout(() => app.classList.add('is-busy'), 150);
    const made = await take(level);
    clearTimeout(slow);
    if (epoch !== S.epoch) return;
    begin(made);
    if (held) focusSel();
    tell(fill(T.a11y_new, { level: T[`diff_${level}`] }));
    setTimeout(stock, 1200);
  }

  function busy() {
    const g = board.state;
    return !S.over && !S.waiting && (S.lost > 0 || S.hints < HINTS || g.val.some((v, i) => v !== g.puzzle[i]) || g.note.some(Boolean));
  }
  async function sure() {
    if (!busy() || !window.mentriaConfirm) return true;
    if (asking) return false;
    const ran = S.running;
    asking = true;
    hold();
    let yes = false;
    try { yes = !!(await window.mentriaConfirm(T.confirm_new, { danger: true, act: 'new_game' })); } catch (e) { yes = false; } finally { asking = false; }
    if (!yes && ran) go();
    return yes;
  }
  async function ask(level) { if (await sure()) start(level); }

  function setPaused(on) {
    if (S.over || !S.started || S.waiting || on === S.paused) return;
    const held = document.activeElement === document.body || [board.host, $('veil'), pad].some((el) => el.contains(document.activeElement));
    if (on) {
      hold();
      board.stop();
      closePad(true);
    }
    S.paused = on;
    paint();
    if (!on) {
      go();
      board.deal();
    }
    if (held && !blocked()) {
      if (on) $('btn-resume').focus({ preventScroll: true });
      else focusSel();
    }
    tell(on ? T.a11y_paused : T.a11y_resumed);
    save();
  }

  function undo() {
    if (!playing()) return;
    const was = S.undo.pop();
    if (!was) { say(T.say_no_undo); return; }
    go();
    board.sel = was.sel;
    board.act((g) => { Object.assign(g, { val: was.g.val, note: was.g.note, hint: was.g.hint, flag: was.g.flag }); }, { quiet: true });
    board.moveRing(was.sel);
    rest();
    tell(T.a11y_undo);
    settle();
  }

  function hint() {
    if (!playing()) return;
    if (!S.hints) { say(T.say_no_hints); return; }
    const g = board.state;
    const i = Model.hintSpot(g, board.sel);
    if (i < 0) return;
    go();
    board.select(i);
    remember();
    S.hints--;
    board.act((s) => {
      Model.put(s, i, s.sol[i]);
      s.hint[i] = true;
    }, { hint: i });
    if (Model.solved(g)) win(i);
    else {
      good(i, 0, 640);
      if (!Model.full(g)) say(S.hints ? plural('say_hint', S.hints, { n: S.hints }) : T.say_hint_last);
    }
    settle();
  }

  function check() {
    if (!playing() || S.show !== 'check') return;
    const g = board.state;
    g.flag = g.val.map((v, i) => !!v && !g.given[i] && !g.hint[i] && v !== g.sol[i]);
    board.sync();
    const bad = Model.ALL.filter((i) => g.flag[i]);
    bad.forEach((i) => board.warn(i, 60));
    say(!bad.length ? T.say_check_none : bad.length === 1 ? T.say_check_one : fill(T.say_check_many, { n: bad.length }));
    settle();
  }

  function useShow(show) {
    S.show = show;
    board.show = show;
    if (show !== 'check') board.state.flag.fill(false);
    board.sync();
    storeSet('games', 'sudoku_err_mode', show);
    settle();
  }
  function useMode(mode) {
    if (S.over || S.paused) return;
    S.mode = mode;
    settle();
  }
  const flipMode = () => useMode(S.mode === 'note' ? 'number' : 'note');

  function openPad() {
    if (!playing()) return;
    if (board.sel < 0) pick(40, true);
    S.padOpen = true;
    paint();
    tell(T.a11y_pad_open);
  }
  function closePad(quiet) {
    if (!S.padOpen) return;
    S.padOpen = false;
    paint();
    if (!quiet) tell(T.a11y_pad_closed);
  }
  function movePad(way) {
    const cols = getComputedStyle(pad).gridTemplateColumns.split(' ').length;
    S.padAt = Model.padStep(S.padAt, way, cols);
    paint();
    tell(keys[S.padAt].lastElementChild.textContent);
  }

  function paintMethod() {
    const kind = { touch: 'touch', mouse: 'pointer', keyboard: 'keyboard', controller: 'gamepad' }[S.method] || '';
    help.querySelectorAll('[data-input]').forEach((el) => el.classList.toggle('is-active', el.dataset.input.split(' ').includes(kind)));
    if (!sayTimer) rest();
  }
  function setMethod(method) {
    if (S.method === method) return;
    S.method = method;
    storeSet('games', 'sudoku_last_input', method);
    paintMethod();
  }

  const WAYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  function onKey(e) {
    if (filming || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || blocked() || helpOpen()) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const k = e.key;
    const key = k.toLowerCase();
    if (!card.hidden) {
      if (k === 'Escape' || k === 'Tab') {
        e.preventDefault();
        if (k === 'Escape') seeBoard();
        else cycle(e.shiftKey ? -1 : 1);
      }
      return;
    }
    if (k === 'Escape') {
      if (!S.padOpen && !S.paused) return;
      e.preventDefault();
      if (S.padOpen) closePad();
      else setPaused(false);
      return;
    }
    if (WAYS[k]) {
      if (S.over || S.paused || !(e.target === document.body || e.target === root || app.contains(e.target))) return;
      e.preventDefault();
      setMethod('keyboard');
      if (S.padOpen) movePad(WAYS[k]);
      else step(WAYS[k]);
      return;
    }
    if (e.repeat) return;
    const code = e.shiftKey ? null : /^Digit(\d)$/.exec(e.code || '');
    const digit = /^\d$/.test(k) ? k : code && code[1];
    const run = digit ? () => press(Number(digit))
      : { backspace: () => press(0), delete: () => press(0), n: flipMode, h: hint, u: undo, c: check, p: () => setPaused(!S.paused), '?': openHelp }[key];
    if (!run) return;
    e.preventDefault();
    if (key !== '?') setMethod('keyboard');
    run();
  }

  function wirePad() {
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:direction', (e) => {
      const way = e.detail && e.detail.direction;
      if (filming || !way || blocked()) return;
      setMethod('controller');
      if (helpOpen() || S.paused) return;
      if (S.over) { if (!card.hidden || !$('after').hidden) cycle(way === 'left' || way === 'up' ? -1 : 1); return; }
      if (S.padOpen) movePad(way);
      else step(way);
    });
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (filming || !e.detail || !e.detail.pressed || blocked()) return;
      setMethod('controller');
      const n = e.detail.name;
      const yes = n === 'a' || n === 'b' || n === 'start';
      if (helpOpen()) { if (yes) help.hidePopover(); return; }
      if (S.paused) { if (yes) setPaused(false); return; }
      if (S.over) {
        const list = choices();
        if (n === 'b' && !card.hidden) seeBoard();
        else if (n === 'a' && (!card.hidden || !$('after').hidden)) (list.includes(document.activeElement) ? document.activeElement : list[0]).click();
        return;
      }
      if (n === 'start') setPaused(true);
      else if (n === 'a') { if (S.padOpen) press(Number(keys[S.padAt].dataset.d)); else openPad(); }
      else if (n === 'b') { if (S.padOpen) closePad(); else press(0); }
      else if (n === 'x') flipMode();
      else if (n === 'y') hint();
      else if (n === 'lb' || n === 'back') undo();
    });
  }

  function wireKeys() {
    let timer = 0;
    let held = false;
    const drop = () => {
      clearTimeout(timer);
      timer = 0;
    };
    pad.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.sk-key');
      held = false;
      drop();
      if (!b || shade || e.button || b.dataset.d === '0') return;
      timer = setTimeout(() => {
        held = true;
        press(Number(b.dataset.d), true);
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) { return; }
      }, HOLD);
    });
    pad.addEventListener('pointerup', drop);
    pad.addEventListener('pointerleave', drop);
    pad.addEventListener('pointercancel', () => {
      drop();
      held = false;
    });
    pad.addEventListener('click', (e) => {
      const b = e.target.closest('.sk-key');
      if (!b) return;
      if (held) { held = false; return; }
      press(Number(b.dataset.d));
    });
  }

  function fit() {
    const edges = (el, ...sides) => {
      const css = getComputedStyle(el);
      return sides.reduce((sum, side) => sum + parseFloat(css[side]), 0);
    };
    const rows = (...list) => list.reduce((sum, name) => sum + Math.ceil(app.querySelector(`.sk-${name}`).getBoundingClientRect().height), 0);
    const full = root.classList.contains('is-fullscreen-tool');
    const tall = (full ? frame.clientHeight - edges(frame, 'paddingTop', 'paddingBottom') : window.innerHeight - frame.previousElementSibling.offsetHeight - 4) - edges(app, 'paddingTop') - edges($('stage'), 'paddingTop', 'paddingBottom');
    const wide = app.clientWidth - edges(app, 'paddingLeft', 'paddingRight');
    const foot = edges(app, 'paddingBottom');
    let room;
    if (low.matches) room = Math.min(tall - foot, wide - 300);
    else if (slim.matches) room = Math.min(wide - 14, tall - rows('tabs', 'reads', 'say', 'acts', 'keys') - (frame.offsetWidth >= 600 ? rows('show') + foot : 6));
    else room = Math.min(wide - 376, Math.max(396, tall - foot - rows('tabs') - parseFloat(getComputedStyle(app).rowGap)));
    board.size(Math.floor(Fx.clamp(room / 9, 28, 84)));
  }

  function wire() {
    ['contextmenu', 'selectstart', 'dragstart'].forEach((type) => app.addEventListener(type, (e) => e.preventDefault()));
    document.addEventListener('pointerdown', (e) => {
      shade = helpOpen() || blocked();
      if (app.contains(e.target)) setMethod(e.pointerType === 'mouse' ? 'mouse' : 'touch');
    }, true);
    app.addEventListener('click', (e) => {
      if (!shade || !e.detail) return;
      shade = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    board.grid.addEventListener('click', (e) => {
      const el = e.target.closest('.c');
      if (el) pick(Number(el.dataset.i), true);
    });
    board.grid.addEventListener('focusin', (e) => {
      const el = e.target.closest('.c');
      if (el && playing() && Number(el.dataset.i) !== board.sel) {
        board.select(Number(el.dataset.i));
        names();
        paint();
      }
    });
    wireKeys();
    const on = {
      'btn-undo': undo, 'btn-hint': hint, 'btn-check': check, 'btn-new': () => ask(S.level),
      'btn-pause': () => setPaused(!S.paused), 'btn-resume': () => setPaused(false),
      'card-see': seeBoard, 'card-new': () => start(S.level), 'card-go': keepGoing,
      'after-result': showCard, 'after-new': () => start(S.level), 'after-go': keepGoing
    };
    Object.entries(on).forEach(([id, run]) => $(id).addEventListener('click', run));
    $('level-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b && (b.dataset.level !== S.level || S.over)) ask(b.dataset.level);
    });
    $('mode').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) useMode(b.dataset.mode); });
    $('show-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.dataset.show !== S.show && !S.waiting) useShow(b.dataset.show); });
    document.addEventListener('keydown', onKey);
    window.ResultKeys.watch({ card, stage: $('stage'), main: () => $(S.over === 'won' ? 'card-new' : 'card-go'), busy: () => blocked() || helpOpen() });
    wirePad();

    let ran = false;
    help.addEventListener('toggle', (e) => {
      if (e.newState === 'open') {
        ran = S.running;
        hold();
        paintMethod();
      } else if (ran) go();
    });
    coarse.addEventListener('change', rest);
    setInterval(() => { if (S.running) paintTime(); }, 250);

    let wait = 0;
    const relayout = () => {
      cancelAnimationFrame(wait);
      wait = requestAnimationFrame(fit);
    };
    new ResizeObserver(relayout).observe(app);
    new ResizeObserver(relayout).observe(frame);
    window.addEventListener('resize', relayout);
    new MutationObserver(relayout).observe(root, { attributes: true, attributeFilter: ['class'] });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      if (S.running) setPaused(true);
      board.stop();
      pips.stop();
      save();
    });
    document.addEventListener('mentria:overlay', (e) => {
      covered = !!(e.detail && e.detail.open);
      if (covered && S.running) setPaused(true);
    });
    window.addEventListener('pagehide', save);
  }

  function facts() {
    const g = board.state;
    return { level: S.level, show: S.show, mode: S.mode, lost: S.lost, hints: S.hints, free: S.free, over: S.over, paused: S.paused, waiting: S.waiting, running: S.running, started: S.started, seconds: elapsed(), sel: board.sel, undo: S.undo.length, pad: S.padOpen ? S.padAt : -1, method: S.method, size: board.s, val: g.val.slice(), sol: g.sol.slice(), given: g.given.slice(), hint: g.hint.slice(), note: g.note.slice(), busy: board.busy() || pips.busy(), spare: [...shelf.keys()] };
  }
  function audit(brief) {
    if (brief) return facts();
    const g = board.state;
    const wrong = [];
    const home = board.grid.getBoundingClientRect();
    const busyNow = board.busy();
    let off = 0;
    board.cells.forEach((cell, i) => {
      const r = cell.el.getBoundingClientRect();
      off = Math.max(off, Math.abs(r.left - home.left - Model.colOf(i) * board.s), Math.abs(r.top - home.top - Model.rowOf(i) * board.s), Math.abs(r.width - board.s), Math.abs(r.height - board.s));
      const shown = cell.n.textContent;
      if (shown !== (g.val[i] ? String(g.val[i]) : '')) wrong.push(`${i}: shows ${shown || 'nothing'}, not ${g.val[i]}`);
      const notes = [...cell.el.querySelectorAll('.p i')].reduce((m, el, k) => (el.classList.contains('on') ? m | (1 << (k + 1)) : m), 0);
      if (notes !== (g.val[i] ? 0 : g.note[i])) wrong.push(`${i}: notes ${notes}, not ${g.note[i]}`);
      const kind = g.val[i] ? board.kind(i) : '';
      if (kind && !cell.el.classList.contains(`is-${kind}`)) wrong.push(`${i}: not ${kind}`);
      if (cell.el.getAttribute('aria-label') !== labelOf(i)) wrong.push(`${i}: label ${cell.el.getAttribute('aria-label')}`);
      if (!busyNow && !S.paused && g.val[i] && getComputedStyle(cell.n).opacity !== '1') wrong.push(`${i}: faded`);
    });
    if (off > 0.5) wrong.push(`cells ${off}px off`);
    if (!busyNow && getComputedStyle(board.canvas).display !== 'none') wrong.push('canvas left on');
    if (S.show === 'live' && !S.free && [...document.querySelectorAll('.pip.is-used')].length !== Math.min(S.lost, LIMIT)) wrong.push('marks');
    if (S.over === 'won' && !busyNow && board.lit.size !== 81) wrong.push('finish not lit');
    return { ok: !wrong.length, wrong, off, ...facts() };
  }

  async function film() {
    const LAST = 56;
    const PATH = [30, 31, 22, 13, 4, 68, 60, 59, LAST];
    const nap = (ms) => Fx.wait(ms);
    app.inert = true;
    app.dataset.replay = 'playing';
    Fx.Clock.pace(1 / Math.min(10, Math.max(1, Number(params.get('slow')) || 1)));
    const made = Maker.newPuzzle({ level: 'medium', seed: 'clip' });
    S.level = 'medium';
    begin(made);
    board.stop();
    const g = board.state;
    Model.ALL.forEach((i) => { if (!PATH.includes(i)) g.val[i] = g.sol[i]; });
    PATH.forEach((i) => {
      g.val[i] = 0;
      g.given[i] = false;
      g.note[i] = Model.peers[i].filter((j) => PATH.includes(j)).reduce((m, j) => m | (1 << g.sol[j]), 1 << g.sol[i]);
    });
    S.spent = 251;
    board.sync();
    go();
    settle();
    await nap(900);
    for (const i of PATH) {
      board.select(i);
      paint();
      await nap(i === LAST ? 700 : 300);
      board.act((s) => Model.put(s, i, s.sol[i]));
      if (i === LAST) win(i);
      else good(i, g.sol[i]);
      names();
      paint();
      await nap(430);
    }
    while (card.hidden) await nap(60);
    app.dataset.replay = 'done';
  }

  function open(kept) {
    Object.assign(S, { level: kept.level, show: kept.show, mode: kept.mode, lost: kept.lost, hints: kept.hints, free: kept.free, undo: kept.undo, carried: Maker.grade(kept.g.puzzle).level !== kept.level, spent: kept.seconds, started: kept.seconds > 0 || kept.paused, paused: kept.paused, waiting: false, over: null });
    board.show = S.show;
    board.load(kept.g);
    pips.set(S.lost);
    if (Model.beaten(kept)) {
      S.over = 'lost';
      S.paused = false;
    }
  }
  function reopen(raw) {
    const kept = Model.decodeSave(raw);
    if (!kept) {
      const liked = storeGet('games', 'sudoku_diff');
      start(Model.LEVELS.includes(liked) ? liked : S.level);
      return false;
    }
    S.epoch++;
    hold();
    Object.assign(S, { padOpen: false, result: null });
    app.classList.remove('is-busy');
    hideCard();
    open(kept);
    S.paused = S.started && !S.over;
    names();
    paint();
    rest();
    if (S.over) showCard();
    return true;
  }

  function boot() {
    const level = storeGet('games', 'sudoku_diff');
    const show = storeGet('games', 'sudoku_err_mode');
    if (Model.LEVELS.includes(level)) S.level = level;
    if (Model.SHOWS.includes(show) && !filming) S.show = show;
    S.method = storeGet('games', 'sudoku_last_input') || '';
    const kept = filming ? null : savedGame(saved.take());
    if (kept) open(kept);
    else {
      const blank = new Array(81).fill(0);
      board.show = S.show;
      board.load(Model.create({ puzzle: blank, solution: blank }));
      pips.set(0);
    }
    if (!filming) saved.begin(!!kept);
    wire();
    names();
    paint();
    rest();
    paintMethod();
    fit();
    window.SudokuArt.ready.then(() => board.warm());
    if (params.get('qa') === '1') window.__sudokuCheck = audit;
    if (filming) window.SudokuArt.ready.then(film);
    else if (!kept) start(S.level);
    else {
      if (S.over) showCard();
      setTimeout(stock, 1200);
    }
  }
  boot();
})();
