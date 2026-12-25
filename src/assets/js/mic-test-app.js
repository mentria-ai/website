(function () {
  'use strict';

  const M = window.MicModel;
  const V = window.DeviceVerdicts;
  const $ = (id) => document.getElementById(id);
  const TAKE_MS = 5000;
  const LOWEST = -60;
  const FAST_MS = 125;
  const PEAK_HOLD_MS = 1500;
  const PEAK_FALL = 20;
  const COLUMN_MS = 40;
  const RULES_MS = 200;
  const SETTLE_MS = 600;
  const SPEAK_MS = 2000;
  const ASK_MS = 250;
  const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];
  const PROCESSING = [['noiseSuppression', 'p_noise'], ['echoCancellation', 'p_echo'], ['autoGainControl', 'p_volume']];
  const PANELS = { denied: 'denied', none: 'none', unsupported: 'unsupported', insecure: 'insecure', suspended: 'asleep' };

  const audio = window.MentriaAudio.create();
  const buffer = new Float32Array(2048);
  const takes = {};
  const player = new Audio();
  let model = M.create();
  let info = null;
  let chosen = '';
  let works = '';
  let raf = 0;
  let recorder = null;
  let recordedAt = 0;
  let playing = '';
  let muted = false;
  let engine = null;
  let asleep = false;
  let stillAt = 0;
  let shown = null;
  let next = null;
  let nextAt = 0;
  let turn = 0;
  let live = null;

  const shell = window.DeviceTest.create({
    id: 'mic-test',
    again: restart,
    report: () => ({ verdict: shown || V.mic(M.facts(model)), rows: rows() }),
    stop: (why) => { quit(); hush(); if (why === 'left') { audio.close(); dropAll(); shell.show('start'); shell.forget(); shown = null; } }
  });
  const { T, say, word } = shell;
  const recordEl = $('mt-record');
  const callEl = $('mt-call');
  const pickEl = $('mt-pick');
  const deviceEl = $('mt-device');
  const levelEl = $('mt-level');
  const fillEl = $('mt-fill');
  const peakEl = $('mt-peak');
  const waveEl = $('mt-wave');
  const noteEl = $('mt-note');
  const mode = () => (callEl.checked ? 'call' : 'plain');
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const note = (key, vars) => { noteEl.hidden = !key; noteEl.textContent = key ? say(key, vars) : ''; };

  function fresh() {
    model = M.create();
    shown = null;
    next = null;
    live = { fast: 0, at: 0, peak: LOWEST, peakAt: 0, bars: [], barAt: 0, bar: LOWEST, spokenAt: 0, rulesAt: 0 };
  }

  function watching(call) {
    const key = window.AudioContext ? 'AudioContext' : 'webkitAudioContext';
    const Native = window[key];
    if (!Native) return call();
    window[key] = class extends Native {
      constructor(...args) {
        super(...args);
        engine = this;
      }
    };
    try { return call(); } finally { window[key] = Native; }
  }

  async function open(focus) {
    const mine = ++turn;
    const held = document.activeElement;
    quit();
    hush();
    note('');
    cancelAnimationFrame(raf);
    const waiting = setTimeout(() => { if (mine === turn) shell.show('asking'); }, ASK_MS);
    const asked = chosen;
    const name = nameOf(asked);
    let failed = null;
    for (const id of asked ? new Set([asked, works, '']) : ['']) {
      try {
        await watching(() => audio.mic.open({ processing: callEl.checked, deviceId: id || undefined }));
        failed = null;
        chosen = id;
        break;
      } catch (e) {
        failed = e;
        if (mine !== turn || !['busy', 'none'].includes(e.code)) break;
      }
    }
    clearTimeout(waiting);
    if (mine !== turn) return false;
    if (failed) {
      if (failed.code === 'closed') return false;
      shell.awake(false);
      shell.verdict(null);
      shell.stopAt(PANELS[failed.code] || 'busy');
      devices(asked);
      return false;
    }
    const track = audio.mic.stream.getAudioTracks()[0];
    info = { label: track.label, ...audio.mic.settings() };
    muted = track.muted;
    asleep = false;
    stillAt = 0;
    works = info.deviceId || '';
    if (chosen !== asked) note('fell_back', { a: name, b: info.label });
    fresh();
    shell.show('live');
    shell.awake(true);
    controls();
    devices();
    if (focus) recordEl.focus({ preventScroll: true });
    else if (held && held !== document.activeElement && held.isConnected) held.focus({ preventScroll: true });
    raf = requestAnimationFrame(frame);
    return true;
  }

  const nameOf = (id) => (Array.from(deviceEl.options).find((o) => o.value === id) || {}).textContent || '';

  async function devices(want) {
    if (!navigator.mediaDevices.enumerateDevices) return;
    const all = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === 'audioinput' && d.deviceId);
    const own = all.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications');
    const list = own.length ? own : all;
    const now = info && (list.find((d) => d.deviceId === info.deviceId) || list.find((d) => d.groupId && d.groupId === info.groupId));
    pickEl.hidden = list.length < 2;
    deviceEl.replaceChildren(...list.map((d, i) => {
      const o = document.createElement('option');
      o.value = d.deviceId;
      o.textContent = d.label || say('device_n', { n: i + 1 });
      return o;
    }));
    if (want && list.some((d) => d.deviceId === want)) deviceEl.value = want;
    else if (now) deviceEl.value = now.deviceId;
  }

  function controls() {
    const on = !!recorder;
    recordEl.disabled = on;
    callEl.disabled = on;
    deviceEl.disabled = on;
    if (!on) setText(recordEl, T[takes[mode()] ? 'record_again' : 'record']);
    $('mt-muted').hidden = !muted;
    $('mt-asleep').hidden = muted || !asleep;
    $('mt-do').hidden = muted || asleep;
  }

  function frame(now) {
    if (!audio.mic.live) return;
    raf = requestAnimationFrame(frame);
    const sleeps = !!engine && engine.state !== 'running';
    if (sleeps !== asleep) {
      asleep = sleeps;
      controls();
    }
    const still = muted || asleep;
    if (still && !stillAt) {
      stillAt = now;
      rest();
    }
    if (!still && stillAt) {
      M.skip(model, now - stillAt);
      stillAt = 0;
    }
    audio.mic.read(buffer);
    if (!still) {
      M.add(model, buffer, now);
      meter(now);
    }
    if (recorder && recordedAt) setText(recordEl, say('recording', { n: Math.max(1, Math.ceil((TAKE_MS - (now - recordedAt)) / 1000)) }));
    if (now - live.rulesAt >= RULES_MS) {
      live.rulesAt = now;
      if (!still) rules(now);
      shell.rows(rows());
    }
  }

  function bar(db) {
    const share = (v) => (v - LOWEST) / -LOWEST * 100;
    fillEl.style.clipPath = `inset(0px ${(100 - share(db)).toFixed(1)}% 0px 0px)`;
    peakEl.style.transform = `translateX(${share(live.peak).toFixed(1)}%)`;
  }

  function speak(db) {
    levelEl.setAttribute('aria-valuenow', Math.round(db));
    levelEl.setAttribute('aria-valuetext', say('level_now', { db: { db } }));
  }

  function rest() {
    live.fast = 0;
    live.at = 0;
    live.peak = LOWEST;
    bar(LOWEST);
    speak(LOWEST);
  }

  function meter(now) {
    let power = 0, top = 0;
    for (let i = 0; i < buffer.length; i++) {
      power += buffer[i] * buffer[i];
      top = Math.max(top, Math.abs(buffer[i]));
    }
    power /= buffer.length;
    const dt = live.at ? now - live.at : 0;
    live.at = now;
    live.fast += (power - live.fast) * (dt ? 1 - Math.exp(-dt / FAST_MS) : 1);
    const db = live.fast > 0 ? Math.max(LOWEST, Math.min(0, 10 * Math.log10(live.fast))) : LOWEST;
    if (db >= live.peak) {
      live.peak = db;
      live.peakAt = now;
    } else if (now - live.peakAt > PEAK_HOLD_MS) {
      live.peak = Math.max(db, live.peak - PEAK_FALL * dt / 1000);
    }
    bar(db);
    if (now - live.spokenAt >= SPEAK_MS) {
      live.spokenAt = now;
      speak(db);
    }
    live.bar = Math.max(live.bar, top > 0 ? 20 * Math.log10(top) : LOWEST);
    if (now - live.barAt >= COLUMN_MS) {
      live.barAt = now;
      live.bars.push(live.bar);
      live.bar = LOWEST;
      wave();
    }
  }

  function wave() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(waveEl.clientWidth * dpr), h = Math.round(waveEl.clientHeight * dpr);
    if (!w || !h) return;
    if (waveEl.width !== w || waveEl.height !== h) { waveEl.width = w; waveEl.height = h; }
    const step = 5 * dpr;
    const n = Math.ceil(w / step);
    if (live.bars.length > n) live.bars.splice(0, live.bars.length - n);
    const g = waveEl.getContext('2d');
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < live.bars.length; i++) {
      const db = live.bars[live.bars.length - 1 - i];
      const tall = Math.max(2 * dpr, (h - 14 * dpr) * Math.max(0, (db - LOWEST) / -LOWEST));
      g.fillStyle = db > -0.15 ? '#f472b6' : '#6ef3c5';
      g.globalAlpha = db > -45 ? 0.95 : 0.4;
      g.fillRect(w - (i + 1) * step + dpr, (h - tall) / 2, 3 * dpr, tall);
    }
    g.globalAlpha = 1;
  }

  function pleased() {
    if (window.MentriaUI && window.MentriaUI.success) window.MentriaUI.success('mic-test');
  }

  function rules(now) {
    const v = V.mic(M.facts(model));
    const sign = JSON.stringify(v);
    if (shown && sign === JSON.stringify(shown)) { next = null; return; }
    if (shown && (!next || next !== sign)) {
      next = sign;
      nextAt = now;
      return;
    }
    if (shown && now - nextAt < SETTLE_MS) return;
    next = null;
    shown = v;
    shell.verdict(v);
    if (v.tone === 'fine') pleased();
  }

  function rows() {
    const f = M.facts(model);
    const out = [];
    if (V.spoke(f)) {
      out.push([T.r_voice, word({ db: f.voice })]);
      out.push([T.r_quiet, word({ db: f.quiet })]);
      out.push([T.r_clip, say('part', { p: { share: f.clip } })]);
    }
    if (info) {
      const kinds = PROCESSING.filter(([k]) => info[k]).map(([, name]) => T[name]);
      out.push([T.r_mode, kinds.length ? shell.upper(word(kinds)) : say('off')]);
      out.push([T.r_device, info.label]);
      if (info.sampleRate) out.push([T.r_rate, `${new Intl.NumberFormat(shell.lang, { maximumFractionDigits: 1 }).format(info.sampleRate / 1000)}\u00a0kHz`]);
    }
    return out;
  }

  async function record() {
    if (recorder) return;
    if (!audio.mic.live && !(await open(true))) return;
    const own = { kind: mode(), parts: [], rec: null, kept: false };
    try {
      const type = TYPES.find((x) => MediaRecorder.isTypeSupported(x));
      own.rec = new MediaRecorder(audio.mic.stream, type ? { mimeType: type } : {});
    } catch (_) {
      note('record_failed');
      return;
    }
    recorder = own;
    own.rec.addEventListener('dataavailable', (e) => { if (e.data && e.data.size) own.parts.push(e.data); });
    own.rec.addEventListener('stop', () => { if (recorder === own) keep(own); });
    own.rec.addEventListener('error', () => { if (recorder === own) { quit(); note('record_failed'); } });
    own.rec.start();
    recordedAt = performance.now();
    own.timer = setTimeout(() => { if (recorder === own && own.rec.state !== 'inactive') own.rec.stop(); }, TAKE_MS);
    controls();
  }

  function quit() {
    if (!recorder) return;
    const own = recorder;
    recorder = null;
    recordedAt = 0;
    clearTimeout(own.timer);
    if (own.rec.state !== 'inactive') own.rec.stop();
    controls();
  }

  function keep(own) {
    const ms = performance.now() - recordedAt;
    clearTimeout(own.timer);
    recorder = null;
    recordedAt = 0;
    finish();
    if (!own.parts.length) { note('record_failed'); return; }
    drop(own.kind);
    takes[own.kind] = { url: URL.createObjectURL(new Blob(own.parts, { type: own.rec.mimeType })), ms };
    list();
    controls();
    pleased();
    $('mt-list').querySelector(`[data-play="${own.kind}"]`).focus({ preventScroll: true });
  }

  function finish() {
    turn++;
    cancelAnimationFrame(raf);
    audio.mic.close();
    shell.awake(false);
    shown = V.mic(M.facts(model), true);
    shell.verdict(shown);
    shell.rows(rows());
    shell.show('result');
  }

  function drop(kind) {
    if (!takes[kind]) return;
    if (playing === kind) hush();
    URL.revokeObjectURL(takes[kind].url);
    delete takes[kind];
  }

  function dropAll() {
    Object.keys(takes).forEach(drop);
    list();
  }

  function list() {
    $('mt-takes').hidden = !Object.keys(takes).length;
    $('mt-list').replaceChildren(...['plain', 'call'].filter((k) => takes[k]).map((k) => {
      const row = document.createElement('div');
      row.className = 'mt-take';
      const name = document.createElement('span');
      name.id = `mt-take-${k}`;
      name.textContent = T[`take_${k}`];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dt-btn';
      b.dataset.play = k;
      b.id = `mt-play-${k}`;
      b.setAttribute('aria-labelledby', `mt-play-${k} mt-take-${k}`);
      b.textContent = T.play;
      b.addEventListener('click', () => (playing === k ? hush() : play(k)));
      const bar = document.createElement('i');
      bar.setAttribute('aria-hidden', 'true');
      bar.append(document.createElement('b'));
      row.append(name, b, bar);
      return row;
    }));
  }

  const playButton = (k) => $('mt-list').querySelector(`[data-play="${k}"]`);

  function play(k) {
    hush();
    note('');
    if (audio.mic.live) finish();
    playing = k;
    player.src = takes[k].url;
    playButton(k).textContent = T.stop_play;
    player.play().then(() => requestAnimationFrame(progress), () => {
      if (playing !== k) return;
      hush();
      note('play_failed');
    });
  }

  function progress() {
    if (!playing) return;
    const bar = playButton(playing).parentElement.querySelector('i b');
    bar.style.transform = `scaleX(${Math.min(1, player.currentTime * 1000 / takes[playing].ms).toFixed(3)})`;
    requestAnimationFrame(progress);
  }

  function hush() {
    if (!playing) return;
    const b = playButton(playing);
    playing = '';
    player.pause();
    player.removeAttribute('src');
    player.load();
    if (!b) return;
    b.textContent = T.play;
    b.parentElement.querySelector('i b').style.transform = 'scaleX(0)';
  }

  function restart() {
    turn++;
    quit();
    hush();
    cancelAnimationFrame(raf);
    audio.mic.close();
    shell.awake(false);
    dropAll();
    note('');
    callEl.checked = false;
    chosen = '';
    works = '';
    info = null;
    fresh();
    shell.forget();
    shell.show('start');
    $('mt-start').focus({ preventScroll: true });
  }

  function halt(state) {
    turn++;
    quit();
    cancelAnimationFrame(raf);
    shell.awake(false);
    if (!shown || shown.tone === 'open') shell.verdict(null);
    shell.stopAt(state);
  }

  async function broke(reason, was) {
    if (!was) { devices(); return; }
    if (reason === 'hidden') { halt('paused'); return; }
    if (reason === 'system') { halt('paused'); return; }
    const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const still = info && all.some((d) => d.kind === 'audioinput' && (d.deviceId === info.deviceId || (info.groupId && d.groupId === info.groupId)));
    halt(reason === 'mic' || !still ? 'lost' : 'changed');
  }

  $('mt-start').addEventListener('click', () => open(true));
  shell.root.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', () => open(true)));
  $('mt-listen').addEventListener('click', () => open(true));
  $('mt-stop').addEventListener('click', () => {
    quit();
    finish();
    $('mt-listen').focus({ preventScroll: true });
  });
  $('mt-wake').addEventListener('click', () => { audio.unlock({ capture: true }).catch(() => {}); });
  recordEl.addEventListener('click', record);
  deviceEl.addEventListener('change', () => {
    chosen = deviceEl.value;
    if (audio.mic.live || shell.state === 'busy') open(false);
  });
  callEl.addEventListener('change', () => {
    if (audio.mic.live) open(false);
    else controls();
  });
  player.addEventListener('ended', hush);
  audio.on('interrupted', (d) => broke(d.reason, shell.state === 'live' || shell.state === 'asking'));
  audio.on('muted', () => { muted = true; controls(); });
  audio.on('unmuted', () => { muted = false; controls(); });

  fresh();
  controls();
  const media = navigator.mediaDevices;
  const can = media && media.getSupportedConstraints ? media.getSupportedConstraints() : null;
  if (can && !can.noiseSuppression && !can.autoGainControl) $('mt-hint').textContent = T.hint_echo;
  if (!window.isSecureContext) shell.show('insecure');
  else if (!media || !media.getUserMedia || !(window.AudioContext || window.webkitAudioContext)) shell.show('unsupported');
  else shell.show('start');
  if (/[?&]qa=1/.test(location.search)) window.__dt = { shell, audio, takes, get model() { return model; }, get playing() { return playing; } };
})();
