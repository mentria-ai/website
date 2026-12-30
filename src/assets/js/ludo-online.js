(() => {
  'use strict';
  const Model = window.LudoModel;
  const Rules = window.LudoRules;
  const Fx = window.LudoFx;
  const { TONE } = window.LudoArt;
  const { SEATS } = Model;
  const RING = 15000;
  const fill = (text, values) => window.FriendMode.say(text, values);

  function create({ T, P, State, board, dice, say, roster, lay, invite, pressed, chosen, ready, face, card, panel, mode, colours, live, lead, hint, told, ring, rest }) {
    let run = 0;
    let warned = '';
    let wanted = false;
    let lock = null;
    let heard = [];
    let spokenTurn = '';
    let spokenHold = '';
    let forced = -1;
    let parked = false;
    let cue = null;
    let step = 0;
    let came = [];
    let going = '';

    const F = () => mode().friend;
    const table = () => mode().table;
    const g = () => State.g;
    const colour = (seat) => g().seats[seat];
    const seatAt = (p) => g().seats.indexOf(p);
    const begun = () => !!table() && !!table().state;
    const known = () => !!table() && F().mine !== undefined;
    const mine = () => (known() ? colour(F().mine) : 0);
    const seatOf = (p) => (table() ? table().seats[seatAt(p)] : null) || {};
    const isMe = (p) => (!table() ? p === 0 : known() ? p === mine() : seatOf(p).kind === 'me');
    const unsure = (p) => !begun() && !!seatOf(p).unsure;
    const nameOf = (p) => {
      if (!table()) return colours[p];
      const s = seatOf(p);
      if (!begun() && s.kind === 'open') return P.lobby.open;
      if (unsure(p) && !s.name) return s.kind === 'computer' ? P.lobby.computer : P.panel.friend;
      return F().nameOf(seatAt(p));
    };
    const own = () => (begun() ? table().seats[F().mine] : null) || {};
    const turnText = (seat) => (seat === F().mine ? T.turn_you : fill(P.panel.their_turn, { name: F().nameOf(seat) }));
    const cutText = (t) => (!t.cut || t.result ? '' : t.cut === 'offline' ? (t.size > 2 ? P.panel.offline_many : P.panel.offline) : P.panel.reconnecting);
    const holdText = (t) => cutText(t) || (t.standing.length ? fill(P.lobby.away_two, { name: window.MentriaPlay.together(t.standing.map((i) => F().nameOf(i))) }) : '');

    const goingText = (t) => t.seats.filter((s) => s.kind === 'friend' && s.leaving).map((s) => fill(P.skip.leaving, { name: F().nameOf(s.seat) })).join(' ');

    function speak(text) {
      const all = heard.splice(0).slice(-3).concat(text || []).join(' ');
      if (all) live(all);
    }
    const stands = (p) => (table() && table().state ? table().seats[seatAt(p)] : null);
    const plain = (s) => ({ ...s, pos: s.pos.map((list) => list.slice()), base: null, log: '' });

    const gone = () => !!table() && !table().result && !!own().away && !own().returning;

    function mayReturn() {
      if (!gone()) return false;
      const t = table();
      ready(true);
      State.press = () => {
        State.press = null;
        ready(false);
        t.back();
      };
      return true;
    }

    function stop() {
      run++;
      cue = null;
      rest();
      mayReturn();
    }

    function sees() {
      const t = table();
      const size = t ? t.size : 2;
      State.g = t && t.state ? plain(t.state) : Model.create({ count: size, quick: !!(t && t.options && t.options.quick) });
      board.face((4 - mine()) % 4);
      if (t && t.state && t.dice && t.dice.length) State.g = Model.apply(State.g, { kind: 'roll', value: t.dice[0] }) || State.g;
    }

    function blank(what = '') {
      sees();
      lay();
      say(0, P.mode, what, false);
    }

    function lobby(t) {
      const friends = t.seats.filter((s) => s.kind === 'friend');
      const names = friends.map((s) => s.name || P.panel.friend);
      const fresh = names.filter((n) => !came.includes(n));
      if (t.k.role === 'host' && fresh.length) live(fresh.map((name) => `${fill(P.ask.joined, { name })}.`).join(' '));
      came = names;
      if (t.k.role === 'guest') { say(0, P.mode, fill(P.lobby.wait_host, { name: t.k.lobby.n || P.panel.friend }), false); return; }
      if (!friends.length) { say(0, P.mode, P.lobby.waiting, false); return; }
      const open = t.seats.some((s) => s.kind === 'open');
      say(0, open ? P.lobby.ready : P.lobby.all_here, open ? P.lobby.open_note : P.lobby.start, false);
      ready(true);
      State.press = () => {
        State.press = null;
        ready(false);
        if (open) { panel(true, true); lobby(t); return; }
        F().panel.start().then(() => { if (table() === t && t.phase === 'lobby') { lobby(t); panel(true, true); } });
      };
    }

    function draw(t, why) {
      run++;
      cue = null;
      parked = false;
      if (why === 'opened') { heard = []; spokenTurn = spokenHold = ''; forced = -1; came = t.seats.filter((s) => s.kind === 'friend').map((s) => s.name || P.panel.friend); }
      sees();
      lay();
      if (why === 'opened' && ['lobby', 'waiting'].includes(t.phase)) panel(true);
      if (why === 'joined' && t.size === 2) heard = [`${fill(P.ask.joined, { name: F().nameOf(1 - F().mine) })}.`];
      if (!t.state) {
        ready(false);
        dice.glow(0);
        if (t.phase === 'lobby') lobby(t);
        else say(0, t.phase === 'playing' ? P.lobby.deciding : P.mode, t.phase === 'waiting' ? (t.k.lobby && t.k.lobby.seat ? fill(P.panel.seat_wait, { name: t.k.lobby.n || P.panel.friend }) : P.panel.waiting) : cutText(t), false);
        if (t.phase === 'playing' && !t.result) speak(`${P.lobby.deciding}.`);
        return;
      }
      if (['opened', 'joined', 'started'].includes(why) && t.phase === 'playing') panel(false);
      const last = t.log[t.log.length - 1];
      const words = last && ['caught-up', 'played-for-you', 'replaced'].includes(why) ? F().skip(last) : '';
      if (words) told(words);
      if (why === 'moved-elsewhere') told(P.ask.elsewhere);
    }

    function waiting() {
      const t = table();
      const s = t.seats[t.turn];
      const p = colour(t.turn);
      const thrown = g().rolled;
      const hold = holdText(t);
      const me = own();
      const who = turnText(t.turn);
      wanted = false;
      cue = null;
      face(p);
      if (!thrown) dice.glow(0);
      roster();
      if (mayReturn()) say(p, P.skip.auto_you, cutText(t) || P.bar.back, false);
      else if (me.leaving || me.returning) say(p, who, cutText(t) || (me.leaving ? P.skip.leaving_you : P.skip.returning_you), false);
      else if (hold) say(p, who, hold, false);
      else if (thrown) say(p, fill(P.lobby.rolled, { name: nameOf(p), n: g().die }), forced === t.log.length ? fill(P.skip.thrown, { name: nameOf(p) }) : '', false);
      else say(p, who, goingText(t) || (s.kind === 'friend' && s.gone && !s.away ? P.bar.away : ''), false);
      const id = `${t.id}|${t.turn}`;
      const more = [spokenTurn !== id && !thrown ? `${who}.` : '', hold && hold !== spokenHold ? hold : ''].filter(Boolean);
      if (!thrown) spokenTurn = id;
      spokenHold = hold;
      speak(more);
    }

    async function turn() {
      const id = ++run;
      const off = () => id !== run;
      const p = mine();
      face(p);
      roster();
      spokenTurn = `${table().id}|${table().turn}`;
      if (!g().rolled) {
        dice.glow(0);
        if (!wanted) {
          lead(heard.splice(0).slice(-3).join(' '));
          cue = () => { const hold = holdText(table()); if (hold) say(p, T.turn_you, hold); else invite(p); };
          cue();
          await pressed();
          if (off()) return;
        }
        wanted = true;
        cue = null;
        let here = false;
        F().wait(() => {
          if (here || off()) return;
          cue = () => { const t = table(); const list = t.waitsFor; say(p, T.you, holdText(t) || (list.length === 1 ? fill(P.panel.waiting_dice, { name: F().nameOf(list[0]) }) : P.panel.waiting_dice_all)); };
          cue();
        }, 700);
        const got = await F().roll();
        here = true;
        if (!off()) cue = null;
        if (!got || off()) return;
        wanted = false;
        State.g = Model.apply(g(), { kind: 'roll', value: got[0] });
        say(p, T.you, T.rolling, false);
        await dice.roll(got[0]).done;
        if (off()) return;
        dice.prepare();
      }
      const { die, sixes } = g();
      const moves = Model.moves(g());
      const rolled = fill(T.rolled_you, { n: die });
      if (!moves.length) {
        const bust = sixes > 2;
        if (bust) say(p, T.three_sixes, T.three_sixes_end);
        else say(p, rolled, g().pos[p].some((v) => v >= 0 && v < Model.HOME) ? T.no_move_you : T.no_six);
        await Fx.wait(bust ? 1300 : 1500);
        if (!off() && !F().send({ kind: 'pass' }, () => settle())) F().redraw();
        return;
      }
      board.raise(p);
      let m = moves[0];
      if (!State.auto || Model.choices(moves).length > 1) {
        say(p, rolled, forced === table().log.length ? P.skip.thrown_you : T.choose);
        m = await chosen(moves);
      } else {
        say(p, rolled, T.only_move);
        board.choose(moves);
        await Fx.wait(320);
      }
      if (off() || !m) return;
      if (!F().send({ kind: 'move', p: m.p, t: m.t, from: m.from, to: m.to }, async () => { await board.go(m).ready; await settle(); })) F().redraw();
    }

    function settle() {
      const t = table();
      if (!t) return null;
      const n = F().shown;
      State.g = plain(t.stateAt(n));
      roster();
      const words = F().skip(t.log[n - 1]);
      return words ? told(words) : null;
    }

    function news(e) {
      const p = colour(e.seat);
      const hits = (e.move && e.move.hits) || [];
      if (!hits.length) return '';
      const him = seatAt(hits[0].p);
      return him === F().mine ? fill(P.lobby.captured_you, { name: nameOf(p) }) : fill(P.lobby.captured, { name: nameOf(p), other: nameOf(hits[0].p) });
    }

    function tale(e) {
      const bust = g().sixes > 2;
      const more = e.move.kind === 'pass' ? (bust ? T.three_sixes_end : T.no_move_bot) : news(e) || (e.move.to === Model.HOME ? T.why_home : '');
      return `${e.seat === F().mine ? fill(T.rolled_you, { n: e.dice[0] }) : fill(P.lobby.rolled, { name: nameOf(colour(e.seat)), n: e.dice[0] })}.${more ? ` ${more}.` : ''}`;
    }

    async function entry(e, state, was) {
      const id = ++run;
      const off = () => id !== run;
      const words = F().skip(e);
      if (e.kind !== 'move' && e.kind !== 'auto') {
        State.g = plain(state || Model.create({ count: table().size, quick: table().options.quick }));
        roster();
        if (words) await told(words);
        return;
      }
      const p = colour(e.seat);
      const robot = e.kind === 'auto';
      face(p);
      roster();
      if (robot && e.by !== e.seat && words) await told(words);
      if (off()) return;
      if (!g().rolled) {
        say(p, nameOf(p), robot && words && e.by === e.seat ? words : T.rolling, false);
        if (robot) await Fx.wait(220);
        if (off()) return;
        State.g = Model.apply(g(), { kind: 'roll', value: e.dice[0] }) || g();
        await dice.roll(e.dice[0], { pace: robot ? 1.35 : 1 }).done;
        if (off()) return;
        dice.prepare();
      } else if (was) await Fx.wait(120);
      const { sixes } = g();
      heard.push(tale(e));
      const rolled = e.seat === F().mine ? fill(T.rolled_you, { n: e.dice[0] }) : fill(P.lobby.rolled, { name: nameOf(p), n: e.dice[0] });
      if (e.move.kind === 'pass') {
        const bust = sixes > 2;
        say(p, bust ? T.three_sixes : rolled, bust ? T.three_sixes_end : T.no_move_bot, false);
        await Fx.wait(bust ? 1000 : 620);
      } else {
        board.raise(p);
        say(p, rolled, news(e) || T.moving, false);
        await Fx.wait(200);
        if (off()) return;
        await board.go(e.move).ready;
      }
      if (off()) return;
      State.g = plain(state);
      roster();
      if (e.back && words) await told(words);
    }

    async function rolled(seat, thrown, auto) {
      const id = ++run;
      if (!table().state || g().rolled) return;
      const p = colour(seat);
      const self = seat === F().mine;
      const why = !auto ? '' : self ? P.skip.thrown_you : fill(P.skip.thrown, { name: nameOf(p) });
      if (auto) { forced = table().log.length; heard.push(why); }
      face(p);
      roster();
      say(p, self ? T.you : nameOf(p), why || T.rolling, false);
      const next = Model.apply(g(), { kind: 'roll', value: thrown[0] });
      if (!next) return;
      State.g = next;
      await dice.roll(thrown[0]).done;
      if (id !== run) return;
      dice.prepare();
      say(p, self ? fill(T.rolled_you, { n: thrown[0] }) : fill(P.lobby.rolled, { name: nameOf(p), n: thrown[0] }), why, false);
    }

    function over(r) {
      if (r.reason === 'home') {
        State.g = plain(table().state);
        roster();
        const won = r.winner === F().mine;
        card(g().won, won ? T.win_you : fill(P.card.lost, { name: nameOf(g().won) }), true);
      } else if (r.reason === 'left') {
        const last = table().log[table().log.length - 1].seat;
        card(colour(last), P.end.unfinished, false, last === F().mine ? P.end.you_left : fill(P.end.left, { name: nameOf(colour(last)) }));
      } else if (r.reason === 'resigned') {
        const won = r.winner === F().mine;
        const other = nameOf(colour(1 - F().mine));
        card(colour(r.winner), won ? T.win_you : fill(P.card.lost, { name: other }), false, won ? fill(P.end.they_resigned, { name: other }) : P.end.you_resigned);
      } else {
        dice.glow(0);
        say(0, P.end.unfinished, table().quit ? P.end.you_left : { split: P.end.split, older: P.end.older }[r.reason] || '');
        panel(true);
      }
    }

    function awake() {
      const t = table();
      const on = !!t && t.size > 2 && !!t.state && !t.result && !document.hidden;
      if (!navigator.wakeLock || on === !!lock) return;
      if (!on) {
        if (lock.release) lock.release().catch(() => {});
        lock = null;
        return;
      }
      lock = {};
      navigator.wakeLock.request('screen').then((held) => {
        lock = held;
        held.addEventListener('release', () => { if (lock === held) lock = null; });
      }, () => { setTimeout(() => { if (lock && !lock.release) lock = null; }, 20000); });
    }

    function clock() {
      awake();
      const t = table();
      const c = t && !t.result ? t.clock : null;
      const left = c ? c.limit - (Date.now() - c.since) : Infinity;
      ring(left > 0 && left < RING ? left / RING : 0);
      const now = left > 0 && left <= RING ? Math.ceil(left / 5000) : 0;
      if (now !== step) { step = now; if (t) F().panel.refresh(); }
      if (t && t.myTurn && !own().leaving && left > 0 && left <= 10000 && (State.press || State.pick)) hint(fill(P.skip.secs, { n: Math.ceil(left / 1000) }));
      const id = c ? `${t.id}|${c.since}` : '';
      if (c && t.myTurn && left <= 10000 && left > 6000 && warned !== id) {
        warned = id;
        live(fill(P.skip.secs, { n: 10 }));
      }
    }

    const view = {
      stop,
      lay: (t, why) => draw(t, why),
      entry,
      rolled,
      idle() {
        if (!table().state) return;
        parked = F().myTurn && !!own().leaving;
        if (F().myTurn && !parked) turn(); else waiting();
      },
      over,
      seats() {
        if (!table().state || F().busy || table().result) { roster(); return; }
        const text = goingText(table());
        if (text && text !== going) told(text);
        going = text;
        const { leaving } = own();
        if (F().myTurn && leaving && !parked) { stop(); parked = true; waiting(); } else if (parked && !leaving) view.idle();
        else if (parked || !F().myTurn) waiting();
        else { roster(); if (cue) cue(); }
      },
      link() { if (table().state && !F().busy && !table().result) view.seats(); else if (table().phase === 'playing' && !table().state) say(0, P.lobby.deciding, cutText(table()), false); },
      bars: () => roster(),
      clear: () => blank()
    };

    const setup = (lib) => lib.seatPlanner({
      strings: P, sizes: [2, 3, 4], quick: T.quick_label, counted: T.players_n,
      colours: Object.fromEntries([2, 3, 4].map((n) => [n, SEATS[n].map((p) => colours[p])])),
      tones: Object.fromEntries([2, 3, 4].map((n) => [n, SEATS[n].map((p) => TONE[p].glow)])),
      kept: window.MentriaStore && window.MentriaStore.get('tools', 'ludo_online'),
      keep: (plan) => { if (window.MentriaStore) window.MentriaStore.set('tools', 'ludo_online', plan); }
    });

    const same = () => { const t = table(); return !t || !t.state || F().busy || JSON.stringify(t.state.pos) === JSON.stringify(g().pos); };

    return { view, setup, blank, clock, nameOf, mine, isMe, unsure, begun, stands, same, rules: Rules, names: Object.fromEntries([2, 3, 4].map((n) => [n, SEATS[n].map((p) => colours[p])])), tones: Object.fromEntries([2, 3, 4].map((n) => [n, SEATS[n].map((p) => TONE[p].glow)])) };
  }

  window.LudoOnline = { create };
})();
