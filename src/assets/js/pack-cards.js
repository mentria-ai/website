(function (global) {
  'use strict';
  var P = global.MentriaPacks;
  if (!P) return;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
  }
  function norm(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.,;:!?'"’]/g, ''); }
  function inline(html) { return html.replace(/^<p>|<\/p>\s*$/g, ''); }
  function plain(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = html;
    return tpl.content.textContent.trim();
  }

  function Ctx(opts) {
    this.pack = opts.pack;
    this.mode = opts.mode || 'quiz';
    this.lang = opts.lang || document.documentElement.lang || 'en';
    this.t = opts.t || function (k) { return k; };
    this.native = !!opts.native;
    this.sectionOf = opts.sectionOf || function () { return null; };
    this.getProgress = opts.getProgress || function () { return P.getProgress(opts.pack.id); };
    this.onAnswer = opts.onAnswer || function () {};
    this.onContinue = opts.onContinue || function () {};
    this.live = opts.live || function () {};
  }
  Ctx.prototype.tx = function (v) { return P.text(v, this.lang); };
  Ctx.prototype.md = function (v) {
    var s = this.tx(v);
    if (!s) return '';
    return global.renderMarkdown ? global.renderMarkdown(s, this.native ? { html: true } : { basicTags: true }) : '<p>' + esc(s) + '</p>';
  };

  function render(card, opts) {
    var ctx = opts instanceof Ctx ? opts : new Ctx(opts);
    var s = el('article', 'deck__slide pack-slide');
    s.dataset.cardId = card.id;
    s.dataset.type = card.type;
    var interactive = !!P.INTERACTIVE[card.type];
    var picture = card.image ? P.safeCover(card.image, P.MAX_BYTES) : null;
    if (picture) {
      var img = el('img', 'deck__slide-img');
      img.src = picture;
      img.alt = card.caption ? plain(ctx.md(card.caption)) : ctx.tx(card.title || '');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', function () { img.classList.add('is-broken'); });
      img.addEventListener('load', function () {
        img.classList.add('is-loaded');
        if (img.dataset.warm && img.decode) img.decode().catch(function () {});
      });
      if (interactive || card.type === 'checkpoint') img.classList.add('pack-slide__bg');
      s.appendChild(img);
      s.style.setProperty('--slide-bg', 'url("' + picture + '")');
    } else {
      var ph = el('div', 'deck__slide-img deck__slide-img--placeholder pack-slide__ph');
      if (global.MentriaBackdrop) {
        var uri = global.MentriaBackdrop.dataUri(ctx.pack.id + '/' + card.id, { dim: interactive || card.type === 'checkpoint' ? 0.55 : 1 });
        ph.style.backgroundImage = 'url("' + uri + '")';
        ph.style.backgroundSize = 'cover';
        ph.style.backgroundPosition = 'center';
        s.style.setProperty('--slide-bg', 'url("' + uri + '")');
      }
      s.appendChild(ph);
    }
    var body;
    switch (card.type) {
      case 'slide': body = renderSlide(card, ctx); break;
      case 'image': body = renderImage(card, ctx, s); break;
      case 'mcq': body = renderMcq(card, ctx); break;
      case 'cloze': body = renderCloze(card, ctx); break;
      case 'order': body = renderOrder(card, ctx); break;
      case 'match': body = renderMatch(card, ctx); break;
      case 'canvas': body = renderCanvas(card, ctx); break;
      case 'ask': body = renderAsk(card, ctx); break;
      case 'checkpoint': body = renderCheckpoint(card, ctx); break;
      default: body = renderUnsupported(card, ctx);
    }
    s.appendChild(body);
    if (card.guess) s.appendChild(renderGuess(card, ctx));
    return s;
  }

  var STOPS = '.!?…', CJK_STOPS = '。！？', CLOSERS = '"\'”’)]」』）';
  function sentences(text) {
    var out = [], start = 0, i = 0, n = text.length, depth = 0;
    while (i < n) {
      var ch = text.charAt(i);
      if (ch === '<') {
        var close = text.indexOf('>', i);
        if (close < 0) break;
        var tag = text.slice(i + 1, close);
        if (tag.charAt(0) === '/') depth = Math.max(0, depth - 1);
        else if (tag.charAt(tag.length - 1) !== '/' && !/^(br|hr|img|wbr)\b/i.test(tag)) depth++;
        i = close + 1;
        continue;
      }
      if (!depth && (CJK_STOPS.indexOf(ch) >= 0 || STOPS.indexOf(ch) >= 0)) {
        var j = i + 1;
        while (j < n && (CLOSERS.indexOf(text.charAt(j)) >= 0 || STOPS.indexOf(text.charAt(j)) >= 0)) j++;
        var cjk = CJK_STOPS.indexOf(ch) >= 0;
        if (cjk || j >= n || /\s/.test(text.charAt(j))) {
          out.push(text.slice(start, j).trim());
          while (j < n && /\s/.test(text.charAt(j))) j++;
          start = j;
          i = j;
          continue;
        }
      }
      i++;
    }
    if (start < n && text.slice(start).trim()) out.push(text.slice(start).trim());
    return out;
  }
  function splitLead(text) {
    var cjk = (text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length > text.length * 0.3;
    var limit = cjk ? 110 : 240;
    if (text.length <= limit + 60) return null;
    var paras = text.split(/\n{2,}/);
    var first = sentences(paras[0]);
    if (first.length < 2 && paras.length < 2) return null;
    var lead = first[0], k = 1;
    while (k < first.length && ((lead.length + 1 + first[k].length) <= limit || lead.length < limit * 0.4)) { lead += (cjk ? '' : ' ') + first[k]; k++; }
    var rest = first.slice(k).join(cjk ? '' : ' ');
    var tail = paras.slice(1).join('\n\n');
    rest = rest && tail ? rest + '\n\n' + tail : (rest || tail);
    if (!rest || rest.length < 40) return null;
    return { lead: lead, rest: rest };
  }

  function foldIfLong(body, more) {
    var done = false;
    var ro = null;
    var check = function () {
      if (done || !body.offsetHeight) return;
      done = true;
      if (ro) ro.disconnect();
      if (body.scrollHeight > global.innerHeight * 0.45) {
        body.classList.add('is-collapsed');
        more.hidden = false;
        try { body.dispatchEvent(new CustomEvent('pack:fold', { bubbles: true })); } catch (_) {}
      }
    };
    if (global.ResizeObserver) { ro = new global.ResizeObserver(check); ro.observe(body); }
    else global.setTimeout(check, 0);
  }

  function equation(html) {
    var box = el('div', 'deck__eq', html);
    var sync = function () {
      var clipped = box.scrollWidth > box.clientWidth + 1;
      if (clipped) box.tabIndex = 0; else box.removeAttribute('tabindex');
      box.classList.toggle('is-clipped', clipped);
      box.classList.toggle('is-end', clipped && box.scrollLeft + box.clientWidth >= box.scrollWidth - 2);
    };
    box.addEventListener('scroll', sync, { passive: true });
    if (global.ResizeObserver) new global.ResizeObserver(sync).observe(box);
    else global.setTimeout(sync, 0);
    return box;
  }

  function renderSlide(card, ctx) {
    var t = ctx.t;
    var o = el('div', 'deck__slide-overlay pack-overlay');
    if (card.title) o.appendChild(el('p', 'pack-overlay__title', esc(ctx.tx(card.title))));
    if (card.caption) o.appendChild(el('p', 'deck__caption', inline(ctx.md(card.caption))));
    if (card.equation_html && ctx.native) o.appendChild(equation(card.equation_html));
    if (card.body) {
      var parts = splitLead(ctx.tx(card.body));
      var body = el('div', 'deck__body pack-body', parts ? ctx.md(parts.lead) + '<div class="pack-body__rest">' + ctx.md(parts.rest) + '</div>' : ctx.md(card.body));
      o.appendChild(body);
      if (parts) {
        var more = el('button', 'deck__more pack-more', esc(t('more')));
        more.type = 'button';
        more.hidden = true;
        more.setAttribute('aria-expanded', 'false');
        more.addEventListener('click', function () {
          if (more.hidden) return;
          var open = body.classList.toggle('is-collapsed');
          more.textContent = open ? t('more') : t('less');
          more.setAttribute('aria-expanded', open ? 'false' : 'true');
        });
        o.appendChild(more);
        foldIfLong(body, more);
      }
    }
    return o;
  }

  var tipSeq = 0;
  function renderImage(card, ctx, slide) {
    var t = ctx.t;
    var wrap = el('div', 'pack-image');
    var img = slide.querySelector('img.deck__slide-img');
    function nameSpots() {
      Array.prototype.forEach.call(wrap.querySelectorAll('.pack-hotspot'), function (b) {
        b.textContent = b.getAttribute('aria-label');
        b.style.color = '#fff';
        b.style.font = '600 0.9rem/1.2 var(--font-body, sans-serif)';
        b.style.padding = '4px';
        b.style.overflowWrap = 'anywhere';
      });
    }
    if (img) {
      img.classList.remove('deck__slide-img');
      img.classList.add('pack-image__img');
      img.addEventListener('error', function () {
        img.classList.add('deck__slide-img');
        nameSpots();
      });
      wrap.appendChild(img);
    }
    var tip = el('div', 'pack-hotspot-tip');
    tip.hidden = true;
    tip.id = 'pack-tip-' + (++tipSeq);
    var seen = {};
    function closeTip() {
      Array.prototype.forEach.call(wrap.querySelectorAll('.pack-hotspot'), function (x) { x.classList.remove('is-open'); x.setAttribute('aria-expanded', 'false'); });
      tip.hidden = true;
      tip.dataset.n = '';
    }
    (card.hotspots || []).forEach(function (h, j) {
      var b = el('button', 'pack-hotspot');
      var label = ctx.tx(h.label);
      b.type = 'button';
      b.style.left = h.x + '%'; b.style.top = h.y + '%'; b.style.width = h.w + '%'; b.style.height = h.h + '%';
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-expanded', 'false');
      b.setAttribute('aria-controls', tip.id);
      b.dataset.n = String(j + 1);
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var open = tip.dataset.n === b.dataset.n && !tip.hidden;
        closeTip();
        if (open) return;
        b.classList.add('is-open');
        b.setAttribute('aria-expanded', 'true');
        tip.dataset.n = b.dataset.n;
        tip.innerHTML = '<strong>' + esc(label) + '</strong>' + (h.body ? ctx.md(h.body) : '');
        tip.hidden = false;
        var hb = b.getBoundingClientRect(), bb = box.getBoundingClientRect();
        var top = hb.bottom - bb.top + 14;
        if (top + tip.offsetHeight > bb.height - 8) top = Math.max(8, hb.top - bb.top - 14 - tip.offsetHeight);
        tip.style.top = top + 'px';
        var said = tip.textContent.slice(tip.firstChild.textContent.length).trim();
        ctx.live(said ? label + ': ' + said : label);
        seen[j] = true;
        if (Object.keys(seen).length >= card.hotspots.length && !slide.dataset.answered) { slide.dataset.answered = '1'; ctx.onAnswer(card, true); }
      });
      wrap.appendChild(b);
    });
    if (!img) nameSpots();
    wrap.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || tip.hidden) return;
      e.preventDefault();
      e.stopPropagation();
      closeTip();
    });
    var o = el('div', 'deck__slide-overlay pack-overlay pack-overlay--thin');
    if (card.title) o.appendChild(el('p', 'pack-overlay__title', esc(ctx.tx(card.title))));
    if (card.caption) o.appendChild(el('p', 'deck__caption', inline(ctx.md(card.caption))));
    if ((card.hotspots || []).length) o.appendChild(el('p', 'pack-overlay__hint', esc(t('hotspot_hint', { n: card.hotspots.length }))));
    var box = el('div', 'pack-image-wrap');
    box.appendChild(wrap);
    box.appendChild(tip);
    box.appendChild(o);
    if (img) {
      var fit = function () {
        if (!tip.hidden) closeTip();
        var W = box.clientWidth, H = box.clientHeight, iw = img.naturalWidth, ih = img.naturalHeight;
        if (!W || !H || !iw || !ih) return;
        var w = W, h = W * ih / iw;
        if (h > H) { h = H; w = H * iw / ih; }
        wrap.style.cssText = 'left:' + ((W - w) / 2) + 'px;top:' + ((H - h) / 2) + 'px;width:' + w + 'px;height:' + h + 'px;right:auto;bottom:auto';
      };
      if (img.complete) fit(); else img.addEventListener('load', fit);
      if (global.ResizeObserver) new global.ResizeObserver(fit).observe(box);
      else global.addEventListener('resize', fit);
    }
    return box;
  }

  function panel(card, ctx, titleKey) {
    var p = el('div', 'pack-card');
    if (card.title) p.appendChild(el('p', 'pack-card__kicker', esc(ctx.tx(card.title))));
    else if (titleKey) p.appendChild(el('p', 'pack-card__kicker', esc(ctx.t(titleKey))));
    return p;
  }

  function feedback(p, ctx, right, msg) {
    var f = p.querySelector('.pack-feedback') || el('div', 'pack-feedback');
    f.className = 'pack-feedback ' + (right ? 'is-right' : 'is-wrong');
    f.innerHTML = '<strong>' + esc(right ? ctx.t('correct') : ctx.t('wrong')) + '</strong>' + (msg ? ' <span>' + msg + '</span>' : '');
    p.appendChild(f);
    ctx.live(f.textContent);
  }

  function continueBtn(p, card, ctx) {
    if (p.querySelector('.pack-btn--continue')) return;
    var b = el('button', 'pack-btn pack-btn--primary pack-btn--continue', esc(ctx.t('continue')));
    b.type = 'button';
    b.addEventListener('click', function () { ctx.onContinue(card); });
    p.appendChild(b);
  }

  function guessExtra(slide) {
    var g = slide && slide.dataset.guessDistance;
    return g ? { distance: +g } : undefined;
  }

  function done(p, card, ctx, right) {
    var slide = p.closest('.pack-slide');
    if (slide && slide.dataset.answered) return;
    if (slide) slide.dataset.answered = '1';
    ctx.onAnswer(card, right, guessExtra(slide));
  }

  function refocus(p, had, target) {
    var a = document.activeElement;
    if (!had || (a && a !== document.body && !p.contains(a))) return;
    var f = target || p.querySelector('.pack-btn--continue');
    if (f) f.focus();
  }

  function renderMcq(card, ctx) {
    var t = ctx.t;
    var p = panel(card, ctx, 'kicker_question');
    p.appendChild(el('div', 'pack-card__q', ctx.md(card.question)));
    if (card.multi) p.appendChild(el('p', 'pack-card__note', esc(t('pick_all'))));
    var list = el('div', 'pack-choices');
    list.setAttribute('role', card.multi ? 'group' : 'radiogroup');
    var choices = card.choices.map(function (c, i) { return { c: c, i: i }; });
    if (card.shuffle !== false && ctx.mode === 'quiz') choices = shuffle(choices);
    var picked = {}, graded = false, check;
    choices.forEach(function (o) {
      var b = el('button', 'pack-choice');
      b.type = 'button';
      b.dataset.i = String(o.i);
      b.innerHTML = '<span class="pack-choice__mark" aria-hidden="true"></span><span class="pack-choice__text">' + inline(ctx.md(o.c.text)) + '</span>';
      var why = null;
      if (o.c.why) { why = el('div', 'pack-choice__why', ctx.md(o.c.why)); why.hidden = true; b.appendChild(why); }
      list.appendChild(b);
      if (ctx.mode === 'read') {
        b.disabled = true;
        if (o.c.correct) b.classList.add('is-correct');
        if (why) why.hidden = false;
        return;
      }
      b.addEventListener('click', function () {
        if (graded) return;
        if (card.multi) {
          picked[o.i] = !picked[o.i];
          b.classList.toggle('is-picked', !!picked[o.i]);
          b.setAttribute('aria-pressed', picked[o.i] ? 'true' : 'false');
          return;
        }
        picked = {}; picked[o.i] = true;
        grade();
      });
    });
    p.appendChild(list);
    if (ctx.mode === 'quiz' && card.multi) {
      check = el('button', 'pack-btn pack-btn--primary', esc(t('check')));
      check.type = 'button';
      check.addEventListener('click', function () { if (Object.keys(picked).some(function (k) { return picked[k]; })) grade(); });
      p.appendChild(check);
    }
    function grade() {
      graded = true;
      var hadFocus = p.contains(document.activeElement);
      var right = card.choices.every(function (c, i) { return !!c.correct === !!picked[i]; });
      var correctText = [];
      Array.prototype.forEach.call(list.children, function (b) {
        var i = +b.dataset.i, c = card.choices[i];
        b.disabled = true;
        b.setAttribute('aria-pressed', picked[i] ? 'true' : 'false');
        if (c.correct) {
          b.classList.add('is-correct');
          var label = b.querySelector('.pack-choice__text');
          if (label) correctText.push(label.textContent.trim());
        }
        if (picked[i] && !c.correct) b.classList.add('is-wrong');
        if (picked[i]) b.classList.add('is-picked');
        var why = b.querySelector('.pack-choice__why');
        if (why && (picked[i] || c.correct)) why.hidden = false;
      });
      if (check) check.remove();
      feedback(p, ctx, right, right ? '' : esc(t('answer_was')) + ' <em>' + correctText.map(esc).join(', ') + '</em>');
      continueBtn(p, card, ctx);
      done(p, card, ctx, right);
      refocus(p, hadFocus);
    }
    return p;
  }

  function renderCloze(card, ctx) {
    var t = ctx.t;
    var p = panel(card, ctx, 'kicker_fill');
    var raw = ctx.tx(card.text);
    var parts = raw.split(/\{\{[^}]*\}\}/);
    var answers = card.answers.map(function (a) { return Array.isArray(a) ? a.map(function (x) { return ctx.tx(x); }) : [ctx.tx(a)]; });
    var useChips = Array.isArray(card.chips) || card.typed === false;
    var q = el('div', 'pack-cloze');
    var blanks = [], active = 0, chipsWrap, check, graded = false;
    function setActive() { blanks.forEach(function (b, k) { b.classList.toggle('is-active', k === active && !b.dataset.val); }); }
    function returnChip(b) {
      var chip = chipsWrap && chipsWrap.querySelector('[data-val="' + CSS.escape(b.dataset.val) + '"]');
      if (chip) chip.disabled = false;
      b.dataset.val = ''; b.textContent = ''; b.classList.remove('is-filled');
    }
    parts.forEach(function (part, i) {
      if (part) q.appendChild(el('span', 'pack-cloze__t', esc(part)));
      if (i < answers.length) {
        var b;
        if (ctx.mode === 'read') {
          b = el('span', 'pack-cloze__blank is-filled is-correct', esc(answers[i][0]));
        } else if (useChips) {
          b = el('button', 'pack-cloze__blank');
          b.type = 'button';
          b.dataset.i = String(i);
          b.setAttribute('aria-label', t('blank_n', { n: i + 1 }));
          b.addEventListener('click', function () {
            if (graded) return;
            if (b.dataset.val) returnChip(b);
            active = i; setActive();
          });
        } else {
          b = el('input', 'pack-cloze__blank pack-cloze__input');
          b.type = 'text';
          b.autocomplete = 'off'; b.autocapitalize = 'off'; b.spellcheck = false;
          b.setAttribute('aria-label', t('blank_n', { n: i + 1 }));
          b.placeholder = t('type_here');
          b.style.width = Math.max(6, answers[i][0].length + 2) + 'ch';
          b.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); grade(); } });
        }
        blanks.push(b);
        q.appendChild(b);
      }
    });
    p.appendChild(q);
    if (ctx.mode === 'quiz' && useChips) {
      chipsWrap = el('div', 'pack-chips');
      var pool = shuffle(answers.map(function (a) { return a[0]; }).concat((card.chips || []).map(function (x) { return ctx.tx(x); })));
      pool.forEach(function (val) {
        var c = el('button', 'pack-chip', esc(val));
        c.type = 'button';
        c.dataset.val = val;
        c.addEventListener('click', function () {
          var target = blanks[active] && !blanks[active].dataset.val ? blanks[active] : blanks.filter(function (b) { return !b.dataset.val; })[0];
          if (!target) return;
          target.dataset.val = val; target.textContent = val; target.classList.add('is-filled');
          c.disabled = true;
          var nextEmpty = blanks.findIndex(function (b) { return !b.dataset.val; });
          active = nextEmpty < 0 ? active : nextEmpty;
          setActive();
        });
        chipsWrap.appendChild(c);
      });
      p.appendChild(chipsWrap);
      setActive();
    }
    if (ctx.mode === 'quiz') {
      check = el('button', 'pack-btn pack-btn--primary', esc(t('check')));
      check.type = 'button';
      check.addEventListener('click', grade);
      p.appendChild(check);
    }
    function grade() {
      if (graded) return;
      var vals = blanks.map(function (b) { return useChips ? (b.dataset.val || '') : b.value; });
      if (!vals.some(Boolean)) return;
      var hadFocus = p.contains(document.activeElement);
      var allRight = true;
      blanks.forEach(function (b, i) {
        var ok = answers[i].some(function (a) { return norm(a) === norm(vals[i]); });
        b.classList.toggle('is-correct', ok);
        b.classList.toggle('is-wrong', !ok);
        if (!ok) { allRight = false; b.title = answers[i][0]; }
      });
      graded = true;
      blanks.forEach(function (b) { b.disabled = true; });
      if (chipsWrap) Array.prototype.forEach.call(chipsWrap.children, function (c) { c.disabled = true; });
      if (check) check.remove();
      var reveal = allRight ? '' : esc(t('answer_was')) + ' <em>' + answers.map(function (a) { return esc(a[0]); }).join(', ') + '</em>';
      feedback(p, ctx, allRight, reveal);
      continueBtn(p, card, ctx);
      done(p, card, ctx, allRight);
      refocus(p, hadFocus);
    }
    return p;
  }

  function renderCheckpoint(card, ctx) {
    var t = ctx.t;
    var p = panel(card, ctx, 'kicker_checkpoint');
    p.appendChild(el('div', 'pack-card__text', ctx.md(card.summary)));
    var stats = el('p', 'pack-card__stats');
    stats.hidden = true;
    p.appendChild(stats);
    p.addEventListener('pack:enter', function () {
      var sec = ctx.sectionOf(card.id);
      var progress = ctx.getProgress();
      var right = 0, wrong = 0;
      (sec ? sec.cards : []).forEach(function (id) { var r = progress.cards[id]; if (!r) return; if (r.r === 'right') right++; if (r.r === 'wrong') wrong++; });
      stats.textContent = t('section_stats', { right: right, wrong: wrong });
      stats.hidden = !(right + wrong);
    });
    continueBtn(p, card, ctx);
    return p;
  }

  function renderUnsupported(card, ctx) {
    var p = panel(card, ctx, null);
    p.appendChild(el('p', 'pack-card__kicker', esc(card.type)));
    p.appendChild(el('p', 'pack-card__text', esc(ctx.t('unsupported'))));
    if (card.title) p.appendChild(el('p', 'pack-card__text', esc(ctx.tx(card.title))));
    continueBtn(p, card, ctx);
    return p;
  }

  function rangeStep(g) {
    var span = g.max - g.min;
    if (span >= 100) return Math.round(span / 100);
    if (Number.isInteger(g.min) && Number.isInteger(g.max) && Number.isInteger(g.answer)) return 1;
    return Math.pow(10, Math.floor(Math.log10(span / 100)));
  }

  function renderGuess(card, ctx) {
    var t = ctx.t, g = card.guess;
    var veil = el('div', 'pack-guess');
    var box = el('div', 'pack-card pack-card--guess');
    box.appendChild(el('p', 'pack-card__kicker', esc(t('your_guess'))));
    box.appendChild(el('div', 'pack-card__q', ctx.md(g.prompt)));
    var input, getVal, choicesWrap, pickedI = -1;
    if (g.kind === 'choice') {
      choicesWrap = el('div', 'pack-choices');
      g.choices.forEach(function (c, i) {
        var b = el('button', 'pack-choice', '<span class="pack-choice__mark" aria-hidden="true"></span><span class="pack-choice__text">' + esc(ctx.tx(c)) + '</span>');
        b.type = 'button';
        b.addEventListener('click', function () { pickedI = i; Array.prototype.forEach.call(choicesWrap.children, function (x) { x.classList.toggle('is-picked', x === b); }); lock.disabled = false; });
        choicesWrap.appendChild(b);
      });
      box.appendChild(choicesWrap);
      getVal = function () { return pickedI; };
    } else if (g.kind === 'range') {
      var row = el('div', 'pack-range');
      input = el('input', 'pack-range__input');
      input.type = 'range'; input.min = g.min; input.max = g.max; input.step = g.step || rangeStep(g);
      input.value = String(g.min + (g.max - g.min) / 2);
      var out = el('output', 'pack-range__out', esc(input.value + (g.unit ? ' ' + g.unit : '')));
      input.addEventListener('input', function () { out.textContent = input.value + (g.unit ? ' ' + g.unit : ''); });
      row.appendChild(input); row.appendChild(out);
      box.appendChild(row);
      getVal = function () { return +input.value; };
    } else {
      var nrow = el('div', 'pack-number');
      input = el('input', 'pack-number__input');
      input.type = 'number'; input.inputMode = 'decimal'; input.placeholder = t('type_here');
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); reveal(); } });
      nrow.appendChild(input);
      if (g.unit) nrow.appendChild(el('span', 'pack-number__unit', esc(g.unit)));
      box.appendChild(nrow);
      getVal = function () { return input.value === '' ? null : +input.value; };
    }
    var lock = el('button', 'pack-btn pack-btn--primary', esc(t('lock_in')));
    lock.type = 'button';
    if (g.kind === 'choice') lock.disabled = true;
    lock.addEventListener('click', reveal);
    box.appendChild(lock);
    var skip = el('button', 'pack-btn pack-btn--ghost', esc(t('skip')));
    skip.type = 'button';
    skip.addEventListener('click', function () { var had = leave(); veil.remove(); land(had); });
    box.appendChild(skip);
    veil.appendChild(box);
    veil.addEventListener('click', function (e) { e.stopPropagation(); });
    var home = null;
    function leave() {
      home = veil.parentNode;
      return veil.contains(document.activeElement);
    }
    function land(had) {
      if (!home || !had) return;
      var f = Array.prototype.find.call(home.querySelectorAll('input:not([disabled]), textarea:not([disabled]), button:not(.pack-more):not([disabled])'), function (x) { return !veil.contains(x); });
      if (!f) { home.tabIndex = -1; f = home; }
      refocus(home, had, f);
    }
    function reveal() {
      var v = getVal();
      if (v == null || (g.kind === 'choice' && v < 0)) return;
      var had = veil.contains(document.activeElement);
      var right, msg, distance = null;
      if (g.kind === 'choice') {
        right = v === g.answer;
        msg = esc(t('answer_was')) + ' <em>' + esc(ctx.tx(g.choices[g.answer])) + '</em>';
      } else {
        distance = Math.abs(v - g.answer);
        var tol = Math.abs(g.answer) * 0.1 || 1;
        right = distance <= tol;
        msg = esc(t('answer_was')) + ' <em>' + esc(String(g.answer) + (g.unit ? ' ' + g.unit : '')) + '</em>' + (distance ? ' · ' + esc(t('off_by', { n: +distance.toFixed(2) })) : ' · ' + esc(t('exact')));
      }
      lock.remove(); skip.remove();
      if (input) input.disabled = true;
      if (choicesWrap) Array.prototype.forEach.call(choicesWrap.children, function (b, i) { b.disabled = true; if (i === g.answer) b.classList.add('is-correct'); else if (i === v) b.classList.add('is-wrong'); });
      feedback(box, ctx, right, msg);
      var show = el('button', 'pack-btn pack-btn--primary', esc(t('reveal')));
      show.type = 'button';
      show.addEventListener('click', function () { var was = leave(); veil.classList.add('is-gone'); land(was); setTimeout(function () { veil.remove(); }, 260); });
      box.appendChild(show);
      refocus(veil, had, show);
      var slide = veil.closest('.pack-slide');
      if (P.INTERACTIVE[card.type] || card.type === 'canvas') {
        if (slide && distance != null) slide.dataset.guessDistance = String(distance);
        return;
      }
      if (slide) slide.dataset.answered = '1';
      ctx.onAnswer(card, right, { distance: distance });
    }
    return veil;
  }


  function renderOrder(card, ctx) {
    var t = ctx.t;
    var p = panel(card, ctx, 'kicker_order');
    p.appendChild(el('div', 'pack-card__q', ctx.md(card.prompt)));
    var correct = card.items.map(function (x) { return ctx.tx(x); });
    var shown = correct.slice();
    if (ctx.mode === 'quiz') { var tries = 0; do { shown = shuffle(correct); tries++; } while (tries < 8 && shown.join('||') === correct.join('||')); }
    var list = el('ol', 'pack-order');
    var graded = false;
    function renumber() { Array.prototype.forEach.call(list.children, function (li, i) { li.querySelector('.pack-order__n').textContent = String(i + 1); var up = li.querySelector('[data-dir="up"]'), dn = li.querySelector('[data-dir="down"]'); if (up) up.disabled = i === 0 || graded; if (dn) dn.disabled = i === list.children.length - 1 || graded; }); }
    shown.forEach(function (text) {
      var li = el('li', 'pack-order__item');
      li.dataset.text = text;
      li.innerHTML = '<span class="pack-order__n"></span><span class="pack-order__text">' + esc(text) + '</span>';
      if (ctx.mode === 'quiz') {
        var btns = el('span', 'pack-order__btns');
        [['up', t('move_up'), '<path d="M6 14l6-6 6 6"/>'], ['down', t('move_down'), '<path d="M6 10l6 6 6-6"/>']].forEach(function (d) {
          var b = el('button', 'pack-order__btn');
          b.type = 'button'; b.dataset.dir = d[0]; b.setAttribute('aria-label', d[1]); b.title = d[1];
          b.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d[2] + '</svg>';
          b.addEventListener('click', function () {
            if (graded) return;
            var sib = d[0] === 'up' ? li.previousElementSibling : li.nextElementSibling;
            if (!sib) return;
            if (d[0] === 'up') list.insertBefore(li, sib); else list.insertBefore(sib, li);
            renumber();
            if (!b.disabled) b.focus();
            else { var other = li.querySelector('[data-dir="' + (d[0] === 'up' ? 'down' : 'up') + '"]'); if (other && !other.disabled) other.focus(); }
          });
          btns.appendChild(b);
        });
        li.appendChild(btns);
      }
      list.appendChild(li);
    });
    p.appendChild(list);
    renumber();
    if (ctx.mode === 'read') { Array.prototype.forEach.call(list.children, function (li) { li.classList.add('is-correct'); }); return p; }
    var check = el('button', 'pack-btn pack-btn--primary', esc(t('check')));
    check.type = 'button';
    check.addEventListener('click', function () {
      if (graded) return;
      graded = true;
      var hadFocus = p.contains(document.activeElement);
      var right = true;
      Array.prototype.forEach.call(list.children, function (li, i) {
        var ok = li.dataset.text === correct[i];
        li.classList.toggle('is-correct', ok); li.classList.toggle('is-wrong', !ok);
        if (!ok) right = false;
      });
      renumber();
      check.remove();
      var msg = right ? '' : esc(t('answer_was')) + ' <em>' + correct.map(esc).join(' → ') + '</em>';
      feedback(p, ctx, right, msg);
      continueBtn(p, card, ctx);
      done(p, card, ctx, right);
      refocus(p, hadFocus);
    });
    p.appendChild(check);
    return p;
  }

  function renderMatch(card, ctx) {
    var t = ctx.t;
    var p = panel(card, ctx, 'kicker_match');
    p.appendChild(el('div', 'pack-card__q', ctx.md(card.prompt)));
    var pairs = card.pairs.map(function (pr) { return [ctx.tx(pr[0]), ctx.tx(pr[1])]; });
    var grid = el('div', 'pack-match');
    if (ctx.mode === 'read') {
      pairs.forEach(function (pr) {
        grid.appendChild(el('div', 'pack-match__row is-correct', '<span class="pack-match__cell">' + esc(pr[0]) + '</span><span class="pack-match__arrow" aria-hidden="true">→</span><span class="pack-match__cell">' + esc(pr[1]) + '</span>'));
      });
      p.appendChild(grid);
      return p;
    }
    p.appendChild(el('p', 'pack-card__note', esc(t('match_hint'))));
    var leftCol = el('div', 'pack-match__col'), rightCol = el('div', 'pack-match__col');
    var rights = shuffle(pairs.map(function (pr, i) { return { text: pr[1], i: i }; }));
    var selected = null, link = {}, graded = false;
    var leftBtns = [], rightBtns = [];
    var check = el('button', 'pack-btn pack-btn--primary', esc(t('check')));
    check.type = 'button';
    function paint() {
      leftBtns.forEach(function (b, i) { b.classList.toggle('is-selected', selected === i); b.setAttribute('aria-pressed', selected === i ? 'true' : 'false'); b.classList.toggle('is-paired', link[i] != null); b.dataset.pair = link[i] != null ? String((link[i] % 6) + 1) : ''; });
      rightBtns.forEach(function (b, j) { var li = Object.keys(link).find(function (k) { return link[k] === j; }); b.classList.toggle('is-paired', li != null); b.dataset.pair = li != null ? String((j % 6) + 1) : ''; });
      check.disabled = Object.keys(link).length !== pairs.length;
    }
    pairs.forEach(function (pr, i) {
      var b = el('button', 'pack-match__cell pack-match__btn', esc(pr[0]));
      b.type = 'button';
      b.addEventListener('click', function () {
        if (graded) return;
        if (link[i] != null) delete link[i];
        selected = i;
        paint();
      });
      leftBtns.push(b); leftCol.appendChild(b);
    });
    rights.forEach(function (r, j) {
      var b = el('button', 'pack-match__cell pack-match__btn', esc(r.text));
      b.type = 'button';
      b.addEventListener('click', function () {
        if (graded) return;
        var owner = Object.keys(link).find(function (k) { return link[k] === j; });
        if (owner != null) { delete link[owner]; if (selected == null) { selected = +owner; paint(); return; } }
        if (selected == null) return;
        var from = selected;
        link[selected] = j;
        selected = null;
        var nextFree = pairs.findIndex(function (_, k) { return link[k] == null; });
        if (nextFree >= 0) selected = nextFree;
        paint();
        ctx.live(t('match_paired', { a: pairs[from][0], b: r.text }));
      });
      rightBtns.push(b); rightCol.appendChild(b);
    });
    grid.appendChild(leftCol); grid.appendChild(rightCol);
    p.appendChild(grid);
    check.addEventListener('click', function () {
      if (graded || check.disabled) return;
      graded = true;
      var hadFocus = p.contains(document.activeElement);
      var right = true;
      pairs.forEach(function (pr, i) {
        var ok = rights[link[i]].text === pr[1];
        leftBtns[i].classList.toggle('is-correct', ok); leftBtns[i].classList.toggle('is-wrong', !ok);
        rightBtns[link[i]].classList.toggle('is-correct', ok); rightBtns[link[i]].classList.toggle('is-wrong', !ok);
        leftBtns[i].disabled = true; rightBtns[link[i]].disabled = true;
        if (!ok) right = false;
      });
      check.remove();
      var msg = right ? '' : esc(t('answer_was')) + ' <em>' + pairs.map(function (pr) { return esc(pr[0] + ' → ' + pr[1]); }).join(' · ') + '</em>';
      feedback(p, ctx, right, msg);
      continueBtn(p, card, ctx);
      done(p, card, ctx, right);
      refocus(p, hadFocus);
    });
    p.appendChild(check);
    selected = 0;
    paint();
    return p;
  }

  function themeSnapshot() {
    var cs = getComputedStyle(document.documentElement);
    var v = function (n, d) { return (cs.getPropertyValue(n) || '').trim() || d; };
    return { accent: v('--accent', '#6ef3c5'), bg: v('--term-bg', '#0b0e11'), fg: v('--term-fg', '#e6edf3'), muted: v('--term-muted', '#8b949e'), fontMono: v('--font-mono', 'monospace'), fontBody: v('--font-body', 'sans-serif') };
  }

  function renderCanvas(card, ctx) {
    var t = ctx.t;
    var wrap = el('div', 'pack-canvas');
    var frame = el('iframe', 'pack-canvas__frame');
    frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-pointer-lock');
    frame.setAttribute('title', ctx.tx(card.title || card.id));
    var token = Math.random().toString(36).slice(2);
    var theme = themeSnapshot();
    var boot = '<scr' + 'ipt>(function(){var T=' + JSON.stringify(token) + ';var post=function(m){parent.postMessage(Object.assign({mentriaCanvas:T},m),"*")};' +
      'window.mentria={theme:' + JSON.stringify(theme) + ',lang:' + JSON.stringify(ctx.lang) + ',done:function(r){post({type:"done",right:r!==false})},next:function(){post({type:"next"})},notify:function(m){post({type:"notify",text:String(m).slice(0,120)})}};' +
      'window.addEventListener("error",function(e){post({type:"error",text:String(e.message||"error")})});})();</scr' + 'ipt>';
    var origin = location.origin;
    var fonts = '@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url(' + origin + '/assets/fonts/inter-latin.woff2) format("woff2")}' +
      '@font-face{font-family:"JetBrains Mono";font-style:normal;font-weight:100 900;font-display:swap;src:url(' + origin + '/assets/fonts/jbm-latin.woff2) format("woff2")}';
    var meta = '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark"><style>' + fonts + 'html,body{margin:0;background:' + theme.bg + ';color:' + theme.fg + ';font-family:' + theme.fontBody + ';color-scheme:dark}</style>';
    frame.srcdoc = meta + boot + String(card.html);
    wrap.appendChild(frame);
    var bar = el('div', 'pack-canvas__bar');
    var hint = el('span', 'pack-canvas__hint', esc(ctx.tx(card.title || '') || t('canvas_hint')));
    bar.appendChild(hint);
    var cont = el('button', 'pack-btn pack-btn--primary pack-btn--continue', esc(t('continue')));
    cont.type = 'button';
    cont.addEventListener('click', function () { ctx.onContinue(card); });
    bar.appendChild(cont);
    wrap.appendChild(bar);
    var onMessage = function (e) {
      if (!e.data || e.data.mentriaCanvas !== token || e.source !== frame.contentWindow) return;
      if (e.data.type === 'done') {
        var slide = wrap.closest('.pack-slide');
        if (slide && !slide.dataset.answered) { slide.dataset.answered = '1'; ctx.onAnswer(card, e.data.right !== false, guessExtra(slide)); }
        hint.textContent = e.data.right === false ? t('wrong') : t('correct');
        hint.className = 'pack-canvas__hint ' + (e.data.right === false ? 'is-wrong' : 'is-right');
      } else if (e.data.type === 'next') ctx.onContinue(card);
      else if (e.data.type === 'notify') hint.textContent = e.data.text;
      else if (e.data.type === 'error') { hint.textContent = e.data.text; hint.className = 'pack-canvas__hint is-wrong'; }
    };
    window.addEventListener('message', onMessage);
    canvases.push({ wrap: wrap, off: function () { window.removeEventListener('message', onMessage); } });
    return wrap;
  }

  var canvases = [];
  function release(root) {
    canvases = canvases.filter(function (c) {
      if (!root.contains(c.wrap)) return true;
      c.off();
      return false;
    });
  }

  var enginePromise = null;
  var engineTier = null;
  var HINT_ONLY_TIERS = ['0.8b', 'b2-2b'];
  function loadEngine() {
    if (window.__mentriaEngine) { engineTier = window.__mentriaEngine.mentriaTier || null; return Promise.resolve(window.__mentriaEngine); }
    if (enginePromise) return enginePromise;
    enginePromise = Promise.all([import('/assets/js/mentria-model.js'), import('/assets/mentria/dist/mentria.mjs')]).then(function (mods) {
      var ensureModel = mods[0].ensureModel, MentriaEngine = mods[1].MentriaEngine;
      var createEngine = function () { var e = new MentriaEngine('/assets/mentria/dist/worker.mjs'); if (window.mentriaWrapEngine) window.mentriaWrapEngine(e); return e; };
      return ensureModel(createEngine, { cachedOnly: true }).then(function (res) { engineTier = res.tier; return res.engine; });
    });
    enginePromise.catch(function () { enginePromise = null; });
    return enginePromise;
  }
  function canUseModel() {
    try { return !!(navigator.gpu && localStorage.getItem('mentria-tier-validated')); } catch (_) { return false; }
  }
  var GRADE_SYSTEM = 'You grade a learner\'s short answer. Reply with exactly two lines. Line 1: VERDICT: RIGHT, VERDICT: PARTIAL or VERDICT: WRONG. Line 2: one short sentence of feedback addressed to the learner. No other text.';
  var HINT_SYSTEM = 'You help a learner check a short answer against a reference answer. Reply with one short sentence addressed to the learner that says what their answer gets right and what it is missing. No other text.';
  var ECHO = /^(one short sentence|line 2|verdict)/i;
  function firstLine(text) {
    return String(text || '').split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return x && !ECHO.test(x); })[0] || '';
  }
  function gradeWithModel(card, answer, ctx) {
    return Promise.all([loadEngine(), import('/assets/js/mentria-model.js')]).then(function (mods) {
      var engine = mods[0], stripThink = mods[1].stripThink;
      var ref = ctx.tx(card.model_answer || ''), rubric = ctx.tx(card.rubric || '');
      var hint = !!engineTier && HINT_ONLY_TIERS.indexOf(engineTier) >= 0;
      var user = 'Question: ' + ctx.tx(card.prompt) + (ref ? '\nReference answer: ' + ref : '') + (rubric ? '\nA good answer covers: ' + rubric : '') + '\nLearner\'s answer: ' + answer;
      var out = '';
      return engine.generate({ messages: [{ role: 'system', content: hint ? HINT_SYSTEM : GRADE_SYSTEM }, { role: 'user', content: user }], maxTokens: hint ? 64 : 96, temperature: 0, enableThinking: false }, function (ev) {
        if (typeof ev.token === 'string' && !/^<\|[^|]*\|>$/.test(ev.token)) out += ev.token;
      }).then(function () {
        out = stripThink(out);
        if (hint) return { verdict: null, text: firstLine(out).slice(0, 240) };
        var m = out.match(/VERDICT:\s*(RIGHT|PARTIAL|WRONG)/i);
        if (!m) throw new Error('no-verdict');
        var line = firstLine(out.replace(/[\s\S]*?VERDICT:\s*(RIGHT|PARTIAL|WRONG)\s*/i, ''));
        return { verdict: m[1].toLowerCase(), text: line.slice(0, 240) };
      });
    });
  }

  function renderAsk(card, ctx) {
    var t = ctx.t;
    var p = panel(card, ctx, 'kicker_ask');
    p.appendChild(el('div', 'pack-card__q', ctx.md(card.prompt)));
    var ref = el('div', 'pack-ask__ref');
    if (card.model_answer) ref.appendChild(el('div', 'pack-ask__ref-block', '<span class="pack-ask__label">' + esc(t('reference')) + '</span>' + ctx.md(card.model_answer)));
    if (card.rubric) ref.appendChild(el('div', 'pack-ask__ref-block', '<span class="pack-ask__label">' + esc(t('rubric')) + '</span>' + ctx.md(card.rubric)));
    if (ctx.mode === 'read') { if (ref.children.length) p.appendChild(ref); continueBtn(p, card, ctx); return p; }
    var ta = el('textarea', 'pack-ask__input');
    ta.rows = 4; ta.placeholder = t('type_here'); ta.setAttribute('aria-label', t('your_answer'));
    p.appendChild(ta);
    var actions = el('div', 'pack-card__actions pack-card__actions--start');
    var useModel = canUseModel();
    var check = el('button', 'pack-btn pack-btn--primary', esc(useModel ? t('check_model') : t('compare')));
    check.type = 'button';
    actions.appendChild(check);
    p.appendChild(actions);
    var finished = false;
    function finish(right, msg, had) {
      if (finished) return;
      finished = true;
      if (ref.children.length && !ref.parentNode) p.appendChild(ref);
      feedback(p, ctx, right, msg);
      continueBtn(p, card, ctx);
      done(p, card, ctx, right);
      refocus(p, had);
    }
    function selfGrade(why, had) {
      actions.innerHTML = '';
      if (ref.children.length) p.insertBefore(ref, actions);
      if (why) p.insertBefore(el('p', 'pack-card__note', esc(why)), actions);
      var yes = el('button', 'pack-btn pack-btn--primary', esc(t('self_right')));
      var no = el('button', 'pack-btn', esc(t('self_wrong')));
      yes.type = 'button'; no.type = 'button';
      yes.addEventListener('click', function () { var f = p.contains(document.activeElement); actions.remove(); finish(true, '', f); });
      no.addEventListener('click', function () { var f = p.contains(document.activeElement); actions.remove(); finish(false, '', f); });
      actions.appendChild(yes); actions.appendChild(no);
      if (why) ctx.live(why);
      refocus(p, had, yes);
    }
    check.addEventListener('click', function () {
      var answer = ta.value.trim();
      if (!answer) { ta.focus(); return; }
      var had = p.contains(document.activeElement);
      ta.disabled = true;
      if (!useModel) { selfGrade('', had); return; }
      check.disabled = true;
      check.textContent = t('checking');
      p.classList.add('is-busy');
      gradeWithModel(card, answer, ctx).then(function (v) {
        p.classList.remove('is-busy');
        if (!v.verdict) { selfGrade(v.text, had); return; }
        actions.remove();
        var msg = (v.verdict === 'partial' ? '<strong>' + esc(t('partial')) + '</strong> ' : '') + esc(v.text);
        finish(v.verdict === 'right', msg, had);
      }).catch(function (err) {
        p.classList.remove('is-busy');
        selfGrade(t(err && err.message === 'model-not-cached' ? 'model_missing' : 'model_failed'), had);
      });
    });
    return p;
  }

  global.MentriaPackCards = { render: render, release: release, Ctx: Ctx, esc: esc, el: el, grade: gradeWithModel };
})(typeof window !== 'undefined' ? window : globalThis);
