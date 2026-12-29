(() => {
  'use strict';
  const Model = window.LudoModel;
  const Rules = window.LudoRules;
  const Fx = window.LudoFx;
  const { TONE } = window.LudoArt;
  const { SEATS } = Model;
  const RING = 15000;
  const fill = (text, values) => window.FriendMode.say(text, values);

  function create({ T, P, State, board, dice, say, roster, lay, invite, pressed, chosen, ready, face, card, panel, mode, colours, live, told, ring, rest }) {
    let run = 0;
    let warned = '';
    let wanted = false;
    let lock = null;

    const F = () => mode().friend;
    const table = () => mode().table;
    const g = () => State.g;
    const colour = (seat) => g().seats[seat];
    const seatAt = (p) => g().seats.indexOf(p);
    const mine = () => (table() && table().state ? colour(F().mine) : 0);
    const nameOf = (p) => (table() ? F().nameOf(seatAt(p)) : colours[p]);
    const stands = (p) => (table() && table().state ? table().seats[seatAt(p)] : null);
    const plain = (s) => ({ ...s, pos: s.pos.map((list) => list.slice()), base: null, log: '' });

    const gone = () => { const t = table(); const s = t && t.state && !t.result ? t.seats[F().mine] : null; return !!s && s.away; };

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
      rest();
      mayReturn();
    }

    function sees() {
      const t = table();
      const size = t ? t.size : 2;
      State.g = t && t.state ? plain(t.state) : Model.create({ count: size, quick: !!(t && t.options && t.options.quick) });
      board.face(t && t.state ? (4 - mine()) % 4 : 0);
      if (t && t.state && t.dice && t.dice.length) State.g = Model.apply(State.g, { kind: 'roll', value: t.dice[0] }) || State.g;
    }

    function blank(what = '') {
      sees();
      lay();
      say(0, P.mode, what, false);
    }

    function draw(t, why) {
      run++;
      sees();
      lay();
      if (why === 'opened' && ['lobby', 'waiting'].includes(t.phase)) panel(true);
      if (!t.state) {
        say(0, t.phase === 'playing' ? P.lobby.deciding : P.mode, t.phase === 'lobby' ? (t.k.role === 'guest' ? fill(P.lobby.wait_host, { name: t.k.lobby.n || P.panel.friend }) : P.lobby.waiting) : t.phase === 'waiting' ? P.panel.waiting : '', false);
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
      wanted = false;
      face(p);
      roster();
      if (mayReturn()) say(p, P.skip.auto_you, P.bar.back, false);
      else if (thrown) say(p, fill(P.lobby.rolled, { name: nameOf(p), n: g().die }), '', false);
      else say(p, fill(P.panel.their_turn, { name: nameOf(p) }), s.kind === 'friend' && s.gone && !s.away ? (t.size === 2 ? fill(P.lobby.away_two, { name: nameOf(p) }) : P.bar.away) : '', false);
    }

    async function turn() {
      const id = ++run;
      const off = () => id !== run;
      const p = mine();
      face(p);
      roster();
      if (!g().rolled) {
        if (!wanted) {
          invite(p);
          await pressed();
          if (off()) return;
        }
        wanted = true;
        let known = false;
        const others = table().seats.filter((s) => s.kind === 'friend' && s.gone && !s.away);
        F().wait(() => { if (!known && !off()) say(p, T.you, others.length === 1 ? fill(P.panel.waiting_dice, { name: F().nameOf(others[0].seat) }) : P.panel.waiting_dice_all); }, 700);
        const got = await F().roll();
        known = true;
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
        say(p, rolled, T.choose);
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
      const n = F().shown;
      State.g = plain(table().stateAt(n));
      roster();
      const words = F().skip(table().log[n - 1]);
      return words ? told(words) : null;
    }

    function news(e) {
      const p = colour(e.seat);
      const hits = (e.move && e.move.hits) || [];
      if (!hits.length) return '';
      const him = seatAt(hits[0].p);
      return him === F().mine ? fill(P.lobby.captured_you, { name: nameOf(p) }) : fill(P.lobby.captured, { name: nameOf(p), other: nameOf(hits[0].p) });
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
      const rolled = e.seat === F().mine ? fill(T.rolled_you, { n: e.dice[0] }) : fill(P.lobby.rolled, { name: nameOf(p), n: e.dice[0] });
      if (e.move.kind === 'pass') {
        const bust = sixes > 2;
        say(p, bust ? T.three_sixes : rolled, bust ? T.three_sixes_end : T.no_move_bot, false);
        await Fx.wait(bust ? 1000 : 620);
      } else {
        board.raise(p);
        say(p, rolled, news(e) || T.moving, e.move.hits.some((h) => seatAt(h.p) === F().mine));
        await Fx.wait(200);
        if (off()) return;
        await board.go(e.move).ready;
      }
      if (off()) return;
      State.g = plain(state);
      roster();
      if (e.back && words) await told(words);
    }

    async function rolled(seat, thrown) {
      const id = ++run;
      if (!table().state || g().rolled) return;
      const p = colour(seat);
      face(p);
      roster();
      say(p, nameOf(p), T.rolling, false);
      const next = Model.apply(g(), { kind: 'roll', value: thrown[0] });
      if (!next) return;
      State.g = next;
      await dice.roll(thrown[0]).done;
      if (id !== run) return;
      dice.prepare();
      say(p, fill(P.lobby.rolled, { name: nameOf(p), n: thrown[0] }), '', false);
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
        say(0, P.end.unfinished, { split: P.end.split, older: P.end.older }[r.reason] || '');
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
        if (F().myTurn) turn(); else waiting();
      },
      over,
      seats() { if (!State.press && !State.pick && table().state && !F().myTurn) waiting(); else roster(); },
      bars: () => roster(),
      clear: () => blank()
    };

    const setup = (lib) => lib.seatPlanner({
      strings: P, sizes: [2, 3, 4], quick: T.quick_label,
      colours: Object.fromEntries([2, 3, 4].map((n) => [n, SEATS[n].map((p) => colours[p])])),
      tones: Object.fromEntries([2, 3, 4].map((n) => [n, SEATS[n].map((p) => TONE[p].glow)])),
      kept: window.MentriaStore && window.MentriaStore.get('tools', 'ludo_online'),
      keep: (plan) => { if (window.MentriaStore) window.MentriaStore.set('tools', 'ludo_online', plan); }
    });

    const same = () => { const t = table(); return !t || !t.state || F().busy || JSON.stringify(t.state.pos) === JSON.stringify(g().pos); };

    return { view, setup, blank, clock, nameOf, mine, stands, same, rules: Rules, names: Object.fromEntries([2, 3, 4].map((n) => [n, SEATS[n].map((p) => colours[p])])), tones: Object.fromEntries([2, 3, 4].map((n) => [n, SEATS[n].map((p) => TONE[p].glow)])) };
  }

  window.LudoOnline = { create };
})();
