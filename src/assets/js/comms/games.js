import { hub as pageHub } from '../play/page.js';
import { fill, h, button, gameRow, why, noText, ask } from '../play/ui.js';
import { rulesFor } from '../play/rules.js';
import { GAMES as TABLES } from '../play/games.js';
import { b64u, sha256 } from '../play/hash.js';
import { inviteLink } from '../play/invite.js';
import { movedAway } from '../play/move.js';
import { RECORD_KIND } from '../play/seal.js';
import { bond } from '../play/contacts.js';
import { GAMES } from './wire.js';

const NO = 'no';
const HAD = 'l_had';
const WEEK = 7 * 86400000;
const short = (tk) => b64u(sha256(`mentria-play-no-v1|${tk}`)).slice(0, 16);

export const borrowSocket = (ensure) => () => {
  const on = {};
  const fire = (type, e = {}) => { for (const f of [...(on[type] || [])]) f(e); };
  let real = null;
  let state = 0;
  const heard = (e) => fire('message', e);
  const gone = () => { if (state === 3) return; state = 3; if (real) { real.removeEventListener('message', heard); real.removeEventListener('close', gone); } setTimeout(() => fire('close')); };
  Promise.resolve(ensure()).then((ws) => {
    if (state === 3) return;
    if (!ws || ws.readyState !== 1) { gone(); return; }
    real = ws;
    state = 1;
    ws.addEventListener('message', heard);
    ws.addEventListener('close', gone);
    fire('open');
  }, gone);
  return {
    get readyState() { return state; },
    addEventListener: (type, f) => { (on[type] = on[type] || []).push(f); },
    removeEventListener: (type, f) => { on[type] = (on[type] || []).filter((x) => x !== f); },
    send: (text) => { if (state !== 1) throw new Error('closed'); real.send(text); },
    close: () => { const ws = real; gone(); if (ws) { try { ws.close(); } catch (_) { return; } } }
  };
};

