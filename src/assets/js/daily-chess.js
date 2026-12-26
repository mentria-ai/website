(() => {
  'use strict';
  const Art = window.ChessPieces;
  const Fx = window.ChessFx;
  const Mate = window.DailyMate;
  const { W } = window.DailyCard;
  const { worker: WORKER, chess: T } = window.DAILY_SETUP;
  const MISSES = 4;
  const BOX = 'M3 28V9A6 6 0 0 1 9 3H28M72 3H91A6 6 0 0 1 97 9V28M97 72V91A6 6 0 0 1 91 97H72M28 97H9A6 6 0 0 1 3 91V72';
  const coarse = window.matchMedia('(pointer: coarse)');
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));

  function played(puzzle, r) {
    if (!r || !r.s || !r.l) return puzzle.line;
    let { pos } = puzzle;
    const start = puzzle.line.slice(0, -1);
    for (const text of start) pos = applyMove(pos, Mate.move(pos, text));
    return Mate.winners(pos, 1).some((m) => Mate.uci(m) === r.l) ? [...start, r.l] : puzzle.line;
  }

  let worker = null;
  let asks = 0;
  const waiting = new Map();
  function drop() {
    waiting.forEach((done) => done(null));
    waiting.clear();
    worker = null;
  }
  function escape(pos, n) {
    return new Promise((done) => {
      try {
        if (!worker) {
          worker = new Worker(WORKER);
          worker.onmessage = (e) => { const tell = waiting.get(e.data.id); waiting.delete(e.data.id); if (tell) tell(e.data.answer); };
          worker.onerror = (e) => { e.preventDefault(); drop(); };
        }
        const id = ++asks;
        waiting.set(id, done);
        worker.postMessage({ id, pos, n });
        setTimeout(() => { if (waiting.delete(id)) done(null); }, 2500);
      } catch (e) { done(null); }
    });
  }

  function mount(o) {
    const { root, daily } = o;
    const $ = (sel) => root.querySelector(sel);
    const stage = $('.dy-stage');
    const board = $('.dc-board');
    const squares = $('.cb-squares');
    const marks = $('.cb-marks');
    const pieces = $('.cb-pieces');
    const layer = $('.dc-fx');
    const arrow = $('.dc-arrow');
    const promo = $('.dc-promo');
    const tries = $('.dc-tries');
    const State = { date: '', puzzle: null, pos: null, step: 0, rows: [], help: 0, hints: 0, last: null, sel: -1, spot: 0, busy: false, live: false, over: null, flip: false, run: 0, tip: 0 };
    let legal = [];
    let els = [];
    const cells = [];
    let drag = null;

    const at = (sq) => { const v = State.flip ? 63 - sq : sq; return { x: v % 8, y: Math.floor(v / 8) }; };
    const from = (x, y) => { const v = y * 8 + x; return State.flip ? 63 - v : v; };
    const size = () => pieces.getBoundingClientRect().width / 8 || 1;
    const px = (p, s) => ({ x: p.x * s, y: p.y * s, h: p.h || 0 });
    const misses = () => State.rows.join('').split('').filter((c) => c === 'r').length;
    const mine = (p) => p !== ' ' && colorOf(p) === State.puzzle.pos.turn;
    const canMove = () => State.live && !State.busy && !State.over && !o.covered();
    const movesFrom = (sq) => legal.filter((m) => m.from === sq);
    const target = (a, b) => movesFrom(a).find((m) => m.to === b);
    const wanted = () => Mate.move(State.pos, State.puzzle.line[State.step * 2]);
    const begun = () => State.step > 0 || State.hints > 0 || State.rows.length > 0;

    function say(text, tone = '') {
      const el = $('[data-say]');
      if (el.textContent !== text) el.textContent = text;
      el.dataset.tone = tone;
    }

    squares.append(...Array.from({ length: 8 }, (_, y) => {
      const row = document.createElement('div');
      row.className = 'cb-row';
      row.setAttribute('role', 'row');
      row.append(...Array.from({ length: 8 }, (c, x) => {
        const el = document.createElement('div');
        el.className = `cb-sq ${(x + y) % 2 ? 'dark' : 'light'}`;
        el.setAttribute('role', 'gridcell');
        cells.push(el);
        return el;
      }));
      return row;
    }));

    function nameSquares() {
      cells.forEach((el, i) => {
        const sq = State.flip ? 63 - i : i;
        const p = State.pos.b[sq];
        el.dataset.sq = sq;
        if (i % 8 === 0) el.dataset.rank = 8 - Math.floor(sq / 8);
        if (i >= 56) el.dataset.file = FILES[sq % 8];
        el.classList.toggle('mine', mine(p) && !State.over);
        el.tabIndex = sq === State.spot ? 0 : -1;
        el.setAttribute('aria-label', p === ' ' ? sqName(sq) : `${sqName(sq)}${W.say('sep')}${T[colorOf(p)].replace('{piece}', T[p.toUpperCase()])}`);
      });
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
    function lay(pos) {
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

    function drawMarks(still) {
      const items = [];
      if (State.last) items.push(['from', State.last.from], ['to', State.last.to]);
      if (inCheck(State.pos, State.pos.turn)) items.push(['check', findKing(State.pos, State.pos.turn)]);
      if (State.help && !State.over) items.push(['hint', State.tip]);
      if (State.sel >= 0) {
        items.push(['sel', State.sel]);
        new Map(movesFrom(State.sel).map((m) => [m.to, m])).forEach((m) => items.push([m.capture ? 'take' : 'dot', m.to]));
      }
      if (drag && drag.over >= 0) items.push(['over', drag.over]);
      if (['keyboard', 'gamepad'].includes(root.dataset.method) && !State.over) items.push(['cur', State.spot]);
      marks.innerHTML = items.map(([kind, sq]) => {
        const p = at(sq);
        const inner = kind === 'dot' ? '<b></b>' : ['sel', 'take', 'to', 'hint'].includes(kind) ? `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${BOX}"/></svg>` : '';
        return `<i class="mk mk-${kind}${still ? ' still' : ''}" style="left:${p.x * 12.5}%;top:${p.y * 12.5}%">${inner}</i>`;
      }).join('');
    }

    function drawArrow(m) {
      if (!m) { arrow.classList.remove('is-on'); return; }
      const a = at(m.from);
      const b = at(m.to);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const ux = dx / d;
      const uy = dy / d;
      const tip = { x: b.x + 0.5 - ux * 0.12, y: b.y + 0.5 - uy * 0.12 };
      const neck = { x: tip.x - ux * 0.3, y: tip.y - uy * 0.3 };
      arrow.innerHTML = `<path class="shaft" d="M${a.x + 0.5 + ux * 0.32} ${a.y + 0.5 + uy * 0.32}L${neck.x} ${neck.y}"/><path class="head" d="M${tip.x} ${tip.y}L${neck.x - uy * 0.17} ${neck.y + ux * 0.17}L${neck.x + uy * 0.17} ${neck.y - ux * 0.17}Z"/>`;
      arrow.classList.add('is-on');
    }

    function drawTries() {
      tries.replaceChildren(...Array.from({ length: State.puzzle.mate }, (_, i) => {
        const row = document.createElement('div');
        row.className = 'dc-try';
        const got = State.rows[i] || '';
        const name = document.createElement('span');
        name.textContent = W.say('move_n', { n: i + 1 });
        const list = document.createElement('div');
        const more = !State.over && i === State.step ? ['next'] : got ? [] : ['k'];
        list.append(...[...got, ...more].map((c) => { const s = document.createElement('i'); s.className = `sq sq--${c}`; return s; }));
        row.append(name, list);
        return row;
      }));
      $('[data-task]').textContent = State.over ? W.say(State.over.s ? 'solved' : 'not_solved') : W.say(`blurb_chess_${State.puzzle.pos.turn}`, { n: State.puzzle.mate });
      $('[data-misses]').textContent = State.over ? '' : W.count('misses_left', MISSES - misses());
    }

    function render(still) {
      legal = State.over ? [] : genMoves(State.pos);
      nameSquares();
      drawMarks(still);
      drawTries();
      const button = $('[data-act="hint"]');
      button.disabled = State.busy || !!State.over || State.help > 1;
      button.querySelector('span').textContent = W.say(State.help ? 'hint_show' : 'hint');
      root.dataset.phase = State.over ? 'done' : 'on';
    }

    async function slide(move, drop) {
      const prev = State.pos;
      const next = applyMove(prev, move);
      const s = size();
      const el = els[move.from];
      const hit = move.ep ? move.to + (prev.turn === 'w' ? 8 : -8) : move.to;
      const victim = move.capture ? els[hit] : null;
      const a = px(at(move.from), s);
      const b = px(at(move.to), s);
      const spot = drop ? px(drop, s) : null;
      const runs = [];
      if (victim) els[hit] = null;
      els[move.from] = null;
      els[move.to] = el;
      if (victim) runs.push(Fx.capture({ layer, attackerEl: el, victimEl: victim, attacker: el.kind, victim: victim.kind, from: a, to: b, at: px(at(hit), s), drop: spot, size: s }));
      else runs.push(Fx.glide(el, spot || a, b, spot ? { ms: 130 } : undefined));
      if (move.castle) {
        const row = prev.turn === 'w' ? 56 : 0;
        const [r0, r1] = move.castle.toUpperCase() === 'K' ? [row + 7, row + 5] : [row, row + 3];
        els[r1] = els[r0];
        els[r0] = null;
        runs.push(Fx.glide(els[r1], px(at(r0), s), px(at(r1), s)));
      }
      State.pos = next;
      State.last = move;
      State.sel = -1;
      drawMarks();
      const { run } = State;
      await Promise.all(runs);
      if (run !== State.run) return false;
      lay(next);
      return true;
    }

    async function morph(pos) {
      const s = size();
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
        let close = 99;
        for (const [i, el] of spare) {
          const a = at(i);
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (el.kind === pos.b[sq] && d < close) { best = i; close = d; }
        }
        if (best >= 0) {
          els[sq] = spare.get(best);
          spare.delete(best);
          runs.push(Fx.glide(els[sq], px(at(best), s), px(b, s), { ms: 280 }));
          continue;
        }
        els[sq] = makePiece(pos.b[sq]);
        rest(els[sq], sq);
        els[sq].classList.add('is-in');
        pieces.append(els[sq]);
      }
      for (const el of spare.values()) el.classList.add('is-out');
      const { run } = State;
      await Promise.all([...runs, wait(220)]);
      if (run === State.run) lay(pos);
    }

    const save = () => daily.keep('chess', State.date, { step: State.step, rows: State.rows, hints: State.hints, help: State.help });
    const moved = (prev, m) => moveToSAN(prev, m, genMoves(prev));

    async function play(move, drop) {
      if (o.halt(begun())) return;
      const { run } = State;
      const back = State.pos;
      const lastBack = State.last;
      const left = State.puzzle.mate - State.step;
      const next = applyMove(back, move);
      const ends = genMoves(next).length === 0 && inCheck(next, next.turn);
      const right = Mate.uci(move) === State.puzzle.line[State.step * 2] || (left === 1 && ends);
      const san = moved(back, move);
      const row = State.rows[State.step] || '';
      State.busy = true;
      drawArrow(null);

      if (right) {
        State.rows[State.step] = row + (State.help ? 'y' : 'g');
        State.help = 0;
        const step = State.step++;
        if (left > 1) save();
        else commitEnd(true, Mate.uci(move));
        if (!(await slide(move, drop))) return;
        if (left === 1) { end(); return; }
        drawTries();
        const reply = Mate.move(State.pos, State.puzzle.line[step * 2 + 1]);
        const answer = W.say(`chess_right_${State.pos.turn}`, { move: san, reply: moved(State.pos, reply) });
        say(answer, 'good');
        await wait(260);
        if (run !== State.run || !(await slide(reply))) return;
        State.busy = false;
        say(`${answer} ${W.say(left === 2 ? 'chess_finish' : 'chess_go_on')}`, 'good');
        render();
        return;
      }

      State.rows[State.step] = `${row}r`;
      const out = misses() >= MISSES;
      if (out) commitEnd(false);
      else save();
      drawTries();
      say(W.say('chess_wrong', { move: san }), 'bad');
      const found = escape(next, left);
      if (!(await slide(move, drop))) return;
      const reply = await found;
      if (run !== State.run) return;
      const real = reply && !reply.stale && genMoves(State.pos).find((m) => Mate.uci(m) === Mate.uci(reply));
      if (real) {
        say(W.say(`chess_escape_${State.pos.turn}`, { move: san, reply: moved(State.pos, real) }), 'bad');
        await wait(160);
        if (run !== State.run || !(await slide(real))) return;
      } else if (reply && reply.stale) say(W.say('chess_stalemate', { move: san }), 'bad');
      await wait(800);
      if (run !== State.run) return;
      State.pos = back;
      State.last = lastBack;
      drawMarks();
      await morph(back);
      if (run !== State.run) return;
      if (out) { showLine(); return; }
      State.busy = false;
      render();
    }

    function notes(r) {
      let { pos } = State.puzzle;
      const list = [];
      played(State.puzzle, r).forEach((text, i) => {
        const m = Mate.move(pos, text);
        if (i % 2 === 0) list.push(moved(pos, m));
        pos = applyMove(pos, m);
      });
      return list;
    }

    function commitEnd(solved, last) {
      const rows = Array.from({ length: State.puzzle.mate }, (_, i) => State.rows[i] || 'k');
      State.over = { s: solved ? 1 : 0, r: rows.join('/'), m: misses(), x: State.hints, ...(solved && last !== State.puzzle.line.at(-1) ? { l: last } : {}) };
      State.kept = daily.finish('chess', State.date, State.over);
    }

    async function showLine() {
      const { run } = State;
      say(W.say('chess_out'), 'bad');
      await wait(500);
      for (const text of State.puzzle.line.slice(State.step * 2)) {
        if (run !== State.run) return;
        if (!(await slide(Mate.move(State.pos, text)))) return;
        await wait(420);
      }
      if (run === State.run) end();
    }

    async function end() {
      const { run } = State;
      State.busy = false;
      render();
      say(W.say(State.over.s ? 'chess_mate' : 'chess_mate_shown'), State.over.s ? 'good' : 'bad');
      await wait(Fx.reduced() ? 200 : 620);
      if (run !== State.run) return;
      if (!State.kept) { o.onLate(); return; }
      const same = State.kept.r === State.over.r;
      o.onEnd('chess', State.date, State.kept, same ? [...tries.querySelectorAll('.sq')] : null, notes(State.kept));
    }

    function hint() {
      if (!canMove() || State.help > 1 || o.halt(begun())) return;
      const m = wanted();
      if (State.help) {
        State.help = 2;
        say(`${moved(State.pos, m)}.`);
        drawArrow(m);
      } else {
        State.help = 1;
        State.hints++;
        State.tip = m.from;
        say(W.say('hint_piece', { piece: W.say(`the_${State.pos.b[m.from].toLowerCase()}`), square: sqName(m.from) }));
      }
      save();
      render();
    }

    function closePromo() {
      if (promo.hidden) return;
      promo.hidden = true;
      squares.querySelector(`[data-sq="${State.spot}"]`).focus({ preventScroll: true });
    }
    function openPromo(m) {
      promo.style.left = `${at(m.to).x * 12.5}%`;
      promo.replaceChildren(...['Q', 'R', 'B', 'N'].map((k) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.promo = k;
        b.setAttribute('aria-label', T[k]);
        b.innerHTML = Art.svg(State.pos.turn === 'w' ? k : k.toLowerCase());
        b.addEventListener('click', () => {
          closePromo();
          play(legal.find((x) => x.from === m.from && x.to === m.to && x.promo === k));
        });
        return b;
      }));
      promo.hidden = false;
      promo.firstChild.focus({ preventScroll: true });
    }
    function commit(m, drop) {
      State.sel = -1;
      if (m.promo) { lay(State.pos); drawMarks(); openPromo(m); } else play(m, drop);
    }

    function locate(e) {
      const r = pieces.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width * 8;
      const y = (e.clientY - r.top) / r.height * 8;
      return { x, y, sq: x >= 0 && y >= 0 && x < 8 && y < 8 ? from(Math.floor(x), Math.floor(y)) : -1 };
    }
    function held(e) {
      const p = locate(e);
      return { x: p.x - 0.5, y: p.y - 0.56 - (e.pointerType === 'touch' ? 0.42 : 0.06), h: 0.16 };
    }

    function pick(sq) {
      const p = State.pos.b[sq];
      if (p !== ' ' && colorOf(p) === State.pos.turn) {
        const again = State.sel === sq;
        State.sel = sq;
        drawMarks(again);
        return again ? 'again' : 'picked';
      }
      if (State.sel >= 0 && target(State.sel, sq)) return 'move';
      State.sel = -1;
      drawMarks();
      return '';
    }

    board.addEventListener('pointerdown', (e) => {
      if (e.button || !e.isPrimary || e.target.closest('.dc-promo')) return;
      if (!promo.hidden) { closePromo(); return; }
      if (!canMove()) return;
      const { sq } = locate(e);
      if (sq < 0) return;
      State.spot = sq;
      const got = pick(sq);
      if (!got) return;
      drag = { sq, id: e.pointerId, x: e.clientX, y: e.clientY, on: false, over: -1, again: got === 'again', tap: got === 'move', el: els[sq] };
      try { board.setPointerCapture(e.pointerId); } catch (err) { return; }
    });
    board.addEventListener('pointermove', (e) => {
      const d = drag;
      if (!d || d.id !== e.pointerId || d.tap) return;
      if (!d.on) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
        d.on = true;
        d.el.style.zIndex = 50;
        d.el.style.willChange = 'transform';
      }
      Fx.put(d.el, held(e), size());
      const { sq } = locate(e);
      const over = target(d.sq, sq) ? sq : -1;
      if (over !== d.over) { d.over = over; drawMarks(true); }
    });
    function up(e) {
      const d = drag;
      if (!d || d.id !== e.pointerId) return;
      drag = null;
      const { sq } = locate(e);
      const ok = e.type === 'pointerup';
      if (d.tap) {
        const m = ok && sq === d.sq && target(State.sel, sq);
        if (m) commit(m);
        return;
      }
      if (!d.on) {
        if (d.again && ok) { State.sel = -1; drawMarks(); }
        return;
      }
      const spot = held(e);
      const m = ok && target(d.sq, sq);
      if (m) { commit(m, spot); return; }
      const s = size();
      drawMarks(true);
      Fx.glide(d.el, px(spot, s), px(at(d.sq), s), { ms: 200 });
    }
    board.addEventListener('pointerup', up);
    board.addEventListener('pointercancel', up);
    ['contextmenu', 'selectstart', 'dragstart'].forEach((type) => board.addEventListener(type, (e) => e.preventDefault()));

    const active = () => State.live && !State.over;
    function step(way) {
      const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[way];
      const p = at(State.spot);
      if (p.x + dx < 0 || p.y + dy < 0 || p.x + dx > 7 || p.y + dy > 7) return;
      State.spot = from(p.x + dx, p.y + dy);
      nameSquares();
      drawMarks(true);
      squares.querySelector(`[data-sq="${State.spot}"]`).focus({ preventScroll: true });
    }
    function press() {
      if (!canMove()) return;
      const got = pick(State.spot);
      if (got === 'move') commit(target(State.sel, State.spot));
      else if (got === 'again') { State.sel = -1; drawMarks(); }
    }
    function release() {
      if (!promo.hidden) closePromo();
      State.sel = -1;
      drawMarks(true);
    }
    function turnPromo(way) {
      const list = [...promo.children];
      const i = list.indexOf(document.activeElement);
      list[(i + (way === 'up' || way === 'left' ? list.length - 1 : 1)) % list.length].focus({ preventScroll: true });
    }

    function key(e) {
      if (!active()) return false;
      const k = e.key.toLowerCase();
      const way = { arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down' }[k];
      if (!promo.hidden) {
        if (k === 'escape') { release(); return true; }
        if (way) { turnPromo(way); return true; }
        return false;
      }
      if (k === 'escape' && State.sel >= 0) { release(); return true; }
      if (k === 'h' && !e.repeat) { hint(); return true; }
      if (way && (squares.contains(e.target) || e.target === document.body)) { step(way); return true; }
      if (!squares.contains(e.target) || (k !== 'enter' && k !== ' ')) return false;
      if (!e.repeat) press();
      return true;
    }
    function pad(name, way) {
      if (!active()) return false;
      if (!promo.hidden) {
        if (way) turnPromo(way);
        else if (name === 'a') document.activeElement.click();
        else if (name === 'b') release();
        else return false;
        return true;
      }
      if (way) step(way);
      else if (name === 'a') press();
      else if (name === 'b') release();
      else if (name === 'y') hint();
      else return false;
      return true;
    }
    root.addEventListener('click', (e) => { if (e.target.closest('[data-act="hint"]')) hint(); });
    squares.addEventListener('focusin', (e) => {
      const el = e.target.closest('.cb-sq');
      if (el && Number(el.dataset.sq) !== State.spot) { State.spot = Number(el.dataset.sq); drawMarks(true); }
    });

    function aim() {
      if (!coarse.matches) squares.querySelector(`[data-sq="${State.spot}"]`).focus({ preventScroll: true });
    }

    const sane = (p, mate) => !!p && Number.isInteger(p.step) && p.step >= 0 && p.step < mate && Array.isArray(p.rows) && p.rows.length <= p.step + 1 && p.rows.every((r) => /^[gyr]*$/.test(r)) && p.rows.join('').split('r').length <= MISSES;

    async function open(puzzle) {
      Fx.cancelAll();
      const run = ++State.run;
      const done = daily.result('chess', puzzle.date);
      const raw = daily.take('chess', puzzle.date);
      const kept = !done && sane(raw, puzzle.mate) ? raw : null;
      Object.assign(State, { date: puzzle.date, puzzle, step: 0, rows: [], help: 0, hints: 0, sel: -1, busy: true, live: true, over: done, kept: done, flip: puzzle.pos.turn === 'b', pos: puzzle.before, last: null });
      drag = null;
      promo.hidden = true;
      drawArrow(null);
      els = [];
      pieces.replaceChildren();
      if (done || kept) {
        let { pos } = puzzle;
        let last = puzzle.setup;
        for (const text of done ? played(puzzle, done) : puzzle.line.slice(0, kept.step * 2)) { last = Mate.move(pos, text); pos = applyMove(pos, last); }
        Object.assign(State, { pos, last, rows: done ? done.r.split('/') : kept.rows.slice(), step: done ? puzzle.mate : kept.step, busy: false });
        if (kept) Object.assign(State, { hints: kept.hints > 0 ? kept.hints : 0, help: [0, 1, 2].includes(kept.help) ? kept.help : 0 });
        State.spot = findKing(pos, puzzle.pos.turn);
        if (State.help) State.tip = wanted().from;
        lay(pos);
        render(true);
        if (State.help > 1) drawArrow(wanted());
        say(done ? '' : W.say('chess_back'));
        if (done) o.onEnd('chess', puzzle.date, done, null, notes(done));
        else aim();
        return;
      }
      State.spot = findKing(puzzle.pos, puzzle.pos.turn);
      lay(puzzle.before);
      render(true);
      say(W.say(`chess_first_${puzzle.before.turn}`, { move: moved(puzzle.before, puzzle.setup) }));
      Fx.warm(pieces, size());
      await wait(Fx.reduced() ? 200 : 640);
      if (run !== State.run || !(await slide(puzzle.setup))) return;
      State.busy = false;
      render();
      aim();
    }

    function close() {
      Fx.cancelAll();
      State.live = false;
      State.run++;
      promo.hidden = true;
    }

    new ResizeObserver(() => {
      const s = o.room(stage);
      board.style.setProperty('--b', `${Math.floor(Math.max(200, Math.min(s.w, s.h, 560)) / 8) * 8}px`);
    }).observe(stage);

    function check() {
      const wrong = [];
      const seen = new Array(64).fill(' ');
      const r = pieces.getBoundingClientRect();
      for (const art of board.querySelectorAll('.cb-pieces [data-piece]')) {
        const box = art.closest('.pc').getBoundingClientRect();
        const x = (box.left + box.width / 2 - r.left) / r.width * 8;
        const y = (box.top + box.height / 2 - r.top) / r.height * 8;
        const sq = from(Math.floor(x), Math.floor(y));
        if (Math.max(Math.abs(x % 1 - 0.5), Math.abs(y % 1 - 0.5)) * r.width / 8 > 0.5) wrong.push(`${art.dataset.piece} off centre on ${sqName(sq)}`);
        if (seen[sq] !== ' ') wrong.push(`two on ${sqName(sq)}`);
        seen[sq] = art.dataset.piece;
      }
      if (!State.busy) State.pos.b.forEach((p, sq) => { if (seen[sq] !== p) wrong.push(`${sqName(sq)}: ${seen[sq]} not ${p}`); });
      if (!State.busy && layer.children.length) wrong.push('effects left on');
      return { wrong, busy: State.busy, step: State.step, rows: State.rows.slice(), hints: State.hints, misses: misses(), over: State.over, size: r.width, begun: begun() };
    }

    return { open, close, pause() {}, key, pad, save() {}, check, begun, over: () => !!State.over, board: () => board, clear() {}, state: State, play: (text) => { const m = canMove() && Mate.move(State.pos, text); if (m) play(m); return !!m; } };
  }

  function thumb(puzzle, r) {
    let { pos } = puzzle;
    const flip = pos.turn === 'b';
    if (r) for (const text of played(puzzle, r)) pos = applyMove(pos, Mate.move(pos, text));
    const parts = [];
    for (let v = 0; v < 64; v++) {
      const p = pos.b[flip ? 63 - v : v];
      parts.push(`<i class="${(v % 8 + Math.floor(v / 8)) % 2 ? 'dark' : 'light'}">${p === ' ' ? '' : Art.svg(p)}</i>`);
    }
    return `<div class="dy-thumb dy-thumb--chess" aria-hidden="true">${parts.join('')}</div>`;
  }

  window.DailyChess = { mount, thumb };
})();
