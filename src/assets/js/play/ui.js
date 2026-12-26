import { ALERTS_ON } from './page.js';
import { inviteIn } from './invite.js';
import { Scanner } from './scan.js';

export const fill = (text, vars = {}) => String(text == null ? '' : text).replace(/\{(\w+)\}/g, (all, k) => (vars[k] === undefined || vars[k] === null ? all : String(vars[k])));

export const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') for (const [type, fn] of Object.entries(v)) el.addEventListener(type, fn);
    else if (k === 'text') el.textContent = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
};

const ICONS = { back: 'M12 4.5 6.5 10l5.5 5.5', camera: 'M2 6.5V4a2 2 0 0 1 2-2h2.5M13.5 2H16a2 2 0 0 1 2 2v2.5M18 13.5V16a2 2 0 0 1-2 2h-2.5M6.5 18H4a2 2 0 0 1-2-2v-2.5M6 10h8' };
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  for (const [k, v] of [['viewBox', '0 0 20 20'], ['class', 'pt-icon'], ['aria-hidden', 'true'], ['focusable', 'false']]) svg.setAttribute(k, v);
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
};

export const button = (text, onClick, more = {}) => h('button', { type: 'button', className: `pt-btn${more.main ? ' pt-btn--on' : ''}${more.quiet ? ' pt-btn--quiet' : ''}${more.warn ? ' pt-btn--warn' : ''}${more.icon ? ' pt-btn--icon' : ''}`, on: { click: onClick }, ...more.props }, more.icon ? icon(more.icon) : null, h('span', { text }));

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
export const askRemove = (P, t) => (t.host && t.status === 'invited' && !t.news ? askTakeBack(P) : ask(t.name ? fill(P.list.confirm_remove_friend, { name: t.name }) : P.list.confirm_remove, 'remove', { ok: P.list.remove }));

export const why = (P, e) => P.why[(e && e.code) || ''] || P.why.offline;

export const friendOf = (table) => {
  const list = table.seats.filter((s) => s.kind === 'friend');
  return list[0] || null;
};

export const reasonText = (P, r, name) => {
  if (!r) return '';
  const known = { unfinished: P.end.unfinished, split: P.end.split, older: P.end.older, length: P.end.unfinished, 'seat-taken': P.why['seat-taken'], gone: P.why.gone, agreed: P.end.agreed };
  return fill(known[r.reason] || '', { name });
};

export const rowText = (P, t) => (t.held ? P.panel.not_sent : t.again ? fill(P.ask.again, { name: t.name || P.panel.friend }) : t.news && t.status === 'invited' ? P.list.joined : { invited: P.list.invited, 'your-turn': P.list.your_turn, 'their-turn': P.list.their_turn, over: P.list.over }[t.status]);

