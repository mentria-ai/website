import { hub as pageHub, readCode, tokenIn, takeOver } from './page.js';
import { fill, button, gameRow, ask, copy, why } from './ui.js';
import { rulesFor } from './rules.js';

const $ = (id) => document.getElementById(id);
const IOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const knows = async (url, slug, need) => {
  let html = '';
  try { html = await (await fetch(url, { headers: { accept: 'text/html' } })).text(); } catch (_) { return 'offline'; }
  const m = /<meta name="mentria-play" content="([a-z0-9-]+):(\d+)">/.exec(html);
  return m && m[1] === slug && Number(m[2]) >= need ? 'yes' : 'old';
};

const update = () => new Promise((resolve) => {
  const go = () => {
    const U = window.MentriaUpdate;
    if (U && U.pending) { U.apply(); resolve(true); return true; }
    return false;
  };
  if (go()) return;
  document.addEventListener('mentria:update', () => go());
  if (window.MentriaUpdate) Promise.resolve(window.MentriaUpdate.check()).catch(() => {});
  setTimeout(() => { if (!go()) resolve(false); }, 45000);
});

export const openInvite = async ({ strings: P, gameName, slug, prefix, lang }) => {
  const store = window.MentriaStore;
  const token = tokenIn(location.hash);
  const sub = $('pp-sub');
  const say = (text, ...acts) => { sub.textContent = text; sub.hidden = !text; $('pp-go').replaceChildren(...acts.filter(Boolean)); };
  const home = (text) => { $('pp-name').hidden = true; say(text); };
  if (!token) { if (location.hash.length > 4) home(P.page.bad_link); else location.replace(`${prefix}/play/`); return; }
  const h = pageHub();
  const board = `${prefix}/tools/${slug}/`;
  const go = (id) => { h.close(); location.href = `${board}#t=${id}`; };
  const kept = store.get('play', 'me');
  const profile = store.get('comms', 'profile');
  $('pt-name').value = typeof kept === 'string' ? kept : (profile && profile.name) || '';

  const look = async () => {
    say(P.page.checking);
    h.channel.open();
    const own = window.MentriaPlay.tables().map((t) => h.get('k', t.id)).find((k) => k && k.claim && k.claim.u === token);
    if (own) { say('', button(P.card.open, () => go(own.id), { main: true })); return; }
    const got = await h.peek(token);
    if (got.status === 'offline') { say(P.why.offline, button(P.page.retry, look, { main: true })); return; }
    if (got.status !== 'found') { home(P.why[got.status] || P.why.gone); return; }
    const inv = got.invite;
    if (inv.a.g !== slug) { location.replace(`${prefix}/play/${inv.a.g}/${location.hash}`); return; }
    if (inv.n) $('pp-title').textContent = fill(P.page.invites, { name: inv.n, game: gameName });
    $('pp-name').hidden = false;
    $('pp-home').hidden = !IOS() || !!navigator.standalone;
    const need = Math.max(1, inv.a.v);
    const fresh = await knows(board, slug, need);
    const note = inv.t === 'seat' ? P.page.takes_seat : inv.op ? fill(P.page.has_moved, { name: inv.n || P.panel.friend }) : '';
    const later = button(P.page.not_now, () => { $('pp-name').hidden = true; $('pp-home').hidden = true; const date = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }).format(new Date(inv.until * 1000)); say(fill(P.page.later, { date }), button(P.page.play, look)); });
    const join = async () => {
      store.set('play', 'me', $('pt-name').value.trim().slice(0, 24));
      say(P.panel.opening);
      try { go((await h.claim(token, { name: $('pt-name').value })).id); } catch (e) { say(why(P, e), e.code === 'offline' ? button(P.page.retry, join, { main: true }) : null); }
    };
    if (fresh === 'old') {
      say(note || P.why.update, button(P.page.update, async () => { store.set('play', 'me', $('pt-name').value.trim().slice(0, 24)); say(P.page.updating); if (!(await update())) say(P.why.update, button(P.page.retry, () => location.reload(), { main: true })); }, { main: true }), later);
      return;
    }
    const tip = IOS() && !navigator.standalone ? button(P.panel.copy, async (e) => { const s = e.currentTarget.querySelector('span'); s.textContent = (await copy(location.href)) ? P.panel.copied : P.panel.copy_failed; }, { quiet: true }) : null;
    say(note, button(P.page.play, join, { main: true, props: { id: 'pp-play' } }), later, tip);
  };
  window.addEventListener('hashchange', () => location.reload());
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
  await look();
};

export const showGames = ({ strings: P, names, prefix }) => {
  const play = window.MentriaPlay;
  const h = pageHub();
  const say = (text) => { $('pp-status').textContent = text; $('pp-status').hidden = !text; };
  const list = () => {
    const all = play.tables().filter((t) => names[t.game]);
    $('pp-none').hidden = all.length > 0;
    $('pp-games').hidden = !all.length;
    $('pp-games').replaceChildren(...all.map((t) => gameRow(P, t, {
      gameName: names[t.game],
      onOpen: () => { location.href = `${prefix}/tools/${t.game}/#t=${t.id}`; },
      onRemove: async () => { if (await ask(P.list.confirm_remove, true)) { const gone = h.remove(t.id); list(); await gone; } }
    })));
  };
  let sending = false;
  const send = async () => {
    if (sending) return;
    sending = true;
    for (const g of Object.keys(names)) {
      if (!play.tables(g).some((t) => t.unsent || t.held || t.accepted)) continue;
      const rules = await rulesFor(g).catch(() => null);
      if (rules) await h.catchUp(rules);
    }
    sending = false;
  };
  const fresh = () => { list(); send(); };
  fresh();
  h.on('tables', fresh);
  if (play.tables().some((t) => !t.over || t.recent)) { h.channel.open(); h.watch(); }
  window.addEventListener('storage', (e) => { if (e.key && e.key.startsWith('mentria.store.play.')) list(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) fresh(); });

  $('pp-code').addEventListener('submit', async (e) => {
    e.preventDefault();
    if ($('pp-code-in').value.replace(/[^A-Za-z0-9]/g, '').length === 8) { say(P.why.old); return; }
    say(P.panel.working);
    h.channel.open();
    const got = await readCode(h.channel, $('pp-code-in').value);
    if (got.status !== 'found') { say(got.status === 'offline' ? P.why.offline : P.why.code); return; }
    const seen = await h.peek(got.token);
    if (!seen.invite) { say(P.why[seen.status] || P.why.gone); return; }
    location.href = `${prefix}/play/${seen.invite.a.g}/#p1.${got.token}`;
  });

  $('pp-bring-go').addEventListener('click', async () => {
    say(P.panel.working);
    try {
      const t = await takeOver(h);
      say('');
      $('pp-bring-go').hidden = true;
      $('pp-bring-code').hidden = false;
      $('pp-bring-code').firstElementChild.textContent = `${t.code.slice(0, 5)} ${t.code.slice(5)}`;
      const got = await t.done;
      say(P.move.arrived);
      list();
      location.href = `${prefix}/tools/${got.game}/#t=${got.id}`;
    } catch (err) { say(why(P, err)); $('pp-bring-go').hidden = false; $('pp-bring-code').hidden = true; }
  });
};
