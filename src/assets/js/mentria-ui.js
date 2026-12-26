(function () {
  'use strict';

  function copyText(text) {
    return Promise.resolve().then(function () {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('no-clipboard');
      return navigator.clipboard.writeText(String(text));
    }).then(function () { return true; }, function () { return false; });
  }

  function copyButton(el, getValue, opts) {
    if (!el || typeof getValue !== 'function') return el;
    opts = opts || {};
    var copiedText = opts.copiedText || 'copied';
    var failedText = opts.failedText || 'copy failed';
    var restoreMs = opts.restoreMs != null ? opts.restoreMs : 900;
    var busy = false;
    el.addEventListener('click', function () {
      if (busy) return;
      busy = true;
      var value = String(getValue());
      var original = el.textContent;
      var settle = function (text, cls) {
        el.textContent = text;
        el.classList.add(cls);
        setTimeout(function () {
          el.textContent = original;
          el.classList.remove(cls);
          busy = false;
        }, restoreMs);
      };
      copyText(value).then(function (ok) {
        if (ok) settle(copiedText, 'is-copied');
        else settle(failedText, 'is-failed');
      });
    });
    return el;
  }

  var toastEl = null;
  var toastTimer = null;

  function toast(message, opts) {
    opts = opts || {};
    var duration = opts.duration != null ? opts.duration : 2200;
    if (!toastEl || !document.body.contains(toastEl)) {
      toastEl = document.createElement('div');
      toastEl.className = 'm-toast m-toast--hide';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
      void toastEl.offsetWidth;
    }
    toastEl.textContent = message == null ? '' : String(message);
    toastEl.classList.remove('m-toast--hide');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      var el = toastEl;
      if (!el) return;
      el.classList.add('m-toast--hide');
      setTimeout(function () {
        if (el.classList.contains('m-toast--hide') && el.parentNode) {
          el.parentNode.removeChild(el);
          if (el === toastEl) toastEl = null;
        }
      }, 320);
    }, duration);
    return toastEl;
  }

  var undoEl = null;
  var undoTimer = null;
  var undoFire = null;
  var undoTyped = null;

  function hideUndo() {
    if (undoTimer) { clearTimeout(undoTimer); undoTimer = null; }
    undoFire = null;
    undoTyped = null;
    var el = undoEl;
    undoEl = null;
    if (!el) return;
    el.classList.add('m-toast--hide');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320);
  }

  function undoToast(message, onUndo, opts) {
    opts = opts || {};
    hideUndo();
    var el = document.createElement('div');
    el.className = 'm-toast m-toast--undo m-toast--hide';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    var text = document.createElement('span');
    text.className = 'm-toast__text';
    text.textContent = message == null ? '' : String(message);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'm-toast__action';
    btn.textContent = opts.label || uiCopy('undo', 'common.undo', 'Undo');
    el.appendChild(text);
    el.appendChild(btn);
    document.body.appendChild(el);
    void el.offsetWidth;
    el.classList.remove('m-toast--hide');
    undoEl = el;
    var used = false;
    function fire() {
      if (used) return;
      used = true;
      if (undoEl === el) hideUndo();
      try { onUndo(); } catch (_) {}
    }
    undoFire = fire;
    undoTyped = new WeakSet();
    btn.addEventListener('click', fire);
    var left = opts.duration != null ? opts.duration : 6000;
    var started = 0;
    function arm() {
      started = Date.now();
      undoTimer = setTimeout(function () { if (undoEl === el) hideUndo(); }, left);
    }
    function pause() {
      if (!undoTimer || undoEl !== el) return;
      clearTimeout(undoTimer);
      undoTimer = null;
      left = Math.max(1500, left - (Date.now() - started));
    }
    function resume() {
      if (undoTimer || undoEl !== el) return;
      arm();
    }
    el.addEventListener('mouseenter', pause);
    el.addEventListener('mouseleave', resume);
    el.addEventListener('focusin', pause);
    el.addEventListener('focusout', resume);
    arm();
    return { dismiss: function () { if (undoEl === el) hideUndo(); } };
  }

  function typable(t) {
    if (!t) return false;
    if (t.isContentEditable || t.tagName === 'TEXTAREA') return true;
    return t.tagName === 'INPUT' && /^(text|search|url|tel|email|password|number)$/.test(t.type);
  }

  document.addEventListener('input', function (e) {
    if (undoTyped && typable(e.target)) undoTyped.add(e.target);
  }, true);

  document.addEventListener('keydown', function (e) {
    if (!undoFire || e.defaultPrevented || e.isComposing || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
    if (e.key !== 'z' && e.key !== 'Z' && !(e.code === 'KeyZ' && /^[^\x00-\x7f]$/.test(e.key))) return;
    if (undoTyped && undoTyped.has(e.target)) return;
    e.preventDefault();
    undoFire();
  });

  function takeSharedFile() {
    if (typeof caches === 'undefined') return Promise.resolve(null);
    return caches.open('mentria-share').then(function (cache) {
      return cache.match('/share-target/file').then(function (res) {
        if (!res) return null;
        return res.blob().then(function (blob) {
          var name = 'shared-image';
          try { name = decodeURIComponent(res.headers.get('x-file-name') || name); } catch (_) {}
          return cache.delete('/share-target/file').then(function () {
            return new File([blob], name, { type: blob.type || res.headers.get('content-type') || '' });
          });
        });
      });
    }).catch(function () { return null; });
  }

  function takeSharedText() {
    if (typeof caches === 'undefined') return Promise.resolve(null);
    return caches.open('mentria-share').then(function (cache) {
      return cache.match('/share-target/text').then(function (res) {
        if (!res) return null;
        return res.text().then(function (text) {
          var title = '';
          try { title = decodeURIComponent(res.headers.get('x-share-title') || ''); } catch (_) {}
          return cache.delete('/share-target/text').then(function () { return { text: text, title: title }; });
        });
      });
    }).catch(function () { return null; });
  }

  function consumeShared(onFile, onText) {
    if (!/[?&]shared=1(&|$)/.test(location.search)) return;
    try { history.replaceState(history.state, '', location.pathname + location.hash); } catch (_) {}
    takeSharedFile().then(function (file) {
      if (file) { if (onFile) onFile(file); return; }
      return takeSharedText().then(function (shared) { if (shared && shared.text && onText) onText(shared.text, { title: shared.title }); });
    });
  }

  var SEND_TARGETS = {
    image: [
      { slug: 'exif', ok: function (p) { return /^image\/(jpeg|png|webp|tiff)$/.test(p.blob.type); } },
      { slug: 'image-compressor' },
      { slug: 'qr-scanner' },
      { slug: 'annotate-image', ok: function () { return !!navigator.gpu; } }
    ],
    text: [
      { slug: 'totp', ok: function (p) { return /^(otpauth:\/\/totp\/|otpauth-migration:\/\/)/i.test(p.text.trim()); } },
      { slug: 'quick-notes', ok: function (p) { return p.text.length <= 100000; } },
      { slug: 'character-counter' },
      { slug: 'base64-codec', ok: function (p) { return p.text.length <= 2097152; } },
      { slug: 'json-formatter', ok: function (p) { return /^\s*[[{]/.test(p.text); } },
      { slug: 'qr-scanner', ok: function (p) { var t = p.text.trim(); return t.length <= 1000 && !/[\r\n]/.test(t); } }
    ]
  };

  function uiText(key, fallback) {
    var I = window.MentriaI18n;
    var v = I && typeof I.t === 'function' ? I.t(key) : null;
    return typeof v === 'string' && v !== key ? v : fallback;
  }

  function uiCopy(name, key, fallback) {
    var c = window.MentriaUICopy || {};
    return uiText(key, c[name] || fallback);
  }

  function localePrefix() {
    var L = window.MENTRIA_LOCALES || [];
    var p = location.pathname;
    for (var i = 0; i < L.length; i++) {
      var pre = L[i].prefix;
      if (pre && (p === pre || p.indexOf(pre + '/') === 0)) return pre;
    }
    return '';
  }

  function toolTitle(slug) {
    var tools = (window.MENTRIA_PALETTE_DATA && window.MENTRIA_PALETTE_DATA.tools) || [];
    for (var i = 0; i < tools.length; i++) {
      if (tools[i].slug === slug) return uiText('tools.' + slug + '.title', tools[i].title);
    }
    return '';
  }

  function sendTargets(payload) {
    var kind = payload && payload.blob ? 'image' : (payload && typeof payload.text === 'string' && payload.text.trim() ? 'text' : '');
    if (!kind || typeof caches === 'undefined') return [];
    var m = location.pathname.slice(localePrefix().length).match(/^\/tools\/([^/]+)\//);
    var from = m ? m[1] : '';
    return SEND_TARGETS[kind].filter(function (t) {
      return t.slug !== from && (!t.ok || t.ok(payload)) && !!toolTitle(t.slug);
    }).map(function (t) { return t.slug; });
  }

  function sendTo(slug, payload) {
    return caches.open('mentria-share').then(function (cache) {
      return Promise.all([cache.delete('/share-target/file'), cache.delete('/share-target/text')]).then(function () {
        if (payload.blob) {
          return cache.put('/share-target/file', new Response(payload.blob, { headers: { 'content-type': payload.blob.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(payload.name || 'image') } }));
        }
        return cache.put('/share-target/text', new Response(payload.text, { headers: { 'content-type': 'text/plain; charset=utf-8' } }));
      });
    }).then(function () {
      location.href = localePrefix() + '/tools/' + slug + '/?shared=1';
      return true;
    }, function () {
      toast(uiCopy('sendFailed', 'common.send_failed', 'Couldn’t send to {tool}').split('{tool}').join(toolTitle(slug)));
      return false;
    });
  }

  var sendOpen = null;

  function openSendMenu(btn, payload, slugs) {
    var menu = document.createElement('div');
    menu.className = 'm-send';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', uiCopy('sendLabel', 'common.send_to_label', 'Send to another tool'));
    slugs.forEach(function (slug) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'm-send__item';
      item.setAttribute('role', 'menuitem');
      item.setAttribute('data-slug', slug);
      item.innerHTML = '<span class="m-send__icon" aria-hidden="true"><svg viewBox="0 0 48 48" focusable="false"><use href="#tool-' + slug + '"></use></svg></span><span class="m-send__name"></span>';
      item.lastChild.textContent = toolTitle(slug);
      menu.appendChild(item);
    });
    if (!document.getElementById('tool-' + slugs[0]) && window.MentriaToolsPopup) window.MentriaToolsPopup.load();
    document.body.appendChild(menu);

    var r = btn.getBoundingClientRect();
    var vw = document.documentElement.clientWidth;
    var vh = window.innerHeight;
    var mw = menu.offsetWidth;
    var mh = menu.offsetHeight;
    var below = r.bottom + 6 + mh <= vh - 12 || r.top - 6 - mh < 12;
    var end = r.left + mw > vw - 12;
    menu.style.left = Math.max(12, Math.min(end ? r.right - mw : r.left, vw - mw - 12)) + 'px';
    menu.style.top = Math.max(12, below ? r.bottom + 6 : r.top - 6 - mh) + 'px';
    menu.style.transformOrigin = (below ? 'top ' : 'bottom ') + (end ? 'right' : 'left');
    if (!below) menu.classList.add('is-above');
    btn.setAttribute('aria-expanded', 'true');

    var watcher = null;
    if (typeof window.CloseWatcher === 'function') {
      try {
        watcher = new window.CloseWatcher();
        watcher.addEventListener('close', function () { watcher = null; close(true); });
      } catch (_) { watcher = null; }
    }
    function items() { return Array.prototype.slice.call(menu.querySelectorAll('.m-send__item')); }
    function close(refocus) {
      if (sendOpen !== state) return;
      sendOpen = null;
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onAway);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('pagehide', onAway);
      if (watcher) { try { watcher.destroy(); } catch (_) {} watcher = null; }
      if (menu.parentNode) menu.parentNode.removeChild(menu);
      btn.setAttribute('aria-expanded', 'false');
      if (refocus) { try { btn.focus({ preventScroll: true }); } catch (_) {} }
    }
    function holds() { return menu.contains(document.activeElement); }
    function onAway() { close(holds()); }
    function onScroll(e) { if (!menu.contains(e.target)) close(holds()); }
    function onDown(e) { if (!menu.contains(e.target) && !btn.contains(e.target)) close(false); }
    function onKey(e) {
      var list = items();
      var i = list.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === 'Tab') close(holds());
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var step = e.key === 'ArrowDown' ? 1 : list.length - 1;
        list[i < 0 ? (step === 1 ? 0 : list.length - 1) : (i + step) % list.length].focus();
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        list[e.key === 'Home' ? 0 : list.length - 1].focus();
      }
    }
    menu.addEventListener('click', function (e) {
      var item = e.target.closest && e.target.closest('.m-send__item');
      if (!item || menu.classList.contains('is-sending')) return;
      menu.classList.add('is-sending');
      item.classList.add('is-active');
      sendTo(item.getAttribute('data-slug'), payload).then(function (ok) { if (!ok) close(true); });
    });
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onAway);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('pagehide', onAway);
    var state = { btn: btn, close: close };
    sendOpen = state;
    try { items()[0].focus({ preventScroll: true }); } catch (_) {}
  }

  function sendMenu(btn, getPayload) {
    if (!btn) return;
    if (typeof caches === 'undefined') { btn.hidden = true; return; }
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('click', function () {
      if (sendOpen) {
        var mine = sendOpen.btn === btn;
        sendOpen.close(false);
        if (mine) return;
      }
      Promise.resolve(getPayload()).then(function (payload) {
        var slugs = sendTargets(payload);
        if (slugs.length && btn.isConnected) openSendMenu(btn, payload, slugs);
      });
    });
  }

  function sendLabel(name) {
    if (name) return uiCopy('sendNamed', 'common.send_named', 'Send {name} to another tool').split('{name}').join(name);
    return uiCopy('sendTo', 'common.send_to', 'Send to…');
  }

  function floatSupported() {
    return 'documentPictureInPicture' in window;
  }

  function fontFaces() {
    var out = '';
    var sheets = document.styleSheets;
    for (var i = 0; i < sheets.length; i++) {
      var rules = null;
      try { rules = sheets[i].cssRules; } catch (_) {}
      if (!rules) continue;
      for (var j = 0; j < rules.length; j++) {
        if (rules[j] instanceof CSSFontFaceRule) out += rules[j].cssText.replace(/url\((['"]?)\/(?!\/)/g, 'url($1' + location.origin + '/');
      }
    }
    return out;
  }

  function floatWindow(opts) {
    opts = opts || {};
    if (!floatSupported()) return Promise.resolve(null);
    try { if (window.documentPictureInPicture.window) window.documentPictureInPicture.window.close(); } catch (_) {}
    return window.documentPictureInPicture.requestWindow({ width: opts.width || 300, height: opts.height || 180 }).then(function (win) {
      var cs = getComputedStyle(document.documentElement);
      var v = function (name, fallback) { return (cs.getPropertyValue(name) || '').trim() || fallback; };
      win.document.title = opts.title || document.title;
      win.document.documentElement.lang = document.documentElement.lang || 'en';
      var style = win.document.createElement('style');
      style.textContent = fontFaces() + ':root{color-scheme:dark;--bg:' + v('--term-bg', '#0b0e11') + ';--raised:' + v('--term-bg-raised', '#14181d') +
        ';--fg:' + v('--term-fg', '#e6edf3') + ';--muted:' + v('--term-muted', '#8b98a5') + ';--border:' + v('--term-border-strong', '#2a3138') +
        ';--accent:' + v('--syn-cyan', '#22d3ee') + ';--pink:' + v('--syn-pink', '#f25fa8') + '}' +
        'html,body{margin:0;height:100%;background:var(--bg);color:var(--fg);font-family:' + v('--font-mono', 'ui-monospace,SFMono-Regular,Menlo,monospace') + '}' +
        'button{font:inherit;color:var(--fg);background:var(--raised);border:1px solid var(--border);border-radius:8px;padding:6px 12px;cursor:pointer}' +
        'button:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}' + (opts.css || '');
      win.document.head.appendChild(style);
      return win;
    }).catch(function () { return null; });
  }

  function status(el) {
    if (el.getAttribute('role') !== 'status') el.setAttribute('role', 'status');
    if (!el.getAttribute('aria-live')) el.setAttribute('aria-live', 'polite');
    return {
      set: function (msg, tone) {
        el.textContent = msg == null ? '' : String(msg);
        if (tone) el.dataset.tone = tone;
        else delete el.dataset.tone;
      },
      clear: function () {
        el.textContent = '';
        delete el.dataset.tone;
      }
    };
  }

  function segmented(container, onChange) {
    function buttons() {
      return Array.prototype.slice.call(container.children).filter(function (c) {
        return c.tagName === 'BUTTON' && c.hasAttribute('data-value');
      });
    }
    function reflect() {
      buttons().forEach(function (b) {
        var on = b.classList.contains('is-active');
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      });
    }
    function activate(btn, fire) {
      buttons().forEach(function (b) { b.classList.toggle('is-active', b === btn); });
      reflect();
      if (fire && typeof onChange === 'function') onChange(btn.getAttribute('data-value'), btn);
    }
    if (!container.getAttribute('role')) container.setAttribute('role', 'radiogroup');
    reflect();
    if (!buttons().some(function (b) { return b.tabIndex === 0; })) {
      var first = buttons()[0];
      if (first) first.tabIndex = 0;
    }
    container.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-value]') : null;
      if (!btn || btn.parentNode !== container) return;
      activate(btn, true);
    });
    container.addEventListener('keydown', function (e) {
      var dir = 0;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') dir = 1;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') dir = -1;
      else return;
      var btns = buttons().filter(function (b) { return !b.disabled; });
      if (btns.length < 2) return;
      var idx = btns.indexOf(document.activeElement);
      if (idx === -1) return;
      e.preventDefault();
      var next = btns[(idx + dir + btns.length) % btns.length];
      next.focus();
      next.click();
    });
    return {
      set: function (value) {
        var btns = buttons();
        for (var i = 0; i < btns.length; i++) {
          if (btns[i].getAttribute('data-value') === String(value)) { activate(btns[i], false); return; }
        }
      }
    };
  }

  function sensorsGranted(names) {
    if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve(false);
    return Promise.all(names.map(function (name) {
      return navigator.permissions.query({ name: name }).then(function (r) { return r.state === 'granted'; });
    })).then(function (all) { return all.every(Boolean); }, function () { return false; });
  }

  function debouncedSaver(fn, ms) {
    var delay = ms || 500;
    var timer = null;
    function flush() {
      if (!timer) return;
      clearTimeout(timer);
      timer = null;
      return fn();
    }
    function schedule() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { timer = null; fn(); }, delay);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flush();
    });
    window.addEventListener('pagehide', flush);
    return { schedule: schedule, flush: flush, pending: function () { return !!timer; } };
  }

  function downloadFile(filename, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  function canShareFile(filename, type) {
    if (!navigator.canShare) return false;
    try {
      return navigator.canShare({ files: [new File([new Blob()], filename, { type: type })] });
    } catch (_) { return false; }
  }

  async function shareFile(filename, blob) {
    var file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return true; }
      catch (e) { if (e && e.name === 'AbortError') return true; }
    }
    downloadFile(filename, blob);
    return false;
  }

  function migrateStore(ns, key, legacyKey, fallback) {
    if (window.MentriaStore) {
      var v = window.MentriaStore.get(ns, key);
      if (v != null) return v;
      try {
        var raw = localStorage.getItem(legacyKey);
        if (raw != null) {
          var parsed = JSON.parse(raw);
          window.MentriaStore.set(ns, key, parsed);
          localStorage.removeItem(legacyKey);
          return parsed;
        }
      } catch (e) {}
      return fallback;
    }
    try {
      var legacy = localStorage.getItem(legacyKey);
      if (legacy != null) return JSON.parse(legacy);
    } catch (e2) {}
    return fallback;
  }

  var HAS_CLOSE_WATCHER = typeof window.CloseWatcher === 'function';
  var backStack = [];
  var backGuard = false;

  if (!HAS_CLOSE_WATCHER) {
    window.addEventListener('popstate', function () {
      if (backGuard) { backGuard = false; return; }
      var fn = backStack.pop();
      if (fn) { try { fn(); } catch (e) {} }
    });
  }

  function backDismiss(closeFn) {
    if (typeof closeFn !== 'function') return { release: function () {} };
    if (HAS_CLOSE_WATCHER) {
      var w = null;
      try { w = new window.CloseWatcher(); } catch (e) { w = null; }
      if (w) {
        var fired = false;
        w.addEventListener('close', function () { fired = true; try { closeFn(); } catch (e) {} });
        return { release: function () { if (fired) return; try { w.destroy(); } catch (e) {} } };
      }
    }
    try { history.pushState({ mOverlay: backStack.length + 1 }, ''); } catch (e) {}
    backStack.push(closeFn);
    return {
      release: function () {
        var i = backStack.lastIndexOf(closeFn);
        if (i === -1) return;
        backStack.splice(i, 1);
        backGuard = true;
        try { history.back(); } catch (e) { backGuard = false; }
      }
    };
  }

  function overlay(open, kind) {
    try { document.dispatchEvent(new CustomEvent('mentria:overlay', { detail: { open: !!open, kind: kind || '' } })); } catch (_) {}
    var frames = document.querySelectorAll('iframe');
    for (var i = 0; i < frames.length; i++) {
      try {
        var w = frames[i].contentWindow;
        if (w && w.document && typeof w.CustomEvent === 'function') w.document.dispatchEvent(new w.CustomEvent('mentria:overlay', { detail: { open: !!open, kind: kind || '' } }));
      } catch (_) {}
    }
  }

  function modal(el) {
    var card = el.querySelector('.m-modal__card') || el;
    if (!card.getAttribute('role')) card.setAttribute('role', 'dialog');
    if (!card.getAttribute('aria-modal')) card.setAttribute('aria-modal', 'true');
    var isOpen = false;
    var prevFocus = null;
    var inerted = [];
    var backHandle = null;

    function focusable() {
      return Array.prototype.slice.call(
        el.querySelectorAll('button, a[href], area[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
      ).filter(function (n) { return !n.disabled && !n.hidden && n.type !== 'hidden'; });
    }
    function onKey(e) {
      if (e.target && e.target.closest && e.target.closest('[popover]')) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      var f = focusable();
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    function open() {
      if (isOpen) return;
      isOpen = true;
      prevFocus = document.activeElement;
      el.hidden = false;
      inerted = Array.prototype.slice.call(document.body.children).filter(function (c) {
        return c !== el && !c.hasAttribute('inert') && !c.hasAttribute('popover');
      });
      inerted.forEach(function (c) { c.setAttribute('inert', ''); });
      document.addEventListener('keydown', onKey);
      backHandle = backDismiss(close);
      var f = focusable();
      if (f.length) f[0].focus();
      overlay(true, 'modal');
    }
    function close() {
      if (!isOpen) return;
      isOpen = false;
      if (backHandle) { backHandle.release(); backHandle = null; }
      el.hidden = true;
      document.removeEventListener('keydown', onKey);
      inerted.forEach(function (c) { c.removeAttribute('inert'); });
      inerted = [];
      if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (e) {} }
      prevFocus = null;
      overlay(false, 'modal');
    }
    return { open: open, close: close };
  }

  var wmenu = null;
  var wmenuModal = null;
  var lastPointer = '';

  function windowRows(dots, skipClose) {
    var red = skipClose ? null : dots.querySelector('.terminal-frame__dot--red');
    var yellow = dots.querySelector('[data-mini]');
    var green = dots.querySelector('[data-action="toggle-fullscreen"]');
    var full = !!(green && green.getAttribute('aria-pressed') === 'true');
    var rows = [];
    if (red && (red.tagName === 'A' || red.tagName === 'BUTTON')) {
      rows.push({ dot: red, color: 'red', label: red.getAttribute('aria-label') || uiCopy('windowClose', 'common.close_tool', 'Close tool'), hint: uiCopy('windowCloseHint', 'common.window.close_hint', 'Back to where you were') });
    }
    if (yellow) {
      rows.push({ dot: yellow, color: 'yellow', label: uiCopy('windowMinimize', 'common.window.minimize', 'Minimize'), hint: uiCopy('windowMinimizeHint', 'common.window.minimize_hint', 'Keep it as a pill while you look around') });
    }
    if (green) {
      rows.push({
        dot: green,
        color: 'green',
        label: full ? uiCopy('windowExitFull', 'common.window.exit_fullscreen', 'Exit full screen') : uiCopy('windowFull', 'common.window.fullscreen', 'Full screen'),
        hint: full ? uiCopy('windowExitFullHint', 'common.window.exit_fullscreen_hint', 'Show the site header again') : uiCopy('windowFullHint', 'common.window.fullscreen_hint', 'Hide the site header')
      });
    }
    return rows;
  }

  function windowMenu(dots, skipClose) {
    var rows = windowRows(dots, skipClose);
    if (!rows.length) return;
    if (!wmenu) {
      wmenu = document.createElement('div');
      wmenu.className = 'm-wmenu';
      wmenu.hidden = true;
      wmenu.setAttribute('role', 'dialog');
      wmenu.setAttribute('aria-modal', 'true');
      wmenu.innerHTML = '<div class="m-wmenu__scrim" aria-hidden="true"></div>' +
        '<div class="m-wmenu__sheet"><span class="m-wmenu__grip" aria-hidden="true"></span>' +
        '<div class="m-wmenu__head"><span class="m-wmenu__icon" aria-hidden="true"></span><span class="m-wmenu__name"></span></div>' +
        '<div class="m-wmenu__rows"></div><button type="button" class="m-wmenu__cancel"></button></div>';
      document.body.appendChild(wmenu);
      wmenuModal = modal(wmenu);
      wmenu.querySelector('.m-wmenu__scrim').addEventListener('click', function () { wmenuModal.close(); });
      wmenu.querySelector('.m-wmenu__cancel').addEventListener('click', function () { wmenuModal.close(); });
    }
    var frame = dots.closest('.terminal-frame');
    var nameEl = frame && frame.querySelector('.terminal-frame__filename');
    var hit = location.pathname.match(/\/tools\/([^/]+)\/|^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(comms)\//) || [];
    var slug = hit[1] || hit[2] || '';
    wmenu.setAttribute('aria-label', uiCopy('windowLabel', 'common.window.label', 'Window controls'));
    var icon = wmenu.querySelector('.m-wmenu__icon');
    icon.innerHTML = slug ? '<svg viewBox="0 0 48 48" focusable="false"><use href="#tool-' + slug + '"></use></svg>' : '';
    if (slug && !document.getElementById('tool-' + slug) && window.MentriaToolsPopup) window.MentriaToolsPopup.load();
    wmenu.querySelector('.m-wmenu__name').textContent = (nameEl && nameEl.textContent.trim()) || document.title;
    wmenu.querySelector('.m-wmenu__cancel').textContent = uiCopy('windowCancel', 'common.dialog.cancel', 'Cancel');
    var list = wmenu.querySelector('.m-wmenu__rows');
    list.innerHTML = '';
    var pushed = false;
    rows.forEach(function (r) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'm-wmenu__row';
      btn.innerHTML = '<span class="m-wmenu__dot m-wmenu__dot--' + r.color + '" aria-hidden="true"></span><span class="m-wmenu__text"><span class="m-wmenu__label"></span><span class="m-wmenu__hint"></span></span>';
      btn.querySelector('.m-wmenu__label').textContent = r.label;
      btn.querySelector('.m-wmenu__hint').textContent = r.hint;
      btn.addEventListener('click', function () {
        var done = false;
        function go() {
          if (done) return;
          done = true;
          window.removeEventListener('popstate', go);
          r.dot.click();
        }
        if (pushed) {
          window.addEventListener('popstate', go);
          setTimeout(go, 400);
        }
        wmenuModal.close();
        if (!pushed) go();
      });
      list.appendChild(btn);
    });
    wmenuModal.open();
    pushed = !!(history.state && history.state.mOverlay);
  }

  var tabbed = false;
  document.addEventListener('pointerdown', function (e) { lastPointer = e.pointerType || ''; tabbed = false; }, true);
  document.addEventListener('keydown', function (e) { lastPointer = ''; if (e.key === 'Tab') tabbed = true; }, true);
  function tabFocused() { return tabbed; }
  document.addEventListener('click', function (e) {
    var type = lastPointer;
    lastPointer = '';
    if (type !== 'touch') return;
    var dots = e.target.closest && e.target.closest('.terminal-frame__dots');
    if (!dots) return;
    e.preventDefault();
    e.stopPropagation();
    windowMenu(dots);
  }, true);

  document.addEventListener('click', function (e) {
    var more = e.target.closest && e.target.closest('[data-window-menu]');
    if (!more) return;
    var frame = more.closest('.terminal-frame');
    var dots = frame && frame.querySelector('.terminal-frame__dots');
    if (dots) windowMenu(dots, true);
  });

  var PANELS = '.game-help[popover], [popover][role="dialog"]';
  var STOPS = 'button, a[href], input, select, textarea, summary, [tabindex]';

  function keepTab(e, box) {
    if (e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    var held = document.activeElement;
    var stops = Array.prototype.filter.call(box.querySelectorAll(STOPS), function (n) {
      return !n.disabled && n.tabIndex >= 0 && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
    });
    if (!stops.length) { e.preventDefault(); return; }
    var first = stops[0], last = stops[stops.length - 1];
    if (box.contains(held) && held !== box && held !== (e.shiftKey ? first : last)) return;
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }

  function openPanel() {
    try {
      return Array.prototype.filter.call(document.querySelectorAll(PANELS), function (p) { return p.matches(':popover-open'); }).pop() || null;
    } catch (_) { return null; }
  }

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var box = openPanel();
    if (!box) return;
    var held = document.activeElement;
    var over = held && held.closest ? held.closest('[aria-modal="true"]') : null;
    if (over && over !== box && !box.contains(over) && !over.contains(box)) return;
    keepTab(e, box);
  });

  function opensPanel(pop) {
    return Array.prototype.filter.call(document.querySelectorAll('[popovertarget="' + pop.id + '"]'), function (b) {
      return b.getAttribute('popovertargetaction') !== 'hide' && b.getClientRects().length > 0;
    })[0] || null;
  }

  document.addEventListener('beforetoggle', function (e) {
    var pop = e.target;
    if (!pop || !pop.matches || !pop.matches(PANELS) || e.newState !== 'open') return;
    var title = pop.querySelector('.game-help-title');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-modal', 'true');
    if (title && !pop.hasAttribute('aria-labelledby') && !pop.hasAttribute('aria-label')) {
      if (!title.id) title.id = pop.id + '-title';
      pop.setAttribute('aria-labelledby', title.id);
    }
  }, true);

  var helpReturn = new WeakMap();
  document.addEventListener('toggle', function (e) {
    var pop = e.target;
    if (!pop || !pop.matches || !pop.matches(PANELS)) return;
    if (e.newState === 'open') {
      var held = document.activeElement;
      if (!pop.contains(held)) helpReturn.set(pop, held && held !== document.body ? held : opensPanel(pop));
      var closeBtn = pop.querySelector('[popovertargetaction="hide"]');
      if (closeBtn && !pop.contains(held)) { try { closeBtn.focus({ preventScroll: true }); } catch (_) {} }
    } else {
      var back = helpReturn.get(pop);
      var now = document.activeElement;
      helpReturn.delete(pop);
      if (back && back !== document.body && document.contains(back) && back.focus && (!now || now === document.body || pop.contains(now))) { try { back.focus({ preventScroll: true }); } catch (_) {} }
    }
  }, true);

  window.MentriaUI = {
    copyText: copyText,
    copyButton: copyButton,
    toast: toast,
    undoToast: undoToast,
    floatSupported: floatSupported,
    takeSharedFile: takeSharedFile,
    consumeShared: consumeShared,
    sendTargets: sendTargets,
    sendTo: sendTo,
    sendMenu: sendMenu,
    sendLabel: sendLabel,
    floatWindow: floatWindow,
    status: status,
    segmented: segmented,
    debouncedSaver: debouncedSaver,
    sensorsGranted: sensorsGranted,
    downloadFile: downloadFile,
    canShareFile: canShareFile,
    shareFile: shareFile,
    migrateStore: migrateStore,
    modal: modal,
    keepTab: keepTab,
    overlay: overlay,
    backDismiss: backDismiss,
    toolTitle: toolTitle,
    localePrefix: localePrefix,
    windowMenu: windowMenu,
    tabFocused: tabFocused
  };
})();

