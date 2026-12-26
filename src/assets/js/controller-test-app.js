(function () {
  'use strict';

  const M = window.ControllerModel;
  const V = window.DeviceVerdicts;
  const $ = (id) => document.getElementById(id);
  const TRAIL_MS = 600;
  const SETTLE_MS = 800;
  const POLL_MS = 300;
  const RULES_MS = 120;
  const LONG_MS = 4000;
  const GONE_MOST = 12;
  const GONE_AFTER = 4;
  const SHOWN = 0.7;
  const BROKEN_MOST = 4;
  const KEEP = 'mentria.controller_test';
  const pads = [];
  let current = null;
  let raf = 0;
  let lastRules = 0;
  let step = '';
  let waiting = 0;

  const shell = window.DeviceTest.create({
    id: 'controller-test',
    again,
    report: () => ({ verdict: V.facts(V.controller(current.s, current.felt)), rows: rows(current) }),
    stop: () => { for (const p of pads) { p.s.run = null; still(p); } keep(); }
  });
  const { T, say, word } = shell;
  const known = $('ct-known');
  const unknown = $('ct-unknown');
  const doEl = $('ct-do');
  const countEl = $('ct-count');
  const listEl = $('ct-list');
  const lastEl = $('ct-last');
  const measureEl = $('ct-measure');
  const feltEl = $('ct-felt');
  const goneEl = $('ct-gone');
  const noteEl = $('ct-vibnote');
  const art = Array.from(document.querySelectorAll('#ct-pad .ct-b')).map((el) => ({ i: Number(el.dataset.b), el, fill: el.querySelector('.ct-fill'), text: el.querySelector('text') }));
  const caps = Array.from(document.querySelectorAll('#ct-pad .ct-stick')).map((el) => ({ id: el.dataset.s, el, cap: el.querySelector('.ct-b') }));
  const plots = Array.from(document.querySelectorAll('.ct-one')).map((el) => ({ id: el.dataset.stick, el, canvas: el.querySelector('canvas'), x: el.querySelector('[data-x]'), y: el.querySelector('[data-y]'), rest: el.querySelector('[data-rest]'), error: el.querySelector('[data-error]'), trail: [], drawn: '' }));
  const ink = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const MINT = ink('--accent') || '#6ef3c5';
  const TONES = { fine: MINT, look: ink('--syn-amber') || '#fbbf24', bad: ink('--syn-pink') || '#f472b6' };

  const nameOf = (p, i) => word({ part: p.s.standard ? 'button' : 'plain', i });
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

  function found() {
    if (window.MentriaGamepad) return window.MentriaGamepad.getPads();
    return Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter((p) => p && p.connected);
  }

  function add(pad) {
    const back = pads.find((p) => !p.live && p.pad.id === pad.id && p.pad.buttons.length === pad.buttons.length);
    if (back) {
      back.live = true;
      back.ask = true;
      back.free = false;
      back.pad = pad;
      return back;
    }
    const p = { n: pads.length ? Math.max(...pads.map((x) => x.n)) + 1 : 1, pad, live: true, ask: false, free: false, s: M.create(pad), motors: [], felt: {}, asked: '', note: '', verdict: null, sign: '', full: '', fullAt: 0 };
    pads.push(p);
    return p;
  }

  function keep() {
    const list = pads.filter((p) => M.begun(p.s)).map((p) => ({ n: p.n, id: p.pad.id, felt: p.felt, s: M.pack(p.s) }));
    try {
      if (list.length) sessionStorage.setItem(KEEP, JSON.stringify(list));
      else sessionStorage.removeItem(KEEP);
    } catch (_) { return; }
  }

  function recall() {
    let list = null;
    try { list = JSON.parse(sessionStorage.getItem(KEEP) || 'null'); } catch (_) { return; }
    if (!Array.isArray(list)) return;
    for (const d of list) {
      const s = d && typeof d.id === 'string' ? M.unpack(d.s) : null;
      if (!s) continue;
      const pad = { id: d.id, index: -1, mapping: s.standard ? 'standard' : '', connected: false, buttons: new Array(s.count).fill(null), axes: s.axes.map(() => 0) };
      pads.push({ n: pads.length + 1, pad, live: false, ask: false, free: false, s, motors: [], felt: d.felt || {}, asked: '', note: '', verdict: null, sign: '', full: '', fullAt: 0 });
    }
    current = pads[0] || null;
  }

  function reply(p) {
    const on = (i) => !!(p.pad.buttons[i] && p.pad.buttons[i].pressed);
    if (!p.free) { p.free = !Array.from(p.pad.buttons).some((b) => b && b.pressed); return; }
    if (p.pad.mapping !== 'standard') return;
    if (on(0) || on(9)) answer(true);
    else if (on(1)) answer(false);
  }

  function sync(list, now) {
    let changed = false;
    for (const p of pads) {
      if (!p.live) continue;
      const at = list.find((pad) => pad.index === p.pad.index && pad.id === p.pad.id);
      if (at) { p.pad = at; continue; }
      p.live = false;
      p.s.run = null;
      p.s.down.fill(false);
      p.s.value.fill(0);
      changed = true;
    }
    for (const pad of list) {
      if (pads.some((p) => p.live && p.pad.index === pad.index)) continue;
      const p = add(pad);
      if (!current || !current.live) current = p;
      changed = true;
    }
    for (const p of pads) {
      if (!p.live) continue;
      if (p.ask) { if (p === current && !changed) reply(p); continue; }
      const r = M.read(p.s, p.pad, now);
      if (r.changes.length) pressed(p, r.changes);
      if (r.rested) lastRules = 0;
    }
    if (changed) place();
  }

  function pressed(p, changes) {
    if (p !== current) {
      const tab = tabOf(p);
      if (tab) tab.classList.toggle('is-busy', p.s.down.some(Boolean));
      return;
    }
    lastRules = 0;
    for (const c of changes) {
      line(p, c.i);
      if (c.down) lastEl.textContent = say('said', { name: nameOf(p, c.i), state: T.pressed });
    }
  }

  function line(p, i) {
    const li = listEl.children[i];
    if (li) setText(li, say('said', { name: nameOf(p, i), state: p.s.down[i] ? T.pressed : (p.s.seen[i] ? T.seen : T.unseen) }));
  }

  const tabOf = (p) => $('ct-tabs').querySelector(`[data-pad="${p.n}"]`);

  function place() {
    shell.show(!current ? 'start' : (!current.live ? 'lost' : (current.ask ? 'same' : 'live')));
    shell.awake(!!(current && current.live));
    const box = $('ct-tabs');
    box.hidden = pads.length < 2;
    if (!box.hidden) {
      const had = box.contains(document.activeElement) ? document.activeElement.dataset.pad : '';
      box.replaceChildren(...pads.map((p) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `ct-tab${p.live ? '' : ' is-lost'}`;
        b.dataset.pad = p.n;
        b.setAttribute('aria-pressed', String(p === current));
        b.textContent = say(p.live ? 'tab' : 'tab_lost', { n: p.n });
        b.addEventListener('click', () => { current = p; place(); });
        return b;
      }));
      if (had) box.querySelector(`[data-pad="${had}"]`)?.focus();
    }
    if (current && current.live && current.ask) $('ct-samepad').hidden = current.pad.mapping !== 'standard';
    if (!current || (current.live && current.ask)) { shell.forget(); return; }
    const s = current.s;
    known.hidden = !s.standard;
    unknown.hidden = s.standard;
    for (const q of plots) {
      q.trail = [];
      q.drawn = '';
    }
    if (!s.standard) grid(s);
    listEl.replaceChildren(...s.seen.map(() => document.createElement('li')));
    s.seen.forEach((_, i) => line(current, i));
    current.sign = '';
    measureEl.hidden = !s.axes.length;
    motors();
    step = '';
    render(performance.now(), true);
  }

  function grid(s) {
    $('ct-keys').replaceChildren(...s.seen.map((_, i) => {
      const el = document.createElement('span');
      el.className = 'ct-key';
      el.textContent = i;
      return el;
    }));
    $('ct-axes').replaceChildren(...s.axes.map((_, i) => {
      const el = document.createElement('div');
      el.className = 'ct-axis';
      const name = document.createElement('span');
      name.textContent = say('axis_n', { n: i });
      const bar = document.createElement('i');
      bar.setAttribute('aria-hidden', 'true');
      bar.append(document.createElement('b'));
      el.append(name, bar, document.createElement('span'));
      return el;
    }));
  }

  function parts(s) {
    const here = M.present(s);
    for (const a of art) a.el.classList.toggle('is-absent', a.i >= s.count || s.gone.buttons.has(a.i));
    for (const c of caps) c.el.classList.toggle('is-absent', !here.some((k) => k.id === c.id));
    for (const q of plots) q.el.classList.toggle('is-absent', !here.some((k) => k.id === q.id));
  }

  function paint(now) {
    const s = current.s;
    parts(s);
    const stuck = s.rest && !s.rest.moved ? s.rest.held : [];
    if (s.standard) {
      for (const a of art) {
        if (a.i >= s.count) continue;
        a.el.classList.toggle('is-down', s.down[a.i]);
        a.el.classList.toggle('is-seen', s.seen[a.i]);
        a.el.classList.toggle('is-broken', s.broken.buttons.has(a.i));
        a.el.classList.toggle('is-stuck', stuck.includes(a.i) && s.down[a.i]);
        if (a.fill) {
          const text = word({ percent: Math.round(s.value[a.i] * 100) });
          if (a.text.textContent !== text) {
            a.text.textContent = text;
            a.fill.style.transform = `scaleY(${s.value[a.i].toFixed(3)})`;
          }
        }
      }
      for (const c of caps) {
        const k = s.sticks.find((x) => x.id === c.id);
        c.el.classList.toggle('is-broken', s.broken.sticks.has(c.id));
        if (k) c.cap.setAttribute('transform', `translate(${(k.x * 7).toFixed(2)} ${(k.y * 7).toFixed(2)})`);
      }
      for (const q of plots) plot(q, s.sticks.find((k) => k.id === q.id), s, now);
      return;
    }
    const keys = $('ct-keys').children;
    s.down.forEach((on, i) => {
      keys[i].classList.toggle('is-down', on);
      keys[i].classList.toggle('is-seen', s.seen[i]);
      keys[i].classList.toggle('is-broken', s.broken.buttons.has(i));
      keys[i].classList.toggle('is-stuck', stuck.includes(i) && on);
    });
    const bars = $('ct-axes').children;
    s.axes.forEach((a, i) => {
      const v = Math.max(-1, Math.min(1, a.v));
      bars[i].querySelector('b').style.transform = `scaleX(${v.toFixed(3)})`;
      setText(bars[i].lastElementChild, shell.fixed(a.v));
    });
  }

  function plot(q, k, s, now) {
    if (!k) return;
    setText(q.x, `x ${shell.fixed(k.x)}`);
    setText(q.y, `y ${shell.fixed(k.y)}`);
    const rest = s.rest && !s.rest.moved ? s.rest.sticks.find((x) => x.id === k.id) : null;
    const e = M.edge(k);
    setText(q.rest, rest ? word({ percent: Math.round(rest.d * 100) }) : '–');
    setText(q.error, e.done ? word({ share: e.error }) : '–');
    const last = q.trail[q.trail.length - 1];
    if (!shell.calm.matches && (!last || last.x !== k.x || last.y !== k.y)) q.trail.push({ x: k.x, y: k.y, at: now });
    while (q.trail.length && now - q.trail[0].at > TRAIL_MS) q.trail.shift();
    const size = Math.round(q.canvas.clientWidth * Math.min(3, devicePixelRatio || 1));
    const sign = `${size} ${k.x} ${k.y} ${e.filled} ${e.error} ${q.trail.length > 1 ? now : 0} ${rest ? rest.d : ''}`;
    if (!size || sign === q.drawn) return;
    q.drawn = sign;
    if (q.canvas.width !== size) { q.canvas.width = size; q.canvas.height = size; }
    const g = q.canvas.getContext('2d');
    const u = size / 132;
    const c = size / 2;
    const r = c * SHOWN;
    g.clearRect(0, 0, size, size);
    g.lineWidth = u;
    g.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    g.beginPath();
    g.moveTo(c - r, c); g.lineTo(c + r, c); g.moveTo(c, c - r); g.lineTo(c, c + r);
    g.stroke();
    g.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    g.beginPath();
    g.arc(c, c, r, 0, Math.PI * 2);
    g.stroke();
    if (e.filled) {
      g.beginPath();
      let open = false;
      for (let i = 0; i <= M.BINS; i++) {
        const v = k.edge[i % M.BINS];
        if (v < M.OUT) { open = false; continue; }
        const a = i * Math.PI * 2 / M.BINS;
        const x = c + Math.cos(a) * v * r, y = c + Math.sin(a) * v * r;
        if (open) g.lineTo(x, y); else g.moveTo(x, y);
        open = true;
      }
      if (e.done) { g.fillStyle = 'rgba(110, 243, 197, 0.08)'; g.fill(); }
      g.strokeStyle = MINT;
      g.lineWidth = 1.8 * u;
      g.lineJoin = 'round';
      g.stroke();
    }
    g.lineWidth = 2.2 * u;
    g.lineCap = 'round';
    g.strokeStyle = MINT;
    for (let i = 1; i < q.trail.length; i++) {
      const a = q.trail[i - 1], b = q.trail[i];
      g.globalAlpha = 0.5 * (1 - (now - b.at) / TRAIL_MS);
      g.beginPath();
      g.moveTo(c + a.x * r, c + a.y * r);
      g.lineTo(c + b.x * r, c + b.y * r);
      g.stroke();
    }
    g.globalAlpha = 1;
    const p = rest ? Math.round(rest.d * 100) : 0;
    g.fillStyle = rest ? TONES[p > V.DRIFT.high ? 'bad' : (p >= V.DRIFT.some ? 'look' : 'fine')] : MINT;
    g.beginPath();
    g.arc(c + k.x * r, c + k.y * r, 4.5 * u, 0, Math.PI * 2);
    g.fill();
  }

  function guide(p) {
    const s = p.s;
    if (!p.live) return ['do_lost'];
    if (s.run) return ['do_hold'];
    const todo = M.left(s);
    const rest = todo.rest && !(s.rest && s.rest.moved);
    if (s.standard) {
      if (rest && s.sticks.length && !todo.sticks.length) return ['do_let_go'];
      const rolling = todo.sticks.length && s.sticks.some((k) => k.moved);
      if (todo.buttons.length && !rolling) return ['do_buttons', { n: todo.buttons.length }];
      if (todo.sticks.length) return [todo.sticks.length === 2 ? 'do_edges' : `do_${todo.sticks[0]}`];
      if (todo.triggers.length) return ['do_trigger', { name: { part: 'button', i: todo.triggers[0] } }];
      return ['do_done'];
    }
    if (rest && s.axes.filter((a) => a.lo <= -M.OUT && a.hi >= M.OUT).length >= 2) return ['do_let_go'];
    if (todo.buttons.length) return ['do_buttons', { n: todo.buttons.length }];
    return [rest || todo.axes.length ? 'do_axes' : 'do_done'];
  }

  function rules(now) {
    const p = current;
    const v = V.controller(p.s, p.felt);
    const sign = v.tone + v.lines.map((l) => l[0]).join();
    const full = JSON.stringify(v.lines);
    if (full !== p.full) { p.full = full; p.fullAt = now; }
    if (sign !== p.sign || now - p.fullAt >= SETTLE_MS) {
      p.sign = sign;
      p.verdict = v;
      shell.verdict(v);
      if (v.tone === 'fine' && window.MentriaUI && window.MentriaUI.success) window.MentriaUI.success('controller-test');
    }
    shell.rows(rows(p));
    let [key, vars] = guide(p);
    if (key === 'do_done' && v.lines.some((l) => l[0] === 'be_sure')) key = 'do_sure';
    else if (key === 'do_done' && p.motors.length && !Object.keys(p.felt).length) key = 'do_vib';
    if (key === 'do_let_go' && waiting && now - waiting > LONG_MS) key = 'do_settle';
    const text = say(key, vars);
    setText(doEl, text);
    if (key !== step) {
      if (step) lastEl.textContent = text;
      step = key;
    }
    if (key !== 'do_let_go' && key !== 'do_settle') waiting = 0;
    else if (!waiting) waiting = now;
    const none = M.missing(p.s);
    const names = none.buttons.map((i) => ({ part: p.s.standard ? 'button' : 'plain', i })).concat(none.sticks.map((id) => ({ part: `${id}_stick` })), none.axes.map((i) => ({ part: 'axis', i })));
    goneEl.hidden = !names.length || names.length > GONE_MOST || p.s.seen.filter(Boolean).length < GONE_AFTER;
    if (!goneEl.hidden) setText(goneEl.firstElementChild, say('not_seen', { list: names }));
    $('ct-fail').hidden = names.length > BROKEN_MOST;
    measureEl.disabled = !!p.s.run;
    setText(measureEl, p.s.rest ? T.measure_again : T.measure);
  }

  function rows(p) {
    const s = p.s;
    const out = [];
    const missing = [];
    const all = M.need(s);
    for (const i of M.left(s).buttons) missing.push(nameOf(p, i));
    const bad = M.failed(s);
    const n = all - missing.length - bad.buttons.length;
    const some = missing.length && missing.length <= 6;
    if (all) out.push([T.r_buttons, say(some ? 'v_missing' : 'v_buttons', { n, all, list: missing })]);
    const gone = [...s.gone.buttons].map((i) => nameOf(p, i)).concat([...s.gone.sticks].map((id) => T[`${id}_stick`]), [...s.gone.axes].map((i) => word({ part: 'axis', i })));
    if (gone.length) out.push([T.r_gone, shell.upper(word(gone))]);
    const dead = bad.buttons.map((i) => nameOf(p, i)).concat(bad.sticks.map((id) => T[`${id}_stick`]), bad.axes.map((i) => word({ part: 'axis', i })));
    if (dead.length) out.push([T.r_broken, shell.upper(word(dead))]);
    const rest = s.rest && !s.rest.moved ? s.rest : null;
    if (s.standard) {
      for (const k of M.present(s)) {
        const r = rest && rest.sticks.find((x) => x.id === k.id);
        if (r) out.push([T[`r_rest_${k.id}`], say('v_rest', { p: { percent: Math.round(r.d * 100) }, x: shell.fixed(r.x), y: shell.fixed(r.y), s: { percent: Math.round(r.shake * 100) } })]);
        const e = M.edge(k);
        if (e.done) out.push([T[`r_edge_${k.id}`], say('v_edge', { lo: { percent: Math.round(e.lo * 100) }, hi: { percent: Math.round(e.hi * 100) }, e: { share: e.error } })]);
        if (r && r.far === 0 && M.hidden(k)) out.push([T[`r_hidden_${k.id}`], say('v_hidden', { p: { percent: Math.round(M.hidden(k) * 100) } })]);
      }
      const zone = rest ? Math.max(0, ...rest.sticks.filter((r) => Math.round(r.d * 100) >= V.DRIFT.some).map(V.deadZone)) : 0;
      if (zone) out.push([T.r_zone, word({ percent: zone })]);
      const pulls = M.TRIGGERS.filter((i) => i < s.count && s.seen[i]);
      if (pulls.length === 2) out.push([T.r_triggers, say('v_triggers', { a: { percent: Math.round(s.max[6] * 100) }, b: { percent: Math.round(s.max[7] * 100) } })]);
    } else if (rest) {
      for (const a of rest.axes) if (a.stick) out.push([say('r_axis', { n: a.i }), say('v_axis', { v: { percent: Math.round(Math.abs(a.v) * 100) }, s: { percent: Math.round(a.shake * 100) } })]);
    }
    for (const [answer, key] of [['yes', 'v_felt'], ['no', 'v_not_felt']]) {
      const list = Object.keys(p.felt).filter((m) => p.felt[m] === answer).map((m) => T[`vib_${m}`]);
      if (list.length) out.push([T.r_vibration, say(key, { list })]);
    }
    if (p.live && p.motors.length && !Object.keys(p.felt).length) out.push([T.r_vibration, say('v_not_tried')]);
    out.push([T.r_layout, say(s.standard ? 'v_standard' : 'v_unknown')]);
    out.push([T.r_name, p.pad.id]);
    return out;
  }

  function still(p) {
    try { if (p.pad.vibrationActuator && p.pad.vibrationActuator.reset) p.pad.vibrationActuator.reset().catch(() => {}); } catch (_) {}
  }

  const EFFECTS = {
    strong: ['dual-rumble', { strongMagnitude: 1, weakMagnitude: 0 }],
    light: ['dual-rumble', { strongMagnitude: 0, weakMagnitude: 1 }],
    left: ['trigger-rumble', { strongMagnitude: 0, weakMagnitude: 0, leftTrigger: 1, rightTrigger: 0 }],
    right: ['trigger-rumble', { strongMagnitude: 0, weakMagnitude: 0, leftTrigger: 0, rightTrigger: 1 }]
  };

  function note(key) {
    noteEl.hidden = !key;
    noteEl.textContent = key ? T[key] : '';
  }

  function motors() {
    const box = $('ct-motors');
    const act = current.pad.vibrationActuator;
    const can = (kind) => {
      if (act.canPlayEffectType) { try { return act.canPlayEffectType(kind); } catch (_) { return false; } }
      return act.effects ? Array.from(act.effects).includes(kind) : kind === 'dual-rumble';
    };
    box.replaceChildren();
    feltEl.hidden = true;
    current.asked = '';
    current.motors = [];
    const offered = !!(window.Gamepad && 'vibrationActuator' in window.Gamepad.prototype);
    if (!act || typeof act.playEffect !== 'function') { note(offered ? 'vib_no_pad' : 'vib_no_browser'); return; }
    const list = Object.keys(EFFECTS).filter((m) => can(EFFECTS[m][0]));
    note(list.length ? '' : 'vib_no_pad');
    current.motors = list;
    box.append(...list.map((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dt-btn dt-btn--quiet';
      b.textContent = T[`vib_${m}`];
      b.addEventListener('click', () => shake(m));
      return b;
    }));
  }

  function shake(m) {
    const p = current;
    const [kind, power] = EFFECTS[m];
    note('');
    p.asked = m;
    Promise.resolve().then(() => p.pad.vibrationActuator.playEffect(kind, { startDelay: 0, duration: 700, ...power })).then(() => {
      if (p === current && p.asked === m) feltEl.hidden = false;
    }, () => {
      if (p !== current) return;
      feltEl.hidden = true;
      note('vib_failed');
    });
  }

  feltEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-felt]');
    if (!b || !current.asked) return;
    current.felt[current.asked] = b.dataset.felt;
    current.asked = '';
    feltEl.hidden = true;
    lastRules = 0;
  });

  $('ct-without').addEventListener('click', () => {
    M.without(current.s);
    lastRules = 0;
    measureEl.focus({ preventScroll: true });
  });

  $('ct-fail').addEventListener('click', () => {
    M.fail(current.s);
    lastRules = 0;
    measureEl.focus({ preventScroll: true });
  });

  measureEl.addEventListener('click', () => {
    if (!current || !current.live) return;
    M.rest(current.s, performance.now(), false);
    lastRules = 0;
  });

  function answer(same) {
    if (!current || !current.ask) return;
    current.ask = false;
    if (!same) { again(); return; }
    place();
    measureEl.focus({ preventScroll: true });
  }

  $('ct-goon').addEventListener('click', () => answer(true));
  $('ct-fresh').addEventListener('click', () => answer(false));

  function again() {
    if (!current) return;
    if (current.live) {
      const list = found();
      current.pad = list.find((x) => x.index === current.pad.index) || current.pad;
      current.s = M.create(current.pad);
      current.felt = {};
      for (const i of Object.keys(current.pad.buttons)) current.s.down[i] = !!(current.pad.buttons[i] && current.pad.buttons[i].pressed);
    } else {
      pads.splice(pads.indexOf(current), 1);
      current = pads.find((p) => p.live) || pads[0] || null;
    }
    shell.forget();
    place();
  }

  function render(now, judge) {
    paint(now);
    const count = current.s.run ? String(Math.ceil(M.restLeft(current.s, now) / 1000) || 1) : '';
    countEl.hidden = !count;
    setText(countEl, count);
    if (!judge) return;
    lastRules = now;
    rules(now);
  }

  function frame() {
    raf = 0;
    const now = performance.now();
    sync(found(), now);
    if (current && !(current.live && current.ask)) render(now, now - lastRules > RULES_MS);
    if (pads.some((p) => p.live)) raf = requestAnimationFrame(frame);
  }

  function wake() {
    if (!raf && !document.hidden && (pads.some((p) => p.live) || found().length)) raf = requestAnimationFrame(frame);
  }

  window.mentriaPadCapture = true;
  if (typeof navigator.getGamepads !== 'function') {
    shell.show('unsupported');
    return;
  }
  recall();
  place();
  window.addEventListener('gamepadconnected', wake);
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pageshow', wake);
  setInterval(wake, POLL_MS);
  wake();
  if (/[?&]qa=1/.test(location.search)) window.__dt = { shell, pads, get current() { return current; } };
})();
