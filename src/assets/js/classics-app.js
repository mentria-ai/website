(() => {
  'use strict';
  const T = window.CLASSICS_I18N;
  const Match = window.ClassicsMatch;
  const Engine = window.ClassicsEngine;
  const Fx = window.ClassicsFx;
  const Art = window.ClassicsArt;
  const $ = (id) => document.getElementById(id);
  const all = (q, el = document) => [...el.querySelectorAll(q)];
  const params = new URLSearchParams(location.search);
  const lang = document.documentElement.lang || undefined;

  const app = $('cl-app');
  const GAME = app.dataset.game;
  const Rules = window.ClassicsRules[GAME];
  const Board = window.ClassicsBoards[GAME];
  const CHECKERS = GAME === 'checkers';
  const REVERSI = GAME === 'reversi';
  const FOUR = GAME === 'four-in-a-row';
  const SAVE = GAME.replace(/-/g, '_');
  const SET = `${SAVE}_set`;
  const KIND = CHECKERS ? 'man' : REVERSI ? 'coin' : 'chip';
  const PRIZE = CHECKERS ? 'king' : REVERSI ? 'coin' : 'lit';
  const NAMES = { 1: T.cyan, '-1': T.pink };
  const LEVELS = [T.level_0, T.level_1, T.level_2, T.level_3];
  const filming = params.get('replay') === Match.CLIPS[GAME].name;
  const phone = window.matchMedia('(max-width: 559px), (max-width: 640px) and (min-height: 501px), (max-width: 960px) and (orientation: portrait)');
  const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), text);
  const tint = (text, sides) => fill(text, Object.fromEntries(Object.entries(sides).map(([k, side]) => [k, text.startsWith(`{${k}}`) ? NAMES[side] : NAMES[side].toLocaleLowerCase(lang)])));
  const beat = (ms) => new Promise((go) => setTimeout(go, ms));

  const S = {
    match: Match.create(GAME), mode: 'computer', level: 1, human: 1, rules: 'classic', picked: '', end: null,
    cursor: -1, selected: -1, hop: null, flip: false, show: true, labels: REVERSI, method: 'pointer', held: false,
    focus: FOUR ? 3 : REVERSI ? 19 : 42
  };

  const stageHost = document.createElement('div');
  $('board').append(stageHost);
  const stage = new window.ClassicsView.Stage(stageHost, { game: GAME, labels: false });
  const gate = new window.TurnGate(() => Fx.Clock.rate);
  const pad = document.createElement('div');
  const cells = [];

  const live = () => Match.now(S.match);
  const shown = () => (S.cursor >= 0 ? S.match.states[S.cursor] : live());
  const ply = () => (S.cursor >= 0 ? S.cursor : S.match.log.length);
  const over = () => S.end || (live().end ? { won: live().won, reason: live().end } : null);
  const begun = () => S.match.log.length > 0 && !over();
  const theirTurn = () => S.mode === 'computer' && !over() && live().side !== S.human;
  const canMove = () => !filming && !over() && S.cursor < 0 && (S.mode === 'pair' || live().side === S.human);
  const low = () => (CHECKERS ? (S.flip ? -1 : 1) : S.mode === 'computer' ? S.human : 1);
  const lastOf = (m) => m.path[m.path.length - 1];
  const who = (side) => (S.mode === 'pair' ? NAMES[side] : side === S.human ? T.you : `${T.computer} \u00b7 ${LEVELS[S.level]}`);

  const known = new WeakMap();
  function legal() {
    if (!canMove()) return [];
    const s = live();
    if (!known.has(s)) known.set(s, Board.moves(s));
    return known.get(s);
  }
  function routes() {
    const list = legal();
    if (!S.hop) return list;
    const at = S.hop.path.length;
    return list.filter((m) => m.from === S.hop.from && m.path.length > at && S.hop.path.every((p, k) => m.path[k] === p));
  }
  const startOf = (m) => (S.hop ? S.hop.at : m.from);
  const done = () => (S.hop ? S.hop.path.length : 0);

  function say(text) {
    $('cl-live').textContent = '';
    $('cl-live').textContent = text;
  }

  function storeGet(ns, key) {
    if (filming) return null;
    try { return window.MentriaStore ? window.MentriaStore.get(ns, key) : JSON.parse(localStorage.getItem(`mentria_${ns}_${key}`)); } catch (e) { return null; }
  }
  function storeSet(ns, key, value, opts) {
    if (filming) return;
    try {
      if (window.MentriaStore) window.MentriaStore.set(ns, key, value, opts);
      else localStorage.setItem(`mentria_${ns}_${key}`, JSON.stringify(value));
    } catch (e) { return; }
  }
  const saved = window.GameSave.open({
    key: SAVE,
    get: () => storeGet('games', SAVE),
    set: (data, opts) => storeSet('games', SAVE, data, opts),
    playing: () => true,
    pack: () => Match.encode(S.match, { mode: S.mode, human: S.human, end: S.end, turned: S.flip }),
    idle: ['turned'],
    progress: (raw, mine) => Match.progress(GAME, raw, mine),
    ready: () => !asking,
    show: reopen,
    rest(on, here) {
      if (on) { if (theirTurn()) halt(); }
      else if (here && S.held) resume();
      else if (!S.held && theirTurn()) start();
    }
  });
  const save = saved.keep;
  const keepSettings = () => storeSet('tools', SET, { mode: S.mode, level: S.level, human: S.human, rules: S.picked, show: S.show, labels: S.labels });

  function buildCells() {
    pad.className = 'bd-cells';
    if (FOUR) {
      pad.setAttribute('role', 'group');
      pad.setAttribute('aria-label', T.board_four);
      for (let c = 0; c < 7; c++) {
        const el = document.createElement('div');
        el.className = 'bd-cell';
        el.setAttribute('role', 'button');
        cells.push(el);
      }
      pad.append(...cells);
    } else {
      pad.setAttribute('role', 'grid');
      pad.setAttribute('aria-label', CHECKERS ? T.board_checkers : T.board_reversi);
      for (let y = 0; y < 8; y++) {
        const row = document.createElement('div');
        row.setAttribute('role', 'row');
        for (let x = 0; x < 8; x++) {
          const el = document.createElement('div');
          el.className = 'bd-cell';
          el.setAttribute('role', 'gridcell');
          cells.push(el);
          row.append(el);
        }
        pad.append(row);
      }
    }
    stageHost.append(pad);
  }

  const wide = FOUR ? 7 : 8;
  const spotOf = (k) => ({ x: k % wide, y: Math.floor(k / wide) });
  function squareAt(k) {
    const { x, y } = spotOf(k);
    if (FOUR) return Board.drop(live(), x);
    return S.flip && CHECKERS ? Board.index(7 - x, 7 - y) : Board.index(x, y);
  }
  function cellOf(i) {
    const v = Board.cell(i);
    if (FOUR) return v.x;
    return S.flip && CHECKERS ? (7 - v.y) * 8 + 7 - v.x : v.y * 8 + v.x;
  }
  const placeName = (i) => (CHECKERS ? fill(T.square, { n: Board.number(i) }) : Rules.write({ at: i }));

  let aim = null;
  let aimTimer = 0;
  let preview = null;
  let drag = null;
  let mouseCol = -1;

  function drawMarks(quiet) {
    const last = ply() ? S.match.log[ply() - 1] : '';
    const before = ply() ? S.match.states[ply() - 1] : null;
    const list = [];
    const move = last ? Rules.read(before, last, []) : null;
    if (move && CHECKERS) list.push(['from', move.from], ['to', lastOf(move)]);
    if (move && REVERSI) list.push(['to', move.at]);
    if (FOUR) {
      const at = move ? Board.drop(before, move.col) : -1;
      if (stage.last !== at) { stage.last = at; stage.paint(); }
    }
    const moves = routes();
    const side = live().side;
    if (CHECKERS && moves.length) {
      const must = moves[0].caps.length > 0;
      if (must && S.selected < 0) new Set(moves.map(startOf)).forEach((i) => list.push(['must', i]));
      if (S.selected >= 0) {
        list.push(['sel', S.selected]);
        const near = new Set();
        const far = new Set();
        moves.filter((m) => startOf(m) === S.selected).forEach((m) => { near.add(m.path[done()]); m.path.slice(done() + 1).forEach((p) => far.add(p)); });
        if (S.show) {
          near.forEach((i) => list.push([must ? 'take' : 'dot', i, must ? 0 : side]));
          far.forEach((i) => { if (!near.has(i)) list.push(['dot', i, side]); });
        }
      }
      if (drag && drag.over >= 0) list.push(['over', drag.over]);
    }
    if (REVERSI && S.show && !stage.film) moves.forEach((m) => { if (!(aim && aim.at === m.at)) list.push(['dot', m.at, side]); });
    if (aim) list.push(['aim', aim.at]);
    if (preview) Board.flips(live(), preview.at).forEach((f) => list.push(['turn', f.at, side]));
    stage.mark(list, quiet);
  }

  function drawCells() {
    const s = S.hop ? S.hop.state : shown();
    const moves = routes();
    const own = new Set();
    const open = new Set();
    if (CHECKERS) {
      moves.forEach((m) => own.add(startOf(m)));
      moves.filter((m) => startOf(m) === S.selected).forEach((m) => m.path.slice(done()).forEach((p) => open.add(p)));
    } else moves.forEach((m) => open.add(FOUR ? m.col : m.at));
    const must = CHECKERS && moves.length > 0 && moves[0].caps.length > 0;
    const cursor = S.method === 'keyboard' || S.method === 'gamepad';
    cells.forEach((el, k) => {
      const i = FOUR ? k : squareAt(k);
      el.classList.toggle('is-mine', own.has(i));
      el.classList.toggle('is-open', open.has(i));
      el.classList.toggle('is-cursor', cursor && k === S.focus);
      el.tabIndex = k === S.focus ? 0 : -1;
      if (FOUR) {
        const n = s.b.filter((v, q) => v && q % 7 === k).length;
        el.setAttribute('aria-label', fill(n === 6 ? T.column_full : T.column, { n: k + 1, k: n }));
        return;
      }
      if (i < 0) { el.setAttribute('aria-label', T.square_light); return; }
      const v = s.b[i];
      const piece = v ? tint(REVERSI ? T.disc : Math.abs(v) === 2 ? T.king : T.man, { color: Math.sign(v) }) : T.empty;
      el.setAttribute('aria-label', [placeName(i), piece].concat(open.has(i) ? T.can_move : [], must && own.has(i) ? T.can_jump : []).join(', '));
      el.setAttribute('aria-selected', S.selected === i);
    });
  }

  let tally = null;
  const owed = { 1: 0, '-1': 0 };
  const barFor = (side) => $(side === low() ? 'bar-bot' : 'bar-top');

  function drawBars() {
    const s = shown();
    for (const side of [1, -1]) {
      const bar = barFor(side);
      const turn = !(over() && S.cursor < 0) && s.side === side;
      const now = turn && S.cursor < 0;
      bar.dataset.side = side;
      bar.classList.toggle('is-turn', turn);
      const piece = bar.querySelector('.pb-piece');
      Art.badge(piece, KIND, side);
      piece.setAttribute('aria-label', NAMES[side]);
      piece.setAttribute('aria-hidden', S.mode === 'pair');
      bar.querySelector('.pb-name').textContent = who(side);
      const moves = now ? routes() : [];
      const must = CHECKERS && moves.length > 0 && moves[0].caps.length > 0;
      const state = bar.querySelector('.pb-state');
      state.textContent = !turn ? '' : now && theirTurn() && !S.held ? T.thinking : must ? (S.hop ? T.keep_jumping : T.must_jump) : T.to_move;
      state.classList.toggle('is-must', must);
      drawPile(bar, side);
    }
    if (REVERSI) drawCounts(tally || Board.count(s));
  }
  function drawCounts(n) {
    for (const side of [1, -1]) barFor(side).querySelector('.pb-count').textContent = n[side];
  }

  function drawPile(bar, side, fresh) {
    if (!CHECKERS) return;
    const pile = bar.querySelector('.pb-pile');
    const taken = [];
    const count = (s, caps) => caps.forEach((c) => taken.push(Math.abs(s.b[c]) === 2 ? 'king' : 'man'));
    S.match.log.slice(0, ply()).forEach((text, i) => {
      const s = S.match.states[i];
      if (s.side === side && text.includes('x')) count(s, Rules.read(s, text, []).caps);
    });
    if (S.hop && side === live().side) count(live(), S.hop.caps);
    const seen = taken.slice(0, taken.length - owed[side]);
    const key = `${side}${seen.join()}`;
    if (pile.dataset.key === key) return;
    pile.dataset.key = key;
    pile.innerHTML = seen.map((_, i) => `<canvas${fresh && i === seen.length - 1 ? ' class="is-new"' : ''}></canvas>`).join('');
    all('canvas', pile).forEach((el, i) => Art.badge(el, seen[i], -side));
  }

  function drawMoves() {
    const host = $('moves');
    host.textContent = '';
    if (!S.match.log.length) {
      const p = document.createElement('p');
      p.textContent = T.no_moves;
      host.append(p);
      return;
    }
    const rows = Match.rows(S.match);
    rows.forEach((row, r) => {
      const line = document.createElement('div');
      line.className = 'cl-mv';
      const num = document.createElement('span');
      num.textContent = r + 1;
      line.append(num);
      row.forEach((cell, k) => {
        const el = document.createElement(cell ? 'button' : 'span');
        if (cell) {
          el.type = 'button';
          el.dataset.ply = cell.ply;
          el.textContent = cell.text;
          if (cell.ply === ply()) { el.className = 'is-on'; el.setAttribute('aria-current', 'true'); }
        } else el.textContent = k === 0 || r < rows.length - 1 ? '\u2013' : '';
        line.append(el);
      });
      host.append(line);
    });
    const on = host.querySelector('.is-on');
    if (on) host.scrollTop = on.parentNode.offsetTop - host.offsetTop - host.clientHeight / 2 + 20;
  }

  function press(list, test) {
    list.forEach((b) => { const on = test(b); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); });
  }
  const act = (name) => document.querySelector(`#actions [data-act="${name}"]`);
  const canUndo = () => !!S.hop || !!S.end || (S.mode === 'pair' ? S.match.log.length > 0 : S.match.states.slice(0, -1).some((s) => s.side === S.human));

  function drawChrome() {
    app.dataset.mode = S.mode;
    app.dataset.stepped = filming || (begun() && S.cursor < 0 && !S.held && $('settings').hidden) ? '1' : '0';
    app.classList.toggle('is-turned', low() < 0);
    app.classList.toggle('is-review', S.cursor >= 0);
    press(all('[data-mode]', $('modes')), (b) => b.dataset.mode === S.mode);
    press(all('[data-level]', app), (b) => +b.dataset.level === S.level);
    press(all('[data-human]', app), (b) => +b.dataset.human === S.human);
    press(all('[data-rules]', app), (b) => b.dataset.rules === S.rules);
    press(all('[data-tab]', $('sheet')), (b) => b.dataset.tab === app.dataset.tab);
    all('[data-rules-help]').forEach((el) => { el.hidden = el.dataset.rulesHelp !== S.rules; });
    all('[data-switch]', app).forEach((b) => b.setAttribute('aria-checked', S[b.dataset.switch]));
    if (S.mode === 'pair') app.dataset.tab = 'moves';
    $('levels').hidden = S.mode !== 'computer';
    all('[data-for="computer"]', app).forEach((el) => { el.hidden = S.mode !== 'computer'; });
    act('undo').disabled = !canUndo();
    act('hint').disabled = !canMove();
    act('resign').disabled = !begun();
    $('btn-live').hidden = S.cursor < 0;
  }

  function render(quiet = true) {
    drawMarks(quiet);
    drawCells();
    drawBars();
    drawMoves();
    drawChrome();
  }

  let noteTimer = 0;
  function note(text, ms = 2400, spoken = text) {
    clearTimeout(noteTimer);
    $('note').textContent = text;
    $('note').classList.add('is-on');
    say(spoken);
    noteTimer = setTimeout(quiet, ms);
  }
  function quiet() {
    clearTimeout(noteTimer);
    $('note').classList.remove('is-on');
  }

  const brain = { worker: null, url: '', seq: 0, jobs: new Map(), last: null, out: false };
  function plainAnswer(state) {
    return { text: Rules.write(Rules.auto(state, [])), score: 0, depth: 0, nodes: 0, scale: 1, time: 0, plain: true };
  }
  function giveUp() {
    brain.out = true;
    if (brain.worker) brain.worker.terminate();
    brain.worker = null;
    brain.jobs.forEach((j) => j.go(plainAnswer(j.state)));
    brain.jobs.clear();
  }
  function wake() {
    try {
      brain.url = brain.url || URL.createObjectURL(new Blob([Engine.source()], { type: 'text/javascript' }));
      const worker = new Worker(brain.url);
      brain.worker = worker;
      worker.onmessage = (e) => {
        const job = brain.jobs.get(e.data.job);
        brain.jobs.delete(e.data.job);
        if (job) job.go(e.data);
      };
      worker.onerror = () => { if (worker === brain.worker) giveUp(); };
    } catch (e) { giveUp(); }
  }
  function ask(state, level) {
    if (brain.last && brain.last.state === state && brain.last.level === level) return brain.last.answer;
    hush();
    if (!brain.worker && !brain.out) wake();
    const answer = brain.out ? Promise.resolve(plainAnswer(state)) : new Promise((go) => {
      const job = ++brain.seq;
      brain.jobs.set(job, { go, state });
      brain.worker.postMessage({ job, id: GAME, state, level });
    });
    brain.last = { state, level, answer };
    return answer;
  }
  function hush() {
    brain.last = null;
    if (!brain.jobs.size) return;
    brain.jobs.forEach((j) => j.go(null));
    brain.jobs.clear();
    if (brain.worker) brain.worker.terminate();
    brain.worker = null;
  }

  function lean(value, text) {
    $('eval').style.setProperty('--e', value.toFixed(3));
    $('ahead').textContent = text;
    $('eval').setAttribute('aria-label', `${T.ahead_label}: ${text}`);
  }
  function report(d, state) {
    if (!d || d.plain) return;
    const lead = d.score * state.side / d.scale;
    const color = lead > 0 ? 1 : -1;
    const far = Math.abs(lead);
    lean(Math.max(0.02, Math.min(0.98, 0.5 + 0.5 * Math.tanh(lead / 1.6))), far < 0.25 ? T.even : tint(far > 100 ? T.ahead_winning : far > 1 ? T.ahead_well : T.ahead_little, { color }));
    const put = (k, v) => { $('stats').querySelector(`[data-stat="${k}"]`).textContent = v; };
    put('depth', d.depth === 1 ? T.one_move : d.depth ? fill(T.n_moves, { n: d.depth }) : '\u2013');
    put('nodes', d.nodes.toLocaleString(lang));
    put('time', `${d.time} ms`);
  }

  let run = 0;

  function clearAim() {
    clearTimeout(aimTimer);
    aim = null;
    $('arrow').classList.remove('is-on');
    if (stage.ghost) { stage.ghost = null; stage.paint(); }
  }

  function halt() {
    run++;
    gate.open();
    owed[1] = 0;
    owed[-1] = 0;
    tally = null;
    preview = null;
    drag = null;
    app.classList.remove('is-dragging');
    stage.lifted = null;
    stage.hover(-1);
    hush();
    clearAim();
    quiet();
    closeCard();
  }

  function lay() {
    stage.close();
    stage.flip = CHECKERS && S.flip;
    stage.labels = S.labels && !FOUR;
    if (stage.unit) stage.ground();
    const s = S.hop ? S.hop.state : shown();
    stage.lay(s, FOUR && s.end === 'four' ? Board.line(s) : null);
  }

  function hold(on) {
    if (S.held === on) return;
    const inside = $('saved').contains(document.activeElement);
    S.held = on;
    $('saved').hidden = !on;
    $('actions').inert = on;
    if (inside) focusBoard();
  }
  function resume() {
    if (!S.held) return;
    hold(false);
    render();
    next(run);
  }

  async function next(id) {
    if (id !== run || filming || over() || S.cursor >= 0) return;
    const state = live();
    if (S.held || !theirTurn()) {
      const col = S.held ? -1 : mouseCol >= 0 ? mouseCol : S.method === 'pointer' ? -1 : S.focus;
      if (FOUR && col >= 0 && canMove()) stage.hover(col, state.side);
      const d = await ask(state, Engine.analysis);
      if (id === run) report(d, state);
      return;
    }
    const skipped = S.match.log.length > 0 && S.match.states[S.match.log.length - 1].side === state.side;
    const [d] = await Promise.all([ask(state, S.level), beat((skipped ? 1300 : 260) + Math.random() * 220)]);
    if (id !== run || !d) return;
    commit(Rules.read(state, d.text, []));
  }

  function plan(e) {
    if (CHECKERS) {
      const k = done();
      return S.hop ? { from: S.hop.at, path: e.move.path.slice(k), caps: e.move.caps.slice(k), crown: e.move.crown } : e.move;
    }
    return REVERSI ? { at: e.move.at, flips: Board.flips(e.pre, e.move.at) } : { at: Board.drop(e.pre, e.move.col) };
  }

  const spoken = (text) => (FOUR ? fill(T.column, { n: text, k: live().b.filter((v, q) => v && q % 7 === text - 1).length }) : text);

  const either = typeof Intl.ListFormat === 'function' ? new Intl.ListFormat(lang, { type: 'disjunction' }) : { format: (list) => list.join(', ') };
  function mustSay(from = -1) {
    if (!CHECKERS || !canMove() || S.hop) return '';
    const jumps = legal().filter((m) => m.caps.length && (from < 0 || m.from === from));
    const list = [...new Set(jumps.map((m) => fill(T.jump_to, { a: Board.number(m.from), b: Board.number(lastOf(m)) })))];
    return list.length ? fill(T.must_say, { list: either.format(list) }) : '';
  }

  function commit(move, o = {}) {
    if (!move) return false;
    const e = Match.add(S.match, Rules.write(move));
    if (!e) return false;
    const id = ++run;
    const side = e.pre.side;
    const shot = plan(e);
    clearAim();
    quiet();
    preview = null;
    S.selected = -1;
    S.hop = null;
    S.cursor = -1;
    if (S.held) hold(false);
    save();
    owed[side] = CHECKERS ? shot.caps.length : 0;
    if (REVERSI) {
      tally = Board.count(e.pre);
      tally[side]++;
    }
    const line = FOUR && e.post.end === 'four' ? Board.line(e.post) : null;
    const film = stage.play(shot, side, e.post, {
      line, from: o.from, ready: o.ready,
      onTurn(n) { if (id !== run || !tally) return; tally[side] += n; tally[-side] -= n; drawCounts(tally); },
      onTaken() { if (id !== run) return; owed[side] = Math.max(0, owed[side] - 1); drawPile(barFor(side), side, true); }
    });
    render(false);
    const skip = !e.post.end && e.post.side === side;
    if (S.mode === 'pair' && !over() && !skip) gate.close();
    say(over() ? `${who(side)}: ${spoken(e.text)}. ${endWords().join('. ')}` : `${who(side)}: ${spoken(e.text)}. ${[skip ? '' : tint(T.turn_say, { color: e.post.side }), mustSay()].filter(Boolean).join(' ')}`);
    if (theirTurn() && !filming) ask(live(), S.level);
    film.then(() => {
      if (id !== run) return;
      tally = null;
      owed[side] = 0;
      render(false);
      if (over()) { finish(id); return; }
      if (skip) note(S.mode === 'pair' ? tint(T.note_skip, { color: -side, other: side }) : side === S.human ? T.note_skip_computer : T.note_skip_you, 3000);
      next(id);
    });
    return true;
  }

  function partial(move, n, drop) {
    const id = ++run;
    const side = live().side;
    const k = done();
    const base = S.hop ? S.hop.state : live();
    const at = S.hop ? S.hop.at : move.from;
    const path = move.path.slice(k, n);
    const caps = move.caps.slice(k, n);
    const b = base.b.slice();
    const piece = b[at];
    b[at] = 0;
    caps.forEach((c) => { b[c] = 0; });
    b[lastOf({ path })] = piece;
    const state = { ...base, b };
    S.hop = { from: move.from, at: lastOf({ path }), path: move.path.slice(0, n), caps: move.caps.slice(0, n), state };
    S.selected = S.hop.at;
    S.focus = cellOf(S.hop.at);
    owed[side] = caps.length;
    clearAim();
    const film = stage.play({ from: at, path, caps, crown: false }, side, state, {
      from: drop,
      onTaken() { if (id !== run) return; owed[side] = Math.max(0, owed[side] - 1); drawPile(barFor(side), side, true); }
    });
    render(false);
    say(T.note_chain);
    film.then(() => {
      if (id !== run) return;
      owed[side] = 0;
      render(false);
    });
  }

  function advance(to, drop) {
    const k = done();
    const from = S.selected;
    let list = routes().filter((m) => startOf(m) === from && m.path.indexOf(to, k) >= 0);
    if (!list.length) return false;
    const next = list.filter((m) => m.path[k] === to);
    if (next.length) list = next;
    const until = (m) => m.path.indexOf(to, k) + 1;
    const taken = (m) => m.caps.slice(k, until(m)).sort((a, b) => a - b).join();
    const same = (n) => list.every((m) => m.path[n] !== undefined && m.path[n] === list[0].path[n]);
    if (list.some((m) => taken(m) !== taken(list[0]))) {
      let n = k;
      while (same(n)) n++;
      if (n > k) partial(list[0], n, drop);
      note(T.note_two_ways, 3200);
      return n > k;
    }
    list.sort((a, b) => until(a) - until(b));
    const ends = list.filter((m) => lastOf(m) === to);
    if (ends.length) return commit(ends[0], { from: drop });
    const way = list[0].path.slice(0, until(list[0]));
    list = list.filter((m) => way.every((p, q) => m.path[q] === p));
    let n = way.length;
    while (same(n)) n++;
    if (list.length === 1) return commit(list[0], { from: drop });
    partial(list[0], n, drop);
    return true;
  }

  function endWords() {
    const o = over();
    const title = !o.won ? T.draw : S.mode === 'pair' ? tint(T.color_wins, { color: o.won }) : o.won === S.human ? T.you_win : T.computer_wins;
    if (o.reason === 'four') {
      const line = Board.line(live());
      const step = line[1] - line[0];
      const n = S.match.log.length;
      const straight = line.length === 4;
      return [title, fill(!straight ? T.four_more : step === 1 ? T.four_across : step === 7 ? T.four_up : T.four_diagonal, { n })];
    }
    const why = { taken: T.why_taken, blocked: T.why_blocked, quiet: T.why_quiet, repeat: T.why_repeat, resigned: T.why_resigned, stuck: T.why_stuck, full: FOUR ? T.why_full_four : T.why_full }[o.reason];
    return [title, o.won ? tint(why, { color: -o.won }) : why];
  }

  const card = $('end-card');
  let cardBack = null;
  function closeCard() {
    if (card.hidden) return;
    const inside = card.contains(document.activeElement);
    card.hidden = true;
    if (!inside) return;
    if (cardBack && cardBack.isConnected && !cardBack.disabled && cardBack !== document.body) cardBack.focus({ preventScroll: true });
    else focusBoard();
  }

  async function finish(id) {
    const o = over();
    lean(o.won > 0 ? 0.98 : o.won < 0 ? 0.02 : 0.5, T.over);
    await beat(live().end === 'four' ? 850 : 350);
    if (id === run && over() && S.cursor < 0) showCard();
  }

  function showCard() {
    const o = over();
    const [title, why] = endWords();
    openSheet(false);
    openSettings(false);
    $('end-title').textContent = title;
    $('end-why').textContent = why;
    const n = REVERSI && o.reason !== 'resigned' ? Board.count(live()) : null;
    const score = $('end-score');
    score.hidden = !n;
    if (n) {
      const [a, bar, b] = score.children;
      a.textContent = n[1];
      b.textContent = n[-1];
      bar.style.setProperty('--part', (n[1] / Math.max(1, n[1] + n[-1])).toFixed(3));
    }
    if (o.reason === 'four') {
      const line = Board.line(live());
      card.dataset.place = line.reduce((sum, i) => sum + Board.cell(i).y, 0) / line.length >= 2.5 ? 'top' : 'bottom';
    } else delete card.dataset.place;
    if (card.hidden) cardBack = document.activeElement;
    card.hidden = false;
    const sides = o.won ? [o.won] : [1, -1];
    all('canvas', card).forEach((c, i) => { c.hidden = !sides[i]; if (sides[i]) Art.badge(c, PRIZE, sides[i]); });
    if (!filming) $('btn-rematch').focus({ preventScroll: true });
  }

  function start() {
    halt();
    lay();
    render();
    if (over()) { lean(over().won > 0 ? 0.98 : over().won < 0 ? 0.02 : 0.5, T.over); showCard(); } else next(run);
  }

  function meet() {
    if (S.mode === 'computer' && !S.match.log.length && !filming) say(tint(S.human > 0 ? T.you_first : T.you_second, { color: S.human }));
  }

  function newGame() {
    halt();
    hold(false);
    S.match = Match.create(GAME, { options: CHECKERS ? { rules: S.rules } : {} });
    Object.assign(S, { end: null, cursor: -1, selected: -1, hop: null });
    if (CHECKERS && S.mode === 'computer') S.flip = S.human < 0;
    lean(0.5, T.even);
    save();
    keepSettings();
    start();
    stage.fade();
    meet();
  }

  let asking = false;
  async function sure(text, act = 'new_game') {
    if (asking) return false;
    if (typeof window.mentriaConfirm !== 'function') return true;
    asking = true;
    try { return !!(await window.mentriaConfirm(text, { danger: true, act })); } catch (e) { return false; } finally { asking = false; }
  }
  async function requestNew() { if (!begun() || await sure(T.ask_new)) newGame(); }
  async function setHuman(side) {
    if (side === S.human) return;
    if (begun() && !(await sure(T.ask_swap))) return;
    S.human = side;
    newGame();
  }
  async function setRules(rules) {
    if (rules === S.rules) return;
    if (begun() && !(await sure(T.ask_rules))) return;
    S.rules = rules;
    S.picked = rules;
    newGame();
  }
  async function resign() {
    const text = S.mode === 'pair' ? fill(T.ask_resign_as, { color: NAMES[live().side] }) : T.ask_resign;
    if (!begun() || !(await sure(text, 'resign')) || !begun()) return;
    const loser = S.mode === 'pair' ? live().side : S.human;
    halt();
    hold(false);
    Object.assign(S, { end: { won: -loser, reason: 'resigned' }, cursor: -1, selected: -1, hop: null });
    save();
    lay();
    render();
    say(endWords().join('. '));
    finish(run);
  }

  function setLevel(level) {
    if (level === S.level) return;
    S.level = level;
    keepSettings();
    drawBars();
    drawChrome();
    if (!theirTurn() || S.cursor >= 0) return;
    if (stage.film) { hush(); return; }
    halt();
    drawMarks(true);
    next(run);
  }

  function setMode(mode) {
    if (mode === S.mode) return;
    storeSet('tools', 'board_players', mode);
    if (over()) { S.mode = mode; newGame(); return; }
    halt();
    hold(false);
    Object.assign(S, { mode, cursor: -1, selected: -1, hop: null });
    if (CHECKERS && mode === 'computer') S.flip = S.human < 0;
    save();
    keepSettings();
    start();
  }

  function undo() {
    if (!canUndo()) return;
    const hop = !!S.hop;
    halt();
    hold(false);
    if (S.end) S.end = null;
    else if (!hop) {
      Match.back(S.match);
      while (S.mode === 'computer' && S.match.log.length && live().side !== S.human) Match.back(S.match);
    }
    Object.assign(S, { cursor: -1, selected: -1, hop: null });
    save();
    lay();
    stage.fade();
    render();
    next(run);
  }

  function review(k) {
    if (k < 0 || k > S.match.log.length || k === ply()) return;
    const back = k === S.match.log.length;
    halt();
    Object.assign(S, { cursor: back ? -1 : k, selected: -1, hop: null });
    lay();
    stage.fade();
    render();
    if (back) next(run);
  }

  function turn() {
    if (!CHECKERS) return;
    clearAim();
    drag = null;
    stage.lifted = null;
    const at = squareAt(S.focus);
    S.flip = !S.flip;
    if (at >= 0) S.focus = cellOf(at);
    save();
    stage.close();
    lay();
    stage.fade();
    render();
  }

  function arrow(points) {
    const p = points.map((q) => [q.x + 0.5, q.y + 0.5]);
    const [ax, ay] = p[0];
    const [bx, by] = p[1];
    const first = Math.hypot(bx - ax, by - ay);
    p[0] = [ax + (bx - ax) / first * 0.42, ay + (by - ay) / first * 0.42];
    const [ex, ey] = p[p.length - 1];
    const [qx, qy] = p[p.length - 2];
    const d = Math.hypot(ex - qx, ey - qy);
    const ux = (ex - qx) / d;
    const uy = (ey - qy) / d;
    const at = (k, n) => `${(ex - ux * k - uy * n).toFixed(3)} ${(ey - uy * k + ux * n).toFixed(3)}`;
    const shaft = p.slice(0, -1).map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).concat(at(0.36, 0)).join('L');
    $('arrow').innerHTML = `<path class="shaft" d="M${shaft}"/><path class="head" d="M${at(0.4, 0.16)}L${at(0.08, 0)}L${at(0.4, -0.16)}Z"/>`;
    $('arrow').classList.add('is-on');
  }

  async function hint() {
    if (!canMove()) return;
    if (S.held) resume();
    const id = run;
    const state = live();
    stage.skip();
    clearAim();
    const d = await ask(state, Engine.analysis);
    if (id !== run || !d || live() !== state || S.cursor >= 0) return;
    report(d, state);
    clearAim();
    const move = Rules.read(state, d.text, []);
    if (CHECKERS) {
      const way = routes().includes(move) ? move : routes().find((m) => Rules.write(m) === d.text) || routes()[0];
      arrow([startOf(way)].concat(way.path.slice(done())).map((i) => stage.spot(i)));
      say(fill(T.hint_say, { move: Rules.write(way) }));
    } else {
      const at = FOUR ? Board.drop(state, move.col) : move.at;
      if (REVERSI) aim = { at };
      stage.ghost = { i: at, side: state.side, a: 0.5 };
      stage.paint();
      if (FOUR) stage.hover(move.col, state.side);
      drawMarks(false);
      say(FOUR ? fill(T.hint_column, { n: move.col + 1 }) : fill(T.hint_say, { move: d.text }));
    }
    aimTimer = setTimeout(() => { clearAim(); if (FOUR && mouseCol < 0) stage.hover(-1); drawMarks(true); }, 3200);
  }

  function nudge(i, keys) {
    if (!canMove() || FOUR || i < 0) return;
    if (REVERSI) { note(live().b[i] ? T.note_taken : T.note_no_trap); return; }
    const list = routes();
    const must = list.length > 0 && list[0].caps.length > 0;
    const v = (S.hop ? S.hop.state : live()).b[i];
    if (S.hop) note(T.note_chain);
    else if (v * live().side > 0) {
      if (must) note(S.match.options.rules === 'international' ? T.note_must_most : T.note_must, 2400, mustSay());
      else note(T.note_blocked, 1600);
    } else if (S.selected >= 0) {
      if (must) note(T.note_must_here, 2400, `${T.note_must_here} ${mustSay(S.selected)}`);
      else note(T.note_not_there, 1600);
    } else if (v) note(S.mode === 'pair' ? tint(T.note_turn, { color: live().side }) : tint(T.you_are, { color: S.human }), 1600);
    else if (keys) note(T.note_pick, 1600);
  }

  function select(i) {
    S.selected = i;
    drawMarks(false);
    drawCells();
  }
  function deselect() {
    if (S.selected < 0 || S.hop) return false;
    S.selected = -1;
    drawMarks(true);
    drawCells();
    return true;
  }

  function locate(e) {
    const r = pad.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * wide;
    const y = (e.clientY - r.top) / r.height * wide;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const inside = x >= 0 && y >= 0 && x < wide && y < wide;
    return { x, y, col: Math.max(0, Math.min(6, cx)), k: inside ? (FOUR ? cx : cy * 8 + cx) : -1 };
  }
  const within = (p) => Math.min(p.x, p.y) > -1 && Math.max(p.x, p.y) < wide + 1;
  const squareUnder = (e) => { const { k } = locate(e); return k < 0 ? -1 : squareAt(k); };
  const carried = (e) => { const p = locate(e); return { x: p.x - 0.5, y: p.y - 0.5 - (e.pointerType === 'touch' ? 0.45 : 0.05), h: 0.2 }; };

  function onDown(e) {
    if (e.button || !e.isPrimary || filming || gate.press()) return;
    if (S.held) resume();
    if (stage.film && canMove()) stage.skip();
    clearAim();
    const p = locate(e);
    const i = squareUnder(e);
    if (p.k >= 0) S.focus = p.k;
    if (!canMove()) { nudge(i); drawCells(); return; }
    if (FOUR) {
      drag = { id: e.pointerId, col: p.col };
      stage.hover(p.col, live().side);
      pad.setPointerCapture(e.pointerId);
      return;
    }
    if (REVERSI) { drag = { id: e.pointerId, i }; pad.setPointerCapture(e.pointerId); drawCells(); return; }
    const list = routes();
    const own = i >= 0 && list.some((m) => startOf(m) === i);
    const target = S.selected >= 0 && i !== S.selected && list.some((m) => startOf(m) === S.selected && m.path.indexOf(i, done()) >= 0);
    if (target) { drag = { id: e.pointerId, i, tap: true, over: -1 }; pad.setPointerCapture(e.pointerId); return; }
    if (!own) {
      nudge(i);
      if (!deselect()) drawCells();
      return;
    }
    const again = S.selected === i && !S.hop;
    if (!again) { quiet(); select(i); }
    drag = { id: e.pointerId, i, again, x: e.clientX, y: e.clientY, over: -1 };
    pad.setPointerCapture(e.pointerId);
  }

  function onMove(e) {
    const p = locate(e);
    if (!drag) {
      if (e.pointerType !== 'mouse') return;
      if (FOUR) {
        mouseCol = p.k < 0 ? -1 : p.col;
        if (canMove() && !stage.film) stage.hover(mouseCol, live().side);
      } else if (REVERSI) {
        const i = squareUnder(e);
        const move = canMove() && !stage.film ? legal().find((m) => m.at === i) : null;
        if ((preview && preview.at) !== (move && move.at)) { preview = move || null; drawMarks(true); }
      }
      return;
    }
    if (drag.id !== e.pointerId) return;
    if (FOUR) {
      if (e.pointerType === 'mouse') mouseCol = p.col;
      drag.col = p.col;
      if (!within(p)) stage.hover(-1); else if (!stage.held || !stage.held.on || stage.held.to !== p.col) stage.hover(p.col, live().side);
      return;
    }
    if (REVERSI || drag.tap) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.on = true;
      app.classList.add('is-dragging');
    }
    stage.lifted = { i: drag.i, ...carried(e) };
    stage.paint();
    const i = squareUnder(e);
    const on = i >= 0 && routes().some((m) => startOf(m) === drag.i && m.path.indexOf(i, done()) >= 0) ? i : -1;
    if (on !== drag.over) { drag.over = on; drawMarks(true); }
  }

  function onUp(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    app.classList.remove('is-dragging');
    const ok = e.type === 'pointerup' && canMove();
    if (FOUR) {
      const near = within(locate(e));
      const move = ok && near ? legal().find((m) => m.col === d.col) : null;
      if (!move) { if (mouseCol < 0 || !near) stage.hover(-1); if (ok && near) note(T.note_full, 1600); return; }
      dropIn(move);
      return;
    }
    const i = squareUnder(e);
    if (REVERSI) {
      if (!ok || i !== d.i) return;
      const move = legal().find((m) => m.at === i);
      if (move) commit(move); else nudge(i);
      return;
    }
    if (d.tap) { if (ok && i === d.i) advance(i); return; }
    if (!d.on) { if (d.again && ok) deselect(); return; }
    const spot = carried(e);
    stage.lifted = null;
    if (ok && i >= 0 && i !== d.i && advance(i, spot)) return;
    if (ok && i !== d.i) nudge(i);
    const film = new Fx.Film();
    const home = stage.spot(d.i);
    film.part(0, Fx.still() ? 1 : 190, (q) => {
      const m = stage.men.find((v) => v.i === d.i);
      const t = Fx.ease.out(q);
      if (m) Object.assign(m, { px: Fx.lerp(spot.x, home.x, t), py: Fx.lerp(spot.y, home.y, t), h: Fx.lerp(spot.h, 0, t), z: 1 });
    });
    stage.run(film);
    drawMarks(true);
  }

  function dropIn(move) {
    const held = stage.held;
    const ready = !!held && held.a > 0.85 && Math.abs(held.x - move.col) < 0.12;
    stage.held = null;
    commit(move, { ready });
  }

  function focusBoard() {
    drawCells();
    cells[S.focus].focus({ preventScroll: true });
  }
  function goTo(k) {
    S.focus = k;
    if (FOUR && canMove()) stage.hover(k, live().side);
    focusBoard();
  }

  function setMethod(method) {
    if (S.method === method) return;
    S.method = method;
    storeSet('tools', 'classics_last_input', method);
    paintMethod();
    drawCells();
    if (method === 'pointer' && FOUR && mouseCol < 0) stage.hover(-1);
  }
  function paintMethod() {
    all('.cl-help__method').forEach((el) => el.classList.toggle('is-active', el.dataset.method === S.method));
  }

  function walk(dir) {
    const { x, y } = spotOf(S.focus);
    const dx = (dir === 'right') - (dir === 'left');
    const dy = (dir === 'down') - (dir === 'up');
    if (FOUR) { goTo(Math.max(0, Math.min(6, x + dx))); return; }
    if (!CHECKERS) { goTo(Math.max(0, Math.min(7, y + dy)) * 8 + Math.max(0, Math.min(7, x + dx))); return; }
    const row = y + dy;
    const col = dy ? x + (y % 2 ? 1 : -1) : x + dx * 2;
    if (row < 0 || row > 7 || col < 0 || col > 7) { focusBoard(); return; }
    goTo(row * 8 + col);
  }

  function stops() {
    const list = routes();
    if (!CHECKERS) return list.map((m) => (FOUR ? m.col : cellOf(m.at)));
    const squares = S.selected >= 0 ? list.filter((m) => startOf(m) === S.selected).flatMap((m) => [m.path[done()], lastOf(m)]) : list.map((m) => m.from);
    return [...new Set(squares)].map(cellOf);
  }
  function hopTo(dir) {
    const list = stops();
    const i = Match.step(list.map(spotOf), spotOf(S.focus), dir);
    if (i >= 0) goTo(list[i]);
  }

  function activate(k, jump) {
    if (S.held) { resume(); return; }
    if (gate.press()) return;
    if (stage.film && canMove()) stage.skip();
    if (!canMove()) return;
    if (FOUR) {
      const move = legal().find((m) => m.col === k);
      if (move) dropIn(move); else note(T.note_full, 1600);
      return;
    }
    const i = squareAt(k);
    if (REVERSI) { const move = legal().find((m) => m.at === i); if (move) commit(move); else nudge(i); return; }
    if (S.selected >= 0 && S.selected !== i && advance(i)) return;
    if (S.selected === i && deselect()) return;
    if (!routes().some((m) => startOf(m) === i)) { nudge(i, true); return; }
    select(i);
    if (jump) goTo(stops()[0]);
  }

  const help = $('cl-help');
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
    if (on) { openSheet(false); $('btn-settings-close').focus({ preventScroll: true }); } else if (inside) $('btn-settings').focus({ preventScroll: true });
    drawChrome();
    trackBack();
  }

  const sheet = $('sheet');
  const side = sheet.parentNode;
  const under = document.querySelector('.cl-under');
  const strip = sheet.querySelector('.cl-sheet-bar');
  let sheetOpen = false;
  let sheetTimer = 0;
  const stepBack = window.MentriaUI && window.MentriaUI.backLayer ? window.MentriaUI.backLayer(() => { openSettings(false); openSheet(false); }) : () => {};
  const trackBack = () => stepBack(phone.matches && (sheetOpen || !$('settings').hidden));
  const measure = () => app.style.setProperty('--rest', `${side.clientHeight}px`);
  function openSheet(on) {
    const was = sheetOpen;
    const slides = phone.matches && !Fx.still() && (on !== was || sheet.classList.contains('is-drag'));
    sheetOpen = on;
    clearTimeout(sheetTimer);
    sheet.classList.toggle('is-moving', slides);
    if (slides) sheetTimer = setTimeout(() => {
      sheet.classList.remove('is-moving');
      if (!sheetOpen) { sheet.classList.add('is-rest'); drawMoves(); }
    }, 340);
    sheet.classList.remove('is-drag');
    sheet.style.transform = '';
    sheet.classList.toggle('is-open', on);
    if (on) sheet.classList.remove('is-rest');
    else if (!slides) sheet.classList.add('is-rest');
    app.classList.toggle('is-up', on);
    under.style.cssText = '';
    $('btn-sheet').setAttribute('aria-expanded', on);
    $('btn-sheet').setAttribute('aria-label', on ? T.panel_close : T.panel_open);
    if (on) drawMoves();
    trackBack();
  }
  function showTab(name) {
    if (sheetOpen && app.dataset.tab === name) { openSheet(false); return; }
    app.dataset.tab = name;
    if (phone.matches) openSheet(true);
    drawChrome();
  }

  function wireSheet() {
    let slide = null;
    strip.addEventListener('pointerdown', (e) => {
      if (!phone.matches || e.button || !e.isPrimary) return;
      const full = sheet.offsetHeight - side.offsetHeight;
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
      under.style.cssText = `transform: translateY(${slide.now - slide.full}px); transition: none`;
    });
    const letGo = (e) => {
      if (!slide || slide.id !== e.pointerId) return;
      const s = slide;
      slide = null;
      if (!s.on) return;
      sheetOpen = true;
      openSheet(s.way ? s.way < 0 : s.now < s.full / 2);
      strip.dataset.moved = '1';
      setTimeout(() => { delete strip.dataset.moved; }, 60);
    };
    window.addEventListener('pointerup', letGo);
    window.addEventListener('pointercancel', letGo);
    phone.addEventListener('change', () => { openSheet(false); drawMoves(); trackBack(); });
  }

  function goBack() {
    if (!card.hidden) closeCard();
    else if (!$('settings').hidden) openSettings(false);
    else if (sheetOpen) openSheet(false);
    else if (deselect()) return true;
    else if (S.cursor >= 0) review(S.match.log.length);
    else return false;
    return true;
  }

  const ACTIONS = { new: requestNew, undo, turn, hint, resign };
  const BUTTONS = {
    'btn-settings': () => openSettings($('settings').hidden),
    'btn-settings-close': () => openSettings(false),
    'btn-sheet': () => openSheet(!sheetOpen),
    'btn-live': () => review(S.match.log.length),
    'btn-rematch': newGame,
    'btn-see-board': closeCard,
    'btn-resume': resume,
    'btn-saved-new': requestNew
  };

  function onClick(e) {
    const b = e.target.closest('button');
    if (!b) { if (e.target === $('scrim')) openSettings(false); return; }
    if (strip.contains(b) && strip.dataset.moved) return;
    const d = b.dataset;
    if (d.act) {
      if (phone.matches && ['new', 'turn', 'hint'].includes(d.act)) openSheet(false);
      ACTIONS[d.act]();
    }
    else if (d.ply) { if (phone.matches) openSheet(false); review(+d.ply); }
    else if (d.mode) setMode(d.mode);
    else if (d.level) setLevel(+d.level);
    else if (d.human) setHuman(+d.human);
    else if (d.rules) setRules(d.rules);
    else if (d.tab) showTab(d.tab);
    else if (d.switch) {
      S[d.switch] = !S[d.switch];
      keepSettings();
      if (d.switch === 'labels') { stage.labels = S.labels; stage.refresh(); }
      drawMarks(true);
      drawChrome();
    } else if (BUTTONS[b.id]) BUTTONS[b.id]();
  }

  let covered = false;
  function blocked() {
    if (asking || covered || filming || saved.away()) return true;
    const dialog = $('m-dialog');
    if (!dialog) return false;
    if (dialog.hasAttribute('data-open')) return true;
    try { return dialog.matches(':popover-open'); } catch (e) { return false; }
  }

  const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  const cardButtons = () => all('button', card);

  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || blocked()) return;
    const from = e.target.closest ? e.target : document.body;
    if (from.closest('input, textarea, select, [contenteditable="true"]')) return;
    const k = e.key;
    if (helpOpen()) { if (k === 'Escape' && !NATIVE) { e.preventDefault(); openHelp(false); } return; }
    if (NATIVE && document.querySelector(':popover-open')) return;
    if (k === 'Escape') { if (goBack()) e.preventDefault(); return; }
    if (!card.hidden) {
      if (k !== 'Tab') return;
      e.preventDefault();
      const list = cardButtons();
      list[(list.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + list.length) % list.length].focus();
      return;
    }
    if (!$('settings').hidden) { window.MentriaUI.keepTab(e, $('settings')); return; }
    const dir = ARROWS[k];
    if (dir) {
      e.preventDefault();
      if (e.shiftKey) { if (dir === 'left') review(ply() - 1); else if (dir === 'right') review(ply() + 1); return; }
      const fresh = S.method !== 'keyboard' && !pad.contains(document.activeElement);
      setMethod('keyboard');
      if (fresh) goTo(S.focus); else walk(dir);
      return;
    }
    if (k === 'Enter' || k === ' ') {
      const onBoard = pad.contains(from);
      if (!onBoard && from.closest('button, a, summary')) return;
      e.preventDefault();
      if (e.repeat) return;
      setMethod('keyboard');
      if (S.held && !onBoard) resume();
      else if (onBoard) activate(S.focus);
      else goTo(S.focus);
      return;
    }
    if (e.shiftKey && k !== '?') return;
    const key = k.toLowerCase();
    if (key === 'u') undo();
    else if (key === 'h') hint();
    else if (key === 'f') turn();
    else if (key === 'n') requestNew();
    else if (key === 'r') resign();
    else if (key === '?') openHelp(true);
  }

  function wirePad() {
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:direction', (e) => {
      const direction = e.detail && e.detail.direction;
      if (!direction || blocked()) return;
      setMethod('gamepad');
      if (helpOpen() || !$('settings').hidden) return;
      const pair = !card.hidden ? cardButtons() : S.held ? [$('btn-resume'), $('btn-saved-new')] : null;
      if (pair) pair[direction === 'left' || direction === 'up' ? 0 : 1].focus({ preventScroll: true });
      else hopTo(direction);
    });
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (!e.detail || !e.detail.pressed || blocked()) return;
      const n = e.detail.name;
      if (!['a', 'b', 'x', 'y', 'lb', 'rb', 'start'].includes(n)) return;
      setMethod('gamepad');
      if (helpOpen()) { if (n !== 'x' && n !== 'y') openHelp(false); return; }
      if (n === 'start') openHelp(true);
      else if (n === 'b') goBack();
      else if (!card.hidden) { if (n === 'a') (document.activeElement === $('btn-see-board') ? closeCard : newGame)(); }
      else if (!$('settings').hidden) return;
      else if (n === 'a' && S.held) { if (document.activeElement === $('btn-saved-new')) requestNew(); else resume(); }
      else if (n === 'a') {
        if (S.cursor >= 0) review(S.match.log.length);
        else if (stops().includes(S.focus)) activate(S.focus, true);
        else hopTo('right');
      } else if (n === 'x') undo();
      else if (n === 'y') hint();
      else review(ply() + (n === 'lb' ? -1 : 1));
    });
  }

  function wire() {
    app.addEventListener('click', onClick);
    pad.addEventListener('pointerdown', onDown);
    pad.addEventListener('pointermove', onMove);
    pad.addEventListener('pointerup', onUp);
    pad.addEventListener('pointercancel', onUp);
    pad.addEventListener('pointerleave', () => {
      mouseCol = -1;
      if (drag) return;
      if (FOUR && S.method === 'pointer') stage.hover(-1);
      if (preview) { preview = null; drawMarks(true); }
    });
    pad.addEventListener('click', (e) => { const k = cells.indexOf(e.target); if (e.detail === 0 && k >= 0) { S.focus = k; activate(k); } });
    pad.addEventListener('focusin', (e) => {
      const k = cells.indexOf(e.target);
      if (k < 0 || k === S.focus) return;
      S.focus = k;
      drawCells();
    });
    document.addEventListener('pointerdown', () => setMethod('pointer'), true);
    document.addEventListener('keydown', onKey);
    window.ResultKeys.watch({ card, stage: $('shell'), main: () => $('btn-rematch'), busy: () => blocked() || helpOpen() });
    document.addEventListener('mentria:overlay', (e) => { covered = !!(e.detail && e.detail.open); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stage.skip(); });
    all('.cl-top, .cl-under, .cl-side').forEach((zone) => {
      let timer = 0;
      zone.addEventListener('pointerdown', () => {
        clearTimeout(timer);
        zone.classList.add('is-awake');
        timer = setTimeout(() => zone.classList.remove('is-awake'), 3500);
      });
    });
    if (!NATIVE) {
      help.classList.add('cl-help--fallback');
      document.querySelector('.terminal-frame__help').addEventListener('click', () => openHelp(!helpOpen()));
      $('btn-help-close').addEventListener('click', () => openHelp(false));
    }
    window.addEventListener('resize', () => { stage.size(); drawBars(); });
    wireSheet();
    wirePad();
  }

  function check() {
    const s = S.hop ? S.hop.state : shown();
    const wrong = [];
    const b = new Array(s.b.length).fill(0);
    const box = stageHost.getBoundingClientRect();
    stage.men.forEach((m) => {
      if (b[m.i]) wrong.push(`two on ${m.i}`);
      b[m.i] = m.side * (m.king ? 2 : 1);
      if (stage.film || stage.lifted) return;
      const cell = cells[cellOf(m.i)].getBoundingClientRect();
      const x = box.left + (m.px + 0.5) * box.width / wide;
      const y = box.top + (m.py + 0.5) * box.width / wide;
      const off = FOUR ? Math.abs(x - cell.left - cell.width / 2) : Math.max(Math.abs(x - cell.left - cell.width / 2), Math.abs(y - cell.top - cell.height / 2));
      if (off > 0.6 || m.a < 1) wrong.push(`${m.i} is ${off.toFixed(2)} px off, opacity ${m.a}`);
    });
    if (!stage.film) b.forEach((v, i) => { if (v !== s.b[i]) wrong.push(`${i}: ${v} not ${s.b[i]}`); });
    const saved = storeGet('games', SAVE);
    if (S.match.log.length && (!saved || String(saved.log) !== String(S.match.log))) wrong.push('the save is behind');
    return { ok: !wrong.length, wrong, busy: !!stage.film, log: S.match.log.slice(), side: live().side, b: s.b, end: live().end, over: over(), mode: S.mode, level: S.level, human: S.human, selected: S.selected, hop: S.hop && S.hop.path, cursor: S.cursor, held: S.held, card: !card.hidden, can: canMove() && !gate.early, moves: legal().map(Rules.write), stops: stops(), focus: S.focus, method: S.method, flip: S.flip, jobs: brain.jobs.size, plain: brain.out };
  }

  async function film() {
    const clip = Match.CLIPS[GAME];
    const slow = Math.min(10, Math.max(1, Number(params.get('slow')) || 1));
    const log = clip.log.split(' ');
    app.inert = true;
    Fx.pace(1 / slow);
    S.mode = 'pair';
    log.slice(0, clip.from).forEach((text) => Match.add(S.match, text));
    lay();
    render();
    app.dataset.replay = 'playing';
    await beat(900 * slow);
    for (const text of log.slice(clip.from)) {
      commit(Rules.read(live(), text, []));
      if (stage.film) await stage.film.done;
      await beat(420 * slow);
    }
    await beat((over() ? 2600 : 900) * slow);
    app.dataset.replay = 'done';
  }

  function open(raw, fresh) {
    const set = storeGet('tools', SET) || {};
    const kept = raw ? Match.decode(GAME, raw) : null;
    const liked = (fresh && storeGet('tools', 'board_players')) || (kept ? kept.mode : set.mode);
    S.mode = kept && kept.match.log.length ? kept.mode : liked === 'pair' ? 'pair' : 'computer';
    S.human = kept ? kept.human : set.human === -1 ? -1 : 1;
    S.picked = CHECKERS && typeof set.rules === 'string' ? set.rules : '';
    S.rules = CHECKERS ? (kept && kept.match.log.length ? kept.match.options.rules : Match.rulesFor(filming ? '' : lang, S.picked)) : '';
    const same = !!kept && (!CHECKERS || kept.match.options.rules === S.rules);
    S.match = same ? kept.match : Match.create(GAME, { options: CHECKERS ? { rules: S.rules } : {} });
    S.end = kept ? kept.end : null;
    S.flip = CHECKERS && (kept ? raw.turned === true : S.mode === 'computer' && S.human < 0);
    return same;
  }
  function greet(kept) {
    const played = S.match.log.some((_, i) => S.mode === 'pair' || S.match.states[i].side === S.human);
    if (kept && begun() && played) hold(true);
    start();
  }
  function reopen(raw) {
    halt();
    hold(false);
    const kept = open(raw);
    Object.assign(S, { cursor: -1, selected: -1, hop: null });
    lean(0.5, T.even);
    greet(kept);
    stage.fade();
    return kept;
  }

  function boot() {
    const set = storeGet('tools', SET) || {};
    S.level = [0, 1, 2, 3].includes(set.level) ? set.level : 1;
    S.show = set.show !== false;
    S.labels = typeof set.labels === 'boolean' ? set.labels : REVERSI;
    const kept = open(saved.take(), true);
    buildCells();
    if (filming) S.show = false;
    lean(0.5, T.even);
    measure();
    new ResizeObserver(measure).observe(side);
    openSheet(false);
    paintMethod();
    if (params.get('qa') === '1') window.__classics = { check, S, gate, stage, brain, Fx, commit, newGame };
    document.fonts.ready.then(() => stage.refresh());
    setTimeout(() => stage.warm(), 400);
    if (filming) { film(); return; }
    wire();
    greet(kept);
    saved.begin(kept);
    if (!S.held) meet();
  }
  boot();
})();