(function () {
  'use strict';

  var SEARCH_WORD = /[\p{L}\p{N}\p{M}]/u;
  var SEARCH_SPLIT = /[^\p{L}\p{N}\p{M}]+/u;
  var SEARCH_CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff66-\uff9f]/;

  function searchLower(v) {
    return String(v == null ? '' : v).normalize('NFKC').toLowerCase().normalize('NFC');
  }

  function searchFold(v) {
    return searchLower(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function searchHit(text, term) {
    var i = text.indexOf(term);
    if (SEARCH_CJK.test(term)) return i !== -1;
    while (i !== -1) {
      if (i === 0 || !SEARCH_WORD.test(text.charAt(i - 1))) return true;
      i = text.indexOf(term, i + 1);
    }
    return false;
  }

  function searchScore(terms, name, text, words) {
    var inName = true, inWords = true;
    for (var i = 0; i < terms.length; i++) {
      var n = searchHit(name, terms[i]), w = n || searchHit(words, terms[i]);
      if (!w && !searchHit(text, terms[i])) return 0;
      if (!n) inName = false;
      if (!w) inWords = false;
    }
    if (inName) return name.indexOf(terms[0]) === 0 ? 4 : 3;
    return inWords ? 2 : 1;
  }

  function searchTokens(v) {
    return v.split(SEARCH_SPLIT).filter(Boolean);
  }

  function searchTerms(q) {
    var terms = searchTokens(q);
    return terms.length ? terms : [q];
  }

  function editsWithin(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return false;
    var before = [], prev = [], row, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      row = [i];
      var least = i;
      for (j = 1; j <= b.length; j++) {
        var same = a.charAt(i - 1) === b.charAt(j - 1);
        row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (same ? 0 : 1));
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) row[j] = Math.min(row[j], before[j - 2] + 1);
        if (row[j] < least) least = row[j];
      }
      if (least > limit) return false;
      before = prev;
      prev = row;
    }
    return prev[b.length] <= limit;
  }

  function searchNear(term, tokens) {
    if (SEARCH_CJK.test(term) || term.length < 5) return false;
    return tokens.some(function (token) {
      if (token.length < 5 || token.charAt(0) !== term.charAt(0)) return false;
      return editsWithin(term, token, Math.min(term.length, token.length) < 8 ? 1 : 2);
    });
  }

  function searchGuess(terms, name, words) {
    var inName = true, guessed = false;
    for (var i = 0; i < terms.length; i++) {
      var term = terms[i];
      if (name.some(function (t) { return t.indexOf(term) === 0; })) continue;
      if (searchNear(term, name)) { guessed = true; continue; }
      inName = false;
      if (words.some(function (t) { return t.indexOf(term) === 0; })) continue;
      if (!searchNear(term, words)) return 0;
      guessed = true;
    }
    return !guessed ? 0 : (inName ? 2 : 1);
  }

  function searchRank(query, items) {
    var lowered = searchLower(query).trim();
    var folded = searchFold(query).trim();
    if (!folded) return null;
    var hit = function (scores) { return scores.some(function (n) { return n > 0; }); };
    var run = function (prep, q) {
      var terms = searchTerms(q);
      return items.map(function (it) { return it ? searchScore(terms, prep(it[0]), prep(it[1]), prep(it[2])) : 0; });
    };
    var scores;
    if (lowered.normalize('NFD') !== folded) {
      scores = run(searchLower, lowered);
      if (hit(scores)) return scores;
    }
    return run(searchFold, folded);
  }

  function pairsOf(v) {
    var out = [];
    for (var i = 0; i < v.length - 1; i++) out.push(v.substr(i, 2));
    return out.length ? out : [v];
  }

  function likeness(a, b) {
    var left = pairsOf(a), right = pairsOf(b), total = left.length + right.length, same = 0;
    left.forEach(function (pair) {
      var at = right.indexOf(pair);
      if (at !== -1) { same++; right[at] = null; }
    });
    return 2 * same / total;
  }

  function searchClosest(query, items, most) {
    var terms = searchTerms(searchFold(query).trim());
    var long = terms.filter(function (term) { return term.length > 2 || SEARCH_CJK.test(term); });
    if (!long.length) return [];
    var rows = items.map(function (it, i) {
      var row = { i: i, guess: 0, likes: [] };
      if (!it) return row;
      var name = searchTokens(searchFold(it[0])), words = searchTokens(searchFold(it[2]));
      var tokens = name.concat(words).filter(function (token) { return token.length > 2 || SEARCH_CJK.test(token); });
      row.guess = searchGuess(terms, name, words);
      row.likes = long.map(function (term) {
        return tokens.reduce(function (best, token) {
          return SEARCH_CJK.test(term) || token.charAt(0) === term.charAt(0) ? Math.max(best, likeness(term, token)) : best;
        }, 0);
      });
      return row;
    });
    var known = long.map(function (_, t) { return rows.some(function (row) { return row.likes[t] >= 0.5; }); });
    var count = known.filter(Boolean).length;
    return rows.map(function (row) {
      var sum = row.likes.reduce(function (total, like, t) { return known[t] ? total + like : total; }, 0);
      return { i: row.i, like: row.guess || (count ? sum / count : 0) };
    }).filter(function (x) { return x.like >= 0.5; })
      .sort(function (a, b) { return b.like - a.like || a.i - b.i; })
      .slice(0, most).map(function (x) { return x.i; });
  }

  function pageLang() {
    return document.documentElement.getAttribute('lang') || 'en';
  }

  function formatNumber(n, digits, lang) {
    var d = digits || 0;
    try {
      return new Intl.NumberFormat(lang || pageLang(), { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
    } catch (_) {
      return Number(n).toFixed(d);
    }
  }

  var SIZE_UNITS_FR = { B: 'o', KB: 'Ko', MB: 'Mo', GB: 'Go', TB: 'To' };

  function formatSize(value, unit, digits, lang) {
    var l = lang || pageLang();
    var u = /^fr\b/i.test(l) ? (SIZE_UNITS_FR[unit] || unit) : unit;
    return formatNumber(value, digits, l) + '\u00a0' + u;
  }

  function formatBytes(n, digits, lang) {
    if (n == null || isNaN(n)) return '';
    var units = ['B', 'KB', 'MB', 'GB', 'TB'];
    var v = Number(n);
    var i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    var d = Array.isArray(digits) ? digits[Math.min(i, digits.length - 1)] : (i === 0 ? 0 : (digits == null ? 1 : digits));
    return formatSize(v, units[i], d, lang);
  }

  function sizeLabel(label, lang) {
    var m = /^\s*(\d+(?:\.\d+)?)\s*(B|KB|MB|GB|TB)\s*$/i.exec(String(label == null ? '' : label));
    if (!m) return String(label == null ? '' : label);
    var dot = m[1].indexOf('.');
    return formatSize(parseFloat(m[1]), m[2].toUpperCase(), dot < 0 ? 0 : m[1].length - dot - 1, lang);
  }

  var successSent = false, successTimer = 0;
  function success(tool, opts) {
    if (successSent) return;
    var after = opts && opts.after;
    if (after) {
      if (!successTimer) successTimer = setTimeout(function () { successTimer = 0; success(tool); }, after);
      return;
    }
    successSent = true;
    try { window.dispatchEvent(new CustomEvent('mentria:success', { detail: { tool: tool || '' } })); } catch (_) {}
  }

  Object.assign(window.MentriaUI, {
    success: success,
    searchRank: searchRank,
    searchClosest: searchClosest,
    formatNumber: formatNumber,
    formatSize: formatSize,
    formatBytes: formatBytes,
    sizeLabel: sizeLabel
  });
})();

