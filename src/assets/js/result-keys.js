(() => {
  'use strict';
  const GUARD = 700;
  const ECHO = 400;
  const NEAR = 48;
  const CONTROL = 'button, a[href], input, select, textarea, summary, pre, [contenteditable="true"]';
  const cards = [];
  let spent = '';
  let spaced = -Infinity;
  let press = null;
  let echo = null;
  let echoing = false;

  const never = () => false;
  const live = (el) => !!el && !el.hidden && !el.disabled;
  const top = () => cards.find((c) => c.shown() && !c.busy());

  function place(c, el) {
    if (!el || !el.closest) return 'around';
    const control = el.closest(CONTROL);
    if (c.card.contains(el)) return control ? 'control' : 'beside';
    if (control) return 'away';
    if (c.stage.contains(el)) return 'beside';
    return el.contains(c.card) ? 'around' : 'away';
  }

  function inSight(c) {
    const r = c.card.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight;
  }

  function keep(c) {
    const el = c.main();
    if (live(el) && document.activeElement !== el) el.focus({ preventScroll: true, focusVisible: c.ring });
  }

  function onKey(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const now = performance.now();
    const rested = e.key === ' ' ? now - spaced : Infinity;
    if (e.key === ' ') spaced = now;
    if (e.repeat && spent === e.key) { e.preventDefault(); return; }
    spent = '';
    const c = top();
    if (!c || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const at = place(c, e.target);
    if (at === 'away' || (at === 'around' && !((c.own || c.page) && inSight(c)))) return;
    if (e.repeat || now - c.since < GUARD || rested < c.pause) { e.preventDefault(); return; }
    spent = e.key;
    if (at === 'control') return;
    e.preventDefault();
    const el = c.main();
    if (live(el)) el.click();
  }

  function onClick(e) {
    const c = top();
    if (!c) return;
    const at = place(c, e.target);
    if (at === 'beside' || (at === 'around' && c.home.contains(e.target))) keep(c);
  }

  function echoes(e) {
    if (!echo || Math.hypot(e.clientX - echo.x, e.clientY - echo.y) >= NEAR) return false;
    const late = performance.now() - echo.until;
    return late < 0 || (late < 1500 && e.timeStamp < echo.until);
  }

  function onPointer(e) {
    const click = e.type === 'click';
    if ((click && !e.detail) || (e.type.startsWith('pointer') && !e.isPrimary)) return;
    if (e.type === 'pointerdown') echoing = echoes(e);
    if (echoing) {
      e.stopImmediatePropagation();
      if (e.type !== 'touchstart' && e.cancelable) e.preventDefault();
      return;
    }
    if (!click) return;
    const c = cards.find((x) => x.shown() && x.card.contains(e.target));
    press = c ? { c, x: e.clientX, y: e.clientY, at: performance.now() } : null;
  }

  function settle(c) {
    const now = performance.now();
    if (press && press.c === c && now - press.at < 1500) echo = { x: press.x, y: press.y, until: now + ECHO };
    press = null;
  }

  function watch({ card, main, stage = card, busy = never, shown = () => !card.hidden, page = false, pause = 0 }) {
    const c = { card, main, stage, busy, shown, page, pause, home: card.closest('.terminal-frame') || stage, since: 0, own: false, ring: false };
    let up = false;
    const look = () => {
      if (shown() === up) return;
      up = !up;
      if (up) c.since = performance.now();
      else { c.own = false; settle(c); }
    };
    const watcher = new MutationObserver(look);
    for (const el of [card, stage]) watcher.observe(el, { attributes: true, attributeFilter: ['hidden', 'class'] });
    look();
    card.addEventListener('focusin', (e) => {
      c.own = true;
      c.ring = e.target.matches(':focus-visible');
    });
    document.addEventListener('pointerdown', (e) => { if (!c.home.contains(e.target)) c.own = false; }, true);
    cards.push(c);
  }

  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', (e) => {
    if (e.key === spent) spent = '';
    if (e.key === ' ') spaced = performance.now();
  }, true);
  window.addEventListener('blur', () => { spent = ''; });
  window.addEventListener('click', onClick);
  for (const type of ['pointerdown', 'touchstart', 'mousedown', 'pointerup', 'touchend', 'mouseup', 'click', 'dblclick']) window.addEventListener(type, onPointer, { capture: true, passive: type === 'touchstart' });

  window.ResultKeys = { watch };
})();
