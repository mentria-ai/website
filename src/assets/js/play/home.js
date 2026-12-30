import '../mentria-play.js';

const play = window.MentriaPlay;
const fill = (text, name) => String(text).replace('{name}', name);
let last = null;
let following = false;

const draw = () => {
  const { box, words, prefix } = last;
  if (!box.isConnected) return;
  const some = play.tables().some((t) => words.games.includes(t.game) && (!t.over || t.recent));
  const mine = play.waitingFor().filter((t) => words.games.includes(t.game)).slice(0, 3);
  const old = box.querySelector('.stream-hero__games');
  if (!some) { if (old) old.remove(); return; }
  const row = document.createElement('div');
  row.className = 'stream-hero__tools stream-hero__games';
  const label = document.createElement('span');
  label.className = 'stream-hero__tools-label';
  label.textContent = words.title;
  const links = mine.map((t) => {
    const a = document.createElement('a');
    a.className = 'stream-hero__tool';
    a.href = `${prefix}/tools/${t.game}/#t=${t.id}`;
    const text = t.status === 'invited' ? (t.host ? words.joined : words.started) : t.again ? (t.many ? words.again_many : fill(words.again, t.name || words.friend)) : t.name ? fill(words.turn, t.name) : words.turn_plain;
    const game = words.names && words.names[t.game];
    a.textContent = game ? `${game} \u00b7 ${text}` : text;
    return a;
  });
  const all = document.createElement('a');
  all.className = 'stream-hero__tool';
  all.href = `${prefix}/play/`;
  all.textContent = words.all;
  row.append(label, ...links, all);
  if (old) old.replaceWith(row); else box.insertBefore(row, box.querySelector('.stream-hero__week, .stream-hero__tools'));
};

export const show = (box, words, prefix) => {
  last = { box, words, prefix };
  draw();
  if (following) return;
  following = true;
  const go = () => play.follow(draw).catch(() => { following = false; });
  if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 2000 }); else setTimeout(go, 600);
};