const dayOf = (at) => {
  const d = new Date(at);
  const today = d.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(document.documentElement.lang || undefined, today ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' }).format(d);
};

export const gameRow = (P, t, { gameName, onOpen, onRemove }) => {
  const mine = t.again || (!t.over && (t.status === 'your-turn' || t.news));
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
      if (got.no) say(J[got.no] || P.why[got.no] || P.why.gone);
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

export const mountPanel = (root, { play, game, strings: P, gameName, sides, prefix = '', board = null, onTable, onList = () => {}, onNews = () => {}, sideOf }) => {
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
    const plan = sideOf ? sideOf(side) : {};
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
    const { game: g, token, url } = await table.inviteContact(C.bond(fp));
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

  const listBlock = () => {
    const list = game.tables().filter((t) => !table || t.id !== table.id);
    const live = (t) => t.again || (!t.over && !t.stale);
    const open = list.filter(live);
    const rest = list.filter((t) => !live(t)).slice(0, 5);
    if (!open.length && !rest.length) return null;
    const row = (t) => gameRow(P, t, { onOpen: openTable, onRemove: removeTable });
    return h('div', { className: 'pt-games' }, h('p', { className: 'pt-label', text: S.your_games }), h('ul', { className: 'pt-list' }, open.map(row), rest.map(row)), h('p', { className: 'pt-note pt-all' }, h('a', { href: `${prefix}/play/`, text: P.page.see_all })));
  };

  const openTable = (t) => run(S.opening, async () => { const got = await game.open(t.id); set(got); onTable(got, 'opened'); });
  const removeTable = async (t) => {
    if (!(await askRemove(P, t))) return;
    await run('', async () => { await (await play.hub()).remove(t.id); });
  };

  const startView = () => [
    sides ? h('div', { className: 'pt-field' }, h('span', { className: 'pt-label', id: 'pt-side', text: S.you_play }), h('div', { className: 'pt-seg', role: 'group', 'aria-labelledby': 'pt-side' }, sides.map((x) => h('button', { type: 'button', 'aria-pressed': String(side === x.value), className: side === x.value ? 'is-on' : '', on: { click: () => { side = x.value; draw(); } } }, h('span', { text: x.label }))))) : null,
    nameField(),
    button(S.send_link, makeLink, { main: true, props: { disabled: !!busy, id: 'pt-send' } }),
    contactsBlock(),
    h('div', { className: 'pt-invited' }, h('p', { className: 'pt-label', text: P.join.title }), join.el),
    listBlock(),
    h('details', { className: 'pt-how' }, h('summary', {}, `${P.privacy} `, h('span', { text: P.how })), h('p', { text: P.privacy_more }))
  ];

  const backButton = () => button(S.back, leave, { icon: 'back', props: { id: 'pt-back' } });

  const awayView = () => [h('p', { className: 'pt-note', text: table.elsewhere === 'tab' ? P.why['other-tab'] : P.why['other-device'] }), button(S.play_here, () => run('', () => table.here()), { main: true, props: { id: 'pt-here' } })];

  const inviteView = () => {
    const url = invite && invite.url;
    const parts = [];
    if (table.elsewhere) return [...awayView(), backButton()];
    if (table.expired) return [h('p', { className: 'pt-note', text: P.why.expired }), backButton()];
    if (table.phase === 'lobby') return [backButton()];
    if (table.k.role === 'guest') return [h('p', { className: 'pt-note', text: P.page.takes_seat }), backButton()];
    if (table.late) return [h('p', { className: 'pt-note', text: S.looking }), backButton()];
    if (url) {
      parts.push(h('p', { className: 'pt-ready', text: sentTo ? fill(S.sent_to, { name: sentTo }) : S.ready }));
      parts.push(h('p', { className: 'pt-note', text: sentTo ? fill(S.sent_note, { name: sentTo }) : S.ready_note }));
      const said = fill(nameNow() ? P.card.text : P.card.text_plain, { game: gameName, name: nameNow() });
      parts.push(h('div', { className: 'pt-acts' },
        navigator.share ? button(S.share, async () => { if ((await share(gameName, said, url)) === 'shared' && board) board.show(); }, { main: !sentTo }) : null,
        button(S.copy, async (e) => { const b = e.currentTarget; flash(b, (await copy(url)) ? S.copied : S.copy_failed); }, { main: !navigator.share && !sentTo }),
        button(S.qr, () => { extra = extra === 'qr' ? '' : 'qr'; draw(); if (extra) root.querySelector('.pt-qr + .pt-note').scrollIntoView({ block: 'nearest' }); }, { props: { 'aria-expanded': String(extra === 'qr') } }),
        button(S.show_code, () => run('', async () => { codeInfo = await table.code(); extra = 'code'; }), { props: { 'aria-expanded': String(extra === 'code') } })));
      if (extra === 'qr') { const canvas = h('canvas', { className: 'pt-qr', role: 'img', 'aria-label': S.qr }); drawQr(canvas, url); parts.push(canvas, h('p', { className: 'pt-note', text: S.qr_note })); }
      if (extra === 'code' && codeInfo) parts.push(h('p', { className: 'pt-code', lang: 'en', text: `${codeInfo.code.slice(0, 5)} ${codeInfo.code.slice(5)}` }), h('p', { className: 'pt-note', text: S.code_note }));
    } else parts.push(button(S.show_link, makeLink, { main: true, props: { disabled: !!busy } }));
    if (table.myTurn) parts.push(h('p', { className: 'pt-note', text: S.move_first }), board && button(board.label, () => board.show(), { props: { id: 'pt-board' } }));
    parts.push(backButton(), h('div', { className: 'pt-apart' }, button(S.take_back, async () => { const t = table; if ((await askTakeBack(P)) && table === t && t.phase === 'waiting') run('', async () => { leave(); await t.forget(); }); }, { warn: true })));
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
    chatBox.append(h('p', { className: x.mine ? '' : 'is-peer' }, h('b', { text: x.mine ? S.you : x.name }), x.text));
    if (chatBox.children.length > 100) chatBox.firstChild.remove();
    chatBox.scrollTop = chatBox.scrollHeight;
  };
  const chatLine = (x) => {
    if (!talks.has(table.id)) talks.set(table.id, []);
    talks.get(table.id).push(x);
    if (talk().length > 100) talk().shift();
    showLine(x);
    if (!x.mine && !reading) mark(true);
    if (talk().length === 1) draw();
  };
  let holding = false;
  const chatParts = (f) => {
    const locked = !f.here && (f.gone || !!table.cut);
    const input = h('input', { className: 'pt-input', id: 'pt-say', maxLength: 200, autocomplete: 'off', enterKeyHint: 'send', placeholder: S.chat_ph, 'aria-label': S.chat_ph, disabled: locked });
    const send = h('form', { className: 'pt-line', on: { submit: (e) => { e.preventDefault(); const text = input.value.trim(); if (text && !friendOf(table).here) { holding = true; return; } if (!text || !table.say(text)) return; input.value = ''; chatLine({ mine: true, text: text.slice(0, 200) }); } } }, input, h('button', { type: 'submit', className: 'pt-btn', disabled: locked }, h('span', { text: S.send })));
    return [chatBox, send];
  };
  const friendName = () => { const f = friendOf(table); return (f && f.name) || S.friend; };

  const moveOn = () => {
    const input = h('input', { className: 'pt-input pt-input--code', id: 'pt-move', maxLength: 12, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, lang: 'en', placeholder: 'ABCDE 23456' });
    return h('form', { className: 'pt-field', on: { submit: (e) => {
      e.preventDefault();
      const code = input.value;
      run(S.moving, async () => { const r = await table.handOver(code); if (!r.ok) { failed = P.why[r.reason === 'bad' || r.reason === 'gone' ? 'code' : 'offline']; return; } set(null); onTable(null, 'moved'); told = P.move.done; });
    } } }, h('label', { htmlFor: 'pt-move', text: P.move.code }), h('div', { className: 'pt-line' }, input, h('button', { type: 'submit', className: 'pt-btn pt-btn--on' }, h('span', { text: P.move.go }))));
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
      if (table.quietFor >= 7 * 86400000) parts.push(h('p', { className: 'pt-note', text: fill(S.quiet_note, { name }) }), button(S.end_game, async () => { if (await ask(S.confirm_end, 'end_game', { ok: S.end_game })) { table.end(); draw(); } }, { warn: true }));
      parts.push(...chatParts(f));
      if (f.gone && f.contact) parts.push(button(fill(S.chat_comms, { name }), () => { sessionStorage.setItem('mentria.play.dm', f.contact); location.href = `${prefix}/comms/`; }, { quiet: true }));
      if (table.log.length && (f.gone || (extra === 'again' && !f.here))) parts.push(extra === 'again' && invite ? h('div', {}, h('p', { className: 'pt-note', text: fill(S.invite_again_note, { name }) }), h('div', { className: 'pt-acts' }, navigator.share ? button(S.share, () => share(gameName, fill(P.card.text_plain, { game: gameName }), invite.url), { main: true }) : null, button(S.copy, async (e) => { const b = e.currentTarget; flash(b, (await copy(invite.url)) ? S.copied : S.copy_failed); }))) : button(S.invite_again, () => run(S.making, async () => { invite = await table.invite(f.seat); extra = 'again'; }), { quiet: true }));
    }
    if (over && !table.elsewhere && !table.givenAway && table.phase !== 'lost' && f && (f.here || talk().length)) parts.push(...chatParts(f));
    if (!table.elsewhere && !table.givenAway && table.phase !== 'lost' && table.nameless) parts.push(extra === 'nick' ? nickForm() : button(S.name_friend, () => { extra = 'nick'; draw(); const i = root.querySelector('#pt-nick'); if (i) i.focus({ preventScroll: true }); }, { quiet: true }));
    if (!table.elsewhere && !over && !table.givenAway) parts.push(extra === 'move' ? moveOn() : button(P.move.title, () => { extra = 'move'; draw(); const i = root.querySelector('#pt-move'); if (i) i.focus({ preventScroll: true }); }, { quiet: true }));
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
    if (table.phase === 'waiting') return ['wait', table.cut && !table.unsent ? P.panel[table.cut === 'offline' ? 'offline' : 'reconnecting'] : table.unsent && table.link === 'lost' ? S.not_sent : table.k.role === 'guest' ? S.looking : table.invited ? fill(S.waiting_for, { name: table.invited }) : S.waiting];
    const name = friendName();
    if (table.phase === 'over' || table.result) return ['', reasonText(P, table.result, name) || S.over];
    if (table.cut) return ['wait', table.unsent ? S.not_sent_offline : table.cut === 'offline' ? S.offline : S.reconnecting];
    if (table.unsent) return ['wait', S.sending];
    const f = friendOf(table);
    if (table.myTurn) return [f && f.here ? 'live' : '', S.your_turn];
    if (f && f.gone) return ['', fill(table.log.length ? S.not_here : S.not_here_yet, { name })];
    return [f && f.here ? 'live' : '', fill(S.their_turn, { name })];
  };

  let sig = '';
  let want = null;
  const refocus = () => {
    const same = [...body.querySelectorAll('button, input, a')].find((e) => (want.id ? e.id === want.id : e.tagName === want.tag && e.textContent === want.text));
    const to = same || (want.view === 'start' && view === 'invite' && !busy ? body.querySelector('.pt-ready') : null);
    if (!to || to.disabled) return;
    if (!same) to.tabIndex = -1;
    to.focus({ preventScroll: true });
    want = null;
  };
  const draw = () => {
    const [kind, text] = statusNow();
    say(kind, text);
    const next = !table ? 'start' : table.phase === 'waiting' || table.phase === 'lobby' ? 'invite' : 'game';
    const f = table && friendOf(table);
    const now = JSON.stringify([next, side, extra, !!busy, invite && invite.url, sentTo, table && [table.id, table.phase, table.elsewhere, table.fault, table.missing, table.givenAway, !!table.result, !!table.late, table.expired, table.log.length > 0, table.myTurn, table.cut, f && [f.here, f.gone, f.name, f.given], talk().length > 0, table.nameless, table.quietFor >= 7 * 86400000, table.score, !!table.l.al, !!table.l.noAlerts], next !== 'game' && game.tables().map((t) => [t.id, t.name, t.status, t.news, t.over, t.again, t.held])]);
    if (now === sig && view === next) return;
    const held = document.activeElement;
    if (held && body.contains(held)) want = { id: held.id, tag: held.tagName, text: held.textContent, view };
    else if (held && held !== document.body) want = null;
    const typed = {};
    for (const i of body.querySelectorAll('input[id]')) typed[i.id] = i.value;
    sig = now;
    if (view === 'start' && next !== 'start') join.close();
    view = next;
    body.replaceChildren(...(next === 'start' ? startView() : next === 'invite' ? inviteView() : gameView()).filter(Boolean));
    for (const i of body.querySelectorAll('input[id]')) if (i.id in typed) i.value = typed[i.id];
    chatBox.scrollTop = chatBox.scrollHeight;
    if (want) refocus();
    if (holding && (!f || f.here || f.gone)) { holding = false; const box = f && f.here && body.querySelector('#pt-say'); if (box) box.form.requestSubmit(); }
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
      for (const type of ['sync', 'move', 'seats', 'link', 'over', 'offer', 'again']) off.push(t.on(type, () => draw()));
      off.push(t.on('say', (d) => chatLine({ mine: false, name: t.seats[d.seat].name || S.friend, text: d.text })));
      off.push(t.on('problem', (d) => { failed = d.code === 'declined' ? P.why.declined : d.code === 'illegal' ? P.why.illegal : d.code === 'full' ? P.why.full : d.code === 'removed' ? P.why.removed : failed; if (d.code === 'version') extra = 'update'; if (d.code === 'removed') { set(null); onTable(null, 'removed'); failed = P.why.removed; } draw(); }));
      if (t.phase === 'waiting' && t.k.role === 'host' && !t.late) t.invite().then((x) => { if (table === t && !invite) { invite = x; draw(); } }, () => {});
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
  return { set, refresh, get table() { return table; }, look, close: () => clearInterval(beat) };
};

export const scoreText = (P, table) => {
  const { w } = table.score;
  const me = table.mine[0];
  const f = friendOf(table);
  return fill(P.panel.score, { a: w[me], b: w[1 - me], name: (f && f.name) || P.panel.friend });
};

export const updateButton = (P) => button(P.page.update, () => {
  const U = window.MentriaUpdate;
  const go = () => { if (U && U.pending) U.apply(); else location.reload(); };
  if (U && !U.pending) Promise.resolve(U.check()).then(() => setTimeout(go, 1500), go); else go();
}, { main: true });
