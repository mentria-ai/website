(() => {
  'use strict';
  const T = window.CHESS_I18N;
  const { migrateSaved, initialMode, captured, materialLead, breakupFor, REPLAY } = window.ChessModel;
  const Rules = window.ChessRules;
  const { strings: P, name: GAME, prefix: PREFIX } = window.CHESS_PLAY;
  const ONLINE = document.querySelector('#modes [data-mode="online"] span').textContent;
  const Fx = window.ChessFx;
  const Art = window.ChessPieces;
  const $ = (id) => document.getElementById(id);
  const all = (q) => [...document.querySelectorAll(q)];
  const params = new URLSearchParams(location.search);
  const filming = params.get('replay') === 'captures';
  const phone = window.matchMedia('(max-width: 559px), (max-width: 640px) and (min-height: 501px), (max-width: 640px) and (orientation: portrait)');
  const lang = document.documentElement.lang || undefined;

  const PIECE_NAMES = { K: T.piece_king, Q: T.piece_queen, R: T.piece_rook, B: T.piece_bishop, N: T.piece_knight, P: T.piece_pawn };
  const SKILL_NAMES = [T.skill_beginner, T.skill_casual, T.skill_strong, T.skill_brutal];
  const SKILL_DEPTH = [1, 2, 3, 5];
  const DROP_MS = 130;
  const TICKS = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M5 25V5H25M75 5H95V25M95 75V95H75M25 95H5V75"/></svg>';

  const State = {
    pos: startPos(), history: [], cursor: -1, flipped: false,
    mode: 'engine', humanColor: 'w', skill: 1, over: null,
    selected: -1, focusSq: 60, inputMethod: 'pointer', busy: false, promo: null, local: null
  };

  const app = $('chess-app');
  const board = $('board');
  const shell = board.parentNode;
  const field = shell.parentNode;
  const squares = board.querySelector('.cb-squares');
  const markLayer = board.querySelector('.cb-marks');
  const pieces = board.querySelector('.cb-pieces');
  const fxLayer = $('fx-layer');
  const cells = [];
  const els = new Array(64).fill(null);
  let legal = [];
  let drag = null;

  const viewPly = () => (State.cursor >= 0 ? State.cursor : State.history.length);
  const viewPos = () => (State.cursor >= 0 ? State.history[State.cursor].prePos : State.pos);
  const lastMove = () => (viewPly() > 0 ? State.history[viewPly() - 1].move : null);
  const colorWord = (c) => (c === 'w' ? T.color_white : T.color_black);
  const mover = (pos) => (pos.turn === 'w' ? 'w' : 'b');
  const other = (c) => (c === 'w' ? 'b' : 'w');
  const at = (sq) => { const v = State.flipped ? 63 - sq : sq; return { x: v % 8, y: Math.floor(v / 8) }; };
  const from = (x, y) => { const v = y * 8 + x; return State.flipped ? 63 - v : v; };
  const cellFor = (sq) => cells[State.flipped ? 63 - sq : sq];
  const squareSize = () => pieces.getBoundingClientRect().width / 8;
  const movesFrom = (sq) => legal.filter((m) => m.from === sq);
  const engineTurn = () => State.mode === 'engine' && !State.over && State.pos.turn !== State.humanColor;

  function playerColor() {
    if (State.mode === 'online') return Friend.color;
    return State.mode === 'engine' ? State.humanColor : State.pos.turn;
  }
  const homeSquare = () => (playerColor() === 'b' ? 4 : 60);

  function canMove() {
    if (State.over || State.cursor >= 0 || filming) return false;
    if (State.mode === 'engine') return State.pos.turn === State.humanColor;
    if (State.mode === 'online') return !!Friend.table && Friend.table.myTurn && !Friend.behind();
    return true;
  }

  function announce(msg) {
    const el = $('chess-live');
    el.textContent = '';
    el.textContent = msg;
  }

  function squareLabel(sq, pos, target) {
    const p = pos.b[sq];
    const what = p === ' ' ? T.a11y_empty : `${colorWord(isW(p) ? 'w' : 'b')} ${PIECE_NAMES[p.toUpperCase()]}`;
    return `${sqName(sq)}, ${what}${target ? `, ${T.a11y_target}` : ''}`;
  }

  const packHistory = () => State.history.map((h) => ({ move: h.move, san: h.san, key: h.key, prePos: h.prePos }));

  function save() {
    if (State.mode === 'online' || filming) return;
    const over = State.over && State.over.type === 'resigned' ? { type: 'resigned', winner: State.over.winner } : null;
    const data = {
      pos: State.pos, history: packHistory(),
      mode: State.mode, humanColor: State.humanColor, flipped: State.flipped, skill: State.skill, over
    };
    try {
      if (window.MentriaStore) window.MentriaStore.set('games', 'chess', data);
      else localStorage.setItem('mentria_chess_v1', JSON.stringify(data));
    } catch (e) { return; }
  }

  function loadSaved() {
    try {
      const kept = window.MentriaStore ? window.MentriaStore.get('games', 'chess') : null;
      return migrateSaved(kept || JSON.parse(localStorage.getItem('mentria_chess_v1') || 'null'));
    } catch (e) { return null; }
  }

  function prefGet(key) {
    try { return window.MentriaStore ? window.MentriaStore.get('tools', key) : null; } catch (e) { return null; }
  }
  function prefSet(key, value) {
    try { if (window.MentriaStore) window.MentriaStore.set('tools', key, value); } catch (e) { return; }
  }

  function buildSquares() {
    squares.setAttribute('role', 'grid');
    squares.setAttribute('aria-label', T.board_label);
    for (let y = 0; y < 8; y++) {
      const row = document.createElement('div');
      row.className = 'cb-row';
      row.setAttribute('role', 'row');
      for (let x = 0; x < 8; x++) {
        const cell = document.createElement('div');
        cell.className = `cb-sq ${(x + y) % 2 ? 'dark' : 'light'}`;
        cell.setAttribute('role', 'gridcell');
        row.append(cell);
        cells.push(cell);
      }
      squares.append(row);
    }
    nameSquares();
  }

  function nameSquares() {
    cells.forEach((cell, i) => {
      const sq = State.flipped ? 63 - i : i;
      cell.dataset.sq = sq;
      if (i % 8 === 0) cell.dataset.rank = 8 - Math.floor(sq / 8);
      if (i >= 56) cell.dataset.file = FILES[sq % 8];
    });
    field.classList.toggle('is-flipped', State.flipped);
  }

  function makePiece(p) {
    const el = document.createElement('div');
    el.innerHTML = `<i class="pc-shadow"></i><div class="pc-body">${Art.svg(p)}</div>`;
    el.kind = p;
    return el;
  }

  function rest(el, sq) {
    el.className = 'pc';
    el.removeAttribute('style');
    Fx.home(el, at(sq));
  }

  function layPieces(pos) {
    for (let sq = 0; sq < 64; sq++) {
      const p = pos.b[sq];
      if (els[sq] && els[sq].kind !== p) els[sq] = null;
      if (p === ' ') continue;
      if (!els[sq]) els[sq] = makePiece(p);
      rest(els[sq], sq);
      if (els[sq].parentNode !== pieces) pieces.append(els[sq]);
    }
    const live = new Set(els);
    for (const el of [...pieces.children]) if (!live.has(el)) el.remove();
  }

  function settle() {
    Fx.cancelAll();
    State.busy = false;
    if (drag) board.classList.remove('is-dragging');
    drag = null;
    closePromo();
    layPieces(viewPos());
  }

  let runId = 0;
  let running = null;
  function animate(runs, done) {
    const id = ++runId;
    State.busy = true;
    running = Promise.all(runs).then(() => {
      if (id !== runId) return;
      State.busy = false;
      layPieces(viewPos());
      render();
      if (done) done();
    });
  }

  function scaled(p, size) { return { x: p.x * size, y: p.y * size, h: p.h || 0 }; }

  function morph() {
    const pos = viewPos();
    const size = squareSize();
    const spare = new Map();
    const need = [];
    const runs = [];
    for (let sq = 0; sq < 64; sq++) {
      const el = els[sq];
      if (el && el.kind === pos.b[sq]) continue;
      if (el) spare.set(sq, el);
      els[sq] = null;
      if (pos.b[sq] !== ' ') need.push(sq);
    }
    for (const sq of need) {
      const b = at(sq);
      let best = -1;
      let near = 99;
      for (const [i, el] of spare) {
        const a = at(i);
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (el.kind === pos.b[sq] && d < near) { best = i; near = d; }
      }
      if (best >= 0) {
        els[sq] = spare.get(best);
        spare.delete(best);
        runs.push(Fx.glide(els[sq], scaled(at(best), size), scaled(b, size), { ms: 240 }));
        continue;
      }
      els[sq] = makePiece(pos.b[sq]);
      rest(els[sq], sq);
      els[sq].classList.add('is-in');
      pieces.append(els[sq]);
    }
    for (const el of spare.values()) {
      el.querySelector('.cp').removeAttribute('data-piece');
      el.classList.add('is-out');
    }
    animate(runs, showDueCard);
  }

  const cursorVisible = () => State.inputMethod === 'keyboard' || State.inputMethod === 'gamepad';

  function drawMarks(still) {
    const pos = viewPos();
    const last = lastMove();
    const list = [];
    if (last) list.push(['from', last.from], ['to', last.to]);
    if (inCheck(pos, pos.turn)) list.push(['check', findKing(pos, pos.turn)]);
    if (State.selected >= 0) {
      list.push(['sel', State.selected]);
      new Map(movesFrom(State.selected).map((m) => [m.to, m])).forEach((m) => list.push([m.capture ? 'take' : 'dot', m.to]));
    }
    if (drag && drag.over >= 0) list.push(['over', drag.over]);
    if (cursorVisible()) list.push(['cur', State.focusSq]);
    markLayer.innerHTML = list.map(([type, sq]) => {
      const v = at(sq);
      const inner = type === 'to' || type === 'sel' || type === 'take' ? TICKS : type === 'dot' ? '<b></b>' : '';
      return `<div class="mk mk-${type}${still || type === 'over' || type === 'cur' ? ' still' : ''}" style="left:${v.x * 12.5}%;top:${v.y * 12.5}%">${inner}</div>`;
    }).join('');
  }

  function drawCells() {
    const pos = viewPos();
    const open = canMove();
    const targets = new Set(State.selected >= 0 ? movesFrom(State.selected).map((m) => m.to) : []);
    const movable = new Set(open ? legal.map((m) => m.from) : []);
    for (const cell of cells) {
      const sq = +cell.dataset.sq;
      cell.classList.toggle('mine', movable.has(sq));
      cell.setAttribute('aria-label', squareLabel(sq, pos, targets.has(sq)));
      cell.setAttribute('aria-selected', State.selected === sq);
      cell.tabIndex = sq === State.focusSq ? 0 : -1;
    }
  }

  function drawBoard(still = true) {
    drawMarks(still);
    drawCells();
  }

  function nameOf(color) {
    if (State.mode === 'engine') return color === State.humanColor ? T.chat_you : `${T.engine} \u00b7 ${SKILL_NAMES[State.skill]}`;
    if (State.mode === 'online') return Friend.nameOf(color);
    return colorWord(color);
  }

  const barFor = (color) => $((color === 'w') === State.flipped ? 'bar-top' : 'bar-bot');

  function drawBars() {
    const pos = viewPos();
    const online = State.mode === 'online';
    const waiting = online && !Friend.table;
    for (const color of ['w', 'b']) {
      const bar = barFor(color);
      const turn = !State.over && !waiting && pos.turn === color;
      const check = turn && inCheck(pos, color);
      bar.classList.toggle('is-turn', turn);
      bar.classList.toggle('is-check', check);
      if (bar.dataset.side !== color) {
        bar.dataset.side = color;
        bar.querySelector('.pb-piece').innerHTML = Art.svg(color === 'w' ? 'K' : 'k');
      }
      bar.querySelector('.pb-name').textContent = nameOf(color);
      const other = online && Friend.table && color !== Friend.color ? Friend.other() : null;
      bar.classList.toggle('is-friend', !!other && other.kind === 'friend');
      bar.classList.toggle('is-here', !!other && other.here);
      bar.classList.toggle('is-sure', !!other && other.verified);
      const away = !!other && other.kind === 'friend' && other.gone && !State.over;
      const news = online && color === Friend.color ? Friend.sending() : '';
      bar.classList.toggle('is-cut', !!news);
      bar.querySelector('.pb-state').textContent = news || (check ? T.a11y_check : other && other.left && !State.over ? P.list.left : away ? P.bar.away : !turn ? '' : engineTurn() && State.cursor < 0 ? T.thinking : T.to_move);
    }
  }

  function drawPiles(fresh) {
    const pos = viewPos();
    const taken = captured(pos, State.history.slice(0, viewPly()));
    const lead = materialLead(pos);
    for (const color of ['w', 'b']) {
      const bar = barFor(color);
      const pile = bar.querySelector('.pb-captured');
      const key = color + taken[color].join('');
      bar.querySelector('.pb-lead').textContent = lead[color] ? `+${lead[color]}` : '';
      if (pile.dataset.key === key) continue;
      const mark = fresh ? taken[color].lastIndexOf(fresh) : -1;
      pile.dataset.key = key;
      pile.classList.toggle('is-many', taken[color].length > 8);
      pile.innerHTML = taken[color].map((p, i) => `<span${i === mark ? ' class="is-new"' : ''}>${Art.svg(p)}</span>`).join('');
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function drawMoves() {
    const host = $('moves');
    if (!State.history.length) {
      host.innerHTML = `<p class="ch-cap">${escapeHtml(T.no_moves_yet)}</p>`;
      return;
    }
    const now = viewPly();
    const cell = (i) => (State.history[i] ? `<button type="button" data-ply="${i + 1}"${i + 1 === now ? ' class="is-on" aria-current="true"' : ''}>${escapeHtml(State.history[i].san)}</button>` : '<span></span>');
    let html = '';
    for (let i = 0; i < State.history.length; i += 2) html += `<div class="ch-mv"><span>${i / 2 + 1}</span>${cell(i)}${cell(i + 1)}</div>`;
    const held = document.activeElement && host.contains(document.activeElement) ? document.activeElement.dataset.ply : '';
    host.innerHTML = html;
    const on = host.querySelector('.is-on');
    if (held) (on || host.querySelector(`[data-ply="${held}"]`) || host.querySelector('button')).focus({ preventScroll: true });
    if (on) host.scrollTop = on.parentNode.offsetTop - host.offsetTop - host.clientHeight / 2 + 20;
    else if (!now) host.scrollTop = 0;
  }

  function press(b, on) {
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', on);
  }

  function drawChrome() {
    app.dataset.mode = State.mode;
    app.dataset.stepped = filming || (State.history.length && !State.over && State.cursor < 0 && $('settings').hidden) ? '1' : '0';
    app.classList.toggle('is-review', State.cursor >= 0);
    $('btn-live').hidden = State.cursor < 0;
    all('#modes [data-mode]').forEach((b) => press(b, b.dataset.mode === State.mode));
    all('[data-skill]').forEach((b) => press(b, +b.dataset.skill === State.skill));
    all('[data-human]').forEach((b) => press(b, b.dataset.human === State.humanColor));
    $('skills').hidden = State.mode !== 'engine';
    all('[data-for="engine"]').forEach((el) => { el.hidden = State.mode !== 'engine'; });
    const online = State.mode === 'online';
    const table = online ? Friend.table : null;
    act('new').querySelector('span').textContent = T.new_game;
    act('new').disabled = online && !table;
    for (const name of ['undo', 'hint']) act(name).hidden = online;
    act('draw').disabled = !table || !table.log.length || !!State.over || !!table.elsewhere || table.asked('draw') || table.offered('draw') >= 0 || table.phase !== 'playing' || table.givenAway;
    const talking = table && !['waiting', 'lobby'].includes(table.phase);
    all('button[data-tab="online"] .ch-cap, button[data-fold="online"] .ch-cap').forEach((el) => { el.textContent = talking ? P.panel.chat : ONLINE; });
    const again = table && !!State.over && table.phase === 'over' && table.result && ['resigned', 'agreed'].concat(Object.keys(RULE_ENDS)).includes(table.result.reason);
    const asked = again && table.asked('again');
    $('btn-rematch').firstElementChild.textContent = !online ? T.rematch : asked ? P.ask.again_sent : again && table.offered('again') >= 0 ? T.rematch : P.ask.again_offer;
    $('btn-rematch').disabled = online && !!asked;
    $('btn-rematch').hidden = online && !again;
    act('draw').hidden = !online || !!again;
    act('again').hidden = !online || !again;
    act('again').disabled = !!asked;
    act('again').querySelector('span').textContent = asked ? P.ask.again_sent : T.rematch;
    if (($('btn-rematch').disabled || $('btn-rematch').hidden) && document.activeElement === $('btn-rematch')) $('btn-see-board').focus({ preventScroll: true });
    act('undo').disabled = !State.history.length;
    act('hint').disabled = !!State.over || hinting || engineTurn();
    act('resign').disabled = !State.history.length || !!State.over || (online && (!table || table.phase !== 'playing' || !!table.elsewhere || table.givenAway));
    const n = window.MentriaPlay.waiting('chess');
    $('mode-count').textContent = n && !online ? n : '';
  }

  const act = (name) => document.querySelector(`#actions [data-act="${name}"]`);

  function render(still = true) {
    legal = State.over ? [] : genMoves(State.pos);
    drawBoard(still);
    drawBars();
    drawPiles();
    drawMoves();
    drawChrome();
  }

  const engine = { worker: null, url: '', seq: 0, jobs: new Map(), answer: null, timer: 0, lines: [], linesKey: '' };

  function bootWorker() {
    if (engine.worker) { engine.worker.onmessage = null; engine.worker.terminate(); }
    engine.jobs.clear();
    if (!engine.url) engine.url = URL.createObjectURL(new Blob([workerSource], { type: 'application/javascript' }));
    engine.worker = new Worker(engine.url);
    engine.worker.onmessage = (e) => {
      const d = e.data;
      const job = d && d.type === 'best' ? engine.jobs.get(d.id) : null;
      if (!job) return;
      engine.jobs.delete(d.id);
      engine.answer = { key: job.key, skill: job.skill, d };
      if (job.key === posKey(State.pos)) deliver(job.kinds, d, job.key);
    };
  }

  function ask(kind) {
    const key = posKey(State.pos);
    const kept = engine.answer;
    if (kept && kept.key === key && kept.skill === State.skill) { deliver(new Set([kind]), kept.d, key); return; }
    if (!engine.worker) bootWorker();
    for (const job of engine.jobs.values()) if (job.key !== key || job.skill !== State.skill) { bootWorker(); break; }
    for (const job of engine.jobs.values()) { job.kinds.add(kind); return; }
    const id = ++engine.seq;
    engine.jobs.set(id, { key, skill: State.skill, kinds: new Set([kind]) });
    engine.worker.postMessage({ type: 'go', id, pos: State.pos, depth: SKILL_DEPTH[State.skill], skill: State.skill });
  }

  function deliver(kinds, d, key) {
    report(d);
    if (kinds.has('hint')) setHinting(false);
    if (!d.move) return;
    if (kinds.has('hint')) drawHint(d.move, key);
    if (kinds.has('move') && engineTurn()) play(d.move);
  }

  function stopEngine() {
    clearTimeout(engine.timer);
    cancelHint();
    for (const job of engine.jobs.values()) job.kinds.clear();
  }

  function think(after = 0) {
    clearTimeout(engine.timer);
    if (State.over || State.mode === 'online') return;
    ask('analyze');
    if (engineTurn()) engine.timer = setTimeout(() => { if (engineTurn()) ask('move'); }, after + 250 + Math.random() * 350);
  }

  function scoreText(cp, depth) {
    if (Math.abs(cp) > 28000) return `${cp > 0 ? '+M' : '-M'}${Math.max(1, Math.ceil(Math.max(1, (depth || 0) - (Math.abs(cp) - 29000)) / 2))}`;
    return `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(2)}`;
  }

  function report(d) {
    const way = State.pos.turn === 'w' ? 1 : -1;
    const cp = way * (d.eval || 0);
    const text = scoreText(cp, d.depth);
    const stat = (name, value) => { document.querySelector(`#engine-stats [data-stat="${name}"]`).textContent = value; };
    $('eval-bar').style.setProperty('--e', Math.max(0.02, Math.min(0.98, 0.5 + Math.max(-1000, Math.min(1000, cp)) / 2000)));
    $('eval-bar').setAttribute('aria-label', `${T.eval_label} ${text}`);
    $('eval-num').textContent = text;
    $('engine-sum').textContent = text;
    stat('depth', d.depth || '\u2013');
    stat('nodes', (d.nodes || 0).toLocaleString(lang));
    stat('nps', d.time ? Math.round((d.nodes || 0) / (d.time / 1000)).toLocaleString(lang) : '\u2013');
    stat('time', `${d.time || 0} ms`);
    engine.lines = d.lines || [];
    engine.linesKey = posKey(State.pos);
    $('engine-lines').innerHTML = engine.lines.map((l, i) => `<button type="button" data-line="${i}"><b>${scoreText(way * l.score, d.depth)}</b><span>${escapeHtml(l.pv)}</span></button>`).join('');
  }

  let hintTimer = 0;
  let hinting = false;
  let hintHeld = false;

  function setHinting(on) {
    if (hinting === on) return;
    const b = act('hint');
    if (on) hintHeld = document.activeElement === b;
    hinting = on;
    drawChrome();
    if (!on && hintHeld && !b.disabled && document.activeElement === document.body) b.focus({ preventScroll: true });
  }

  function drawArrow(m) {
    const a = at(m.from);
    const b = at(m.to);
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / d;
    const uy = (b.y - a.y) / d;
    const p = (k, n) => `${(b.x + 0.5 - ux * k - uy * n).toFixed(3)} ${(b.y + 0.5 - uy * k + ux * n).toFixed(3)}`;
    $('hint-arrow').innerHTML = `<path class="shaft" d="M${(a.x + 0.5 + ux * 0.38).toFixed(3)} ${(a.y + 0.5 + uy * 0.38).toFixed(3)}L${p(0.42, 0)}"/><path class="head" d="M${p(0.46, 0.17)}L${p(0.14, 0)}L${p(0.46, -0.17)}Z"/>`;
    $('hint-arrow').classList.add('is-on');
  }

  function drawHint(m, key) {
    if (State.cursor >= 0 || key !== posKey(State.pos)) return;
    clearHint();
    drawArrow(m);
    announce(T.hint_say.replace('{from}', sqName(m.from)).replace('{to}', sqName(m.to)));
    hintTimer = setTimeout(clearHint, 3000);
  }

  function clearHint() {
    clearTimeout(hintTimer);
    $('hint-arrow').classList.remove('is-on');
    ghost(null);
    all('#engine-lines .is-on').forEach((b) => b.classList.remove('is-on'));
  }

  function cancelHint() {
    for (const job of engine.jobs.values()) job.kinds.delete('hint');
    setHinting(false);
    clearHint();
  }

  function requestHint() {
    if (act('hint').disabled || State.mode === 'online') return;
    if (State.cursor >= 0) review(State.history.length);
    setHinting(true);
    ask('hint');
  }

  function ghost(m) {
    pieces.querySelectorAll('.is-ghost').forEach((el) => el.remove());
    if (!m || State.busy || State.cursor >= 0 || State.pos.b[m.from] === ' ') return;
    const el = makePiece(State.pos.b[m.from]);
    rest(el, m.to);
    el.classList.add('is-ghost');
    el.querySelector('.cp').removeAttribute('data-piece');
    pieces.append(el);
  }

  function lineAt(b) {
    return b && engine.linesKey === posKey(State.pos) ? engine.lines[+b.dataset.line] : null;
  }

  function pickLine(b) {
    const on = b.classList.contains('is-on');
    clearHint();
    const l = lineAt(b);
    if (on || !l || State.busy || State.cursor >= 0) return;
    b.classList.add('is-on');
    ghost(l.move);
    drawArrow(l.move);
  }

  function play(wanted, opts = {}) {
    if (State.over || !wanted) return false;
    const options = genMoves(State.pos);
    const move = options.find((m) => m.from === wanted.from && m.to === wanted.to && (m.promo || '') === (wanted.promo || ''));
    if (!move) return false;
    if (State.mode === 'online' && !opts.remote && !Friend.send(move)) { settle(); render(); return false; }
    cancelHint();
    State.cursor = -1;
    settle();
    const prePos = State.pos;
    const side = mover(prePos);
    const san = moveToSAN(prePos, move, options);
    State.pos = applyMove(prePos, move);
    State.history.push({ move, san, key: posKey(State.pos), prePos });
    State.over = gameStatus(State.pos, State.history);
    cardDue = !!State.over && !opts.quiet;
    State.selected = -1;
    save();
    if (State.mode !== 'online' && !filming) Friend.wave();
    announceMove(san);

    const size = squareSize();
    const hit = move.ep ? move.to + (side === 'w' ? 8 : -8) : move.to;
    const el = els[move.from];
    const victim = move.capture ? els[hit] : null;
    const a = scaled(at(move.from), size);
    const b = scaled(at(move.to), size);
    const drop = opts.drop ? scaled(opts.drop, size) : null;
    const runs = [];
    let ms = Fx.durationOf('move', Math.hypot(b.x - a.x, b.y - a.y) / size);
    if (victim) els[hit] = null;
    els[move.from] = null;
    els[move.to] = el;
    if (victim) {
      ms = Fx.durationOf(breakupFor(el.kind));
      runs.push(Fx.capture({
        layer: fxLayer, attackerEl: el, victimEl: victim, attacker: el.kind, victim: victim.kind,
        from: a, to: b, at: scaled(at(hit), size), drop, size,
        onTaken: () => { if (State.cursor < 0 && State.history.length && State.history[State.history.length - 1].prePos === prePos) drawPiles(victim.kind); }
      }));
    } else {
      runs.push(Fx.glide(el, drop || a, b, drop ? { ms: DROP_MS } : undefined));
    }
    if (move.castle) {
      const row = side === 'w' ? 56 : 0;
      const short = move.castle.toUpperCase() === 'K';
      const [r0, r1] = short ? [row + 7, row + 5] : [row, row + 3];
      els[r1] = els[r0];
      els[r0] = null;
      runs.push(Fx.glide(els[r1], scaled(at(r0), size), scaled(at(r1), size)));
    }
    legal = State.over ? [] : genMoves(State.pos);
    drawBoard(false);
    drawBars();
    if (!victim) drawPiles();
    drawMoves();
    drawChrome();
    animate(runs, showDueCard);
    think(ms);
    return true;
  }

  function closePromo() {
    if (!State.promo) return;
    State.promo = null;
    const held = $('promo').contains(document.activeElement);
    $('promo').hidden = true;
    if (held) focusSquare(State.focusSq);
  }

  function cancelPromo() {
    closePromo();
    settle();
    drawBoard();
  }

  function openPromo(move, dropped) {
    const spot = at(move.to);
    const low = spot.y >= 4;
    const host = $('promo');
    const side = mover(State.pos);
    State.promo = { from: move.from, to: move.to, low, dropped };
    State.selected = -1;
    drawBoard();
    if (dropped) { const el = els[move.from]; el.style.zIndex = 30; Fx.home(el, spot); }
    host.style.left = `${spot.x * 12.5}%`;
    host.style.top = low ? 'auto' : '0';
    host.style.bottom = low ? '0' : 'auto';
    host.style.flexDirection = low ? 'column-reverse' : 'column';
    host.innerHTML = ['Q', 'R', 'B', 'N'].map((p) => `<button type="button" data-promo="${p}" aria-label="${escapeHtml(`${colorWord(side)} ${PIECE_NAMES[p]}`)}">${Art.svg(side === 'w' ? p : p.toLowerCase())}</button>`).join('');
    host.hidden = false;
    host.querySelector('button').focus({ preventScroll: true });
  }

  const promoButtons = () => [...$('promo').querySelectorAll('button')];

  function promoNav(dir) {
    const btns = promoButtons();
    const i = Math.max(0, btns.indexOf(document.activeElement));
    const back = dir === 'left' || dir === (State.promo.low ? 'down' : 'up');
    btns[(i + (back ? -1 : 1) + btns.length) % btns.length].focus();
  }

  function pickPromo(piece) {
    const { from: a, to: b, dropped } = State.promo;
    const spot = dropped ? { ...at(b), h: 0 } : null;
    closePromo();
    play({ from: a, to: b, promo: piece }, { drop: spot });
  }

  function commit(move, drop) {
    if (move.promo) openPromo(move, !!drop);
    else play(move, { drop });
  }

  function choose(sq) {
    if (!canMove()) return '';
    const p = State.pos.b[sq];
    if (p !== ' ' && colorOf(p) === State.pos.turn) {
      const again = State.selected === sq;
      State.selected = sq;
      drawBoard(again);
      return again ? 'again' : 'picked';
    }
    if (State.selected < 0) return '';
    if (movesFrom(State.selected).some((m) => m.to === sq)) return 'move';
    deselect();
    return '';
  }

  function deselect() {
    State.selected = -1;
    drawBoard();
  }

  const targetFrom = (a, b) => movesFrom(a).find((m) => m.to === b);

  function locate(e) {
    const r = pieces.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * 8;
    const y = (e.clientY - r.top) / r.height * 8;
    const inside = x >= 0 && y >= 0 && x < 8 && y < 8;
    return { x, y, sq: inside ? from(Math.floor(x), Math.floor(y)) : -1 };
  }

  function held(e) {
    const p = locate(e);
    return { x: p.x - 0.5, y: p.y - 0.56 - (e.pointerType === 'touch' ? 0.42 : 0.06), h: 0.16 };
  }

  function onDown(e) {
    if (e.button || !e.isPrimary) return;
    if (phone.matches && sheetOpen) { openSheet(false); return; }
    if (State.promo) { cancelPromo(); return; }
    if (State.busy) { settle(); render(); }
    clearHint();
    const { sq } = locate(e);
    if (sq < 0) return;
    State.focusSq = sq;
    const got = choose(sq);
    if (!got) { drawCells(); return; }
    drag = { sq, id: e.pointerId, x: e.clientX, y: e.clientY, on: false, over: -1, again: got === 'again', tap: got === 'move', el: els[sq] };
    board.setPointerCapture(e.pointerId);
  }

  function onMove(e) {
    const d = drag;
    if (!d || d.id !== e.pointerId || d.tap) return;
    if (!d.on) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.on = true;
      d.el.style.zIndex = 50;
      d.el.style.willChange = 'transform';
      board.classList.add('is-dragging');
    }
    Fx.put(d.el, held(e), squareSize());
    const { sq } = locate(e);
    const over = targetFrom(d.sq, sq) ? sq : -1;
    if (over !== d.over) { d.over = over; drawMarks(true); }
  }

  function onUp(e) {
    const d = drag;
    if (!d || d.id !== e.pointerId) return;
    drag = null;
    board.classList.remove('is-dragging');
    const up = e.type === 'pointerup';
    const { sq } = locate(e);
    if (d.tap) {
      const move = up && sq === d.sq && targetFrom(State.selected, sq);
      if (move) commit(move);
      return;
    }
    if (!d.on) {
      if (d.again && up) deselect();
      return;
    }
    const spot = held(e);
    const move = up && targetFrom(d.sq, sq);
    if (move) { commit(move, spot); return; }
    const size = squareSize();
    drawMarks(true);
    animate([Fx.glide(d.el, scaled(spot, size), scaled(at(d.sq), size), { ms: 200 })]);
  }

  function setInputMethod(m) {
    if (State.inputMethod === m) return;
    State.inputMethod = m;
    updateHelpBadge();
    drawMarks(true);
  }

  function focusSquare(sq) {
    State.focusSq = sq;
    drawCells();
    drawMarks(true);
    cellFor(sq).focus({ preventScroll: true });
  }

  function moveCursor(dir) {
    const v = at(State.focusSq);
    const x = Math.max(0, Math.min(7, v.x + (dir === 'right') - (dir === 'left')));
    const y = Math.max(0, Math.min(7, v.y + (dir === 'down') - (dir === 'up')));
    focusSquare(from(x, y));
  }

  function activate(sq) {
    if (State.busy) { settle(); render(); }
    const got = choose(sq);
    if (got === 'again') deselect();
    else if (got === 'move') commit(targetFrom(State.selected, sq));
    if (!State.promo) focusSquare(sq);
  }

  function review(ply) {
    if (ply < 0 || ply > State.history.length || ply === viewPly()) return;
    cancelHint();
    settle();
    closeEnd();
    State.cursor = ply === State.history.length ? -1 : ply;
    State.selected = -1;
    render();
    morph();
  }
  const step = (n) => review(viewPly() + n);

  function undo() {
    if (!State.history.length || State.mode === 'online') return;
    stopEngine();
    clearHint();
    settle();
    closeEnd();
    const back = () => { State.pos = State.history.pop().prePos; };
    back();
    while (State.mode === 'engine' && State.history.length && State.pos.turn !== State.humanColor) back();
    State.cursor = -1;
    State.selected = -1;
    State.over = null;
    save();
    render();
    morph();
    think(240);
  }

  function flip() {
    clearHint();
    settle();
    State.flipped = !State.flipped;
    save();
    turnBoard();
    render();
    if (pieces.animate && !Fx.reduced()) pieces.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  }

  function turnBoard() {
    const held = board.contains(document.activeElement);
    nameSquares();
    layPieces(viewPos());
    if (held) cellFor(State.focusSq).focus({ preventScroll: true });
  }

  const freshBoard = () => Object.assign(State, { pos: startPos(), history: [], cursor: -1, selected: -1, over: null });

  function showPosition() {
    settle();
    State.focusSq = homeSquare();
    turnBoard();
    save();
    render();
    if (State.over) showEnd(); else think();
  }

  function newGame() {
    stopEngine();
    clearHint();
    closeEnd();
    freshBoard();
    showPosition();
  }

  let asking = false;
  async function sure(text, act, words) {
    if (asking) return false;
    if (!window.mentriaConfirm) return true;
    asking = true;
    try { return await window.mentriaConfirm(text, { danger: true, act, ...words }); } catch (e) { return false; } finally { asking = false; }
  }
  const inProgress = () => State.history.length > 0 && !State.over;

  async function requestNew() {
    if (State.mode === 'online') {
      const t = Friend.table;
      if (t && !State.over && !t.result && ['waiting', 'playing'].includes(t.phase)) {
        const name = t.phase === 'playing' ? Friend.friendName() : t.invited;
        if (!(await sure(name ? say(P.ask.kept, { name }) : P.ask.kept_plain, '', { ok: P.ask.another, cancel: P.ask.keep })) || Friend.table !== t) return;
      }
      Friend.leave();
      return;
    }
    if (inProgress() && !(await sure(T.confirm_new, 'new_game'))) return;
    newGame();
  }

  function resignText() {
    if (State.mode === 'hotseat') return T.confirm_resign_as.replace('{color}', colorWord(playerColor()));
    const friend = State.mode === 'online' ? Friend.other() : null;
    return friend && friend.name ? say(T.confirm_resign_friend, { name: friend.name }) : T.confirm_resign;
  }

  async function resign() {
    if (!inProgress() || !(await sure(resignText(), 'resign')) || !inProgress()) return;
    if (State.mode === 'online') { await Friend.table.resign(); return; }
    const loser = playerColor();
    stopEngine();
    clearHint();
    State.cursor = -1;
    State.selected = -1;
    State.over = { type: 'resigned', winner: other(loser) };
    settle();
    save();
    render();
    announce(endText(State.over).join(' '));
    showEnd();
  }

  async function setHuman(color) {
    if (color === State.humanColor) return;
    if (inProgress() && !(await sure(T.confirm_new_color.replace('{color}', colorWord(color)), 'new_game'))) return;
    State.humanColor = color;
    State.flipped = color === 'b';
    newGame();
  }

  function setSkill(i) {
    State.skill = i;
    save();
    drawBars();
    drawChrome();
    stopEngine();
    think();
  }

  function setMode(m, id) {
    if (m === State.mode) { if (m === 'online') showTab('online'); return; }
    stopEngine();
    clearHint();
    closeEnd();
    if (m === 'online') {
      State.local = { pos: State.pos, history: State.history, humanColor: State.humanColor, flipped: State.flipped, skill: State.skill, over: State.over };
      freshBoard();
      State.flipped = false;
    } else if (State.mode === 'online') {
      Friend.quit();
      Object.assign(State, State.local, { local: null });
      if (app.dataset.tab === 'online') setTab('moves');
    }
    State.mode = m;
    State.cursor = -1;
    State.selected = -1;
    showPosition();
    Friend.offered({});
    if (m !== 'online') return;
    if (id === undefined) { Friend.enter(); showTab('online'); } else setTab('online');
  }

  function endText(s) {
    if (State.mode === 'online' && Friend.table && s.winner) {
      const won = s.winner === Friend.color;
      const name = Friend.friendName();
      return [won ? P.card.won : say(P.card.lost, { name }), s.type === 'checkmate' ? T.by_checkmate : won ? say(P.end.they_resigned, { name }) : P.end.you_resigned];
    }
    if (s.type === 'checkmate') return [s.winner === 'w' ? T.win_white : T.win_black, T.by_checkmate];
    if (s.type === 'resigned') return [s.winner === 'w' ? T.win_white : T.win_black, T.by_resignation];
    if (s.type === 'stalemate') return [T.draw, T.by_stalemate];
    if (s.type === 'agreed') return [T.draw, P.end.agreed];
    if (s.type === 'stopped') return [P.end.unfinished, s.reason === 'split' ? P.end.split : ''];
    return [T.draw, { '50-move': T.draw_50move, insufficient: T.draw_insufficient, threefold: T.draw_threefold }[s.reason] || ''];
  }

  const cardButtons = () => [...$('end-card').querySelectorAll('button')].filter((b) => !b.disabled && !b.hidden);
  let endReturn = null;
  let cardDue = false;
  function showDueCard() {
    if (cardDue && State.over && State.cursor < 0) showEnd();
  }

  function showEnd() {
    cardDue = false;
    drawChrome();
    const card = $('end-card');
    const [title, why] = endText(State.over);
    $('end-title').textContent = title;
    $('end-reason').textContent = why;
    if (phone.matches) { openSheet(false); openSettings(false); }
    if (card.hidden) endReturn = document.activeElement;
    card.hidden = false;
    cardButtons()[0].focus({ preventScroll: true });
  }

  function closeEnd() {
    const card = $('end-card');
    if (card.hidden) return;
    const held = card.contains(document.activeElement);
    card.hidden = true;
    if (!held) return;
    if (endReturn && endReturn !== document.body && endReturn.isConnected && !endReturn.disabled) endReturn.focus({ preventScroll: true });
    else focusSquare(State.focusSq);
  }

  function announceMove(san) {
    if (State.over) { announce(`${san}. ${endText(State.over).join(' ')}`); return; }
    const check = inCheck(State.pos, State.pos.turn) ? `, ${T.a11y_check}` : '';
    announce(`${san}${check}. ${T.a11y_turn.replace('{color}', colorWord(State.pos.turn))}`);
  }

  function toFEN(pos) {
    const rows = [];
    for (let r = 0; r < 8; r++) rows.push(pos.b.slice(r * 8, r * 8 + 8).join('').replace(/ +/g, (m) => m.length));
    return `${rows.join('/')} ${pos.turn} ${pos.cas || '-'} ${pos.ep >= 0 ? sqName(pos.ep) : '-'} ${pos.half || 0} ${pos.full || 1}`;
  }

  function toPGN() {
    const day = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const names = { w: 'White', b: 'Black' };
    if (State.mode === 'engine') {
      names[State.humanColor] = 'You';
      names[other(State.humanColor)] = `Mentria engine (level ${State.skill})`;
    } else if (State.mode === 'online' && Friend.table) {
      names[Friend.color] = 'You';
      names[other(Friend.color)] = 'Friend';
    }
    const result = !State.over ? '*' : State.over.winner === 'w' ? '1-0' : State.over.winner === 'b' ? '0-1' : '1/2-1/2';
    const tags = [['Event', 'Casual game'], ['Site', 'mentria.ai'], ['Date', `${day.getFullYear()}.${pad(day.getMonth() + 1)}.${pad(day.getDate())}`], ['Round', '-'], ['White', names.w], ['Black', names.b], ['Result', result]];
    const words = State.history.flatMap((h, i) => (i % 2 ? [h.san] : [`${i / 2 + 1}.`, h.san])).concat(result);
    const lines = [''];
    for (const w of words) {
      const cur = lines[lines.length - 1];
      if (cur && cur.length + w.length >= 79) lines.push(w);
      else lines[lines.length - 1] = cur ? `${cur} ${w}` : w;
    }
    return `${tags.map(([k, v]) => `[${k} "${v}"]`).join('\n')}\n\n${lines.join('\n')}\n`;
  }

  function flash(b, text) {
    const label = b.querySelector('span');
    const old = b.dataset.label || label.textContent;
    b.dataset.label = old;
    label.textContent = text;
    clearTimeout(b.timer);
    b.timer = setTimeout(() => { label.textContent = old; }, 1400);
  }

  async function copyText(b, text, done) {
    try { await navigator.clipboard.writeText(text); } catch (e) { flash(b, T.copy_failed); return; }
    flash(b, done);
  }

  function setCoords(on) {
    shell.classList.toggle('no-coords', !on);
    $('btn-coords').setAttribute('aria-checked', on);
  }

  function openSettings(on) {
    const el = $('settings');
    if (el.hidden === !on) return;
    const held = el.contains(document.activeElement);
    el.hidden = !on;
    $('settings-scrim').hidden = !on;
    $('btn-settings').setAttribute('aria-expanded', on);
    if (on) { openSheet(false); $('btn-settings-close').focus({ preventScroll: true }); }
    else if (held) $('btn-settings').focus({ preventScroll: true });
    drawChrome();
    trackBack();
  }

  function setFold(name, on) {
    const sec = document.querySelector(`[data-sec="${name}"]`);
    sec.classList.toggle('is-open', on);
    sec.querySelector('.ch-sec-h').setAttribute('aria-expanded', on);
  }

  const sheet = $('sheet');
  const side = sheet.parentNode;
  const strip = sheet.querySelector('.ch-sheet-bar');
  let sheetOpen = false;
  const stepBack = window.MentriaUI && window.MentriaUI.backLayer ? window.MentriaUI.backLayer(() => { openSettings(false); openSheet(false); }) : () => {};
  const trackBack = () => stepBack(phone.matches && (sheetOpen || !$('settings').hidden));

  function openSheet(on) {
    const was = sheetOpen;
    sheetOpen = on;
    sheet.classList.remove('is-drag');
    sheet.style.transform = '';
    sheet.classList.toggle('is-open', on);
    if (on) sheet.classList.remove('is-rest');
    else if (!was || Fx.reduced() || !phone.matches) sheet.classList.add('is-rest');
    $('btn-sheet').setAttribute('aria-expanded', on);
    $('btn-sheet').setAttribute('aria-label', on ? T.panel_close : T.panel_open);
    if (on || !was) drawMoves();
    trackBack();
  }

  function setTab(name) {
    app.dataset.tab = name;
    all('#sheet button[data-tab]').forEach((b) => press(b, b.dataset.tab === name));
  }

  function showTab(name) {
    setTab(name);
    if (phone.matches) openSheet(true);
    else if (name === 'online') setFold('online', true);
  }

  function wireSheet() {
    let slide = null;
    sheet.addEventListener('transitionend', (e) => {
      if (e.target === sheet && e.propertyName === 'transform' && !sheetOpen) { sheet.classList.add('is-rest'); drawMoves(); }
    });
    strip.addEventListener('pointerdown', (e) => {
      if (!phone.matches || e.button || !e.isPrimary) return;
      const full = sheet.offsetHeight - side.offsetHeight;
      slide = { y: e.clientY, last: e.clientY, id: e.pointerId, full, from: sheetOpen ? 0 : full, now: sheetOpen ? 0 : full, on: false, way: 0 };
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
      sheetOpen = true;
      openSheet(s.way ? s.way < 0 : s.now < s.full / 2);
      strip.dataset.moved = '1';
      setTimeout(() => { delete strip.dataset.moved; }, 60);
    };
    window.addEventListener('pointerup', letGo);
    window.addEventListener('pointercancel', letGo);
    phone.addEventListener('change', () => { openSheet(false); drawMoves(); trackBack(); });
    new ResizeObserver(([entry]) => app.style.setProperty('--rest', `${entry.contentRect.height}px`)).observe(side);
  }

  const help = $('chess-help');
  const NATIVE_HELP = typeof help.showPopover === 'function';
  const helpOpen = () => (NATIVE_HELP ? help.matches(':popover-open') : help.classList.contains('is-open'));
  function openHelp(on) {
    if (on === helpOpen()) return;
    if (!NATIVE_HELP) help.classList.toggle('is-open', on);
    else if (on) help.showPopover();
    else help.hidePopover();
    updateHelpBadge();
  }
  function updateHelpBadge() {
    const m = cursorVisible() ? State.inputMethod : 'pointer';
    help.querySelectorAll('.chess-help__method').forEach((el) => el.classList.toggle('is-active', el.dataset.method === m));
  }

  function tell(text, duration) {
    if (window.MentriaUI && window.MentriaUI.toast) window.MentriaUI.toast(text, { duration });
    else announce(text);
  }

  const RULE_ENDS = { checkmate: 1, stalemate: 1, '50-move': 1, insufficient: 1, threefold: 1 };
  const say = (text, vars) => String(text).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : vars[k]));

  const Friend = {
    game: window.MentriaPlay.game(Rules), table: null, panel: null, off: [], color: 'w', turn: 0, playing: false, waved: new Set(),

    colorOf(seat) { const s = this.table && this.table.state; return s && seat === s.first ? 'w' : 'b'; },
    seatOf(color) { const s = this.table && this.table.state; return s ? (color === 'w' ? s.first : 1 - s.first) : 0; },
    mySeat() { const t = this.table; return t.mine.length ? t.mine[0] : (t.k.me || [])[0]; },
    other() { return this.table ? this.table.seats.find((x) => x.seat !== this.mySeat()) || null : null; },
    friendName() { const o = this.other(); return (o && o.name) || P.panel.friend; },
    behind() { return this.playing || State.history.length !== this.table.log.filter((e) => e.kind === 'move').length; },

    nameOf(color) {
      if (!this.table) return color === 'w' ? T.color_white : T.color_black;
      if (color === this.color) return T.chat_you;
      const o = this.other();
      return !o || o.kind === 'open' ? (this.table.invited ? say(P.panel.waiting_for, { name: this.table.invited }) : P.panel.waiting) : o.name || P.panel.friend;
    },

    sending() {
      const t = this.table;
      if (t && t.unsent && t.link === 'lost') return P.panel.not_sent;
      return t && t.cut && !t.result ? (t.cut === 'offline' ? P.bar.offline : P.panel.reconnecting) : '';
    },

    async load() {
      if (this.panel) return this.panel;
      if (!this.loading) {
        this.loading = import('/assets/js/play/ui.js').then((ui) => {
          this.panel = ui.mountPanel($('friend-panel'), {
            play: window.MentriaPlay, game: this.game, strings: P, gameName: GAME, prefix: PREFIX,
            sides: [{ value: 'w', label: T.color_white }, { value: 'b', label: T.color_black }, { value: 'r', label: P.panel.random }],
            sideOf: (v) => (v === 'r' ? { first: 'random' } : { first: v === 'w' ? 0 : 1 }),
            onTable: (t) => { if (t) this.show(t); else this.clear(); },
            onList: () => drawChrome(),
            onNews: (on) => { all('button[data-tab="online"], button[data-fold="online"]').forEach((b) => { b.classList.toggle('is-news', on); if (on) b.setAttribute('aria-label', `${P.panel.chat}. ${P.panel.chat_new}`); else b.removeAttribute('aria-label'); }); },
            onSay: ({ name, text }) => tell(`${name}: ${text}`, 3000 + Math.min(4000, text.length * 40)),
            unfocus: () => focusSquare(State.focusSq),
            board: { label: $('btn-see-board').textContent.trim(), show: () => { if (phone.matches) openSheet(false); } }
          });
          return this.panel;
        }, (e) => { this.loading = null; tell(P.why.offline, 5000); throw e; });
      }
      return this.loading;
    },

    enter(id, note) {
      const turn = ++this.turn;
      return this.load().then(async (panel) => {
        if (turn !== this.turn || State.mode !== 'online') return;
        if (note) tell(note, 8000);
        if (!id) { panel.look(); return; }
        try {
          const t = await this.game.open(id);
          if (turn !== this.turn) return;
          panel.set(t);
          this.show(t);
        } catch (e) { tell(P.why[e.code === 'gone' ? 'removed' : e.code] || P.why.removed, 6000); history.replaceState(null, '', location.pathname + location.search); panel.look(); }
      }, () => {});
    },

    show(t) {
      for (const fn of this.off) fn();
      if (this.table && this.table !== t) this.table.letGo();
      this.table = t;
      history.replaceState(null, '', `${location.pathname}${location.search}#t=${t.id}`);
      this.off = [
        t.on('move', (d) => this.take(d)),
        t.on('sync', (d) => { this.lay(d.why); }),
        t.on('seats', () => { this.pickColor(); drawBars(); drawChrome(); }),
        t.on('link', () => drawBars()),
        t.on('over', () => this.over()),
        t.on('offer', (d) => this.offered(d)),
        t.on('again', (d) => { this.panel.set(d.table); this.show(d.table); announce(State.pos.turn === this.color ? P.panel.your_turn : say(P.panel.their_turn, { name: this.friendName() })); }),
        t.on('problem', (d) => { if (d.code === 'other-device' || d.code === 'other-tab') showTab('online'); drawChrome(); })
      ];
      this.lay('opened');
      this.offered({});
      if (phone.matches && t.phase === 'playing') openSheet(false);
    },

    pickColor() {
      const was = this.color;
      this.color = this.table && this.table.state ? this.colorOf(this.mySeat()) : 'w';
      return was !== this.color;
    },

    entries() { return this.table.log.filter((e) => e.kind === 'move' && e.move); },

    lay(why) {
      if (!this.table.result) this.seen = '';
      const list = this.entries();
      const turned = this.pickColor();
      const known = !turned && why !== 'opened' && list.length === State.history.length && State.history.every((h, i) => Rules.write(h.move) === list[i].text);
      if (known) {
        drawBars();
        drawCells();
        drawChrome();
        this.over();
        if (why === 'joined') this.greet();
        return;
      }
      const last = why === 'opened' || !list.length ? null : list[list.length - 1];
      stopEngine();
      clearHint();
      closeEnd();
      freshBoard();
      for (const e of last ? list.slice(0, -1) : list) {
        const options = genMoves(State.pos);
        const move = options.find((m) => Rules.write(m) === e.text);
        const prePos = State.pos;
        State.pos = applyMove(prePos, move);
        State.history.push({ move, san: moveToSAN(prePos, move, options), key: posKey(State.pos), prePos });
      }
      State.over = gameStatus(State.pos, State.history);
      State.flipped = this.color === 'b';
      settle();
      State.focusSq = homeSquare();
      turnBoard();
      render();
      if (last) play(last.move, { remote: true });
      this.over();
      if (why === 'moved-elsewhere') tell(P.ask.elsewhere, 5000);
      if (why === 'joined') this.greet();
    },

    greet() {
      tell(say(P.ask.joined, { name: this.friendName() }), 3500);
      if (phone.matches && this.table.myTurn) openSheet(false);
    },

    take({ entry }) {
      if (entry.kind !== 'move') { drawBars(); drawChrome(); return; }
      if (State.cursor >= 0) review(State.history.length);
      if (!play(entry.move, { remote: true })) this.lay('caught-up');
    },

    send(move) {
      this.playing = true;
      const r = this.table.play(move);
      this.playing = false;
      if (r.ok) return true;
      if (r.reason === 'full') tell(P.why.full, 6000);
      else if (r.reason === 'elsewhere') tell(this.table.elsewhere === 'tab' ? P.why['other-tab'] : P.why['other-device'], 5000);
      return false;
    },

    over() {
      const t = this.table;
      const r = t && t.result;
      if (!r) return;
      if (RULE_ENDS[r.reason]) { if (State.over && !State.busy && $('end-card').hidden && !this.seen) { this.seen = t.id; showEnd(); } drawChrome(); return; }
      const next = r.reason === 'resigned' ? { type: 'resigned', winner: this.colorOf(r.winner) } : r.reason === 'agreed' ? { type: 'agreed' } : { type: 'stopped', reason: r.reason };
      if (State.over && State.over.type === next.type && this.seen === t.id) return;
      State.over = next;
      State.selected = -1;
      this.seen = t.id;
      settle();
      render();
      announce(endText(State.over).join(' '));
      if (t.phase !== 'lost') showEnd();
    },

    markOf(t) { return `${t.id}|${t.steps}|${t.status}|${t.again}`; },
    waiting() { return State.mode === 'online' || filming ? null : window.MentriaPlay.waitingFor('chess').find((t) => !this.waved.has(this.markOf(t))) || null; },
    wave() { for (const t of window.MentriaPlay.waitingFor('chess')) this.waved.add(this.markOf(t)); if (!$('ask').hidden) this.offered({}); },
    keepUp() { window.MentriaPlay.follow(this.heard || (this.heard = () => { drawChrome(); this.offered({}); })).catch(() => {}); },

    offered(d) {
      const t = this.table;
      const next = this.waiting();
      const kind = next ? 'turn' : t && t.offered('draw') >= 0 && !State.over ? 'draw' : t && t.offered('again') >= 0 && t.phase === 'over' && !t.asked('again') ? 'again' : '';
      const strip = $('ask');
      const held = strip.contains(document.activeElement);
      const beside = [...strip.parentNode.children].filter((e) => e !== strip);
      const under = beside.some((e) => e.contains(document.activeElement));
      strip.hidden = !kind;
      for (const e of beside) e.inert = !!kind;
      strip.dataset.kind = kind;
      strip.dataset.id = next ? next.id : '';
      $('btn-accept').firstElementChild.textContent = next ? P.card.open : P.ask.accept;
      $('btn-decline').firstElementChild.textContent = next ? P.page.not_now : P.ask.decline;
      if (kind) {
        const text = !next ? say(P.ask[kind], { name: this.friendName() }) : next.status === 'invited' ? P.ask.joined_plain : next.again ? say(P.ask.again, { name: next.name || P.panel.friend }) : next.name ? say(P.ask.turn, { name: next.name }) : P.ask.turn_plain;
        if ($('ask-text').textContent !== text) { $('ask-text').textContent = text; announce(text); }
        if (under) $('btn-accept').focus({ preventScroll: true });
      } else { $('ask-text').textContent = ''; if (held) focusSquare(State.focusSq); }
      if (d.declined) tell(say(d.kind === 'draw' ? P.ask.draw_declined : P.ask.again_declined, { name: this.friendName() }), 4000);
      drawChrome();
    },

    async answer(yes) {
      const { kind, id } = $('ask').dataset;
      if (kind === 'turn') { if (yes) goOnline(id); else this.wave(); return; }
      if (!kind || !this.table) return;
      await this.table.answer(kind, yes);
      this.offered({});
    },

    async draw() {
      const t = this.table;
      if (!t || act('draw').disabled) return;
      if (await t.offer('draw')) tell(P.ask.draw_sent, 2600);
      drawChrome();
    },

    async again() {
      const t = this.table;
      if (!t) return;
      if (t.offered('again') >= 0) await t.answer('again', true); else if (await t.offer('again')) tell(P.ask.again_sent, 2600);
      this.offered({});
    },

    clear() {
      for (const fn of this.off) fn();
      this.off = [];
      const t = this.table;
      this.table = null;
      this.seen = '';
      this.color = 'w';
      if (t) t.letGo();
      history.replaceState(null, '', location.pathname + location.search);
      $('ask').hidden = true;
      for (const e of $('ask').parentNode.children) e.inert = false;
      if (State.mode !== 'online') return;
      closeEnd();
      freshBoard();
      State.flipped = false;
      showPosition();
    },

    leave() { this.clear(); if (this.panel) { this.panel.set(null); this.panel.look(); } showTab('online'); },
    quit() { this.turn++; this.clear(); if (this.panel) this.panel.set(null); this.wave(); this.keepUp(); }
  };

  function goBack() {
    if (!$('end-card').hidden) closeEnd();
    else if (!$('settings').hidden) openSettings(false);
    else if (State.promo) cancelPromo();
    else if (sheetOpen) openSheet(false);
    else if (State.selected >= 0) deselect();
    else return false;
    return true;
  }

  const ACTIONS = { new: requestNew, undo, flip, hint: requestHint, resign, draw: () => Friend.draw(), again: () => Friend.again() };

  function onClick(e) {
    const b = e.target.closest('button');
    if (!b) { if (e.target === $('settings-scrim')) openSettings(false); return; }
    if (strip.contains(b) && strip.dataset.moved) return;
    const d = b.dataset;
    if (d.act) ACTIONS[d.act]();
    else if (d.ply) { if (phone.matches) openSheet(false); review(+d.ply); }
    else if (d.promo) pickPromo(d.promo);
    else if (d.line) pickLine(b);
    else if (d.mode) setMode(d.mode);
    else if (d.skill) setSkill(+d.skill);
    else if (d.human) setHuman(d.human);
    else if (d.tab) { if (sheetOpen && app.dataset.tab === d.tab) openSheet(false); else showTab(d.tab); }
    else if (d.fold) setFold(d.fold, b.getAttribute('aria-expanded') !== 'true');
    else if (BUTTONS[b.id]) BUTTONS[b.id](b);
  }

  const BUTTONS = {
    'btn-settings': () => openSettings($('settings').hidden),
    'btn-settings-close': () => openSettings(false),
    'btn-sheet': () => openSheet(!sheetOpen),
    'btn-live': () => review(State.history.length),
    'btn-rematch': () => (State.mode === 'online' ? Friend.again() : newGame()),
    'btn-see-board': closeEnd,
    'btn-coords': (b) => { const on = b.getAttribute('aria-checked') !== 'true'; setCoords(on); prefSet('chess_coords', on ? 1 : 0); },
    'btn-pgn': () => window.MentriaUI.downloadFile(`mentria-chess-${new Date().toISOString().slice(0, 10)}.pgn`, new Blob([toPGN()], { type: 'application/x-chess-pgn' })),
    'btn-fen': (b) => copyText(b, toFEN(State.pos), T.copied),
    'btn-accept': () => Friend.answer(true),
    'btn-decline': () => Friend.answer(false)
  };

  const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) {
      if (k === 'Escape' && sheetOpen && phone.matches && e.target.closest('#sheet')) { e.preventDefault(); openSheet(false); }
      return;
    }
    if (helpOpen()) {
      if (k === 'Escape' && !NATIVE_HELP) { e.preventDefault(); openHelp(false); }
      return;
    }
    if (NATIVE_HELP && document.querySelector(':popover-open')) return;
    if (k === 'Escape') { if (goBack()) e.preventDefault(); return; }
    if (!$('end-card').hidden) {
      if (k !== 'Tab') return;
      e.preventDefault();
      const btns = cardButtons();
      btns[(btns.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + btns.length) % btns.length].focus();
      return;
    }
    if (k === 'Tab' && !$('settings').hidden) { window.MentriaUI.keepTab(e, $('settings')); return; }
    const dir = ARROWS[k];
    if (State.promo) {
      if (dir) { e.preventDefault(); promoNav(dir); }
      return;
    }
    if (dir) {
      e.preventDefault();
      if (e.shiftKey) { if (dir === 'left') step(-1); else if (dir === 'right') step(1); return; }
      setInputMethod('keyboard');
      moveCursor(dir);
      return;
    }
    if (squares.contains(e.target) && (k === 'Home' || k === 'End')) {
      e.preventDefault();
      focusSquare(from(k === 'Home' ? 0 : 7, at(State.focusSq).y));
      return;
    }
    if (k === 'Enter' || k === ' ') {
      if (e.target.closest && e.target.closest('button, a, summary, [role="button"]')) return;
      e.preventDefault();
      const shown = cursorVisible();
      setInputMethod('keyboard');
      if (shown) activate(State.focusSq); else focusSquare(State.focusSq);
      return;
    }
    const key = k.toLowerCase();
    if (key === 'r') resign();
    else if (key === 'f') flip();
    else if (key === 'h') requestHint();
    else if (key === '?') openHelp(true);
  }

  function wirePad() {
    const typing = () => !!(document.activeElement && document.activeElement.closest('input, textarea, select, [contenteditable="true"]'));
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:connect', () => setInputMethod('gamepad'));
    window.addEventListener('mentria:gamepad:direction', (e) => {
      const d = e.detail && e.detail.direction;
      if (!d || typing()) return;
      setInputMethod('gamepad');
      if (helpOpen() || !$('end-card').hidden) return;
      if (State.promo) promoNav(d); else moveCursor(d);
    });
    window.addEventListener('mentria:gamepad:button', (e) => {
      const det = e.detail;
      if (!det || !det.pressed || typing()) return;
      setInputMethod('gamepad');
      const n = det.name;
      if (helpOpen()) { if (n === 'a' || n === 'b' || n === 'start') openHelp(false); return; }
      if (n === 'start') openHelp(true);
      else if (n === 'b') goBack();
      else if (!$('end-card').hidden) { if (n === 'a') $('btn-rematch').click(); }
      else if (State.promo) { if (n === 'a') (promoButtons().find((b) => b === document.activeElement) || promoButtons()[0]).click(); }
      else if (n === 'a') activate(State.focusSq);
      else if (n === 'x') flip();
      else if (n === 'y') requestHint();
      else if (n === 'lb') step(-1);
      else if (n === 'rb') step(1);
    });
  }

  function wire() {
    app.addEventListener('click', onClick);
    board.addEventListener('pointerdown', onDown);
    board.addEventListener('pointermove', onMove);
    board.addEventListener('pointerup', onUp);
    board.addEventListener('pointercancel', onUp);
    squares.addEventListener('focusin', (e) => {
      const cell = e.target.closest('.cb-sq');
      if (!cell) return;
      State.focusSq = +cell.dataset.sq;
      if (cell.matches(':focus-visible')) setInputMethod(State.inputMethod === 'gamepad' ? 'gamepad' : 'keyboard');
      drawMarks(true);
    });
    document.addEventListener('pointerdown', () => setInputMethod('pointer'), true);
    document.addEventListener('keydown', onKey);
    window.ResultKeys.watch({ card: $('end-card'), stage: board, main: () => cardButtons()[0], busy: helpOpen });
    if (window.matchMedia('(hover: hover)').matches) {
      $('engine-lines').addEventListener('pointerover', (e) => {
        const l = e.pointerType === 'mouse' ? lineAt(e.target.closest('button')) : null;
        if (l) ghost(l.move);
      });
      $('engine-lines').addEventListener('pointerleave', () => { if (!document.querySelector('#engine-lines .is-on')) ghost(null); });
    }

    all('.ch-top, .ch-under, .ch-side').forEach((zone) => {
      let timer = 0;
      zone.addEventListener('pointerdown', () => {
        clearTimeout(timer);
        zone.classList.add('is-awake');
        timer = setTimeout(() => zone.classList.remove('is-awake'), 3500);
      });
    });

    if (!NATIVE_HELP) {
      help.classList.add('chess-help--fallback');
      document.querySelector('.terminal-frame__help').addEventListener('click', () => openHelp(!helpOpen()));
      $('chess-help-close').addEventListener('click', () => openHelp(false));
    }
    wireSheet();
    wirePad();
  }

  function check() {
    const pos = viewPos();
    const r = pieces.getBoundingClientRect();
    const seen = new Array(64).fill(' ');
    const wrong = [];
    for (const art of board.querySelectorAll('[data-piece]')) {
      const el = art.closest('.pc');
      const box = el.getBoundingClientRect();
      const x = (box.left + box.width / 2 - r.left) / r.width * 8;
      const y = (box.top + box.height / 2 - r.top) / r.height * 8;
      const sq = from(Math.floor(x), Math.floor(y));
      const css = getComputedStyle(el);
      if (!cellFor(sq)) { wrong.push(`${art.dataset.piece} off the board`); continue; }
      const cell = cellFor(sq).getBoundingClientRect();
      const off = Math.max(Math.abs(box.left + box.width / 2 - cell.left - cell.width / 2), Math.abs(box.top + box.height / 2 - cell.top - cell.height / 2));
      if (off > 0.5) wrong.push(`${art.dataset.piece} ${off.toFixed(2)}px off ${sqName(sq)}`);
      if (css.opacity !== '1' || css.visibility !== 'visible') wrong.push(`${art.dataset.piece} hidden on ${sqName(sq)}`);
      if (seen[sq] !== ' ') wrong.push(`two on ${sqName(sq)}`);
      seen[sq] = art.dataset.piece;
    }
    for (let sq = 0; sq < 64; sq++) if (seen[sq] !== pos.b[sq]) wrong.push(`${sqName(sq)}: ${seen[sq]} not ${pos.b[sq]}`);
    return { ok: !wrong.length && !fxLayer.children.length && pieces.children.length === pos.b.filter((p) => p !== ' ').length, wrong, canvases: fxLayer.children.length, busy: State.busy, fen: toFEN(pos), mode: State.mode, plies: State.history.length, over: State.over };
  }

  async function film() {
    const hold = (ms) => new Promise((r) => setTimeout(r, ms));
    app.inert = true;
    Fx.setSlow(Math.min(10, Math.max(1, Number(params.get('slow')) || 1)));
    for (const [i, scene] of REPLAY.entries()) {
      app.dataset.replay = i + 1;
      freshBoard();
      State.pos = clonePos(scene.pos);
      layPieces(State.pos);
      render();
      await hold(700);
      play(scene);
      await running;
      await hold(1200);
    }
    app.dataset.replay = 'done';
  }

  function boot() {
    const saved = filming ? null : loadSaved();
    if (saved) Object.assign(State, saved);
    State.mode = filming ? 'hotseat' : initialMode(saved);
    if (saved && saved.mode !== State.mode) State.flipped = State.humanColor === 'b';
    State.over = gameStatus(State.pos, State.history) || State.over;
    State.focusSq = homeSquare();
    if (window.MentriaGamepad && window.MentriaGamepad.isConnected()) State.inputMethod = 'gamepad';
    const coords = prefGet('chess_coords');
    setCoords(coords === null || coords === undefined ? true : !!coords);
    buildSquares();
    layPieces(State.pos);
    setTab('moves');
    updateHelpBadge();
    wire();
    openSheet(false);
    render();
    if (params.get('qa') === '1') window.__chessCheck = check;
    Fx.warm(pieces, squareSize());
    if (filming) { film(); return; }
    const arrival = window.MentriaPlay.arrival(location);
    if (arrival.kind === 'invite') { location.replace(`${PREFIX}/play/chess/${location.hash}`); return; }
    if (arrival.kind === 'table') goOnline(arrival.id);
    else if (arrival.kind === 'start') startOnline();
    else if (arrival.kind === 'old-invite') { history.replaceState(null, '', location.pathname); goOnline(null, P.why.old); }
    else if (State.over) showEnd();
    else think();
    window.addEventListener('hashchange', () => {
      const next = window.MentriaPlay.arrival(location);
      if (next.kind === 'invite') location.replace(`${PREFIX}/play/chess/${location.hash}`);
      else if (next.kind === 'start') startOnline();
      else if (next.kind === 'table' && !(Friend.table && Friend.table.id === next.id)) goOnline(next.id);
    });
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { const d = e.data || {}; if (d.type === 'open-play' && /^[A-Za-z0-9_-]{22}$/.test(d.id || '') && !(Friend.table && Friend.table.id === d.id)) goOnline(d.id); });
    Friend.keepUp();
    window.MentriaPlay.flush(Friend.game, () => (Friend.table && Friend.table.id) || (arrival.kind === 'table' && arrival.id));
  }

  function startOnline() {
    history.replaceState(null, '', location.pathname + location.search);
    goOnline(null);
  }

  function goOnline(id, note) {
    if (State.mode !== 'online') setMode('online', id);
    if (!id) showTab('online');
    Friend.enter(id, note);
  }
  boot();
})();
