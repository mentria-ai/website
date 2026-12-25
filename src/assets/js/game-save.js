(() => {
  'use strict';
  const LATE = 1500;
  const textOf = (data) => (data === null || data === undefined ? '' : JSON.stringify(data));

  function open({ key, get, set, remove, playing, pack, show, progress, same = () => false, idle = [], clock = () => {}, ready = () => true }) {
    let known = '';
    let seen = '';
    let base = null;
    let live = false;
    let wanted = false;
    let dealt = false;
    let timer = 0;
    let left = '';
    let since = 0;

    const core = (data) => (textOf(data) === '' ? '' : textOf(Object.fromEntries(Object.entries(data).filter(([name]) => !idle.includes(name)))));
    const ahead = (data, theirs) => textOf(theirs) === '' || progress(data) >= progress(theirs, data);

    function strange(theirs) {
      if (textOf(theirs) === known) return false;
      if (core(theirs) !== seen) return true;
      note(theirs);
      clock(theirs);
      return false;
    }
    function note(data) {
      known = textOf(data);
      seen = core(data);
    }

    const recent = () => left !== '' && Date.now() - since < LATE;
    const late = (theirs) => recent() && core(theirs) === left;
    function leave() {
      if (recent()) return;
      left = seen;
      since = Date.now();
    }

    function take() {
      live = false;
      wanted = false;
      dealt = false;
      left = '';
      const raw = get();
      note(raw);
      return raw;
    }
    function begin(shown) {
      base = shown && known !== '' ? core(pack()) : null;
      live = true;
      if (wanted) keep();
    }

    function check() {
      clearTimeout(timer);
      timer = 0;
      if (!live || document.hidden || !ready()) return;
      const theirs = get();
      if (!strange(theirs)) return;
      if (textOf(theirs) !== '' && progress(theirs) < (playing() ? 0 : 1)) return;
      if (late(theirs)) {
        if (playing()) keep();
        else {
          remove();
          note(null);
        }
        return;
      }
      if (playing()) {
        const data = pack();
        if (core(data) !== base && ahead(data, theirs)) return;
      }
      const before = [known, seen, base];
      let shown = null;
      try {
        shown = show(take());
      } finally {
        if (shown === null) {
          [known, seen, base] = before;
          live = true;
        }
      }
      dealt = !shown && known === '';
      begin(shown);
    }

    function keep() {
      if (!live) { wanted = true; return; }
      if (!playing()) return;
      const theirs = get();
      const news = strange(theirs) && !late(theirs);
      const data = pack();
      if (dealt) {
        dealt = false;
        if (progress(data) <= 0) base = core(data);
      }
      const moved = core(data) !== base;
      if (!moved && textOf(theirs) === '') return;
      if (news && !(moved && ahead(data, theirs))) {
        if (!timer) timer = setTimeout(check, 0);
        return;
      }
      const mine = textOf(data);
      if (textOf(theirs) !== mine) {
        const meta = window.MentriaStore ? window.MentriaStore.getMeta('games', key) : null;
        set(data, meta ? { mtime: Math.max(moved ? Date.now() : 0, meta.mtime + 1) } : undefined);
        if (textOf(get()) !== mine) return;
      }
      if (moved) leave();
      note(data);
      base = seen;
    }

    function drop(won) {
      const theirs = get();
      const reached = known === '' ? -1 : progress(JSON.parse(known));
      base = null;
      if (textOf(theirs) !== '') {
        if (strange(theirs) && !(same(theirs) && (won || reached >= progress(theirs)))) return;
        remove();
      }
      leave();
      note(null);
    }

    function claim() {
      drop();
      note(get());
    }

    window.addEventListener('pageshow', check);
    window.addEventListener('storage', (e) => { if (e.key === `mentria.store.games.${key}`) check(); });
    document.addEventListener('visibilitychange', check);
    return { take, begin, keep, drop, claim };
  }

  window.GameSave = { open };
})();
