import { fill, h, button, cap, together } from './dom.js';

export const seatName = (P, table, seat, colours) => {
  const s = table.seats[seat];
  return (s && s.name) || (colours && colours[seat]) || (s && s.kind === 'computer' ? P.lobby.computer : P.panel.friend);
};

export const skipText = (P, table, e, nameOf = (seat) => seatName(P, table, seat)) => {
  const S = P.skip;
  const mine = (seat) => table.mine.includes(seat);
  const say = (key, seat, more) => fill((mine(seat) && S[`${key}_you`]) || S[key], { name: nameOf(seat), ...more });
  const out = [];
  if (e.kind === 'pass') out.push(say(e.out ? 'out' : 'pass', e.seat));
  else if (e.kind === 'auto' && e.by !== e.seat) out.push(say(e.out ? 'out' : 'late', e.seat));
  else if (e.kind === 'auto') { if (table.seats[e.seat].kind !== 'computer') out.push(say('auto', e.seat)); } else if (e.kind === 'away') {
    if (mine(e.seat)) out.push(S.out_you);
    else if (e.left) out.push(say('left', e.seat));
    else if (e.passes && e.turn !== e.seat) out.push(fill(mine(e.turn) ? S.dropped_pass_you : S.dropped_pass, { name: nameOf(e.seat), other: nameOf(e.turn) }));
    else out.push(say('dropped', e.seat));
  }
  for (const seat of e.back || []) out.push(say('back', seat));
  return out.join(' ');
};

let serial = 0;
export const choice = (label, list, get, set) => {
  const id = `pt-c${++serial}`;
  const seg = h('div', { className: 'pt-seg', role: 'group', 'aria-labelledby': id });
  const el = h('div', { className: 'pt-field' }, h('span', { className: 'pt-label', id, text: label }), seg);
  const draw = () => {
    for (const b of seg.children) {
      const on = b.dataset.value === String(get());
      b.className = on ? 'is-on' : '';
      b.setAttribute('aria-pressed', String(on));
    }
  };
  seg.append(...list.map(([value, text, name]) => h('button', { type: 'button', 'data-value': String(value), 'aria-label': name, on: { click: () => { set(value); draw(); } } }, h('span', { text: cap(text) }))));
  draw();
  return { el, draw };
};

export const tick = (label, get, set) => {
  const input = h('input', { type: 'checkbox', checked: get(), on: { change: () => set(input.checked) } });
  return { el: h('label', { className: 'pt-tick' }, input, h('span', { text: label })), draw: () => { input.checked = get(); } };
};

const dot = (tone) => { const i = h('i', { className: 'pt-dot', 'aria-hidden': 'true' }); i.style.background = tone; return i; };

const WAITS = [30, 60, 120];
const KINDS = ['open', 'computer'];

export const cleanPlan = (raw, sizes) => {
  const r = raw && typeof raw === 'object' ? raw : {};
  const count = sizes.includes(r.count) ? r.count : sizes[0];
  const kinds = Array.from({ length: sizes[sizes.length - 1] - 1 }, (_, i) => (Array.isArray(r.kinds) && KINDS.includes(r.kinds[i]) ? r.kinds[i] : 'open'));
  if (kinds.slice(0, count - 1).every((k) => k === 'computer')) kinds[0] = 'open';
  return { count, kinds, wait: WAITS.includes(r.wait) ? r.wait : 60, quick: r.quick === true };
};

