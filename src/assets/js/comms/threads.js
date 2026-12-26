const lower = (s) => String(s == null ? '' : s).toLowerCase();

const plain = (text) => String(text == null ? '' : text)
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^[ \t]{0,3}(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d+[.)][ \t]+)/gm, '')
  .replace(/(\*\*|__)(.+?)\1/g, '$2')
  .replace(/(^|[^\w*])\*(?=\S)([^*]+?)\*(?=[^\w*]|$)/g, '$1$2')
  .replace(/(^|[^\w])_(?=\S)([^_]+?)_(?=[^\w]|$)/g, '$1$2')
  .replace(/~~(.+?)~~/g, '$1')
  .replace(/`+([^`]*)`+/g, '$1')
  .replace(/\s+/g, ' ')
  .trim();

const mediaLine = (parts, L) => {
  const n = { photo: 0, video: 0, file: 0 };
  let name = '';
  for (const p of parts) {
    if (p.type === 'album') for (const x of p.items || []) n[x.type === 'video' ? 'video' : 'photo'] += 1;
    else if (p.type === 'image') n.photo += 1;
    else if (p.type === 'video') n.video += 1;
    else if (p.type === 'file') { n.file += 1; name = name || p.name || ''; }
  }
  const total = n.photo + n.video + n.file;
  if (!total) return '';
  if (total === 1 && n.file) return name || L.file || '';
  const kind = n.photo === total ? 'photo' : n.video === total ? 'video' : n.file === total ? 'file' : 'item';
  return String(L[total === 1 ? kind : kind + 's'] || '').replace('{n}', String(total));
};

export const messageLine = (parts, T, names = {}) => {
  const list = (Array.isArray(parts) ? parts : []).filter(Boolean);
  const L = (T && T.home && T.home.last) || {};
  if (!list.length || list.some((p) => p.type === 'unknown')) return '';
  const game = list.find((p) => p.type === 'game');
  if (game) return names[game.g] ? String(L.game || '').replace('{game}', names[game.g]) : '';
  const media = mediaLine(list, L);
  if (!media) return '';
  const caption = list.filter((p) => p.type === 'text').map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim();
  return caption ? media + ' · ' + caption.slice(0, 160) : media;
};

const lineOf = (t) => (t.said ? t.said : plain(t.preview));

export const homeRows = (src, view = {}) => {
  const filter = view.filter || 'all';
  const query = lower(view.query).trim();
  const threads = src.threads || [];
  const unread = src.unread || {};
  const count = (k) => (unread[k] && unread[k].n) || 0;
  const byId = new Map();
  const dmByFp = new Map();
  for (const t of threads) {
    byId.set(t.id, t);
    const fp = t.kind === 'dm' && t.meta && t.meta.fp;
    if (fp && (!dmByFp.has(fp) || (t.updatedAt || 0) > (dmByFp.get(fp).updatedAt || 0))) dmByFp.set(fp, t);
  }
  const requests = (src.requests || []).map((r) => ({ kind: 'request', key: 'req:' + r.fp, title: r.name || '', preview: '', ts: 0, unread: 0, ref: r }))
    .concat((src.roomInvites || []).map((r) => ({ kind: 'invite', key: 'inv:' + r.room, title: r.label || r.room, preview: r.name || '', ts: 0, unread: 0, ref: r })));
  const rest = [];
  for (const c of src.contacts || []) {
    const t = dmByFp.get(c.fp);
    rest.push({ kind: 'contact', key: c.fp, title: c.name || '', preview: t ? lineOf(t) : '', ts: t ? t.updatedAt || 0 : 0, unread: count(c.fp), ref: c });
  }
  for (const r of src.rooms || []) {
    const t = byId.get(r.room);
    rest.push({ kind: 'room', key: 'room:' + r.room, title: r.label || r.room, preview: t ? lineOf(t) : '', ts: t ? t.updatedAt || 0 : 0, unread: count('room:' + r.room), ref: r });
  }
  for (const a of src.agents || []) {
    rest.push({ kind: 'agent', key: 'agent:' + a.sid, title: a.name || '', preview: a.preview || '', ts: a.lastTs || 0, unread: 0, online: !!a.online, ref: a });
  }
  for (const t of threads) {
    if (t.kind === 'model') rest.push({ kind: 'ai', key: t.id, title: t.title || '', preview: plain(t.preview), ts: t.updatedAt || 0, unread: 0, ref: t });
    else if (t.kind === 'self') rest.push({ kind: 'self', key: 'self', title: t.title || '', preview: lineOf(t), ts: t.updatedAt || 0, unread: 0, ref: t });
  }
  rest.sort((a, b) => b.ts - a.ts);
  const shown = (r) => (filter === 'people' ? r.kind !== 'ai' && r.kind !== 'agent' : filter === 'ai' ? r.kind === 'ai' || r.kind === 'agent' : true);
  const matches = (r) => !query || lower(r.title).includes(query) || lower(r.preview).includes(query);
  return requests.concat(rest).filter((r) => shown(r) && matches(r));
};

export const aiHref = (thread, prefix = '') => {
  const tool = thread && thread.meta && thread.meta.tool === 'annotate-image' ? 'annotate-image' : 'ai-chat';
  return `${prefix}/tools/${tool}/?thread=${encodeURIComponent((thread && thread.id) || '')}`;
};
