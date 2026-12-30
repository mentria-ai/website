(() => {
  'use strict';
  const T = window.LUDO_I18N;
  const Model = window.LudoModel;
  const Fx = window.LudoFx;
  const { TONE, token } = window.LudoArt;
  const { Board } = window.LudoView;
  const { Dice } = window.LudoDice;
  const { HOME } = Model;
  const { strings: P, name: GAME_NAME, prefix: PREFIX } = window.LUDO_PLAY;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const params = new URLSearchParams(location.search);
  const filming = params.get('replay') === 'moves';

  const app = $('ludo-app');
  const stage = $('stage');
  const card = $('card');
  const help = $('ludo-help');
  const saved = $('saved');
  const rollBtn = $('roll');
  const NAMES = [T.p_cyan, T.p_amber, T.p_pink, T.p_green];
  const GAME = 'ludo';
  const OLD_KEY = 'mentria_ludo_v1';

  const State = {
    g: Model.create(), mode: 'ai', who: Model.seated('ai'), run: 0, auto: true, method: '', press: null, pick: null, stop: -1,
    held: false, queue: [], again: [], local: null
  };
  const gate = new window.TurnGate(() => Fx.Clock.rate);
  const script = Model.REPLAY.steps.slice();
  const Luck = {
    die: () => 1 + Math.floor(Math.random() * 6),
    any: () => Math.random()
  };
  let asking = false;
  let covered = false;
  let dismissed = false;
  let finger = null;
  let spoken = '';
  let leadIn = '';

  const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), text);
  const tint = (text, p, more = {}) => fill(text, { ...more, name: text.startsWith('{name}') ? NAMES[p] : NAMES[p].toLocaleLowerCase(root.lang || undefined) });
  const online = () => State.mode === 'online';
  const human = (p) => (online() ? you(p) : State.who[p] === 'local');
  const you = (p) => (online() ? Online.isMe(p) : State.mode === 'ai' && p === 0);
  const nameOf = (p) => (you(p) ? T.you : online() ? Online.nameOf(p) : NAMES[p]);

  function storeGet(ns, key, old) {
    try {
      const kept = window.MentriaStore ? window.MentriaStore.get(ns, key) : null;
      if (kept !== null && kept !== undefined) return kept;
      return JSON.parse(localStorage.getItem(old));
    } catch (e) { return null; }
  }
  function storeSet(ns, key, value, old, opts) {
    if (filming) return;
    try {
      if (window.MentriaStore) window.MentriaStore.set(ns, key, value, opts);
      else localStorage.setItem(old, JSON.stringify(value));
    } catch (e) { return; }
  }
  const prefGet = (key) => storeGet('tools', key, `mentria_${key}`);
  const prefSet = (key, value) => storeSet('tools', key, value, `mentria_${key}`);

  function erase() {
    if (filming) return;
    try {
      if (window.MentriaStore) window.MentriaStore.remove('games', GAME);
      localStorage.removeItem(OLD_KEY);
    } catch (e) { return; }
  }
  function progress(raw) {
    const kept = Model.decodeSave(raw);
    if (!kept) return -1;
    const { seats, pos, rolls } = kept.game;
    const spots = seats.flatMap((p) => pos[p]);
    return rolls * 1e5 + spots.filter((v) => v === HOME).length * 1e3 + spots.reduce((sum, v) => sum + v + 1, 0);
  }
  const saver = window.GameSave.open({
    key: GAME,
    get: () => storeGet('games', GAME, OLD_KEY),
    set: (data, opts) => storeSet('games', GAME, data, OLD_KEY, opts),
    remove: erase,
    playing: () => !filming && !online() && State.g.won < 0,
    pack: () => Model.encodeSave(State.g, State),
    progress,
    same(raw) {
      const { base, log } = State.g;
      const theirs = String(raw.log || '');
      const n = Math.min(12, log.length, theirs.length);
      return JSON.stringify(raw.base) === JSON.stringify(base) && (!!base || (n > 0 && theirs.slice(0, n) === log.slice(0, n)));
    },
    ready: () => !asking,
    show: reopen,
    rest: (on, here) => { if (here) resume(); }
  });
  const save = saver.keep;
  const forget = saver.drop;
  function rememberSetup() {
    const { mode } = State;
    const { count, quick } = State.g;
    const was = prefGet('ludo_setup');
    if (was && was.mode === mode && was.players === count && !!was.quick === quick) return;
    prefSet('ludo_setup', { mode, players: count, quick });
  }

  function announce(text) {
    if (!leadIn && text === spoken) return;
    $('ludo-live').textContent = leadIn ? `${leadIn} ${text}` : text;
    leadIn = '';
    spoken = text;
  }

  function write(id, text) {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text;
  }

  function say(p, who, what, aloud = human(p)) {
    [rollBtn, card].forEach((el) => {
      el.style.setProperty('--tone', TONE[p].glow);
      el.style.setProperty('--soft', TONE[p].core);
    });
    write('say-who', who);
    write('say-what', what);
    if (aloud) announce(`${who}. ${what}`);
  }

  function label(m) {
    const values = { t: m.t + 1, n: m.to - m.from };
    if (m.from < 0) return fill(T.a11y_out, values);
    if (m.to === HOME) return fill(T.a11y_home, values);
    if (m.hits.length) return fill(T.a11y_capture, values);
    return fill(Model.isSafe(m.p, m.to) ? T.a11y_star : T.a11y_move, values);
  }

  const board = new Board($('board'), { label });
  const dice = new Dice($('tray'), { value: 6, seed: filming ? 20 : 0 });

  function roster() {
    const { g } = State;
    const goal = Model.goal(g);
    const now = online() && !Online.begun() ? -1 : Model.current(g);
    const cut = online() && !!mode.table && !!mode.table.cut && !mode.table.result;
    $('players').replaceChildren(...g.seats.map((p) => {
      const n = Model.homeCount(g, p);
      const on = g.won < 0 ? p === now : p === g.won;
      const dots = Array.from({ length: goal }, (_, i) => `<i${i < n ? ' class="is-in"' : ''}></i>`).join('');
      const li = document.createElement('li');
      const s = online() ? Online.stands(p) : null;
      const out = !!s && (s.away || s.leaving);
      const vague = online() && Online.unsure(p);
      const state = !s ? '' : s.kind === 'me' ? (cut ? ' is-gone' : '') : s.kind === 'friend' && !cut ? (s.here && !out ? ' is-here' : s.gone || out ? ' is-gone' : ' is-friend') : '';
      li.className = `ld-player${on ? ' is-on' : ''}${out ? ' is-away' : ''}${vague ? ' is-vague' : ''}${state}`;
      li.dataset.seat = p;
      li.style.cssText = vague ? '--tone:var(--term-border-strong);--soft:var(--term-fg)' : `--tone:${TONE[p].glow};--soft:${TONE[p].core}`;
      li.innerHTML = `${token(p)}<span class="ld-who"><span class="ld-name"></span><b class="ld-dot" aria-hidden="true"></b></span><span class="ld-home" role="img" aria-label="${fill(T.home_count, { n, goal })}">${dots}</span>`;
      li.querySelector('.ld-name').textContent = nameOf(p);
      return li;
    }));
    write('ludo-summary', `${g.seats.map((p) => {
      const base = g.pos[p].filter((v) => v < 0).length;
      const home = Model.homeCount(g, p);
      return fill(T.a11y_summary, { name: nameOf(p), home, base, board: 4 - home - base });
    }).join('. ')}.`);
  }

  function ready(on) {
    rollBtn.classList.toggle('is-ready', on);
    rollBtn.setAttribute('aria-disabled', String(!on));
  }

  const pressed = () => new Promise((go) => {
    ready(true);
    State.press = () => {
      State.press = null;
      ready(false);
      go();
    };
  });

  const byKeys = () => State.method === 'keyboard' || State.method === 'gamepad';

  const chosen = (moves) => new Promise((go) => {
    board.choose(moves);
    rollBtn.classList.add('is-asking');
    State.stop = -1;
    State.pick = (m) => {
      State.pick = null;
      State.stop = -1;
      rollBtn.classList.remove('is-asking');
      if (board.host.contains(document.activeElement)) rollBtn.focus({ preventScroll: true });
      go(m);
    };
    if (byKeys() && !blocked() && !helpOpen()) stopAt(0);
  });

  function stopAt(i) {
    State.stop = i;
    board.cursor(board.stops[i], true);
  }

  function step(direction) {
    if (!State.pick) return;
    stopAt(State.stop < 0 ? 0 : Model.step(board.stops, State.stop, direction, board.geo));
  }

  function confirmStop() {
    if (!State.pick) return;
    if (State.stop < 0) stopAt(0);
    else State.pick(board.stops[State.stop]);
  }

  const clear = () => new Promise((go) => {
    const look = () => { if (document.hidden || blocked() || helpOpen()) setTimeout(look, 150); else go(); };
    look();
  });

  function reason(p, hits) {
    const { why } = State.g;
    if (human(p)) return { six: T.why_six, home: T.why_home, capture: T.why_capture }[why] || '';
    if (why === 'capture') return !hits.length ? '' : hits.some((h) => you(h.p)) ? T.bot_capture_you : tint(T.bot_capture, hits[0].p);
    return { six: T.bot_six, home: T.bot_home }[why] || '';
  }

  function invite(p) {
    const why = reason(p, []);
    say(p, why || (you(p) ? T.turn_you : tint(T.turn_name, p)), why ? T.roll_again : T.roll);
  }

  const Seats = {
    local: {
      pace: 1,
      rest: { bust: 1300, none: 2500 },
      async roll(p) {
        invite(p);
        await pressed();
        return Luck.die();
      },
      async move(p, moves, rolled) {
        if (!State.auto || Model.choices(moves).length > 1) {
          say(p, rolled, T.choose);
          return chosen(moves);
        }
        say(p, rolled, T.only_move);
        board.choose(moves);
        await clear();
        await Fx.wait(320);
        await clear();
        return moves[0];
      }
    },
    bot: {
      pace: 1.35,
      rest: { bust: 900, none: 480 },
      async roll(p, hits) {
        const why = reason(p, hits);
        say(p, NAMES[p], why || T.rolling, hits.some((h) => you(h.p)));
        await Fx.wait(why ? 420 : 300);
        await clear();
        return Luck.die();
      },
      async move(p, moves, rolled) {
        say(p, rolled, T.moving);
        await Fx.wait(260);
        await clear();
        return Model.pick(State.g, moves, Luck.any);
      }
    },
    film: {
      pace: 1,
      async roll(p) {
        invite(p);
        await Fx.wait(700);
        return script.length ? script[0].roll : 0;
      },
      async move(p, moves, rolled) {
        const { t } = script.shift();
        const m = moves.find((o) => o.t === t);
        say(p, rolled, T.choose);
        board.choose(moves);
        await Fx.wait(620);
        board.cursor(m);
        await Fx.wait(380);
        return m;
      }
    }
  };
  const seatOf = (p) => (filming ? Seats.film : Seats[State.who[p]] || Seats.bot);

  function act(action) {
    const next = Model.apply(State.g, action);
    if (!next) return false;
    State.g = next;
    if (next.won >= 0) forget(true); else save();
    $('btn-undo').disabled = !canUndo();
    return true;
  }

  function face(p) {
    board.turnTo(p);
    dice.hue(p);
    if (human(p)) board.raise(p);
  }

  async function loop() {
    if (online()) return;
    const run = ++State.run;
    const off = () => run !== State.run;
    let hits = [];
    let last = -1;
    ready(false);
    dice.prepare();
    while (State.g.won < 0) {
      const p = Model.current(State.g);
      const seat = seatOf(p);
      if (p !== last) {
        if (last >= 0 && State.mode === 'hotseat') gate.close();
        last = p;
        face(p);
        roster();
      }
      if (!State.g.rolled) {
        dice.glow(0);
        const thrown = await seat.roll(p, hits);
        if (off()) return;
        if (!thrown) { app.dataset.replay = 'done'; return; }
        const value = State.queue.shift() || State.again.pop() || thrown;
        if (!act({ kind: 'roll', value })) continue;
        hits = [];
        if (human(p)) say(p, nameOf(p), T.rolling, false);
        await dice.roll(value, { pace: seat.pace }).done;
        if (off()) return;
        dice.prepare();
      }
      const { die, sixes } = State.g;
      const moves = Model.moves(State.g);
      const rolled = you(p) ? fill(T.rolled_you, { n: die }) : tint(T.rolled_name, p, { n: die });
      if (!moves.length) {
        const bust = sixes > 2;
        if (bust) say(p, T.three_sixes, T.three_sixes_end);
        else say(p, rolled, !human(p) ? T.no_move_bot : State.g.pos[p].some((v) => v >= 0 && v < HOME) ? T.no_move_you : T.no_six);
        await Fx.wait(bust ? seat.rest.bust : seat.rest.none);
        if (off()) return;
        act({ kind: 'pass' });
        continue;
      }
      board.raise(p);
      const m = await seat.move(p, moves, rolled);
      if (off()) return;
      if (!m || !act({ kind: 'move', p: m.p, t: m.t, from: m.from, to: m.to })) continue;
      hits = m.hits;
      await board.go(m).ready;
      if (off()) return;
      roster();
    }
    finish(run, State.g.won);
  }

  const winText = (p) => (you(p) ? T.win_you : tint(T.win_name, p));

  async function finish(run, p) {
    say(p, winText(p), State.g.quick ? T.quick_home : T.all_home, true);
    dice.glow(0);
    await board.win(p).done;
    if (run !== State.run) return;
    result(p, winText(p));
  }

  function result(p, title, reason = '') {
    const { g } = State;
    const own = online() ? Online.mine() : 0;
    write('card-title', title);
    write('card-reason', reason);
    $('card-reason').hidden = !reason;
    [card].forEach((el) => el.style.setProperty('--soft', TONE[p].core));
    write('card-rolls', String(g.rolls));
    write('card-takes', String(State.mode === 'hotseat' ? g.takes.reduce((sum, n) => sum + n, 0) : g.takes[own]));
    write('card-takes-name', State.mode === 'hotseat' ? T.captures : T.captures_you);
    drawAgain();
    card.hidden = false;
    if (!blocked() && !helpOpen()) $('btn-card-new').focus({ preventScroll: true });
  }

  function seeBoard() {
    if (card.hidden) return;
    card.hidden = true;
    board.unveil();
    const { g } = State;
    if (online()) {
      rollBtn.focus({ preventScroll: true });
      return;
    }
    say(g.won, winText(g.won), T.play_again, false);
    ready(true);
    State.press = () => fresh();
    rollBtn.focus({ preventScroll: true });
  }

  function lay() {
    const { g } = State;
    State.run++;
    State.press = null;
    State.pick = null;
    State.stop = -1;
    gate.open();
    rollBtn.classList.remove('is-asking');
    card.hidden = true;
    board.load(g.seats, g.pos);
    dice.finish();
    if (g.rolled) dice.set(g.die);
    tabs();
    roster();
  }

  function fresh(setup = {}) {
    if (online()) return;
    const inside = [card, saved, board.host].some((el) => el.contains(document.activeElement));
    const { count, quick, mode } = { ...State.g, mode: State.mode, ...setup };
    State.g = Model.create({ count, quick });
    State.again.length = 0;
    State.mode = mode;
    State.who = Model.seated(mode);
    hold(false);
    lay();
    save();
    rememberSetup();
    if (inside) rollBtn.focus({ preventScroll: true });
    loop();
  }

  function hold(on) {
    State.held = on;
    $('btn-undo').disabled = !canUndo();
    saved.hidden = !on;
    rollBtn.parentElement.classList.toggle('is-held', on);
  }

  function resume() {
    if (!State.held) return;
    const inside = saved.contains(document.activeElement);
    hold(false);
    if (inside) rollBtn.focus({ preventScroll: true });
    loop();
  }

  const spent = (b) => b.getAttribute('aria-disabled') === 'true';
  function drawAgain() {
    const t = online() ? mode.table : null;
    const asked = !!t && (t.asked('again') || !!t.k.then);
    const b = $('btn-card-new');
    const now = asked && !spent(b);
    b.setAttribute('aria-disabled', String(asked));
    b.textContent = !online() ? T.new_game : asked ? P.ask.again_sent : t && t.offered('again') >= 0 ? P.ask.accept : P.ask.again_offer;
    if (!now || card.hidden) return;
    spoken = '';
    announce(P.ask.again_sent);
  }

  const newsWords = (on) => { const b = $('btn-friends'); b.classList.toggle('is-news', on); if (on) b.setAttribute('aria-label', `${P.bar.friends}. ${P.panel.chat_new}`); else b.removeAttribute('aria-label'); };
  let noteTimer = 0;
  function chatNote({ name, text }) {
    const line = `${name}: ${text}`;
    clearTimeout(noteTimer);
    write('chat-note', line);
    $('chat-note').classList.add('is-on');
    announce(line);
    noteTimer = setTimeout(() => $('chat-note').classList.remove('is-on'), 3000 + Math.min(4000, text.length * 40));
  }

  const canUndo = () => State.mode === 'hotseat' && !State.held && State.g.won < 0 && /\d/.test(State.g.log);
  function undo() {
    if (asking || !canUndo()) return;
    const was = Model.back(State.g);
    if (!was) return;
    State.g = was.game;
    State.again.push(was.die);
    lay();
    $('btn-undo').disabled = !canUndo();
    save();
    loop();
  }

  const running = () => State.g.won < 0 && Model.begun(State.g);
  async function sure(text, words = { act: 'new_game' }) {
    if (asking) return false;
    if (!window.mentriaConfirm) return true;
    asking = true;
    try { return !!(await window.mentriaConfirm(text, { danger: true, ...words })); } catch (e) { return false; } finally { asking = false; }
  }
  async function change(setup) {
    if (asking) return;
    if (setup.mode === 'online') { goOnline(null); return; }
    if (online()) {
      if (!setup.mode) { mode.another(sure, () => openPanel(true)); return; }
      goHome();
      if (setup.mode === State.mode) return;
    }
    if (running() && !(await sure(T.confirm_restart))) return;
    if (setup.mode) prefSet('board_players', setup.mode === 'hotseat' ? 'pair' : 'computer');
    fresh(setup);
  }

  function tabs() {
    const { g } = State;
    const mark = (host, key, value) => $(host).querySelectorAll('button').forEach((b) => {
      const on = b.dataset[key] === String(value);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
    mark('mode-tabs', 'mode', State.mode);
    mark('count-tabs', 'count', g.count);
    $('btn-quick').setAttribute('aria-checked', g.quick);
    $('btn-auto').setAttribute('aria-checked', State.auto);
    $('btn-undo').hidden = State.mode !== 'hotseat' || filming;
    app.dataset.mode = State.mode;
    chrome();
  }

  function chrome() {
    const t = online() ? mode.table : null;
    $('btn-quick').hidden = online();
    $('btn-friends').hidden = !online();
    $('btn-resign').hidden = !t || t.size !== 2;
    $('btn-resign').disabled = !t || !t.state || !!t.result || !!t.elsewhere || t.givenAway;
    $('btn-friends').setAttribute('aria-expanded', String(!$('panel').hidden));
    const talking = t && !['waiting', 'lobby'].includes(t.phase);
    write('panel-h', talking ? P.panel.chat : P.mode);
    const n = mode.waiting();
    write('mode-count', n && !online() ? String(n) : '');
    drawAgain();
  }

  let tellTimer = 0;
  let quietNow = () => {};
  function quiet() {
    clearTimeout(tellTimer);
    $('told').classList.remove('is-on');
    quietNow();
  }
  function told(text, ms = 0) {
    quiet();
    write('told', text);
    $('told').classList.add('is-on');
    announce(text);
    return new Promise((go) => {
      quietNow = go;
      tellTimer = setTimeout(quiet, (ms || Math.max(1800, 700 + text.length * 32)) / Fx.Clock.rate);
    });
  }

  const stepBack = window.MentriaUI && window.MentriaUI.backLayer ? window.MentriaUI.backLayer(() => openPanel(false)) : () => {};

  function cover() {
    const el = $('panel');
    const side = document.querySelector('.ld-side');
    const edge = el.hidden ? Infinity : getComputedStyle(side).visibility === 'hidden' ? -Infinity : app.getBoundingClientRect().top + el.offsetTop;
    for (const part of side.querySelectorAll(':scope > .ld-throw, :scope > .ld-acts')) { const r = part.getBoundingClientRect(); part.inert = r.top + r.height / 2 > edge; }
    stepBack(!el.hidden && getComputedStyle(el).position === 'absolute');
  }

  let homeless = false;
  function toDie() {
    rollBtn.focus({ preventScroll: true });
    homeless = document.activeElement !== rollBtn;
  }

  function openPanel(on, focus = false, byItself = false) {
    const el = $('panel');
    if (el.hidden === !on) { chrome(); return; }
    const inside = el.contains(document.activeElement);
    const under = document.querySelector('.ld-side').contains(document.activeElement);
    el.hidden = !on;
    app.dataset.panel = on ? '1' : '0';
    if (on) $('chat-note').classList.remove('is-on');
    cover();
    chrome();
    if (on && (focus || under)) $('panel-h').focus({ preventScroll: true });
    else if (!on && (inside || homeless)) (online() && !byItself && !homeless ? $('btn-friends') : rollBtn).focus({ preventScroll: true });
    if (!on) homeless = false;
  }

  function goOnline(id) {
    if (!online()) {
      spoken = '';
      $('ludo-live').textContent = '';
      State.local = { g: State.g, mode: State.mode, who: State.who, held: State.held, again: State.again.slice() };
      save();
      hold(false);
      saver.aside(true);
      State.mode = 'online';
      Online.blank();
    }
    if (!id) openPanel(true);
    mode.enter(id);
  }

  function goHome() {
    const { held, again, ...was } = State.local;
    spoken = '';
    leadIn = '';
    $('chat-note').classList.remove('is-on');
    State.run++;
    quiet();
    openPanel(false);
    $('clock').style.opacity = 0;
    Object.assign(State, was, { local: null });
    State.again.splice(0, State.again.length, ...again);
    mode.quit();
    board.face(0);
    lay();
    hold(held);
    ready(false);
    saver.aside(false);
    const p = Model.current(State.g);
    face(p);
    if (held) say(p, T.turn_you, T.roll, false); else loop();
  }

  const Online = window.LudoOnline.create({
    T, P, State, board, dice, say, roster, lay, invite, pressed, chosen, ready, face, colours: NAMES,
    mode: () => mode,
    live(text) {
      const twice = !leadIn && text === spoken && !$('ludo-live').textContent.endsWith('\u00a0');
      spoken = '';
      announce(twice ? `${text}\u00a0` : text);
      spoken = text;
    },
    lead: (text) => { leadIn = text; },
    hint: (text) => write('say-what', text),
    told,
    panel: (on, focus) => openPanel(on, focus, true),
    ring(q) {
      const el = $('clock');
      el.style.opacity = q ? 1 : 0;
      if (q) el.firstElementChild.style.strokeDashoffset = (100 * (1 - q)).toFixed(1);
    },
    rest() {
      State.press = null;
      State.pick = null;
      State.stop = -1;
      gate.open();
      ready(false);
      rollBtn.classList.remove('is-asking');
      if (board.moves.length) board.choose([]);
      if (!card.hidden) { card.hidden = true; board.unveil(); }
    },
    async card(p, title, won, reason) {
      const run = State.run;
      say(p, title, reason || (State.g.quick ? T.quick_home : T.all_home), true);
      dice.glow(0);
      if (won) await board.win(p).done;
      if (run === State.run && online()) result(p, title, reason);
    }
  });

  const mode = window.FriendMode.create({
    rules: Online.rules, strings: P, name: GAME_NAME, prefix: PREFIX, online,
    show: (text) => told(text, 5000), changed: () => chrome(), announce, unfocus: toDie,
    mount: (lib) => ({
      view: { ...Online.view, ask: (d) => { mode.ask(d); }, list: chrome, tell: told, showPanel: (on) => openPanel(on), bars: () => { if (online()) { roster(); chrome(); } }, clear: () => { if (online()) Online.blank(); } },
      setup: Online.setup(lib), together: true, colours: Online.names, tones: Online.tones, most: 14,
      board: { label: T.see_board, show: () => openPanel(false) },
      onNews: newsWords, onSay: chatNote
    })
  });

  let toldTimer = 0;
  function explain(which) {
    clearTimeout(toldTimer);
    Object.assign(app.dataset, { hint: which, told: '1' });
    toldTimer = setTimeout(() => { delete app.dataset.told; }, 4000);
  }

  function flipAuto() {
    State.auto = !State.auto;
    explain('auto');
    prefSet('ludo_auto_move', State.auto);
    tabs();
  }

  function blocked() {
    if (asking || covered || saver.away()) return true;
    const dialog = $('m-dialog');
    if (!dialog) return false;
    if (dialog.hasAttribute('data-open')) return true;
    try { return dialog.matches(':popover-open'); } catch (e) { return false; }
  }
  function helpOpen() { try { return help.matches(':popover-open'); } catch (e) { return false; } }
  function openHelp() {
    if (!help.showPopover || helpOpen()) return;
    help.showPopover();
    help.querySelector('.game-help-x').focus({ preventScroll: true });
  }

  function paintMethod() {
    help.querySelectorAll('[data-method]').forEach((el) => el.classList.toggle('is-active', el.dataset.method === State.method));
  }
  function setMethod(method) {
    if (State.method === method) return;
    State.method = method;
    if (method === 'touch' && State.stop >= 0) {
      State.stop = -1;
      board.cursor(null);
    }
    prefSet('ludo_last_input', method);
    paintMethod();
  }

  function playAgain() {
    if (!online()) { fresh(); return; }
    if (spent($('btn-card-new'))) return;
    mode.friend.offer('again').then(chrome);
    chrome();
  }

  const press = () => { if (!gate.press() && State.press && card.hidden && !State.held && !blocked() && !helpOpen()) State.press(); };

  function onClick(e) {
    const { x, y } = finger || { x: e.clientX, y: e.clientY };
    finger = null;
    if (dismissed) {
      dismissed = false;
      return;
    }
    if (blocked()) return;
    if (e.target.closest('#friend-panel')) return;
    const b = e.target.closest('button');
    if (!b) {
      if (!State.pick || !board.host.contains(e.target)) return;
      const pawn = e.detail === 0 && e.target.closest('.tk.is-live');
      const m = pawn ? board.moves.find((o) => `${o.p}-${o.t}` === pawn.dataset.pawn) : board.find(x, y);
      if (m) State.pick(m);
    } else if (b.dataset.mode) { if (b.dataset.mode !== State.mode) change({ mode: b.dataset.mode }); }
    else if (b.dataset.count) { if (Number(b.dataset.count) !== State.g.count) change({ count: Number(b.dataset.count) }); }
    else if (b === rollBtn) press();
    else if (b.id === 'btn-undo') undo();
    else if (b.id === 'btn-new' || b.id === 'btn-saved-new') change({});
    else if (b.id === 'btn-quick') {
      explain('quick');
      change({ quick: !State.g.quick });
    }
    else if (b.id === 'btn-auto') flipAuto();
    else if (b.id === 'btn-card-new') playAgain();
    else if (b.id === 'btn-friends') openPanel($('panel').hidden, true);
    else if (b.id === 'btn-panel-close') openPanel(false);
    else if (b.id === 'btn-resign') mode.resign(sure);
    else if (b.id === 'btn-card-see') seeBoard();
    else if (b.id === 'btn-resume') resume();
  }

  const ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

  function onCardKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      seeBoard();
      return true;
    }
    if (e.key !== 'Tab') return false;
    e.preventDefault();
    const list = [$('btn-card-see'), $('btn-card-new')];
    list[document.activeElement === list[0] ? 1 : 0].focus();
    return true;
  }

  const from = (e, where) => !!(e.target.closest && e.target.closest(where));

  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || blocked() || helpOpen()) return;
    const k = e.key;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) {
      if (k === 'Escape' && !$('panel').hidden && from(e, '#panel')) { e.preventDefault(); openPanel(false); }
      return;
    }
    const free = e.target === document.body || e.target === root;
    const pawn = e.target.closest && e.target.closest('.tk.is-live');
    const go = k === 'Enter' || k === ' ';
    if (go && e.repeat) { e.preventDefault(); return; }
    if (go || ARROWS[k]) setMethod('keyboard');
    if (!card.hidden && onCardKey(e)) return;
    if (k === 'Escape' && !$('panel').hidden) {
      e.preventDefault();
      openPanel(false);
      return;
    }
    if (from(e, '#panel, #ask')) return;
    if (ARROWS[k]) {
      if (!State.pick || !(free || pawn || e.target === rollBtn)) return;
      e.preventDefault();
      step(ARROWS[k]);
    } else if (go) {
      if (!free && !pawn && !(e.target === rollBtn && State.pick)) return;
      e.preventDefault();
      if (!card.hidden) playAgain();
      else if (State.held) resume();
      else if (State.pick) confirmStop();
      else press();
    } else if (e.repeat) return;
    else if (k === '?') openHelp();
    else if (k.toLowerCase() === 'n') change({});
    else if (k.toLowerCase() === 'u') undo();
  }

  function wirePad() {
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:direction', (e) => {
      const direction = e.detail && e.detail.direction;
      if (!direction || blocked()) return;
      setMethod('gamepad');
      if (helpOpen()) return;
      const pair = !card.hidden ? [$('btn-card-see'), $('btn-card-new')] : State.held ? [$('btn-saved-new'), $('btn-resume')] : null;
      if (pair) pair[direction === 'left' || direction === 'up' ? 0 : 1].focus({ preventScroll: true });
      else step(direction);
    });
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (!e.detail || !e.detail.pressed || blocked()) return;
      const n = e.detail.name;
      if (!['a', 'b', 'x', 'start'].includes(n)) return;
      setMethod('gamepad');
      if (helpOpen()) help.hidePopover();
      else if (n === 'start') openHelp();
      else if (!card.hidden) { if (n === 'b' || document.activeElement === $('btn-card-see')) seeBoard(); else playAgain(); }
      else if (n === 'b') openPanel(false);
      else if (n === 'x') undo();
      else if (State.held) { if (document.activeElement === $('btn-saved-new')) change({}); else resume(); }
      else if (State.pick) confirmStop();
      else press();
    });
  }

  function fit() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    const px = Math.floor(Math.min(w / 15, h / 15.3) * dpr) / dpr;
    if (px !== board.px || !board.scale) board.size(px);
    if (!$('panel').hidden) cover();
  }

  function wire() {
    app.addEventListener('click', onClick);
    app.addEventListener('pointerdown', (e) => {
      finger = { x: e.clientX, y: e.clientY };
      dismissed = helpOpen();
      setMethod('touch');
    }, true);
    app.addEventListener('contextmenu', (e) => { if (board.host.contains(e.target)) e.preventDefault(); });
    board.host.addEventListener('focusin', (e) => {
      const pawn = e.target.closest('.tk');
      const i = pawn ? board.stops.findIndex((m) => `${m.p}-${m.t}` === pawn.dataset.pawn) : -1;
      if (i >= 0 && i !== State.stop) {
        State.stop = i;
        board.cursor(board.stops[i]);
      }
    });
    document.addEventListener('keydown', onKey);
    window.ResultKeys.watch({ card, stage, main: () => $('btn-card-new'), busy: () => blocked() || helpOpen() });
    wirePad();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      board.finish();
      dice.finish();
    });
    document.addEventListener('mentria:overlay', (e) => { covered = !!(e.detail && e.detail.open); });
    help.addEventListener('toggle', paintMethod);
  }

  function facts() {
    const { base, log, ...g } = State.g;
    return {
      ...g, mode: State.mode, turns: log.length, now: Model.current(g), moves: Model.moves(State.g), stops: board.stops, stop: State.stop, auto: State.auto, method: State.method,
      ready: !!State.press && !gate.early, choosing: !!State.pick, held: State.held, card: !card.hidden, busy: Fx.Clock.live.size,
      px: board.px, dice: dice.value, fallbacks: dice.fallbacks, who: $('say-who').textContent, what: $('say-what').textContent
    };
  }

  function check() {
    const { g } = State;
    const wrong = [];
    const box = board.host.getBoundingClientRect();
    const { pawns, crowds } = board.rests();
    let off = 0;
    if (online() && !Online.same()) wrong.push('not the table\'s position');
    if (JSON.stringify(board.pos) !== JSON.stringify(g.pos)) wrong.push(`board ${JSON.stringify(board.pos)}, game ${JSON.stringify(g.pos)}`);
    if (board.pawns.size !== g.seats.length * 4) wrong.push(`${board.pawns.size} pawns`);
    if (!Fx.Clock.live.size) {
      board.pawns.forEach(({ el }, key) => {
        const r = pawns.get(key);
        const b = el.getBoundingClientRect();
        const far = Math.max(Math.abs((b.left + b.right) / 2 - box.left - r.x * board.px), Math.abs((b.top + b.bottom) / 2 - box.top - r.y * board.px), Math.abs(b.width - r.k * board.px));
        off = Math.max(off, far);
        if (far > 0.75) wrong.push(`${key} is ${far.toFixed(2)}px off`);
        if (Math.abs(getComputedStyle(el).opacity - r.o) > 0.01) wrong.push(`${key} opacity ${getComputedStyle(el).opacity}, not ${r.o}`);
        if (el.getAnimations({ subtree: true }).some((a) => !(a instanceof CSSTransition) && !(a instanceof CSSAnimation))) wrong.push(`${key} still moving`);
      });
      const counts = [...board.host.querySelectorAll('.lb-count')].map((el) => el.textContent).sort().join();
      if (counts !== [...crowds.values()].map((c) => String(c.n)).sort().join()) wrong.push(`counts ${counts}`);
      if ([board.el.under, board.el.over].some((c) => getComputedStyle(c).display !== 'none')) wrong.push('canvas left on');
      if (g.rolled && dice.value !== g.die) wrong.push(`die ${dice.value}, not ${g.die}`);
    }
    const dots = [...$('players').children].map((li) => li.querySelectorAll('.is-in').length).join();
    if (!Fx.Clock.live.size && dots !== g.seats.map((p) => Model.homeCount(g, p)).join()) wrong.push(`dots ${dots}`);
    if (!(online() && !Online.begun()) && !$('players').querySelector(`[data-seat="${g.won < 0 ? Model.current(g) : g.won}"].is-on`) && !Fx.Clock.live.size) wrong.push('player row');
    return { ok: !wrong.length, wrong, off, ...facts() };
  }

  function open(raw, first) {
    let kept = Model.decodeSave(raw);
    const setup = prefGet('ludo_setup') || {};
    const liked = first ? prefGet('board_players') : null;
    const mode = liked ? (liked === 'pair' ? 'hotseat' : 'ai') : setup.mode === 'hotseat' ? 'hotseat' : 'ai';
    if (kept && liked && !kept.game.rolls && kept.mode !== mode) kept = null;
    State.mode = kept ? kept.mode : mode;
    State.who = kept ? kept.who : Model.seated(mode);
    State.g = kept ? kept.game : Model.create({ count: [2, 3, 4].includes(setup.players) ? setup.players : liked === 'pair' ? 2 : 4, quick: setup.quick === true });
    return !!kept;
  }
  function greet(kept) {
    const p = Model.current(State.g);
    face(p);
    if (kept && Model.begun(State.g)) {
      say(p, T.turn_you, T.roll, false);
      hold(true);
      return;
    }
    save();
    rememberSetup();
    loop();
  }
  function reopen(raw) {
    const kept = open(raw);
    State.again.length = 0;
    hold(false);
    lay();
    ready(false);
    greet(kept);
    return kept;
  }

  function boot() {
    const kept = open(filming ? Model.REPLAY.save : saver.take(), !filming);
    State.auto = prefGet('ludo_auto_move') !== false;
    State.method = prefGet('ludo_last_input') || '';
    lay();
    fit();
    new ResizeObserver(fit).observe(stage);
    if (!filming) wire();
    paintMethod();
    setTimeout(() => board.warm(), 300);
    if (params.get('qa') === '1') window.__ludo = { check, facts, mode, gate, queue: State.queue, board, dice, luck: Luck, seats: Seats };
    if (filming) {
      app.inert = true;
      app.dataset.replay = 'playing';
      Fx.Clock.pace(1 / Math.min(10, Math.max(1, Number(params.get('slow')) || 1)));
      loop();
      return;
    }
    greet(kept);
    saver.begin(kept);
    mode.begin(goOnline);
    setInterval(() => { if (online()) Online.clock(); }, 250);
  }
  boot();
})();
