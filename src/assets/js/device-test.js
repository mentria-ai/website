(function (global) {
  'use strict';

  const DONE_KEY = 'mentria.device_tests';
  const $ = (id) => document.getElementById(id);
  const calm = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  function create({ id, stop, again, report }) {
    const T = global.DEVICE_TEST_I18N || {};
    const lang = document.documentElement.lang || 'en';
    const root = $('dt');
    const verdictEl = $('dt-verdict');
    const textEl = $('dt-text');
    const rowsEl = $('dt-rows');
    const numbersEl = $('dt-numbers');
    const copyEl = $('dt-copy');
    const parts = Array.from(root.querySelectorAll('[data-on]'));
    const whole = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
    const share = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 });
    const fine = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 });
    const fixed = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const joiner = Intl.ListFormat ? new Intl.ListFormat(lang, { type: 'conjunction' }) : null;
    let state = '';
    let lock = null;
    let wanted = false;
    let shown = '';
    let rowsShown = '';

    const lower = (s) => (s ? s.charAt(0).toLocaleLowerCase(lang) + s.slice(1) : s);
    const upper = (s) => (s ? s.charAt(0).toLocaleUpperCase(lang) + s.slice(1) : s);
    const fill = (key, vars) => String(T[key] == null ? key : T[key]).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? word(vars[k]) : m));

    function word(v) {
      if (v == null) return '';
      if (typeof v === 'number') return whole.format(v);
      if (typeof v !== 'object') return String(v);
      if ('percent' in v) return share.format(v.percent / 100);
      if ('share' in v) return fine.format(v.share);
      if ('db' in v) return `${whole.format(Math.round(v.db) || 0)}\u00a0dB`;
      if (Array.isArray(v)) return joiner ? joiner.format(v.map(word)) : v.map(word).join(', ');
      if (v.part === 'button') return T[`button_${v.i}`] || fill('button_n', { n: v.i });
      if (v.part === 'plain') return fill('button_n', { n: v.i });
      if (v.part === 'axis') return fill('axis_n', { n: v.i });
      if (v.part === 'motor') return lower(T[`vib_${v.m}`]);
      if (v.part === 'buttons') return v.n === 1 ? T.one_button : fill('n_buttons', { n: v.n });
      return T[v.part] || '';
    }

    const say = (key, vars) => upper(fill(key, vars));
    const gap = lang === 'ja' ? '' : ' ';
    const lines = (v) => v.lines.map((l) => say(l[0], l[1]));
    const sentences = (v) => lines(v).join(gap);

    function saved() {
      try { return JSON.parse(sessionStorage.getItem(DONE_KEY) || '{}') || {}; } catch (_) { return {}; }
    }

    function tick() {
      const done = saved();
      root.querySelectorAll('[data-row]').forEach((link) => {
        const mark = link.querySelector('.dt-row__done');
        mark.hidden = !done[link.dataset.row];
        mark.querySelector('.dt-sr').textContent = mark.hidden ? '' : T.nav_done;
      });
    }

    function keepDone(tone) {
      const done = saved();
      if (done[id] === tone) return;
      done[id] = tone;
      try { sessionStorage.setItem(DONE_KEY, JSON.stringify(done)); } catch (_) {}
      tick();
    }

    function show(next) {
      if (state === next) return;
      state = next;
      root.dataset.state = next;
      parts.forEach((el) => { el.hidden = !el.dataset.on.split(' ').includes(next); });
    }

    function stopAt(next) {
      const had = document.activeElement;
      const ours = had === document.body || root.contains(had);
      show(next);
      const panel = parts.find((el) => el.classList.contains('dt-panel') && el.dataset.on === next);
      if (panel && ours && (had === document.body || !had.getClientRects().length)) panel.focus({ preventScroll: true });
    }

    function verdict(v) {
      const text = v ? sentences(v) : '';
      verdictEl.hidden = !v;
      root.dataset.side = v ? 'on' : 'off';
      if (!v || text === shown) return text;
      shown = text;
      verdictEl.dataset.tone = v.tone;
      textEl.replaceChildren(...lines(v).flatMap((line, i) => {
        const span = document.createElement('span');
        span.textContent = line;
        return i ? [gap, span] : [span];
      }));
      if (v.tone !== 'open') keepDone(v.tone);
      return text;
    }

    function rows(list) {
      const useful = list.filter((r) => r[1]);
      const now = JSON.stringify(useful);
      if (now === rowsShown) return;
      rowsShown = now;
      numbersEl.hidden = !useful.length;
      rowsEl.replaceChildren(...useful.map(([label, value]) => {
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = label;
        dd.textContent = value;
        row.append(dt, dd);
        return row;
      }));
    }

    function forget() {
      shown = '';
      rowsShown = '';
      verdict(null);
      rows([]);
    }

    function reportText() {
      const r = report();
      let when = '';
      try { when = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeStyle: 'short' }).format(new Date()); } catch (_) { when = new Date().toISOString(); }
      return global.DeviceVerdicts.report({
        title: document.querySelector('h1').textContent.trim(),
        when,
        verdict: sentences(r.verdict),
        rows: r.rows.concat([[T.r_browser, global.DeviceVerdicts.browser(navigator.userAgent)]]),
        link: location.origin + location.pathname,
        row: T.row
      });
    }

    function awake(on) {
      wanted = on;
      if (!navigator.wakeLock) return;
      if (!on) {
        if (lock) lock.release().catch(() => {});
        lock = null;
        return;
      }
      if (lock || document.hidden) return;
      navigator.wakeLock.request('screen').then((held) => {
        if (!wanted || lock) { held.release().catch(() => {}); return; }
        lock = held;
        held.addEventListener('release', () => { if (lock === held) lock = null; });
      }).catch(() => {});
    }

    const copyLabel = copyEl.textContent.trim();
    let copyTimer = 0;
    copyEl.addEventListener('click', () => {
      global.MentriaUI.copyText(reportText()).then((ok) => {
        copyEl.textContent = ok ? T.copied : T.copy_failed;
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { copyEl.textContent = copyLabel; }, 1600);
      });
    });
    $('dt-again').addEventListener('click', () => again());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop('hidden');
      else if (wanted) awake(true);
    });
    global.addEventListener('pagehide', () => stop('left'));
    tick();

    return { root, T, lang, calm, show, stopAt, verdict, rows, forget, awake, say, word, upper, reportText, fixed: (v) => fixed.format(v), get state() { return state; } };
  }

  global.DeviceTest = { create };
})(window);
