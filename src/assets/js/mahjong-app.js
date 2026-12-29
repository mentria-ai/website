(() => {
  'use strict';
  const T = window.MAHJONG_I18N;
  const Model = window.MahjongModel;
  const Art = window.MahjongArt;
  const { Board, listen } = window.MahjongView;
  const { calm, clamp, Clock, rise } = window.MahjongFx;
  const { FACES, KIND, FACE } = Model;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const params = new URLSearchParams(location.search);
  const filming = params.get('replay') === 'clear';
  const slim = window.matchMedia('(max-width: 760px)');
  const low = window.matchMedia('(max-height: 500px) and (pointer: coarse) and (min-width: 560px)');
  const coarse = window.matchMedia('(pointer: coarse)');
  const SEARCH = 2000;

  const app = $('mj-app');
  const stage = $('stage');
  const keys = $('keys');
  const card = $('card');
  const help = $('mj-help');
  const settings = $('mj-settings');
  const board = new Board(stage);

  const prefs = { layout: 'pebble', look: 'line', marks: true, free: false };
  const S = { layout: null, seed: '', faces: [], past: [], way: null, lost: '', hunt: null, want: false, left: 0, picked: null, ms: 0, last: 0, started: false, over: false, busy: false, hints: 0, shuffles: 0, again: false, run: 0, spot: -1, near: null, method: '' };
  let asking = false;
  let covered = false;
  let shade = false;
  let warming = 0;

  const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), text);

  function storeGet(key) {
    if (window.MentriaStore) return window.MentriaStore.get('games', key);
    try { return JSON.parse(localStorage.getItem(`mentria_${key}`)); } catch (e) { return null; }
  }
  function storeSet(key, value, opts) {
    if (filming) return;
    if (window.MentriaStore) { window.MentriaStore.set('games', key, value, opts); return; }
    try { localStorage.setItem(`mentria_${key}`, JSON.stringify(value)); } catch (e) { return; }
  }
  function storeRemove(key) {
    if (filming) return;
    if (window.MentriaStore) { window.MentriaStore.remove('games', key); return; }
    try { localStorage.removeItem(`mentria_${key}`); } catch (e) { return; }
  }
  const keep = () => storeSet('mahjong_prefs', { ...prefs });
  function best() {
    const v = filming ? null : storeGet(`mahjong_best_${S.layout.key}`);
    return Number.isFinite(v) && v >= 0 ? v : null;
  }
  const saved = window.GameSave.open({
    key: 'mahjong',
    get: () => storeGet('mahjong'),
    set: (data, opts) => storeSet('mahjong', data, opts),
    remove: () => storeRemove('mahjong'),
    playing: () => S.started && !S.over,
    pack: () => Model.encodeSave({ layout: S.layout.key, seed: S.seed, faces: S.faces, past: S.past, way: S.way, ms: S.ms, hints: S.hints, shuffles: S.shuffles, again: S.again }),
    idle: ['ms', 'way', 'ways'],
    clock(raw) { S.ms = Math.max(S.ms, Number(raw.ms) || 0); },
    progress: Model.progress,
    same: (raw) => !!S.layout && raw.layout === S.layout.key && raw.seed === S.seed,
    ready: () => !asking,
    show: resume
  });
  const save = saved.keep;
  const forget = saved.drop;

  function write(id, text) {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text;
  }
  function tell(text) {
    $('mj-live').textContent = '';
    $('mj-live').textContent = text;
  }
  let quiet = 0;
  let warned = false;
  function rest() {
    clearTimeout(quiet);
    quiet = 0;
    warned = false;
    app.classList.remove('is-saying');
    const idle = S.method === 'gamepad' ? T.idle_pad : coarse.matches ? T.idle_pinch : S.method === 'keyboard' ? T.idle_keys : T.idle_mouse;
    write('hint', S.over || filming ? '' : idle);
  }
  function say(text, ms = 2800) {
    clearTimeout(quiet);
    warned = false;
    write('hint', text);
    app.classList.add('is-saying');
    tell(text);
    quiet = setTimeout(rest, ms);
  }

  const seconds = () => Math.floor(S.ms / 1000);
  const open = (el) => { try { return el.matches(':popover-open'); } catch (e) { return false; } };
  const reading = () => open(help) || open(settings);
  function blocked() {
    if (asking || covered || saved.away()) return true;
    const dialog = $('m-dialog');
    return !!dialog && (dialog.hasAttribute('data-open') || open(dialog));
  }
  function tick() {
    const now = performance.now();
    if (S.started && !S.over && !document.hidden && !reading() && !blocked()) S.ms += Math.min(1000, now - S.last) * Clock.rate;
    S.last = now;
    write('s-time', Model.fmtTime(seconds()));
  }
  function begin() {
    if (S.started) return;
    S.started = true;
    S.last = performance.now();
  }

  const stuck = () => app.classList.contains('is-stuck');
  const shut = () => S.left > 0 && !Model.openPairs(S.layout, board.at, S.faces).length;
  const canShuffle = () => S.left > 2 || shut();
  function paint() {
    const b = best();
    const playing = !S.over && !S.busy;
    write('s-left', String(S.left));
    write('s-time', Model.fmtTime(seconds()));
    write('s-best', b === null ? '–' : Model.fmtTime(b));
    $('btn-hint').disabled = !playing;
    $('btn-undo').disabled = !playing || !S.past.length;
    $('btn-shuffle').disabled = !playing || !canShuffle();
    $('stuck-undo').disabled = !S.past.length;
    app.dataset.over = S.over ? '1' : '0';
  }

  const nameOf = (face) => {
    const suit = /^(dot|bam|chr)(\d)$/.exec(FACES[face]);
    return suit ? fill(T[suit[1]], { n: suit[2] }) : T[FACES[face]];
  };
  function labelOf(tile) {
    const state = S.picked === tile ? T.picked : board.free(tile) ? T.free : Model.covered(S.layout, board.at, tile.slot) ? T.is_covered : T.is_held;
    return fill(T.tile, { name: nameOf(tile.face), state });
  }
  const buttonOf = (id) => keys.querySelector(`[data-id="${id}"]`);
  const byKeys = () => S.method === 'keyboard' || S.method === 'gamepad';

  function names() {
    if (!S.layout) return;
    const held = keys.contains(document.activeElement);
    const list = board.seated().filter((t) => !Model.covered(S.layout, board.at, t.slot));
    const now = list.find((t) => t.id === S.spot);
    if (now) S.near = { x: now.x, y: now.y };
    else {
      const free = list.filter((t) => board.free(t));
      const far = (t) => (S.near ? Math.hypot(t.x - S.near.x, t.y - S.near.y) : t.x + t.y);
      S.spot = free.length ? free.reduce((a, b) => (far(b) < far(a) ? b : a)).id : -1;
    }
    const have = new Map([...keys.children].map((el) => [Number(el.dataset.id), el]));
    const want = new Set(list.map((t) => t.id));
    have.forEach((el, id) => { if (!want.has(id)) el.remove(); });
    let next = keys.firstElementChild;
    list.sort((a, b) => a.y - b.y || a.x - b.x).forEach((tile) => {
      let el = have.get(tile.id);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.dataset.id = tile.id;
      }
      if (el === next) next = el.nextElementSibling;
      else keys.insertBefore(el, next);
      const label = labelOf(tile);
      if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
      el.tabIndex = tile.id === S.spot ? 0 : -1;
      const r = board.rect({ ...tile, lift: 0 });
      const at = `left:${r.x.toFixed(1)}px;top:${r.y.toFixed(1)}px;width:${r.w.toFixed(1)}px;height:${r.h.toFixed(1)}px`;
      if (el.dataset.at !== at) {
        el.dataset.at = at;
        el.style.cssText = at;
      }
    });
    if (held && !keys.contains(document.activeElement)) focusSpot();
    ring();
  }
  function focusSpot() {
    const el = buttonOf(S.spot);
    if (!el) return;
    el.focus({ preventScroll: true });
    ring();
  }
  let ringed = null;
  function ring() {
    const el = document.activeElement;
    const tile = byKeys() && keys.contains(el) ? board.byId.get(Number(el.dataset.id)) || null : null;
    if (tile === ringed && (!tile || tile.cursor)) return;
    if (ringed) ringed.cursor = 0;
    ringed = tile;
    if (tile) {
      tile.cursor = 1;
      view.reveal(board.rect(tile));
    }
    Clock.touch(board);
  }

  const upright = () => slim.matches && window.innerHeight > window.innerWidth;
  const view = listen(stage, board, {
    ready: () => !blocked() && !reading(),
    room() {
      if (!upright()) return { most: low.matches ? 64 : 84, tall: 4 / 3, edge: 8, foot: 0 };
      const foot = open(settings) ? Math.max(0, stage.getBoundingClientRect().bottom - settings.getBoundingClientRect().top) : 0;
      return { most: 72, tall: 1.5, edge: 5, foot };
    },
    zoomed(near) {
      app.classList.toggle('is-near', near);
      $('btn-fit').tabIndex = near ? 0 : -1;
      $('btn-fit').setAttribute('aria-hidden', near ? 'false' : 'true');
    },
    rested() {
      names();
      if (!quiet) rest();
    },
    over(p) {
      const tile = p && !S.over && !S.busy && !blocked() && !reading() ? board.hit(p.x, p.y) : null;
      board.hover(tile);
      stage.style.cursor = tile ? 'pointer' : '';
    },
    tap(p, type) {
      const tile = board.hit(p.x, p.y, type === 'touch' ? Math.max(5, (44 - view.tile()) * 0.35) : 2);
      if (tile) act(tile);
    }
  });

  function drop() {
    if (!S.picked) return;
    board.choose(S.picked, false);
    S.picked = null;
  }
  function putBack() {
    if (!S.picked) return;
    tell(fill(T.back, { name: nameOf(S.picked.face) }));
    drop();
    names();
  }

  function act(tile) {
    if (S.over || S.busy) return;
    begin();
    callOff();
    S.spot = tile.id;
    if (!board.free(tile)) {
      board.refuse(tile);
      say(Model.covered(S.layout, board.at, tile.slot) ? T.covered : T.held);
      warned = true;
      names();
      return;
    }
    if (warned) rest();
    if (S.picked === tile) { putBack(); return; }
    if (S.picked && Model.same(S.faces, S.picked.id, tile.id)) { take(S.picked, tile); return; }
    if (!board.shown || !board.shown.includes(tile)) board.unpoint();
    drop();
    S.picked = tile;
    board.choose(tile, true);
    tell(fill(T.pick, { name: nameOf(tile.face) }));
    names();
  }

  function know(way, lost = '') {
    S.way = way;
    S.lost = lost;
    S.hunt = null;
    if (!way && !lost && S.left) seek();
  }
  function seek() {
    const hunt = { solver: Model.seeker(S.layout, board.at, S.faces, luck()), spent: 0 };
    S.hunt = hunt;
    const slice = () => {
      if (S.hunt !== hunt) return;
      const from = performance.now();
      const until = from + (S.want ? 20 : 5);
      let found;
      do found = hunt.solver.step(); while (found === undefined && performance.now() < until);
      hunt.spent += performance.now() - from;
      if (found === undefined && hunt.spent < SEARCH) { setTimeout(slice, S.want ? 0 : 12); return; }
      S.hunt = null;
      S.way = found || null;
      S.lost = found ? '' : found === null ? 'sure' : 'late';
      const last = S.past[S.past.length - 1];
      if (found && last && last.pair) last.way = null;
      if (found) save();
      if (S.want) reveal();
    };
    setTimeout(slice, 0);
  }
  async function take(a, b) {
    const { run } = S;
    const { way } = S;
    const pair = [a.slot, b.slot];
    S.picked = null;
    S.left -= 2;
    board.match(a, b);
    const next = way && Model.follow(S.layout, board.at, S.faces, way, ...pair);
    S.past.push({ pair: [[a.slot, a.id], [b.slot, b.id]], way: next ? null : way });
    know(next, S.lost === 'sure' ? 'sure' : '');
    board.lights(prefs.free);
    if (!S.left) { finish(); return; }
    save();
    rest();
    tell(fill(T.matched, { name: nameOf(a.face), n: S.left }));
    paint();
    names();
    if (!shut()) return;
    await Clock.wait(board, calm.matches ? 200 : 620);
    if (run === S.run && !S.busy && shut()) halt(true);
  }

  function halt(on) {
    const el = $('stuck');
    if (stuck() === on) return;
    const held = document.activeElement === document.body || keys.contains(document.activeElement);
    const inside = el.contains(document.activeElement);
    app.classList.toggle('is-stuck', on);
    el.hidden = !on;
    if (on) {
      rise(el).playbackRate = Clock.rate;
      tell(el.firstElementChild.textContent);
      if (held && byKeys() && !blocked() && !reading()) $('stuck-undo').focus({ preventScroll: true });
    } else if (inside) focusSpot();
  }

  const excuse = () => (S.again ? T.known : S.hints + S.shuffles ? T.helped : '');
  async function finish() {
    const { run } = S;
    S.over = true;
    board.hover(null);
    forget(true);
    const time = seconds();
    const old = best();
    const record = !filming && !excuse() && (old === null || time < old);
    if (record) storeSet(`mahjong_best_${S.layout.key}`, time);
    rest();
    paint();
    names();
    tell(fill(T.a11y_won, { time: Model.fmtTime(time) }));
    await Clock.wait(board, calm.matches ? 320 : 600);
    if (run !== S.run) return;
    const far = view.zoomed();
    view.fit();
    board.glow(S.faces, far ? 260 : 60);
    await Clock.wait(board, calm.matches ? 500 : 1500);
    if (run !== S.run) return;
    result(time, record);
    window.MentriaUI.goodMoment('mahjong', card);
  }

  function result(time, record) {
    const top = best();
    const facts = record ? [[T.new_best, time, 'is-new']] : top === null ? [[T.time, time, '']] : [[T.time, time, ''], [T.best, top, '']];
    write('card-title', T.won);
    $('card-facts').replaceChildren(...facts.map(([name, value, kind]) => {
      const row = document.createElement('div');
      row.className = kind;
      row.append(Object.assign(document.createElement('dt'), { textContent: name }), Object.assign(document.createElement('dd'), { textContent: Model.fmtTime(value) }));
      return row;
    }));
    $('card-note').hidden = !excuse();
    write('card-note', excuse());
    write('card-again', T.again);
    write('card-new', T.new_game);
    card.hidden = false;
    rise(card).playbackRate = Clock.rate;
    if (!blocked() && !reading() && !filming) $('card-new').focus({ preventScroll: true });
  }

  const fresh = () => {
    const [a, b] = crypto.getRandomValues(new Uint32Array(2));
    return a.toString(36) + b.toString(36);
  };
  const luck = () => Model.random(crypto.getRandomValues(new Int32Array(1))[0]);

  function lay(game) {
    const held = [keys, card, $('stuck')].some((el) => el.contains(document.activeElement));
    S.run++;
    Object.assign(S, { layout: Model.layoutOf(game.layout), seed: game.seed, faces: game.faces, past: game.past || [], want: false, picked: null, ms: game.ms || 0, last: performance.now(), started: false, over: false, busy: false, hints: game.hints || 0, shuffles: game.shuffles || 0, again: !!game.again, spot: -1, near: null });
    S.left = game.at.filter((t) => t >= 0).length;
    ringed = null;
    card.hidden = true;
    halt(false);
    keys.inert = false;
    $('layout-tabs').querySelectorAll('button').forEach((b) => {
      const on = b.dataset.layout === S.layout.key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
    board.load(S.layout, game.at, S.faces);
    know(game.way || null);
    view.reset();
    view.layout(false);
    board.lights(prefs.free);
    rest();
    paint();
    names();
    if (held) focusSpot();
    clearTimeout(warming);
    warming = setTimeout(() => board.warm(), 700);
  }

  function start(deal) {
    forget();
    lay({ layout: deal.layout, seed: deal.seed, faces: deal.faces, at: deal.at, way: deal.order, again: deal.again });
    board.deal();
    tell(fill(T.new, { name: document.querySelector(`[data-layout="${deal.layout}"] span`).textContent, n: S.left }));
  }
  const deal = () => start(Model.newDeal({ layout: prefs.layout, seed: fresh() }));
  function again() {
    const { order } = Model.newDeal({ layout: S.layout.key, seed: S.seed });
    const at = S.faces.map((face, i) => i);
    start({ layout: S.layout.key, seed: S.seed, faces: S.faces, at, order: Model.check(S.layout, at, S.faces, order) ? order : null, again: true });
  }

  function resume(raw) {
    const kept = Model.decodeSave(raw);
    if (!kept) {
      deal();
      return false;
    }
    prefs.layout = kept.layout;
    lay(kept);
    if (shut()) halt(true);
    return true;
  }

  async function sure() {
    if (!S.past.length || S.over || !window.mentriaConfirm) return true;
    if (asking) return false;
    asking = true;
    try { return !!(await window.mentriaConfirm(T.confirm_new, { danger: true, act: 'new_game' })); } catch (e) { return false; } finally { asking = false; }
  }
  async function renew() { if (await sure()) deal(); }
  async function choose(layout) {
    if ((layout === S.layout.key && !S.over) || !(await sure())) return;
    prefs.layout = layout;
    keep();
    deal();
  }

  function hint() {
    if (S.over || S.busy || S.want) return;
    begin();
    if (S.way || S.lost) { reveal(); return; }
    S.want = true;
    if (!S.hunt) seek();
    const { hunt } = S;
    setTimeout(() => { if (S.want && S.hunt === hunt) say(T.looking, SEARCH * 2); }, 250);
  }
  function reveal() {
    S.want = false;
    const again = !!board.shown;
    const pair = S.way ? S.way[0] : Model.openPairs(S.layout, board.at, S.faces)[0];
    if (!pair) return;
    drop();
    if (!again) S.hints++;
    const tiles = pair.map((slot) => board.tileAt(slot));
    board.point(tiles);
    tiles.forEach((t) => view.reveal(board.rect(t)));
    const kind = KIND[tiles[0].face];
    const text = kind === KIND[FACE.plum] ? T.hint_flowers : kind === KIND[FACE.spring] ? T.hint_seasons : fill(T.hint, { name: nameOf(tiles[0].face) });
    say(S.way ? text : `${text} ${T.hint_lost}`, 4600);
    save();
    names();
  }
  function callOff() {
    if (!S.want) return;
    S.want = false;
    rest();
  }

  async function undo() {
    if (S.over || S.busy || !S.past.length) return;
    begin();
    callOff();
    const last = S.past.pop();
    const slots = last.pair && last.pair.map(([slot]) => slot);
    const way = last.way || (slots && S.way ? [slots, ...S.way] : null);
    drop();
    halt(false);
    if (last.pair) {
      S.left += 2;
      board.restore(last.pair, S.faces);
      know(way);
      board.lights(prefs.free);
      say(T.undone, 1600);
      save();
    } else {
      say(T.unshuffled, 1600);
      await move(last.from, way);
    }
    paint();
    names();
  }

  async function shuffle() {
    if (S.over || S.busy || !canShuffle()) return;
    begin();
    callOff();
    drop();
    halt(false);
    const from = [...board.at];
    const next = Model.shuffle(S.layout, from, S.faces, luck());
    S.past.push({ from, to: next.at, way: S.way });
    S.shuffles++;
    say(next.moved ? T.moved : T.shuffled);
    await move(next.at, next.order);
  }

  async function move(at, way) {
    const { run } = S;
    const held = keys.contains(document.activeElement);
    S.busy = true;
    paint();
    keys.inert = true;
    if (prefs.free) board.lights(false);
    const done = board.wash(at);
    know(way);
    save();
    await done;
    if (run !== S.run) return;
    keys.inert = false;
    S.busy = false;
    board.lights(prefs.free);
    paint();
    names();
    if (held && document.activeElement === document.body) focusSpot();
    if (shut()) halt(true);
  }

  const DRESS = () => ({ look: prefs.look, marks: prefs.marks ? (T.winds.length === 4 ? T.winds : '') : null });
  function dress() {
    board.wear(DRESS());
    $('set-marks').checked = prefs.marks;
    $('set-free').checked = prefs.free;
    $('look-seg').querySelectorAll('button').forEach((b) => {
      const on = b.dataset.look === prefs.look;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
  }
  function change(next) {
    Object.assign(prefs, next);
    keep();
    dress();
    if (!S.busy) board.lights(prefs.free);
  }

  function setMethod(method) {
    if (S.method === method) return;
    S.method = method;
    storeSet('mahjong_last_input', method);
    ring();
    showMethod();
  }
  function showMethod() {
    help.querySelectorAll('[data-input]').forEach((el) => el.classList.toggle('is-active', el.dataset.input.split(' ').includes(S.method)));
    if (!quiet) rest();
  }

  function step(way) {
    if (S.over || S.busy || !keys.children.length) return;
    const list = [...keys.children].map((el) => board.byId.get(Number(el.dataset.id)));
    const from = list.findIndex((t) => t.id === S.spot);
    const el = document.activeElement;
    if (keys.contains(el) && from >= 0) S.spot = list[Model.step(list, from, way)].id;
    names();
    focusSpot();
  }

  const WAYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || blocked() || reading()) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const k = e.key;
    const loose = e.target === document.body || e.target === root;
    const onTile = keys.contains(e.target);
    if (WAYS[k]) {
      if (S.over || !(loose || onTile)) return;
      e.preventDefault();
      setMethod('keyboard');
      step(WAYS[k]);
      return;
    }
    if ((k === 'Enter' || k === ' ') && onTile) {
      setMethod('keyboard');
      if (e.repeat) e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (k === 'Escape') {
      if (!S.picked) return;
      e.preventDefault();
      putBack();
      return;
    }
    const run = { h: hint, u: undo, '?': () => help.showPopover && help.showPopover() }[k.toLowerCase()];
    if (!run) return;
    e.preventDefault();
    if (k !== '?') setMethod('keyboard');
    run();
  }

  function cycle(list, by) {
    const live = list.filter((b) => !b.disabled);
    const at = live.indexOf(document.activeElement);
    live[at < 0 ? 0 : (at + by + live.length) % live.length].focus({ preventScroll: true });
  }
  const choices = () => (!card.hidden ? [$('card-again'), $('card-new')] : stuck() ? [$('stuck-undo'), $('stuck-shuffle'), $('stuck-new')] : null);

  function wirePad() {
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:direction', (e) => {
      const way = e.detail && e.detail.direction;
      if (!way || blocked()) return;
      setMethod('gamepad');
      if (reading()) return;
      const list = choices();
      if (list) cycle(list, way === 'left' || way === 'up' ? -1 : 1);
      else step(way);
    });
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (!e.detail || !e.detail.pressed || blocked()) return;
      setMethod('gamepad');
      const n = e.detail.name;
      if (reading()) {
        if (n === 'a' || n === 'b' || n === 'start') [help, settings].filter(open).forEach((el) => el.hidePopover());
        return;
      }
      if (n === 'start') { help.showPopover(); return; }
      const list = choices();
      if (list && n === 'a') {
        if (list.includes(document.activeElement)) document.activeElement.click();
        else cycle(list, 1);
        return;
      }
      if (S.over) return;
      if (n === 'a') {
        const tile = board.byId.get(S.spot);
        if (!keys.contains(document.activeElement)) step('right');
        else if (tile) act(tile);
      } else if (n === 'b') putBack();
      else if (n === 'y') hint();
      else if (n === 'rb') shuffle();
      else if (n === 'x' || n === 'lb' || n === 'back') undo();
    });
  }

  function wire() {
    document.addEventListener('pointerdown', (e) => {
      shade = reading() || blocked();
      if (app.contains(e.target)) setMethod(e.pointerType === 'mouse' ? 'pointer' : 'touch');
    }, true);
    app.addEventListener('click', (e) => {
      if (!shade || !e.detail) return;
      shade = false;
      if (e.target.closest('#btn-settings')) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    keys.addEventListener('click', (e) => {
      const tile = e.target.dataset.id && board.byId.get(Number(e.target.dataset.id));
      if (tile) act(tile);
    });
    keys.addEventListener('focusin', (e) => {
      const id = Number(e.target.dataset.id);
      if (id !== S.spot) {
        S.spot = id;
        keys.querySelectorAll('[tabindex="0"]').forEach((el) => { el.tabIndex = -1; });
        e.target.tabIndex = 0;
      }
      if (e.target.matches(':focus-visible') && !byKeys()) setMethod('keyboard');
      ring();
    });
    keys.addEventListener('focusout', () => queueMicrotask(ring));

    const on = {
      'btn-fit': () => view.fit(), 'btn-hint': hint, 'btn-undo': undo, 'btn-shuffle': shuffle, 'btn-new': renew,
      'stuck-undo': undo, 'stuck-shuffle': shuffle, 'stuck-new': deal, 'card-again': again, 'card-new': deal
    };
    Object.entries(on).forEach(([id, run]) => $(id).addEventListener('click', run));
    $('layout-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) choose(b.dataset.layout); });
    $('look-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) change({ look: b.dataset.look }); });
    $('set-marks').addEventListener('change', (e) => change({ marks: e.target.checked }));
    $('set-free').addEventListener('change', (e) => change({ free: e.target.checked }));
    settings.addEventListener('beforetoggle', () => {
      const r = $('btn-settings').getBoundingClientRect();
      settings.style.setProperty('--set-top', `${Math.round(clamp(r.bottom + 6, 8, window.innerHeight - 280))}px`);
      settings.style.setProperty('--set-right', `${Math.round(Math.max(8, root.clientWidth - r.right))}px`);
    });
    settings.addEventListener('toggle', () => { if (upright()) view.layout(true); });
    help.addEventListener('toggle', showMethod);
    coarse.addEventListener('change', rest);
    document.addEventListener('keydown', onKey);
    window.ResultKeys.watch({ card, stage, main: () => $('card-new'), busy: () => blocked() || reading() });
    wirePad();

    let wait = 0;
    new ResizeObserver(() => { cancelAnimationFrame(wait); wait = requestAnimationFrame(() => view.layout(true)); }).observe(stage);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    document.addEventListener('mentria:overlay', (e) => { covered = !!(e.detail && e.detail.open); });
    window.addEventListener('pagehide', save);
  }

  function facts() {
    return {
      layout: S.layout && S.layout.key, seed: S.seed, left: S.left, at: [...board.at], faces: [...S.faces], past: S.past.length, ms: S.ms, started: S.started, over: S.over, busy: S.busy || board.busy(),
      hints: S.hints, shuffles: S.shuffles, again: S.again, lost: S.lost, picked: S.picked ? S.picked.slot : -1, spot: S.spot, way: S.way, stuck: stuck(), card: !card.hidden, method: S.method, near: view.zoomed(), tile: view.tile(), tall: board.tall,
      open: S.layout ? Model.openPairs(S.layout, board.at, S.faces) : [], prefs: { ...prefs }
    };
  }
  function check() {
    const wrong = [];
    const f = facts();
    const at = S.faces.map((face, i) => i);
    let now = at;
    S.past.forEach((p) => {
      if (p.to) { now = [...p.to]; return; }
      p.pair.forEach(([slot, id]) => { if (now[slot] !== id) wrong.push(`step at ${slot}`); now[slot] = -1; });
    });
    if (now.join() !== board.at.join()) wrong.push('the steps do not lead to this board');
    if (S.left !== board.at.filter((t) => t >= 0).length || $('s-left').textContent !== String(S.left)) wrong.push(`left ${S.left}`);
    if (S.way && !Model.check(S.layout, board.at, S.faces, S.way)) wrong.push('the known way is wrong');
    const top = board.seated().filter((t) => !Model.covered(S.layout, board.at, t.slot));
    const box = stage.getBoundingClientRect();
    let off = 0;
    if (!f.busy) {
      if (board.tiles.length !== S.left || board.byId.size !== S.left) wrong.push(`${board.tiles.length} tiles drawn`);
      board.tiles.forEach((t) => {
        const [x, y, z] = S.layout.slots[t.slot];
        const lit = S.picked === t ? 1 : 0;
        const dim = prefs.free && !board.free(t) ? 1 : 0;
        if (board.at[t.slot] !== t.id || t.x !== x || t.y !== y || t.z !== z) wrong.push(`tile ${t.id} is off its place`);
        if (t.body !== 1 || t.ink !== 1 || t.alpha !== 1 || t.select !== lit || t.dim !== dim || t.amber || (t.hint && !(board.shown || []).includes(t))) wrong.push(`tile ${t.id} looks wrong`);
      });
      if (board.fx.size) wrong.push('effects left on');
      if (S.left && !S.over && stuck() !== !f.open.length) wrong.push(`stuck is ${stuck()}, ${f.open.length} pairs open`);
      if (keys.children.length !== top.length) wrong.push(`${keys.children.length} buttons for ${top.length} tiles`);
      top.forEach((t) => {
        const el = buttonOf(t.id);
        if (!el) { wrong.push(`no button for ${t.id}`); return; }
        const r = el.getBoundingClientRect();
        const w = board.rect({ ...t, lift: 0 });
        off = Math.max(off, Math.abs(r.left - box.left - w.x), Math.abs(r.top - box.top - w.y), Math.abs(r.width - w.w), Math.abs(r.height - w.h));
        if (el.getAttribute('aria-label') !== labelOf(t)) wrong.push(`label ${el.getAttribute('aria-label')}`);
      });
      if (off > 0.6) wrong.push(`buttons ${off.toFixed(2)}px off`);
    }
    if (keys.querySelectorAll('[tabindex="0"]').length !== (top.length ? 1 : 0)) wrong.push('focus stops');
    if (stuck() === $('stuck').hidden) wrong.push('stuck panel');
    return { ok: !wrong.length, wrong, off, ...f };
  }

  async function film() {
    const nap = (ms) => Clock.wait(board, ms);
    const layout = Model.layoutOf(params.get('layout')) ? params.get('layout') : 'courtyard';
    const d = Model.newDeal({ layout, seed: 'clip' });
    const last = d.order.slice(-9);
    const at = d.at.map(() => -1);
    last.flat().forEach((slot) => { at[slot] = d.at[slot]; });
    app.inert = true;
    app.dataset.replay = 'playing';
    Clock.pace(1 / clamp(Number(params.get('slow')) || 1, 1, 10));
    lay({ layout, seed: d.seed, faces: d.faces, at, way: last, ms: 203000 });
    await nap(900);
    begin();
    for (const [a, b] of last) {
      act(board.tileAt(a));
      await nap(330);
      act(board.tileAt(b));
      await nap(620);
    }
    while (card.hidden) await nap(60);
    await nap(1200);
    app.dataset.replay = 'done';
  }

  async function boot() {
    const kept = storeGet('mahjong_prefs') || {};
    if (Model.layoutOf(kept.layout)) prefs.layout = kept.layout;
    const cards = kept.look || !window.MentriaStore ? '' : window.MentriaStore.get('tools', 'solitaire_cards');
    if (kept.look === 'ivory' || cards === 'paper') prefs.look = 'ivory';
    if (typeof kept.marks === 'boolean') prefs.marks = kept.marks;
    if (typeof kept.free === 'boolean') prefs.free = kept.free;
    if (filming) Object.assign(prefs, { look: params.get('look') === 'ivory' ? 'ivory' : 'line', marks: true, free: false });
    S.method = storeGet('mahjong_last_input') || '';
    dress();
    await Promise.race([Art.font, new Promise((done) => setTimeout(done, 300))]);
    if (params.get('qa') === '1') window.__mahjong = { S, prefs, board, view, facts, check, act, start, lay };
    setInterval(tick, 250);
    if (filming) { film(); Art.font.then(dress); return; }
    wire();
    saved.begin(resume(saved.take()));
    showMethod();
    Art.font.then(dress);
  }
  boot();
})();
