import { ALERTS_ON } from './page.js';
import { inviteIn } from './invite.js';
import { Scanner } from './scan.js';
import { fill, h, button, cap, together as listed } from './dom.js';
import { lobbyView, seatName } from './lobby.js';

export { fill, h, button };

const inSafariTab = () => !navigator.standalone && !matchMedia('(display-mode: standalone)').matches && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

const scripts = new Map();
export const loadScript = (src) => {
  if (!scripts.has(src)) scripts.set(src, new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { scripts.delete(src); no(new Error(src)); }; document.head.append(s); }));
  return scripts.get(src);
};

export const drawQr = async (canvas, text) => {
  if (typeof window.qrcodegen === 'undefined') await loadScript('/assets/js/qrcode.js');
  const q = window.qrcodegen.QrCode.encodeText(text, window.qrcodegen.QrCode.Ecc.LOW);
  const cell = 5;
  const edge = 4;
  canvas.width = canvas.height = (q.size + edge * 2) * cell;
  const g = canvas.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#0a0a0a';
  for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.getModule(x, y)) g.fillRect((x + edge) * cell, (y + edge) * cell, cell, cell);
};

export const copy = async (text) => { try { await navigator.clipboard.writeText(text); return true; } catch (_) { return false; } };

export const share = async (title, text, url) => {
  if (!navigator.share) return 'none';
  try { await navigator.share({ title, text, url }); return 'shared'; } catch (e) { return e && e.name === 'AbortError' ? 'closed' : 'none'; }
};

export const ask = async (text, act, more) => {
  if (!window.mentriaConfirm) return true;
  try { return await window.mentriaConfirm(text, { danger: true, act, ...more }); } catch (_) { return false; }
};

export const askTakeBack = (P) => ask(P.panel.confirm_take_back, '', { ok: P.panel.take_back, keep: 'keep_invite' });
export const askRemove = (P, t) => {
  if (t.host && t.status === 'invited' && !t.news) return askTakeBack(P);
  const L = P.list;
  const name = t.many ? '' : t.name;
  const text = t.over || t.left || t.status === 'invited' ? (name ? L.confirm_remove_friend : L.confirm_remove) : t.many ? L.confirm_remove_running_many : name ? L.confirm_remove_running : L.confirm_remove_running_plain;
  return ask(fill(text, { name }), 'remove', { ok: L.remove });
};

export const noText = (P, code, group) => {
  if (!group) return P.why[code] || P.why.gone;
  const key = group.started ? 'table_started' : 'table_full';
  return group.name ? fill(P.why[key], { name: group.name }) : P.why[`${key}_plain`];
};
export const why = (P, e) => (e && e.group ? noText(P, e.code, e.group) : P.why[(e && e.code) || ''] || P.why.offline);

export const friendOf = (table) => {
  const list = table.seats.filter((s) => s.kind === 'friend');
  return list[0] || null;
};

export const reasonText = (P, r, name) => {
  if (!r) return '';
  const known = { unfinished: P.end.unfinished, split: P.end.split, older: P.end.older, length: P.end.unfinished, 'seat-taken': P.why['seat-taken'], gone: P.why.gone, agreed: P.end.agreed, left: P.end.left };
  return fill(known[r.reason] || '', { name });
};

export const rowText = (P, t) => (t.held ? P.panel.not_sent : t.again ? (t.many ? P.ask.again_many : fill(P.ask.again, { name: t.name || P.panel.friend })) : t.left ? P.list.left : t.opening ? P.list.first_dice : t.declined ? P.list.declined : t.news && t.status === 'invited' ? (t.host ? P.list.joined : P.list.started) : { invited: P.list.invited, 'your-turn': P.list.your_turn, 'their-turn': P.list.their_turn, over: P.list.over }[t.status]);

