(() => {
  'use strict';
  const M = window.WheelModel;
  const Art = window.WheelArt;
  const T = window.WHEEL_I18N;
  const store = window.MentriaStore;
  const ui = window.MentriaUI;
  const NS = 'tools';
  const LIST = 'wheel_list_';
  const QR = document.currentScript.dataset.qr;
  const $ = (id) => document.getElementById(id);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const app = $('dw');
  const disc = $('dw-disc');
  const base = $('dw-base');
  const lit = $('dw-lit');
  const box = $('dw-box');
  const show = $('dw-show');

  const say = (key, bits = {}) => Object.entries(bits).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), T[key]);
  const count = (key, n, bits = {}) => say(`${key}_${n === 1 ? 'one' : 'many'}`, { n, ...bits });
  const get = (key) => { try { return store ? store.get(NS, key) : null; } catch (_) { return null; } };
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const sample = () => M.fresh(T.samples.split('|'), { name: T.st_names, kind: 'sample' });

  let S = null;
  let moved = false;
  let turn = null;
  let closing = null;
  let shown = null;
  let over = 0;
  let wake = null;
  let presenting = false;
  let covered = false;
  let quiet = false;
  let asked = null;
  let columns = null;
  let typing = 0;
  let autoTimer = 0;
  let told = false;
  let tip = null;
  let left = null;
  let emptied = null;
  let begun = null;
  let frame = 0;
  let drawn = { f: 0, short: 0 };
  const later = [];
  const prefs = {};
  const readPrefs = () => { const p = get('wheel_prefs') || {}; prefs.length = M.TURNS[p.length] ? p.length : 'normal'; prefs.auto = p.auto === true; };
  readPrefs();
  let soundOn = get('decision-wheel_sound') !== false;
  const sound = window.WheelSound.create({ on: soundOn });

  function put(key, value) {
    const ok = !!store && store.set(NS, key, value);
    if (!ok && !told) { told = true; ui.toast(T.save_failed, { duration: 5000 }); }
    return ok;
  }
  const here = (() => {
    const make = () => crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
    try {
      const had = sessionStorage.getItem('mentria-wheel-tab') || make();
      sessionStorage.setItem('mentria-wheel-tab', had);
      return had;
    } catch (_) { return make(); }
  })();
  let writes = 0;
  let held = '';
  const stamp = (raw) => (raw && typeof raw === 'object' && raw.w ? String(raw.w) : '');
  const behind = () => { const now = stamp(get('wheel_session')); return now !== '' && now !== held; };
  function save(until = 0) {
    if (behind()) { setTimeout(catchUp, 0); return false; }
    const w = `${here}.${Date.now().toString(36)}.${++writes}`;
    if (!put('wheel_session', { ...S, moved, w, until })) return false;
    held = w;
    return true;
  }
  function catchUp() {
    if (busy()) { if (!later.includes(catchUp)) later.push(catchUp); return; }
    const raw = get('wheel_session');
    const next = stamp(raw) && stamp(raw) !== held ? M.read(raw) : null;
    if (!next) return;
    held = stamp(raw);
    moved = !!raw.moved;
    if (JSON.stringify(next) === JSON.stringify(S)) return;
    [autoTimer, typing].forEach(clearTimeout);
    autoTimer = 0;
    typing = 0;
    stale();
    if (left) left.dismiss();
    left = null;
    emptied = null;
    shown = null;
    S = next;
    paint();
  }
  function lists() {
    if (!store) return [];
    return store.list(NS).filter((k) => k.startsWith(LIST)).map((k) => { const l = M.readList(get(k)); return l && { id: k.slice(LIST.length), ...l }; }).filter(Boolean).sort((a, b) => b.at - a.at);
  }
  const busy = () => !!(turn || closing);

  function measure() {
    const size = disc.clientWidth;
    return { size, scale: Math.max(1, Math.min(window.devicePixelRatio || 1, 1600 / Math.max(1, size))) };
  }
  const tilt = (deg) => { disc.style.transform = `rotate(${deg}deg)`; };
  function paintBase(parts = Art.slices(S.items.length), set = null) {
    const at = measure();
    if (!at.size) return;
    drawn = Art.base(base, { ...at, parts, names: S.items, hues: S.hues, set });
  }
  function paintLit() {
    const at = measure();
    const on = !!S.hit && !turn;
    if (on && at.size) {
      Art.lit(lit, { ...at, part: Art.slices(S.items.length)[S.hit.i], name: S.items[S.hit.i], hue: S.hues[S.hit.i], count: S.items.length, em: Art.widest(S.items) });
    }
    lit.classList.toggle('is-on', on);
  }
  function paintWheel() {
    if (closing) return;
    if (!turn) tilt(S.rot);
    paintBase();
    paintLit();
    paintRead();
  }
  function paintRead(name) {
    if (turn && name === undefined) return;
    const el = $('dw-read');
    const at = name !== undefined ? name : !S.hit && !shown && S.items.length && !drawn.f ? S.items[M.under(S.rot, S.items.length)] : '';
    if (at) el.textContent = at;
    el.classList.toggle('is-on', !!at);
  }

  function noted() {
    if (S.kind === 'sample') return ['sample', T.sample_note, T.sample_start];
    const off = M.away(S).length;
    if (off) return ['off', count('off', off), T.put_back_all];
    const again = M.repeats(S.items).count;
    return again ? ['again', count('repeats', again), T.repeats_drop] : ['', '', ''];
  }
  function note() {
    const act = $('dw-note-do');
    const [what, text, label] = noted();
    $('dw-note-text').textContent = text;
    act.dataset.what = what;
    act.textContent = label;
    act.hidden = !label;
  }
  const sized = (el, name) => { const w = [...name].reduce((n, c) => n + (c > '\u2e7f' ? 1.7 : 1), 0); el.dataset.size = w > 34 ? 'l' : w > 17 ? 'm' : 's'; el.textContent = name; };
  const winner = () => (S.hit ? S.won.find((w) => w.k === S.hit.k) : shown);
  const place = (w) => S.won.findIndex((x) => x.k === w.k) + 1;

  const onward = () => (!S.items.length ? T.put_back_all : !S.hit || prefs.auto ? T.spin_again : S.items.length === 1 ? T.remove : T.remove_spin);
  const lone = () => !!S.hit && S.items.length === 1;
  const heading = (w) => say('winner_n', { n: place(w) }) + (S.hit ? '' : ` · ${T.off_wheel}`);

  function paintAct() {
    const w = turn ? null : winner();
    const n = S.items.length;
    $('dw-ready').hidden = !!w;
    $('dw-result').hidden = !w;
    $('dw-spin').setAttribute('aria-disabled', busy() || !n);
    const going = turn || (closing && closing.chained);
    $('dw-spin-text').textContent = going ? T.btn_turning : T.btn_spin;
    const off = M.away(S).length;
    $('dw-fair').textContent = off ? count('off', off) : n ? T.fair : T.empty;
    $('dw-wheel').setAttribute('aria-label', n ? count('spin', n) : T.spin_none);
    if (w) {
      $('dw-result-n').textContent = heading(w);
      sized($('dw-result-name'), w.n);
      $('dw-next').textContent = onward();
      $('dw-remove').hidden = !S.hit || prefs.auto || lone();
      $('dw-keep').hidden = !S.hit || prefs.auto;
    }
    app.dataset.state = turn ? 'turning' : w ? 'result' : 'ready';
    document.querySelectorAll('[data-idle]').forEach((b) => { b.disabled = busy() || (b.hasAttribute('data-some') && !n); });
    box.readOnly = busy();
    $('dw-back-all').disabled = busy() || !off;
    $('dw-won-clear').disabled = busy() || !S.won.length;
    $('dw-won-copy').disabled = !S.won.length;
    paintShow(w);
    seat();
  }
  function paintWon() {
    const list = $('dw-won-list');
    const off = new Set(M.away(S));
    list.textContent = '';
    S.won.forEach((w, i) => {
      const li = document.createElement('li');
      const n = document.createElement('i');
      const name = document.createElement('span');
      n.textContent = `${i + 1}.`;
      name.textContent = w.n;
      li.append(n, name);
      if (off.has(w)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'dw-link';
        b.dataset.back = w.k;
        b.textContent = T.put_back;
        b.setAttribute('aria-label', say('put_back_name', { name: w.n }));
        li.append(b);
      }
      list.append(li);
    });
    list.hidden = !S.won.length;
    list.scrollTop = list.scrollHeight;
    $('dw-won-none').hidden = !!S.won.length;
    $('dw-n-won').textContent = S.won.length;
  }
  function paintBox() {
    const text = S.items.join('\n');
    const was = box.value;
    if (was === text) return;
    if (document.activeElement !== box) { box.value = text; return; }
    let a = 0;
    while (a < was.length && a < text.length && was[a] === text[a]) a++;
    let z = 0;
    while (z < was.length - a && z < text.length - a && was[was.length - 1 - z] === text[text.length - 1 - z]) z++;
    box.setRangeText(text.slice(a, text.length - z), a, was.length - z, 'preserve');
  }
  function paint({ text = true } = {}) {
    if (text) paintBox();
    $('dw-n-names').textContent = S.items.length;
    $('dw-name').textContent = S.name || T.untitled;
    $('dw-lists-btn').setAttribute('aria-label', say('lists_open', { name: S.name || T.untitled }));
    note();
    paintWon();
    paintWheel();
    paintAct();
  }

  function stale() {
    if (tip) tip.dismiss();
    tip = null;
  }
  const notice = () => document.querySelector('.m-toast--undo:not(.m-toast--hide)');
  function seat() {
    const el = notice();
    if (!el) return;
    const box = (id) => $(id).getBoundingClientRect();
    const { innerWidth: wide, innerHeight: tall } = window;
    const card = Object.keys(panels).filter((id) => id !== 'dw-show' && !$(id).hidden).map((id) => $(id).querySelector('.m-modal__card').getBoundingClientRect());
    const keep = card.length ? card : (presenting ? ['dw-show-n', 'dw-show-name', 'dw-show-bar'] : ['dw-ready', 'dw-result', 'dw-wheel', 'dw-note-do']).map(box).filter((r) => r.width);
    const put = ({ x, top, most } = {}) => {
      el.style.maxWidth = most ? `${most}px` : '';
      el.style.left = x ? `${x}px` : '';
      el.style.top = '';
      el.style.bottom = '';
      if (top) { el.style.top = `${top(el.offsetHeight)}px`; el.style.bottom = 'auto'; }
      const css = getComputedStyle(el);
      const at = parseFloat(css.left) - el.offsetWidth / 2;
      const y = parseFloat(css.top);
      return at >= 0 && at + el.offsetWidth <= wide && y >= 4 && y + el.offsetHeight <= tall - 4 && keep.every((r) => at + el.offsetWidth <= r.left || at >= r.right || y + el.offsetHeight <= r.top || y >= r.bottom);
    };
    if (card.length) {
      if (![undefined, { top: (h) => tall - h - 8 }, { top: () => 8 }].some(put)) put();
      return;
    }
    const side = box(presenting ? 'dw-show-side' : 'dw-top');
    const x = side.left + side.width / 2;
    const act = box('dw-act');
    const spots = presenting
      ? [undefined, { x, most: side.width, top: (h) => box('dw-show-bar').top - h - 6 }, { x, most: side.width, top: () => 8 }, { top: () => 8 }]
      : [undefined, { x: act.left + act.width / 2, most: act.width, top: () => act.bottom + 4 }, { x, most: side.width, top: () => Math.max(4, side.top) }];
    if (!spots.some(put) && !presenting) put(spots[2]);
  }
  function offer(message, fn) {
    const mark = ui.undoToast(message, fn);
    seat();
    return mark;
  }
  function arm(ms = 1100) {
    clearTimeout(autoTimer);
    autoTimer = prefs.auto && S.hit && !busy() ? setTimeout(() => remove(), ms) : 0;
  }
  function change(next, options = {}) {
    if (!options.typed || tip !== begun) stale();
    emptied = null;
    shown = null;
    S = { ...next, k: Math.max(next.k, S.k) };
    save();
    paint(options);
    arm();
  }
  function clear() {
    clearTimeout(autoTimer);
    autoTimer = 0;
    if (!prefs.auto || !S.hit || busy()) return;
    const { i, k } = S.hit;
    const name = S.items[i];
    S = M.take(S);
    farewell(name, k);
  }
  const farewell = (name, k) => { left = offer(count('removed', S.items.length, { name }), () => when(() => giveBack(k))); };
  function when(fn) {
    if (busy()) later.push(fn);
    else fn();
  }
  function undoable(message, before) {
    tip = offer(message, () => when(() => change(before)));
  }
  function swap(next, message) {
    mentriaOneTap();
    const before = S;
    const lost = M.losable(before, lists());
    change(next);
    if (lost) undoable(message, before);
    else ui.toast(message);
  }

  function flush() {
    if (!typing) { catchUp(); return; }
    clearTimeout(typing);
    typing = 0;
    const { items, out } = M.lines(box.value);
    if (!same(items, S.items)) {
      const before = S.items.length ? S : emptied || S;
      const other = M.replaces(before.items, items);
      change(other ? M.fresh(items) : M.retype(S.kind === 'sample' ? { ...S, name: '' } : S, items), { text: out > 0, typed: true });
      if (!items.length) emptied = before;
      if (other && M.losable(before, lists())) { undoable(T.new_done, before); begun = tip; }
    }
    if (out) { paintBox(); ui.toast(say('over', { max: M.MOST, n: out }), { duration: 4500 }); }
  }

  const flap = $('dw-flap');
  let bend = 0;
  const lean = (v) => { bend = v; flap.style.transform = `translateX(-50%) rotate(${(-13 * v).toFixed(2)}deg)`; };

  function step(now) {
    if (!turn) return;
    const { plan, n } = turn;
    if (!turn.t0) { turn.t0 = now; turn.last = now; }
    const t = now - turn.t0;
    const rot = plan.at(t);
    tilt(rot);
    const passed = M.edges(turn.rot, rot, n);
    if (passed) sound.play('tick');
    const rate = plan.speed(t) * n / 360;
    const held = Math.min(1, Math.max(0, (rate - 8) / 7));
    lean(Math.max(held, passed ? 1 : bend * Math.exp((turn.last - now) / 75)));
    turn.rot = rot;
    turn.last = now;
    const i = M.under(rot, n);
    if (i !== turn.at) { turn.at = i; paintRead(S.items[i]); }
    if (t >= plan.ms) settle();
    else frame = requestAnimationFrame(step);
  }

  function buzz() {
    try { if (navigator.vibrate) navigator.vibrate(30); } catch (_) { return; }
  }
  function settle() {
    if (!turn) return;
    const { done, guard } = turn;
    const from = document.activeElement;
    turn = null;
    clearTimeout(guard);
    cancelAnimationFrame(frame);
    tilt(S.rot);
    lean(0);
    sound.play('done');
    if (left) left.dismiss();
    left = null;
    paint();
    buzz();
    $(presenting ? 'dw-show-live' : 'dw-live').textContent = say('live', { name: winner().n });
    if (!presenting && (from === document.body || !from || $('dw-act').contains(from))) $('dw-next').focus({ preventScroll: true });
    done();
    arm();
    settled();
  }
  function settled() {
    while (later.length && !busy()) later.shift()();
  }

  function spin({ length = prefs.length } = {}) {
    if (busy()) return Promise.resolve(false);
    flush();
    clear();
    if (!S.items.length) {
      shown = M.away(S).pop() || null;
      save();
      paint();
      return Promise.resolve(false);
    }
    stale();
    shown = null;
    const n = S.items.length;
    const i = M.draw(n);
    const plan = M.turn({ from: S.rot, n, i, spot: M.spot(), length });
    const from = S.rot;
    S = M.drawn(M.keep(S), i, M.mod(plan.to));
    save(Date.now() + plan.ms);
    ['dw-live', 'dw-show-live'].forEach((id) => { $(id).textContent = ''; });
    paintBox();
    return new Promise((done) => {
      turn = { plan, n, rot: plan.from, at: -1, t0: 0, last: 0, done: () => done(true), guard: 0 };
      paintBase();
      paintLit();
      paintAct();
      if (calm.matches) {
        disc.classList.add('is-away');
        turn.guard = setTimeout(() => { disc.classList.remove('is-away'); settle(); }, 110);
        return;
      }
      tilt(from);
      turn.guard = setTimeout(settle, plan.ms + 600);
      frame = requestAnimationFrame(step);
    });
  }

  function close(before, i, chained, done) {
    const n = before.items.length;
    const at = measure();
    const rest = n - 1;
    const old = Art.slices(n);
    const pointer = M.mod(-before.rot);
    const a = rest ? 360 / rest : 0;
    const goal = old.filter((_, j) => j !== i).map((_, j) => ({ from: pointer + (j - i) * a, to: pointer + (j - i + 1) * a }));
    const was = old.filter((_, j) => j !== i);
    const parts = Art.squares(old[i], at.size / 2 - 1);
    const LONG = 480;
    closing = { t0: 0, chained };
    lit.classList.add('is-on', 'is-now');
    const end = () => {
      if (!closing) return;
      clearTimeout(closing.guard);
      cancelAnimationFrame(frame);
      closing = null;
      Art.wipe(lit);
      lit.classList.remove('is-on');
      void lit.offsetWidth;
      lit.classList.remove('is-now');
      paintWheel();
      paintAct();
      done();
      settled();
    };
    let set = drawn.f ? { f: drawn.f, texts: drawn.texts.filter((_, j) => j !== i) } : null;
    const tick = (now) => {
      if (!closing) return;
      if (!closing.t0) closing.t0 = now;
      const t = now - closing.t0;
      const u = Math.min(1, Math.max(0, (t - 70) / 270));
      const e = u * u * (3 - 2 * u);
      paintBase(was.map((s, j) => ({ from: s.from + (goal[j].from - s.from) * e, to: s.to + (goal[j].to - s.to) * e })), set);
      set = drawn;
      Art.dust(lit, { ...at, parts, hue: before.hues[i], p: t / LONG, turn: before.rot, veil: n > 1 });
      if (t >= LONG) end();
      else frame = requestAnimationFrame(tick);
    };
    closing.guard = setTimeout(end, LONG + 500);
    frame = requestAnimationFrame(tick);
  }

  function remove({ then = null } = {}) {
    clearTimeout(autoTimer);
    autoTimer = 0;
    if (busy()) return;
    flush();
    clearTimeout(autoTimer);
    if (!S.hit) return;
    const before = S;
    const { i, k } = S.hit;
    stale();
    S = M.take(S);
    shown = S.won.find((w) => w.k === k);
    save();
    farewell(before.items[i], k);
    const held = document.activeElement;
    const finish = () => {
      if (then) { then(); return; }
      if (presenting) { if ($('dw-show-bar').contains(held)) $('dw-show-spin').focus({ preventScroll: true }); }
      else if ($('dw-act').contains(held)) $('dw-next').focus({ preventScroll: true });
    };
    if (calm.matches || document.hidden || !measure().size) { paint(); finish(); return; }
    if (then) shown = null;
    close(before, i, !!then, finish);
    paint();
  }
  function giveBack(k) {
    const next = M.back(S, k);
    if (next === S) { if (S.items.length >= M.MOST) ui.toast(say('over', { max: M.MOST, n: 1 })); return; }
    if (shown && shown.k === k) shown = null;
    S = next;
    save();
    paint();
  }
  function everyone() {
    if (busy()) return;
    const before = S;
    change(M.backAll(S));
    undoable(T.all_back, before);
  }
  function main() {
    if (!S.items.length) everyone();
    else if (S.hit && !prefs.auto) remove(S.items.length > 1 ? { then: spin } : {});
    else spin();
  }

  function shifted({ value, a, b }) {
    const now = box.value;
    if (!a && b === value.length) return [0, now.length];
    let p = 0;
    while (p < value.length && p < now.length && value[p] === now[p]) p++;
    let z = 0;
    while (z < value.length - p && z < now.length - p && value[value.length - 1 - z] === now[now.length - 1 - z]) z++;
    const to = (x) => (x <= p ? x : x >= value.length - z ? x + now.length - value.length : p);
    return [to(a), to(b)];
  }
  function putOver(found, over) {
    const before = S;
    const had = tip;
    paintBox();
    const [a, b] = shifted(over);
    box.focus({ preventScroll: true });
    box.setSelectionRange(a, b);
    insert(found.items.join('\n'));
    if (S !== before && (!tip || tip === had)) undoable(count('added', found.items.length), before);
  }
  function add(found, { name = '', over = null } = {}) {
    if (!found.items.length) { ui.toast(T.file_none); return; }
    clear();
    const other = !S.items.length && !!emptied && M.replaces(emptied.items, found.items);
    const before = other ? emptied : S;
    const start = S.kind === 'sample' || !S.items.length;
    if (over && !start) { putOver(found, over); return; }
    const room = start ? M.MOST : M.MOST - S.items.length;
    const items = found.items.slice(0, room);
    const out = found.out + found.items.length - items.length;
    const anew = other || S.kind === 'sample';
    const kept = anew ? { name } : { name: S.name || name, list: S.list };
    change(start ? { ...M.fresh(items, kept), won: anew ? [] : S.won } : M.retype(S, [...S.items, ...items]));
    undoable(out ? say('added_over', { n: items.length, m: out }) : count('added', items.length), before);
  }
  function insert(text) {
    const { value, selectionStart: a, selectionEnd: b } = box;
    const lead = a > 0 && value[a - 1] !== '\n' ? '\n' : '';
    const tail = b < value.length && value[b] !== '\n' ? '\n' : '';
    const all = lead + text + tail;
    box.focus();
    let ok = false;
    try { ok = document.execCommand('insertText', false, all); } catch (_) { ok = false; }
    if (!ok) { box.setRangeText(all, a, b, 'end'); box.dispatchEvent(new Event('input', { bubbles: true })); }
    flush();
  }
  function onPaste(e) {
    if (busy()) return;
    const text = e.clipboardData && e.clipboardData.getData('text/plain');
    if (!text) return;
    const found = M.digest(text);
    if (found.rows) {
      const { value, selectionStart: a, selectionEnd: b } = box;
      e.preventDefault();
      askColumn(found, '', a < b && S.kind !== 'sample' ? { value, a, b } : null);
      return;
    }
    if (S.kind === 'sample' && !typing && box.selectionStart === box.selectionEnd) box.select();
    if (found.items.length < 2 && M.lines(text).items.length < 2) return;
    e.preventDefault();
    insert(found.items.join('\n'));
    if (found.out) ui.toast(say('over', { max: M.MOST, n: found.out }), { duration: 4500 });
  }
  function readText(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (_) { return new TextDecoder(document.documentElement.lang === 'ja' ? 'shift_jis' : 'windows-1252').decode(bytes); }
  }
  async function openFile(file) {
    if (!file || busy()) return;
    flush();
    let text = '';
    try {
      if (file.size > 3e6) throw new Error('large');
      text = readText(new Uint8Array(await file.arrayBuffer()));
      if (/\u0000/.test(text) || (text.match(/\ufffd/g) || []).length > 5) throw new Error('binary');
    } catch (_) { ui.toast(T.file_bad, { duration: 4500 }); return; }
    const name = M.clip(file.name.replace(/\.[^.]+$/, ''));
    const found = M.digest(text, { csv: /\.(csv|tsv)$/i.test(file.name) });
    if (found.rows) askColumn(found, name);
    else add(found, { name });
  }

  const panels = {};
  function panel(id) {
    if (!panels[id]) {
      const el = $(id);
      document.body.appendChild(el);
      panels[id] = ui.modal(el);
      if (el !== show) el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]')) panels[id].close(); });
    }
    return panels[id];
  }

  function askColumn(found, name, over = null) {
    columns = { found, name, over, pick: found.pick };
    $('dw-cols-add').textContent = over ? T.col_replace : T.col_add;
    $('dw-cols-head').checked = found.heading;
    paintColumns();
    panel('dw-cols').open();
  }
  function paintColumns() {
    const { found, pick } = columns;
    const head = $('dw-cols-head').checked;
    const list = $('dw-cols-list');
    const title = (i) => (head && found.rows[0][i]) || say('col_n', { n: i + 1 });
    const all = (i) => M.column(found, i, head).items;
    list.textContent = '';
    const option = (i, name) => {
      const b = document.createElement('button');
      const some = document.createElement('span');
      b.type = 'button';
      b.dataset.col = i;
      b.setAttribute('role', 'radio');
      const on = String(i) === String(pick);
      b.setAttribute('aria-checked', on);
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('is-active', on);
      b.textContent = name;
      some.textContent = all(i).slice(0, 3).join(' · ');
      b.append(some);
      list.append(b);
    };
    for (let i = 0; i < Math.min(found.width, 12); i++) option(i, title(i));
    const both = found.pair ? [[...found.pair].reverse(), found.pair] : [];
    both.filter((i) => !same(all(i), all(-1))).forEach((i) => option(i, i.map(title).join(' + ')));
    option(-1, T.col_whole);
  }

  function paintLists() {
    const all = lists();
    const mine = all.find((l) => l.id === S.list);
    const whole = M.whole(S);
    const kept = !!mine && same(mine.items, whole);
    $('dw-now-name').textContent = S.name || T.untitled;
    $('dw-now-count').textContent = count('count', whole.length);
    $('dw-now-state').hidden = kept || !M.losable({ ...S, won: [] }, []);
    $('dw-save').disabled = kept || !whole.length;
    $('dw-save-as').disabled = !whole.length;
    const box = $('dw-saved');
    box.textContent = '';
    all.forEach((l) => {
      const li = document.createElement('li');
      li.dataset.id = l.id;
      li.classList.toggle('is-open', l.id === S.list);
      const go = document.createElement('button');
      const name = document.createElement('span');
      const n = document.createElement('small');
      go.type = 'button';
      go.className = 'dw-saved__open';
      name.textContent = l.name || T.untitled;
      n.textContent = count('count', l.items.length);
      go.append(name, n);
      const icon = (act, label, d) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'dw-icon';
        b.dataset.act = act;
        b.setAttribute('aria-label', say(label, { name: l.name || T.untitled }));
        b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
        return b;
      };
      li.append(go, icon('rename', 'rename', 'M5 19l.8-3.6L16 5.2a1.9 1.9 0 0 1 2.8 2.7L8.6 18.2zM14.5 6.8l2.7 2.7'), icon('delete', 'delete', 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7'));
      box.append(li);
    });
    $('dw-saved-none').hidden = !!all.length;
    turnSeg.set(prefs.length);
  }
  let naming = null;
  function askName(id, name, li) {
    mentriaOneTap();
    naming = { id };
    const form = $('dw-name-form');
    clash('');
    $('dw-name-in').value = name;
    if (li) { li.textContent = ''; li.append(form); }
    else document.querySelector('.dw-now').append(form);
    form.hidden = false;
    $('dw-name-in').focus();
    $('dw-name-in').select();
  }
  function clash(name) {
    const all = lists();
    const had = name ? M.named(all, name, naming.id) : null;
    const next = had ? M.another(all, name) : '';
    Object.assign(naming, { had, next });
    $('dw-name-bad').textContent = had ? say('name_used', { name: had.name }) : '';
    $('dw-name-more').textContent = had ? say('name_more', { name: next }) : '';
    $('dw-name-same').hidden = !had;
    $('dw-name-over').hidden = !!naming.id;
    return !!had;
  }
  function settleName(name, had = null) {
    const { id, shut } = naming;
    hideName();
    if (!id) {
      keepList(had ? had.id : freshId(), name, had);
      if (shut) panel('dw-lists').close();
      return;
    }
    const l = lists().find((x) => x.id === id);
    if (l && name) {
      put(LIST + id, { v: 1, name, items: l.items, at: l.at });
      if (S.list === id) { S = { ...S, name }; save(); paint(); }
    }
    paintLists();
  }
  function saveNow() {
    flush();
    const mine = lists().find((l) => l.id === S.list);
    if (mine) { keepList(mine.id, mine.name); return; }
    openLists();
    askName(null, S.kind === 'own' ? S.name : '');
    naming.shut = true;
  }
  function hideName() {
    const form = $('dw-name-form');
    form.hidden = true;
    document.querySelector('.dw-now').append(form);
    naming = null;
  }
  const freshId = () => Date.now().toString(36) + crypto.getRandomValues(new Uint16Array(1))[0].toString(36);
  function keepList(id, name, had = null) {
    const items = M.whole(S);
    const { list, name: was, kind } = S;
    if (!put(LIST + id, { v: 1, name, items, at: Date.now() })) return;
    const more = M.away(S).length > 0;
    S = { ...S, list: id, name, kind: 'own' };
    save();
    paint();
    paintLists();
    const told = say(more ? 'saved_whole' : 'saved', { name: name || T.untitled });
    if (!had || same(had.items, items)) { ui.toast(told); return; }
    stale();
    tip = offer(told, () => {
      put(LIST + id, { v: 1, name: had.name, items: had.items, at: had.at });
      if (S.list === id) { S = { ...S, list, name: was, kind }; save(); paint(); }
      paintLists();
    });
  }
  function openLists() {
    mentriaOneTap();
    flush();
    hideName();
    showNumbers(false);
    paintLists();
    panel('dw-lists').open();
  }
  function showNumbers(on) {
    $('dw-num-form').hidden = !on;
    $('dw-num-bad').textContent = '';
    document.querySelector('[data-start="numbers"]').setAttribute('aria-expanded', on);
  }
  function start(kind) {
    const make = {
      names: () => sample(),
      yesno: () => M.fresh([T.outcome_yes, T.outcome_no], { name: T.st_yesno, kind: 'start' }),
      decide: () => M.fresh([T.outcome_yes, T.outcome_no, T.outcome_upto, T.outcome_wait], { name: T.st_decide, kind: 'start' })
    }[kind];
    if (!make) return;
    panel('dw-lists').close();
    const next = make();
    swap(next, say('opened', { name: next.name }));
  }

  let link = '';
  async function openShare() {
    flush();
    const name = S.kind === 'sample' ? '' : S.name;
    const items = M.whole(S);
    $('dw-shared-what').textContent = count('share_what', items.length, { name: S.name || T.untitled });
    const data = await M.pack({ name, items });
    link = `${location.origin}${location.pathname}#w=${data}`;
    const small = link.length <= 900;
    const why = $('dw-shared-why');
    $('dw-qr').hidden = true;
    why.textContent = small ? '' : link.length > 2000 ? `${T.share_no_qr} ${T.share_long}` : T.share_no_qr;
    why.hidden = small;
    $('dw-send').hidden = !navigator.share;
    panel('dw-shared').open();
    $('dw-copy').focus();
    if (small) drawQr(link);
  }
  let loading = null;
  function drawQr(text) {
    if (!window.qrcodegen && !loading) loading = new Promise((ok, no) => { const s = document.createElement('script'); s.src = QR; s.onload = ok; s.onerror = no; document.head.append(s); });
    Promise.resolve(loading).then(() => {
      if (text !== link) return;
      const code = window.qrcodegen.QrCode.encodeText(text, window.qrcodegen.QrCode.Ecc.LOW);
      const canvas = $('dw-qr');
      const px = Math.max(3, Math.ceil(800 / (code.size + 8)));
      canvas.width = canvas.height = (code.size + 8) * px;
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.fillStyle = '#000';
      for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.getModule(x, y)) pen.fillRect((x + 4) * px, (y + 4) * px, px, px);
      canvas.hidden = false;
      seat();
    }, () => { loading = null; });
  }

  const offerAs = (o) => { $('dw-offer').hidden = !o; asked = o; if (o) $('dw-offer-text').textContent = o.name ? count('offer_named', o.items.length, { name: o.name }) : count('offer', o.items.length); };
  function useShared(o) {
    offerAs(null);
    swap(M.fresh(o.items, { name: o.name }), say('opened', { name: o.name || T.untitled }));
  }
  async function readLink() {
    const data = M.fromHash(location.hash);
    const old = data ? null : M.oldLink(location.search);
    if (!data && !old) return;
    const rest = new URLSearchParams(location.search);
    rest.delete('o');
    const query = rest.toString();
    history.replaceState(history.state, '', location.pathname + (query ? `?${query}` : ''));
    let found = null;
    try { found = data ? await M.unpack(data) : { name: '', items: old }; }
    catch (e) { when(() => ui.toast(e.code === 'new' ? T.link_new : T.link_cut, { duration: 6000 })); return; }
    when(() => {
      flush();
      if (same(found.items, S.items)) return;
      if (M.losable(S, lists())) offerAs(found);
      else { offerAs(null); change(M.fresh(found.items, { name: found.name })); }
    });
  }

  function paintShow(w) {
    if (!presenting) return;
    const n = S.items.length;
    $('dw-show-n').textContent = w ? heading(w) : '';
    $('dw-show-name').textContent = w ? w.n : turn ? '' : S.name || T.untitled;
    $('dw-show-left').textContent = count('left', n);
    $('dw-show-spin').textContent = turn || (closing && closing.chained) ? T.btn_turning : w ? onward() : T.btn_spin;
    $('dw-show-spin').setAttribute('aria-disabled', busy() || (!n && !w));
    $('dw-show-remove').hidden = prefs.auto || lone();
    $('dw-show-keep').hidden = prefs.auto;
    ['dw-show-remove', 'dw-show-keep'].forEach((id) => { $(id).disabled = busy() || !S.hit; });
    const list = $('dw-show-won');
    list.textContent = '';
    const past = S.won.filter((x) => (turn ? x.k !== S.hit.k : !w || x.k !== w.k));
    past.slice(-12).reverse().forEach((x) => {
      const li = document.createElement('li');
      const i = document.createElement('i');
      i.textContent = `${place(x)} `;
      li.append(i, x.n);
      list.append(li);
    });
    fitName();
  }
  function fitName() {
    const el = $('dw-show-name');
    const side = $('dw-show-side');
    if (!presenting || !side.clientHeight) return;
    const { innerHeight: tall, innerWidth: wide } = window;
    const most = Math.min(tall * 0.15, side.clientWidth * 0.2);
    const floor = wide > tall ? tall * 0.08 : Math.min(tall * 0.08, side.clientWidth * 0.11);
    let px = Math.max(most, floor);
    const past = $('dw-show-won');
    const fits = () => { el.style.fontSize = `${px}px`; return side.scrollHeight <= side.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1; };
    past.hidden = false;
    el.style.overflowWrap = 'normal';
    while (!fits() && px > floor) px = Math.max(floor, px * 0.94);
    if (!fits()) el.style.overflowWrap = 'anywhere';
    if (!fits()) past.hidden = true;
    while (!fits() && px > 18) px *= 0.94;
  }
  function present() {
    if (presenting) { leave(); return; }
    if (covered) return;
    flush();
    if (show.parentNode !== document.body) document.body.appendChild(show);
    presenting = true;
    $('dw-show-wheel').append($('dw-unit'));
    quiet = true;
    panel('dw-show').open();
    quiet = false;
    const up = notice();
    if (up) up.removeAttribute('inert');
    window.mentriaPadCapture = true;
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { if (!presenting) document.exitFullscreen().catch(() => {}); }, () => {});
    import('/assets/js/mentria-wake.js').then((m) => { if (presenting && !wake) wake = m.holdAwake(); }).catch(() => {});
    paintSound();
    paintWheel();
    paintAct();
    $('dw-show-spin').focus({ preventScroll: true });
  }
  function leave() {
    if (!presenting) return;
    presenting = false;
    window.mentriaPadCapture = false;
    if (!show.hidden) { quiet = true; panel('dw-show').close(); quiet = false; }
    $('dw-stage').append($('dw-unit'));
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (wake) { wake(); wake = null; }
    paintWheel();
    paintAct();
    $('dw-present').focus({ preventScroll: true });
  }

  function paintSound() {
    $('dw-sound').setAttribute('aria-pressed', soundOn);
    $('dw-show-sound').textContent = soundOn ? T.sound_on : T.sound_off;
  }
  function flipSound() {
    soundOn = !soundOn;
    put('decision-wheel_sound', soundOn);
    sound.set(soundOn);
    paintSound();
  }
  const paintAuto = () => ['dw-auto', 'dw-show-auto'].forEach((id) => { $(id).checked = prefs.auto; });
  function setAuto(on) {
    prefs.auto = on;
    put('wheel_prefs', { ...(get('wheel_prefs') || {}), ...prefs });
    paintAuto();
    paintAct();
    arm();
  }
  function tab(name, focus) {
    ['names', 'won'].forEach((id) => {
      const on = id === name;
      const b = $(`dw-tab-${id}`);
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
      $(`dw-${id}`).hidden = !on;
      if (on && focus) b.focus();
    });
    if (name === 'won') $('dw-won-list').scrollTop = $('dw-won-list').scrollHeight;
  }

  const turnSeg = ui.segmented($('dw-turn'), (v) => { prefs.length = v; put('wheel_prefs', { ...(get('wheel_prefs') || {}), ...prefs }); });

  function wire() {
    let down = null;
    const wheel = $('dw-wheel');
    wheel.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    wheel.addEventListener('click', (e) => {
      const far = down && e.detail && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12;
      down = null;
      if (!far) spin();
    });
    wheel.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || busy() || S.hit || !S.items.length) return;
      const r = disc.parentNode.getBoundingClientRect();
      const x = e.clientX - r.left - r.width / 2;
      const y = e.clientY - r.top - r.height / 2;
      if (Math.hypot(x, y) > r.width / 2) { paintRead(); return; }
      paintRead(S.items[M.under(S.rot - Math.atan2(x, -y) * 180 / Math.PI, S.items.length)]);
    });
    wheel.addEventListener('pointerleave', () => { if (!busy()) paintRead(); });
    $('dw-spin').addEventListener('click', () => spin());
    $('dw-next').addEventListener('click', main);
    $('dw-remove').addEventListener('click', () => remove());
    $('dw-keep').addEventListener('click', () => { change(M.keep(S)); $('dw-spin').focus({ preventScroll: true }); });
    $('dw-sound').addEventListener('click', flipSound);
    $('dw-present').addEventListener('click', present);
    $('dw-show-spin').addEventListener('click', () => { if (!busy()) (winner() ? main : spin)(); });
    $('dw-show-remove').addEventListener('click', () => remove());
    $('dw-show-keep').addEventListener('click', () => { change(M.keep(S)); $('dw-show-spin').focus({ preventScroll: true }); });
    $('dw-show-sound').addEventListener('click', flipSound);
    $('dw-show-exit').addEventListener('click', leave);
    ['names', 'won'].forEach((id) => $(`dw-tab-${id}`).addEventListener('click', () => tab(id)));
    document.querySelector('.dw-tabs').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); tab($('dw-names').hidden ? 'names' : 'won', true); }
    });

    box.addEventListener('input', (e) => {
      if (e.isComposing) return;
      clearTimeout(typing);
      typing = setTimeout(flush, 150);
    });
    box.addEventListener('compositionend', () => { clearTimeout(typing); typing = setTimeout(flush, 150); });
    box.addEventListener('blur', flush);
    box.addEventListener('paste', onPaste);
    ['dragover', 'dragenter'].forEach((k) => app.addEventListener(k, (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); box.classList.add('is-over'); } }));
    ['dragleave', 'drop'].forEach((k) => app.addEventListener(k, (e) => { if (k === 'drop' || !app.contains(e.relatedTarget)) box.classList.remove('is-over'); }));
    app.addEventListener('drop', (e) => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) { e.preventDefault(); openFile(f); } });

    $('dw-note-do').addEventListener('click', () => {
      if (busy()) return;
      const { what } = $('dw-note-do').dataset;
      flush();
      if (noted()[0] !== what) return;
      if (what === 'sample') { change(M.fresh([], {})); box.focus(); return; }
      if (what === 'off') { everyone(); $('dw-tab-names').focus({ preventScroll: true }); return; }
      clear();
      const before = S;
      change(M.retype(S, M.repeats(S.items).items));
      undoable(T.repeats_gone, before);
    });
    $('dw-import').addEventListener('click', () => $('dw-file').click());
    $('dw-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; openFile(f); });
    $('dw-shuffle').addEventListener('click', () => {
      flush();
      clear();
      const before = S;
      const list = [...S.items];
      for (let i = list.length - 1; i > 0; i--) { const j = M.draw(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
      change(M.order(S, list));
      undoable(T.shuffled, before);
    });
    $('dw-sort').addEventListener('click', () => {
      flush();
      clear();
      const before = S;
      change(M.order(S, [...S.items].sort(new Intl.Collator(document.documentElement.lang, { numeric: true, sensitivity: 'base' }).compare)));
      undoable(T.sorted, before);
    });
    $('dw-share').addEventListener('click', openShare);
    $('dw-tool-save').addEventListener('click', saveNow);
    $('dw-copy').addEventListener('click', () => ui.copyText(link).then((ok) => ui.toast(ok ? T.share_copied : T.copy_failed)));
    $('dw-send').addEventListener('click', () => navigator.share({ title: S.name || document.title, url: link }).catch(() => {}));

    ['dw-auto', 'dw-show-auto'].forEach((id) => $(id).addEventListener('change', (e) => setAuto(e.target.checked)));
    $('dw-won-list').addEventListener('click', (e) => { const b = e.target.closest('[data-back]'); if (b && !busy()) { giveBack(Number(b.dataset.back)); $('dw-won-list').focus({ preventScroll: true }); } });
    $('dw-won-copy').addEventListener('click', () => { const list = turn ? S.won.slice(0, -1) : S.won; ui.copyText(list.map((w, i) => `${i + 1}. ${w.n}`).join('\n')).then((ok) => ui.toast(ok ? T.won_copied : T.copy_failed)); });
    $('dw-back-all').addEventListener('click', everyone);
    $('dw-won-clear').addEventListener('click', () => {
      const before = S;
      const next = M.clearWon(S);
      const n = M.away(before).length - M.away(next).length;
      change(next);
      undoable(n ? count('won_back', n) : T.won_cleared, before);
    });

    $('dw-lists-btn').addEventListener('click', openLists);
    $('dw-save').addEventListener('click', () => { const mine = lists().find((l) => l.id === S.list); if (mine) keepList(mine.id, mine.name); else askName(null, S.kind === 'own' ? S.name : ''); });
    $('dw-save-as').addEventListener('click', () => askName(null, S.kind === 'own' ? S.name : ''));
    $('dw-new').addEventListener('click', () => { panel('dw-lists').close(); swap(M.fresh([]), T.new_done); box.focus({ preventScroll: true }); });
    $('dw-name-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = M.clip($('dw-name-in').value) || (naming.id ? '' : T.untitled);
      if (!clash(name)) settleName(name);
    });
    $('dw-name-in').addEventListener('input', () => { if (naming && naming.had) clash(''); });
    $('dw-name-over').addEventListener('click', () => settleName(naming.had.name, naming.had));
    $('dw-name-more').addEventListener('click', () => settleName(naming.next));
    $('dw-name-in').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideName(); paintLists(); } });
    $('dw-saved').addEventListener('click', (e) => {
      const li = e.target.closest('li');
      const act = e.target.closest('[data-act]');
      const l = li && lists().find((x) => x.id === li.dataset.id);
      if (!l || e.target.closest('form')) return;
      if (!act) {
        if (!e.target.closest('.dw-saved__open')) return;
        panel('dw-lists').close();
        swap(M.fresh(l.items, { name: l.name, list: l.id }), say('opened', { name: l.name || T.untitled }));
      } else if (act.dataset.act === 'rename') { hideName(); paintLists(); askName(l.id, l.name, $('dw-saved').querySelector(`[data-id="${CSS.escape(l.id)}"]`)); }
      else {
        mentriaOneTap();
        const { id, ...rest } = l;
        const was = S.list === id;
        store.remove(NS, LIST + id);
        if (was) { S = { ...S, list: null }; save(); }
        paintLists();
        stale();
        tip = offer(say('deleted', { name: l.name || T.untitled }), () => { put(LIST + id, { v: 1, ...rest }); if (was && !S.list) { S = { ...S, list: id }; save(); } paintLists(); });
      }
    });
    $('dw-starters').addEventListener('click', (e) => {
      const b = e.target.closest('[data-start]');
      if (!b) return;
      if (b.dataset.start !== 'numbers') { start(b.dataset.start); return; }
      const on = $('dw-num-form').hidden;
      showNumbers(on);
      if (on) { $('dw-num-to').focus(); $('dw-num-to').select(); }
    });
    $('dw-num-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const found = M.numbers($('dw-num-from').value, $('dw-num-to').value);
      if (!found) { $('dw-num-bad').textContent = say('num_err', { max: M.MOST }); return; }
      panel('dw-lists').close();
      const name = `${T.st_numbers} ${found[0]}–${found[found.length - 1]}`;
      swap(M.fresh(found, { name, kind: 'start' }), say('opened', { name }));
    });

    $('dw-cols-head').addEventListener('change', paintColumns);
    $('dw-cols-list').addEventListener('click', (e) => { const b = e.target.closest('[data-col]'); if (b) { const at = b.dataset.col.split(',').map(Number); columns.pick = at.length > 1 ? at : at[0]; paintColumns(); $('dw-cols-list').querySelector('.is-active').focus(); } });
    $('dw-cols-list').addEventListener('keydown', (e) => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const all = [...$('dw-cols-list').children];
      all[(all.findIndex((b) => b.classList.contains('is-active')) + d + all.length) % all.length].click();
    });
    $('dw-cols-add').addEventListener('click', () => {
      const had = columns;
      const picked = M.column(had.found, had.pick, $('dw-cols-head').checked);
      panel('dw-cols').close();
      when(() => add(picked, had));
    });

    $('dw-offer-open').addEventListener('click', () => { if (asked) when(() => useShared(asked)); });
    $('dw-offer-keep').addEventListener('click', () => { offerAs(null); $('dw-spin').focus({ preventScroll: true }); });
    window.addEventListener('hashchange', readLink);
    window.addEventListener('mentria:write', (e) => { const d = e.detail || {}; if (d.remote && d.ns === NS && String(d.key).startsWith(LIST) && panels['dw-lists'] && !$('dw-lists').hidden && !naming) paintLists(); });

    document.addEventListener('mentria:overlay', (e) => {
      if (quiet) return;
      const open = !!(e.detail && e.detail.open);
      if (!open && presenting && show.hidden) { leave(); return; }
      covered = open;
      seat();
    });
    document.addEventListener('fullscreenchange', () => { if (presenting && !document.fullscreenElement) leave(); });
    document.addEventListener('keydown', onKey);
    window.addEventListener('mentria:gamepad:button', (e) => {
      if (!e.detail || !e.detail.pressed) return;
      const open = Object.keys(panels).find((id) => id !== 'dw-show' && !$(id).hidden);
      if (open) { if (e.detail.name === 'b') panels[open].close(); return; }
      if (covered) return;
      if (e.detail.name === 'a') spin();
      else if (e.detail.name === 'x') remove();
      else if (e.detail.name === 'b') leave();
    });

    ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'].forEach((k) => window.addEventListener(k, () => sound.unlock(), { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { sound.rest(document.hidden); flush(); });
    window.addEventListener('pagehide', flush);
    window.addEventListener('storage', (e) => {
      if (!e.key || e.key.endsWith('.tools.wheel_session')) catchUp();
      if (e.key && e.key.endsWith('.tools.wheel_prefs')) { readPrefs(); paintAuto(); paintAct(); }
    });
    ['pageshow', 'focus'].forEach((k) => window.addEventListener(k, catchUp));
    new ResizeObserver(() => { paintWheel(); fitName(); seat(); }).observe(wheel);
    window.addEventListener('resize', seat);
    if (document.fonts && document.fonts.load) {
      document.fonts.load(`600 16px ${Art.FONT}`).then(() => paintWheel(), () => {});
      if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => paintWheel());
    }
  }

  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || covered) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (document.getElementById('m-dialog') && document.getElementById('m-dialog').matches(':popover-open')) return;
    const key = e.key.toLowerCase();
    if (key === ' ' || key === 'enter') {
      if (e.target.closest && e.target.closest('button, a, summary, label')) return;
      e.preventDefault();
      if (!e.repeat) spin();
    } else if (e.repeat) return;
    else if (key === 'r' && S.hit) { e.preventDefault(); remove(); }
    else if (key === 'f') { e.preventDefault(); present(); }
  }

  function deleted(key) {
    try { return `${NS}.${key}` in JSON.parse(localStorage.getItem('mentria-sync-tombstones') || '{}'); } catch (_) { return false; }
  }
  function boot() {
    const raw = get('wheel_session');
    const kept = M.read(raw);
    held = stamp(raw);
    moved = !!(raw && raw.moved);
    S = kept;
    const old = moved ? null : M.oldOptions(get('decision_wheel_options'));
    if (old) {
      const gone = deleted(`${LIST}old`);
      if (!gone && get(`${LIST}old`) === null) put(`${LIST}old`, { v: 1, name: T.my_options, items: old, at: Date.now() });
      if (!S) S = M.fresh(old, { name: T.my_options, list: gone ? null : 'old' });
      moved = true;
    }
    if (!S || (S.kind === 'sample' && !S.won.length)) S = sample();
    if (!S.items.length && S.list) {
      const held = lists().find((l) => l.id === S.list);
      const rest = held ? held.items.filter((n) => !S.won.some((w) => w.out && w.n === n)) : [];
      if (rest.length) emptied = { ...S, items: rest, hues: M.tint(rest.map(() => null)), hit: null };
    }
    if (!kept || JSON.stringify(kept) !== JSON.stringify(S) || !!raw.moved !== moved || !held) save();
    paintAuto();
    wire();
    paintSound();
    paint();
    if (!raw || !(raw.until > Date.now()) || held.startsWith(`${here}.`)) arm();
    readLink();
  }
  boot();

  import('/assets/js/mentria-bus.js').then(({ MentriaBus }) => {
    MentriaBus.provide('wheel.spin', async (p) => {
      if (busy()) throw new Error('the wheel is already spinning');
      flush();
      const asks = p && Array.isArray(p.options);
      const before = S;
      const lost = asks && M.losable(S, lists());
      if (asks) {
        const items = p.options.map(M.clip).filter(Boolean);
        if (items.length < 2 || items.length > M.MOST) throw new Error(`need 2-${M.MOST} options`);
        change(M.fresh(items));
      }
      if (!S.items.length) throw new Error('the wheel is empty');
      const options = [...S.items];
      if (!(await spin({ length: 'short' }))) throw new Error('the spin did not settle');
      if (lost) undoable(T.swapped, before);
      const last = S.won[S.won.length - 1];
      return { winner: last.n, options };
    }, { description: 'Spin the name picker wheel and return the winning name. Optionally replace the names or options (2-500 short strings) first.', parameters: { type: 'object', properties: { options: { type: 'array', items: { type: 'string' } } } }, ai: true });
  }).catch(() => {});

  if (new URLSearchParams(location.search).get('qa') === '1') {
    const facts = () => ({
      items: S.items, hues: S.hues, won: S.won, hit: S.hit, rot: S.rot, name: S.name, list: S.list, kind: S.kind, turning: !!turn, closing: !!closing, presenting, covered, prefs: { ...prefs }, sound: sound.state(),
      size: measure(), letter: drawn.f, short: drawn.short, read: $('dw-read').classList.contains('is-on') ? $('dw-read').textContent : '', state: app.dataset.state, shown: shown && shown.n, plan: turn && { from: turn.plan.from, to: turn.plan.to, ms: turn.plan.ms }
    });
    const check = () => {
      const wrong = [];
      const n = S.items.length;
      const { size, scale } = measure();
      const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 26);
      const pick = (canvas, deg, r) => { const q = canvas.width / 2; const a = (deg - 90) * Math.PI / 180; return [...canvas.getContext('2d').getImageData(Math.floor(q + r * scale * Math.cos(a)), Math.floor(q + r * scale * Math.sin(a)), 1, 1).data]; };
      const clash = (h) => (n <= M.HUES ? new Set(h).size !== n : h.some((c, i) => c === h[(i + 1) % n] || c === h[(i + 2) % n]));
      if (S.hues.length !== n || clash(S.hues)) wrong.push('colours');
      if (box.value !== S.items.join('\n') && !typing && document.activeElement !== box) wrong.push('box');
      if (Number($('dw-n-names').textContent) !== n) wrong.push('count');
      if (busy()) return { ok: !wrong.length, wrong };
      if (S.hit && M.under(S.rot, n) !== S.hit.i) wrong.push('pointer');
      if (S.won.length !== $('dw-won-list').children.length) wrong.push('winners');
      const seen = new DOMMatrix(getComputedStyle(disc).transform);
      const off = M.mod(Math.atan2(seen.b, seen.a) * 180 / Math.PI - S.rot + 180) - 180;
      if (Math.abs(off) > 0.02) wrong.push(`turned ${off}`);
      const R = size / 2 - 1;
      const rim = Math.max(2, R * 0.016) / 2;
      if (n && n <= 250) Art.slices(n).forEach((s, i) => { const c = pick(base, (s.from + s.to) / 2, R - rim); if (!near(c.slice(0, 3), Art.SIDES[S.hues[i]])) wrong.push(`slice ${i} is ${c}`); });
      if (S.hit) { const c = pick(lit, M.mod(-S.rot), R - 4); if (!near(c.slice(0, 3), Art.shade(S.hues[S.hit.i], 1, true)) && n <= 250) wrong.push(`lit ${c}`); }
      return { ok: !wrong.length, wrong: wrong.slice(0, 6) };
    };
    window.__wheel = { facts, check };
  }
})();
