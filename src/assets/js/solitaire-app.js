(() => {
  'use strict';
  const T = window.SOLITAIRE_I18N;
  const Model = window.SolitaireModel;
  const Fx = window.SolitaireFx;
  const Art = window.SolitaireArt;
  const { Table } = window.SolitaireView;
  const { red, last } = Model;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const params = new URLSearchParams(location.search);
  const version = document.currentScript ? new URL(document.currentScript.src).search : '';
  const app = $('so-app');
  const stage = $('stage');
  const card = $('card');
  const help = $('so-help');
  const panel = $('so-set');
  const KIND = app.dataset.game;
  const SAVE = { klondike: 'solitaire', spider: 'spider_solitaire', freecell: 'freecell' }[KIND];
  const CHOICE = { klondike: 'solitaire_draw', spider: 'spider_suits' }[KIND];
  const NAME = { klondike: { 1: T.draw_1, 3: T.draw_3 }, spider: { 1: T.suits_1, 2: T.suits_2, 4: T.suits_4 }, freecell: {} }[KIND];
  const REPLAY = { option: 1, deal: 207, log: '61d31b.s.s.s.s.s.v10.s.s.s.s.s.s.s.s.s.s.v15.s.v11.41141b41d.s.s.s.v1d.s.s.s.s.s.s.s.s.s.s.s.s.s.s.s.s.v1d.s.s.s.s.s.s.v1d.61d.v13.s.s.s.s.v11.s.s.v11.321.310.s.s.v11.s.v10.210.s.s.s.s.s.v15.415.s.v13.s.v13.052.180.d11.331.v13.61361c.s.sv1c.136.11d.641.61361a.s.s.s.s.s.v13.54651c.514', then: ['513', '516', '265'] };
  const filming = KIND === 'klondike' && params.get('replay') === 'finish';

  const S = {
    play: null, spent: 0, from: 0, ticking: false, begun: false, awake: false, over: false, auto: true, plan: null, turn: 0, next: null, still: false, held: null, left: [],
    route: null, searched: null, tried: new Map(), nudge: 0, hints: 0, again: false, method: '', cursor: null, picked: null, result: null, wonAt: 0
  };
  let asking = false;
  let covered = false;
  let dismissed = false;
  let toField = false;
  let bared = [];

  const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), text);
  const STAYS = { klondike: T.no_from_top, spider: T.no_runs_stay, freecell: T.no_up_stays }[KIND];
  const cap = (s) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
  const rank = (r) => T[`rank_${r}`] || String(r);
  const nameOf = (c) => fill(T.card, { rank: rank(c.r), suit: T[`suit_${c.s}`] });
  const cardAt = (pile, i) => S.play.g.cards[S.play.g.piles[pile][i]];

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

  const bestKey = () => (KIND === 'freecell' ? 'freecell_best' : `${KIND === 'spider' ? 'spider' : 'solitaire'}_best_${S.play.g.option}`);
  function best() {
    const v = filming ? null : storeGet('games', bestKey());
    return Number.isFinite(v) && v > 0 ? v : null;
  }

  const elapsed = () => S.spent + (S.ticking ? performance.now() - S.from : 0);
  const saved = window.GameSave.open({
    key: SAVE,
    get: () => storeGet('games', SAVE),
    set: (data, opts) => storeSet('games', SAVE, data, opts),
    remove: () => storeRemove('games', SAVE),
    playing: () => !!S.play && !S.over,
    pack: () => Model.encode(S.play, elapsed(), S),
    idle: ['ms'],
    clock(raw) {
      S.spent = Math.max(elapsed(), Number(raw.ms) || 0);
      S.from = performance.now();
      paintTime();
    },
    progress: (raw) => Model.progress(KIND, raw),
    same: (raw) => raw.deal === S.play.g.deal && raw.option === S.play.g.option,
    ready: () => !asking,
    show: (raw) => open(Model.decode(KIND, raw)),
    rest: () => beat()
  });
  const save = saved.keep;

  function beat() {
    const go = S.begun && S.awake && !S.over && !document.hidden && !busyElsewhere();
    if (go === S.ticking) return;
    if (go) S.from = performance.now(); else S.spent = elapsed();
    S.ticking = go;
  }
  function wake() {
    if (S.awake) return;
    S.awake = true;
    beat();
  }

  function write(id, text) {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text;
  }
  function announce(text) {
    $('so-live').textContent = '';
    $('so-live').textContent = text;
  }
  function tell(text, aloud = true) {
    write('note', text);
    if (text && aloud) announce(text);
  }
  const idle = () => (S.method === 'keyboard' ? (KIND === 'freecell' ? T.idle_keys_cells : T.idle_keys) : S.method === 'gamepad' ? (KIND === 'freecell' ? T.idle_pad_cells : T.idle_pad) : T[`idle_${KIND}`]);

  const paintTime = () => write('s-time', Model.fmtTime(elapsed() / 1000));
  function paint() {
    const { g, turns } = S.play;
    paintTime();
    write('s-moves', String(S.result ? S.result.moves : turns.length));
    const record = best();
    write('s-best', record === null ? '–' : Model.fmtTime(record));
    write('btn-deal', fill(T.deal_n, { n: g.deal }));
    $('btn-deal').setAttribute('aria-label', fill(T.deal_open, { n: g.deal }));
    $('btn-undo').disabled = !turns.length || S.over;
    $('btn-hint').disabled = S.over;
    const finish = $('btn-finish');
    const held = document.activeElement === finish;
    finish.hidden = !S.plan || S.over;
    if (held && finish.hidden && !S.over) $('btn-undo').focus({ preventScroll: true });
    document.querySelectorAll('#options button').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.option) === g.option));
  }

  function blocked() {
    if (asking || covered || saved.away()) return true;
    const dialog = $('m-dialog');
    if (!dialog) return false;
    if (dialog.hasAttribute('data-open')) return true;
    try { return dialog.matches(':popover-open'); } catch (e) { return false; }
  }
  const shown = (el) => { try { return el.matches(':popover-open'); } catch (e) { return false; } };
  const busyElsewhere = () => blocked() || shown(help) || shown(panel);

  const table = new Table($('table'), {
    ready: () => !S.over && !busyElsewhere(),
    before: () => { wake(); flush(); },
    tap,
    drop: (from, i, to) => act(from, i, to, 'drop'),
    miss: (from, i, over) => tell(reason(from, i, over)),
    stuck,
    after: carryOn,
    rest: () => { if (!S.over) settle(); }
  });

  function roomText(to) {
    const n = Model.room(S.play.g, to);
    return n === 1 ? T.no_room_one : fill(T.no_room, { n });
  }

  function reason(from, i, over) {
    const { g } = S.play;
    const ids = Model.lift(g, from, i);
    const c = g.cards[ids[0]];
    const p = g.piles[over];
    if (over[0] === 'f') {
      if (KIND === 'spider') return T.no_runs;
      if (ids.length > 1) return T.no_one_up;
      const s = Number(over[1]);
      return p.length > 12 ? T.no_full : fill(T.no_next, { card: nameOf({ s, r: p.length + 1 }) });
    }
    if (over[0] === 'c') return ids.length > 1 ? T.no_cell_one : T.no_cell_taken;
    if (!p.length) return KIND === 'klondike' ? T.no_king_only : roomText(over);
    const d = g.cards[last(p)];
    if (d.r === c.r + 1 && (KIND === 'spider' || red(d.s) !== red(c.s))) return roomText(over);
    if (c.r === 13) return T.no_king;
    const text = KIND === 'spider'
      ? fill(T.no_goes_any, { card: nameOf(c), rank: rank(c.r + 1) })
      : fill(T.no_goes, { card: nameOf(c), a: nameOf({ s: red(c.s) ? 0 : 1, r: c.r + 1 }), b: nameOf({ s: red(c.s) ? 2 : 3, r: c.r + 1 }) });
    return cap(text);
  }

  function stuck(pile, i) {
    const c = cardAt(pile, i);
    if (!c) return;
    table.refuse(pile, i);
    if (!S.play.g.up[S.play.g.piles[pile][i]]) tell(T.no_face_down);
    else if (pile[0] === 't') tell(KIND === 'spider' ? T.no_run_suit : T.no_order);
    else tell(pile[0] === 'f' ? STAYS : T.no_top);
  }

  function commit() {
    S.turn++;
    S.held = null;
    if (solver.job) dropSolver();
    S.nudge = 0;
    S.plan = null;
    S.begun = true;
    wake();
    beat();
    tell('', false);
    save();
    paint();
  }

  function act(from, i, to, how) {
    flush();
    if (S.over) return false;
    const { g } = S.play;
    const card0 = cardAt(from, i);
    const out = Model.turn(S.play, Model.token(g, from, i, to));
    if (!out) { table.sync('back'); carryOn(); return false; }
    commit();
    announce([cap(fill(T.a11y_to, { card: nameOf(card0), place: placeName(to) })), news(out)].filter(Boolean).join(' '));
    follow(table.sync(how, out), from[0] === 'f');
    return true;
  }

  function news(out) {
    const { g } = S.play;
    const ids = [...new Set(bared.concat(out ? out.turned : []))];
    bared = [];
    return ids.map((id) => {
      const pile = g.cols.find((t) => last(g.piles[t]) === id);
      return pile ? cap(fill(T.a11y_shows, { c: Number(pile[1]) + 1, card: nameOf(g.cards[id]) })) : '';
    }).filter(Boolean).join(' ');
  }

  function also(t) {
    const out = Model.also(S.play, t);
    if (out) bared.push(...out.turned);
    return out;
  }

  function follow(ms, still) {
    if (Model.won(S.play.g)) {
      record(S.play.turns.length);
      Fx.after(Math.max(ms, 480), celebrate, table);
      return;
    }
    const { turn } = S;
    S.still = still;
    S.next = () => {
      S.next = null;
      const t = Model.due(S.play.g, S.auto && !still);
      if (!t) { settle(); return; }
      const out = also(t);
      save();
      if (out.kind === 'run') {
        const left = S.play.g.founds.filter((f) => !S.play.g.piles[f].length).length;
        if (left) {
          const text = fill(T.run_done, { suit: T[`suit_${S.play.g.cards[out.ids[0]].s}`], n: left });
          tell(text, false);
          announce([text, news()].filter(Boolean).join(' '));
        }
        follow(table.run(out), still);
      } else follow(Math.min(170, table.sync('auto', out)), still);
      if (S.cursor && table.host.contains(document.activeElement)) aimAgain();
    };
    Fx.after(ms, () => { if (S.next && turn === S.turn) S.next(); }, table);
  }

  function complete(auto) {
    let some = false;
    for (let t = Model.due(S.play.g, auto); t; t = Model.due(S.play.g, auto)) { also(t); some = true; }
    if (some) save();
    return some;
  }

  function flush() {
    if (!S.next) return;
    S.next = null;
    S.turn++;
    S.held = { still: S.still };
    if (complete(false)) table.sync('move');
    if (Model.won(S.play.g)) { record(S.play.turns.length); celebrate(); }
  }

  function carryOn() {
    if (!S.held || S.next || S.over || S.picked || table.drag) return;
    const { still } = S.held;
    S.held = null;
    follow(60, still);
  }

  function hurry() {
    if (!S.next && !S.held) return;
    const still = S.next ? S.still : S.held.still;
    S.next = null;
    S.held = null;
    S.turn++;
    if (complete(S.auto && !still)) table.sync('move');
    if (Model.won(S.play.g)) { record(S.play.turns.length); celebrate(); } else settle();
  }

  function settle() {
    if (S.over) return;
    const text = news();
    if (text) announce(text);
    S.plan = Model.plan(S.play.g);
    paint();
    if (byKeys() && S.cursor && table.host.contains(document.activeElement)) aimAgain();
    else describe();
  }

  function catchUp() {
    if (S.over) { skip(); return; }
    if (S.next || S.held) {
      const still = S.next ? S.still : S.held.still;
      S.next = null;
      S.held = null;
      S.turn++;
      complete(S.auto && !still);
    }
    table.finish();
    if (Model.won(S.play.g)) { record(S.play.turns.length); skip(); } else settle();
  }

  function tap(pile, i) {
    if (S.over) return false;
    if (pile === 'stock') return draw();
    const { g } = S.play;
    if (i < 0 || !g.piles[pile].length) return false;
    const go = Model.tap(g, pile, i);
    if (go) { act(go.from, go.i, go.to, 'move'); return true; }
    if (pile[0] === 'f') tell(STAYS);
    else if (!Model.lift(g, pile, i)) stuck(pile, i);
    else {
      table.refuse(pile, i);
      tell(cap(fill(T.no_place, { card: nameOf(cardAt(pile, i)) })));
    }
    return false;
  }

  function draw() {
    flush();
    if (S.over) return false;
    const { g } = S.play;
    const why = Model.refusal(g);
    if (why === 'none') return false;
    if (why === 'gaps') {
      g.cols.filter((t) => !g.piles[t].length).forEach((t) => table.refuse(t, -1));
      tell(T.no_gaps);
      carryOn();
      return false;
    }
    if (why) { table.refuse('stock', -1); tell(KIND === 'spider' ? T.no_row : T.no_stock); carryOn(); return false; }
    const out = Model.turn(S.play, 's');
    commit();
    if (out.kind === 'draw') announce(cap(nameOf(g.cards[last(out.ids)])));
    follow(table.sync(out.kind, out), out.kind !== 'row');
    return true;
  }

  function undo() {
    if (S.over || !S.play.turns.length) return;
    if (table.dealing) table.finish();
    S.picked = null;
    S.next = null;
    S.held = null;
    S.turn++;
    if (solver.job) dropSolver();
    bared = [];
    S.nudge = 0;
    Model.undo(S.play);
    table.sync('undo');
    S.plan = Model.plan(S.play.g);
    tell('', false);
    announce(T.a11y_undone);
    save();
    paint();
    describe();
    aimAgain();
  }

  const solver = { worker: null, job: null, id: 0 };
  function endSearch(answer = { steps: null }) {
    const { job } = solver;
    solver.job = null;
    if (!job) return;
    clearTimeout(job.late);
    job.done(answer);
  }
  function dropSolver() {
    if (solver.worker) solver.worker.terminate();
    solver.worker = null;
    endSearch();
  }
  function ask(ms, play = S.play) {
    if (solver.job) dropSolver();
    return new Promise((done) => {
      if (!solver.worker) {
        try { solver.worker = new Worker(`/assets/js/solitaire-solver.js${version}`); } catch (e) { done({ steps: null }); return; }
        solver.worker.onmessage = (e) => { if (solver.job && e.data.id === solver.job.id) endSearch(e.data); };
        solver.worker.onerror = dropSolver;
      }
      solver.job = { id: ++solver.id, turn: S.turn, done, late: setTimeout(dropSolver, ms * 3 + 4000) };
      solver.worker.postMessage({ id: solver.id, kind: KIND, ms, save: Model.encode(play, 0) });
    });
  }
  const searching = () => !!solver.job && solver.job.turn === S.turn;

  function point(h, { verdict = '', trap = null } = {}) {
    const { g } = S.play;
    const say = (text) => {
      tell(verdict || text, false);
      announce([verdict, text].filter(Boolean).join(' '));
    };
    if (h.stock) {
      table.hint('stock');
      const left = g.piles.stock.length > 0;
      const why = trap && left ? cap(fill(T.hint_wait, { card: nameOf(cardAt(trap.from, trap.i)) })) : '';
      say([KIND === 'spider' ? T.hint_row : left ? T.hint_stock : T.hint_again, why].filter(Boolean).join(' '));
      return;
    }
    const twins = KIND === 'spider';
    const values = { card: nameOf(cardAt(h.from, h.i)), on: '', from: Number(h.from[1]) + 1, to: Number(h.to[1]) + 1 };
    const p = g.piles[h.to];
    let text = twins ? T.hint_gap_col : T.hint_gap;
    if (h.to[0] === 'f') text = T.hint_up;
    else if (h.to[0] === 'c') text = T.hint_cell;
    else if (p.length) { text = twins ? T.hint_onto_col : T.hint_onto; values.on = nameOf(g.cards[last(p)]); }
    say(cap(fill(text, values)));
    table.hint(h.from, h.i, h.to);
  }

  async function wayOn(turn) {
    let step = Model.follow(S.play.g, S.route);
    if (!step) {
      const r = S.searched && S.searched.turn === turn ? S.searched : await ask(3500);
      if (turn !== S.turn || S.over) return {};
      if (r.steps) {
        S.route = Model.route(S.play.g, r.steps, S.auto);
        step = Model.follow(S.play.g, S.route);
      } else S.searched = { turn, steps: null, whole: r.whole };
    }
    return step && step.stock ? inSight(turn, step) : { step };
  }

  async function inSight(turn, step) {
    const { g, turns } = S.play;
    const been = [turns.filter((t) => t !== 's').join('.'), g.option === 1 ? '' : g.piles.waste.length].join();
    let trap = null;
    for (const h of Model.plain(g)) {
      const key = [been, h.from, h.i].join();
      const r = S.tried.get(key) || await ask(700, Model.after(S.play, h, S.auto));
      if (turn !== S.turn || S.over) return {};
      if (r.steps) {
        S.route = Model.lead(g, h, r.steps, S.auto);
        return { step: Model.follow(g, S.route) };
      }
      S.tried.set(key, { steps: null, whole: r.whole });
      if (r.whole && !trap) trap = h;
    }
    return { step, trap };
  }

  async function hint() {
    if (S.over || searching()) return;
    wake();
    unpick();
    if (table.dealing) table.finish();
    hurry();
    if (S.over) return;
    table.untip();
    if (S.plan) { tell(T.hint_finish); return; }
    const { turn } = S;
    const late = setTimeout(() => { if (turn === S.turn) tell(T.hint_looking); }, 350);
    const found = await wayOn(turn);
    clearTimeout(late);
    if (turn !== S.turn || S.over) return;
    S.hints++;
    save();
    if (found.step) { point(found.step, found); return; }
    const undoable = S.play.turns.length ? T.hint_undo : '';
    if (KIND === 'klondike' && S.searched && S.searched.turn === turn && S.searched.whole) { tell([T.hint_lost, undoable].filter(Boolean).join(' ')); return; }
    const list = Model.hints(S.play.g, Model.seen(S.play));
    if (!list.length) { tell(T.hint_none); return; }
    point(list[S.nudge++ % list.length], { verdict: KIND === 'spider' ? '' : [T.hint_unsure, undoable].filter(Boolean).join(' ') });
  }

  const excuse = () => (S.again ? T.best_known : S.hints ? T.best_helped : '');
  function record(moves) {
    const sec = Math.max(1, Math.floor(elapsed() / 1000));
    S.over = true;
    beat();
    S.next = null;
    S.held = null;
    S.plan = null;
    S.wonAt = performance.now();
    unpick();
    table.unpoint();
    table.untip();
    const old = best();
    const fresh = !filming && !excuse() && (old === null || sec < old);
    if (fresh) storeSet('games', bestKey(), sec);
    saved.drop(true);
    S.result = { sec, moves, old, fresh };
    tell('', false);
    announce(fill(T.a11y_won, { time: Model.fmtTime(sec), n: moves }));
    paint();
  }

  function rush() {
    if (!S.plan || S.over) return;
    wake();
    if (table.dealing) table.finish();
    hurry();
    if (S.over) return;
    S.left = Model.plan(S.play.g) || [];
    if (!S.left.length) { settle(); return; }
    S.turn++;
    const count = S.left.length;
    const before = S.play.turns.length;
    record(before + count);
    write('s-moves', String(before));
    for (let k = 0; k < count; k++) {
      const m = Math.min(k, 26);
      Fx.after(m * 96 - m * m * 0.7 + (k - m) * 60, () => {
        const ms = table.sync('quick', Model.turn(S.play, S.left.shift()));
        write('s-moves', String(before + k + 1));
        if (k === count - 1) Fx.after(ms + 260, celebrate, table);
      }, table);
    }
  }

  async function celebrate() {
    const { turn } = S;
    await table.win();
    if (turn === S.turn) reveal();
  }

  function skip() {
    if (!S.over || !card.hidden) return;
    while (S.left.length) Model.turn(S.play, S.left.shift());
    S.turn++;
    table.finish();
    table.hide();
    paint();
    reveal();
  }
  const skippable = () => S.over && card.hidden && !filming;
  const tapSkip = () => { if (performance.now() - S.wonAt > 350) skip(); };

  function reveal() {
    const { sec, moves, old, fresh } = S.result;
    const { g } = S.play;
    write('card-sub', [NAME[g.option], fill(T.deal_n, { n: g.deal })].filter(Boolean).join(' · '));
    const top = fresh ? sec : old;
    const facts = filming ? [[T.moves, moves]] : [[T.time, Model.fmtTime(sec)], [T.moves, moves]];
    if (!filming && top !== null) facts.push([fresh && old !== null ? T.new_best : T.best, Model.fmtTime(top), fresh ? 'is-new' : '']);
    $('card-facts').replaceChildren(...facts.map(([name, value, cls]) => {
      const row = document.createElement('div');
      row.className = cls || '';
      row.append(Object.assign(document.createElement('dt'), { textContent: name }), Object.assign(document.createElement('dd'), { textContent: value }));
      return row;
    }));
    write('card-note', excuse());
    $('card-note').hidden = !excuse();
    $('card-acts').hidden = filming;
    card.hidden = false;
    window.MentriaUI.goodMoment(KIND, card);
    if (!filming && !busyElsewhere()) $('btn-next').focus({ preventScroll: true });
  }

  function start(option, deal, { quiet = false, kept = null } = {}) {
    const inside = [table.host, card, $('btn-finish')].some((el) => el.contains(document.activeElement));
    const known = !kept && !!S.play && S.play.g.deal === deal && S.play.g.option === option && (S.over || S.begun || S.hints > 0 || S.again);
    card.hidden = true;
    table.stop();
    if (solver.job) dropSolver();
    Object.assign(S, { play: kept ? kept.play : Model.begin({ kind: KIND, option, deal }), spent: kept ? kept.ms : 0, ticking: false, over: false, plan: null, next: null, held: null, left: [], route: null, searched: null, tried: new Map(), nudge: 0, hints: kept ? kept.hints : 0, again: kept ? kept.again : known, cursor: null, picked: null, result: null });
    S.begun = !!kept && (S.spent > 0 || S.play.turns.length > 0);
    S.awake = !kept;
    S.turn++;
    dress();
    table.load(S.play.g);
    save();
    tell(S.play.turns.length ? '' : idle(), false);
    if (!quiet && table.W && !document.hidden) {
      paint();
      table.deal();
      describe();
      announce(fill(T.a11y_new, { n: deal }));
    } else settle();
    if (inside && byKeys()) aim(firstStop());
    else if (inside) $('btn-new').focus({ preventScroll: true });
  }

  async function sure(text, act) {
    if (S.over || !S.play.turns.length || !window.mentriaConfirm) return true;
    if (asking) return false;
    asking = true;
    beat();
    let yes = false;
    try { yes = !!(await window.mentriaConfirm(text, { danger: true, act })); } catch (e) { yes = false; }
    asking = false;
    beat();
    return yes;
  }
  async function fresh() {
    const { option, deal } = S.play.g;
    if (await sure(T.ask_new, 'new_deal')) start(option, Model.pick(KIND, option, Math.random, deal));
  }
  async function again() {
    const { option, deal } = S.play.g;
    if (await sure(T.ask_restart, 'restart')) start(option, deal);
  }
  async function change(option) {
    if (option === S.play.g.option || !(await sure(T.ask_change, 'new_deal'))) return;
    storeSet('tools', CHOICE, option);
    start(option, Model.pick(KIND, option));
  }
  async function openDeal(deal, option = S.play.g.option) {
    if (!(await sure(fill(T.ask_deal, { n: deal }), 'open_deal'))) return false;
    start(option, deal);
    if (KIND === 'freecell' && deal === Model.NEVER) tell(fill(T.deal_never, { n: deal }));
    else if (!Model.checked(KIND, option, deal)) tell(fill(T.deal_unchecked, { n: deal }));
    return true;
  }

  function shared() {
    const tiles = storeGet('games', 'mahjong_prefs');
    return tiles && tiles.look === 'ivory' ? 'paper' : 'line';
  }

  function dress() {
    const look = (storeGet('tools', 'solitaire_cards') || shared()) === 'paper' && !filming ? 'paper' : 'line';
    const four = KIND === 'spider' && storeGet('tools', 'spider_colours') === true;
    S.auto = KIND !== 'spider' && (filming || storeGet('tools', 'solitaire_auto') !== false);
    table.host.dataset.look = look;
    help.querySelectorAll('[data-help-look]').forEach((el) => { el.hidden = el.dataset.helpLook !== look; });
    table.host.dataset.colours = four && S.play && S.play.g.option === 4 ? '4' : '2';
    $('card-suits').dataset.colours = table.host.dataset.colours;
    document.querySelectorAll('#set-cards button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cards === look));
    if ($('set-auto')) $('set-auto').setAttribute('aria-checked', S.auto);
    if ($('set-colours')) $('set-colours').setAttribute('aria-checked', four);
  }

  function placeName(pile) {
    const { g } = S.play;
    const c = Number(pile[1]) + 1;
    if (pile[0] === 't') return fill(T.sum_col, { c, list: g.piles[pile].length ? nameOf(g.cards[last(g.piles[pile])]) : T.sum_empty });
    return label({ pile, i: g.piles[pile].length - 1 });
  }

  function label({ pile, i }) {
    const { g } = S.play;
    const p = g.piles[pile];
    const c = Number(pile[1]) + 1;
    const n = p.length;
    if (pile === 'stock') return KIND === 'spider' ? fill(T.a11y_row, { n: n / 10 }) : n ? fill(T.a11y_stock, { n }) : T.a11y_again;
    if (!n || i < 0) return pile[0] === 't' ? fill(T.a11y_empty_col, { c }) : pile[0] === 'c' ? fill(T.a11y_empty_cell, { c }) : fill(T.a11y_empty_found, { suit: T[`suit_${pile[1]}`] });
    const text = { t: T.a11y_col, c: T.a11y_cell, w: T.a11y_waste, f: T.a11y_found }[pile[0]];
    return cap(fill(text, { card: nameOf(g.cards[p[i]]), c, i: i + 1, n }));
  }

  const stopsNow = () => (S.picked ? S.picked.goals : Model.stops(S.play.g));
  const sameStop = (a, b) => !!a && !!b && a.pile === b.pile && a.i === b.i;
  const byKeys = () => S.method === 'keyboard' || S.method === 'gamepad';
  function firstStop() {
    const { g } = S.play;
    const list = Model.stops(g);
    return [...g.cols].reverse().map((t) => ({ pile: t, i: g.piles[t].length - 1 })).filter((s) => s.i >= 0).reverse()[0] || list[0] || null;
  }

  function offer(el, stop, first) {
    el.setAttribute('role', 'button');
    el.removeAttribute('aria-hidden');
    el.setAttribute('aria-label', label(stop));
    el.tabIndex = first ? 0 : -1;
  }

  function describe() {
    const { g } = S.play;
    const stops = stopsNow();
    const live = new Map(stops.map((s) => [table.elementOf(s), s]));
    const order = ['stock', 'waste', ...g.cells, ...g.founds, ...g.cols];
    const row = stops.slice().sort((a, b) => order.indexOf(a.pile) - order.indexOf(b.pile) || a.i - b.i).map((s) => table.elementOf(s));
    row.forEach((el) => { el.id = el.id || (el.dataset.id ? `sol-card-${el.dataset.id}` : `sol-pile-${el.dataset.pile}`); });
    table.host.setAttribute('aria-owns', row.map((el) => el.id).join(' '));
    const home = stops.find((s) => sameStop(s, S.cursor)) || (S.picked ? stops[0] : firstStop());
    const all = [...table.cards.map((c) => c.el), ...Object.values(table.marks)];
    for (const el of all) {
      const s = live.get(el);
      if (s) offer(el, s, sameStop(s, home));
      else if (el.hasAttribute('role')) {
        ['role', 'aria-label', 'tabindex'].forEach((a) => el.removeAttribute(a));
        el.setAttribute('aria-hidden', 'true');
      }
    }
    const list = (ids) => ids.map((id) => nameOf(g.cards[id])).join(', ');
    const lines = g.cols.map((t, k) => {
      const p = g.piles[t];
      const downs = p.filter((id) => !g.up[id]).length;
      return fill(T.sum_col, { c: k + 1, list: p.length ? [downs ? fill(T.sum_down, { n: downs }) : '', list(p.slice(downs))].filter(Boolean).join(', ') : T.sum_empty });
    });
    if (KIND === 'spider') lines.unshift(fill(T.a11y_row, { n: g.piles.stock.length / 10 }), fill(T.sum_runs, { n: g.founds.filter((f) => g.piles[f].length).length }));
    else {
      lines.unshift(fill(T.sum_founds, { list: list(g.founds.map((f) => last(g.piles[f])).filter((id) => id !== undefined)) || T.sum_empty }));
      if (KIND === 'klondike') lines.unshift(fill(T.sum_stock, { n: g.piles.stock.length }), fill(T.sum_waste, { list: list(g.piles.waste.slice(-1)) || T.sum_empty }));
      else lines.unshift(fill(T.sum_cells, { list: list(g.cells.flatMap((c) => g.piles[c])) || T.sum_empty }));
    }
    $('so-list').replaceChildren(...lines.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  }

  function aim(stop) {
    if (!stop) return;
    S.cursor = stop;
    table.point(stop, S.picked);
    const el = table.elementOf(stop);
    offer(el, stop, true);
    if (document.activeElement !== el) el.focus({ preventScroll: true });
    describe();
  }

  function aimAgain() {
    if (!byKeys() || !S.cursor || S.over) return;
    const list = stopsNow();
    const { pile, i } = S.cursor;
    aim(list.find((s) => sameStop(s, S.cursor)) || list.filter((s) => s.pile === pile).sort((a, b) => Math.abs(a.i - i) - Math.abs(b.i - i))[0] || (list.length ? nearest(list, pile) : null));
  }
  function nearest(list, pile) {
    const o = table.at[pile];
    return list.map((s) => ({ s, d: Math.hypot(table.at[s.pile].x - o.x, table.at[s.pile].y - o.y) })).sort((a, b) => a.d - b.d)[0].s;
  }

  function unpick() {
    if (!S.picked) return;
    S.picked = null;
    table.unpoint();
    carryOn();
  }

  function step(way) {
    if (S.over) return;
    if (table.dealing) { table.finish(); settle(); }
    const list = stopsNow().map((s) => {
      const box = table.boxOf(s.pile, s.i);
      return { ...s, x: box.x / table.w, y: box.y / table.w, zone: table.at[s.pile].zone };
    });
    const at = list.findIndex((s) => sameStop(s, S.cursor));
    if (at < 0) { aim(S.picked ? S.picked.goals[0] : firstStop()); return; }
    const to = list[Model.stepTo(list, at, way)];
    aim({ pile: to.pile, i: to.i });
  }

  function press() {
    if (S.over) return;
    if (table.dealing) table.finish();
    flush();
    if (S.over) return;
    wake();
    const { g } = S.play;
    if (!stopsNow().some((s) => sameStop(s, S.cursor))) { aim(S.picked ? S.picked.goals[0] : firstStop()); carryOn(); return; }
    if (S.picked) {
      const { pile: from, i } = S.picked;
      const to = S.cursor.pile;
      const n = g.piles[to].length;
      S.picked = null;
      if (act(from, i, to, 'move')) S.cursor = { pile: to, i: n };
      aimAgain();
      return;
    }
    const { pile, i } = S.cursor;
    if (pile === 'stock') { draw(); aimAgain(); return; }
    if (!Model.lift(g, pile, i)) { stuck(pile, i); carryOn(); return; }
    const goals = Model.goals(g, pile, i);
    if (!goals.length) { table.refuse(pile, i); tell(cap(fill(T.no_place, { card: nameOf(cardAt(pile, i)) }))); carryOn(); return; }
    const top = Model.targets(g, pile, i)[0];
    S.picked = { pile, i, goals };
    aim(goals.find((s) => s.pile === top) || goals[0]);
    announce(cap(fill(T.a11y_picked, { card: nameOf(cardAt(pile, i)), n: goals.length })));
  }

  function putBack() {
    if (!S.picked) return false;
    const { pile, i } = S.picked;
    unpick();
    aim({ pile, i });
    announce(T.a11y_back);
    return true;
  }

  function paintMethod() {
    const kind = S.method === 'mouse' ? 'touch' : S.method;
    help.querySelectorAll('[data-method]').forEach((el) => el.classList.toggle('is-active', el.dataset.method === kind));
  }
  function setMethod(method) {
    if (S.method === method) return;
    const keys = method === 'keyboard' || method === 'gamepad';
    S.method = method;
    if (!keys) {
      unpick();
      table.unpoint();
      describe();
    }
    if (!S.over && (keys || !S.play.turns.length)) tell(idle(), false);
    storeSet('tools', 'solitaire_last_input', method);
    paintMethod();
  }

  const openHelp = () => { if (help.showPopover && !shown(help)) help.showPopover(); };
  function openPanel(field) {
    if (!panel.showPopover || shown(panel)) return;
    $('deal-number').value = '';
    $('deal-number').placeholder = String(S.play.g.deal);
    badNumber(false);
    toField = field && S.method !== 'touch';
    panel.showPopover();
  }
  function badNumber(on) {
    write('note-number', on ? T.deal_bad : T.number_note);
    $('note-number').classList.toggle('is-bad', on);
    $('deal-number').setAttribute('aria-invalid', on);
  }
  function onNumber(e) {
    e.preventDefault();
    const deal = Model.dealFor({ kind: KIND, option: S.play.g.option, seed: $('deal-number').value.trim().replace(/^#/, '') });
    if (!deal || !/^#?\s*\d+$/.test($('deal-number').value.trim())) { badNumber(true); $('deal-number').focus(); return; }
    panel.hidePopover();
    openDeal(deal);
  }

  function onClick(e) {
    const b = e.target.closest('button');
    if (dismissed && !panel.contains(e.target) && !help.contains(e.target)) { dismissed = false; if (!b || app.contains(b)) return; }
    dismissed = false;
    if (!b || blocked()) return;
    if (b.dataset.option) change(Number(b.dataset.option));
    else if (b.id === 'btn-undo') undo();
    else if (b.id === 'btn-hint') hint();
    else if (b.id === 'btn-restart' || b.id === 'btn-same') again();
    else if (b.id === 'btn-new' || b.id === 'btn-next') fresh();
    else if (b.id === 'btn-finish') rush();
    else if (b.id === 'btn-set' || b.id === 'btn-deal') openPanel(b.id === 'btn-deal');
    else if (b.dataset.cards) { storeSet('tools', 'solitaire_cards', b.dataset.cards); dress(); }
    else if (b.id === 'set-auto') { storeSet('tools', 'solitaire_auto', !S.auto); dress(); }
    else if (b.id === 'set-colours') { storeSet('tools', 'spider_colours', b.getAttribute('aria-checked') !== 'true'); dress(); }
  }

  const ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  const flip = () => $(document.activeElement === $('btn-next') ? 'btn-same' : 'btn-next').focus({ preventScroll: true });

  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || e.altKey || busyElsewhere()) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const k = e.key;
    const key = k.toLowerCase();
    wake();
    if (e.metaKey || e.ctrlKey) {
      if (key !== 'z' || e.shiftKey) return;
      e.preventDefault();
      undo();
      return;
    }
    if (['Shift', 'CapsLock', 'Tab'].includes(k)) return;
    if (skippable()) { e.preventDefault(); if (!e.repeat) tapSkip(); return; }
    const here = table.host.contains(e.target) || e.target === document.body || e.target === root;
    if (!card.hidden) {
      if (ARROWS[k] && card.contains(document.activeElement)) { e.preventDefault(); flip(); }
      else if (key === 'n') fresh();
      else if (key === 'r') again();
      return;
    }
    if (ARROWS[k]) {
      if (!here) return;
      e.preventDefault();
      setMethod('keyboard');
      step(ARROWS[k]);
      return;
    }
    if (k === 'Enter' || k === ' ') {
      if (!here) return;
      e.preventDefault();
      setMethod('keyboard');
      if (!e.repeat) press();
      return;
    }
    if (k === 'Escape') { if (putBack()) e.preventDefault(); return; }
    if (k === '?') { openHelp(); return; }
    if (!'uzdhfrn'.includes(key) || key.length !== 1) return;
    if (e.repeat && key !== 'u' && key !== 'z' && key !== 'd') return;
    if (key === 'u' || key === 'z') undo();
    else if (key === 'h') hint();
    else if (key === 'f') { if (S.plan) rush(); }
    else if (key === 'r') again();
    else if (key === 'n') fresh();
    else {
      wake();
      if (table.dealing) table.finish();
      unpick();
      if (draw()) aimAgain();
    }
  }

  function wirePad() {
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:direction', (e) => {
      const way = e.detail && e.detail.direction;
      if (!way || blocked()) return;
      setMethod('gamepad');
      if (shown(help) || shown(panel) || skippable()) return;
      if (!card.hidden) flip(); else step(way);
    });
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (!e.detail || !e.detail.pressed || blocked()) return;
      const n = e.detail.name;
      if (!['a', 'b', 'x', 'y', 'rb', 'start'].includes(n)) return;
      setMethod('gamepad');
      if (shown(help)) help.hidePopover();
      else if (shown(panel)) { if (n === 'b' || n === 'start') panel.hidePopover(); }
      else if (skippable()) tapSkip();
      else if (n === 'start') openHelp();
      else if (!card.hidden) { if (n === 'a') { if (document.activeElement === $('btn-same')) again(); else fresh(); } }
      else if (n === 'a') press();
      else if (n === 'b') putBack();
      else if (n === 'x') undo();
      else if (n === 'y') { if (S.plan) rush(); else hint(); }
      else {
        wake();
        if (table.dealing) table.finish();
        unpick();
        if (draw()) aimAgain();
      }
    });
  }

  function measure() {
    const { W, H } = table;
    table.size(table.host.clientWidth, table.host.clientHeight);
    if (W && (W !== table.W || H !== table.H)) { catchUp(); aimAgain(); }
  }

  function wire() {
    app.addEventListener('pointerdown', (e) => {
      dismissed = shown(help) || shown(panel);
      wake();
      setMethod(e.pointerType === 'mouse' ? 'mouse' : 'touch');
      if (skippable() && stage.contains(e.target) && !dismissed) tapSkip();
    }, true);
    app.addEventListener('click', onClick);
    panel.addEventListener('click', onClick);
    $('set-deal').addEventListener('submit', onNumber);
    $('deal-number').addEventListener('input', () => badNumber(false));
    table.host.addEventListener('focusin', (e) => {
      const s = stopsNow().find((x) => table.elementOf(x) === e.target);
      if (!s) return;
      if (e.target.matches(':focus-visible') && S.method !== 'gamepad') setMethod('keyboard');
      if (sameStop(s, S.cursor) && table.pointed) return;
      S.cursor = s;
      if (byKeys()) table.point(s, S.picked);
    });
    table.host.addEventListener('focusout', (e) => { if (!table.host.contains(e.relatedTarget) && document.hasFocus()) { unpick(); table.unpoint(); } });
    document.addEventListener('keydown', onKey);
    window.ResultKeys.watch({ card, stage, main: () => $('btn-next'), busy: busyElsewhere });
    wirePad();
    [help, panel].forEach((el) => el.addEventListener('toggle', () => { paintMethod(); beat(); }));
    panel.addEventListener('toggle', (e) => { if (e.newState === 'open' && toField) $('deal-number').focus({ preventScroll: true }); });
    document.addEventListener('mentria:overlay', (e) => { covered = !!(e.detail && e.detail.open); beat(); });
    document.addEventListener('visibilitychange', () => {
      beat();
      if (!document.hidden) return;
      catchUp();
      save();
    });
    window.addEventListener('pagehide', save);
    setInterval(() => { if (S.ticking) paintTime(); }, 250);
  }

  function facts() {
    const { g, turns } = S.play;
    return {
      kind: KIND, option: g.option, deal: g.deal, turns: turns.length, log: turns.join('.'), over: S.over, card: !card.hidden, dealing: !!table.dealing, busy: Fx.busy(), next: !!S.next, plan: S.plan ? S.plan.length : 0,
      ms: elapsed(), hints: S.hints, again: S.again, ticking: S.ticking, auto: S.auto, method: S.method, cursor: S.cursor, picked: S.picked, note: $('note').textContent, w: table.w, low: table.low, side: table.side, piles: g.piles, up: g.up
    };
  }

  function check() {
    const { g } = S.play;
    const wrong = [];
    let off = 0;
    const box = table.host.getBoundingClientRect();
    const goals = table.goals();
    const still = !Fx.busy();
    const ids = Object.values(g.piles).flat();
    if (ids.length !== g.cards.length || new Set(ids).size !== ids.length) wrong.push('cards lost');
    if (still && !S.over) {
      for (const c of table.cards) {
        const o = goals[c.id];
        const r = c.el.getBoundingClientRect();
        const far = Math.max(Math.abs(r.left - box.left - o.x), Math.abs(r.top - box.top - o.y), Math.abs(r.width - table.w));
        off = Math.max(off, far);
        if (far > 0.75) wrong.push(`${c.id} is ${far.toFixed(2)}px off`);
        if ((c.el.dataset.up === '1') !== !!g.up[c.id]) wrong.push(`${c.id} shows the wrong side`);
        if (Number(c.el.style.zIndex) !== o.z) wrong.push(`${c.id} is at depth ${c.el.style.zIndex}, not ${o.z}`);
        if (c.el.classList.contains('is-turn') || c.el.classList.contains('is-held') || c.el.style.visibility || c.el.style.opacity) wrong.push(`${c.id} has leftovers`);
        if (c.el.getAnimations({ subtree: true }).length) wrong.push(`${c.id} still moving`);
      }
      const stops = stopsNow();
      const open = table.host.querySelectorAll('[role="button"]');
      if (!S.next && open.length !== stops.length) wrong.push(`${open.length} buttons for ${stops.length} stops`);
      if (!S.next && stops.length && table.host.querySelectorAll('[tabindex="0"]').length !== 1) wrong.push('tab stops');
      if (!S.next) stops.forEach((s) => { const l = table.elementOf(s).getAttribute('aria-label'); if (l !== label(s)) wrong.push(`label ${l}`); });
    }
    if (still && getComputedStyle(table.light.el).display !== 'none') wrong.push('canvas left on');
    if (still && table.host.querySelector('.sol-ghost')) wrong.push('ghost left');
    if (still && $('s-moves').textContent !== String(S.result ? S.result.moves : S.play.turns.length)) wrong.push('moves');
    if (!S.next && still && !S.over && !!S.plan !== !$('btn-finish').hidden) wrong.push('finish button');
    return { ok: !wrong.length, wrong: wrong.slice(0, 8), off, ...facts() };
  }

  async function film() {
    app.inert = true;
    app.dataset.replay = 'playing';
    Fx.pace(1 / Math.min(10, Math.max(1, Number(params.get('slow')) || 1)));
    await Fx.wait(900);
    const quiet = async () => { while (S.next) await Fx.wait(60); await Fx.wait(420); };
    for (const t of REPLAY.then) {
      const how = t === 's' ? 'draw' : 'move';
      if (how === 'draw') draw();
      else act(Model.pile(t[0]), S.play.g.piles[Model.pile(t[0])].length - Number.parseInt(t[1], 36), Model.pile(t[2]), how);
      await quiet();
    }
    rush();
    while (card.hidden) await Fx.wait(100);
    await Fx.wait(1800);
    app.dataset.replay = 'done';
  }

  const favourite = () => {
    const liked = CHOICE ? storeGet('tools', CHOICE) : 0;
    return Model.OPTIONS[KIND].includes(liked) ? liked : Model.OPTIONS[KIND][0];
  };
  function open(kept, linked = 0) {
    const option = favourite();
    if (!kept || Model.won(kept.play.g)) {
      start(option, linked || Model.pick(KIND, option), { quiet: !!linked });
      return false;
    }
    start(0, 0, { kept, quiet: true });
    if (kept.play.turns.length && !filming) follow(200, Model.quiet(kept.play.g, last(kept.play.turns)));
    return true;
  }

  function boot() {
    Art.sprite();
    $('card-suits').innerHTML = [0, 1, 2, 3].map(Art.pip).join('');
    S.method = storeGet('tools', 'solitaire_last_input') || '';
    if (byKeys() && window.matchMedia('(pointer: coarse)').matches) S.method = '';
    const options = Model.OPTIONS[KIND];
    const wish = Number(params.get(KIND === 'spider' ? 'suits' : 'draw'));
    const option = favourite();
    const linked = filming ? 0 : Model.dealFor({ kind: KIND, option: options.includes(wish) ? wish : option, seed: params.get('deal') });
    const kept = Model.decode(KIND, filming ? { v: 1, option: REPLAY.option, deal: REPLAY.deal, log: REPLAY.log, ms: 0 } : saved.take());
    table.size(table.host.clientWidth, table.host.clientHeight);
    const resumed = open(kept, linked);
    if (!filming) saved.begin(resumed);
    paintMethod();
    new ResizeObserver(measure).observe(table.host);
    if (params.get('qa') === '1') window.__sol = { check, facts, table, act, tap, draw, undo, hint, rush, start, S, ask };
    if (filming) { film(); return; }
    wire();
    if (!params.has('deal')) return;
    ['deal', 'draw', 'suits'].forEach((k) => params.delete(k));
    history.replaceState(history.state, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
    const { g } = S.play;
    const to = options.includes(wish) ? wish : option;
    if (!linked || (kept && g.deal === linked && g.option === to)) return;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => openDeal(linked, to), { once: true });
    else openDeal(linked, to);
  }
  boot();
})();
