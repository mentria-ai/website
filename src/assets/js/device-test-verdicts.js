(function (global) {
  'use strict';

  const DRIFT = { some: 4, high: 10 };
  const REACH = 90;
  const SHAKE = 5;
  const SILENT_MAX = 3;
  const MIC = { low: -45, clip: 0.01, gap: 15, speech: 1, hintAfter: 2, silentAfter: 8, waitFor: 8 };
  const SIDES = ['up', 'right', 'down', 'left'];
  const CENTRE = ['rest_fine'];
  const ONE = { mid: ['drift_mid', 'drift_mid_sure'], high: ['drift_high', 'drift_high_sure'] };
  const BOTH = { mid: ['drift_both_mid', 'drift_both_mid_sure'], high: ['drift_both_high', 'drift_both_high_sure'] };

  const percent = (v) => ({ percent: Math.round(v * 100) });
  const button = (s, i) => ({ part: s.standard ? 'button' : 'plain', i });
  const stickName = (id) => ({ part: `${id}_stick` });
  const pack = (tone, lines) => ({ tone, lines: lines.map((l) => (Array.isArray(l) ? l : [l, {}])) });

  function drift(s) {
    const parts = s.standard
      ? s.rest.sticks.map((k) => ({ name: stickName(k.id), p: percent(k.d), times: k.times || 1 }))
      : s.rest.axes.filter((a) => a.stick).map((a) => ({ name: { part: 'axis', i: a.i }, p: percent(Math.abs(a.v)), times: a.times || 1 }));
    const off = parts.filter((x) => x.p.percent >= DRIFT.some).sort((a, b) => b.p.percent - a.p.percent);
    if (!off.length) return null;
    const high = off[0].p.percent > DRIFT.high;
    const tone = high ? 'bad' : 'look';
    const both = s.standard && off.length === 2;
    const sure = (both ? Math.min(off[0].times, off[1].times) : off[0].times) > 1;
    const key = (both ? BOTH : ONE)[high ? 'high' : 'mid'][sure ? 1 : 0];
    return { tone, sure, line: [key, both ? { a: parts[0].p, b: parts[1].p } : { name: off[0].name, p: off[0].p }] };
  }

  function tremble(s) {
    const parts = s.standard
      ? s.rest.sticks.map((k) => ({ name: stickName(k.id), p: percent(k.shake), times: k.times || 1 }))
      : s.rest.axes.filter((a) => a.stick).map((a) => ({ name: { part: 'axis', i: a.i }, p: percent(a.shake), times: a.times || 1 }));
    const worst = parts.sort((a, b) => b.p.percent - a.p.percent)[0];
    return worst && worst.p.percent >= SHAKE ? { sure: worst.times > 1, line: ['shake', { name: worst.name, p: worst.p }] } : null;
  }

  function short(s) {
    const M = global.ControllerModel;
    let worst = null;
    for (const k of s.sticks) {
      if (!M.edge(k).done) continue;
      for (const side of SIDES) {
        const p = percent(M.reach(k, side));
        if (p.percent < REACH && (!worst || p.percent < worst.p.percent)) worst = { name: stickName(k.id), side: { part: side }, p };
      }
    }
    return worst;
  }

  function controller(s, felt = {}) {
    const M = global.ControllerModel;
    const todo = M.left(s);
    const found = [];
    let tone = '';
    const add = (t, line) => {
      found.push(line);
      if (t === 'bad' || !tone) tone = t;
    };
    const rested = s.rest && !s.rest.moved;
    const lost = M.failed(s);
    const dead = lost.buttons.map((i) => button(s, i)).concat(lost.sticks.map(stickName), lost.axes.map((i) => ({ part: 'axis', i })));
    if (dead.length) add('bad', ['broken', { list: dead }]);
    if (rested && s.rest.held.length) {
      const list = s.rest.held.map((i) => button(s, i));
      add('bad', list.length === 1 ? ['held_one', { name: list[0] }] : ['held_many', { list }]);
    }
    const off = rested ? drift(s) : null;
    if (off) add(off.tone, off.line);
    const shaky = rested ? tremble(s) : null;
    if (shaky) add('look', shaky.line);
    if (((off && !off.sure) || (shaky && !shaky.sure)) && s.rest.auto) found.push(['be_sure', {}]);
    const stop = short(s);
    if (stop) add('look', ['reach_low', stop]);
    for (const i of M.short(s)) add('look', ['trigger_short', { name: button(s, i), p: percent(s.max[i]) }]);

    const numb = Object.keys(felt).filter((m) => felt[m] === 'no').map((m) => ({ part: 'motor', m }));
    const clear = !found.length;
    if (numb.length) add('look', ['vib_not_felt', { list: numb }]);

    const again = [];
    if (s.rest && s.rest.moved) again.push('rest_moving');
    const fine = rested && !off && !shaky && !todo.axes.length && (s.standard ? M.present(s).length : s.axes.length) ? CENTRE : [];
    const rest = todo.rest && !(s.rest && s.rest.moved);
    const almost = !rest && !again.length && todo.buttons.length <= SILENT_MAX && todo.sticks.length <= 1;
    const open = [];
    const loose = todo.axes.map((i) => ({ part: 'axis', i }));
    if (almost) {
      if (loose.length) open.push(['open', { list: loose }]);
      if (todo.sticks.length) {
        const stick = s.sticks.find((k) => k.id === todo.sticks[0]);
        open.push(stick.moved ? ['open', { list: [{ part: `${stick.id}_edge` }] }] : ['silent_stick', { name: stickName(stick.id) }]);
      }
      if (todo.buttons.length === 1) open.push(['silent_button', { name: button(s, todo.buttons[0]) }]);
      else if (todo.buttons.length) open.push(['silent_buttons', { list: todo.buttons.map((i) => button(s, i)) }]);
      if (!open.length) for (const i of todo.triggers) open.push(['trigger_low', { name: button(s, i), p: percent(s.max[i]) }]);
    } else {
      const list = [];
      if (todo.buttons.length) list.push({ part: 'buttons', n: todo.buttons.length });
      for (const id of todo.sticks) list.push({ part: `${id}_edge` });
      if (rest) list.push({ part: 'rest' });
      list.push(...loose);
      if (list.length) open.push(['open', { list }]);
    }

    const whole = !s.axes.length ? 'all_fine_buttons' : !s.standard ? 'all_fine_axes' : ['all_fine_buttons', 'all_fine_one', 'all_fine'][M.present(s).length];
    if (found.length) return pack(tone, (clear && !again.length && !open.length ? [whole] : []).concat(found, again, open));
    if (!s.seen.some(Boolean) && !s.rest && !s.sticks.some((k) => k.moved)) return pack('open', [s.sticks.length === 2 ? 'begin' : 'begin_plain']);
    if (again.length || open.length) return pack('open', [].concat(again, fine, open));
    return pack('fine', [whole]);
  }

  const FACTS = { reach_low: 'reach_low_fact', trigger_low: 'trigger_low_fact', rest_moving: 'rest_moving_fact' };
  const facts = (v) => ({ tone: v.tone, lines: v.lines.filter((l) => l[0] !== 'be_sure').map((l) => [FACTS[l[0]] || l[0], l[1]]) });

  function deadZone(stick) {
    return stick.far > 0 ? Math.ceil(stick.far * 100) + 1 : 0;
  }

  const spoke = (f) => f.voice !== null && f.heard >= MIC.speech;

  function mic(f, ended) {
    if (f.silent) {
      if (f.seconds >= MIC.silentAfter) return pack('bad', ['silent']);
      return pack('open', [ended || f.seconds >= MIC.hintAfter ? 'no_sound' : 'begin']);
    }
    if (!spoke(f)) return pack('open', [ended || f.seconds >= MIC.waitFor ? 'no_voice' : 'begin']);
    const lines = [];
    const noisy = Math.round(f.voice - f.quiet) < MIC.gap;
    if (f.clip > MIC.clip) lines.push('loud');
    else if (Math.round(f.voice) < MIC.low) lines.push('quiet');
    if (noisy) lines.push(lines.length ? 'noise_too' : 'noisy');
    return lines.length ? pack('look', lines) : pack('fine', ['good']);
  }

  function report({ title, when, verdict, rows, link, row }) {
    const list = rows.filter((r) => r[1] !== '' && r[1] != null).map((r) => row.replace(/\{(label|value)\}/g, (m, k) => (k === 'label' ? r[0] : r[1])));
    return [title, when, '', verdict, '', ...list, '', link].join('\n');
  }

  const BROWSERS = [
    ['Edge', /\bEdg(?:e|A|iOS)?\/(\d+)/],
    ['Opera', /\bOPR\/(\d+)/],
    ['Samsung Internet', /\bSamsungBrowser\/(\d+)/],
    ['Firefox', /\b(?:Firefox|FxiOS)\/(\d+)/],
    ['Chrome', /\b(?:Chrome|CriOS)\/(\d+)/],
    ['Safari', /\bVersion\/(\d+(?:\.\d+)?)[\d.]* .*Safari\//]
  ];
  const SYSTEMS = [['iPhone', /iPhone/], ['iPad', /iPad/], ['Android', /Android/], ['ChromeOS', /CrOS/], ['Windows', /Windows/], ['macOS', /Mac OS X|Macintosh/], ['Linux', /Linux/]];

  function browser(ua) {
    const text = String(ua || '');
    const found = BROWSERS.map(([name, re]) => [name, re.exec(text)]).find((x) => x[1]);
    if (!found) return '';
    const system = SYSTEMS.find((x) => x[1].test(text));
    return `${found[0]} ${found[1][1]}${system ? `, ${system[0]}` : ''}`;
  }

  global.DeviceVerdicts = { DRIFT, REACH, MIC, controller, facts, mic, spoke, deadZone, report, browser };
})(typeof window !== 'undefined' ? window : globalThis);
