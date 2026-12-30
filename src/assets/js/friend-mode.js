(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const say = (text, vars) => String(text).replace(/\{(\w+)\}/g, (all, k) => (vars[k] === undefined ? all : vars[k]));

  function create({ rules, strings: P, name, prefix, online, show, changed, announce, unfocus, mount }) {
    const play = window.MentriaPlay;
    const slug = rules.id;
    const game = play.game(rules);
    const strip = $('ask');
    const waved = new Set();
    let friend = null;
    let loading = null;
    let turn = 0;

    const markOf = (t) => `${t.id}|${t.steps}|${t.status}|${t.again}`;
    const waiting = () => (online() ? null : play.waitingFor(slug).find((t) => !waved.has(markOf(t))) || null);
    const current = () => (friend && friend.table ? friend.table.id : '');

    function load() {
      if (friend) return Promise.resolve(friend);
      if (!loading) {
        loading = import('/assets/js/play/friend.js').then((lib) => {
          friend = lib.mountFriend({ rules, game, root: $('friend-panel'), strings: P, gameName: name, prefix, unfocus, ...mount(lib) });
          return friend;
        });
        loading.catch(() => { loading = null; });
      }
      return loading;
    }

    function words(t) {
      if (t.status === 'invited') return t.host ? P.ask.joined_plain : P.ask.started;
      if (t.again) return t.many ? P.ask.again_many : say(P.ask.again, { name: t.name || P.panel.friend });
      return t.name ? say(P.ask.turn, { name: t.name }) : P.ask.turn_plain;
    }

    const beside = () => [...strip.parentNode.children].filter((e) => e !== strip);

    function ask(d) {
      const t = friend && friend.table;
      const next = waiting();
      const again = t && t.phase === 'over' && t.offered('again') >= 0 && !t.asked('again');
      const kind = next ? 'turn' : again ? 'again' : '';
      const held = strip.contains(document.activeElement);
      const under = beside().some((e) => e.contains(document.activeElement));
      strip.hidden = !kind;
      for (const e of beside()) e.inert = !!kind;
      strip.dataset.kind = kind;
      strip.dataset.id = next ? next.id : '';
      $('btn-accept').textContent = next ? P.card.open : P.ask.accept;
      $('btn-decline').textContent = next ? P.page.not_now : P.ask.decline;
      const text = next ? words(next) : again ? say(P.ask.again, { name: friend.nameOf(t.offered('again')) }) : '';
      if ($('ask-text').textContent !== text) {
        $('ask-text').textContent = text;
        if (text) announce(text);
      }
      if (!kind && held) unfocus();
      else if (kind && under) $('btn-accept').focus({ preventScroll: true });
      if (d && d.declined && d.kind === 'again') show(say(P.ask.again_declined, { name: d.name || (t && t.size === 2 && friend.nameOf(1 - friend.mine)) || P.panel.friend }));
      changed();
    }

    function wave() {
      for (const t of play.waitingFor(slug)) waved.add(markOf(t));
      if (!strip.hidden) ask();
    }

    async function enter(id, note) {
      const mine = ++turn;
      let F;
      try { F = await load(); } catch (_) {
        if (mine === turn && online()) show(P.why.offline);
        return;
      }
      if (mine === turn && online()) await F.enter(id, note);
    }

    function quit() {
      turn++;
      if (friend) friend.quit();
      wave();
      keepUp();
    }

    const heard = () => ask();
    function keepUp() { play.follow(heard).catch(() => {}); }

    async function answer(yes) {
      const { kind, id } = strip.dataset;
      if (kind === 'turn') { if (yes) go(id); else wave(); } else if (kind && friend) await friend.answer(kind, yes);
    }

    async function another(sure, panel) {
      const t = friend && friend.table;
      if (!t) { panel(); return; }
      if (!t.result && ['waiting', 'lobby', 'playing'].includes(t.phase)) {
        const who = t.phase !== 'playing' ? t.invited : t.size === 2 ? friend.nameOf(1 - friend.mine) : '';
        if (!(await sure(who ? say(P.ask.kept, { name: who }) : P.ask.kept_plain, { ok: P.ask.another, cancel: P.ask.keep })) || friend.table !== t) return;
      }
      friend.leave();
    }

    async function resign(sure, question) {
      const t = online() && friend ? friend.table : null;
      if (!t || !t.state || t.result || t.size !== 2) return;
      if (!(await sure(say(question || P.ask.resign, { name: friend.nameOf(1 - friend.mine) }), { ok: P.ask.resign_ok })) || friend.table !== t || t.result) return;
      friend.resign();
    }

    let go = () => {};
    function begin(enterOnline) {
      go = enterOnline;
      $('btn-accept').addEventListener('click', (e) => { e.stopPropagation(); answer(true); });
      $('btn-decline').addEventListener('click', (e) => { e.stopPropagation(); answer(false); });
      const kind = play.wire({ rules, prefix, go, current });
      ask();
      keepUp();
      return kind;
    }

    return { load, enter, quit, wave, ask, begin, another, resign, waiting: () => play.waiting(slug), get friend() { return friend; }, get table() { return friend ? friend.table : null; } };
  }

  window.FriendMode = { create, say };
})();