export const createGames = ({ strings: P, names, prefix, socket, onList, others = () => false }) => {
  const play = window.MentriaPlay;
  const store = window.MentriaStore;
  play.socket = borrowSocket(socket);
  let hub = null;
  const cards = new Set();
  let shown = 0;
  const start = () => {
    if (hub && !hub.closed) return hub;
    hub = pageHub();
    hub.channel.open();
    hub.on('tables', () => { onList(); for (const c of cards) c.paint(); });
    return hub;
  };
  const board = (g, id) => `${prefix}/tools/${g}/#t=${id}`;
  const open = (g, id) => { if (hub) hub.close(); location.href = board(g, id); };
  const list = () => play.tables().filter((t) => names[t.game]);
  const running = () => list().filter((t) => t.again || (!t.over && !t.stale));

  const mine = (tk) => {
    for (const key of store.list('play')) {
      if (!key.startsWith('k_')) continue;
      const k = store.get('play', key);
      if (!k) continue;
      if (k.claim && k.claim.u === tk) return { k, role: 'guest' };
      if (k.role === 'host' && k.inv && k.tk === tk) return { k, role: 'host' };
    }
    return null;
  };

  const make = async (g, { fp, name }) => {
    const rules = await rulesFor(g);
    const b = fp ? bond(fp) : null;
    const seats = !fp && TABLES[g].seats > 2 ? [{ kind: 'me' }, { kind: 'open' }, { kind: 'open' }, { kind: 'open' }] : undefined;
    const table = await start().host(rules, { seats, first: rules.skip ? 'random' : 0, name, contact: b || undefined });
    try { await table.invite(); } catch (e) { await table.forget(); throw e; }
    const { id, token } = table;
    table.close();
    keepHad(token);
    onList();
    return { id, part: { type: 'game', m: 'table', g, tk: token }, text: `${fill(name ? P.card.text : P.card.text_plain, { game: names[g], name })}\n${inviteLink(location.origin, g, token)}` };
  };

  const marks = (key) => { const v = store.get('play', key); return Array.isArray(v) ? v : []; };
  const refused = () => marks(NO);
  const had = (tk) => marks(HAD).includes(short(tk));
  const keepHad = (tk) => { if (!had(tk)) store.set('play', HAD, marks(HAD).concat(short(tk)).slice(-50)); };

  const render = (el, part, { me, who, fp, ts }) => {
    const box = h('div', { className: 'comms__game', 'data-token': part.tk.slice(0, 8) });
    const art = h('span', { className: 'comms__game-art', 'aria-hidden': 'true' });
    art.innerHTML = `<svg viewBox="0 0 48 48" focusable="false"><use href="#tool-${part.g}"></use></svg>`;
    if (!document.getElementById(`tool-${part.g}`) && window.MentriaToolsPopup) window.MentriaToolsPopup.load();
    const line = h('span', { className: 'comms__game-line', role: 'status' });
    const acts = h('div', { className: 'comms__game-acts' });
    box.append(art, h('div', { className: 'comms__game-mid' }, h('span', { className: 'comms__game-name', text: names[part.g] }), line), acts);
    el.replaceChildren(box);
    let state = '';
    const act = (label, fn, main) => h('button', { type: 'button', className: `m-btn ${main ? 'm-btn--primary' : 'm-btn--ghost'}`, text: label, on: { click: fn } });
    const set = (text, ...buttons) => { const sig = text + buttons.map((b) => b.textContent).join(); if (sig === state) return; state = sig; line.textContent = text; acts.replaceChildren(...buttons); };
    const isOver = (t) => (t.over && t.result ? (t.result.winner === null || (t.many && !t.mine.includes(t.result.winner)) ? P.list.over : fill(t.mine.includes(t.result.winner) ? P.card.won : P.card.lost, { name: t.name || who })) : '');
    const shut = (status) => (status === 'answered' && (me || fp) && others() && !had(part.tk) ? (me ? P.card.elsewhere : P.card.answered) : P.card.closed);
    const heard = `card|${++shown}`;
    let on = null;
    let soon = null;
    const hush = () => { clearTimeout(soon); soon = null; if (on) on.unfollow(heard); on = null; };
    const listen = ({ keys }) => {
      const { channel } = hub;
      if (on === channel) return;
      on = channel;
      channel.follow(heard, { kind: RECORD_KIND, topic: keys.claim.topic, tags: true, authors: [keys.s], onEvent: () => { if (!soon) soon = setTimeout(() => { soon = null; if (box.isConnected) look(true); else hush(); }, 1000); } });
    };
    const look = async (quiet) => {
      if (quiet !== true) set(P.page.checking);
      const got = await start().peek(part.tk);
      if (mine(part.tk)) { paint(); return; }
      if (quiet === true && !on) return;
      if (got.status === 'offline') { if (quiet !== true) set(P.why.offline, act(P.page.retry, look)); return; }
      if (got.status !== 'found') { hush(); set(got.group && !me && !others() ? noText(P, got.status, got.group) : shut(got.status)); return; }
      if (others()) listen(got);
      if (quiet === true) return;
      if (me) { set(P.card.mine); return; }
      invite();
    };
    const invite = (again) => set(again ? P.card.not_now_done : fill(P.card.invites, { name: who }), act(P.page.play, join, true), again ? '' : act(P.page.not_now, notNow));
    const join = async () => {
      set(P.panel.opening);
      try { const got = await start().claim(part.tk, { contact: fp ? bond(fp) || undefined : undefined }); keepHad(part.tk); open(got.game, got.id); } catch (e) { set(e.code === 'answered' && !(e.group && !others()) ? shut(e.code) : why(P, e), e.code === 'offline' ? act(P.page.retry, join, true) : ''); }
    };
    const notNow = async () => {
      hush();
      store.set('play', NO, refused().concat(short(part.tk)).slice(-50));
      invite(true);
      if (fp && bond(fp)) await start().refuse(part.tk, bond(fp));
    };
    const paint = () => {
      const own = mine(part.tk);
      if (own) {
        hush();
        keepHad(part.tk);
        if (own.k.lost) { set(P.why[own.k.lost] || P.card.closed); return; }
        const t = play.tables().find((x) => x.id === own.k.id);
        const text = t && (isOver(t) || (t.status === 'invited' && !t.news ? (t.host ? (t.declined ? P.why.declined : P.card.mine) : P.list.invited) : t.left ? P.list.left : t.opening ? P.list.first_dice : { 'your-turn': P.list.your_turn, 'their-turn': P.list.their_turn, invited: t.host ? P.list.joined : P.list.started, over: P.list.over }[t.status]));
        set(text || P.card.closed, act(P.card.open, () => open(part.g, own.k.id), t && !t.over && !t.left && (t.status === 'your-turn' || (t.status === 'invited' && t.news))));
        return;
      }
      if (movedAway(store, part.tk)) { set(P.card.elsewhere); return; }
      if (Date.now() - ts > WEEK) { set(P.card.closed); return; }
      if (refused().includes(short(part.tk))) { invite(true); return; }
      look();
    };
    const card = { paint: () => { if (!box.isConnected) { hush(); cards.delete(card); return; } if (mine(part.tk)) paint(); } };
    cards.add(card);
    paint();
    return box;
  };

  const group = () => {
    news();
    const open_ = running();
    if (!open_.length) return null;
    return h('div', { className: 'comms__games', id: 'comms-games' }, h('span', { className: 'comms__lbl', text: P.panel.your_games }), h('ul', { className: 'pt-list' }, open_.slice(0, 6).map((t) => gameRow(P, t, { gameName: names[t.game], onOpen: () => open(t.game, t.id) }))));
  };

  window.addEventListener('pageshow', (e) => { if (!e.persisted) return; seen = ''; for (const c of cards) c.paint(); onList(); });

  let seen = '';
  const news = () => {
    const now = list().filter((t) => !t.over || t.recent).map((t) => t.id).join();
    if (now === seen) return;
    seen = now;
    if (now || hub) start().watch().catch(() => { seen = ''; });
  };
  const forget = (id) => start().remove(id);

  return { games: GAMES.filter((g) => names[g]), make, render, group, news, forget, fresh: () => list().filter((t) => t.news && (t.again || (!t.over && t.status !== 'their-turn'))).length, ask, button };
};
