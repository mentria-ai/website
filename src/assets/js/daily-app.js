(() => {
  'use strict';
  const D = window.MentriaDaily;
  const Card = window.DailyCard;
  const Puzzles = window.DailyPuzzles;
  const { W, make } = Card;
  const { lang, prefix, names: NAMES, mines: { see_board: SEE }, sudoku: LEVELS } = window.DAILY_SETUP;
  const { DAY, GAMES } = D;
  const root = document.documentElement;
  const app = document.getElementById('dy-app');
  const frame = app.closest('.terminal-frame');
  const params = new URLSearchParams(location.search);
  const phone = window.matchMedia('(max-width: 760px), (max-height: 500px) and (pointer: coarse)');
  const $ = (sel, el = app) => el.querySelector(sel);
  const $$ = (sel, el = app) => [...el.querySelectorAll(sel)];

  const tryDay = params.get('day');
  const trying = ['beta.mentria.ai', 'localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && D.isDate(tryDay);
  const TRY = 'mentria.daily-try.';
  const memory = new Map();
  const S = window.MentriaStore;
  const real = S && S.status() !== 'blocked'
    ? { get: (k) => S.get('games', k), set: (k, v, o) => S.set('games', k, v, o), list: () => S.list('games'), time: (k) => (S.getMeta('games', k) || {}).mtime }
    : { get: (k) => memory.get(k) || null, set: (k, v) => memory.set(k, v), list: () => [...memory.keys()] };

  const trial = {
    get: (k) => JSON.parse(sessionStorage.getItem(TRY + k)),
    set: (k, v) => sessionStorage.setItem(TRY + k, JSON.stringify(v)),
    list: () => Object.keys(sessionStorage).filter((k) => k.startsWith(TRY)).map((k) => k.slice(TRY.length))
  };
  const store = trying ? trial : real;
  const shift = trying ? (D.numberOf(tryDay) - D.create({ store }).today()) * DAY : 0;
  const daily = D.create({ store, now: () => Date.now() + shift });
  const filming = params.get('replay') === 'minesweeper';

  let view = 'hub';
  let playing = '';
  let seen = daily.today();
  let covered = false;
  let flown = 0;
  let helped = false;
  let leaving = false;

  const say = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const dateText = (date, options) => new Date(`${date}T00:00:00Z`).toLocaleDateString(lang, { timeZone: 'UTC', ...options });
  const longDate = (date) => dateText(date, { weekday: 'long', day: 'numeric', month: 'long' });
  const shortDate = (date) => dateText(date, { day: 'numeric', month: 'long' });
  const toast = (text) => window.MentriaUI.toast(text);
  const screens = Object.fromEntries(GAMES.map((id) => [id, $(`[data-screen="${id}"]`)]));
  const cardOf = (id) => $('[data-card]', screens[id]);
  const helpOf = (id) => document.getElementById(`dy-help-${id}`);

  function blocked() {
    const dialog = document.getElementById('m-dialog');
    if (covered || (dialog && dialog.hasAttribute('data-open'))) return true;
    try { return !!dialog && dialog.matches(':popover-open'); } catch (e) { return false; }
  }
  const helpOpen = () => { try { return view !== 'hub' && helpOf(view).matches(':popover-open'); } catch (e) { return false; } };

  const lineFor = (id, date, r) => {
    const facts = Puzzles.facts(date);
    return D.lineOf(W, id, r, { mate: facts.mate, level: LEVELS[`diff_${facts.level}`] });
  };
  const partFor = (id, date) => {
    const r = daily.result(id, date);
    return { name: NAMES[id], line: lineFor(id, date, r), rows: r.r.split('/') };
  };
  const textFor = (id, date) => {
    const n = D.numberOf(date);
    if (id === 'day') return D.shareDay({ name: W.say('share_name', { game: W.say('name') }), n, parts: GAMES.map((g) => partFor(g, date)) });
    return D.shareText({ ...partFor(id, date), name: W.say('share_name', { game: NAMES[id] }), n });
  };
  const allDone = (date) => GAMES.every((id) => daily.result(id, date));

  const THUMBS = {
    minesweeper: (p) => window.DailyMines.thumb(p),
    chess: (p, r) => window.DailyChess.thumb(p, r),
    sudoku: (p, done) => window.DailySudoku.thumb(p, done)
  };
  const BLANK = { puzzle: new Array(81).fill(0), solution: new Array(81).fill(0) };

  function picture(box, id, date, r) {
    if (r && id === 'minesweeper') { box.replaceChildren(Card.map(r.r.split('/'))); return; }
    if (id !== 'sudoku') { box.innerHTML = THUMBS[id](Puzzles.now({ game: id, date }), r); return; }
    box.innerHTML = THUMBS.sudoku(BLANK);
    Puzzles.of({ game: id, date }).then((p) => {
      if (!box.isConnected || box.dataset.date !== date) return;
      box.innerHTML = THUMBS.sudoku(p, !!r);
      if (Card.calm() || document.hidden) return;
      $$('text', box).forEach((el) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }));
    });
  }

  function blurb(id, date) {
    if (id === 'minesweeper') return W.say('blurb_minesweeper');
    const facts = Puzzles.facts(date);
    if (id === 'sudoku') return W.say('blurb_sudoku', { level: LEVELS[`diff_${facts.level}`] });
    return `${W.say(`blurb_chess_${Puzzles.now({ game: id, date }).pos.turn}`, { n: facts.mate })}`;
  }

  function button(cls, data, text) {
    const b = make('button', cls, text);
    b.type = 'button';
    Object.assign(b.dataset, data);
    return b;
  }
  function link(cls, id, text) {
    const a = make('a', cls, text);
    a.href = `${prefix}/tools/${id}/`;
    return a;
  }

  function card(id, date, preview) {
    const r = preview ? null : daily.result(id, date);
    const state = preview ? 'soon' : daily.stateOf(id, date);
    const box = make('article', 'dy-p');
    box.dataset.game = id;
    box.dataset.state = state;
    const pic = preview ? link('dy-p__pic', id) : button('dy-p__pic', { open: id });
    pic.tabIndex = -1;
    pic.setAttribute('aria-hidden', 'true');
    const art = make('span', 'dy-p__art');
    art.dataset.date = date;
    pic.append(art);
    const text = make('div', 'dy-p__text');
    text.append(make('h3', '', NAMES[id]), make('p', '', r ? lineFor(id, date, r) : blurb(id, date)));
    const acts = make('div', 'dy-p__acts');
    if (preview) acts.append(link('dy-btn', id, W.say('open_normal', { game: NAMES[id] })));
    else if (r) acts.append(button('dy-btn dy-btn--main', { share: id }, W.say('share')), button('dy-link', { open: id }, W.say('result')));
    else acts.append(button('dy-btn dy-btn--main', { open: id }, W.say(state === 'open' ? 'resume' : 'play')));
    const old = preview ? null : daily.waiting(id);
    if (old) acts.append(button('dy-link', { open: id, date: old }, W.say('finish_old', { n: D.numberOf(old) })));
    box.append(pic, text, acts);
    picture(art, id, date, r);
    return box;
  }

  function drawHub() {
    const n = daily.today();
    const preview = n < 1;
    const date = preview ? D.dateOf(0) : daily.date();
    const held = app.contains(document.activeElement) && document.activeElement.dataset.open;
    say($('.dy-hub [data-n]'), preview ? '' : `#${n}`);
    say($('[data-date]'), preview ? W.say('starts', { date: longDate(D.FIRST) }) : W.say('date', { date: longDate(date) }));
    say($('[data-left-word]'), W.say(preview ? 'starts_in' : 'next_in'));
    $('[data-cards]').replaceChildren(...GAMES.map((id) => card(id, date, preview)));
    $('.dy-week').hidden = preview;
    $('[data-day]').hidden = preview || !allDone(date);
    if (!preview) {
      const s = daily.streak();
      const { hold } = s;
      const paused = hold && !s.current;
      const run = paused ? hold.days : s.current;
      say($('[data-streak]'), String(run));
      say($('[data-streak-word]'), `${run ? W.count('streak', run) : W.say('streak')}${paused ? `${W.say('sep')}${W.say('on_hold')}` : ''}`);
      say($('[data-streak-note]'), hold ? W.say('streak_mend', { game: NAMES[hold.game], n: hold.to }) : W.say({ safe: 'streak_safe', lost: 'streak_lost', keep: 'streak_note', start: 'streak_start' }[s.note]));
      $('[data-week]').replaceChildren(...s.week.map((day) => {
        const li = make('li', day === n ? 'is-today' : '');
        const got = s.days.has(day);
        const when = D.dateOf(day);
        const name = make('span', '', dateText(when, { weekday: 'narrow' }));
        name.setAttribute('aria-hidden', 'true');
        li.append(make('i', `sq sq--${got ? 'g' : day === n ? 'next' : 'k'}`), name, make('span', 'sr-only', `${longDate(when)}${got ? `${W.say('sep')}${W.say('day_solved')}` : ''}`));
        return li;
      }));
    }
    tick();
    if (held) { const b = $(`.dy-p__acts [data-open="${held}"]`); if (b) b.focus({ preventScroll: true }); }
  }

  function leftText() {
    const ms = daily.left();
    const days = Math.floor(ms / DAY);
    return days ? `${W.count('days_left', days)} ${D.clock(ms - days * DAY)}` : D.clock(ms);
  }
  function tick() {
    const text = leftText();
    $$('[data-left]').forEach((el) => say(el, text));
    if (daily.today() === seen) return;
    seen = daily.today();
    if (view === 'hub') drawHub();
    else if (games[view].over()) showCard(view, playing, daily.result(view, playing), null, cardNotes);
    else if (!games[view].begun()) freshDay();
    else if (daily.over(playing)) late();
  }

  function freshDay() {
    playing = daily.date();
    remember();
    toast(W.say('new_day'));
    setView(view);
  }
  function late() {
    toast(W.say('too_late'));
    leave();
  }
  function halt(begun) {
    if (filming) return false;
    if (!begun && D.numberOf(playing) !== daily.today()) { freshDay(); return true; }
    if (!daily.moved(view, playing)) return false;
    toast(W.say('elsewhere'));
    setView(view);
    return true;
  }

  function room(stage) {
    if (phone.matches) return { w: stage.clientWidth, h: stage.clientHeight };
    return { w: stage.clientWidth, h: Math.min(600, Math.max(380, window.innerHeight - 200)) };
  }
  const shared = { daily, room, halt, onEnd, onLate: late, covered: () => blocked() || helpOpen() };
  const games = {
    minesweeper: window.DailyMines.mount({ root: screens.minesweeper, ...shared }),
    chess: window.DailyChess.mount({ root: screens.chess, ...shared }),
    sudoku: window.DailySudoku.mount({ root: screens.sudoku, ...shared })
  };

  let cardNotes = null;
  function onEnd(id, date, r, from, notes) {
    if (view === id && date === playing) showCard(id, date, r, from, notes);
    if (from && r.s) window.MentriaUI.goodMoment('daily', cardOf(id));
  }

  function nextFor(id, date) {
    const more = { href: `${prefix}/tools/${id}/`, text: W.say('more', { game: NAMES[id] }) };
    if (daily.today() !== D.numberOf(date)) return [{ act: 'back', text: W.say('todays') }, more];
    const open = GAMES.find((g) => g !== id && !daily.result(g, date));
    return [open ? { act: 'next', game: open, text: W.say('play_game', { game: NAMES[open] }) } : { act: 'share-day', text: W.say('share_day') }, more];
  }

  function showCard(id, date, r, from, notes) {
    if (!r && !filming) return;
    const host = cardOf(id);
    const starts = from && from.length ? Card.measure(from) : null;
    const next = nextFor(id, date);
    cardNotes = notes || null;
    host.classList.remove('is-down');
    const grid = Card.fill(host, {
      solved: !!r.s,
      game: NAMES[id],
      name: filming ? NAMES[id] : `${NAMES[id]} #${D.numberOf(date)}`,
      line: lineFor(id, date, r),
      rows: r.r.split('/'),
      notes,
      key: W.say(`key_${id}`),
      stats: daily.stats(id),
      see: SEE,
      past: D.numberOf(date) === daily.today() ? '' : W.say('past_day', { date: shortDate(date) }),
      next
    });
    if (filming) $$('.dy-stats, .dy-card__next', host).forEach((el) => el.remove());
    host.dataset.next = next.map((way) => way.game || '').join('');
    host.hidden = false;
    screens[id].dataset.card = '1';
    say($('[data-left]', host) || make('b'), leftText());
    games[id].clear();
    const focus = () => { if (view === id && !filming && !shared.covered()) $('[data-act="share"]', host).focus({ preventScroll: true }); };
    if (!starts || Card.calm() || document.hidden) {
      if (starts && !document.hidden) host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      if (starts) focus();
      done();
      return;
    }
    const run = ++flown;
    host.classList.add('is-flying');
    if (phone.matches) host.animate([{ backgroundColor: 'rgba(19, 21, 22, 0)', borderColor: 'transparent', boxShadow: 'none' }, {}], { duration: 420, easing: 'ease-out' });
    [...host.children].filter((el) => !el.classList.contains('dy-card__map')).forEach((el, i) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 220 + i * 50, easing: 'ease-out', fill: 'backwards' }));
    $$('b', grid).forEach((el) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 520, fill: 'backwards' }));
    Card.fly(starts, $$('.sq', grid)).then(() => {
      if (run !== flown) return;
      host.classList.remove('is-flying');
      focus();
      done();
    });
  }
  const done = () => { if (filming) app.dataset.replay = 'done'; };

  function shell() {
    const cover = view !== 'hub' && phone.matches;
    root.classList.toggle('dy-cover', cover);
    root.classList.toggle('is-fullscreen-tool', cover || frame.classList.contains('terminal-frame--fullscreen'));
  }

  function setView(id) {
    if (view !== 'hub') games[view].close();
    flown++;
    view = id;
    app.dataset.view = id;
    $$('[data-screen]').forEach((el) => { el.hidden = el.dataset.screen !== id; });
    shell();
    if (id === 'hub') { drawHub(); return; }
    const screen = screens[id];
    const host = cardOf(id);
    screen.dataset.card = '0';
    host.classList.remove('is-flying', 'is-down');
    host.hidden = true;
    host.replaceChildren();
    say($('[data-n]', screen), `#${D.numberOf(playing)}`);
    games[id].open(Puzzles.now({ game: id, date: playing }));
  }

  const artOf = (id) => $(`.dy-p[data-game="${id}"] .dy-p__art > *`);
  const named = (el, name) => { if (el) el.style.viewTransitionName = name; };

  function dayFor(id, date) {
    const now = daily.date();
    if (!date || daily.over(date) || D.numberOf(date) >= daily.today()) return now;
    return daily.play(id, date) || daily.result(id, date) ? date : now;
  }

  function show(id, date, quick) {
    const was = view;
    if (id !== 'hub') {
      const want = dayFor(id, date);
      if (id === was && want === playing) return;
      playing = want;
    } else if (was === 'hub') return;
    const plain = quick || Card.calm() || document.hidden || !document.startViewTransition || (was !== 'hub' && id !== 'hub');
    if (plain) { setView(id); after(id, was); return; }
    const game = id === 'hub' ? was : id;
    const a = was === 'hub' ? artOf(game) : games[game].board();
    named(a, 'dy-board');
    root.classList.add('dy-moving');
    const move = document.startViewTransition(() => {
      named(a, '');
      setView(id);
      after(id, was);
      named(id === 'hub' ? artOf(game) : games[game].board(), 'dy-board');
    });
    move.ready.catch(() => null);
    move.finished.catch(() => null).then(() => {
      [artOf(game), games[game].board()].forEach((el) => named(el, ''));
      root.classList.remove('dy-moving');
    });
  }
  function after(id, was) {
    if (id === 'hub') { const b = $(`.dy-p[data-game="${was}"] .dy-p__acts [data-open]`); if (b) b.focus({ preventScroll: true }); return; }
    if (!phone.matches) frame.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    else if (!screens[id].contains(document.activeElement)) $('h2', screens[id]).focus({ preventScroll: true });
  }

  const address = (id) => `${location.pathname}${location.search}${id === 'hub' ? '' : `#${id}`}`;
  const remember = () => history.replaceState({ ...history.state, date: playing }, '', address(view));
  function go(id, date) {
    if (id === 'hub') { leave(); return; }
    if (daily.today() < 1 || (view === 'hub' && location.hash === `#${id}`)) return;
    const state = { date: dayFor(id, date) };
    if (view === 'hub') history.pushState({ ...state, daily: true }, '', address(id));
    else history.replaceState({ ...history.state, ...state }, '', address(id));
    show(id, state.date);
  }
  function leave() {
    if (view === 'hub' || leaving) return;
    if (history.state && history.state.daily) {
      leaving = true;
      history.back();
    } else {
      history.replaceState(null, '', address('hub'));
      show('hub');
    }
  }
  const fromHash = () => { const id = location.hash.slice(1); return GAMES.includes(id) && daily.today() > 0 ? id : 'hub'; };

  let told = 0;
  function copied(b) {
    const node = document.createTreeWalker(b, NodeFilter.SHOW_TEXT).nextNode();
    if (!b.dataset.was) b.dataset.was = node.data;
    b.style.minWidth = `${b.offsetWidth}px`;
    node.data = W.say('copied_short');
    say($('[data-told]'), '');
    clearTimeout(told);
    told = setTimeout(() => say($('[data-told]'), W.say('copied')), 60);
    clearTimeout(b.back);
    b.back = setTimeout(() => { node.data = b.dataset.was; delete b.dataset.was; b.style.minWidth = ''; }, 2200);
  }
  async function send(b, id, date) {
    const text = textFor(id, date);
    const how = await Card.share(text);
    if (how === 'copied') copied(b);
    if (how !== 'failed') return;
    if (view === 'hub' && id !== 'day') show(id, date, true);
    const host = view === 'hub' ? $('[data-day]') : cardOf(view);
    $$('.dy-card__text', host).forEach((el) => el.remove());
    const box = make('pre', 'dy-card__text', text);
    (view === 'hub' ? host.firstElementChild : $('.dy-card__acts', host)).after(box);
    getSelection().selectAllChildren(box);
    toast(W.say('copy_failed'));
  }

  app.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const { open, share, act, date } = b.dataset;
    if (open) go(open, date);
    else if (share) send(b, share, daily.date());
    else if (act === 'back') leave();
    else if (act === 'result') { cardOf(view).classList.remove('is-down'); $('[data-act="share"]', cardOf(view)).focus({ preventScroll: true }); }
    else if (view === 'hub' || !cardOf(view).contains(b)) return;
    else if (act === 'share') send(b, view, playing);
    else if (act === 'share-day') send(b, 'day', playing);
    else if (act === 'see') { cardOf(view).classList.add('is-down'); $('[data-act="result"]', screens[view]).focus({ preventScroll: true }); }
    else if (act === 'next') go(cardOf(view).dataset.next);
  });

  function method(name) {
    app.dataset.method = name;
    GAMES.forEach((id) => { screens[id].dataset.method = name; });
  }
  document.addEventListener('pointerdown', (e) => method(e.pointerType === 'mouse' ? 'mouse' : 'touch'), true);
  document.addEventListener('keydown', (e) => {
    if (filming || view === 'hub' || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || blocked() || helpOpen()) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (e.key === 'Tab' || e.key === 'Shift') return;
    method('keyboard');
    if (e.key === '?') { helpOf(view).showPopover(); e.preventDefault(); return; }
    if (games[view].key(e)) e.preventDefault();
  });
  GAMES.forEach((id) => {
    const card = cardOf(id);
    window.ResultKeys.watch({ card, stage: screens[id], main: () => $('[data-act="share"]', card), shown: () => !screens[id].hidden && !card.hidden && !card.classList.contains('is-down'), busy: shared.covered });
  });
  app.addEventListener('keyup', (e) => { if (e.key === ' ' && e.target.closest('.tile, .cb-sq, .sd .c')) e.preventDefault(); });

  function stops() {
    if (view === 'hub') return $$(':is(.dy-p__acts, .dy-day) :is(button, a)').filter((el) => el.offsetWidth);
    const host = cardOf(view);
    return host.hidden ? [] : $$(':is(button, a)', host.classList.contains('is-down') ? $('.dy-after', screens[view]) : host).filter((el) => el.offsetWidth);
  }
  function move(way) {
    const list = stops();
    if (!list.length) return;
    const at = list.indexOf(document.activeElement);
    const next = at < 0 ? 0 : (at + (way === 'left' || way === 'up' ? list.length - 1 : 1)) % list.length;
    list[next].focus();
  }
  function wirePad() {
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:direction', (e) => {
      const way = e.detail && e.detail.direction;
      if (filming || !way || blocked()) return;
      method('gamepad');
      if (helpOpen()) return;
      if (view === 'hub' || !games[view].pad('', way)) move(way);
    });
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (filming || !e.detail || !e.detail.pressed || blocked()) return;
      method('gamepad');
      const { name } = e.detail;
      if (helpOpen()) { if (['a', 'b', 'start'].includes(name)) helpOf(view).hidePopover(); return; }
      if (name === 'back') { leave(); return; }
      if (view !== 'hub' && games[view].pad(name, '')) return;
      const list = stops();
      if (name === 'a' && list.length) (list.includes(document.activeElement) ? document.activeElement : list[0]).click();
      else if (name === 'b' && view !== 'hub' && !cardOf(view).hidden) leave();
      else if (name === 'start' && view !== 'hub') helpOf(view).showPopover();
    });
  }

  GAMES.forEach((id) => helpOf(id).addEventListener('toggle', (e) => {
    if (view !== id) return;
    if (e.newState === 'open') {
      helped = games[id].begun() && !games[id].over() && !games[id].state.paused;
      games[id].pause(true);
    } else if (helped) games[id].pause(false);
  }));

  function hide() {
    if (view === 'hub') return;
    games[view].pause(true);
    games[view].save();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); else tick(); });
  window.addEventListener('pagehide', hide);
  document.addEventListener('mentria:overlay', (e) => {
    covered = !!(e.detail && e.detail.open);
    if (covered) hide();
  });
  window.addEventListener('popstate', (e) => {
    leaving = false;
    show(fromHash(), e.state && e.state.date);
  });
  phone.addEventListener('change', shell);

  function outside(key) {
    if (!key.startsWith('daily_') || filming || trying) return;
    daily.settle(key);
    if (view === 'hub') { drawHub(); return; }
    if (daily.result(view, playing) && !games[view].over()) setView(view);
  }
  window.addEventListener('mentria:write', (e) => { if (e.detail && e.detail.remote && e.detail.ns === 'games') outside(e.detail.key); });
  window.addEventListener('storage', (e) => { if (e.key && e.key.startsWith('mentria.store.games.')) outside(e.key.slice(20)); });

  function check() {
    const game = view === 'hub' ? null : games[view].check();
    const wrong = game ? game.wrong : [];
    return { ok: !wrong.length, wrong, view, playing, today: daily.today(), card: view !== 'hub' && !cardOf(view).hidden, flying: view !== 'hub' && cardOf(view).classList.contains('is-flying'), moving: root.classList.contains('dy-moving'), game };
  }

  function film() {
    app.inert = true;
    app.dataset.replay = 'playing';
    playing = D.dateOf(0);
    const puzzle = Puzzles.now({ game: 'minesweeper', date: playing });
    view = 'minesweeper';
    app.dataset.view = view;
    $$('[data-screen]').forEach((el) => { el.hidden = el.dataset.screen !== view; });
    shell();
    say($('[data-n]', screens.minesweeper), '');
    games.minesweeper.film(puzzle);
  }

  function boot() {
    wirePad();
    if (params.get('qa') === '1') window.__daily = { check, daily, games, go, leave, tick, Puzzles, D };
    if (filming) { film(); return; }
    daily.restamp();
    const id = fromHash();
    if (id === 'hub') {
      if (location.hash) history.replaceState(null, '', address('hub'));
      drawHub();
    } else {
      show(id, history.state && history.state.date, true);
      remember();
    }
    setInterval(tick, 1000);
  }
  boot();
  document.addEventListener('DOMContentLoaded', () => setTimeout(shell));
})();