(function () {
  'use strict';
  var S = window.MentriaStore;
  var LIB = window.MENTRIA_LIBRARY || [];
  function arr(key) { var v = S ? S.get('ui', key) : null; return Array.isArray(v) ? v.slice() : []; }
  function put(key, v) { if (S) S.set('ui', key, v); }
  function emit() { try { document.dispatchEvent(new CustomEvent('mentria:toolschange')); } catch (_) {} }
  function isLibrary(slug) { return LIB.indexOf(slug) !== -1; }
  function extInstalled(id) {
    var reg = S ? S.get('ext', 'registry') : null;
    return Array.isArray(reg) && reg.some(function (e) { return !!e && !!e.manifest && e.manifest.id === id; });
  }
  function has(slug) {
    if (typeof slug === 'string' && slug.indexOf('ext-') === 0) return extInstalled(slug.slice(4));
    if (arr('added_tools').indexOf(slug) !== -1) return true;
    return !isLibrary(slug) && arr('removed_tools').indexOf(slug) === -1;
  }
  function snapshot() { return { added: arr('added_tools'), removed: arr('removed_tools'), pins: arr('pinned_tools') }; }
  function restore(b) { put('added_tools', b.added); put('removed_tools', b.removed); put('pinned_tools', b.pins); emit(); }
  function add(slug) {
    var before = snapshot();
    var added = before.added.slice();
    if (isLibrary(slug) && added.indexOf(slug) === -1) added.push(slug);
    put('added_tools', added);
    put('removed_tools', before.removed.filter(function (x) { return x !== slug; }));
    emit();
    return function () { restore(before); };
  }
  function remove(slug) {
    var before = snapshot();
    var removed = before.removed.slice();
    if (!isLibrary(slug) && removed.indexOf(slug) === -1) removed.push(slug);
    put('removed_tools', removed);
    put('added_tools', before.added.filter(function (x) { return x !== slug; }));
    put('pinned_tools', before.pins.filter(function (x) { return x !== slug; }));
    emit();
    return function () { restore(before); };
  }
  function migrate() {
    if (!S || !LIB.length || S.get('ui', 'tools_set') === 1) return;
    var usage = {};
    try { usage = JSON.parse(localStorage.getItem('mentria_tool_usage')) || {}; } catch (_) {}
    var pins = arr('pinned_tools'), added = arr('added_tools'), saved = [];
    try { saved = S.list('tools') || []; } catch (_) {}
    LIB.forEach(function (slug) {
      var own = [];
      try { own = S.list(slug.replace(/-/g, '_')) || []; } catch (_) {}
      var data = own.length > 0 || saved.some(function (k) { return k === slug || k.indexOf(slug + '.') === 0 || k.indexOf(slug + '_') === 0 || k.indexOf(slug.replace(/-/g, '_')) === 0; });
      if ((usage[slug] || pins.indexOf(slug) !== -1 || data) && added.indexOf(slug) === -1) added.push(slug);
    });
    if (added.length) put('added_tools', added);
    S.set('ui', 'tools_set', 1);
  }
  function follow() {
    var moved = window.MENTRIA_MOVED || {}, usage = null, changed = false;
    var olds = Object.keys(moved).filter(function (old) { return moved[old] !== old; });
    if (!S || !olds.length) return;
    function rename(from, to, value) {
      var meta = S.getMeta('ui', from);
      S.set('ui', to, value, { mtime: (meta ? meta.mtime : 0) + 1 });
    }
    ['pinned_tools', 'added_tools', 'removed_tools'].forEach(function (key) {
      var list = arr(key);
      if (!list.some(function (s) { return olds.indexOf(s) !== -1; })) return;
      rename(key, key, list.map(function (s) { return olds.indexOf(s) !== -1 ? moved[s] : s; }).filter(function (s, i, all) { return all.indexOf(s) === i; }));
    });
    try { usage = JSON.parse(localStorage.getItem('mentria_tool_usage')); } catch (_) {}
    olds.forEach(function (old) {
      var to = moved[old], full = S.get('ui', 'fullscreen.' + old);
      if (full !== null) {
        if (S.get('ui', 'fullscreen.' + to) === null) rename('fullscreen.' + old, 'fullscreen.' + to, full);
        S.remove('ui', 'fullscreen.' + old);
      }
      if (!usage || !usage[old]) return;
      var a = usage[old], b = usage[to] || {};
      usage[to] = { count: (a.count || 0) + (b.count || 0), last: Math.max(a.last || 0, b.last || 0) };
      delete usage[old];
      changed = true;
    });
    if (changed) try { localStorage.setItem('mentria_tool_usage', JSON.stringify(usage)); } catch (_) {}
  }
  follow();
  migrate();
  window.MentriaApps = { has: has, add: add, remove: remove, isLibrary: isLibrary };
})();
