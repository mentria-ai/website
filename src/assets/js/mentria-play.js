((root) => {
  'use strict';
  if (root.MentriaPlay) return;
  const NS = 'play';
  const DAY = 86400000;
  const ID = /^[A-Za-z0-9_-]{22}$/;

  const describe = (id, k, l, now, contact) => {
    const kept = l || {};
    const m = kept.m || {};
    const hint = kept.hint && (kept.hint.joined ? !k.start : kept.hint.n > (m.steps || 0)) ? kept.hint : null;
    const mine = k.me || [];
    const seats = k.start ? k.start.s : [];
    const names = seats.filter((x, i) => !mine.includes(i) && x.g >= 0).map((x) => x.n);
    const over = !!m.over || !!m.given || !!(hint && (hint.t === -1 || hint.given));
    const turn = hint ? hint.t : m.turn;
    const at = Math.max((kept.t && kept.t.moved) || 0, k.at || 0, (hint && hint.at) || 0);
    const con = k.con && (k.con.sure || !k.start) && contact ? contact(k.con.fp) : null;
    return {
      id, game: k.g, name: (con && con.name) || names[0] || (k.lobby && k.lobby.n) || '', names, over, at, mine,
      status: !k.start ? 'invited' : over ? 'over' : mine.includes(turn) ? 'your-turn' : 'their-turn',
      steps: hint ? hint.n : m.steps || 0, result: m.result || null, news: !!hint, unsent: !!(kept.t && (kept.t.unsent || kept.t.due)),
      stale: !over && now - at > 30 * DAY, contact: k.con ? k.con.fp : null
    };
  };

  const rank = (t) => (t.over ? 3 : t.stale ? 2.5 : t.status === 'your-turn' || t.news ? 0 : t.status === 'invited' ? 1 : 2);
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
      out.push(describe(id, k, store.get(NS, 'l_' + id), Date.now(), contactOf));
    }
    return order(out);
  };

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

  const flush = async (g, current) => {
    for (const t of g.tables().filter((x) => x.unsent && x.id !== current())) {
      try {
        const h = await hub();
        const table = await h.load(g.rules, t.id, { quiet: true });
        const done = () => { if (table.quiet) table.close(); };
        table.on('link', () => { if (!table.due) setTimeout(done, 1000); });
        setTimeout(done, 60000);
      } catch (_) { continue; }
    }
  };

  root.MentriaPlay = {
    game, tables, flush, describe, order, arrival, contactOf, load, hub,
    waiting: (id) => tables(id).filter((t) => !t.over && !t.stale && (t.status === 'your-turn' || t.news)).length,
    takeOver: async () => { const m = await load(); return m.takeOver(await m.hub()); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