export const seatPlanner = ({ strings: P, sizes, colours, tones, quick, kept, counted, keep = () => {} }) => {
  const S = P.lobby;
  const plan = cleanPlan(kept, sizes);
  const seats = h('div', { className: 'pt-field' });
  const timer = h('div', { className: 'pt-timer' });
  const changed = () => { keep({ ...plan, kinds: plan.kinds.slice() }); draw(); };
  const players = choice(S.players, sizes.map((n) => [n, String(n), counted && fill(counted, { n })]), () => plan.count, (n) => { Object.assign(plan, cleanPlan({ ...plan, count: n }, sizes)); changed(); });
  const waits = choice(S.timer, WAITS.map((n) => [n, fill(S.secs, { n })]), () => plan.wait, (n) => { plan.wait = n; changed(); });
  timer.append(waits.el, h('p', { className: 'pt-note pt-note--small', text: S.timer_note }));
  const quickly = quick ? tick(quick, () => plan.quick, (on) => { plan.quick = on; changed(); }) : null;
  const row = (i) => {
    const kind = plan.kinds[i - 1];
    const last = kind === 'open' && plan.kinds.slice(0, plan.count - 1).filter((k) => k === 'open').length === 1;
    const name = colours[plan.count][i];
    return h('div', { className: 'pt-seat' }, dot(tones[plan.count][i]), h('span', { className: 'pt-seat-name', text: name }), h('div', { className: 'pt-seg', role: 'group', 'aria-label': name }, KINDS.map((k) => h('button', { type: 'button', 'data-seat': `${i}-${k}`, className: kind === k ? 'is-on' : '', 'aria-pressed': String(kind === k), disabled: last && k === 'computer', title: last && k === 'computer' ? S.need_friend : undefined, on: { click: () => { plan.kinds[i - 1] = k; changed(); } } }, h('span', { text: cap(k === 'open' ? S.friend : S.computer) })))));
  };
  const el = h('div', { className: 'pt-plan' }, players.el, seats, timer, quickly && quickly.el);
  function draw() {
    const held = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.seat : '';
    const many = plan.count > 2;
    seats.hidden = timer.hidden = !many;
    seats.replaceChildren(...(many ? Array.from({ length: plan.count }, (_, i) => (i ? row(i) : h('div', { className: 'pt-seat' }, dot(tones[plan.count][0]), h('span', { className: 'pt-seat-name', text: colours[plan.count][0] }), h('span', { className: 'pt-seat-who', text: P.panel.you })))) : []));
    const back = held && seats.querySelector(`[data-seat="${held}"]`);
    if (back) back.focus({ preventScroll: true });
    players.draw();
    waits.draw();
    if (quickly) quickly.draw();
  }
  draw();
  return {
    el,
    plan: () => ({
      seats: [{ kind: 'me' }].concat(plan.kinds.slice(0, plan.count - 1).map((k) => ({ kind: plan.count === 2 ? 'open' : k }))),
      options: { quick: plan.quick }, first: 'random', wait: plan.wait
    })
  };
};

export const seatList = ({ table, strings: P, colours, tones }) => {
  const S = P.lobby;
  const n = table.size;
  const who = (s) => (s.kind === 'me' ? P.panel.you : s.kind === 'computer' ? S.computer : s.kind === 'friend' ? s.name || P.panel.friend : S.open);
  const known = table.k.role === 'host' || !!table.k.lobby.who;
  return h('ul', { className: 'pt-seats', id: 'pt-seats' }, table.seats.filter((s) => known || s.kind !== 'open').map((s) => h('li', { className: `pt-seat${s.kind === 'open' ? ' is-open' : ''}` },
    s.unsure ? dot('var(--term-border-strong)') : dot(tones[n][s.seat]),
    h('span', { className: 'pt-seat-name', text: who(s) }),
    s.unsure || s.kind === 'open' ? null : h('span', { className: 'pt-seat-who', text: colours[n][s.seat] }))));
};

export const timerText = (P, n) => `${P.lobby.timer} \u00b7 ${fill(P.lobby.secs, { n })}. ${P.lobby.timer_note}`;

const answers = (P, table) => (table.refusals || []).map((name) => fill(P.ask.again_declined, { name: name || P.panel.friend })).concat((table.unanswered || []).length ? fill(P.lobby.no_answer, { name: together(table.unanswered.map((name) => name || P.panel.friend)) }) : []).map((text) => h('p', { className: 'pt-note', text }));

export const lobbyView = ({ table, strings: P, colours, tones, busy, share, onStart }) => {
  const S = P.lobby;
  const parts = [seatList({ table, strings: P, colours, tones })];
  if (table.k.role === 'guest') {
    if (!table.k.lobby.who) parts.push(h('p', { className: 'pt-note', text: S.others }));
    parts.push(h('p', { className: 'pt-note', text: S.wait_host_note }), h('p', { className: 'pt-note', text: timerText(P, table.terms.w) }));
    return parts;
  }
  parts.push(...answers(P, table));
  const joined = table.seats.some((s) => s.kind === 'friend');
  const open = table.seats.some((s) => s.kind === 'open');
  const start = button(S.start, onStart, { main: joined, props: { id: 'pt-start', disabled: !joined || busy } });
  const note = !joined ? S.need_one : open ? S.open_note : '';
  const go = h('div', { className: 'pt-go' }, start, note ? h('p', { className: 'pt-note', text: note }) : null);
  return joined ? parts.concat(go, open ? share : []) : parts.concat(share, go);
};
