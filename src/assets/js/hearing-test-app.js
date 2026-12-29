(function () {
  'use strict';

  const M = window.HearingModel;
  const T = window.HEARING_I18N;
  const $ = (id) => document.getElementById(id);
  const root = $('ht');
  if (!M || !T || !root) return;

  const KEEP = 'mentria.hearing_result';
  const NEXT_MS = 500;
  const RIGHT_MS = 1100;
  const RIGHT_SELF_MS = 2200;
  const SAY_MS = 300;
  const AWAY_MS = 60000;
  const SMALL_TOP = 16000;
  const LANG = document.documentElement.lang || 'en';
  const DIALOGS = '[aria-modal="true"], .m-modal:not([hidden]), .m-wmenu:not([hidden]), .m-palette:not([hidden]), .hero--peek';

  const screens = { start: $('ht-start'), volume: $('ht-volume'), test: $('ht-test'), result: $('ht-result'), room: $('ht-room') };
  const test = $('ht-test');
  const boxes = Array.from(document.querySelectorAll('.ht__box'));
  const live = $('ht-live');
  const audio = window.MentriaAudio.create({ ceiling: M.TEST_DB });

  const S = {
    screen: 'start', goal: 'test', from: 'start',
    on: null, set: false, why: '', left: 0, warmed: false, tuning: false,
    t: null, q: null, phase: 'idle', heard: false, replayed: false, run: 0, timer: 0,
    got: null, pitch: 0,
    self: false, chosen: false, begun: false
  };

  const plain = new Intl.NumberFormat(LANG);
  const put = (text, values) => text.replace(/\{(\w+)\}/g, (all, k) => (k in values ? values[k] : all));
  const hertz = (hz) => put(T.hz, { n: plain.format(hz) });
  const show = (node, on) => { node.hidden = !on; };
  const off = (node, on) => node.setAttribute('aria-disabled', on ? 'true' : 'false');
  const say = (text) => { live.textContent = ''; if (text) live.textContent = text; };

  function later(ms, fn) {
    const run = ++S.run;
    clearTimeout(S.timer);
    S.timer = setTimeout(() => { if (run === S.run) fn(); }, ms);
  }

  function halt() {
    S.run++;
    clearTimeout(S.timer);
    audio.stop();
  }

  function go(name, { focus = true } = {}) {
    if (S.screen !== name) halt();
    S.screen = name;
    S.tuning = false;
    S.pitch = 0;
    root.dataset.screen = name;
    Object.keys(screens).forEach((k) => show(screens[k], k === name));
    window.mentriaPadCapture = name === 'test';
    if (name !== 'test') setPhase('idle');
    if (name === 'volume') paintVolume();
    if (name === 'room') paintRoom();
    if (!focus) return;
    const title = Array.from(screens[name].querySelectorAll('h2[tabindex]')).find((h) => h.offsetParent);
    if (title) title.focus({ preventScroll: true });
    const top = root.getBoundingClientRect().top;
    if (top < 0) root.scrollIntoView({ block: 'start' });
  }

  function note(node, text) {
    node.textContent = text || '';
    show(node, !!text);
  }

  const trouble = (e) => (e && e.code === 'unsupported' ? T.err_unsupported : T.err_suspended);

  function paintVolume() {
    const on = S.tuning;
    $('ht-tone').setAttribute('aria-pressed', on ? 'true' : 'false');
    $('ht-tone-label').textContent = on ? T.btn_quiet : T.btn_play;
    const heard = !$('ht-vol-ok').disabled;
    [[$('ht-tone'), !heard], [$('ht-vol-ok'), heard]].forEach(([b, first]) => {
      b.classList.toggle('m-btn--primary', first);
      b.classList.toggle('m-btn--ghost', !first);
    });
  }

  const joined = (list) => list.filter(Boolean).join(LANG === 'ja' ? '' : ' ');

  function toVolume(goal, from, { keep = false } = {}) {
    const lost = goal === 'test' && !keep && S.t && S.t.answers.length > 0;
    S.goal = goal;
    S.from = from;
    if (!keep) S.t = null;
    S.set = false;
    $('ht-vol-ok').disabled = true;
    $('ht-vol-1').textContent = goal === 'test' && S.on === 'headphones' ? T.vol_1_headphones : T.vol_1;
    note($('ht-vol-note'), joined([S.why && T[`vol_${S.why}`], lost ? T.vol_over : '']));
    go('volume');
  }

  async function tune() {
    if (S.tuning) {
      S.tuning = false;
      audio.stop();
      paintVolume();
      return;
    }
    const run = ++S.run;
    S.tuning = true;
    try {
      await audio.unlock();
      if (run !== S.run || !S.tuning) return;
      if (!M.pitchesFor(audio.rate).length) {
        S.tuning = false;
        note($('ht-vol-note'), T.err_low);
        paintVolume();
        return;
      }
      audio.play(M.volumeTone(audio.rate), { loop: true });
      note($('ht-vol-note'), '');
      $('ht-vol-ok').disabled = false;
    } catch (e) {
      if (run !== S.run) return;
      S.tuning = false;
      note($('ht-vol-note'), trouble(e));
    }
    paintVolume();
  }

  function volumeSet() {
    if ($('ht-vol-ok').disabled) return;
    S.set = true;
    S.why = '';
    if (S.goal === 'room') go('room');
    else if (S.t) { go('test'); resume(); } else begin();
  }

  function seed() {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0];
  }

  function begin() {
    S.t = M.create({ seed: seed(), pitches: M.pitchesFor(audio.rate), practice: !S.warmed });
    S.q = null;
    go('test', { focus: !S.self });
    ask(NEXT_MS);
  }

  const aim = () => (S.self ? $('ht-begin') : $('ht-progress')).focus({ preventScroll: true });

  function setPhase(phase) {
    S.phase = phase;
    test.dataset.phase = phase;
    const choosing = phase === 'choose';
    boxes.forEach((b) => {
      off(b, !choosing);
      b.classList.remove('is-on');
      if (phase === 'play' || choosing) b.classList.remove('is-picked', 'is-right');
    });
    off($('ht-none'), !choosing);
    off($('ht-again'), !choosing || S.replayed);
    const mine = phase === 'wait' || (phase === 'play' && S.begun);
    show($('ht-acts-begin'), mine);
    show($('ht-acts-ask'), !mine && phase !== 'told-wrong' && phase !== 'paused');
    show($('ht-acts-told'), phase === 'told-wrong');
    show($('ht-acts-paused'), phase === 'paused');
    if (phase === 'told-wrong') test.dataset.phase = 'told';
    const held = document.activeElement;
    if (test.contains(held) && !held.offsetParent && !test.hidden) (S.self && choosing ? boxes[0] : $('ht-progress')).focus({ preventScroll: true });
  }

  function words(text, tip) {
    $('ht-ask').textContent = text;
    $('ht-tip').textContent = tip || '';
  }

  const tip = () => (S.q.practice ? T.practice_hint : T.silent_hint);

  function ask(wait) {
    const q = M.next(S.t);
    if (!q) { finish(); return; }
    S.q = q;
    S.heard = false;
    S.replayed = false;
    $('ht-progress').textContent = q.practice
      ? put(T.practice_of, { n: q.n, total: M.PRACTICE })
      : put(T.question_of, { n: q.n, total: M.about(q.n) });
    $('ht-progress').setAttribute('aria-label', number());
    boxes.forEach((b) => b.classList.remove('is-picked', 'is-right'));
    S.begun = false;
    if (S.self) { hold(); return; }
    setPhase('ready');
    words(T.listen, tip());
    say('');
    later(wait, listen);
  }

  const number = () => put(S.q.practice ? T.practice_n : T.question_n, { n: S.q.n });

  function hold() {
    setPhase('wait');
    words(T.ready, tip());
    say('');
    aim();
  }

  function start() {
    if (S.phase !== 'wait') return;
    S.begun = true;
    listen();
  }

  async function listen() {
    const run = ++S.run;
    setPhase('play');
    words(T.listen, tip());
    say('');
    try {
      await audio.unlock();
      if (run !== S.run) return;
      const sound = audio.play(M.question({ rate: audio.rate, hz: S.q.hz, slot: S.q.slot }));
      S.heard = true;
      light(sound, run);
      const whole = await sound.ended;
      if (run === S.run && whole) choose();
    } catch (e) {
      if (run === S.run) pause(trouble(e));
    }
  }

  function light(sound, run) {
    const at = M.starts();
    let now = -1;
    const frame = () => {
      if (run !== S.run || S.phase !== 'play') return;
      const ms = sound.elapsed();
      const k = at.findIndex((t) => ms >= t && ms < t + M.BOX_MS);
      if (k !== now) {
        boxes.forEach((b, i) => b.classList.toggle('is-on', i === k));
        now = k;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function choose() {
    setPhase('choose');
    words(T.ask, tip());
    later(SAY_MS, () => say(S.self ? T.ask : joined([number() + (LANG === 'ja' ? '。' : '.'), T.ask])));
  }

  function pick(k) {
    if (S.phase !== 'choose') return;
    audio.unlock().catch(() => {});
    const q = S.q;
    const right = k === q.slot;
    const inside = test.contains(document.activeElement);
    say('');
    S.t = M.answer(S.t, k);
    setPhase(q.practice && !right ? 'told-wrong' : 'told');
    if (k >= 0) boxes[k].classList.add('is-picked');
    if (!q.practice) {
      S.warmed = true;
      ask(NEXT_MS);
      if (inside && S.screen === 'test') aim();
      if ((S.phase === 'ready' || S.phase === 'wait') && k >= 0) boxes[k].classList.add('is-picked');
      return;
    }
    boxes[q.slot].classList.add('is-right');
    const told = put(right ? T.right : T.wrong, { n: q.slot + 1 });
    words(told, right ? '' : T.wrong_hint);
    say(told);
    if (inside) $('ht-progress').focus({ preventScroll: true });
    if (right) later(S.self ? RIGHT_SELF_MS : RIGHT_MS, () => ask(NEXT_MS));
    else $('ht-next').focus({ preventScroll: true });
  }

  function replay() {
    if (S.phase !== 'choose' || S.replayed) return;
    S.replayed = true;
    S.begun = false;
    listen();
  }

  function pause(text) {
    halt();
    boxes.forEach((b) => b.classList.remove('is-picked', 'is-right'));
    setPhase('paused');
    words(text, T.plug_hint);
    say(text);
    $('ht-resume').focus({ preventScroll: true });
  }

  function resume() {
    const q = M.next(S.t);
    if (!q || q.n !== S.q.n || q.practice !== S.q.practice) { ask(0); return; }
    if (S.heard && S.replayed) {
      S.t = M.redraw(S.t);
      ask(0);
      return;
    }
    S.replayed = S.heard;
    S.begun = false;
    if (S.self) hold(); else listen();
  }

  function finish() {
    const r = M.result(S.t);
    S.t = null;
    S.got = { hz: r.hz, top: r.top, cut: r.cut, on: S.on };
    keep();
    paintResult(true);
    go('result');
    if (r.hz) {
      grow();
      if (window.MentriaUI && MentriaUI.success) MentriaUI.success('hearing-test');
      window.MentriaUI.goodMoment('hearing-test');
    }
  }

  function keep() {
    try {
      if (S.got && S.got.hz) sessionStorage.setItem(KEEP, JSON.stringify(S.got));
      else sessionStorage.removeItem(KEEP);
    } catch (_) {}
  }

  function recall() {
    let r = null;
    try { r = JSON.parse(sessionStorage.getItem(KEEP) || 'null'); } catch (_) {}
    if (!r || !M.group(r.hz) || typeof r.hz !== 'number') return null;
    return { hz: r.hz, top: r.top === true, cut: r.cut === true, on: r.on === 'headphones' || r.on === 'speaker' ? r.on : null };
  }

  const place = (hz) => {
    const low = M.PITCHES[0];
    const high = M.PITCHES[M.PITCHES.length - 1];
    return 0.03 + 0.97 * (hz - low) / (high - low);
  };

  function paintResult(fresh) {
    const r = S.got;
    show($('ht-got'), !!r.hz);
    show($('ht-nothing'), !r.hz);
    show($('ht-share'), !!r.hz);
    $('ht-shared').textContent = '';
    if (!r.hz) return;
    const low = hertz(M.PITCHES[0]);
    const high = hertz(M.PITCHES[M.PITCHES.length - 1]);
    $('ht-hz').textContent = hertz(r.hz);
    $('ht-low').textContent = low;
    $('ht-high').textContent = high;
    $('ht-bar').setAttribute('aria-label', put(T.bar_aria, { hz: hertz(r.hz), low, high }));
    $('ht-bar').style.setProperty('--at', fresh ? 0 : place(r.hz));
    $('ht-age').textContent = T[`age_${M.group(r.hz)}`];
    const small = !r.top && !r.cut && (r.on === 'speaker' || (!r.on && r.hz <= SMALL_TOP));
    note($('ht-speaker'), small ? T.small_speaker : '');
    $('ht-extra').textContent = joined([
      r.on ? T[`used_${r.on}`] : '',
      r.cut ? T.top_cut : r.top ? T.top_all : '',
      T.compare
    ]);
  }

  function grow() {
    const bar = $('ht-bar');
    void bar.offsetWidth;
    bar.style.setProperty('--at', place(S.got.hz));
  }

  function wave(hz) {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const c = canvas.getContext('2d');
    const left = 72;
    const width = 936;
    const mid = 330;
    const limit = place(hz);
    const ease = (x) => Math.sin(Math.min(1, Math.max(0, x)) * Math.PI / 2) ** 2;
    const at = (x) => mid - 165 * Math.sin(2 * Math.PI * (2.2 * x + 13 * x * x * x)) * ease(x * 5) * ease((1 - x) * 9);
    const line = (from, to, colour) => {
      c.beginPath();
      for (let i = 0; i <= 2400; i++) {
        const x = from + (to - from) * i / 2400;
        c.lineTo(left + x * width, at(x));
      }
      c.strokeStyle = colour;
      c.stroke();
    };
    c.fillStyle = '#0a0a12';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.lineWidth = 7;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (limit < 1) line(limit, 1, '#33333f');
    line(0, limit, '#6ef3c5');
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(left + limit * width, at(limit), 15, 0, 2 * Math.PI);
    c.fill();
    c.font = "500 28px 'JetBrains Mono', 'Courier New', monospace";
    c.fillStyle = '#9a9aa8';
    c.fillText(hertz(M.PITCHES[0]), left, 590);
    c.textAlign = 'right';
    c.fillText(hertz(M.PITCHES[M.PITCHES.length - 1]), left + width, 590);
    return canvas.toDataURL('image/png');
  }

  async function share() {
    const button = $('ht-share');
    if (button.disabled || !S.got || !S.got.hz || !window.MentriaShareCard) return;
    const hz = hertz(S.got.hz);
    const age = $('ht-age-on').checked ? T[`age_${M.group(S.got.hz)}`] : '';
    button.disabled = true;
    $('ht-shared').textContent = '';
    try {
      const blob = await window.MentriaShareCard.render({
        imageUrl: wave(S.got.hz),
        caption: put(T.card_caption, { hz }) + (age ? (LANG === 'ja' ? '。' : '. ') + age : ''),
        subtitle: T.card_subtitle,
        tag: T.card_tag
      });
      const file = new File([blob], 'hearing-test.png', { type: 'image/png' });
      const sheet = !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] }));
      const link = location.origin + location.pathname;
      const done = window.MentriaShareCard.share(blob, 'hearing-test.png', { title: document.title, text: `${put(T.share_text, { hz })} ${link}` });
      if (!sheet) {
        await done;
        $('ht-shared').textContent = T.share_saved;
      }
    } catch (_) {
      $('ht-shared').textContent = T.share_error;
    } finally {
      button.disabled = false;
    }
  }

  const pitches = M.PITCHES.map((hz) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ht__pitch';
    b.dataset.hz = hz;
    b.textContent = hertz(hz);
    b.addEventListener('click', () => ring(hz));
    $('ht-pitches').append(b);
    return b;
  });

  function paintRoom() {
    const can = audio.rate ? M.pitchesFor(audio.rate) : M.PITCHES;
    pitches.forEach((b) => {
      const hz = Number(b.dataset.hz);
      const on = hz === S.pitch;
      b.disabled = !can.includes(hz);
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    show($('ht-room-cut'), can.length < M.PITCHES.length);
  }

  async function ring(hz) {
    if (!S.set) { toVolume('room', S.from); return; }
    const same = S.pitch === hz;
    halt();
    S.pitch = 0;
    paintRoom();
    if (same) return;
    const run = S.run;
    try {
      await audio.unlock();
      if (run !== S.run) return;
      const sound = audio.play(M.roomTone(audio.rate, hz));
      note($('ht-room-note'), '');
      S.pitch = hz;
      paintRoom();
      say(put(T.room_playing, { hz: hertz(hz) }));
      await sound.ended;
      if (run !== S.run) return;
      S.pitch = 0;
      paintRoom();
      say('');
    } catch (e) {
      if (run === S.run) note($('ht-room-note'), trouble(e));
    }
  }

  function toRoom(from) {
    S.from = from;
    if (S.set) go('room');
    else toVolume('room', from);
  }

  function back() {
    if (S.from === 'result' && S.got) { paintResult(false); go('result'); } else go('start');
  }

  const onward = (fn) => { if (S.set) fn(); else toVolume('test', 'start', { keep: true }); };

  function leaving() {
    if (!S.left) S.left = Date.now();
  }

  function returned() {
    const long = S.left && Date.now() - S.left > AWAY_MS;
    S.left = 0;
    if (!long) return;
    if (S.set) S.why = 'away';
    S.set = false;
    if (S.screen === 'volume') {
      $('ht-vol-ok').disabled = true;
      paintVolume();
    }
  }

  function cut({ reason }) {
    if (reason === 'output' || reason === 'system') {
      const had = S.set || S.screen === 'volume' || S.screen === 'test';
      S.set = false;
      if (!had) return;
      S.why = reason === 'output' ? 'changed' : 'system';
      if (S.screen === 'test') toVolume('test', 'start');
      else if (S.screen === 'room') toVolume('room', S.from);
      else if (S.screen === 'volume') toVolume(S.goal, S.from);
      return;
    }
    if (S.screen === 'volume') { S.run++; S.tuning = false; paintVolume(); }
    if (S.screen === 'room') { S.run++; S.pitch = 0; paintRoom(); say(''); }
    if (S.screen === 'test' && S.phase !== 'paused' && S.phase !== 'told-wrong') pause(T.paused_hidden);
  }

  const seen = (n) => (typeof n.checkVisibility === 'function'
    ? n.checkVisibility({ visibilityProperty: true })
    : n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden');

  function covered() {
    for (const rule of [':popover-open', 'dialog:modal']) {
      try { if (document.querySelector(rule)) return true; } catch (_) {}
    }
    return Array.from(document.querySelectorAll(DIALOGS)).some(seen);
  }

  function hush() {
    if (S.screen === 'volume' && S.tuning) tune();
    else if (S.screen === 'room' && S.pitch) ring(S.pitch);
    else if (S.screen === 'test' && (S.phase === 'play' || S.phase === 'ready')) pause(T.paused);
    else return false;
    return true;
  }

  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || covered()) return;
    if (e.key === 'Escape') {
      if (hush()) e.preventDefault();
      return;
    }
    if (S.screen !== 'test' || e.repeat) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    const k = ['1', '2', '3'].indexOf(e.key);
    if (k >= 0) pick(k);
    else if (e.key === '0') pick(-1);
    else if (e.key.toLowerCase() === 'r') replay();
    else return;
    e.preventDefault();
  }

  function onStick(e) {
    if (S.screen !== 'test' || covered()) return;
    const k = ['left', 'up', 'right'].indexOf(e.detail && e.detail.direction);
    if (k >= 0) pick(k);
  }

  function onPad(e) {
    if (S.screen !== 'test' || !e.detail || !e.detail.pressed || covered()) return;
    const name = e.detail.name;
    if (name === 'a' && S.phase === 'wait') { audio.unlock().catch(() => {}); start(); return; }
    if (name === 'b') pick(-1);
    else if (name === 'x') replay();
    else if (name === 'start' && S.phase !== 'paused') { if (!hush()) pause(T.paused); }
    else if (name === 'a' || name === 'start') {
      if (S.phase === 'paused') onward(resume);
      else if (S.phase === 'told-wrong') onward(() => ask(NEXT_MS));
    }
  }

  const click = (id, fn) => $(id).addEventListener('click', fn);
  click('ht-go-volume', () => toVolume('test', 'start'));
  click('ht-go-room', () => toRoom('start'));
  click('ht-tone', tune);
  click('ht-vol-ok', volumeSet);
  click('ht-vol-back', back);
  boxes.forEach((b, k) => {
    b.setAttribute('aria-label', put(T.box, { n: k + 1 }));
    b.addEventListener('click', () => pick(k));
  });
  click('ht-none', () => pick(-1));
  click('ht-begin', start);
  click('ht-again', replay);
  click('ht-stop', () => { if (S.phase !== 'paused') pause(T.paused); });
  click('ht-next', () => onward(() => ask(NEXT_MS)));
  click('ht-revolume', () => toVolume('test', 'start'));
  click('ht-resume', () => { audio.unlock().catch(() => {}); onward(resume); });
  click('ht-pause-volume', () => toVolume('test', 'start'));
  click('ht-over', () => { S.t = null; go('start'); });
  click('ht-share', share);
  click('ht-retry', () => { if (S.set) begin(); else toVolume('test', 'result'); });
  click('ht-res-room', () => toRoom('result'));
  click('ht-room-back', back);
  document.querySelectorAll('input[name="ht-on"]').forEach((i) => {
    if (i.checked) S.on = i.value;
    i.addEventListener('change', () => { S.on = i.value; });
  });
  const pace = $('ht-self');
  pace.addEventListener('change', () => { S.chosen = true; S.self = pace.checked; });
  function byKeys(on) {
    root.toggleAttribute('data-keys', on);
    if (S.chosen || S.screen === 'test') return;
    S.self = on;
    pace.checked = on;
  }
  window.addEventListener('keydown', (e) => { if (e.isTrusted && ['Tab', 'Enter', ' '].includes(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) byKeys(true); }, true);
  window.addEventListener('pointerdown', (e) => { if (e.isTrusted) byKeys(false); }, true);
  window.addEventListener('keydown', onKey);
  window.addEventListener('mentria:gamepad:direction', onStick);
  window.addEventListener('mentria:gamepad:button', onPad);
  audio.on('interrupted', cut);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leaving(); else returned(); });
  window.addEventListener('pagehide', leaving);
  window.addEventListener('pageshow', returned);

  S.got = recall();
  if (S.got) { paintResult(false); go('result', { focus: false }); } else go('start', { focus: false });

  const trying = ['beta.mentria.ai', 'localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (trying && new URLSearchParams(location.search).has('qa')) window.__hearing = { S, audio, question: () => S.q && { hz: S.q.hz, slot: S.q.slot, practice: S.q.practice, n: S.q.n } };
})();
