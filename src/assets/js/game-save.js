(() => {
  'use strict';
  const LATE = 1500;
  const WORDS = window.GAME_TABS_I18N;
  const locks = window.navigator && window.navigator.locks;
  const textOf = (data) => (data === null || data === undefined ? '' : JSON.stringify(data));

  function seatAt(name, { lost, back }) {
    let run = 0;
    let end = null;
    function ask(steal) {
      const id = ++run;
      const stop = steal ? null : new AbortController();
      let mine = false;
      if (stop) end = () => stop.abort();
      locks.request(name, steal ? { steal } : { signal: stop.signal }, () => {
        if (id !== run) return null;
        mine = true;
        if (!steal) setTimeout(() => { if (id === run && mine) back(); });
        return new Promise((go) => { end = go; });
      }).catch(() => {
        if (id !== run || !mine) return;
        mine = false;
        lost();
        ask(false);
      });
    }
    function leave() {
      run++;
      if (end) end();
      end = null;
    }
    function take() {
      leave();
      ask(true);
    }
    return { take, leave };
  }

  function curtain(press) {
    const frame = document.querySelector('.terminal-frame__body');
    const box = document.createElement('div');
    const card = document.createElement('div');
    const text = document.createElement('p');
    const button = document.createElement('button');
    let behind = [];
    let held = null;
    box.className = 'tab-veil';
    card.className = 'tab-veil__card';
    card.setAttribute('role', 'group');
    card.setAttribute('aria-labelledby', 'tab-veil-text');
    text.id = 'tab-veil-text';
    button.type = 'button';
    button.id = 'tab-veil-here';
    button.textContent = WORDS.play_here;
    button.addEventListener('click', press);
    card.append(text, button);
    box.append(card);
    function show(word) {
      if (text.textContent !== WORDS[word]) text.textContent = WORDS[word];
      if (box.isConnected) return;
      held = document.activeElement;
      frame.querySelectorAll('[popover]').forEach((el) => { if (el.matches(':popover-open')) el.hidePopover(); });
      behind = [...frame.children].filter((el) => !el.inert);
      behind.forEach((el) => { el.inert = true; });
      frame.classList.add('is-away');
      frame.append(box);
      if (held === document.body || frame.contains(held)) button.focus({ preventScroll: true });
    }
    function hide() {
      if (!box.isConnected) return;
      const inside = box.contains(document.activeElement);
      box.remove();
      frame.classList.remove('is-away');
      behind.forEach((el) => { el.inert = false; });
      if (inside && held && held.isConnected) held.focus({ preventScroll: true });
    }
    return { show, hide };
  }

  function open({ key, get, set, remove, playing, pack, show, progress, same = () => false, idle = [], clock = () => {}, ready = () => true, rest = () => {} }) {
    let known = '';
    let seen = '';
    let base = null;
    let live = false;
    let wanted = false;
    let dealt = false;
    let timer = 0;
    let left = '';
    let since = 0;
    let away = false;
    let ours = true;
    let sat = false;
    let met = false;
    let was = '';
    let apart = false;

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
      if (met) return;
      met = true;
      sit();
    }

    function check() {
      clearTimeout(timer);
      timer = 0;
      if (!live || apart || document.hidden || !ready()) return;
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
      if (apart) return;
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

    const seat = locks && WORDS ? seatAt(`mentria-game-${key}`, { lost: cover, back() { ours = true; look(); } }) : null;
    const veil = seat && curtain(here);

    function sit() {
      if (!seat || !met || sat || apart || document.hidden) return;
      sat = true;
      ours = true;
      seat.take();
      if (away) uncover(false);
    }
    function cover() {
      ours = false;
      if (!away) {
        away = true;
        const no = !ready() && document.getElementById('m-dialog-cancel');
        if (no) no.click();
        rest(true, false);
        keep();
        was = seen;
        veil.show('open');
      }
      look();
    }
    function uncover(pressed) {
      away = false;
      veil.hide();
      check();
      rest(false, pressed);
    }
    function here() {
      if (!away) return;
      if (!ours) {
        ours = true;
        seat.take();
      }
      uncover(true);
    }
    function look() {
      if (apart) return;
      check();
      if (!away || document.hidden) return;
      const now = get();
      const moved = core(now) !== was;
      if (ours && !moved) uncover(false);
      else veil.show(moved && textOf(now) === '' ? 'ended' : ours ? 'went_on' : 'open');
    }

    function aside(on) {
      if (apart === on) return;
      apart = on;
      if (on) {
        clearTimeout(timer);
        timer = 0;
        if (seat && sat) seat.leave();
        sat = false;
        return;
      }
      sit();
      look();
    }

    window.addEventListener('pageshow', () => { sit(); look(); });
    window.addEventListener('storage', (e) => { if (e.key === `mentria.store.games.${key}`) look(); });
    document.addEventListener('visibilitychange', () => { sit(); look(); });
    if (seat) {
      window.addEventListener('pagehide', () => {
        if (!sat) return;
        sat = false;
        seat.leave();
      });
      window.addEventListener('mentria:gamepad:button', (e) => {
        if (away && !document.hidden && e.detail && e.detail.pressed && ['a', 'start'].includes(e.detail.name)) setTimeout(here);
      });
    }
    return { take, begin, keep, drop, claim, aside, away: () => away };
  }

  window.GameSave = { open };
})();
