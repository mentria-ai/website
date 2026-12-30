import { hub as pageHub, tokenIn, takeOver } from './page.js';
import { fill, h, button, gameRow, rowText, askRemove, copy, why, noText, joinBlock } from './ui.js';
import { timerText } from './lobby.js';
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
  const play = window.MentriaPlay;
  const token = tokenIn(location.hash);
  const sub = $('pp-sub');
  const say = (text, ...acts) => { sub.textContent = text; sub.hidden = !text; $('pp-go').replaceChildren(...acts.filter(Boolean)); };
  let another = null;
  const home = (text) => {
    for (const id of ['pp-name', 'pp-home']) $(id).hidden = true;
    say(text, h('a', { className: 'pt-btn', href: `${prefix}/tools/${slug}/#friend` }, h('span', { text: P.list.start_own })));
    if (!another) { another = joinBlock(P, { hub: async () => pageHub(), prefix, field: true }); $('pp-another').append(another.el); }
    $('pp-another').hidden = false;
  };
  window.addEventListener('hashchange', () => location.reload());
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
  if (!token) { if (location.hash.length > 4) home(P.page.bad_link); else location.replace(`${prefix}/play/`); return; }
  const hub = pageHub();
  const board = `${prefix}/tools/${slug}/`;
  const go = (id) => { hub.close(); location.href = `${board}#t=${id}`; };
  const kept = store.get('play', 'me');
  const profile = store.get('comms', 'profile');
  $('pt-name').value = typeof kept === 'string' ? kept : (profile && profile.name) || '';

  const mine = (first) => {
    const id = hub.last(first);
    const t = play.tables().find((x) => x.id === id);
    const friend = t && (t.name || '');
    const waiting = !t || (t.status === 'invited' && !t.news);
    const guest = !!t && !t.host && waiting;
    $('pp-title').textContent = guest ? fill(P.page.invites, { name: friend || P.panel.friend, game: gameName }) : waiting ? P.why.own : friend ? fill(P.page.yours, { name: friend }) : P.page.yours_plain;
    say(guest ? fill(P.lobby.wait_host, { name: friend || P.panel.friend }) : waiting ? P.panel.waiting : t.status === 'their-turn' && !t.left ? fill(P.panel.their_turn, { name: friend || P.panel.friend }) : rowText(P, t), button(P.card.open, () => go(id), { main: true }));
  };

  const look = async () => {
    say(P.page.checking);
    hub.channel.open();
    const own = hub.own(token);
    if (own) { mine(own.id); play.follow(() => mine(own.id)).catch(() => {}); return; }
    const got = await hub.peek(token);
    if (got.status === 'offline') { say(P.why.offline, button(P.page.retry, look, { main: true })); return; }
    if (got.status !== 'found') { home(noText(P, got.status, got.group)); return; }
    const inv = got.invite;
    if (inv.a.g !== slug) { location.replace(`${prefix}/play/${inv.a.g}/${location.hash}`); return; }
    if (inv.n) $('pp-title').textContent = fill(P.page.invites, { name: inv.n, game: gameName });
    $('pp-name').hidden = false;
    $('pp-home').hidden = !IOS() || !!navigator.standalone;
    const need = Math.max(1, inv.a.v);
    const fresh = await knows(board, slug, need);
    const note = inv.t === 'seat' ? P.page.takes_seat : inv.op ? fill(P.page.has_moved, { name: inv.n || P.panel.friend }) : inv.size > 2 ? timerText(P, inv.a.w) : '';
    const later = button(P.page.not_now, () => { $('pp-name').hidden = true; $('pp-home').hidden = true; const date = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }).format(new Date(inv.until * 1000)); say(fill(P.page.later, { date }), button(P.page.play, look)); });
    const join = async () => {
      store.set('play', 'me', $('pt-name').value.trim().slice(0, 24));
      say(P.panel.opening);
      try { go((await hub.claim(token, { name: $('pt-name').value })).id); } catch (e) { if (['gone', 'answered'].includes(e.code)) home(why(P, e)); else say(why(P, e), e.code === 'offline' ? button(P.page.retry, join, { main: true }) : null); }
    };
    if (fresh === 'old') {
      say(note || P.why.update, button(P.page.update, async () => { store.set('play', 'me', $('pt-name').value.trim().slice(0, 24)); say(P.page.updating); if (!(await update())) say(P.why.update, button(P.page.retry, () => location.reload(), { main: true })); }, { main: true }), later);
      return;
    }
    const tip = IOS() && !navigator.standalone ? button(P.panel.copy, async (e) => { const s = e.currentTarget.querySelector('span'); s.textContent = (await copy(location.href)) ? P.panel.copied : P.panel.copy_failed; }, { quiet: true }) : null;
    say(note, button(P.page.play, join, { main: true, props: { id: 'pp-play' } }), later, tip);
  };
  await look();
};

export const showGames = ({ strings: P, names, prefix }) => {
  const play = window.MentriaPlay;
  const hub = pageHub();
  const say = (text) => { $('pp-status').textContent = text; $('pp-status').hidden = !text; };
  const list = () => {
    const all = play.tables().filter((t) => names[t.game]);
    $('pp-none').hidden = all.length > 0;
    $('pp-games').hidden = !all.length;
    $('pp-games').replaceChildren(...all.map((t) => gameRow(P, t, {
      gameName: names[t.game],
      onOpen: () => { location.href = `${prefix}/tools/${t.game}/#t=${t.id}`; },
      onRemove: async () => { if (await askRemove(P, t)) { const gone = hub.remove(t.id); list(); await gone; } }
    })));
  };
  let sending = false;
  const send = async () => {
    if (sending) return;
    sending = true;
    for (const g of Object.keys(names)) {
      if (!play.tables(g).some(play.sends)) continue;
      const rules = await rulesFor(g).catch(() => null);
      if (rules) await hub.catchUp(rules);
    }
    sending = false;
  };
  const fresh = () => { list(); send(); };
  fresh();
  hub.on('tables', fresh);
  if (play.tables().some((t) => !t.over || t.recent)) { hub.channel.open(); hub.watch(); }
  window.addEventListener('storage', (e) => { if (e.key && e.key.startsWith('mentria.store.play.')) list(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) fresh(); });

  $('pp-join').append(joinBlock(P, { hub: async () => hub, prefix, id: 'pp-code-in', field: true }).el);

  $('pp-bring-go').addEventListener('click', async () => {
    say(P.panel.working);
    try {
      const t = await takeOver(hub);
      say('');
      $('pp-bring-go').hidden = true;
      $('pp-bring-about').hidden = true;
      $('pp-bring-code').hidden = false;
      $('pp-bring-code').firstElementChild.textContent = `${t.code.slice(0, 5)} ${t.code.slice(5)}`;
      const got = await t.done;
      say(P.move.arrived);
      list();
      location.href = `${prefix}/tools/${got.game}/#t=${got.id}`;
    } catch (err) { say(why(P, err)); $('pp-bring-go').hidden = $('pp-bring-about').hidden = false; $('pp-bring-code').hidden = true; }
  });
};
