(function (global) {
  'use strict';

  const BINS = 72;
  const BIN = Math.PI * 2 / BINS;
  const REST_MS = 3000;
  const REST_READS = 20;
  const STILL_MS = 400;
  const CALM = 0.03;
  const TOUCH = 0.15;
  const EARLY = 12;
  const STRAY = 2;
  const OUT = 0.5;
  const AWAY = 0.3;
  const SHIFT = 0.05;
  const UNSURE = 0.035;
  const NEAR = 0.3;
  const NEAR_READS = 12;
  const HIDDEN = 0.05;
  const GIVE_UP_MS = 9000;
  const TRIGGERS = [6, 7];
  const TRIGGER_FULL = 0.95;
  const PULLS = 3;
  const MATCH = 0.02;
  const SIDES = { right: 0, down: 18, left: 36, up: 54 };

  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
  const axesOf = (pad) => Array.from(pad.axes || [], num);
  const isDown = (b) => !!(b && b.pressed);
  const valueOf = (b) => (b ? (typeof b.value === 'number' && isFinite(b.value) ? b.value : (b.pressed ? 1 : 0)) : 0);
  const binOf = (a) => ((Math.round(a / BIN) % BINS) + BINS) % BINS;

  function create(pad) {
    const axes = axesOf(pad);
    const count = pad.buttons ? pad.buttons.length : 0;
    const standard = pad.mapping === 'standard';
    const pairs = standard ? [['left', 0, 1], ['right', 2, 3]].filter((p) => axes.length > p[2]) : [];
    return {
      standard,
      count,
      need: standard ? Math.min(16, count) : count,
      down: new Array(count).fill(false),
      seen: new Array(count).fill(false),
      free: new Array(count).fill(false),
      value: new Array(count).fill(0),
      max: new Array(count).fill(0),
      analog: new Array(count).fill(false),
      pulled: new Array(count).fill(false),
      pulls: new Array(count).fill(0),
      sticks: pairs.map((p) => ({ id: p[0], ax: p[1], ay: p[2], x: 0, y: 0, edge: new Array(BINS).fill(0), last: null, low: null, near: 0, moved: false })),
      axes: axes.map((v) => ({ v, lo: v, hi: v })),
      gone: { buttons: new Set(), sticks: new Set(), axes: new Set() },
      broken: { buttons: new Set(), sticks: new Set(), axes: new Set() },
      prior: null,
      still: { at: null, since: 0 },
      run: null,
      rest: null
    };
  }

  function diff(before, buttons) {
    const out = [];
    const n = buttons ? buttons.length : 0;
    for (let i = 0; i < n; i++) {
      const down = isDown(buttons[i]);
      if (down !== !!before[i]) out.push({ i, down });
    }
    return out;
  }

  function mark(stick, r, a) {
    const k = binOf(a);
    if (r > stick.edge[k]) stick.edge[k] = r;
  }

  function trace(stick) {
    const r = Math.hypot(stick.x, stick.y);
    const a = Math.atan2(stick.y, stick.x);
    const was = stick.last;
    if (r > 0.0005 && r < NEAR && !(was && was.r === r)) {
      stick.near++;
      stick.low = stick.low === null ? r : Math.min(stick.low, r);
    }
    if (r >= OUT) {
      stick.moved = true;
      mark(stick, r, a);
      if (was && was.r >= OUT) {
        let turn = a - was.a;
        if (turn > Math.PI) turn -= Math.PI * 2;
        if (turn < -Math.PI) turn += Math.PI * 2;
        if (Math.abs(turn) <= Math.PI / 2) {
          const steps = Math.ceil(Math.abs(turn) / (BIN / 2));
          for (let k = 1; k < steps; k++) mark(stick, was.r + (r - was.r) * k / steps, was.a + turn * k / steps);
        }
      }
    }
    stick.last = { r, a };
  }

  function edge(stick) {
    let filled = 0, lo = Infinity, hi = 0, off = 0;
    for (const r of stick.edge) {
      if (r < OUT) continue;
      filled++;
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
      off += Math.abs(r - 1);
    }
    return { filled: filled / BINS, done: filled >= BINS - 2, lo: filled ? lo : 0, hi, error: filled ? off / filled : 0 };
  }

  function reach(stick, side) {
    let sum = 0, n = 0;
    for (let k = -3; k <= 3; k++) {
      const r = stick.edge[(SIDES[side] + k + BINS) % BINS];
      if (r < OUT) continue;
      sum += r;
      n++;
    }
    return n ? sum / n : 0;
  }

  function hidden(stick) {
    return stick.near >= NEAR_READS && stick.low >= HIDDEN ? stick.low : 0;
  }

  function watched(s, axes) {
    return s.standard ? axes.slice(0, s.sticks.length * 2) : axes;
  }

  function rest(s, now, auto) {
    s.run = { began: now, since: now, auto: !!auto, samples: [], sum: null, held: null };
  }

  function restLeft(s, now) {
    return s.run ? Math.max(0, REST_MS - (now - s.run.since)) : 0;
  }

  function finish(s, now) {
    const run = s.run;
    const n = run.samples.length;
    const mean = run.sum.map((v) => v / n);
    const spread = (pick) => run.samples.map(pick).sort((a, b) => b - a)[STRAY];
    s.rest = {
      at: now,
      auto: run.auto,
      moved: false,
      held: Array.from(run.held),
      sticks: s.sticks.map((k) => ({
        id: k.id,
        x: mean[k.ax],
        y: mean[k.ay],
        d: Math.hypot(mean[k.ax], mean[k.ay]),
        shake: spread((axes) => Math.hypot(axes[k.ax] - mean[k.ax], axes[k.ay] - mean[k.ay])),
        far: spread((axes) => Math.hypot(axes[k.ax], axes[k.ay]))
      })),
      axes: mean.map((v, i) => ({
        i,
        v,
        shake: spread((axes) => Math.abs(axes[i] - v)),
        stick: s.axes[i].lo <= -0.3 && s.axes[i].hi >= 0.3 && Math.abs(v) <= OUT
      }))
    };
    const again = (was, d) => (was && Math.abs(was.d - d) <= MATCH + 1e-9 ? was.times + 1 : 1);
    const prior = s.prior || { sticks: [], axes: [] };
    s.rest.sticks.forEach((k, i) => { k.times = again(prior.sticks[i], k.d); });
    s.rest.axes.forEach((a, i) => { a.times = again(prior.axes[i], a.v); });
    s.prior = { sticks: s.rest.sticks.map((k) => ({ d: k.d, times: k.times })), axes: s.rest.axes.map((a) => ({ d: a.v, times: a.times })) };
    s.run = null;
  }

  function measure(s, axes, touched, now) {
    const run = s.run;
    const n = run.samples.length;
    const most = n < EARLY ? TOUCH * 2 : TOUCH;
    const moved = n > 0 && axes.some((v, i) => Math.abs(v - run.sum[i] / n) > most);
    if (touched || moved) {
      if (run.auto) {
        s.run = null;
        s.still.at = null;
        return false;
      }
      if (now - run.began > GIVE_UP_MS) {
        s.run = null;
        s.rest = { at: now, moved: true, held: [], sticks: [], axes: [] };
        return true;
      }
      if (!moved) run.began = now;
      run.since = now;
      run.samples = [];
      run.sum = null;
      run.held = null;
    }
    const down = s.down.reduce((list, on, i) => (on ? list.concat(i) : list), []);
    run.held = run.held ? new Set(down.filter((i) => run.held.has(i))) : new Set(down);
    run.sum = run.sum ? run.sum.map((v, i) => v + axes[i]) : axes.slice();
    run.samples.push(axes);
    if (now - run.since < REST_MS || run.samples.length < REST_READS) return false;
    finish(s, now);
    return true;
  }

  const present = (s) => s.sticks.filter((k) => !s.gone.sticks.has(k.id));
  const working = (s) => present(s).filter((k) => !s.broken.sticks.has(k.id));
  const need = (s) => s.need - s.gone.buttons.size;

  function strayed(s, axes, by) {
    if (!s.standard) return s.rest.axes.some((a) => Math.abs(axes[a.i] - a.v) > by);
    return s.sticks.some((k, i) => {
      const far = Math.hypot(k.x - s.rest.sticks[i].x, k.y - s.rest.sticks[i].y);
      return far > by || (Math.hypot(k.x, k.y) >= OUT && far > TOUCH);
    });
  }

  function ready(s, axes, now) {
    if (!s.still.at || axes.some((v, i) => Math.abs(v - s.still.at[i]) > CALM)) {
      s.still.at = axes;
      s.still.since = now;
      return false;
    }
    if (s.run || now - s.still.since < STILL_MS || s.down.some((on, i) => on && s.free[i])) return false;
    if (s.rest && !s.rest.moved) {
      if (!strayed(s, axes, SHIFT)) return false;
      s.rest = null;
    }
    if (s.standard) return working(s).length > 0 && working(s).every((k) => edge(k).done && Math.hypot(k.x, k.y) < OUT);
    return s.axes.filter((a) => a.lo <= -OUT && a.hi >= OUT && Math.abs(a.v) < OUT).length >= 2;
  }

  function read(s, pad, now) {
    const changes = diff(s.down, (pad.buttons || []).slice(0, s.count));
    for (const c of changes) {
      s.down[c.i] = c.down;
      c.first = c.down && !s.seen[c.i];
      if (c.down) {
        s.seen[c.i] = true;
        s.gone.buttons.delete(c.i);
        s.broken.buttons.delete(c.i);
      }
    }
    for (let i = 0; i < s.count; i++) {
      if (!s.down[i]) s.free[i] = true;
      const v = valueOf(pad.buttons && pad.buttons[i]);
      s.value[i] = v;
      if (v > s.max[i]) s.max[i] = v;
      if (v > 0 && v < 1) s.analog[i] = true;
      if (v >= OUT) s.pulled[i] = true;
      else if (v < 0.05 && s.pulled[i]) {
        s.pulled[i] = false;
        s.pulls[i]++;
      }
    }
    if (s.rest) s.rest.held = s.rest.held.filter((i) => s.down[i]);
    const all = axesOf(pad);
    s.axes.forEach((a, i) => {
      a.v = num(all[i]);
      a.lo = Math.min(a.lo, a.v);
      a.hi = Math.max(a.hi, a.v);
      if (a.hi - a.lo >= AWAY && !a.moved) {
        a.moved = true;
        s.gone.axes.delete(i);
        s.broken.axes.delete(i);
      }
    });
    for (const k of s.sticks) {
      k.x = s.axes[k.ax].v;
      k.y = s.axes[k.ay].v;
      trace(k);
      if (!k.moved) continue;
      s.gone.sticks.delete(k.id);
      s.broken.sticks.delete(k.id);
    }
    const axes = watched(s, s.axes.map((a) => a.v));
    const rested = s.run ? measure(s, axes, changes.some((c) => c.down), now) : false;
    if (!rested && s.rest && !s.rest.moved && strayed(s, axes, AWAY)) s.rest = null;
    if (!rested && ready(s, axes, now)) rest(s, now, true);
    return { changes, rested };
  }

  function unsure(s) {
    if (s.standard || !s.rest || s.rest.moved) return [];
    const untouched = (a) => s.axes[a.i].hi - s.axes[a.i].lo < AWAY;
    const odd = (a) => !a.stick && Math.abs(a.v) >= UNSURE && Math.abs(a.v) <= OUT;
    return s.rest.axes.filter((a) => !s.gone.axes.has(a.i) && !s.broken.axes.has(a.i) && (untouched(a) || odd(a))).map((a) => a.i);
  }

  function shallow(s, done) {
    if (!s.standard) return [];
    return TRIGGERS.filter((i) => i < s.count && s.analog[i] && s.seen[i] && s.value[i] < 0.05 && s.max[i] < TRIGGER_FULL && (s.pulls[i] >= PULLS) === done);
  }

  const short = (s) => shallow(s, true);

  function left(s) {
    const buttons = [];
    for (let i = 0; i < s.need; i++) if (!s.seen[i] && !s.gone.buttons.has(i) && !s.broken.buttons.has(i)) buttons.push(i);
    return {
      buttons,
      sticks: working(s).filter((k) => !edge(k).done).map((k) => k.id),
      rest: (s.standard ? working(s).length : s.axes.length) > 0 && !(s.rest && !s.rest.moved),
      axes: unsure(s),
      triggers: shallow(s, false)
    };
  }

  function missing(s) {
    return { buttons: left(s).buttons, sticks: working(s).filter((k) => !k.moved).map((k) => k.id), axes: unsure(s) };
  }

  function flag(set, m) {
    m.buttons.forEach((i) => set.buttons.add(i));
    m.sticks.forEach((id) => set.sticks.add(id));
    m.axes.forEach((i) => set.axes.add(i));
  }

  const without = (s) => flag(s.gone, missing(s));
  const fail = (s) => flag(s.broken, missing(s));
  const failed = (s) => ({ buttons: [...s.broken.buttons], sticks: [...s.broken.sticks], axes: [...s.broken.axes] });
  const begun = (s) => s.seen.some(Boolean) || !!s.rest || s.sticks.some((k) => k.moved) || s.axes.some((a) => a.moved);

  const sets = (o) => ({ buttons: [...o.buttons], sticks: [...o.sticks], axes: [...o.axes] });
  const KEPT = ['seen', 'max', 'analog', 'pulls'];

  function pack(s) {
    const out = { standard: s.standard, count: s.count, gone: sets(s.gone), broken: sets(s.broken), prior: s.prior, rest: s.rest };
    KEPT.forEach((k) => { out[k] = s[k]; });
    out.sticks = s.sticks.map((k) => ({ edge: k.edge.map((r) => Math.round(r * 1e4) / 1e4), low: k.low, near: k.near, moved: k.moved }));
    out.axes = s.axes.map((a) => ({ lo: a.lo, hi: a.hi, moved: !!a.moved }));
    return out;
  }

  function unpack(d) {
    try {
      if (!KEPT.every((k) => d[k].length === d.count)) return null;
      const s = create({ mapping: d.standard ? 'standard' : '', buttons: d.seen.map(() => null), axes: d.axes.map(() => 0) });
      if (d.sticks.length !== s.sticks.length || !d.sticks.every((k) => k.edge.length === BINS)) return null;
      KEPT.forEach((k) => { s[k] = d[k].slice(); });
      s.free.fill(true);
      s.sticks.forEach((k, i) => Object.assign(k, { edge: d.sticks[i].edge.slice(), low: d.sticks[i].low, near: d.sticks[i].near, moved: d.sticks[i].moved }));
      s.axes.forEach((a, i) => Object.assign(a, d.axes[i]));
      for (const name of ['gone', 'broken']) s[name] = { buttons: new Set(d[name].buttons), sticks: new Set(d[name].sticks), axes: new Set(d[name].axes) };
      s.prior = d.prior;
      s.rest = d.rest;
      return s;
    } catch (_) { return null; }
  }

  global.ControllerModel = { BINS, REST_MS, OUT, SIDES, TRIGGERS, create, diff, read, rest, restLeft, edge, reach, hidden, short, left, present, need, missing, without, fail, failed, begun, pack, unpack };
})(typeof window !== 'undefined' ? window : globalThis);
