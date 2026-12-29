(() => {
  'use strict';
  const Shell = window.TablesShell;
  const { T, $, all, fill, app, params, say, note, quiet, pills, hits, card, dismiss } = Shell;
  const M = window.DominoesModel;
  const { Clock, wait } = window.TablesFx;
  const LEVELS = [T.level_0, T.level_1, T.level_2];
  const filming = params.get('replay') === 'block';
  Shell.S.filming = filming;

  const S = { m: null, mode: 'computer', level: 1, players: 2, rules: 'draw', to: 100, hue: true, single: true, run: 0, phase: 'wait', live: null, passed: -1 };
  const brain = Shell.engine([M.source()], M);
  const table = new window.DominoesView.Table($('board'));
  $('board').prepend(table.canvas);

  const g = () => S.m.g;
  const live = (id) => id === S.run;
  const human = (p) => !filming && (S.mode === 'pair' || p === 0);
  const seatName = (p) => (S.mode === 'pair' ? fill(T.player_n, { n: p + 1 }) : p === 0 ? T.you : S.m.players > 2 ? fill(T.computer_n, { n: p }) : T.computer);
  const nameOf = (p) => (S.mode === 'computer' && p === 1 && S.m.players === 2 ? T.the_computer : seatName(p));
  const you = (p) => S.mode === 'computer' && p === 0;
  const num = (n) => (n ? String(n) : T.blank);
  const tile = (t) => fill(T.tile, { a: num(M.TILES[t][0]), b: num(M.TILES[t][1]) });
  const points = (n) => (n === 1 ? T.point_one : fill(T.point_other, { n }));
  const champion = () => M.champion(S.m);
  const begun = () => champion() < 0 && (S.m.rounds.length > 0 || S.m.log.length > 0);

  const saves = Shell.saves('dominoes', reopen);
  const save = () => saves.put(M.encode(S.m, { mode: S.mode }));
  const keepSettings = () => Shell.set('tools', 'dominoes_set', { mode: S.mode, level: S.level, players: S.players, rules: S.rules, to: S.to, hue: S.hue, single: S.single });

  function act(text) {
    M.act(S.m, text);
    save();
    return g();
  }

  function tag(p, text) {
    const el = $('seats').querySelector(`[data-p="${p}"] .tb-tag`);
    if (!el) return;
    el.textContent = text;
    el.hidden = !text;
  }

  function drawBars() {
    const seats = $('seats');
    const order = table.order();
    const turn = g().over || S.phase === 'deal' ? -1 : g().turn;
    if (seats.children.length !== order.length) {
      seats.replaceChildren(...order.map(() => {
        const el = document.createElement('div');
        el.className = 'tb-seat';
        el.innerHTML = '<span class="pb-dot" aria-hidden="true"></span><span class="pb-name"></span><b></b><span class="tb-tag" hidden></span>';
        return el;
      }));
    }
    order.forEach((p, i) => {
      const el = seats.children[i];
      if (el.dataset.p !== String(p)) tag(el.dataset.p, '');
      el.dataset.p = p;
      el.classList.toggle('is-turn', turn === p);
      el.querySelector('.pb-name').textContent = seatName(p) + (S.mode === 'computer' && S.m.players === 2 ? ` \u00b7 ${LEVELS[S.level]}` : '');
      el.querySelector('b').textContent = S.m.score[p];
    });
    const bar = $('bar-bot');
    const put = (q, text) => { bar.querySelector(q).textContent = text; };
    bar.classList.toggle('is-turn', turn === table.view);
    put('.pb-name', seatName(table.view));
    put('.pb-state', S.phase === 'move' && !Shell.S.held ? T.your_turn : '');
    put('.pb-pips', g().over ? fill(T.spots, { n: g().over.left[table.view] }) : '');
    put('.pb-score', `${S.m.score[table.view]}/${S.m.target}`);
    const n = g().rules === 'block' || S.phase === 'deal' ? 0 : g().stock.length;
    $('stock').textContent = n || '';
    $('stock').hidden = !n;
    $('stock').setAttribute('aria-label', fill(T.pile, { n }));
    const text = summary();
    if ($('summary').textContent !== text) $('summary').textContent = text;
  }

  function summary() {
    const list = [];
    if (g().ends) list.push(fill(T.sum_ends, { a: num(g().ends[0]), b: num(g().ends[1]) }));
    if (table.open && !filming) list.push(fill(T.sum_hand, { list: g().hands[table.view].map(tile).join(', ') }));
    table.order().forEach((p) => list.push(fill(T.sum_left, { name: seatName(p), n: g().hands[p].length })));
    return list.join(' ');
  }

  function drawList() {
    const host = $('list');
    host.textContent = '';
    if (!S.m.rounds.length) {
      const p = document.createElement('p');
      p.textContent = T.no_rounds;
      host.append(p);
      return;
    }
    const players = Array.from({ length: S.m.players }, (_, p) => p);
    const line = (cells, tagName = 'td', won = -1) => {
      const tr = document.createElement('tr');
      tr.append(...cells.map((text, i) => {
        const el = document.createElement(text === '' ? 'td' : tagName);
        if (el.tagName === 'TH') el.scope = 'col';
        if (i === won + 1 && won >= 0) el.className = 'is-won';
        el.textContent = text;
        return el;
      }));
      return tr;
    };
    const el = document.createElement('table');
    const caption = document.createElement('caption');
    caption.textContent = T.score;
    const head = document.createElement('thead');
    head.append(line([''].concat(players.map(seatName)), 'th'));
    const body = document.createElement('tbody');
    S.m.rounds.forEach((r, i) => body.append(line([String(i + 1)].concat(players.map((p) => (p === r.winner ? `+${r.points}` : '\u2013'))), 'td', r.winner)));
    const foot = document.createElement('tfoot');
    foot.append(line([T.total].concat(S.m.score)));
    el.append(caption, head, body, foot);
    host.append(el);
    host.scrollTop = host.scrollHeight;
  }

  function drawChrome() {
    app.dataset.mode = S.mode;
    app.dataset.stepped = filming || (begun() && !Shell.S.held && !Shell.settingsOpen() && !Shell.cardOpen()) ? '1' : '0';
    Shell.press(all('[data-mode]', $('modes')), (b) => b.dataset.mode === S.mode);
    Shell.press(all('[data-level]', app), (b) => +b.dataset.level === S.level);
    Shell.press(all('[data-players]', app), (b) => +b.dataset.players === S.players);
    Shell.press(all('[data-rules]', app), (b) => b.dataset.rules === S.rules);
    Shell.press(all('[data-to]', app), (b) => +b.dataset.to === S.to);
    all('[data-switch]', app).forEach((b) => b.setAttribute('aria-checked', S[b.dataset.switch]));
    $('levels').hidden = S.mode !== 'computer';
    all('[data-for="computer"]', app).forEach((el) => { el.hidden = S.mode !== 'computer'; });
    const button = (name) => document.querySelector(`#actions [data-act="${name}"]`);
    button('undo').disabled = !canUndo();
    button('hint').disabled = S.phase !== 'move' || !S.live || !S.live.size;
  }

  function render() {
    drawBars();
    drawChrome();
  }

  const canUndo = () => S.mode === 'computer' && !filming && !['deal', 'over'].includes(S.phase) && M.canUndo(S.m, 0);

  function halt() {
    S.run++;
    S.passed = -1;
    S.phase = 'wait';
    S.live = null;
    drag.end();
    brain.hush();
    Clock.drop(table);
    quiet();
    pills([]);
    hits([]);
    dismiss();
  }

  function newMatch() {
    halt();
    Shell.hold(false);
    S.m = M.create({ players: S.players, rules: S.rules, target: S.to, order: M.shuffle() });
    save();
    keepSettings();
    deal();
  }

  function nextRound() {
    halt();
    M.nextRound(S.m, M.shuffle());
    save();
    deal();
  }

  async function deal() {
    const id = S.run;
    S.phase = 'deal';
    table.seat(S.mode === 'pair' ? g().turn : 0, S.mode !== 'pair');
    drawList();
    drawChrome();
    const dealt = table.deal(g());
    drawBars();
    table.order().forEach((p) => tag(p, ''));
    await dealt;
    if (!live(id)) return;
    S.phase = 'wait';
    await wait(200);
    if (live(id)) next();
  }

  function start() {
    halt();
    const over = !!g().over;
    table.seat(S.mode === 'pair' ? (over ? 0 : g().turn) : 0, over || S.mode !== 'pair');
    table.show(g(), over);
    drawList();
    render();
    if (over) {
      S.phase = 'over';
      showCard();
    } else if (!Shell.S.held) next();
  }

  function next() {
    S.phase = 'wait';
    S.live = null;
    hits([]);
    if (g().over) { finish(); return; }
    const p = g().turn;
    if (!human(p)) {
      table.turn();
      bot(p);
    } else if (S.mode === 'pair' && !(table.view === p && table.open)) cover(p);
    else mine();
    render();
  }

  const cast = { choose: () => brain.ask('choose', g(), S.level) };

  async function bot(p) {
    const id = S.run;
    await wait(420);
    if (!live(id)) return;
    while (!M.moves(g()).length && M.canDraw(g())) {
      note(fill(T.draws, { name: nameOf(p) }));
      await table.take(act('+'));
      if (!live(id)) return;
      drawBars();
      if (g().over) { next(); return; }
      await wait(90);
      if (!live(id)) return;
    }
    if (!M.moves(g()).length) {
      tag(p, T.pass);
      note(fill(T.passes, { name: nameOf(p) }));
      table.g = act('.');
      await wait(900);
      if (!live(id)) return;
      tag(p, '');
      quiet();
      next();
      return;
    }
    const text = await cast.choose();
    if (!live(id) || !text) return;
    play(text);
  }

  async function cover(p) {
    const id = S.run;
    S.phase = 'cover';
    table.turn();
    table.seat(p, false);
    drawBars();
    if (S.passed >= 0) tag(S.passed, T.pass);
    await table.relax(300, { lift: 0.2 });
    if (live(id)) coverCard(p);
  }

  function coverCard(p) {
    card({ title: seatName(p), line: T.cover_line, buttons: [[T.cover_show, () => uncover(p), true]] });
    drawChrome();
    say(`${seatName(p)}. ${T.cover_line}`);
  }

  async function uncover(p) {
    const id = S.run;
    if (S.phase !== 'cover') return;
    dismiss();
    table.seat(p, true);
    await table.relax(260, { delay: (t, q) => (q.zone === 'hand' ? q.k * 24 : 0), lift: 0.3 });
    if (live(id)) next();
  }

  function hide() {
    if (S.mode !== 'pair' || !S.m || !table.open || g().over || S.phase === 'deal') return;
    const p = g().turn;
    halt();
    S.phase = 'cover';
    table.seat(p, false);
    table.show(g());
    table.paint();
    drawBars();
    coverCard(p);
  }

  function offer(one) {
    pills([one]);
    table.onlayout();
  }

  function mine() {
    const id = S.run;
    const list = M.moves(g());
    S.phase = 'move';
    S.live = new Map();
    list.forEach((m) => S.live.set(m.t, (S.live.get(m.t) || []).concat(m.end)));
    table.turn(S.live);
    if (list.length) {
      const free = !g().ends && g().must < 0;
      if (g().must >= 0) note(M.isDouble(g().must) ? T.lead_double : T.lead_high);
      else if (free) note(S.mode === 'pair' ? fill(T.lead_name, { name: seatName(g().turn) }) : T.lead_you);
      drawHits();
      return;
    }
    if (M.canDraw(g())) {
      note(T.none_fits);
      offer([T.draw, draw, true]);
      return;
    }
    S.phase = 'stuck';
    note(T.you_pass);
    wait(1400).then(() => {
      if (!live(id) || S.phase !== 'stuck') return;
      S.passed = S.mode === 'pair' ? g().turn : -1;
      table.g = act('.');
      quiet();
      next();
    });
  }

  async function draw() {
    const id = S.run;
    if (S.phase !== 'move' || M.moves(g()).length || !M.canDraw(g())) return;
    S.phase = 'draw';
    pills([]);
    while (!M.moves(g()).length && M.canDraw(g())) {
      await table.take(act('+'));
      if (!live(id)) return;
      drawBars();
      if (g().over) { quiet(); next(); return; }
    }
    quiet();
    next();
  }

  async function play(text, from = null) {
    const id = S.run;
    const p = g().turn;
    const m = M.moves(g()).find((x) => M.textOf(x) === text);
    S.phase = 'play';
    S.live = null;
    if (S.passed >= 0) tag(S.passed, '');
    S.passed = -1;
    quiet();
    hits([]);
    say(fill(T.say_played, { name: nameOf(p), tile: tile(m.t) }));
    const flight = table.place(m.t, m.end, act(text), { from });
    render();
    await flight;
    if (live(id)) next();
  }

  async function undo() {
    if (!canUndo()) return;
    halt();
    const id = S.run;
    M.undo(S.m, 0);
    save();
    S.phase = 'undo';
    table.g = g();
    table.tiles.forEach((p) => Object.assign(p, { busy: false, z: 0, dim: 1 }));
    table.picked = -1;
    table.hint = null;
    table.order().forEach((p) => tag(p, ''));
    render();
    await table.relax(320, { lift: 0.3 });
    if (live(id)) next();
  }

  async function hint() {
    if (S.phase !== 'move' || !S.live || !S.live.size || Shell.S.held) return;
    const id = S.run;
    const text = await brain.ask('choose', g(), 2);
    if (!live(id) || S.phase !== 'move' || !text) return;
    if (table.picked >= 0) table.pick(-1);
    const m = M.moves(g()).find((x) => M.textOf(x) === text);
    table.hint = m;
    Clock.touch(table);
    note(fill(T.try_tile, { tile: tile(m.t) }));
    drawHits(`t${m.t}`);
  }

  async function finish() {
    const id = S.run;
    const { blocked, left } = g().over;
    S.phase = 'over';
    table.turn();
    render();
    if (blocked) {
      await table.close();
      if (!live(id)) return;
      const [a, b] = g().ends;
      note(a === b ? fill(T.blocked_one, { a: num(a) }) : fill(T.blocked_two, { a: num(a), b: num(b) }));
      await wait(700);
      if (!live(id)) return;
    }
    if (S.mode === 'pair') table.open = true;
    await table.reveal();
    if (!live(id)) return;
    table.order().forEach((p) => tag(p, fill(T.spots, { n: left[p] })));
    drawList();
    drawBars();
    await wait(blocked ? 1200 : 900);
    if (!live(id)) return;
    showCard();
    if (champion() >= 0 && human(champion())) window.MentriaUI.goodMoment('dominoes', $('card'));
  }

  function showCard() {
    const { winner, points: n, blocked } = g().over;
    const done = champion() >= 0;
    const title = winner < 0 ? T.tie : done ? (you(winner) ? T.match_you : fill(T.match_name, { name: nameOf(winner) })) : you(winner) ? T.round_you : fill(T.round_name, { name: nameOf(winner) });
    const line = winner < 0 ? T.tie_why : fill(blocked ? T.why_low : T.why_out, { points: points(n) });
    const main = done ? [T.new_game, newMatch, true] : [T.next_round, nextRound, true];
    quiet();
    const see = () => {
      dismiss();
      offer(main);
      drawChrome();
    };
    card({
      tone: 0, title, line, close: see,
      stats: S.m.score.map((v, p) => [seatName(p), v, p === winner]),
      buttons: [main, [T.see_table, see]]
    });
    drawChrome();
    say(`${title}. ${line}.`);
    if (filming) wait(2600).then(() => { app.dataset.replay = 'done'; });
  }

  function drawHits(keep) {
    if (S.phase !== 'move' || !S.live) { hits([]); return; }
    const list = [];
    const { size } = table.area;
    if (table.picked >= 0) {
      for (const end of S.live.get(table.picked) || []) {
        const q = table.endAt(end);
        list.push({ key: `e${end}`, label: g().ends ? fill(T.label_end, { n: num(g().ends[end]) }) : T.label_start, area: { x: q.x - q.s, y: q.y - q.s, w: q.s * 2, h: q.s * 2 } });
      }
    }
    for (const t of g().hands[table.view]) {
      const q = table.goal[t];
      if (!S.live.has(t)) continue;
      const area = { x: q.x - size / 2, y: q.y - size, w: size, h: size * 2 };
      list.push({ key: `t${t}`, label: fill(T.label_play, { tile: tile(t) }), area, grab: area });
    }
    hits(list, keep);
  }

  function clearHint() {
    if (!table.hint) return;
    table.hint = null;
    quiet();
    Clock.touch(table);
  }

  function choose(t) {
    if (S.phase !== 'move' || !S.live) return;
    clearHint();
    const ends = S.live.get(t);
    if (!ends || table.picked === t) { putDown(`t${t}`); return; }
    if (S.single && ends.length === 1) { play(M.textOf({ t, end: ends[0] })); return; }
    table.pick(t);
    if (ends.length > 1) note(T.choose_end);
    drawHits(`e${ends[ends.length - 1]}`);
  }
  function putDown(keep) {
    if (table.picked < 0) return false;
    table.pick(-1);
    quiet();
    drawHits(keep);
    return true;
  }
  function atEnd(end) {
    const ends = table.picked >= 0 && S.live && S.live.get(table.picked);
    if (ends) play(M.textOf({ t: table.picked, end: ends.includes(end) ? end : ends[0] }));
  }

  const drag = Shell.drag();
  function onDown(e) {
    if (e.button || !e.isPrimary || drag.get() || Shell.cardOpen() || e.target.closest('.tb-pills')) return;
    if (Shell.S.held) resume();
    if (S.phase !== 'move') return;
    const p = Shell.spot(e);
    drag.start(e, { at: table.locate(p.x, p.y) });
  }
  function onMove(e) {
    const d = drag.get();
    if (!d || d.id !== e.pointerId || !(d.at.tile >= 0) || S.phase !== 'move' || !S.live || !S.live.has(d.at.tile)) return;
    if (!d.on) {
      if (drag.moved(e) < 7) return;
      clearHint();
      if (table.picked >= 0 && table.picked !== d.at.tile) table.pick(-1);
      quiet();
      d.on = true;
      d.piece = table.tiles[d.at.tile];
      Object.assign(d.piece, { z: 6, busy: true });
      table.picked = d.at.tile;
      app.classList.add('is-dragging');
    }
    const p = Shell.spot(e);
    Object.assign(d.piece, { x: p.x, y: p.y - (e.pointerType === 'touch' ? 34 : 4), h: 0.7 });
    Clock.touch(table);
  }
  function onUp(e) {
    const d = drag.get();
    if (!d || d.id !== e.pointerId) return;
    drag.end();
    const ok = e.type === 'pointerup' && S.phase === 'move';
    if (d.on) { drop(d, ok); return; }
    if (!ok || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14) return;
    if (d.at.pile) draw();
    else if (d.at.tile >= 0) choose(d.at.tile);
    else if (d.at.end !== undefined && table.picked >= 0) atEnd(d.at.end);
    else putDown();
  }
  function drop(d, ok) {
    const t = d.at.tile;
    const { x, y } = d.piece;
    Object.assign(d.piece, { busy: false, z: 0 });
    const ends = (S.live && S.live.get(t)) || [];
    if (ok && ends.length && y < table.area.hand.y - 12) {
      const far = (end) => Math.hypot(x - table.endAt(end).x, y - table.endAt(end).y);
      const best = ends.reduce((a, b) => (far(b) < far(a) ? b : a));
      if (ends.length === 1 || far(best) < table.map.s * 5) { play(M.textOf({ t, end: best }), { x, y }); return; }
    }
    table.picked = -1;
    table.relax(240);
    drawHits();
  }

  async function change(key, value) {
    if (S[key] === value) return;
    if (begun() && !(await Shell.sure(T.ask_set))) { drawChrome(); return; }
    S[key] = value;
    if (key === 'mode') Shell.set('tools', 'board_players', value);
    newMatch();
  }
  async function fresh() {
    if (!begun() || await Shell.sure(T.ask_new)) newMatch();
  }
  function setLevel(level) {
    if (level === S.level) return;
    S.level = level;
    keepSettings();
    render();
  }

  function set(d) {
    if (d.mode) change('mode', d.mode);
    else if (d.level) setLevel(+d.level);
    else if (d.players) change('players', +d.players);
    else if (d.rules) change('rules', d.rules);
    else if (d.to) change('to', +d.to);
    else if (d.switch) {
      S[d.switch] = !S[d.switch];
      keepSettings();
      table.hue = S.hue;
      Clock.touch(table);
      drawChrome();
    }
  }

  function resume() {
    if (!Shell.S.held) return;
    Shell.hold(false);
    next();
  }

  table.onlayout = () => {
    const { rail, seatH, wide, hand } = table.area;
    const at = (id, x, y) => Object.assign($(id).style, { left: `${x}px`, top: `${y}px` });
    $('seats').style.setProperty('--seat', `${seatH}px`);
    at('stock', table.pile.x + 20, table.pile.y);
    at('note', wide ? hand.x + hand.w / 2 : table.w / 2, wide ? hand.y - 16 : rail.y + rail.h / 2);
    const w = $('pills').offsetWidth / 2;
    at('pills', wide ? table.pile.x + 48 + w : table.w - 10 - w, rail.y + rail.h / 2);
    if (S.phase === 'move') drawHits();
  };

  function check() {
    const wrong = [];
    const busy = Clock.busy(table);
    if (S.phase !== 'deal') wrong.push(...table.check(g()));
    const saved = Shell.get('games', 'dominoes');
    if (!filming && (!saved || saved.log.join() !== S.m.log.join() || saved.order.join() !== S.m.order.join())) wrong.push('the save is behind');
    const labels = [...$('hits').children].map((b) => b.dataset.key).join();
    if (!busy && S.phase === 'move' && S.live) {
      const want = [...(table.picked >= 0 ? S.live.get(table.picked).map((e) => `e${e}`) : []), ...g().hands[table.view].filter((t) => S.live.has(t)).map((t) => `t${t}`)].join();
      if (labels !== want) wrong.push(`targets ${labels}, not ${want}`);
    }
    if (S.phase === 'cover' && (labels || table.open)) wrong.push('a covered hand can be read');
    return {
      ok: !wrong.length, wrong, busy, phase: S.phase, g: g(), log: S.m.log.slice(), legal: M.legal(g()), score: S.m.score, rounds: S.m.rounds.length, view: table.view, open: table.open, held: Shell.S.held, card: Shell.cardOpen(), pills: [...$('pills').children].map((b) => b.textContent),
      note: $('note').classList.contains('is-on') ? $('note').textContent : '', mode: S.mode, level: S.level, players: S.m.players, rules: S.m.rules, target: S.m.target, picked: table.picked, method: Shell.S.method, out: brain.out, undo: canUndo(), champion: champion()
    };
  }

  function film() {
    const { set: round, order, leader, log, from } = M.CLIP;
    app.inert = true;
    app.dataset.replay = 'playing';
    Clock.rate = 1 / Math.min(10, Math.max(1, Number(params.get('slow')) || 1));
    S.m = M.create({ ...round, order });
    S.m.leader = leader;
    S.m.g = M.replay(S.m);
    log.slice(0, from).forEach((text) => M.act(S.m, text));
    cast.choose = () => Promise.resolve(log[S.m.log.length]);
    table.seat(0, true);
    table.show(g());
    drawList();
    render();
    wait(700).then(() => S.m.log.length === from && next());
  }

  function adopt(raw) {
    const kept = M.decode(raw);
    if (!kept) return false;
    const { match, mode } = kept;
    Object.assign(S, { m: match, mode, players: match.players, rules: match.rules, to: match.target });
    return true;
  }
  function reopen(raw) {
    halt();
    if (!adopt(raw)) {
      newMatch();
      return;
    }
    Shell.hold(!g().over && S.mode === 'computer');
    start();
  }

  function boot() {
    const set0 = Shell.get('tools', 'dominoes_set') || {};
    const pick = (value, list, other) => (list.includes(value) ? value : other);
    const mode = pick(Shell.get('tools', 'board_players') || set0.mode, ['computer', 'pair'], 'computer');
    S.mode = mode;
    S.level = pick(set0.level, [0, 1, 2], 1);
    S.players = pick(set0.players, [2, 3, 4], 2);
    S.rules = pick(set0.rules, ['draw', 'block'], 'draw');
    S.to = pick(set0.to, [50, 100, 150], 100);
    S.hue = set0.hue !== false;
    S.single = set0.single !== false;
    table.hue = S.hue;
    Shell.boot();
    new ResizeObserver(() => table.layout()).observe($('board'));
    if (params.get('qa') === '1') window.__tables = { check, S, table, board: table, brain, M, Clock, hide };
    if (filming) { film(); return; }
    Shell.wire({
      set, fresh, undo, hint, resume,
      hit: (key) => (key[0] === 't' ? choose(Number(key.slice(1))) : atEnd(Number(key.slice(1)))),
      chrome: () => { if (S.m) drawChrome(); },
      back: () => putDown(`t${table.picked}`)
    });
    const host = $('board');
    host.addEventListener('pointerdown', onDown);
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerup', onUp);
    host.addEventListener('pointercancel', onUp);
    document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
    if (!adopt(saves.take())) { newMatch(); return; }
    if (champion() < 0 && !begun() && S.mode !== mode) {
      S.mode = mode;
      newMatch();
      return;
    }
    if (begun() && !g().over && S.mode === 'computer') Shell.hold(true);
    start();
  }
  boot();
})();
