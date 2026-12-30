import { mountPanel, fill } from './ui.js';
import { seatName, skipText } from './lobby.js';

export { fill, skipText };
export { choice, tick, seatPlanner } from './lobby.js';

const EVENTS = ['move', 'sync', 'roll', 'seats', 'link', 'over', 'offer', 'again', 'problem'];
const NONE = {};

export const mountFriend = ({ rules, game, root, strings: P, gameName, prefix = '', sides, sideOf, setup, colours = null, tones = null, together = false, board, view, most = 1, onNews, onSay, unfocus, mount = mountPanel, play = window.MentriaPlay, hidden = () => document.hidden, address = (id) => history.replaceState(null, '', `${location.pathname}${location.search}${id ? `#t=${id}` : ''}`), later = (fn, ms) => setTimeout(fn, ms) }) => {
  let table = null;
  let off = [];
  let run = 0;
  let turn = 0;
  let at = 0;
  let mark = '';
  let busy = false;
  let sending = false;
  let thrown = 0;
  let ended = '';
  let halt = null;
  let could = false;

  const mine = () => (table ? (table.mine.length ? table.mine[0] : (table.k.me || [])[0]) : undefined);
  const nameOf = (seat) => {
    const s = table && table.seats[seat];
    return s && s.kind === 'me' ? P.panel.you : seatName(P, table, seat, colours && colours[table.size]);
  };
  const live = (id, t) => id === run && t === table;
  const stop = () => { if (halt) { const fn = halt; halt = null; fn(); } view.stop(); };

  const mind = () => { at = table.log.length; mark = table.markAt(at); thrown = 0; };

  const cast = () => { const { dice, turn: seat } = table; return !!dice && dice.length > 0 && seat >= 0 && !table.mine.includes(seat); };
  const owed = () => !table.result && cast() && at === table.log.length && thrown !== at + 1 && !hidden();

  const rest = () => {
    if (!table || busy) return;
    could = table.myTurn;
    view.bars();
    const r = table.result;
    if (r) {
      const id = `${table.id}|${r.reason}|${r.winner}`;
      if (ended === id) return;
      ended = id;
      view.over(r);
      return;
    }
    ended = '';
    if (owed()) { rolled({ seat: table.turn, dice: table.dice }); return; }
    view.idle();
  };

  const lay = (why) => {
    run++;
    stop();
    busy = false;
    mind();
    view.lay(table, why);
    if (cast()) thrown = at + 1;
    rest();
  };

  const pump = async (first) => {
    if (busy || !table) return;
    const id = run;
    const t = table;
    busy = true;
    try {
      if (first) await first();
      while (live(id, t) && at < t.log.length) {
        if (t.markAt(at) !== mark || t.log.length - at > most || hidden()) { lay(t.markAt(at) !== mark ? 'replaced' : 'caught-up'); return; }
        const entry = t.log[at];
        const state = t.stateAt(at + 1);
        const was = thrown === at + 1;
        mark = t.markAt(at + 1);
        at++;
        thrown = 0;
        if (ended && t.result) continue;
        stop();
        await view.entry(entry, state, was);
      }
    } finally { if (live(id, t)) busy = false; }
    if (live(id, t)) rest();
  };

  const changed = (why) => {
    if (!table || sending) return;
    if (!table.state || table.phase === 'lobby') { lay(why); return; }
    if (['opened', 'started', 'joined', 'moved-elsewhere', 'played-for-you', 'replaced', 'resumed'].includes(why) || table.markAt(at) !== mark) { lay(why); return; }
    if (at < table.log.length) { if (!busy) pump(); } else if (!busy) rest();
  };

  const rolled = ({ seat, dice, auto }) => {
    if (!table || busy || at !== table.log.length || thrown === at + 1 || hidden()) return;
    const n = at + 1;
    pump(async () => {
      if (table.mine.includes(seat)) stop();
      thrown = n;
      await view.rolled(seat, dice, !!auto);
    });
  };

  const drop = () => {
    for (const fn of off) fn();
    off = [];
    run++;
    stop();
    busy = false;
    const t = table;
    table = null;
    ended = '';
    return t;
  };

  const show = (t) => {
    const old = table !== t ? drop() : null;
    if (old) old.letGo();
    for (const fn of off) fn();
    table = t;
    address(t.id);
    const on = {
      move: () => changed(''),
      sync: (d) => changed(d.why),
      roll: rolled,
      seats: () => {
        if (!t.core) { if (t.phase === 'lobby') view.lay(t, 'seats'); view.bars(); return; }
        if (at < t.log.length) changed('');
        else if (!busy && !t.result) { if (t.myTurn !== could || owed()) rest(); else view.seats(); }
        view.bars();
      },
      link: () => { view.bars(); if (view.link && !sending) view.link(); },
      over: () => { if (!busy) { if (at < t.log.length) changed(''); else rest(); } },
      offer: (d) => view.ask(d),
      again: (d) => { panel.set(d.table); show(d.table); },
      problem: (d) => { if (['other-device', 'other-tab'].includes(d.code)) { run++; stop(); busy = false; mind(); could = false; view.lay(t, d.code); view.showPanel(true); } view.bars(); }
    };
    off = EVENTS.map((type) => t.on(type, (d) => { if (table === t) on[type](d || NONE); }));
    ended = '';
    lay('opened');
    view.ask({});
  };

  const clear = () => {
    const t = drop();
    if (t) t.letGo();
    address('');
    view.clear();
  };

  const panel = mount(root, { play, game, strings: P, gameName, prefix, sides, sideOf, setup, colours, tones, together, board, onNews, onSay, unfocus, onTable: (t) => { if (t) show(t); else clear(); }, onList: () => view.list() });

  const F = {
    panel,
    get table() { return table; },
    get mine() { return mine(); },
    get busy() { return busy; },
    get shown() { return at; },
    get myTurn() { return !!table && !busy && table.myTurn && at === table.log.length; },
    nameOf,
    get others() { return table ? table.seats.filter((s) => s.seat !== mine()) : []; },
    get sending() {
      if (!table) return '';
      if (table.unsent && table.link === 'lost') return P.panel.not_sent;
      return table.cut && !table.result ? (table.cut === 'offline' ? P.bar.offline : P.panel.reconnecting) : '';
    },
    stateOf(seat) {
      const s = table && table.seats[seat];
      if (!s) return '';
      if (s.kind === 'me') return F.sending;
      if (s.left && !table.result) return P.list.left;
      return s.kind === 'friend' && s.gone && !table.cut && !table.result ? P.bar.away : '';
    },
    skip: (entry) => (table ? skipText(P, table, entry, (seat) => seatName(P, table, seat, colours && colours[table.size])) : ''),

    async enter(id, note) {
      const mineNow = ++turn;
      if (note) view.tell(note, 8000);
      if (!id) { panel.look(); return; }
      try {
        const t = await game.open(id);
        if (mineNow !== turn) { if (t !== table) t.letGo(); return; }
        panel.set(t);
        show(t);
      } catch (e) {
        if (mineNow !== turn) return;
        address('');
        view.tell(P.why[e.code === 'gone' ? 'removed' : e.code] || P.why.removed, 6000);
        panel.look();
        view.showPanel(true);
      }
    },

    leave() { turn++; clear(); panel.set(null); panel.look(); view.showPanel(true); },
    quit() { turn++; clear(); panel.set(null); },

    send(move, animate) {
      const t = table;
      if (!t) return false;
      sending = true;
      let r;
      try { r = t.play(move); } finally { sending = false; }
      if (!r.ok) {
        view.tell(r.reason === 'full' ? P.why.full : r.reason === 'elsewhere' ? (t.elsewhere === 'tab' ? P.why['other-tab'] : P.why['other-device']) : P.why.turn, 5000);
        if (at < t.log.length) changed('');
        return false;
      }
      at = r.entry.n;
      mark = t.markAt(at);
      thrown = 0;
      halt = null;
      pump(animate || (() => {}));
      return true;
    },

    roll() {
      const t = table;
      const id = run;
      const n = at;
      if (!t || !F.myTurn) return Promise.resolve(null);
      return new Promise((resolve) => {
        halt = () => resolve(null);
        t.roll().then((dice) => { if (live(id, t) && at === n) { halt = null; resolve(dice); } else resolve(null); }, () => resolve(null));
      });
    },

    redraw() { if (table) lay('refused'); },

    wait(fn, ms) { const id = run; const n = at; const t = table; later(() => { if (live(id, t) && at === n) fn(); }, ms); },

    async offer(kind) {
      const t = table;
      if (!t) return false;
      try { return t.offered(kind) >= 0 ? await t.answer(kind, true) : await t.offer(kind); } catch (e) { view.tell(P.why[e.code] || P.why.offline, 5000); return false; } finally { if (table === t) view.ask({}); }
    },
    async answer(kind, yes) {
      const t = table;
      if (!t) return;
      try { await t.answer(kind, yes); } catch (e) { view.tell(P.why[e.code] || P.why.offline, 5000); }
      if (table === t) view.ask({});
    },
    async resign() { if (table) await table.resign(); }
  };
  return F;
};
