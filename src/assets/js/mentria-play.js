((root) => {
  'use strict';
  if (root.MentriaPlay) return;
  const NS = 'play';
  const DAY = 86400000;
  const ID = /^[A-Za-z0-9_-]{22}$/;

  const together = (names) => {
    const list = names.filter(Boolean);
    if (list.length < 2) return list[0] || '';
    try { return new Intl.ListFormat((root.document && root.document.documentElement.lang) || undefined, { type: 'conjunction' }).format(list); } catch (_) { return list.join(', '); }
  };

  const describe = (id, k, l, now, contact) => {
    const kept = l || {};
    const m = kept.m || {};
    const steps = m.steps || 0;
    const h = kept.hint || null;
    const seat = (v) => Number.isInteger(v) && v >= 0;
    const hint = h && (h.joined ? !k.start : h.n > steps || (h.again && !k.then) || (!!k.start && h.n === steps && !m.over && !seat(m.turn) && (seat(h.t) || h.opening))) ? h : null;
    const mine = k.me || [];
    const seats = k.start ? k.start.s : [];
    const names = seats.filter((x, i) => !mine.includes(i) && x.g >= 0).map((x) => x.n);
    const lifted = !!hint && !hint.again && !!m.result && m.result.reason === 'unfinished';
    const over = (!!m.over && !lifted) || !!m.given || !!(hint && (hint.t === -1 || hint.given));
    const again = over && !k.then && !!(m.again || (hint && hint.again));
    const turn = hint ? hint.t : m.turn;
    const at = Math.max((kept.t && kept.t.moved) || 0, k.at || 0, (hint && hint.at) || 0);
    const stale = !over && now - at > 30 * DAY;
    const left = !over && !!(h && k.start ? h.left : m.left);
    const status = !k.start ? 'invited' : over ? 'over' : mine.includes(turn) || (hint && hint.opening) ? 'your-turn' : 'their-turn';
    const con = k.con && (k.con.sure || !k.start) && contact ? contact(k.con.fp) : null;
    return {
      id, game: k.g, many: seats.length > 2 || (!k.start && ((k.plan && k.plan.length > 2) || (!!k.lobby && k.lobby.size > 2))), name: (con && con.name) || together(names) || (typeof k.nick === 'string' && k.nick) || (k.lobby && k.lobby.n) || '', names, over, at, mine, host: k.role === 'host',
      status, steps: hint ? hint.n : steps, result: m.result || null, news: !!hint, again, accepted: again && !!k.next, held: !!(m.held || kept.opDue || k.go), unsent: !!(kept.t && (kept.t.unsent || kept.t.due)),
      recent: now - at < 8 * DAY,
      stale, left, opening: !!(hint && hint.opening), declined: !k.start && !!(h && h.declined && !h.joined), due: !over && !stale && !left && !!m.owed && !!kept.t && now - (kept.t.copy || kept.t.moved || now) >= 7 * DAY, claimed: !over && !!k.re && !!kept.claimed && !kept.claimed.tried, contact: k.con ? k.con.fp : null
    };
  };

  const rank = (t) => (t.again ? 0 : t.over ? 3 : t.stale ? 2.5 : t.left ? 2 : t.status === 'your-turn' || (t.status === 'invited' && t.news) ? 0 : t.status === 'invited' ? 1 : 2);
  const order = (list) => list.sort((a, b) => rank(a) - rank(b) || b.at - a.at);

  const contactOf = (fp) => {
    const list = root.MentriaStore ? root.MentriaStore.get('comms', 'contacts') : null;
    const c = Array.isArray(list) ? list.find((x) => x && x.fp === fp) : null;
    return c ? { fp: c.fp, name: String(c.name || '').trim() } : null;
  };

  const tables = (game) => {
    const store = root.MentriaStore;
    if (!store) return [];
    const out = [];
    for (const key of store.list(NS)) {
      const id = key.slice(2);
      if (key.slice(0, 2) !== 'k_' || !ID.test(id)) continue;
      const k = store.get(NS, key);
      if (!k || typeof k !== 'object' || k.lost || (game && k.g !== game)) continue;
      try { out.push(describe(id, k, store.get(NS, 'l_' + id), Date.now(), contactOf)); } catch (_) { continue; }
    }
    return order(out);
  };

  const waitingFor = (id) => tables(id).filter((t) => t.again || (!t.over && !t.stale && !t.left && (t.status === 'your-turn' || (t.status === 'invited' && t.news))));
  const sends = (t) => t.unsent || t.held || t.accepted || t.due || t.opening || t.claimed;

  let page = null;
  const load = () => {
    if (!page) page = import('/assets/js/play/page.js').catch((e) => { page = null; throw e; });
    return page;
  };
  const hub = () => load().then((m) => m.hub());

  const arrival = (loc) => {
    const hash = String(loc.hash || '');
    const t = /^#t=([A-Za-z0-9_-]{22})$/.exec(hash);
    if (t) return { kind: 'table', id: t[1] };
    if (hash === '#friend') return { kind: 'start' };
    const p = /^#p1\.([A-Za-z0-9_-]{64})$/.exec(hash);
    if (p) return { kind: 'invite', token: p[1] };
    const room = new URLSearchParams(loc.search || '').get('room');
    if (room && room.replace(/[^A-Za-z0-9]/g, '').length >= 6) return { kind: 'old-invite' };
    return { kind: 'none' };
  };

  const game = (rules) => ({
    rules,
    tables: () => tables(rules.id),
    host: async (o) => (await hub()).host(rules, o),
    peek: async (token) => {
      const got = await (await hub()).peek(token);
      const inv = got.invite;
      if (!inv) return { status: got.status };
      if (inv.a.g !== rules.id) return { status: 'gone' };
      const info = { name: inv.n, game: inv.a.g, options: inv.a.o, first: inv.a.f, moved: !!inv.op, until: inv.until * 1000, again: inv.t === 'seat' };
      return { status: got.status === 'found' && inv.a.v > rules.v ? 'update' : got.status, invite: info };
    },
    join: async (token, o) => { const h = await hub(); const { id } = await h.claim(token, o); return h.load(rules, id); },
    open: async (id) => (await hub()).load(rules, id),
    arrive: async () => {
      const a = arrival(root.location);
      if (a.kind === 'old-invite' || a.kind === 'invite') root.history.replaceState(null, '', root.location.pathname);
      if (a.kind !== 'table') return a;
      try { return { kind: 'table', table: await (await hub()).load(rules, a.id) }; } catch (e) {
        root.history.replaceState(null, '', root.location.pathname);
        return { kind: 'none', gone: a.id, reason: e.code || 'error' };
      }
    }
  });

  const flush = (g, current = () => '') => {
    const go = async () => {
      if (!g.tables().some((t) => sends(t) && t.id !== current())) return;
      try { await (await hub()).catchUp(g.rules, current()); } catch (_) { return; }
    };
    root.addEventListener('online', go);
    root.addEventListener('pageshow', (e) => { if (e.persisted) go(); });
    root.document.addEventListener('visibilitychange', () => { if (root.document.visibilityState === 'visible') go(); });
    return go();
  };

  let sending = null;
  const send = (h) => {
    const list = () => tables().filter((t) => sends(t) && !h.open.has(t.id));
    if (!sending && list().length) {
      sending = (async () => {
        const { rulesFor } = await import('/assets/js/play/rules.js');
        for (const g of new Set(list().map((t) => t.game))) { const rules = await rulesFor(g); if (rules) await h.catchUp(rules); }
      })().catch(() => {}).then(() => { sending = null; });
    }
    return sending || Promise.resolve();
  };

  const heard = new WeakMap();
  const follow = async (fn) => {
    if (!tables().some((t) => !t.over || t.recent)) return;
    const h = await hub();
    const fns = heard.get(h) || new Set();
    if (!heard.has(h)) h.on('tables', () => { send(h); });
    heard.set(h, fns);
    if (!fns.has(fn)) { fns.add(fn); h.on('tables', fn); }
    await h.news();
    fn();
    await h.watch();
    send(h);
  };

  const wire = ({ rules, prefix, go, current }) => {
    const { location: at } = root;
    const read = () => {
      const a = arrival(at);
      if (a.kind === 'invite') at.replace(`${prefix}/play/${rules.id}/${at.hash}`);
      else if (a.kind === 'table' && a.id !== current()) go(a.id);
      else if (a.kind === 'start') { root.history.replaceState(null, '', at.pathname + at.search); go(null); }
      return a;
    };
    const first = read();
    root.addEventListener('hashchange', read);
    const worker = root.navigator && root.navigator.serviceWorker;
    if (worker) worker.addEventListener('message', (e) => { const d = e.data || {}; if (d.type === 'open-play' && ID.test(d.id || '') && d.id !== current()) go(d.id); });
    flush(game(rules), () => current() || (first.kind === 'table' ? first.id : ''));
    return first.kind;
  };

  root.MentriaPlay = {
    game, wire, together, tables, flush, follow, waitingFor, sends, send, describe, order, arrival, contactOf, load, hub,
    waiting: (id) => waitingFor(id).length,
    takeOver: async () => { const m = await load(); return m.takeOver(await m.hub()); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
