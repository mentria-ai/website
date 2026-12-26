(() => {
  'use strict';
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(0.4, 0, 0.2, 1)';
  const W = window.MentriaDaily.wording(window.DAILY_SETUP.words, window.DAILY_SETUP.lang);

  function make(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  const square = (c) => make('i', `sq sq--${c}`);

  function map(rows, notes) {
    const el = make('div', 'dy-map');
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', rows.map((row, i) => W.say('row_n', { n: i + 1, list: [...row].map((c) => W.say(`sq_${c}`)).join(W.say('sep')) })).join('. '));
    rows.forEach((row, i) => {
      const line = make('div', 'dy-map__row');
      line.append(...[...row].map(square));
      if (notes && notes[i]) line.append(make('b', '', notes[i]));
      el.append(line);
    });
    return el;
  }

  const measure = (list) => list.map((el) => el.getBoundingClientRect());

  function fly(starts, to, gap = 14) {
    if (calm.matches || document.hidden || !starts || starts.length !== to.length) return Promise.resolve(false);
    const ends = measure(to);
    return Promise.all(to.map((el, i) => {
      const a = starts[i];
      const b = ends[i];
      if (!a.width || !b.width) return null;
      const from = `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`;
      return el.animate([{ transform: from, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 560, delay: i * gap, easing: EASE, fill: 'backwards' }).finished.catch(() => null);
    })).then(() => true);
  }

  const chevron = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  function button(cls, act, text) {
    const b = make('button', cls, text);
    b.type = 'button';
    b.dataset.act = act;
    return b;
  }

  function fill(host, o) {
    const head = make('div', 'dy-card__head');
    head.append(make('h3', '', W.say(o.solved ? 'solved' : 'not_solved')), make('p', '', o.name));
    const box = make('div', 'dy-card__map');
    const grid = map(o.rows, o.notes);
    box.append(grid);
    const stats = make('dl', 'dy-stats');
    stats.append(...[['played', o.stats.played], ['solved_n', o.stats.solved], ['streak_now', o.stats.current], ['streak_best', o.stats.best]].map(([key, value]) => {
      const row = make('div');
      row.append(make('dt', '', W.say(key, { game: o.game })), make('dd', '', String(value)));
      return row;
    }));
    const acts = make('div', 'dy-card__acts');
    acts.append(button('dy-btn dy-btn--main', 'share', W.say('share')), button('dy-btn dy-card__see', 'see', o.see));
    const next = make('div', 'dy-card__next');
    const note = make('p');
    if (o.past) note.textContent = o.past;
    else {
      const left = make('b');
      left.dataset.left = '';
      note.append(`${W.say('next_in')} `, left);
    }
    const ways = make('div', 'dy-card__go');
    ways.append(...o.next.map((way) => {
      const go = way.href ? make('a', 'dy-link', way.text) : button('dy-link', way.act, way.text);
      if (way.href) go.href = way.href;
      if (way.act !== 'share-day') go.insertAdjacentHTML('beforeend', chevron);
      return go;
    }));
    next.append(note, ways);
    host.replaceChildren(head, make('p', 'dy-card__line', o.line), box, make('p', 'dy-card__key', o.key), stats, acts, next);
    host.dataset.solved = o.solved ? '1' : '0';
    return grid;
  }

  function copyOld(text) {
    const box = make('textarea');
    box.value = text;
    box.readOnly = true;
    box.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px';
    const held = document.activeElement;
    document.body.append(box);
    box.select();
    box.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    box.remove();
    if (held && held.focus) held.focus({ preventScroll: true });
    return ok;
  }

  async function share(text) {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ text }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'closed'; }
    }
    return (await window.MentriaUI.copyText(text)) || copyOld(text) ? 'copied' : 'failed';
  }

  window.DailyCard = { W, make, map, measure, fly, fill, share, calm: () => calm.matches };
})();
