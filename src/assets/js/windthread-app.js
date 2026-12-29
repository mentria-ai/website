(() => {
  'use strict';
  const T = window.WINDTHREAD_I18N;
  const { clamp, turn, Body } = window.WindCore;
  const Gear = window.WindGear;
  const { make, steadyHint, PACE, PLANS } = window.WindModel;
  const { Looks } = window.WindFx;
  const { glyph } = window.WindArt;
  const { View } = window.WindView;
  const { KITES, THREADS, SEASONS, STYLES, LESSONS } = Gear;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const lang = root.lang || 'en';
  const params = new URLSearchParams(location.search);
  const testing = params.get('qa') === '1';
  const filming = params.get('replay') === 'cuts';
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = window.matchMedia('(pointer: coarse)');
  const still = () => calm.matches;

  const LOCK = 700;
  const EASE_IN = 0.5;
  const HOLD_KEYS = ['Space', 'ArrowUp', 'KeyW'];
  const PINCH_KEYS = ['ArrowDown', 'KeyS'];
  const HOLD_PADS = ['a', 'x', 'y', 'rb', 'rt'];
  const PINCH_PADS = ['b', 'lb', 'lt'];
  const WAYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

  const app = $('wt-app');
  const stage = $('stage');
  const pops = [$('wt-help'), $('wt-set')];
  const panels = { practice: $('panel-practice'), gear: $('panel-gear') };
  const cards = { pick: $('card-pick'), ready: $('card-ready'), ended: $('card-ended'), paused: $('card-paused') };

  function storeGet(ns, key) {
    if (window.MentriaStore) return window.MentriaStore.get(ns, key);
    try { return JSON.parse(localStorage.getItem(`mentria_${ns}_${key}`)); } catch (e) { return null; }
  }
  function storeSet(ns, key, value) {
    if (filming) return;
    if (window.MentriaStore) { window.MentriaStore.set(ns, key, value); return; }
    try { localStorage.setItem(`mentria_${ns}_${key}`, JSON.stringify(value)); } catch (e) { return; }
  }
  const setting = (key, fallback) => { const v = storeGet('tools', `windthread_${key}`); return typeof v === 'boolean' ? v : fallback; };

  const fill = (text, map) => text.replace(/\{(\w+)\}/g, (all, k) => (k in map ? map[k] : all));
  const number = (digits = 0) => new Intl.NumberFormat(lang, { maximumFractionDigits: digits });
  const whole = number();
  const nameOf = (kind, id) => T[`${kind}_${id}`];
  const dice = () => (Math.random() * 4294967296) | 0;

  const common = { best: T.best, string: T.string, gone: T.string_gone, line: T.line, wind: T.wind, metres: T.metres, speed: T.speed, streak: T.streak, fresh: T.new_best };
  for (const key of Object.keys(T)) if (/^(how|fell|got|hit|was)_/.test(key) || ['nose_down', 'saved', 'late_saved', 'clear'].includes(key)) common[key] = T[key];

  const view = new View($('sky'), { words: common, still });
  const P = Gear.read(filming ? null : storeGet('games', 'windthread'));
  const State = {
    is: 'pick', mode: 'fight', lesson: 'up', roof: 'up', method: '', since: 0, ramp: 1, rise: 0, behind: 0, short: false, shownAt: 0, mashedAt: 0, panel: '', left: '', tab: 'kite', look: '',
    kit: Gear.kit(P, storeGet('games', 'windthread_kit')), sound: setting('sound', true), rear: setting('view', false), real: setting('real', false), hints: setting('hints', true), buzz: setting('buzz', true)
  };
  const holders = new Map();
  const events = [];
  const sound = window.WindSound.create({ on: State.sound });
  let sim = null;
  let covered = false;
  let seen = true;
  let stale = true;
  let slow = 0;
  let frameId = 0;
  let last = 0;
  let pulse = 0;
  const tip = steadyHint();
  const costs = [];
  const film = {
    slow: 1, scene: 0,
    side: [
      { seed: 49, roof: 'up', style: 'sawyer', plays: [[69, 1], [781, 0], [2332, 1]] },
      { seed: 237, roof: 'down', style: 'floater', plays: [[69, 1], [782, 0], [862, 1], [1074, 0], [1283, 1]] }
    ],
    rear: [
      { seed: 117, roof: 'up', style: 'sawyer', plays: [[49, 1], [770, 0], [929, 1], [1026, 0], [1209, 1], [1592, 0]] },
      { seed: 191, roof: 'down', style: 'floater', plays: [[49, 1], [762, 0], [933, 1], [1034, 0], [1222, 1]] }
    ]
  };

  const keep = () => { if (!filming) storeSet('games', 'windthread', Gear.merge(P, storeGet('games', 'windthread'))); };

  function say(text) {
    const el = $('wt-live');
    el.textContent = '';
    setTimeout(() => { el.textContent = text; }, 60);
  }

  const popped = () => pops.some((el) => { try { return el.matches(':popover-open'); } catch (e) { return false; } });
  function blocked() {
    if (covered || popped()) return true;
    const dialog = $('m-dialog');
    if (!dialog) return false;
    if (dialog.hasAttribute('data-open')) return true;
    try { return dialog.matches(':popover-open'); } catch (e) { return false; }
  }

  function become(is) {
    State.is = is;
    State.since = 0;
    app.dataset.state = is;
    for (const k of Object.keys(cards)) cards[k].classList.toggle('is-shown', k === is && k !== 'ended');
    $('btn-pause').disabled = is !== 'play' && is !== 'paused';
    $('pause-name').textContent = is === 'paused' ? T.resume : T.pause;
    $('btn-fight').classList.toggle('is-here', State.mode === 'fight');
    $('btn-practice').classList.toggle('is-here', State.mode !== 'fight');
    $('btn-fight').setAttribute('aria-pressed', String(State.mode === 'fight'));
    wake();
  }

  function coach(text) {
    const el = $('coach');
    if (!text) tip.clear();
    if (text && el.textContent !== text) el.textContent = text;
    el.classList.toggle('is-shown', !!text);
  }

  function use(next, words = {}) {
    sim = next;
    sim.tell = heard;
    events.length = 0;
    view.words = { ...common, ...words };
    view.choice = '';
    view.use(sim);
    stale = true;
  }

  const foeOf = () => STYLES[P.next.style];
  const fightOf = (more = {}) => make({ seed: P.next.seed, style: P.next.style, hard: Gear.hard(P), roof: State.roof, kit: { kite: State.kit.kite, thread: State.kit.thread }, season: State.kit.season, best: P.best, streak: P.streak, looks: new Looks(), ...more });

  function plan(won) {
    const seed = dice();
    P.next = { seed, style: won || !P.next ? Gear.rival(P, seed) : P.next.style };
  }

  function leave() {
    const had = P.streak;
    const how = Gear.left(P);
    if (!how) return;
    if (how === 'lost') plan(false);
    if (had) State.left = how;
    keep();
  }

  function offer() {
    leave();
    State.mode = 'fight';
    if (!P.next) { plan(true); keep(); }
    stand();
    view.hudAlpha = 0;
    view.veil = 1;
    become('pick');
    say(State.left ? T[`left_${State.left}`] : fill(T.a11y_rival, { name: nameOf('style', P.next.style), tell: T[`style_${P.next.style}_tell`] }));
  }

  function stand() {
    use(fightOf(), { under: nameOf('style', P.next.style) });
    view.choice = State.roof;
    paintPick();
  }

  function choose(roof) {
    if (State.is !== 'pick' || State.roof === roof) return;
    State.roof = roof;
    stand();
    wake();
  }

  function paintPick() {
    const { style } = P.next;
    const foe = foeOf();
    const air = SEASONS[State.kit.season];
    const kmh = (v) => whole.format(Math.round(v * 3.6));
    $('foe-name').textContent = nameOf('style', style);
    $('foe-kit').textContent = `${nameOf('kite', foe.kite)}, ${nameOf('thread', foe.thread)}`;
    $('foe-tell').textContent = T[State.left ? `left_${State.left}` : `style_${style}_tell`];
    $('my-kite').textContent = nameOf('kite', State.kit.kite);
    $('my-thread').textContent = nameOf('thread', State.kit.thread);
    $('foe-air').textContent = `${nameOf('season', State.kit.season)}, ${air.from ? fill(T.range, { a: kmh(air.from), b: kmh(air.wind) }) : fill(T.speed, { n: kmh(air.wind) })}`;
    for (const b of cards.pick.querySelectorAll('[data-roof]')) {
      const on = b.dataset.roof === State.roof;
      b.lastElementChild.textContent = T[`roof_${b.dataset.roof}_${State.rear ? 'rear' : 'note'}`];
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }

  const taskOf = () => (State.mode === 'climb' ? 'climb' : State.lesson);

  function prepare(id) {
    leave();
    State.mode = id === 'climb' ? 'climb' : 'lesson';
    if (id !== 'climb') State.lesson = id;
    const clock = State.real ? 1 : PACE;
    const plan = PLANS[id];
    if (plan) use(make({ seed: dice(), lesson: id, clock, looks: new Looks() }), { under: T[`lesson_${id}`], goal: fill(plan.unit === 'm' ? T.of_m : plan.unit === 's' ? T.of_s : T.of_n, { n: plan.goal }) });
    else use(make({ seed: dice(), climb: true, clock, kit: { kite: State.kit.kite, thread: State.kit.thread }, season: State.kit.season, best: P.climb, looks: new Looks() }), { under: P.climb ? fill(T.best_n, { n: fill(T.metres, { n: P.climb }) }) : T.lesson_climb });
    view.hudAlpha = 0;
    view.veil = 1;
    $('task-name').textContent = T[`lesson_${id}`];
    $('task-text').textContent = T[`lesson_${id}_text`];
    become('ready');
    say(`${T[`lesson_${id}`]}. ${T[`lesson_${id}_text`]}`);
  }

  function launch() {
    if (State.is === 'pick' && State.rear) {
      use(fightOf({ view: 'rear' }), { under: nameOf('style', P.next.style) });
      view.veil = 1;
    }
    view.choice = '';
    if (State.mode === 'fight') State.left = '';
    sim.go();
    letGo();
    State.ramp = 1;
    sound.rest(false);
    coach('');
    become('play');
  }

  const settled = () => State.is !== 'ended' || (cards.ended.classList.contains('is-shown') && performance.now() - State.shownAt >= LOCK);

  function heard(type, data) {
    if (type === 'cross') buzz(18);
    if (type === 'cross' && State.mode === 'fight' && State.is !== 'film' && !P.met) { Gear.met(P); keep(); }
    if (type === 'end') finish(data);
  }

  function buzz(pattern) {
    if (!State.buzz || still() || filming || !navigator.vibrate) return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try { navigator.vibrate(pattern); } catch (e) { return; }
  }

  function feel(real) {
    pulse -= real;
    const c = sim.touching;
    const tight = sim.me.strain > 0.15;
    if (pulse > 0 || sim.over || (!c && !tight)) return;
    pulse = tight ? 0.13 : 0.22;
    buzz(tight ? 20 : Math.round(15 + 7 * clamp(c.heat / 6)));
  }

  function strum() {
    const k = sim.me;
    if (State.is !== 'play' || sim.over || k.state !== 'fly') { sound.line(0, 0); return; }
    sound.line(Math.max(0.04, k.load / Body.limit(k)), sim.touching && sim.mode !== 'climb' ? clamp(0.12 + sim.touching.heat / 7) : 0);
  }

  function finish(over) {
    coach('');
    letGo();
    sound.line(0, 0);
    if (over.kind === 'cut' || over.kind === 'snap') sound.play(over.won ? 'cut' : 'lost');
    buzz(over.won ? [22, 40, 34] : 45);
    if (State.is === 'film') return;
    const was = P.best;
    const top = P.climb;
    let opened = [];
    if (State.mode === 'fight') {
      if (over.won && sim.view === 'rear') State.behind++;
      if (over.won) opened = Gear.won(P, { style: P.next.style, hand: over.hand, thread: sim.me.thread });
      else if (over.draw) P.met = 0;
      else Gear.lost(P);
      plan(over.won);
    } else if (State.mode === 'lesson') { if (over.won) opened = Gear.taught(P, State.lesson); } else opened = Gear.climbed(P, sim.score);
    keep();
    paintEnd(over, opened, State.mode === 'climb' ? P.climb > top : P.best > was);
    become('ended');
    say([$('end-name'), $('end-why'), $('end-count')].map((el) => el.textContent).filter(Boolean).join('. ').replace(/\.\. /g, '. '));
  }

  function paintEnd(over, opened, record) {
    const fight = State.mode === 'fight';
    const text = { name: '', why: '', next: T.again, other: '' };
    if (State.mode === 'climb') {
      text.name = fill(T.metres, { n: whole.format(sim.score) });
      text.why = T[`why_${over.why}`];
    } else if (over.kind === 'lesson') {
      const at = LESSONS.indexOf(State.lesson);
      text.name = `${T[`lesson_${State.lesson}`]}: ${T.done}`;
      text.why = T.lesson_done;
      text.next = at < LESSONS.length - 1 ? T.next_lesson : T.next_rival;
      text.other = T.again;
    } else if (over.won) {
      text.name = T.won;
      text.why = over.how ? `${T[`how_${over.how}`]}${lang.startsWith('ja') ? '。' : '. '}${T[`win_${over.how}`]}` : T[`fell_${over.kind}`];
      text.next = T.next_rival;
    } else {
      text.name = over.why === 'idle' ? T.left_idle : over.draw ? T.left : over.kind === 'cut' ? T.lost_cut : T.lost_down;
      text.why = T[`why_${over.why}`];
      text.next = fight ? T.rematch : T.again;
    }
    $('end-name').textContent = text.name;
    $('end-why').textContent = text.why;
    const count = $('end-count');
    count.textContent = '';
    const add = (tag, value, mark) => { const el = document.createElement(tag); el.textContent = value; if (mark) el.className = 'is-new'; count.append(el); };
    if (fight) {
      add('b', fill(T.streak_n, { n: P.streak }));
      add('span', '  ');
      add('span', record ? T.new_best : fill(T.best_n, { n: P.best }), record);
    }
    if (State.mode === 'climb') add('span', record ? T.new_best : fill(T.best_n, { n: fill(T.metres, { n: P.climb }) }), record);
    $('end-opened').textContent = opened.length ? `${T.opened}: ${opened.map((key) => T[key.replace('.', '_')]).join(', ')}` : '';
    $('btn-next').textContent = text.next;
    $('btn-other').textContent = text.other;
    $('btn-other').hidden = !text.other;
    $('gear-dot').hidden = !P.news.length;
  }

  function onward() {
    if (State.is !== 'ended') return;
    if (State.mode === 'fight') { offer(); return; }
    const won = sim.over && sim.over.won;
    const at = LESSONS.indexOf(State.lesson);
    if (State.mode === 'lesson' && won) { if (at < LESSONS.length - 1) prepare(LESSONS[at + 1]); else offer(); } else prepare(taskOf());
  }

  function grip() {
    if (State.is !== 'play' || !sim) return;
    const kinds = [...holders.values()];
    const pinch = kinds.includes('pinch');
    events.push([kinds.includes('hold') && !pinch, performance.now(), pinch]);
  }

  function press(from, kind = 'hold') {
    if (blocked() || State.panel) return false;
    sound.unlock();
    if (State.is === 'play') { holders.set(from, kind); grip(); return true; }
    if (kind === 'pinch') return false;
    if (State.is === 'paused') { resume(); holders.set(from, kind); grip(); return true; }
    if (State.is === 'ended') { onEnded(from); return false; }
    if (State.is !== 'pick' && State.is !== 'ready') return false;
    launch();
    if (State.is === 'play') { holders.set(from, kind); grip(); }
    return true;
  }

  function onEnded(from) {
    const now = performance.now();
    const pad = /^g\d+:(a|start)$/.exec(from);
    if (settled() && (from === 'Enter' || (pad && (pad[1] === 'start' || now - State.mashedAt >= LOCK)))) $('btn-next').click();
    else State.mashedAt = now;
  }

  function release(from) {
    const kind = holders.get(from);
    if (!kind) return;
    holders.delete(from);
    if (kind === 'hold' && from[0] === 'p') for (const [id, k] of holders) if (k === 'pinch' && id[0] === 'p' && !id.endsWith('r')) holders.set(id, 'hold');
    grip();
  }
  function letGo() {
    holders.clear();
    grip();
  }

  function pause() {
    if (State.is !== 'play') return;
    letGo();
    sound.rest(true);
    coach('');
    paintMethod();
    become('paused');
    say(T.paused);
  }
  function resume() {
    if (State.is !== 'paused') return;
    State.ramp = 0.12;
    sound.rest(false);
    become('play');
  }
  function togglePause() { if (State.is === 'play') pause(); else if (!blocked()) resume(); }
  function restart() {
    if (blocked() || State.panel) return;
    if (State.is === 'ended') { if (settled()) onward(); return; }
    if (State.is !== 'play' && State.is !== 'paused') return;
    if (State.mode === 'fight') offer(); else prepare(taskOf());
  }

  function open(name) {
    if (State.is === 'play') pause();
    State.panel = name;
    for (const k of Object.keys(panels)) panels[k].hidden = k !== name;
    if (name === 'practice') paintPractice();
    if (name === 'gear') { State.look = State.kit[State.tab]; paintGear(); }
    panels[name].scrollTop = 0;
    panels[name].querySelector('[data-close]').focus({ preventScroll: true });
    letGo();
  }
  function shut() {
    if (!State.panel) return;
    const was = State.panel;
    State.panel = '';
    panels[was].hidden = true;
    $('gear-dot').hidden = !P.news.length;
    $(`btn-${was}`).focus({ preventScroll: true });
    stale = true;
    wake();
  }

  function paintPractice() {
    $('set-real').checked = State.real;
    $('lessons').replaceChildren(...[...LESSONS, 'climb'].map((id, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wt-lesson';
      b.dataset.lesson = id;
      const done = P.lessons[id] > 0;
      const gift = Gear.KINDS.flatMap((kind) => Object.entries(Gear.NEEDS[kind]).filter(([, [type, what]]) => (id === 'climb' ? type === 'climb' : type === 'lesson' && what === id)).map(([item]) => nameOf(kind, item)))[0];
      b.classList.toggle('is-done', done);
      const parts = [['i', id === 'climb' ? '' : String(i + 1)], ['b', T[`lesson_${id}`]], ['em', id === 'climb' && P.climb ? fill(T.best_n, { n: fill(T.metres, { n: P.climb }) }) : done ? T.done : gift ? fill(T.opens, { name: gift }) : '']];
      for (const [tag, text] of parts) { const el = document.createElement(tag); el.textContent = text; b.append(el); }
      return b;
    }));
  }

  function meter(v) {
    const n = clamp(Math.round(v), 1, 10);
    return `<span class="wt-meter" role="img" aria-label="${n} / 10">${Array.from({ length: 10 }, (_, i) => `<u${i < n ? ' class="is-on"' : ''}></u>`).join('')}</span>`;
  }

  function threadGlyph(id) {
    const t = THREADS[id];
    const tone = { plain: '#d9dee8', coarse: '#a5f3fc', fineglass: '#a5f3fc', quartz: '#f8fafc', synthetic: '#c4b5fd' }[id] || '#22d3ee';
    const wide = (0.9 + t.strength / 7).toFixed(1);
    const grain = t.coat ? `<path d="M7 41C17 37 15 21 25 17S37 9 42 6" stroke="${id === 'quartz' ? '#22d3ee' : '#f8fafc'}" stroke-width="${id === 'coarse' ? 2.6 : 1.3}" stroke-dasharray="${id === 'coarse' ? '0.1 5.5' : id === 'fineglass' ? '0.1 2.4' : '0.1 3.8'}"/>` : '';
    return `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke-linecap="round"><path d="M7 41C17 37 15 21 25 17S37 9 42 6" stroke="${tone}" stroke-width="${wide}"/>${grain}</svg>`;
  }

  function seasonGlyph(id) {
    const s = SEASONS[id];
    const rows = [12, 24, 36].map((y, i) => {
      const long = clamp((s.wind / 7) * (1 - i * 0.12)) * 38;
      const wave = 1.5 + s.gust * 4;
      const up = s.slope ? -7 : 0;
      return `M5 ${y}q${(long / 4).toFixed(1)} ${(-wave).toFixed(1)} ${(long / 2).toFixed(1)} ${up / 2}t${(long / 2).toFixed(1)} ${up / 2}`;
    });
    return `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="${id === 'cold' ? '#c4b5fd' : id === 'dry' || id === 'early' ? '#fcd34d' : '#22d3ee'}" stroke-width="2" stroke-linecap="round"><path d="${rows.join('')}"/></svg>`;
  }

  const pictureOf = { kite: glyph, thread: threadGlyph, season: seasonGlyph };

  function factsOf(kind, id) {
    const n = (key, v, digits = 0) => fill(T[key], { n: number(digits).format(v) });
    if (kind === 'kite') {
      const k = KITES[id];
      const mass = k.mass + k.tail * 0.0016;
      return [
        [T.p_sail, n('u_m2', k.area, 2)], [T.p_weight, n('u_g', mass * 1000)], [T.p_pull, n('u_n', 13.75 * k.area, 1)],
        [T.p_from, n('speed', 3.6 * Math.sqrt((2 * mass * 9.81) / (1.2 * k.area)))],
        [T.p_handling, `<span class="wt-ends">${T.steady}</span> ${meter((k.flick / (k.steady + k.tail * 0.16) / 2.3) * 10)} <span class="wt-ends">${T.quick}</span>`]
      ];
    }
    if (kind === 'thread') {
      const t = THREADS[id];
      return [
        [T.p_strength, n('u_n', t.strength, 1)], [T.p_bite, meter((t.cut / 1.6) * 10)], [T.p_lasts, meter((t.guard / (t.dulls || 1) / 1.6) * 10)],
        [T.p_weight, n('u_per', t.weight * 1e5)], [T.p_drag, meter((t.drag / 0.00045) * 10)], [T.p_coat, t.coat ? n('metres', t.coat) : T.none]
      ];
    }
    const s = SEASONS[id];
    const kmh = (v) => whole.format(Math.round(v * 3.6));
    return [[T.wind, s.from ? fill(T.range, { a: kmh(s.from), b: kmh(s.wind) }) : fill(T.speed, { n: kmh(s.wind) })], [T.p_gusts, n('u_up', 50 * s.gust)], [T.p_lulls, n('u_low', Math.min(86, 72 * s.gust))]];
  }

  function askOf(kind, id) {
    const q = Gear.need(P, kind, id);
    if (!q) return '';
    const name = q.type === 'lesson' ? T[`lesson_${q.what}`] : q.type === 'beat' ? nameOf('style', q.what) : '';
    const text = fill(T[`need_${q.type}`], { name, n: q.n });
    return q.n > 1 ? `${text} (${fill(T.so_far, { a: q.have, b: q.n })})` : text;
  }

  function paintGear() {
    const kind = State.tab;
    for (const b of $('gear-tabs').children) {
      b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
      const fresh = P.news.some((n) => n.startsWith(`${b.dataset.kind}.`));
      let dot = b.querySelector('.wt-dot');
      if (fresh && !dot) { dot = document.createElement('i'); dot.className = 'wt-dot'; b.append(dot); }
      if (!fresh && dot) dot.remove();
    }
    $('items').replaceChildren(...Object.keys(Gear.SETS[kind]).map((id) => {
      const free = Gear.open(P, kind, id);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wt-item';
      b.dataset.item = id;
      b.classList.toggle('is-on', State.kit[kind] === id);
      b.classList.toggle('is-seen', State.look === id);
      b.classList.toggle('is-locked', !free);
      b.setAttribute('aria-pressed', String(State.kit[kind] === id));
      b.innerHTML = pictureOf[kind](id);
      const name = document.createElement('span');
      name.textContent = nameOf(kind, id);
      b.append(name);
      if (!free) b.setAttribute('aria-label', `${nameOf(kind, id)}. ${T.locked}. ${askOf(kind, id)}`);
      if (P.news.includes(`${kind}.${id}`)) { const dot = document.createElement('i'); dot.className = 'wt-dot'; b.append(dot); }
      return b;
    }));
    const id = State.look;
    const free = Gear.open(P, kind, id);
    const about = $('about');
    about.classList.toggle('is-locked', !free);
    about.innerHTML = '<h3><b></b><span></span></h3><p class="wt-need"></p><p data-note></p><dl class="wt-props"></dl>';
    about.querySelector('b').textContent = nameOf(kind, id);
    about.querySelector('h3 span').textContent = free ? (State.kit[kind] === id ? T.in_use : '') : T.locked;
    const need = about.querySelector('.wt-need');
    if (free) need.remove(); else need.textContent = askOf(kind, id);
    about.querySelector('[data-note]').textContent = T[`${kind}_${id}_note`];
    about.querySelector('.wt-props').innerHTML = factsOf(kind, id).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  }

  function pickItem(id) {
    const kind = State.tab;
    State.look = id;
    const news = P.news.filter((n) => n !== `${kind}.${id}`);
    if (news.length !== P.news.length) { P.news = news; keep(); }
    if (Gear.open(P, kind, id) && State.kit[kind] !== id) {
      State.kit = { ...State.kit, [kind]: id };
      storeSet('games', 'windthread_kit', State.kit);
      if (State.is === 'pick') stand(); else if (State.is === 'ready' && State.mode === 'climb') prepare('climb');
    }
    paintGear();
    const b = $('items').querySelector(`[data-item="${id}"]`);
    if (b) b.focus({ preventScroll: true });
    const about = $('about').getBoundingClientRect();
    const box = panels.gear.getBoundingClientRect();
    if (about.bottom > box.bottom) panels.gear.scrollBy({ top: Math.min(about.bottom - box.bottom + 12, about.top - box.top - 60), behavior: still() ? 'auto' : 'smooth' });
  }

  function paintSettings() {
    $('btn-sound').setAttribute('aria-pressed', String(State.sound));
    $('set-sound').checked = State.sound;
    $('set-rear').checked = State.rear;
    $('set-hints').checked = State.hints;
    $('set-buzz').checked = State.buzz && !still();
    $('set-buzz').disabled = still();
    $('buzz-note').hidden = !still() || !navigator.vibrate;
    $('row-buzz').hidden = !navigator.vibrate;
  }
  function setSound(on) {
    State.sound = on;
    storeSet('tools', 'windthread_sound', on);
    paintSettings();
    sound.set(on);
  }
  function set(key, on, store = key) {
    State[key] = on;
    storeSet('tools', `windthread_${store}`, on);
    paintSettings();
  }

  function paintMethod() {
    const kind = State.method || (coarse.matches ? 'touch' : 'mouse');
    const how = { keyboard: 'mouse', gamepad: 'pad' }[kind] || kind;
    app.dataset.method = kind;
    $('btn-launch').textContent = T[`start_${how}`];
    $('carry').textContent = T[`carry_${how}`];
    pops[0].querySelectorAll('[data-input]').forEach((el) => el.classList.toggle('is-active', el.dataset.input === (State.method === 'mouse' ? 'pointer' : State.method)));
  }
  function setMethod(method) {
    if (State.method === method) return;
    State.method = method;
    storeSet('tools', 'windthread_last_method', method);
    paintMethod();
  }

  function cue() {
    const lesson = State.mode === 'lesson';
    if (!State.hints && !lesson) return ['', false];
    if (lesson && sim.lift === undefined && !sim.over && sim.me.state === 'fly') return [lessonCue(sim.me, sim.touching, sim.warn(sim.me) === 'strain'), false];
    const key = sim.advice(State.mode !== 'fight' || (sim.view === 'rear' ? State.behind : P.wins) < 3);
    return [key ? T[`cue_${key}`] : '', sim.urgent(key)];
  }

  function lessonCue(k, c, tight) {
    const id = State.lesson;
    const aim = (x, y) => Math.abs(turn(Math.atan2(x - k.x, y - k.y) - k.h - k.w * 0.2)) < 0.5;
    if (id === 'turn') return sim.ring ? `${T[sim.call]}. ${aim(sim.ring.x, sim.ring.y) ? T.cue_now : T.cue_wait}` : '';
    if (id === 'touch') return T[sim.call] || '';
    if (tight) return T.cue_strain;
    if (id === 'save') return sim.diving ? (Math.cos(k.roll) > 0.5 ? T.cue_now : T.cue_dive) : T.cue_tugs;
    if (k.beta > 1.3) return T.cue_high;
    if (id === 'up') return k.L < k.longest - 0.6 && (k.load > 8 || k.beta > 1) ? T.cue_give : T.cue_pull;
    if (id === 'hold') { const { ring } = sim; return !ring ? '' : k.y > ring.y + 4 || k.x < ring.x - 5 ? T.cue_give : k.y < ring.y - 4 || k.x > ring.x + 5 ? T.cue_pull : T.cue_tugs; }
    if (id === 'pull' && !c) State.short = k.L < (State.short ? 40 : 33);
    if (id === 'pull') return c ? T.cue_under : State.short ? T.cue_give : T.cue_get_under;
    if (id === 'release') return c ? T.cue_top : T.cue_get_over;
    return c ? (sim.done < 3 ? T.cue_slide : T.cue_under) : sim.done < 3 ? T.cue_tugs : T.cue_get_under;
  }

  function guide(real) {
    const [text, rush] = cue();
    coach(tip.say(text, real, rush, State.mode === 'lesson' ? 0.55 : 1.5));
  }

  const moving = () => (State.is === 'cut' ? false : State.is === 'paused' || State.panel || (still() && (State.is === 'pick' || State.is === 'ready')) ? stale || view.veil > 0 : true);

  function wake() {
    if (frameId || document.hidden || !seen || !view.w || !sim) return;
    last = performance.now();
    frameId = requestAnimationFrame(tick);
  }

  function tick(now) {
    frameId = 0;
    if (document.hidden || !seen) return;
    const from = last;
    const real = clamp((now - last) / 1000, 0, 0.1);
    last = now;
    const began = performance.now();
    frame(real, from);
    if (testing) { costs.push([real * 1000, performance.now() - began]); if (costs.length > 2400) costs.splice(0, 1200); }
    if (moving()) frameId = requestAnimationFrame(tick);
  }

  function frame(real, from) {
    State.since += real;
    let alpha = 1;
    let dt = 0;
    const resting = State.is === 'paused' || (still() && (State.is === 'pick' || State.is === 'ready')) || !!State.panel;
    if (!resting) {
      if (State.ramp < 1) State.ramp = Math.min(1, State.ramp + real / EASE_IN);
      dt = (real / film.slow) * State.ramp;
      const base = sim.t + sim.acc;
      for (const [hold, at, pinch] of events) sim.input(hold, base + clamp((at - from) / 1000, 0, dt) * sim.pace, pinch);
      events.length = 0;
      alpha = sim.advance(dt);
    }
    stale = false;
    const flying = State.is === 'play';
    if (flying) { guide(real); feel(real); }
    if (flying || State.is === 'film') strum();
    if (State.is === 'ended' && State.since > 1.6) sound.rest(true);
    const goal = State.is === 'pick' || State.is === 'ready' ? 0 : State.is === 'ended' ? clamp(1 - (State.since - 0.9) / 0.4) : 1;
    view.hudAlpha += (goal - view.hudAlpha) * (1 - Math.exp(-real / 0.14));
    view.veil = Math.max(0, view.veil - real / 0.26);
    const lead = app.clientHeight < 500 && !flying && State.is !== 'film' ? -0.27 : 0;
    view.lead += (lead - view.lead) * (still() || !real ? 1 : 1 - Math.exp(-real / 0.16));
    if (State.since < 1) State.rise = room();
    view.lift += (State.rise - view.lift) * (still() || !real || State.since < 0.05 ? 1 : 1 - Math.exp(-real / 0.2));
    if (State.is === 'ended' && !cards.ended.classList.contains('is-shown') && State.since > (still() ? 0.5 : sim.over && sim.over.won && State.mode === 'fight' ? 1.7 : 1.15)) { cards.ended.classList.add('is-shown'); State.shownAt = performance.now(); if (State.mode === 'fight' && sim.over && sim.over.won) window.MentriaUI.goodMoment('windthread', cards.ended); }
    view.draw(alpha, dt * sim.pace);
    if (State.is === 'film') roll(real);
    if (!flying) return;
    slow = slow * 0.97 + (real > 0.021 ? 0.03 : 0);
    if (slow > 0.6 && view.cap > 1) {
      view.cap = Math.max(1, Math.min(view.cap, window.devicePixelRatio || 1) - 0.5);
      slow = 0;
      fit();
    }
  }

  function room() {
    const card = State.is === 'pick' ? cards.pick : State.is === 'ready' ? cards.ready : null;
    if (!card || app.clientHeight < 500 || !sim) return 0;
    const first = card.firstElementChild.getBoundingClientRect().top - stage.getBoundingClientRect().top;
    const roof = view.h * (State.is === 'pick' ? 0.56 : sim.view === 'rear' ? 0.66 : 0.58) + 14;
    return Math.max(0, roof - first);
  }

  function fit() {
    const r = stage.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    view.size(r.width, r.height);
    view.lift = State.rise = room();
    stale = true;
    if (sim) view.draw(1, 0);
    wake();
  }

  function closePops() { pops.forEach((el) => { try { if (el.matches(':popover-open')) el.hidePopover(); } catch (e) { return; } }); }

  function stops() {
    const layer = State.panel ? panels[State.panel] : app;
    return [...layer.querySelectorAll('button, input[role="switch"]')].filter((b) => {
      if (b.disabled || b.hidden || (!State.panel && b.closest('.wt-panel'))) return false;
      const style = getComputedStyle(b.closest('.wt-card') || b);
      return style.visibility !== 'hidden' && getComputedStyle(b).visibility !== 'hidden' && b.offsetParent !== null;
    });
  }

  const middle = (b) => { const r = (b.tagName === 'INPUT' ? b.closest('label') : b).getBoundingClientRect(); return [(r.left + r.right) / 2, (r.top + r.bottom) / 2]; };

  function step(way) {
    const list = stops();
    if (!list.length) return;
    const held = list.includes(document.activeElement) ? document.activeElement : null;
    if (!held) { (State.is === 'pick' && !State.panel ? $(`roof-${State.roof}`) : list.find((b) => !b.hasAttribute('data-close')) || list[0]).focus(); return; }
    const [x, y] = middle(held);
    let best = null;
    let least = Infinity;
    for (const b of list) {
      if (b === held) continue;
      const [bx, by] = middle(b);
      const along = { left: x - bx, right: bx - x, up: y - by, down: by - y }[way];
      const across = way === 'left' || way === 'right' ? Math.abs(by - y) : Math.abs(bx - x);
      if (along < 6 || ((way === 'left' || way === 'right') && across > 40)) continue;
      const cost = along + across * 2;
      if (cost < least) { least = cost; best = b; }
    }
    if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest' }); }
  }

  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || !seen || blocked()) return;
    const at = e.target.closest ? e.target : root;
    if (at.closest('textarea, select, [contenteditable="true"], input:not([role="switch"])')) return;
    if (State.panel) {
      if (e.code === 'Escape') { e.preventDefault(); shut(); } else if (WAYS[e.code]) { e.preventDefault(); step(WAYS[e.code]); }
      return;
    }
    const playing = State.is === 'play';
    if (State.is === 'pick' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
      e.preventDefault();
      setMethod('keyboard');
      choose(e.code === 'ArrowLeft' ? 'up' : 'down');
      if (at.closest('[data-roof]')) $(`roof-${State.roof}`).focus({ preventScroll: true });
      return;
    }
    if (HOLD_KEYS.includes(e.code) || PINCH_KEYS.includes(e.code) || e.code === 'Enter') {
      if (at.closest('button, a, summary, input')) return;
      if (e.code === 'Enter' && playing) return;
      if (!playing && State.is !== 'paused' && e.code !== 'Space' && e.code !== 'Enter') return;
      e.preventDefault();
      if (e.repeat) return;
      setMethod('keyboard');
      press(e.code, PINCH_KEYS.includes(e.code) ? 'pinch' : 'hold');
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyP') { setMethod('keyboard'); togglePause(); }
    else if (e.code === 'Escape' && !document.fullscreenElement && (playing || State.is === 'paused')) { e.preventDefault(); togglePause(); }
    else if (e.code === 'KeyR') { setMethod('keyboard'); restart(); }
    else if (e.code === 'KeyM') setSound(!State.sound);
  }

  function wirePad() {
    window.mentriaPadCapture = true;
    window.addEventListener('mentria:gamepad:direction', (e) => {
      const way = e.detail && (e.detail.direction || e.detail.name);
      if (!way || popped() || covered || State.is === 'play') return;
      setMethod('gamepad');
      if (State.is === 'pick' && !State.panel && (way === 'left' || way === 'right') && !document.activeElement.closest('.wt-acts')) {
        choose(way === 'left' ? 'up' : 'down');
        $(`roof-${State.roof}`).focus({ preventScroll: true });
        return;
      }
      step(way);
    });
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (!e.detail) return;
      const { name, pressed, padIndex } = e.detail;
      const id = `g${padIndex || 0}:${name}`;
      if (!pressed) { release(id); return; }
      if (name && name.startsWith('dpad')) return;
      setMethod('gamepad');
      if (popped()) { if (name === 'a' || name === 'b' || name === 'start') closePops(); return; }
      if (covered) return;
      if (State.panel) {
        if (name === 'b' || name === 'start') shut();
        else if (name === 'a' && stops().includes(document.activeElement)) document.activeElement.click();
        return;
      }
      if (name === 'start') { if (State.is === 'play' || State.is === 'paused') togglePause(); else press(id); return; }
      if (State.is !== 'play' && State.is !== 'paused' && name === 'a' && stops().includes(document.activeElement)) { sound.unlock(); document.activeElement.click(); return; }
      if (HOLD_PADS.includes(name)) press(id); else if (PINCH_PADS.includes(name)) press(id, 'pinch');
    });
    window.addEventListener('mentria:gamepad:disconnect', () => {
      if (State.method === 'gamepad') pause();
      letGo();
    });
  }

  function onPointer(e) {
    if (e.button === 1) return;
    e.preventDefault();
    if (popped()) { closePops(); return; }
    setMethod(e.pointerType === 'mouse' ? 'mouse' : 'touch');
    stage.focus({ preventScroll: true });
    if (State.is === 'pick') {
      sound.unlock();
      choose(e.clientX - stage.getBoundingClientRect().left < view.X(0) ? 'up' : 'down');
      return;
    }
    const right = e.button === 2;
    const fingers = [...holders].filter(([id, k]) => id[0] === 'p' && k === 'hold').length;
    const id = `p${e.pointerId}${right ? 'r' : ''}`;
    if (!press(id, right || (State.is === 'play' && fingers) ? 'pinch' : 'hold')) return;
    if (e.isTrusted) try { stage.setPointerCapture(e.pointerId); } catch (err) { return; }
  }

  function onButtons(e) {
    if (e.pointerType !== 'mouse' || State.is !== 'play') return;
    const left = `p${e.pointerId}`;
    const right = `${left}r`;
    if (!holders.has(left) && !holders.has(right)) return;
    if (e.buttons & 2) { if (!holders.has(right)) press(right, 'pinch'); } else release(right);
    if (e.buttons & 1) { if (!holders.has(left)) press(left); } else release(left);
  }

  function wire() {
    ['contextmenu', 'selectstart', 'dragstart'].forEach((type) => app.addEventListener(type, (e) => e.preventDefault(), true));
    stage.addEventListener('pointerdown', onPointer);
    stage.addEventListener('pointermove', onButtons);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => stage.addEventListener(type, (e) => { release(`p${e.pointerId}`); release(`p${e.pointerId}r`); }));
    stage.addEventListener('touchstart', (e) => { if (State.is !== 'pick') e.preventDefault(); }, { passive: false });
    ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach((type) => window.addEventListener(type, () => sound.unlock(), { capture: true, passive: true }));

    const toStage = (e) => { if (e.detail) stage.focus({ preventScroll: true }); };
    for (const b of cards.pick.querySelectorAll('[data-roof]')) {
      b.addEventListener('click', (e) => {
        if (State.is !== 'pick') return;
        choose(b.dataset.roof);
        if (!e.detail) launch();
        stage.focus({ preventScroll: true });
      });
      b.addEventListener('focus', () => choose(b.dataset.roof));
    }
    $('btn-start').addEventListener('click', () => { if (State.is === 'pick') { launch(); stage.focus({ preventScroll: true }); } });
    $('btn-launch').addEventListener('click', () => { if (State.is === 'ready') { launch(); stage.focus({ preventScroll: true }); } });
    $('btn-next').addEventListener('click', () => { if (!settled()) return; onward(); stage.focus({ preventScroll: true }); });
    $('btn-other').addEventListener('click', () => { if (State.is === 'ended' && settled()) { prepare(taskOf()); stage.focus({ preventScroll: true }); } });
    let thumb = -1e9;
    $('btn-pause').addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'touch' || e.currentTarget.disabled) return;
      thumb = e.timeStamp;
      const r = e.currentTarget.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) togglePause();
    });
    $('btn-pause').addEventListener('click', (e) => { if (e.detail && e.timeStamp - thumb < 700) return; togglePause(); toStage(e); });
    for (const id of ['btn-fight', 'btn-practice', 'btn-gear']) $(id).addEventListener('click', (e) => { if (!settled()) e.stopImmediatePropagation(); });
    $('btn-sound').addEventListener('click', () => setSound(!State.sound));
    $('btn-fight').addEventListener('click', () => { if (State.is === 'pick') launch(); else offer(); stage.focus({ preventScroll: true }); });
    $('btn-practice').addEventListener('click', () => open('practice'));
    $('btn-gear').addEventListener('click', () => open('gear'));
    for (const b of app.querySelectorAll('[data-close]')) b.addEventListener('click', shut);
    $('lessons').addEventListener('click', (e) => {
      const b = e.target.closest('[data-lesson]');
      if (!b) return;
      shut();
      prepare(b.dataset.lesson);
      stage.focus({ preventScroll: true });
    });
    $('gear-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-kind]');
      if (!b) return;
      State.tab = b.dataset.kind;
      State.look = State.kit[State.tab];
      paintGear();
    });
    $('items').addEventListener('click', (e) => { const b = e.target.closest('[data-item]'); if (b) pickItem(b.dataset.item); });
    $('set-rear').addEventListener('change', (e) => { set('rear', e.target.checked, 'view'); if (State.is === 'pick') paintPick(); });
    $('set-hints').addEventListener('change', (e) => { set('hints', e.target.checked); if (!State.hints) coach(''); });
    $('set-buzz').addEventListener('change', (e) => { set('buzz', e.target.checked); buzz(18); });
    $('set-sound').addEventListener('change', (e) => setSound(e.target.checked));
    $('set-real').addEventListener('change', (e) => { set('real', e.target.checked); if (State.is === 'ready' || (State.is === 'paused' && State.mode !== 'fight')) prepare(taskOf()); });
    pops.forEach((el) => {
      el.addEventListener('beforetoggle', (e) => { if (e.newState === 'open') { paintMethod(); pause(); } });
      el.addEventListener('toggle', (e) => {
        if (e.newState !== 'closed') return;
        const held = document.activeElement;
        if (!held || held === document.body || held.id === 'btn-set' || held.classList.contains('terminal-frame__help')) stage.focus({ preventScroll: true });
      });
    });

    window.addEventListener('keydown', onKey);
    window.ResultKeys.watch({ card: cards.ended, stage, main: () => $('btn-next'), shown: () => cards.ended.classList.contains('is-shown'), busy: () => blocked() || !!State.panel, page: true, pause: 600 });
    window.addEventListener('keyup', (e) => release(e.code));
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { pause(); sound.rest(true); } else { stale = true; wake(); }
    });
    document.addEventListener('mentria:overlay', (e) => {
      covered = !!(e.detail && e.detail.open);
      if (covered) pause();
    });
    window.addEventListener('pagehide', () => { pause(); sound.rest(true); });
    window.addEventListener('pageshow', (e) => { if (e.persisted) { stale = true; wake(); } });
    calm.addEventListener('change', () => { paintSettings(); stale = true; wake(); });
    coarse.addEventListener('change', paintMethod);
    new IntersectionObserver((list) => {
      const r = list[list.length - 1];
      seen = r.isIntersecting;
      if (r.intersectionRatio < 0.4) pause();
      stale = true;
      wake();
    }, { threshold: [0, 0.4, 0.8] }).observe(stage);
    wirePad();
  }

  function act() {
    const { seed, roof, style, plays } = film.list[film.scene];
    use(make({ seed, roof, style, view: film.look, hard: 0.2, kit: { kite: 'diamond', thread: 'nine' }, season: 'winter', streak: film.scene, looks: new Looks() }), { under: nameOf('style', style) });
    view.veil = 1;
    sim.guide = (q) => {
      if (q.held) { if (q.n >= 140) q.go(); return false; }
      let hold = false;
      for (const [n, on] of plays) { if (n > q.n) break; hold = on === 1; }
      return hold;
    };
  }

  function roll() {
    if (!sim.over || sim.over.t < 2.9) return;
    if (film.scene < film.list.length - 1) { film.scene++; act(); return; }
    app.dataset.replay = 'done';
    State.is = 'cut';
  }

  async function shoot() {
    film.slow = clamp(Number(params.get('slow')) || 1, 1, 10);
    film.look = params.get('view') === 'rear' ? 'rear' : 'side';
    film.list = film[film.look];
    app.inert = true;
    app.dataset.replay = 'loading';
    await Promise.race([document.fonts ? document.fonts.ready : null, new Promise((done) => setTimeout(done, 1500))]);
    act();
    view.hudAlpha = 1;
    become('film');
    app.dataset.replay = 'playing';
  }

  function check() {
    const k = sim.me;
    const c = sim.touching;
    return {
      state: State.is, mode: State.mode, lesson: State.lesson, panel: State.panel, roof: State.roof, method: State.method, since: State.since, view: sim.view, held: sim.held, hold: sim.hold, pinch: !!k.pinch, holders: [...holders],
      over: sim.over, done: sim.done, score: sim.score, air: sim.air, t: sim.t, pace: sim.pace, me: { x: k.x, y: k.y, L: k.L, T: k.T, load: k.load, scar: k.scar, kite: k.kite, thread: k.thread, state: k.state }, seed: sim.seed, season: sim.season,
      touching: c ? { over: c.over, heat: c.heat, t: c.t } : null, progress: P, kit: State.kit, rear: State.rear, real: State.real, hints: State.hints, sound: sound.state(), soundOn: State.sound, buzz: State.buzz,
      hud: view.hudAlpha, veil: view.veil, win: view.win, lead: view.lead, ppm: view.ppm, base: view.base, stage: [view.w, view.h], dpr: view.dpr, running: !!frameId, coach: $('coach').classList.contains('is-shown') ? $('coach').textContent : '', heard: sim.heard.map((h) => h.type)
    };
  }

  function boot() {
    State.method = storeGet('tools', 'windthread_last_method') || '';
    if (window.MentriaGamepad && window.MentriaGamepad.isConnected()) State.method = 'gamepad';
    paintSettings();
    paintMethod();
    $('gear-dot').hidden = !P.news.length;
    if (filming) shoot();
    else {
      offer();
      view.veil = 0;
      wire();
    }
    new ResizeObserver(fit).observe(stage);
    fit();
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('600 32px "JetBrains Mono"'), document.fonts.load('500 12px "JetBrains Mono"')]).then(() => { stale = true; wake(); }, () => {});
    if (testing) window.__wind = { check, view, sound, State, P, costs, get sim() { return sim; }, use(s) { use(s, view.words); }, launch, offer, prepare, make, Looks, PACE };
  }
  boot();
})();
