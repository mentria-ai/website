(() => {
  'use strict';
  const Shell = window.TablesShell;
  const { T, $, all, fill, app, params, say, note, quiet, pills, hits, card, dismiss } = Shell;
  const Rules = window.BackgammonRules;
  const Board = window.BackgammonBoard;
  const Match = window.BackgammonMatch;
  const Bot = window.BackgammonBot;
  const Dice = window.TablesDice;
  const Art = window.TablesArt;
  const { Clock, wait, calm } = window.TablesFx;
  const { BAR } = Board;
  const Play = window.TABLES_PLAY;
  const P = Play.strings;
  const LEVELS = [T.level_0, T.level_1, T.level_2];
  const filming = params.get('replay') === 'race';
  Shell.S.filming = filming;

  const S = { m: null, mode: 'computer', level: 1, to: 3, cube: false, mirror: false, labels: true, single: true, auto: false, run: 0, phase: 'wait', picked: 0, ways: new Map(), hint: null, seat: 0, blank: false, local: null, going: false };
  const brain = Shell.engine([Bot.source()], Bot);
  const cup = Shell.engine([Dice.source()], { toss: Dice.toss });
  const gate = new window.TurnGate(() => Clock.rate);
  const board = new window.BackgammonView.Board($('board'), { toss: (room) => cup.ask('toss', room) });
  $('board').prepend(board.canvas);

  const die = () => 1 + Math.floor(Math.random() * 6);
  const pair = () => {
    const a = die();
    let b = die();
    while (a === b) b = die();
    return [a, b];
  };
  const cast = {
    dice: () => [die(), die()],
    steps: () => brain.ask('finish', S.m.turn.at, state().seat, S.m.turn.left, S.level)
  };
  const human = (seat) => !filming && (S.mode === 'pair' || seat === 0);
  const online = () => S.mode === 'online';
  const friend = () => (mode.table ? mode.friend.nameOf(1 - mode.friend.mine) : P.panel.friend);
  const nameOf = (seat) => (S.mode === 'pair' ? [T.cyan, T.pink][seat] : !seat ? T.you : online() ? friend() : T.the_computer);
  const state = () => S.m.state;
  const over = () => Rules.turn(state()) < 0;
  const begun = () => !S.blank && !over() && (S.m.log.length > 0 || !!(S.m.turn && S.m.turn.steps.length));
  const live = (id) => id === S.run;
  const points = (n) => (n === 1 ? T.point_one : fill(T.point_other, { n }));

  const saves = Shell.saves('backgammon', reopen);
  const save = () => { if (!online()) saves.put(Match.encode(S.m, { mode: S.mode })); };
  const keepSettings = () => Shell.set('tools', 'backgammon_set', { mode: online() ? S.local.mode : S.mode, level: S.level, to: S.to, cube: S.cube, mirror: S.mirror, labels: S.labels, single: S.single, auto: S.auto });

  function place(el, seat, far) {
    const { g } = board;
    if (!g) return;
    const right = ((seat === 0) !== g.mirror) !== !!far;
    Object.assign(el.style, { left: `${board.ox + ((right ? g.fields[1] : g.fields[0]) + 3.07) * g.u}px`, top: `${board.oy + g.mid * g.u}px`, maxWidth: `${6 * g.u}px` });
  }
  function ask(list, seat, far = false) {
    S.asked = { seat, far };
    pills(list.map(([label, act, main]) => [label, () => { if (!gate.press()) act(); }, main]), seat);
    place($('pills'), seat, far);
  }
  function tell(text, { seat = S.seat, far = true, ms = 0 } = {}) {
    S.told = { seat, far, ms };
    place($('note'), seat, far);
    note(text, ms);
  }
  const lasting = () => $('note').classList.contains('is-on') && !S.told.ms;
  function hear(name, text) {
    const line = `${name}: ${text}`;
    if (!lasting() && !Shell.cardOpen()) tell(line.length > 90 ? `${line.slice(0, 88).trimEnd()}\u2026` : line, { seat: 0, far: true, ms: 4000 });
    say(line);
  }

  function stateText(seat) {
    if (S.blank) return '';
    if (online() && mode.table) {
      const F = mode.friend;
      const news = F.stateOf(seat ? 1 - F.mine : F.mine);
      if (news) return news;
      if (seat && seat === S.seat && !over() && state().phase !== 'open' && !mode.table.result) return S.m.turn ? T.to_move : state().phase === 'answer' ? T.thinking : T.to_roll;
    }
    if (seat !== S.seat || over() || state().phase === 'open' || Shell.S.held) return '';
    if (!human(seat)) return S.phase === 'think' && !filming ? T.thinking : '';
    if (S.phase === 'roll') return S.mode === 'pair' ? T.to_roll : T.your_roll;
    if (['move', 'fly', 'undo'].includes(S.phase)) return S.mode === 'pair' ? T.to_move : T.your_move;
    return '';
  }

  function drawBars() {
    const s = state();
    for (const seat of [0, 1]) {
      const bar = $(seat ? 'bar-top' : 'bar-bot');
      const put = (q, text) => { bar.querySelector(q).textContent = text; };
      bar.classList.toggle('is-turn', !S.blank && !over() && s.phase !== 'open' && S.seat === seat && !(online() && mode.table && mode.table.result));
      put('.pb-name', S.mode === 'computer' && seat ? `${T.computer} \u00b7 ${LEVELS[S.level]}` : nameOf(seat));
      put('.pb-state', stateText(seat));
      put('.pb-pips', fill(T.pips, { n: Board.pips(board.at, seat) }));
      put('.pb-score', s.to > 1 ? `${s.score[seat]}/${s.to}` : '');
    }
    const other = online() && mode.table ? mode.friend.others[0] : null;
    $('bar-top').classList.toggle('is-friend', !!other && other.kind === 'friend');
    $('bar-top').classList.toggle('is-here', !!other && other.here);
    const s0 = summary();
    if ($('summary').textContent !== s0) $('summary').textContent = s0;
  }

  function summary() {
    const { at } = board;
    const own = S.mode === 'pair' ? state().seat : 0;
    return [0, 1].map((seat) => {
      const list = [];
      if (Board.count(at, seat, BAR) > 0) list.push(fill(T.sum_bar, { k: Board.count(at, seat, BAR) }));
      for (let n = 24; n > 0; n--) {
        const k = Board.count(at, seat, seat === own ? n : 25 - n);
        if (k > 0) list.push(fill(T.sum_point, { k, n }));
      }
      if (at[Board.OFF + seat]) list.push(fill(T.sum_off, { k: at[Board.OFF + seat] }));
      return `${nameOf(seat)}: ${list.join(', ')}`;
    }).join('. ');
  }

  function sayTurn(seat) {
    const { text } = Match.rows(S.m).at(-1);
    const heard = seat && S.mode !== 'pair' ? text.replace(/(^|[ /])(\d+)/g, (all, lead, n) => lead + (25 - n)) : text;
    say(`${nameOf(seat)}: ${heard || T.row_none}.`);
  }

  function drawList() {
    const host = $('list');
    const rows = Match.rows(S.m);
    host.textContent = '';
    if (!rows.length) {
      const p = document.createElement('p');
      p.textContent = T.no_moves;
      host.append(p);
      return;
    }
    const table = document.createElement('table');
    const line = (cells, tag = 'td', cls = '') => {
      const tr = document.createElement('tr');
      tr.className = cls;
      tr.append(...cells.map((c) => {
        const el = document.createElement(c === '' ? 'td' : tag);
        if (el.tagName === 'TH') el.scope = 'col';
        if (c && c.dice) {
          const b = document.createElement('b');
          b.textContent = c.dice;
          el.append(b);
        }
        el.append(c && c.text !== undefined ? c.text : c || '');
        return el;
      }));
      return tr;
    };
    const caption = document.createElement('caption');
    caption.textContent = T.moves;
    const head = document.createElement('thead');
    head.append(line(['', S.mode === 'pair' ? T.cyan : T.you, S.mode === 'pair' ? T.pink : online() ? friend() : T.computer], 'th'));
    const body = document.createElement('tbody');
    let game = 0;
    let n = 0;
    let row = null;
    for (const r of rows) {
      if (r.game !== game) {
        game = r.game;
        n = 0;
        row = null;
        if (state().to > 1) {
          const tr = line([''], 'td', 'is-game');
          tr.firstChild.colSpan = 3;
          tr.firstChild.textContent = fill(T.game_n, { n: game });
          body.append(tr);
        }
      }
      const text = { move: r.text || T.row_none, double: fill(T.row_double, { n: r.text }), take: T.row_take, pass: T.row_pass }[r.kind];
      if (!row || row.cells[r.seat + 1].dataset.full || (r.seat === 0 && row.cells[2].dataset.full)) {
        row = line([String(++n), '', '']);
        body.append(row);
      }
      const cell = line([{ dice: r.dice, text }]).firstChild;
      row.cells[r.seat + 1].replaceChildren(...cell.childNodes);
      row.cells[r.seat + 1].dataset.full = '1';
    }
    table.append(caption, head, body);
    host.append(table);
    host.scrollTop = host.scrollHeight;
  }

  function drawChrome() {
    app.dataset.mode = S.mode;
    app.dataset.stepped = filming || (begun() && !Shell.S.held && !Shell.settingsOpen() && !Shell.cardOpen()) ? '1' : '0';
    Shell.press(all('[data-mode]', $('modes')), (b) => b.dataset.mode === S.mode);
    Shell.press(all('[data-level]', app), (b) => +b.dataset.level === S.level);
    Shell.press(all('[data-to]', app), (b) => +b.dataset.to === S.to);
    Shell.press(all('[data-home]', app), (b) => (b.dataset.home === 'left') === S.mirror);
    all('[data-switch]', app).forEach((b) => b.setAttribute('aria-checked', S[b.dataset.switch]));
    $('levels').hidden = S.mode !== 'computer';
    all('[data-for="computer"]', app).forEach((el) => { el.hidden = S.mode !== 'computer'; });
    const act = (name) => document.querySelector(`#actions [data-act="${name}"]`);
    act('undo').disabled = !canUndo();
    act('hint').disabled = S.phase !== 'move';
    const table = online() ? mode.table : null;
    act('hint').hidden = online();
    act('resign').hidden = !online();
    act('resign').disabled = !table || !table.state || !!table.result || table.phase !== 'playing' || !!table.elsewhere || table.givenAway;
    act('new').disabled = online() && !table;
    all('[data-for="solo"]', app).forEach((el) => { el.hidden = online(); });
    const talking = table && !['waiting', 'lobby'].includes(table.phase);
    app.dataset.table = talking ? '1' : '0';
    for (const id of ['tab-online', 'online-h']) if ($(id).textContent !== (talking ? P.panel.chat : P.mode)) $(id).textContent = talking ? P.panel.chat : P.mode;
    const n = mode.waiting();
    $('mode-count').textContent = n && !online() ? n : '';
    drawAgain();
  }

  const spent = (b) => b.getAttribute('aria-disabled') === 'true';
  function drawAgain() {
    const b = $('card') && $('card').querySelector('[data-again]');
    const t = mode.table;
    if (!b || !t) return;
    const asked = t.asked('again') || !!t.k.then;
    const now = asked && !spent(b);
    b.setAttribute('aria-disabled', asked);
    b.textContent = asked ? P.ask.again_sent : t.offered('again') >= 0 ? P.ask.accept : P.ask.again_offer;
    if (!now) return;
    Shell.cardNews('');
    say(P.ask.again_sent);
  }

  function render() {
    drawBars();
    drawChrome();
  }

  function syncCube() {
    const s = state();
    board.cube = s.cube && s.to > 1 && s.crawford !== 1 ? { value: s.value === 1 ? 64 : s.value, owner: s.owner } : null;
    Clock.touch(board);
  }

  const canUndo = () => !!(S.m.turn && S.m.turn.past.length && human(state().seat) && ['move', 'fly', 'done', 'undo'].includes(S.phase));

  function halt() {
    S.run++;
    gate.open();
    S.picked = 0;
    S.ways = new Map();
    S.hint = null;
    S.phase = 'wait';
    drag.end();
    brain.hush();
    Clock.drop(board);
    board.mark({}, true);
    quiet();
    pills([]);
    hits([]);
    dismiss();
  }

  function lay() {
    const s = state();
    const { turn } = S.m;
    S.seat = s.seat;
    board.dim = [1, 1];
    board.set(turn ? turn.at : s.at);
    board.dice = [];
    if (turn) {
      board.place(s.seat, turn.dice);
      board.light(turn.left, true);
    }
    syncCube();
  }

  function start() {
    halt();
    lay();
    drawList();
    render();
    if (over() || state().phase === 'open') showCard();
    else if (!Shell.S.held) carryOn();
  }

  function carryOn() {
    if (state().roll && !S.m.turn.steps.length) open();
    else next();
  }

  function newMatch() {
    halt();
    Shell.hold(false);
    S.m = Match.create({ options: { to: S.to, cube: S.cube }, opening: pair() });
    save();
    keepSettings();
    begin();
  }

  async function begin() {
    const id = S.run;
    S.seat = state().seat;
    board.dim = [1, 1];
    board.dice = [];
    syncCube();
    drawList();
    render();
    await board.morph(state().at);
    if (!live(id)) return;
    render();
    open();
  }

  async function open() {
    const id = S.run;
    const s = state();
    const [a, b] = s.roll;
    const first = S.mode === 'pair' ? fill(T.open_two, { a, b }) : fill(T.open_you, { a, b });
    const who = S.mode === 'computer' && !s.seat ? T.start_you : fill(T.start_name, { name: nameOf(s.seat) });
    tell(`${first}\n${who}${s.crawford === 1 ? `\n${T.note_crawford}` : ''}`);
    await board.roll(s.seat, s.seat ? [b, a] : [a, b]);
    if (!live(id)) return;
    await wait(human(s.seat) ? 400 : 900);
    if (live(id)) play(null, true);
  }

  function next() {
    const s = state();
    if (online() && s.seat && s.phase !== 'open' && !over()) { theirs(); return; }
    if (S.mode === 'pair' && s.seat !== S.seat) gate.close();
    S.seat = s.seat;
    S.phase = 'wait';
    if (over() || s.phase === 'open') { finish(); return; }
    if (s.phase === 'answer') answer();
    else if (S.m.turn) play();
    else if (human(s.seat)) offerRoll();
    else botRoll();
    render();
  }

  function offerRoll() {
    const s = state();
    S.phase = 'roll';
    const list = [[T.roll, throwDice, true]];
    if (s.crawford === 1 && S.m.list.filter((row) => row.game === s.game).length < 3) tell(T.note_crawford);
    if (s.phase === 'choose') list.push([fill(T.double_to, { n: s.value * 2 }), double]);
    ask(list, s.seat);
  }

  async function botRoll() {
    const id = S.run;
    if (state().phase === 'choose') {
      S.phase = 'think';
      const [yes] = await Promise.all([brain.ask('doubles', state()), wait(260)]);
      if (!live(id)) return;
      if (yes) { double(); return; }
    } else await wait(260);
    if (live(id)) throwDice();
  }

  async function throwDice() {
    if (online()) { throwTogether(); return; }
    const id = S.run;
    const s = state();
    pills([]);
    quiet();
    S.phase = 'wait';
    if (s.phase === 'choose') Match.add(S.m, 'R');
    const dice = cast.dice();
    Match.throwDice(S.m, dice);
    save();
    render();
    say(fill(T.say_roll, { name: nameOf(s.seat), a: dice[0], b: dice[1] }));
    const idea = human(s.seat) ? null : cast.steps();
    await board.roll(s.seat, dice);
    if (live(id)) play(idea);
  }

  function play(idea, keep) {
    const id = S.run;
    const s = state();
    if (!Match.legal(S.m).length && !S.m.turn.steps.length) { stuck(); return; }
    if (human(s.seat)) {
      if (!keep) quiet();
      offer();
      return;
    }
    S.phase = 'think';
    render();
    Promise.all([idea || cast.steps(), wait(200)]).then(([steps]) => {
      if (live(id) && steps) botMove(steps);
    });
  }

  async function stuck() {
    const id = S.run;
    const { seat } = state();
    S.phase = 'wait';
    render();
    tell(Board.count(S.m.turn.at, seat, BAR) > 0 ? T.note_shut : T.note_none);
    if (online()) { sendTurn(() => wait(1500)); return; }
    Match.close(S.m);
    save();
    await wait(1500);
    if (live(id)) pass();
  }

  async function botMove(steps) {
    const id = S.run;
    if (!(await filmMoves(steps))) return;
    await wait(420);
    if (live(id)) pass();
  }

  async function filmMoves(steps) {
    const id = S.run;
    const { seat } = state();
    const at = S.m.turn.at.slice();
    const left = S.m.turn.left.slice();
    const films = steps.map(([from, to]) => {
      const [step] = Match.step(S.m, from, to) || [];
      const i = left.indexOf(step.die);
      left.splice(i, 1);
      return { from, to, hit: Board.apply(at, seat, from, to), left: left.slice() };
    });
    Match.close(S.m);
    save();
    quiet();
    S.phase = 'wait';
    for (const f of films) {
      board.light(f.left);
      await board.move(seat, f);
      if (!live(id)) return false;
      drawBars();
      await wait(f.hit ? 240 : 70);
      if (!live(id)) return false;
    }
    sayTurn(seat);
    return true;
  }

  async function pass() {
    const id = S.run;
    S.phase = 'wait';
    pills([]);
    hits([]);
    quiet();
    board.mark({}, true);
    drawList();
    render();
    await board.clearDice();
    if (live(id) && !online()) next();
  }

  function offer(keep) {
    const { seat } = state();
    const list = Match.legal(S.m);
    S.picked = 0;
    S.hint = null;
    S.ways = new Map();
    if (!list.length) { settle(); return; }
    S.phase = 'move';
    pills([]);
    render();
    if (list[0].from === BAR) { pick(BAR); return; }
    board.mark({ seat, can: [...new Set(list.map((s) => s.from))] });
    drawHits(keep);
  }

  async function settle() {
    const id = S.run;
    const { seat } = state();
    board.mark({}, true);
    hits([]);
    if (Board.home(S.m.turn.at, seat)) {
      if (online()) { sendTurn(flown); return; }
      Match.close(S.m);
      save();
      S.phase = 'wait';
      render();
      await flown();
      if (live(id)) pass();
      return;
    }
    S.phase = 'done';
    render();
    if (!S.auto) { ask([[T.done, done, true]], seat, true); return; }
    const { steps } = S.m.turn;
    await wait(700);
    if (live(id) && S.phase === 'done' && S.m.turn && S.m.turn.steps === steps) done();
  }

  async function flown() {
    while (Clock.busy(board)) await wait(30);
  }

  async function done() {
    const id = S.run;
    if (S.phase !== 'done') return;
    const { seat } = state();
    if (online()) { sendTurn(flown); return; }
    const text = Match.close(S.m);
    if (!text) return;
    save();
    S.phase = 'wait';
    sayTurn(seat);
    pills([]);
    await flown();
    if (live(id)) pass();
  }

  function label(r) {
    const { seat } = state();
    if (r === BAR) return T.label_bar;
    if (r === 0) return T.label_off;
    const n = Board.count(S.m.turn.at, seat, r);
    return fill(n > 0 ? T.label_mine : n < 0 ? T.label_theirs : T.label_empty, { n: r, k: Math.abs(n) });
  }

  function drawHits(keep) {
    if (S.phase !== 'move') { hits([]); return; }
    const { seat } = state();
    const from = new Set(Match.legal(S.m).map((s) => s.from));
    const list = [...new Set([...from, ...S.ways.keys()])].sort((a, b) => b - a);
    hits(list.map((r) => ({
      key: String(r), area: board.area(seat, r), grab: from.has(r) ? board.grab(seat, r) : null,
      label: [label(r)].concat(S.ways.has(r) ? T.label_here : r === S.picked ? T.label_up : []).join(', ')
    })), keep);
  }

  function pick(r) {
    const { seat } = state();
    if (S.picked && S.picked !== r) board.lift(board.top(seat, S.picked), false);
    S.picked = r;
    S.hint = null;
    if (!r) { offer(); return; }
    S.ways = Match.reach(S.m, r);
    board.lift(board.top(seat, r), true);
    board.mark({ seat, can: [...new Set(Match.legal(S.m).map((s) => s.from))], picked: r, to: [...S.ways].map(([to, w]) => ({ r: to, hit: w.path[w.path.length - 1].hit })) });
    drawHits();
  }

  async function go(to, from = null) {
    const way = S.ways.get(to);
    if (!way) return false;
    if (way.two) { tell(T.note_two_ways, { ms: 3200 }); return false; }
    const id = S.run;
    const { seat } = state();
    const start = S.picked;
    const path = Match.step(S.m, start, to);
    save();
    quiet();
    S.picked = 0;
    S.ways = new Map();
    S.phase = 'fly';
    drawChrome();
    board.mark({}, true);
    const left = [S.m.turn.left];
    for (let k = path.length - 1; k > 0; k--) left.unshift(left[0].concat(path[k].die));
    for (let k = 0; k < path.length; k++) {
      board.light(left[k]);
      const flight = board.move(seat, path[k], { from: k ? null : from });
      if (k === path.length - 1) break;
      hits([]);
      await flight;
      if (!live(id)) return true;
    }
    offer(String(to));
    drawBars();
    if (S.phase === 'move' || (S.phase === 'done' && !S.auto)) sayStep(start, to, path.some((s) => s.hit));
    return true;
  }

  function sayStep(from, to, hit) {
    const text = from === BAR ? fill(T.say_enter, { b: to }) : to === 0 ? fill(T.say_off, { a: from }) : fill(T.say_step, { a: from, b: to });
    say(hit ? `${text}. ${T.say_hit}` : text);
  }

  function single() {
    if (S.single && S.picked && S.picked !== BAR && S.ways.size === 1) go([...S.ways.keys()][0]);
  }

  function choose(r) {
    if (S.phase !== 'move') return;
    if (S.hint) clearHint();
    if (S.picked && S.ways.has(r)) { go(r); return; }
    if (r === S.picked) { if (r !== BAR) pick(0); return; }
    if (!Match.legal(S.m).some((s) => s.from === r)) return;
    pick(r);
    single();
  }

  async function undo() {
    if (!canUndo()) return;
    const id = ++S.run;
    Match.back(S.m);
    save();
    S.phase = 'undo';
    brain.hush();
    Clock.drop(board);
    pills([]);
    hits([]);
    quiet();
    board.mark({}, true);
    board.light(S.m.turn.left);
    render();
    await board.morph(S.m.turn.at);
    if (!live(id)) return;
    offer();
    say(T.say_undo);
  }

  async function hint() {
    if (S.phase !== 'move' || Shell.S.held || online()) return;
    const id = S.run;
    const { turn } = S.m;
    const n = turn.steps.length;
    const steps = await brain.ask('finish', turn.at, state().seat, turn.left, 2);
    if (!live(id) || S.phase !== 'move' || !steps || S.m.turn !== turn || turn.steps.length !== n || !steps.length) return;
    const { seat } = state();
    if (S.picked) board.lift(board.top(seat, S.picked), false);
    S.picked = 0;
    S.ways = new Map();
    const [from, to] = steps[0];
    S.hint = { from, to, hit: to > 0 && Board.count(turn.at, seat, to) === -1 };
    board.mark({ seat, hint: [S.hint] });
    drawHits(String(from));
    tell(Match.notation(turn.at, seat, steps));
  }
  function clearHint() {
    S.hint = null;
    quiet();
    const list = Match.legal(S.m);
    if (list[0].from === BAR) pick(BAR);
    else board.mark({ seat: state().seat, can: [...new Set(list.map((s) => s.from))] }, true);
  }

  function double() {
    pills([]);
    if (online()) { put({ kind: 'double' }, 'D'); return; }
    Match.add(S.m, 'D');
    save();
    drawList();
    next();
  }

  async function answer() {
    const id = S.run;
    const s = state();
    const n = s.value * 2;
    if (human(s.seat)) {
      tell([fill(T.note_doubles, { name: nameOf(1 - s.seat), n }), fill(T.take_cost, { points: points(n) }), fill(T.drop_cost, { points: points(s.value) })].join('\n'), { seat: 1 - s.seat, far: false });
      ask([[T.take, () => reply('T'), true], [T.drop, () => reply('P')]], s.seat);
      return;
    }
    tell(T.note_deciding, { seat: 0, far: true });
    const [yes] = await Promise.all([brain.ask('takes', s), wait(900)]);
    if (!live(id) || yes === null) return;
    tell(yes ? fill(T.note_takes, { n }) : T.note_drops, { seat: 0, far: true });
    reply(yes ? 'T' : 'P', yes ? 1500 : 1100);
  }

  async function reply(text, ms = 0) {
    const id = S.run;
    pills([]);
    if (!ms) quiet();
    if (online()) { put({ kind: text === 'T' ? 'take' : 'pass' }, text); return; }
    Match.add(S.m, text);
    save();
    syncCube();
    drawList();
    render();
    if (ms && text === 'P') await wait(ms);
    if (!live(id)) return;
    next();
    if (ms && text === 'T') setTimeout(() => { if (live(id)) quiet(); }, ms);
  }

  async function finish() {
    const id = S.run;
    const { last } = state();
    S.phase = 'over';
    render();
    await Promise.all([board.clearDice(), board.fade(1 - last.winner, 0)]);
    if (!live(id)) return;
    await wait(160);
    if (live(id)) showCard();
  }

  function showCard() {
    const s = state();
    const { winner, points: n, how } = s.last;
    const you = S.mode !== 'pair' && !winner;
    S.phase = 'over';
    board.dim[1 - winner] = 0;
    const title = over() && s.to > 1 ? (you ? T.match_you : fill(T.match_name, { name: nameOf(winner) })) : you ? T.win_you : fill(T.win_name, { name: nameOf(winner) });
    const kind = { off: '', gammon: T.kind_gammon, backgammon: T.kind_backgammon, passed: T.kind_passed }[how];
    let line = kind ? `${kind}, ${points(n)}` : s.to > 1 ? points(n) : fill(T.ahead, { n: Board.pips(s.at, 1 - winner) });
    if (online() && !over() && s.seat) line = `${line}. ${fill(T.friend_opens, { name: friend() })}`;
    const main = online() ? onlineMain() : over() ? [T.new_game, newMatch, true] : [T.next_game, nextGame, true];
    const see = () => {
      dismiss();
      if (main && !main[3]) ask([main], 0);
      drawChrome();
    };
    card({
      tone: winner, title, line, close: see,
      stats: s.to > 1 ? [0, 1].map((seat) => [S.mode === 'computer' && seat ? T.computer : nameOf(seat), s.score[seat], seat === winner]) : [],
      buttons: main ? [main, [T.see_board, see]] : [[T.see_board, see]]
    });
    markAgain(main);
    drawChrome();
    say(`${title}. ${line}.`);
    if (filming) wait(2600).then(() => { app.dataset.replay = 'done'; });
  }

  function nextGame() {
    if (online()) { openTogether(); return; }
    halt();
    Match.add(S.m, 'O', pair());
    save();
    begin();
  }

  const settled = (key) => ({ to: S.to, cube: S.cube }[key]);
  async function change(key, value) {
    if (settled(key) === value) return;
    if (begun() && !(await Shell.sure(T.ask_set))) { drawChrome(); return; }
    S[key] = value;
    newMatch();
  }
  async function fresh() {
    if (online()) { another(); return; }
    if (!begun() || await Shell.sure(T.ask_new)) newMatch();
  }

  function setMode(to) {
    if (to === S.mode) {
      if (online()) Shell.openTab('online');
      return;
    }
    if (to === 'online') { goOnline(null); return; }
    if (online()) goHome();
    if (to === S.mode) { start(); return; }
    Shell.set('tools', 'board_players', to);
    S.mode = to;
    Shell.hold(false);
    keepSettings();
    save();
    start();
  }
  function setLevel(level) {
    if (level === S.level) return;
    S.level = level;
    keepSettings();
    render();
    if (S.phase === 'think' && !Shell.S.held) {
      S.run++;
      brain.hush();
      next();
    }
  }

  function set(d) {
    if (d.mode) setMode(d.mode);
    else if (d.level) setLevel(+d.level);
    else if (d.to) change('to', +d.to);
    else if (d.home) {
      S.mirror = d.home === 'left';
      board.mirror = S.mirror;
      keepSettings();
      board.layout();
      drawChrome();
    } else if (d.switch === 'cube') change('cube', !S.cube);
    else if (d.switch) {
      S[d.switch] = !S[d.switch];
      keepSettings();
      if (d.switch === 'labels') {
        board.labels = S.labels;
        board.refresh();
      }
      if (d.switch === 'auto' && S.auto && S.phase === 'done') done();
      drawChrome();
    }
  }

  function goOnline(id) {
    if (!online()) {
      halt();
      S.local = { m: S.m, mode: S.mode, to: S.to, cube: S.cube, held: Shell.S.held };
      Shell.S.apart = true;
      Shell.hold(false);
      S.mode = 'online';
      say('');
      empty();
    }
    Shell.openTab('online', !id);
    mode.enter(id);
  }
  function goHome() {
    halt();
    const { m, mode: was, to, cube, held } = S.local;
    Object.assign(S, { m, mode: was, to, cube, local: null, blank: false, going: false });
    mode.quit();
    Shell.openTab('list', false);
    Shell.openSheet(false);
    Shell.S.apart = false;
    Shell.hold(held);
    setTimeout(saves.check);
  }

  function empty() {
    halt();
    S.m = Match.create({ options: { to: 1 }, opening: [1, 2] });
    S.m.turn = null;
    S.m.state.roll = null;
    S.blank = true;
    S.going = false;
    lay();
    drawList();
    render();
  }

  const seen = (dice) => (mode.friend.mine ? dice.slice().reverse() : dice);
  const opened = () => fill(T.open_friend, { a: state().roll[0], b: state().roll[1], name: friend() });

  function theirs() {
    const s = state();
    S.seat = s.seat;
    S.phase = 'theirs';
    if (s.phase === 'answer') tell(fill(T.friend_deciding, { name: friend() }), { seat: 0, far: true });
    else if (s.roll) tell(`${opened()}\n${fill(T.start_name, { name: friend() })}${s.crawford === 1 ? `\n${T.note_crawford}` : ''}`);
    render();
  }

  async function throwTogether() {
    const F = mode.friend;
    pills([]);
    quiet();
    S.phase = 'wait';
    if (state().phase === 'choose') {
      S.going = true;
      put({ kind: 'roll' }, 'R');
      return;
    }
    S.going = false;
    render();
    const id = S.run;
    let known = false;
    F.wait(() => { if (!known && live(id)) tell(fill(P.panel.waiting_dice, { name: friend() })); }, 700);
    const dice = await F.roll();
    known = true;
    if (!dice || !live(id)) return;
    quiet();
    Match.throwDice(S.m, dice);
    render();
    say(fill(T.say_roll, { name: nameOf(0), a: dice[0], b: dice[1] }));
    await board.roll(0, dice);
    if (live(id)) play();
  }

  async function openTogether() {
    const F = mode.friend;
    halt();
    const id = S.run;
    render();
    let known = false;
    F.wait(() => { if (!known && live(id)) tell(fill(P.panel.waiting_dice, { name: friend() })); }, 700);
    const dice = await F.roll();
    known = true;
    if (!dice || !live(id)) return;
    quiet();
    if (!F.send({ kind: 'open' }, () => showOpening(dice))) F.redraw();
  }

  async function showOpening(dice) {
    const id = S.run;
    const [a, b] = seen(dice);
    Match.add(S.m, 'O', [a, b]);
    drawList();
    if (a === b) {
      tell(fill(T.open_friend, { a, b, name: friend() }), { seat: 0, far: true });
      await wait(1400);
      return;
    }
    S.seat = state().seat;
    board.dim = [1, 1];
    board.dice = [];
    syncCube();
    render();
    await board.morph(state().at);
    if (!live(id)) return;
    await board.roll(S.seat, S.seat ? [b, a] : [a, b]);
  }

  function put(move, text) {
    const F = mode.friend;
    const sent = F.send(move, async () => {
      Match.add(S.m, text);
      syncCube();
      drawList();
      render();
      if (text === 'P') await wait(500);
    });
    if (!sent) F.redraw();
  }

  function sendTurn(before) {
    const F = mode.friend;
    const id = S.run;
    const { seat } = state();
    S.phase = 'wait';
    pills([]);
    hits([]);
    board.mark({}, true);
    const sent = F.send({ kind: 'move', steps: S.m.turn.steps.map((s) => s.slice()) }, async () => {
      Match.close(S.m);
      sayTurn(seat);
      await before();
      if (live(id)) await pass();
    });
    if (!sent) F.redraw();
  }

  function onlineMain() {
    return over() ? onlineAgain() : state().seat ? null : [T.next_game, nextGame, true];
  }
  function markAgain(main) {
    if (!main || main[3] !== 'again') return;
    $('card').querySelector('.tb-card-row button').dataset.again = '1';
    drawAgain();
  }

  async function another() {
    await mode.another(Shell.sure, () => Shell.openTab('online'));
    const on = document.activeElement;
    if (mode.table || (on && on !== document.body && !on.disabled)) return;
    $('online-h').focus({ preventScroll: true });
    if (document.activeElement === document.body) $('board').focus({ preventScroll: true });
  }
  const resign = () => mode.resign(Shell.sure, state().to > 1 ? T.ask_resign : '');

  function endCard(r) {
    const won = r.winner !== null && mode.table.mine.includes(r.winner);
    const all = r.reason === 'resigned' && state().to > 1;
    const title = r.winner === null ? P.end.unfinished : won ? (all ? T.match_you : T.win_you) : fill(all ? T.match_name : T.win_name, { name: friend() });
    const line = r.reason === 'resigned' ? (won ? fill(P.end.they_resigned, { name: friend() }) : P.end.you_resigned) : { split: P.end.split, older: P.end.older }[r.reason] || '';
    const main = r.reason === 'resigned' ? onlineAgain() : null;
    S.phase = 'over';
    card({ tone: won ? 0 : 1, title, line, close: () => { dismiss(); drawChrome(); }, buttons: (main ? [main] : []).concat([[T.see_board, () => { dismiss(); drawChrome(); }]]) });
    markAgain(main);
    say(`${title}. ${line}`);
    drawChrome();
  }
  const onlineAgain = () => [P.ask.again_offer, () => {
    if (spent($('card').querySelector('[data-again]'))) return;
    mode.friend.offer('again').then(drawAgain);
    drawAgain();
  }, true, 'again'];

  const view = {
    stop() { if (online()) halt(); },
    lay(table, why) {
      if (!online()) return;
      const m = table.state ? Match.follow({ options: table.options, version: table.version, opening: table.opening, entries: table.log, seat: mode.friend.mine || 0 }) : null;
      if (!m) {
        empty();
        if (why === 'opened' && table.phase === 'waiting') Shell.openTab('online');
        if (table.k.start && !table.givenAway && !table.result) tell(P.panel.first_dice, { seat: 0, far: true });
        return;
      }
      halt();
      S.blank = false;
      S.going = false;
      S.m = m;
      const { dice } = table;
      if (dice && dice.length === 2 && state().phase === 'move' && !m.turn) Match.throwDice(m, dice);
      lay();
      drawList();
      render();
      if (['opened', 'joined', 'started'].includes(why) && table.phase === 'playing') Shell.openSheet(false);
      if (why === 'moved-elsewhere') tell(P.ask.elsewhere, { seat: 0, far: true, ms: 5000 });
    },
    async entry(e, after, was) {
      const id = S.run;
      if (e.kind === 'seat') {
        Match.heed(S.m, e, mode.friend.mine);
        lay();
        return;
      }
      if (e.kind !== 'move') return;
      const { kind } = e.move;
      if (kind === 'open') { await showOpening(e.dice); return; }
      if (kind !== 'move') {
        Match.add(S.m, e.text);
        S.seat = state().seat;
        syncCube();
        drawList();
        render();
        if (kind === 'take') tell(fill(T.friend_takes, { name: friend(), n: state().value }), { seat: 0, far: true });
        if (kind === 'pass') tell(fill(T.friend_drops, { name: friend() }), { seat: 0, far: true });
        if (kind === 'take' || kind === 'pass') await wait(1200);
        return;
      }
      S.seat = state().seat;
      if (!S.m.turn) Match.throwDice(S.m, e.dice);
      if (!was && !state().roll) {
        render();
        await board.roll(S.seat, e.dice);
        if (!live(id)) return;
      }
      if (e.move.steps.length) {
        await wait(200);
        if (!live(id) || !(await filmMoves(e.move.steps))) return;
        await wait(420);
      } else {
        tell(Board.count(S.m.turn.at, S.seat, BAR) > 0 ? T.note_shut : T.note_none);
        Match.close(S.m);
        await wait(1500);
      }
      if (live(id)) await pass();
    },
    async rolled(seat, dice) {
      if (state().phase !== 'move' || S.m.turn || S.blank) return;
      S.seat = state().seat;
      Match.throwDice(S.m, dice);
      render();
      say(fill(T.say_roll, { name: friend(), a: dice[0], b: dice[1] }));
      await board.roll(S.seat, dice);
    },
    idle() {
      if (S.blank || !online()) return;
      const s = state();
      if (s.phase === 'open') {
        const tied = S.m.log.at(-1) === 'O';
        if (tied && !s.seat) openTogether(); else if (!tied) finish();
        return;
      }
      if (s.seat) { theirs(); return; }
      if (S.going) { throwTogether(); return; }
      if (s.roll && !S.m.turn.steps.length) tell(`${opened()}\n${T.start_you}${s.crawford === 1 ? `\n${T.note_crawford}` : ''}`);
      const keep = !!s.roll;
      S.seat = 0;
      if (S.m.turn) { play(null, keep); render(); } else next();
    },
    over(r) {
      if (!online()) return;
      if (Rules.turn(state()) < 0 && !S.blank) finish();
      else if (['seat-taken', 'gone'].includes(r.reason) || mode.table.givenAway) { render(); Shell.openTab('online'); } else endCard(r);
    },
    clear() { if (online()) empty(); },
    seats() { render(); },
    bars() { if (online()) render(); },
    list() { if (S.m) drawChrome(); },
    ask(d) { mode.ask(d); drawAgain(); },
    tell(text, ms) { tell(text, { seat: 0, far: true, ms }); },
    showPanel(on) { if (on) Shell.openTab('online'); else Shell.openSheet(false); }
  };

  const mode = window.FriendMode.create({
    rules: Rules, strings: P, name: Play.name, prefix: Play.prefix, online,
    show: (text) => { if (Shell.cardOpen()) Shell.cardNews(text); else tell(text, { seat: 0, far: true, ms: 5000 }); }, changed: () => { if (S.m) drawChrome(); }, announce: say, unfocus: () => $('board').focus({ preventScroll: true }),
    mount(lib) {
      const kept = Shell.get('tools', 'backgammon_online') || {};
      const plan = Rules.options({ to: kept.to === undefined ? 3 : kept.to, cube: kept.cube === true }) || Rules.options();
      const keep = () => { Shell.set('tools', 'backgammon_online', { ...plan }); aside.hidden = !plan.cube || plan.to === 1; };
      const el = document.createElement('div');
      const about = document.createElement('p');
      const aside = document.createElement('p');
      el.className = 'pt-plan';
      about.className = 'pt-note pt-note--small';
      about.textContent = T.cube_note;
      aside.className = 'pt-note pt-note--small';
      aside.textContent = P.panel.cube_note;
      el.append(lib.choice(T.match_to, [1, 3, 5, 7].map((n) => [n, String(n)]), () => plan.to, (n) => { plan.to = n; keep(); }).el, lib.tick(T.cube, () => plan.cube, (on) => { plan.cube = on; keep(); }).el, about, aside);
      aside.hidden = !plan.cube || plan.to === 1;
      return {
        view, together: true, setup: { el, plan: () => ({ options: { ...plan } }) },
        board: { label: T.see_board, show: () => Shell.openSheet(false) },
        onNews: (on) => {
          const tab = $('tab-online').parentNode;
          for (const b of [tab, $('online-h')]) b.classList.toggle('is-news', on);
          if (on) tab.setAttribute('aria-label', `${P.panel.chat}. ${P.panel.chat_new}`);
          else tab.removeAttribute('aria-label');
        },
        onSay: ({ name, text }) => hear(name, text)
      };
    }
  });

  function resume() {
    if (!Shell.S.held) return;
    Shell.hold(false);
    carryOn();
    drawChrome();
  }

  const drag = Shell.drag();
  const full = () => document.documentElement.classList.contains('is-fullscreen-tool');
  const lane = (p) => {
    const { seat } = state();
    const to = [...S.ways.keys()];
    const from = [...new Set(Match.legal(S.m).map((s) => s.from))];
    const a = board.find(p.x, p.y, seat, to);
    const b = board.find(p.x, p.y, seat, from);
    if (a && (!a.near || !b || b.near)) return { r: a.r, to: true };
    return b && { r: b.r, to: false };
  };

  function onCube(p) {
    if (!board.onCube(p.x, p.y)) return false;
    const { seat } = state();
    if (S.phase !== 'move' || Board.count(S.m.turn.at, seat, BAR) < 1) return true;
    const a = board.grab(seat, BAR);
    return p.x < a.x || p.x > a.x + a.w || p.y < a.y || p.y > a.y + a.h;
  }
  function aboutCube() {
    const s = state();
    if (S.blank || over() || (!['roll', 'move', 'done'].includes(S.phase) && lasting())) return;
    const own = S.mode === 'pair' ? s.seat : 0;
    const mine = (s.owner < 0 || s.owner === own) && s.value < 64 && s.score[own] + s.value < s.to;
    tell(`${fill(T.cube_worth, { points: points(s.value) })}${mine ? `\n${T.cube_yours}` : ''}`, { seat: own, far: S.phase !== 'done', ms: 5000 });
  }

  function onDown(e) {
    if (e.button || !e.isPrimary || drag.get() || Shell.cardOpen() || e.target.closest('.tb-pills')) return;
    if (Shell.S.held) resume();
    const p = Shell.spot(e);
    if (onCube(p)) { aboutCube(); return; }
    if (S.phase !== 'move') return;
    if (S.hint) clearHint();
    const at = lane(p);
    const held = e.pointerType === 'mouse' || full() || e.target.tagName === 'I';
    const d = drag.start(e, { at, held, was: S.picked });
    if (at && !at.to && held && S.picked !== at.r) {
      pick(at.r);
      d.fresh = true;
    }
  }

  function onMove(e) {
    const d = drag.get();
    if (!d || d.id !== e.pointerId || !d.held || !d.at || d.at.to || S.phase !== 'move') return;
    if (!d.on) {
      if (drag.moved(e) < 7) return;
      if (S.picked !== d.at.r) pick(d.at.r);
      d.on = true;
      d.piece = board.top(state().seat, d.at.r);
      Object.assign(d.piece, { busy: true, z: 6, flight: null });
      app.classList.add('is-dragging');
    }
    const q = board.unit(Shell.spot(e).x, Shell.spot(e).y);
    Object.assign(d.piece, { x: q.x, y: q.y - (e.pointerType === 'touch' ? 34 / board.g.u : 0.05), h: 0.45, e: 0 });
    Clock.touch(board);
  }

  function drop(d, ok) {
    const { seat } = state();
    const p = d.piece;
    p.busy = false;
    let best = null;
    let gap = Infinity;
    if (ok) {
      for (const to of S.ways.keys()) {
        const a = board.area(seat, to);
        const { u } = board.g;
        const x = p.x * u + board.ox;
        const y = p.y * u + board.oy;
        const dx = Math.max(0, a.x - x, x - a.x - a.w) / u;
        const dy = Math.max(0, a.y - y, y - a.y - a.h) / u;
        const off = Math.hypot(dx, dy) + Math.abs(x - a.x - a.w / 2) / a.w * 0.1;
        if (off < gap && off < 0.95) { gap = off; best = to; }
      }
    }
    if (best !== null && !S.ways.get(best).two) { go(best, { x: p.x, y: p.y, h: p.h, z: 5 }); return; }
    if (best !== null) go(best);
    const r = d.at.r;
    board.fly(p, () => board.slotOf(p, seat, r), { slow: 0.8 }).then(() => { if (S.picked === r) board.lift(p, true); });
  }

  function onUp(e) {
    const d = drag.get();
    if (!d || d.id !== e.pointerId) return;
    drag.end();
    const ok = e.type === 'pointerup' && S.phase === 'move';
    if (d.on) { drop(d, ok); return; }
    if (!ok || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14) return;
    if (!d.at) { if (S.picked && S.picked !== BAR) pick(0); return; }
    if (d.at.to) go(d.at.r);
    else if (d.fresh) single();
    else choose(d.at.r);
  }

  function relayout() {
    board.layout();
    if (S.asked) place($('pills'), S.asked.seat, S.asked.far);
    if (S.told) place($('note'), S.told.seat, S.told.far);
    if (S.m && S.phase === 'move') drawHits();
    board.ready();
  }

  function check() {
    const s = state();
    const { turn } = S.m;
    const wrong = [];
    const busy = Clock.busy(board);
    const table = online() ? mode.table : null;
    if (table && table.state && !mode.friend.busy && JSON.stringify(mode.friend.mine ? Match.flip(table.state) : table.state) !== JSON.stringify(s)) wrong.push('not the table\'s position');
    if (!busy && !['wait', 'fly'].includes(S.phase)) wrong.push(...board.check(turn ? turn.at : s.at));
    const saved = Shell.get('games', 'backgammon');
    if (!filming && !online() && (!saved || saved.log.join() !== S.m.log.join() || JSON.stringify(saved.turn && saved.turn.steps) !== JSON.stringify(turn ? turn.steps : null))) wrong.push('the save is behind');
    if (!busy && S.phase === 'move') {
      const want = [...new Set([...Match.legal(S.m).map((x) => x.from), ...S.ways.keys()])].sort((a, b) => b - a).join();
      const have = [...$('hits').children].map((b) => b.dataset.key).join();
      if (want !== have) wrong.push(`targets ${have}, not ${want}`);
      const lit = board.dice.filter((d) => d.lit > 0.5).map((d) => d.value).sort().join();
      if (lit !== turn.left.slice().sort().join()) wrong.push(`dice lit ${lit}, left ${turn.left}`);
    }
    return {
      ok: !wrong.length, wrong, busy, phase: S.phase, seat: s.seat, log: S.m.log.slice(), turn: turn && { dice: turn.dice, steps: turn.steps, left: turn.left }, state: s, at: turn ? turn.at : s.at,
      legal: Match.legal(S.m).map((x) => `${x.from}/${x.to}`), picked: S.picked, to: [...S.ways.keys()], held: Shell.S.held, card: Shell.cardOpen(), pills: gate.early ? [] : [...$('pills').children].map((b) => b.textContent), note: $('note').classList.contains('is-on') ? $('note').textContent : '', mode: S.mode, level: S.level, method: Shell.S.method, out: brain.out, undo: canUndo(), px: board.g.u * 0.95
    };
  }

  function film() {
    const { opening, log, rolls, from } = Match.CLIP;
    const next = () => S.m.log.length;
    app.inert = true;
    app.dataset.replay = 'playing';
    Clock.rate = 1 / Math.min(10, Math.max(1, Number(params.get('slow')) || 1));
    Object.assign(S, { mode: 'computer', to: 1, m: Match.create({ options: { to: 1 }, opening }) });
    log.slice(0, from).forEach((text, i) => Match.add(S.m, text, [...rolls[i]].map(Number)));
    cast.dice = () => [...rolls[next()]].map(Number);
    cast.steps = () => Promise.resolve(Match.parse(log[next()]));
    lay();
    drawList();
    render();
    wait(700).then(() => next() === from && botRoll());
  }

  function adopt(raw) {
    const m = raw && Match.decode(raw);
    if (!m) return false;
    Object.assign(S, m.options, { m, mode: raw.mode === 'pair' ? 'pair' : 'computer' });
    return true;
  }
  function reopen(raw) {
    halt();
    if (!adopt(raw)) {
      newMatch();
      return;
    }
    Shell.hold(!over() && state().phase !== 'open');
    start();
  }

  function boot() {
    const set0 = Shell.get('tools', 'backgammon_set') || {};
    const clean = Rules.options({ to: set0.to === undefined ? 3 : set0.to, cube: set0.cube === true }) || Rules.options();
    S.level = [0, 1, 2].includes(set0.level) ? set0.level : 1;
    const liked = (Shell.get('tools', 'board_players') || set0.mode) === 'pair' ? 'pair' : 'computer';
    S.mode = liked;
    Object.assign(S, clean, { mirror: set0.mirror === true, labels: set0.labels !== false, single: set0.single !== false, auto: set0.auto === true });
    board.mirror = S.mirror;
    board.labels = S.labels;
    Shell.boot();
    all('.pb-piece', app).forEach((el) => { el.innerHTML = Art.checkerSvg(el.closest('#bar-top') ? 1 : 0); });
    new ResizeObserver(relayout).observe($('board'));
    document.fonts.ready.then(() => board.refresh());
    if (params.get('qa') === '1') window.__tables = { check, S, mode, gate, board, brain, cup, Match, Clock, throwDice, showCard, calm };
    relayout();
    if (filming) { film(); return; }
    Shell.wire({
      set, fresh, undo, hint, resume, resign,
      hit: (key) => choose(Number(key)),
      chrome: () => { if (S.m) drawChrome(); },
      back() {
        if (S.phase !== 'move' || !S.picked || S.picked === BAR) return false;
        const r = S.picked;
        pick(0);
        drawHits(String(r));
        return true;
      }
    });
    const host = $('board');
    host.addEventListener('pointerdown', onDown);
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerup', onUp);
    host.addEventListener('pointercancel', onUp);
    if (!adopt(saves.take())) { newMatch(); mode.begin(goOnline); return; }
    if (!over() && !begun()) S.mode = liked;
    if (begun() && state().phase !== 'open') Shell.hold(true);
    start();
    mode.begin(goOnline);
  }
  boot();
})();