const dayOf = (at) => {
  const d = new Date(at);
  const today = d.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(document.documentElement.lang || undefined, today ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' }).format(d);
};

export const gameRow = (P, t, { gameName, onOpen, onRemove }) => {
  const mine = t.again || (!t.over && !t.left && (t.status === 'your-turn' || (t.status === 'invited' && t.news)));
  const name = t.name || (t.status === 'invited' ? P.panel.invite_sent : P.panel.friend);
  return h('li', { className: `pt-row${mine ? ' is-mine' : ''}` },
    h('button', { type: 'button', className: 'pt-row-open', on: { click: () => onOpen(t) } }, h('span', { className: 'pt-row-name', text: gameName ? `${gameName} \u00b7 ${name}` : name }), h('span', { className: 'pt-row-state', text: t.at ? `${rowText(P, t)} \u00b7 ${dayOf(t.at)}` : rowText(P, t) })),
    onRemove ? h('button', { type: 'button', className: 'pt-x', 'aria-label': `${P.list.remove}: ${name}`, title: P.list.remove, on: { click: () => onRemove(t) } }, h('span', { 'aria-hidden': 'true', text: '\u00d7' })) : null);
};

export const joinBlock = (P, { hub, prefix = '', id = 'pt-invite', field = false }) => {
  const J = P.join;
  let mode = '';
  let busy = false;
  const video = h('video', { className: 'pt-cam', muted: true, playsInline: true, hidden: true, 'aria-hidden': 'true' });
  const note = h('p', { className: 'pt-note', role: 'status' });
  const input = h('input', { className: 'pt-input pt-input--join', id, maxLength: 600, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, lang: 'en', enterKeyHint: 'go', placeholder: 'ABCDE 23456' });
  const form = h('form', { className: 'pt-field', on: { submit: (e) => { e.preventDefault(); if (mode === 'camera') show(''); open(input.value); } } }, h('label', { htmlFor: id, text: J.field }), h('div', { className: 'pt-line' }, input, h('button', { type: 'submit', className: 'pt-btn pt-btn--on' }, h('span', { text: J.open }))));
  const say = (text = '') => { if (note.textContent !== text) note.textContent = text; };

  const open = async (text) => {
    if (busy) return;
    busy = true;
    say(P.panel.working);
    try {
      const got = await (await hub()).find(text);
      if (got.no) say(J[got.no] || noText(P, got.no, got.group));
      else { say(P.page.checking); location.href = got.id ? `${prefix}/tools/${got.game}/#t=${got.id}` : `${prefix}/play/${got.game}/#p1.${got.token}`; }
    } catch (_) { say(P.why.offline); }
    busy = false;
  };

  const scanner = new Scanner(video, {
    loadScript,
    onText: (text) => {
      if (!inviteIn(text, { link: true })) { say(J.other); return; }
      show('');
      if (navigator.vibrate) navigator.vibrate(40);
      open(text);
    },
    onEnd: (code) => { show(code && !field ? 'paste' : ''); say(code ? J[code] : ''); }
  });
  const seen = new IntersectionObserver((list) => { if (mode === 'camera' && !list[list.length - 1].isIntersecting) { show(''); say(); } });
  window.addEventListener('pageshow', (e) => { if (e.persisted) say(); });

  const show = (next) => {
    const was = mode;
    mode = next;
    if (was === 'camera' && next !== 'camera') { scanner.stop(); seen.disconnect(); }
    video.hidden = next !== 'camera';
    el.classList.toggle('is-cam', next === 'camera');
    form.hidden = !field && next !== 'paste';
    scan.lastChild.textContent = next === 'camera' ? J.stop : J.scan;
    if (paste) paste.setAttribute('aria-expanded', String(next === 'paste'));
  };
  const start = async () => {
    show('camera');
    say(J.starting);
    video.scrollIntoView({ block: 'nearest' });
    try { if (await scanner.start()) { say(J.aim); seen.observe(video); } } catch (e) { show(field ? '' : 'paste'); say(J[e.code]); }
  };
  const scan = button(J.scan, () => { if (mode === 'camera') { show(''); say(); } else start(); }, { icon: 'camera', props: { id: `${id}-scan` } });
  const paste = field ? null : button(J.paste, () => { show(mode === 'paste' ? '' : 'paste'); say(); if (mode === 'paste') input.focus({ preventScroll: true }); }, { props: { id: `${id}-paste` } });
  const el = h('div', { className: 'pt-join' }, h('div', { className: 'pt-acts' }, scan, paste), video, note, form);
  show('');
  return { el, close: () => { if (mode) show(''); say(); } };
};

export const mountPanel = (root, { play, game, strings: P, gameName, sides, prefix = '', board = null, onTable, onList = () => {}, onNews = () => {}, onSay = () => {}, unfocus = () => {}, sideOf, setup = null, colours = null, tones = null, together = false }) => {
  const S = P.panel;
  let table = null;
  let off = [];
  let view = '';
  let side = sides ? sides[0].value : undefined;
  let busy = '';
  let failed = '';
  let told = '';
  let invite = null;
  let extra = '';
  let codeInfo = null;
  let sentTo = '';
  const store = window.MentriaStore;
  const nameNow = () => { const mine = store.get('play', 'me'); if (typeof mine === 'string') return mine; const p = store.get('comms', 'profile'); return p && typeof p.name === 'string' ? p.name : ''; };

  play.words = (t) => { const f = friendOf(t); return { title: gameName, body: fill(P.alerts.moved, { name: (f && f.name) || S.friend }), url: `${prefix}/tools/${t.k.g}/#t=${t.id}`, id: t.id }; };

  const join = joinBlock(P, { hub: () => play.hub(), prefix });
  const status = h('p', { className: 'pt-status', role: 'status' }, h('i', { className: 'pt-led', 'aria-hidden': 'true' }), h('span'));
  const body = h('div', { className: 'pt-body' });
  root.classList.add('pt');
  root.replaceChildren(status, body);

  const say = (kind, text) => { status.hidden = !text; status.firstChild.className = `pt-led${kind ? ` is-${kind}` : ''}`; if (status.lastChild.textContent !== text) status.lastChild.textContent = text; };
  const run = async (label, fn) => {
    if (busy) return undefined;
    busy = label || S.working;
    failed = '';
    told = '';
    draw();
    try { return await fn(); } catch (e) { failed = why(P, e); return undefined; } finally { busy = ''; draw(); }
  };

  const nameField = () => {
    const input = h('input', { className: 'pt-input', id: 'pt-name', maxLength: 24, autocomplete: 'nickname', placeholder: S.name_ph, value: nameNow(), enterKeyHint: 'go', on: { change: () => { store.set('play', 'me', input.value.trim().slice(0, 24)); }, keydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); makeLink(); } } } });
    return h('div', { className: 'pt-field' }, h('label', { htmlFor: 'pt-name', text: S.your_name }), input);
  };

  const hosted = async () => {
    const input = root.querySelector('#pt-name');
    if (input) store.set('play', 'me', input.value.trim().slice(0, 24));
    const plan = setup ? setup.plan() : sideOf ? sideOf(side) : {};
    const t = await game.host({ name: input ? input.value : nameNow(), ...plan });
    set(t);
    onTable(t, 'new');
    return t;
  };

  const makeLink = () => run(S.making, async () => { if (!table) await hosted(); invite = await table.invite(); extra = ''; });

  const toContact = (fp, name) => run(S.sending, async () => {
    await loadScript('/assets/js/mentria-identity.js');
    const C = await import('./contacts.js');
    if ((await C.unlock()) !== 'open') { failed = P.why.locked; return; }
    const { sendCard } = await import('../comms/direct.js');
    if (!table) await hosted();
    if (table.size > 2 && !invite) invite = await table.invite();
    const { game: g, token, url } = table.size > 2 ? { game: table.k.g, token: table.token, url: invite.url } : await table.inviteContact(C.bond(fp));
    const me = C.profileName() || nameNow();
    const text = `${fill(me ? P.card.text : P.card.text_plain, { game: gameName, name: me })}\n${url}`;
    const r = await sendCard({ channel: table.hub.channel, contact: C.contact(fp), text, part: { type: 'game', m: 'table', g, tk: token } });
    invite = await table.invite();
    sentTo = r.sent ? name : '';
    if (!r.sent) failed = P.why.card; else if (board) board.show();
  });

  const contactsBlock = () => {
    const list = store.get('comms', 'contacts');
    const people = (Array.isArray(list) ? list : []).filter((c) => c && c.pub && c.fp);
    if (!people.length) return h('p', { className: 'pt-note' }, h('a', { href: `${prefix}/comms/`, text: store.get('identity', 'vault') ? S.comms_empty : S.comms_setup }));
    const unread = store.get('comms', 'unread') || {};
    const at = (c) => Math.max(Number(c.addedAt) || 0, (unread[c.fp] && unread[c.fp].lastTs) || 0);
    people.sort((a, b) => at(b) - at(a));
    const shown = extra === 'people' ? people : people.slice(0, 3);
    return h('div', { className: 'pt-people', role: 'group', 'aria-label': S.invite_comms },
      h('p', { className: 'pt-label', text: S.invite_comms }),
      shown.map((c) => button(c.name || c.fp, () => toContact(c.fp, c.name || c.fp), { props: { disabled: !!busy } })),
      people.length > shown.length ? button(S.more, () => { extra = 'people'; draw(); }, { quiet: true }) : null);
  };

  const live = (t) => t.again || (!t.over && !t.stale);
  let above = false;
  const games = (label, list, all, more = '') => (list.length ? h('div', { className: `pt-games${more}` }, h('p', { className: 'pt-label', text: label }), h('ul', { className: 'pt-list' }, list.map((t) => gameRow(P, t, { onOpen: openTable, onRemove: removeTable }))), all ? h('p', { className: 'pt-note pt-all' }, h('a', { href: `${prefix}/play/`, text: P.page.see_all })) : null) : null);
  const lists = () => {
    const list = game.tables();
    const open = list.filter(live);
    const rest = list.filter((t) => !live(t)).slice(0, 5);
    return above && open.length ? [games(S.your_games, open.slice(0, 4), true, ' pt-games--top'), games(P.list.over, rest, false)] : [null, games(S.your_games, open.concat(rest), true)];
  };

  const openTable = (t) => run(S.opening, async () => { const got = await game.open(t.id); set(got); onTable(got, 'opened'); });
  const removeTable = async (t) => {
    if (!(await askRemove(P, t))) return;
    await run('', async () => { await (await play.hub()).remove(t.id); });
  };

  const startView = () => { const [first, below] = lists(); return [
    first, first && h('p', { className: 'pt-label', text: P.list.start }),
    setup ? setup.el : sides ? h('div', { className: 'pt-field' }, h('span', { className: 'pt-label', id: 'pt-side', text: S.you_play }), h('div', { className: 'pt-seg', role: 'group', 'aria-labelledby': 'pt-side' }, sides.map((x) => h('button', { type: 'button', 'aria-pressed': String(side === x.value), className: side === x.value ? 'is-on' : '', on: { click: () => { side = x.value; draw(); } } }, h('span', { text: cap(x.label) }))))) : null,
    nameField(),
    button(S.send_link, makeLink, { main: true, props: { disabled: !!busy, id: 'pt-send' } }),
    contactsBlock(),
    h('div', { className: 'pt-invited' }, h('p', { className: 'pt-label', text: P.join.title }), join.el),
    below,
    h('details', { className: 'pt-how' }, h('summary', {}, `${P.privacy} `, h('span', { text: P.how })), h('p', { text: P.privacy_more }))
  ]; };

  const backButton = () => button(S.back, leave, { icon: 'back', props: { id: 'pt-back' } });

  const awayView = () => [h('p', { className: 'pt-note', text: table.elsewhere === 'tab' ? P.why['other-tab'] : P.why['other-device'] }), button(S.play_here, () => run('', () => table.here()), { main: true, props: { id: 'pt-here' } })];

  const takeBack = () => h('div', { className: 'pt-apart' }, button(S.take_back, async () => { const t = table; if ((await askTakeBack(P)) && table === t && ['waiting', 'lobby'].includes(t.phase)) run('', async () => { leave(); await t.forget(); }); }, { warn: true }));

  const start = () => run(S.opening, () => table.start());

  const inviteView = () => {
    const url = invite && invite.url;
    const parts = [];
    const lobby = table.phase === 'lobby';
    if (table.elsewhere) return [...awayView(), backButton()];
    if (table.expired) return [h('p', { className: 'pt-note', text: P.why.expired }), backButton()];
    if (lobby && table.k.role === 'guest') return [...lobbyView({ table, strings: P, colours, tones }), backButton()];
    if (table.k.role === 'guest') return [h('p', { className: 'pt-note', text: P.page.takes_seat }), backButton()];
    const seated = lobby && table.seats.some((s) => s.kind === 'friend');
    if (table.late && !seated) return [h('p', { className: 'pt-note', text: S.looking }), backButton()];
    if (table.late) return [...lobbyView({ table, strings: P, colours, tones, busy: !!busy, share: [], onStart: start }), backButton(), takeBack()];
    if (url) {
      parts.push(h('p', { className: 'pt-ready', text: sentTo ? fill(S.sent_to, { name: sentTo }) : S.ready }));
      parts.push(h('p', { className: 'pt-note', text: sentTo ? fill(S.sent_note, { name: sentTo }) : lobby ? P.lobby.link_note : S.ready_note }));
      const said = fill(nameNow() ? P.card.text : P.card.text_plain, { game: gameName, name: nameNow() });
      parts.push(h('div', { className: 'pt-acts' },
        navigator.share ? button(S.share, async () => { if ((await share(gameName, said, url)) === 'shared' && board) board.show(); }, { main: !sentTo }) : null,
        button(S.copy, async (e) => { const b = e.currentTarget; flash(b, (await copy(url)) ? S.copied : S.copy_failed); }, { main: !navigator.share && !sentTo }),
        button(S.qr, () => { extra = extra === 'qr' ? '' : 'qr'; draw(); if (extra) root.querySelector('.pt-qr + .pt-note').scrollIntoView({ block: 'nearest' }); }, { props: { 'aria-expanded': String(extra === 'qr') } }),
        button(S.show_code, () => run('', async () => { codeInfo = await table.code(); extra = 'code'; }), { props: { 'aria-expanded': String(extra === 'code') } })));
      if (extra === 'qr') { const canvas = h('canvas', { className: 'pt-qr', role: 'img', 'aria-label': S.qr }); drawQr(canvas, url); parts.push(canvas, h('p', { className: 'pt-note', text: S.qr_note })); }
      if (extra === 'code' && codeInfo) parts.push(h('p', { className: 'pt-code', lang: 'en', text: `${codeInfo.code.slice(0, 5)} ${codeInfo.code.slice(5)}` }), h('p', { className: 'pt-note', text: S.code_note }));
    } else parts.push(button(S.show_link, makeLink, { main: true, props: { disabled: !!busy } }));
    if (lobby) return [...lobbyView({ table, strings: P, colours, tones, busy: !!busy, share: [...parts, contactsBlock()], onStart: start }), backButton(), takeBack()];
    if (together) parts.push(h('p', { className: 'pt-note', text: S.first_dice }));
    if (table.myTurn) parts.push(h('p', { className: 'pt-note', text: S.move_first }), board && button(board.label, () => board.show(), { props: { id: 'pt-board' } }));
    parts.push(backButton(), takeBack());
    return parts;
  };

  const chatBox = h('div', { className: 'pt-chat', id: 'pt-chat', 'aria-live': 'polite', 'data-empty': S.chat_empty });
  const talks = new Map();
  const talk = () => (table && talks.get(table.id)) || [];
  let news = false;
  let reading = false;
  const mark = (on) => { if (news !== on) { news = on; onNews(on); } };
  new IntersectionObserver((list) => { reading = list[list.length - 1].isIntersecting; if (reading) mark(false); }, { threshold: 0.3 }).observe(chatBox);
  const showLine = (x) => {
    chatBox.append(h('p', { className: x.mine ? '' : 'is-peer' }, h('b', { text: x.mine ? S.you : x.name }), x.text, x.missed ? h('small', { text: fill(S.chat_missed, { name: x.missed }) }) : null));
    if (chatBox.children.length > 100) chatBox.firstChild.remove();
    chatBox.scrollTop = chatBox.scrollHeight;
  };
  const chatLine = (x) => {
    if (!talks.has(table.id)) talks.set(table.id, []);
    talks.get(table.id).push(x);
    if (talk().length > 100) talk().shift();
    showLine(x);
    if (!x.mine && !reading) { mark(true); onSay({ name: x.name, text: x.text }); }
    if (talk().length === 1) draw();
  };
  let holding = false;
  const friends = () => table.seats.filter((s) => s.kind === 'friend');
  const anyHere = () => friends().some((s) => s.here);
  const chatParts = () => {
    chatBox.dataset.empty = table.size > 2 ? S.chat_empty_all : S.chat_empty;
    const locked = !anyHere() && (friends().every((s) => s.gone) || !!table.cut);
    const input = h('input', { className: 'pt-input', id: 'pt-say', maxLength: 200, autocomplete: 'off', enterKeyHint: 'send', placeholder: S.chat_ph, 'aria-label': S.chat_ph, disabled: locked });
    const send = h('form', { className: 'pt-line', on: { submit: (e) => { e.preventDefault(); const text = input.value.trim(); if (text && !anyHere()) { holding = true; return; } const missed = table.size > 2 ? listed(friends().filter((s) => !s.here).map((s) => nameAt(s.seat))) : ''; if (!text || !table.say(text)) return; input.value = ''; chatLine({ mine: true, text: text.slice(0, 200), missed }); } } }, input, h('button', { type: 'submit', className: 'pt-btn', disabled: locked }, h('span', { text: S.send })));
    return [chatBox, send];
  };
  const nameAt = (seat) => seatName(P, table, seat, colours && colours[table.size]);
  const friendName = () => { const f = friendOf(table); return f ? nameAt(f.seat) : S.friend; };

  const moveOn = () => {
    const input = h('input', { className: 'pt-input pt-input--code', id: 'pt-move', maxLength: 12, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, lang: 'en', placeholder: 'ABCDE 23456' });
    return h('form', { className: 'pt-field', on: { submit: (e) => {
      e.preventDefault();
      const code = input.value;
      run(S.moving, async () => { const r = await table.handOver(code); if (!r.ok) { failed = P.why[r.reason === 'bad' || r.reason === 'gone' ? 'code' : 'offline']; return; } set(null); onTable(null, 'moved'); told = P.move.done; });
    } } }, h('label', { htmlFor: 'pt-move', text: P.move.code }), h('div', { className: 'pt-line' }, input, h('button', { type: 'submit', className: 'pt-btn pt-btn--on' }, h('span', { text: P.move.go }))));
  };

  const moveButton = () => button(P.move.title, () => { extra = 'move'; draw(); const i = root.querySelector('#pt-move'); if (i) i.focus({ preventScroll: true }); }, { quiet: true });
  const againLink = (name) => h('div', {}, h('p', { className: 'pt-note', text: fill(S.invite_again_note, { name }) }), h('div', { className: 'pt-acts' }, navigator.share ? button(S.share, () => share(gameName, fill(P.card.text_plain, { game: gameName }), invite.url), { main: true }) : null, button(S.copy, async (e) => { const b = e.currentTarget; flash(b, (await copy(invite.url)) ? S.copied : S.copy_failed); })));
  const seatsAgain = () => friends().filter((s) => (s.away && !s.here) || extra === `again${s.seat}`).flatMap((s) => {
    const name = nameAt(s.seat);
    return [h('p', { className: 'pt-note', text: fill(P.skip.out, { name }) }), extra === `again${s.seat}` && invite ? againLink(name) : button(S.invite_again, () => run(S.making, async () => { invite = await table.invite(s.seat); extra = `again${s.seat}`; }), { quiet: true })];
  });
  const leaving = () => {
    const me = table.seats[table.mine[0]];
    if (!me) return [];
    if (me.returning) return [h('p', { className: 'pt-note', text: P.skip.returning_you })];
    if (me.away || me.leaving) return [h('p', { className: 'pt-note', text: me.away ? P.skip.out_you : P.skip.leaving_you }), button(P.bar.back, () => { table.back(); draw(); }, { main: me.away, props: { id: 'pt-return' } })];
    return [button(P.bar.leave, async () => { const t = table; if ((await ask(table.few ? P.ask.leave_two : friends().some((s) => s.here && !s.away) ? P.ask.leave : P.ask.leave_alone, '', { ok: P.ask.leave_ok, cancel: P.ask.stay })) && table === t) { await t.leave(); draw(); } }, { quiet: true, props: { id: 'pt-leave' } })];
  };

  const nickForm = () => {
    const input = h('input', { className: 'pt-input', id: 'pt-nick', maxLength: 24, autocomplete: 'off', enterKeyHint: 'done' });
    return h('form', { className: 'pt-field', on: { submit: (e) => { e.preventDefault(); if (table.nameFriend(input.value)) { extra = ''; draw(); } else input.focus(); } } }, h('label', { htmlFor: 'pt-nick', text: S.friend_name }), h('div', { className: 'pt-line' }, input, h('button', { type: 'submit', className: 'pt-btn pt-btn--on' }, h('span', { text: S.save }))));
  };

  const gameView = () => {
    const parts = [];
    const f = friendOf(table);
    const name = friendName();
    const over = table.phase === 'over' || !!table.result;
    if (table.elsewhere) parts.push(...awayView());
    if (table.fault === 'newer' || extra === 'update') parts.push(h('p', { className: 'pt-note', text: P.why.update }), updateButton(P));
    if (table.phase === 'lost') parts.push(h('p', { className: 'pt-note', text: P.why[table.k.lost] }));
    if (table.givenAway) parts.push(h('p', { className: 'pt-note', text: P.why['given-away'] }));
    if (table.missing) parts.push(h('p', { className: 'pt-note', text: S.looking }));
    for (const s of table.seats) if (s.given !== undefined) parts.push(h('p', { className: 'pt-note', text: fill(S.given, { host: table.seats[s.given].kind === 'me' ? S.you : table.seats[s.given].name, name: s.name }) }));
    if (table.score && over) { const me = table.mine[0]; parts.push(h('p', { className: 'pt-note', text: scoreText(P, table) })); if (me === undefined) parts.pop(); }
    if (!over && !table.elsewhere && !table.givenAway && f) {
      if (ALERTS_ON && !f.here && table.log.length && !table.l.al && !table.l.noAlerts) parts.push(h('div', { className: 'pt-bar' }, h('span', { text: fill(P.alerts.ask, { name }) }), button(P.alerts.on, () => run('', async () => { const r = await table.alerts(true); if (r !== 'on') failed = P.alerts[r] || ''; }), { main: true }), button(P.alerts.not_now, () => { table.l = { ...table.l, noAlerts: true }; table.save(); draw(); }, { quiet: true })));
      if (ALERTS_ON && table.l.al) parts.push(button(P.alerts.mute, () => run('', () => table.alerts(false)), { quiet: true }));
      if (inSafariTab() && Date.now() - table.k.at > 86400000 && table.log.length) parts.push(h('p', { className: 'pt-note', text: S.safari_note }));
      if (!table.left && table.quietFor >= 7 * 86400000) parts.push(h('p', { className: 'pt-note', text: fill(table.myTurn || table.size > 2 ? S.quiet_note : S.quiet_wait, { name }) }));
      if (table.quietFor >= 7 * 86400000) parts.push(button(S.end_game, async () => { if (await ask(S.confirm_end, 'end_game', { ok: S.end_game })) { table.end(); draw(); } }, { warn: true }));
      if (!table.left) parts.push(...chatParts());
      if (table.size > 2) { parts.push(...seatsAgain(), ...leaving()); if (extra !== 'move') parts.push(moveButton()); else parts.push(moveOn()); parts.push(backButton()); return parts; }
      if (f.gone && f.contact) parts.push(button(fill(S.chat_comms, { name }), () => { sessionStorage.setItem('mentria.play.dm', f.contact); location.href = `${prefix}/comms/`; }, { quiet: true }));
      if (table.left || (table.log.length && (f.gone || (extra === 'again' && !f.here)))) parts.push(extra === 'again' && invite ? againLink(name) : button(S.invite_again, () => run(S.making, async () => { invite = await table.invite(f.seat); extra = 'again'; }), { quiet: true }));
    }
    if (over && !table.elsewhere && !table.givenAway && table.phase !== 'lost' && f && (anyHere() || talk().length)) parts.push(...chatParts());
    if (!table.elsewhere && !table.givenAway && table.phase !== 'lost' && table.nameless) parts.push(extra === 'nick' ? nickForm() : button(S.name_friend, () => { extra = 'nick'; draw(); const i = root.querySelector('#pt-nick'); if (i) i.focus({ preventScroll: true }); }, { quiet: true }));
    if (!table.elsewhere && !over && !table.givenAway) parts.push(extra === 'move' ? moveOn() : moveButton());
    parts.push(backButton());
    return parts;
  };

  const flash = (b, text) => { const s = b.querySelector('span'); const old = b.dataset.label || s.textContent; b.dataset.label = old; s.textContent = text; clearTimeout(b.timer); b.timer = setTimeout(() => { s.textContent = old; }, 1500); };

  const statusNow = () => {
    if (busy) return ['wait', busy];
    if (failed) return ['bad', failed];
    if (told) return ['live', told];
    if (!table) return ['', ''];
    if (table.phase === 'lost' || table.missing || table.fault || table.givenAway) return ['', ''];
    if (table.phase === 'lobby' && !table.cut) return table.k.role === 'guest' ? ['wait', fill(P.lobby.wait_host, { name: table.k.lobby.n || S.friend })] : table.expired ? ['', ''] : table.seats.some((s) => s.kind === 'friend') ? ['live', P.lobby.ready] : ['wait', P.lobby.waiting];
    if (table.phase === 'waiting' || table.phase === 'lobby') return ['wait', table.cut && !table.unsent ? P.panel[table.cut === 'offline' ? 'offline' : 'reconnecting'] : table.unsent && table.link === 'lost' ? S.not_sent : table.k.role === 'guest' ? (table.k.lobby && table.k.lobby.seat ? fill(S.seat_wait, { name: table.k.lobby.n || S.friend }) : S.looking) : table.invited ? fill(S.waiting_for, { name: table.invited }) : S.waiting];
    const name = friendName();
    if (table.phase === 'over' || table.result) {
      const r = table.result;
      const last = r && r.reason === 'left' ? table.log[table.log.length - 1].seat : -1;
      return ['', table.quit || (last >= 0 && table.mine.includes(last)) ? P.end.you_left : reasonText(P, r, last >= 0 ? nameAt(last) : name) || S.over];
    }
    if (table.cut) return ['wait', table.unsent ? S.not_sent_offline : table.cut === 'offline' ? (table.size > 2 ? S.offline_many : S.offline) : S.reconnecting];
    if (table.unsent) return ['wait', S.sending];
    const f = friendOf(table);
    const live = anyHere() ? 'live' : '';
    if (table.size > 2) {
      const at = table.seats[table.turn];
      const me = table.seats.find((s) => s.kind === 'me') || {};
      if (me.away || me.leaving) return [live, me.returning ? P.skip.returning_you : me.away ? P.skip.auto_you : P.skip.leaving_you];
      if (table.standing.length) return ['', fill(P.lobby.away_two, { name: listed(table.standing.map(nameAt)) })];
      if (!at) return ['wait', P.lobby.deciding];
      const secs = secsLeft(table);
      if (table.myTurn) return [live, secs ? `${S.your_turn} \u00b7 ${fill(P.skip.secs, { n: secs })}` : S.your_turn];
      if (at.kind === 'friend' && at.gone && !at.away) return ['', fill(S.not_here_yet, { name: nameAt(at.seat) })];
      return [live, fill(S.their_turn, { name: nameAt(at.seat) })];
    }
    if (table.left) return ['', fill(S.left_game, { name })];
    if (together && f && f.gone && table.turn < 0) return ['', S.first_dice];
    if (together && f && f.gone && table.myTurn) return ['', fill(table.waitsFor.includes(f.seat) ? S.not_here_both : S.your_turn_away, { name })];
    if (table.myTurn) return [live, S.your_turn];
    if (f && f.gone) return ['', fill(table.log.length ? S.not_here : S.not_here_yet, { name })];
    if (table.turn < 0) return [live, together ? P.lobby.deciding : fill(S.their_turn, { name })];
    return [live, fill(S.their_turn, { name })];
  };

  const linkClosed = () => {
    const s = extra.length > 5 ? table.seats[Number(extra.slice(5))] : friendOf(table);
    extra = '';
    if (!invite || !s || s.given !== undefined || !s.here || table.result) return;
    const text = told = fill(S.link_closed, { name: nameAt(s.seat) });
    setTimeout(() => { if (told === text) { told = ''; draw(); } }, 8000);
  };

  let sig = '';
  let want = null;
  const refocus = () => {
    const same = [...body.querySelectorAll('button, input, a')].find((e) => (want.id ? e.id === want.id : e.tagName === want.tag && e.textContent === want.text));
    const to = same || (want.view === 'start' && view === 'invite' && !busy ? body.querySelector('.pt-ready') : view === 'start' && want.view !== 'start' ? body.querySelector('.pt-label') : null);
    if (!to && view === 'game' && want.view !== 'game') { want = null; setTimeout(() => { const at = document.activeElement; if (!at || at === document.body || at.disabled) unfocus(); }); return; }
    if (!to || to.disabled) return;
    if (!same) to.tabIndex = -1;
    to.focus({ preventScroll: true });
    want = null;
  };
  const draw = () => {
    if (extra.startsWith('again') && table && !table.reopened) linkClosed();
    const [kind, text] = statusNow();
    say(kind, text);
    const next = !table ? 'start' : table.phase === 'waiting' || table.phase === 'lobby' ? 'invite' : 'game';
    const f = table && friendOf(table);
    const now = JSON.stringify([next, side, extra, !!busy, invite && invite.url, sentTo, table && [table.id, table.phase, table.elsewhere, table.fault, table.missing, table.givenAway, !!table.result, !!table.late, table.expired, table.log.length > 0, table.myTurn, table.cut, table.size > 2 ? table.seats.map((s) => [s.kind, s.name, s.here, s.gone, s.away, s.given, s.leaving, s.returning]) : f && [f.here, f.gone, f.name, f.given], table.phase === 'lobby' && !!busy, talk().length > 0, table.nameless, table.quietFor >= 7 * 86400000, table.score, table.result && table.result.winner, table.left, table.few, table.refusals, table.phase === 'lobby' && table.unanswered, !!table.l.al, !!table.l.noAlerts], next !== 'game' && game.tables().map((t) => [t.id, t.name, t.status, t.news, t.over, t.again, t.held, t.left, t.opening, t.declined])]);
    if (now === sig && view === next) return;
    const held = document.activeElement;
    if (held && body.contains(held)) want = { id: held.id, tag: held.tagName, text: held.textContent, view };
    else if (held && held !== document.body) want = null;
    const typed = {};
    for (const i of body.querySelectorAll('input[id]')) typed[i.id] = i.value;
    sig = now;
    if (view === 'start' && next !== 'start') join.close();
    if (view !== 'start' && next === 'start') above = game.tables().some(live);
    view = next;
    body.replaceChildren(...(next === 'start' ? startView() : next === 'invite' ? inviteView() : gameView()).filter(Boolean));
    for (const i of body.querySelectorAll('input[id]')) if (i.id in typed) i.value = typed[i.id];
    chatBox.scrollTop = chatBox.scrollHeight;
    if (want) refocus();
    if (holding && (!f || anyHere() || friends().every((s) => s.gone))) { holding = false; const box = f && anyHere() && body.querySelector('#pt-say'); if (box) box.form.requestSubmit(); }
  };

  const set = (t) => {
    for (const fn of off) fn();
    off = [];
    join.close();
    if (table && t && table.k.then === t.id && talks.has(table.id)) talks.set(t.id, talks.get(table.id));
    table = t;
    mark(false);
    invite = null;
    extra = '';
    codeInfo = null;
    sentTo = '';
    chatBox.replaceChildren();
    talk().forEach(showLine);
    failed = '';
    if (t) {
      if (t.reopened) { invite = t.reopened; extra = `again${t.size > 2 ? t.reopened.seat : ''}`; }
      for (const type of ['sync', 'move', 'seats', 'link', 'over', 'offer', 'again']) off.push(t.on(type, (d) => { if (d && d.why === 'joined') failed = ''; draw(); }));
      off.push(t.on('say', (d) => chatLine({ mine: false, name: nameAt(d.seat), text: d.text })));
      off.push(t.on('problem', (d) => { failed = d.code === 'declined' ? P.why.declined : d.code === 'illegal' ? P.why.illegal : d.code === 'full' ? P.why.full : d.code === 'removed' ? P.why.removed : failed; if (d.code === 'version') extra = 'update'; if (d.code === 'removed') { set(null); onTable(null, 'removed'); failed = P.why.removed; } draw(); }));
      if (['waiting', 'lobby'].includes(t.phase) && t.k.role === 'host' && !t.late) t.invite().then((x) => { if (table === t && !invite) { invite = x; draw(); } }, () => {});
    }
    draw();
  };

  let heard = null;
  const listChanged = () => { if (!table) draw(); onList(); };
  const look = () => {
    if (!play.tables().some((t) => !t.over || t.recent)) return;
    play.hub().then(async (x) => {
      if (heard !== x) { heard = x; x.on('tables', listChanged); }
      await x.news();
      listChanged();
      await x.watch();
      await x.catchUp(game.rules, table && table.id);
    }).then(listChanged, () => {});
  };
  const leave = () => { const t = table; set(null); if (t) t.letGo(); onTable(null, 'left'); look(); };
  const refresh = () => draw();
  draw();
  const beat = setInterval(() => { if (table) draw(); }, 20000);
  return { set, refresh, start, get table() { return table; }, look, close: () => clearInterval(beat) };
};

export const secsLeft = (table) => {
  const c = table.clock;
  const left = c ? c.limit - (Date.now() - c.since) : 0;
  return left > 0 && left <= 15000 ? Math.ceil(left / 5000) * 5 : 0;
};

export const scoreText = (P, table) => {
  const { winner } = table.result || {};
  const w = table.score.w.map((n, i) => n + (winner === i ? 1 : 0));
  const me = table.mine[0];
  const f = friendOf(table);
  return fill(table.k.g === 'backgammon' ? P.panel.score_match : P.panel.score, { a: w[me], b: w[1 - me], name: (f && f.name) || P.panel.friend });
};

export const updateButton = (P) => button(P.page.update, () => {
  const U = window.MentriaUpdate;
  const go = () => { if (U && U.pending) U.apply(); else location.reload(); };
  if (U && !U.pending) Promise.resolve(U.check()).then(() => setTimeout(go, 1500), go); else go();
}, { main: true });
