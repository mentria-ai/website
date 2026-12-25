/* markdown.js — global markdown renderer for Mentria pages.
 *
 * Loads the locally-vendored `marked` (src/assets/js/marked.esm.js) — the
 * single markdown renderer shared by ai-chat, quote, and markdown-pdf.
 *
 * Exposes:  window.renderMarkdown(text) → htmlString
 *           window.renderMarkdownReady → Promise (resolves once the marked
 *           upgrade settles; await it before a first render that needs tables)
 *
 * Loading model: synchronous-by-fallback. We install a vanilla JS
 * fallback at script-tag execution time so callers never see undefined.
 * marked.js loads in the background (~30-50 KB gzipped, fetched in
 * parallel with the model weights so it's effectively free). When marked
 * arrives, we swap renderMarkdown to use it for richer output.
 *
 * Safety: rendered HTML is passed through an allowlist sanitizer before
 * return — only a fixed set of formatting tags/attributes survive, and
 * scripts, event handlers, and unsafe URL schemes are stripped — so model
 * or user output cannot inject active content.
 */
(function (global) {
  'use strict';

  /* ── Vanilla fallback (no deps) ───────────────────────────────── */

  function escapeHtml(s) {
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderFallback(input, opts) {
    let s = input.replace(/\ue000/g, '');

    /* fenced code blocks first — content stashed pre-escape */
    const codeBlocks = [];
    s = s.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g, function (_m, lang, body) {
      const idx = codeBlocks.length;
      const cls = lang ? ' class="md-lang-' + escapeHtml(lang) + '"' : '';
      codeBlocks.push('<pre><code' + cls + '>' + escapeHtml(body.replace(/\n$/, '')) + '</code></pre>');
      return ' CB' + idx + ' ';
    });

    /* inline `code` */
    const inlineCode = [];
    s = s.replace(/`([^`\n]+)`/g, function (_m, code) {
      const idx = inlineCode.length;
      inlineCode.push('<code>' + escapeHtml(code) + '</code>');
      return ' IC' + idx + ' ';
    });

    s = escapeHtml(s);
    if (opts.html) s = s.replace(/&lt;(\/?)(em|strong|b|i|sub|sup|del|ins|code|br)\s*\/?&gt;/gi, '<$1$2>');
    else {
      if (opts.basicTags) s = s.replace(/&lt;(\/?)(em|strong|b|i)&gt;/gi, '<$1$2>');
      if (opts.basicTags || opts.lineBreaks) s = s.replace(/&lt;br(?: ?\/)?&gt;/gi, '<br>');
    }

    /* emphasis — bold first so * inside doesn't trip italic match */
    s = s.replace(/\*\*([^*\n](?:[^*\n]|\*(?!\*))*?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n][^*\n]*?)\*(?!\*)/g, '$1<em>$2</em>');

    const lines = s.split('\n');
    const out = [];
    let listType = null;
    let para = [];
    function flushPara() { if (para.length) { out.push('<p>' + para.join('<br>') + '</p>'); para = []; } }
    function closeList() { if (listType) { out.push('</' + listType + '>'); listType = null; } }
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      const olm = trimmed.match(/^(\d+)\.\s+(.+)$/);
      const ulm = trimmed.match(/^[-*+]\s+(.+)$/);
      if (olm) {
        flushPara();
        if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; }
        out.push('<li>' + olm[2] + '</li>');
      } else if (ulm) {
        flushPara();
        if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; }
        out.push('<li>' + ulm[1] + '</li>');
      } else if (!trimmed) {
        flushPara(); closeList();
      } else {
        closeList();
        para.push(trimmed);
      }
    }
    flushPara(); closeList();

    let html = out.join('\n');
    html = html.replace(/ ?IC(\d+) ?/g, function (_m, n) { return inlineCode[+n]; });
    html = html.replace(/ ?CB(\d+) ?/g, function (_m, n) { return codeBlocks[+n]; });
    return html;
  }

  const SANITIZE_ALLOWED = {
    __proto__: null,
    A: ['href', 'title'], P: [], BR: [], HR: [], EM: [], STRONG: [], B: [], I: [],
    DEL: [], INS: [], SUB: [], SUP: [], CODE: ['class'], PRE: [], BLOCKQUOTE: [],
    UL: [], OL: ['start'], LI: [], H1: [], H2: [], H3: [], H4: [], H5: [], H6: [],
    TABLE: [], THEAD: [], TBODY: [], TR: [], TH: ['align'], TD: ['align'],
    IMG: ['src', 'alt', 'title'], SPAN: [], INPUT: ['checked', 'disabled', 'type']
  };

  const DROP_WITH_CONTENT = { __proto__: null, SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1 };
  const CODE_CLASS = /^(?:language|md-lang)-[A-Za-z0-9_+#.-]{1,40}$/;

  function safeUrl(value, isImg) {
    const u = String(value).replace(/[\u0000-\u0020\u0085\u00a0\u1680\u2000-\u200f\u2028\u2029\u202f\u205f\u2060\u3000\ufeff]+/g, '').toLowerCase();
    if (/^(https?:|mailto:|tel:)/.test(u)) return true;
    if (isImg && /^data:image\//.test(u)) return true;
    if (/^[a-z][a-z0-9+.-]*:/.test(u)) return false;
    return true;
  }

  const reader = (proto, name) => {
    const own = Object.getOwnPropertyDescriptor(global[proto].prototype, name);
    return (node, arg) => (own.get || own.value).call(node, arg);
  };

  let read = null;

  function copyAllowed(from, to, doc, pictures) {
    for (const node of Array.from(read.childNodes(from))) {
      const type = read.nodeType(node);
      if (type === 3) { to.appendChild(doc.createTextNode(node.data)); continue; }
      if (type !== 1) continue;
      const tag = read.tagName(node);
      const allow = SANITIZE_ALLOWED[tag];
      if (!allow) {
        if (!DROP_WITH_CONTENT[tag]) copyAllowed(node, to, doc, pictures);
        continue;
      }
      if (tag === 'IMG' && !pictures) continue;
      if (tag === 'INPUT' && !((read.getAttribute(node, 'type') || '').toLowerCase() === 'checkbox' && read.getAttribute(node, 'disabled') !== null)) continue;
      const copy = doc.createElement(tag);
      for (const name of allow) {
        let value = read.getAttribute(node, name);
        if (value === null) continue;
        if (name === 'type') value = 'checkbox';
        if ((name === 'href' || name === 'src') && !safeUrl(value, tag === 'IMG')) continue;
        if (name === 'class' && !CODE_CLASS.test(value)) continue;
        copy.setAttribute(name, value);
      }
      copyAllowed(node, copy, doc, pictures);
      to.appendChild(copy);
    }
  }

  function labelTasks(root) {
    const boxes = root.querySelectorAll ? root.querySelectorAll('li > input[type="checkbox"]') : [];
    boxes.forEach(function (box) {
      if (box.hasAttribute('aria-label') || box.hasAttribute('aria-labelledby')) return;
      let text = '';
      box.parentNode.childNodes.forEach(function (n) {
        if (n === box) return;
        if (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')) return;
        text += n.textContent;
      });
      text = text.replace(/\s+/g, ' ').trim();
      if (text) box.setAttribute('aria-label', text.slice(0, 160));
    });
  }

  function sanitizeHtml(html, pictures) {
    if (!html) return '';
    if (typeof document === 'undefined') return String(html).replace(/<[^>]*>/g, '');
    if (!read) read = {
      childNodes: reader('Node', 'childNodes'),
      nodeType: reader('Node', 'nodeType'),
      tagName: reader('Element', 'tagName'),
      getAttribute: reader('Element', 'getAttribute')
    };
    const tpl = document.createElement('template');
    tpl.innerHTML = String(html);
    const doc = tpl.content.ownerDocument;
    const clean = doc.createElement('div');
    copyAllowed(tpl.content, clean, doc, pictures);
    labelTasks(clean);
    return clean.innerHTML;
  }

  const wrap = (render) => function (input, opts) {
    if (!input) return '';
    const src = String(input);
    const on = (name) => !!opts && opts[name] === true;
    const mode = { html: on('html'), basicTags: on('basicTags'), lineBreaks: on('lineBreaks') };
    try {
      return sanitizeHtml(render(src, mode), !mode.lineBreaks);
    } catch (_) {
      return '<p>' + escapeHtml(src).replace(/\n/g, '<br>') + '</p>';
    }
  };

  global.renderMarkdown = wrap(renderFallback);

  let markReady;
  global.renderMarkdownReady = new Promise(function (resolve) { markReady = resolve; });

  (async function upgradeToMarked() {
    try {
      const mod = await import('/assets/js/marked.esm.js');
      if (typeof mod.Marked !== 'function') return;
      const LINE_BREAK = /^<br(?: ?\/)?>/i;
      const BASIC_TAG = /^<(\/?)(em|strong|b|i)>/i;
      const DEEP_QUOTE = /^(?: {0,3}>){40}/;
      const EMPHASIS_WORK = 5e6;
      let mode = null;
      let work = 0;
      const marked = new mod.Marked({ gfm: true, breaks: true, pedantic: false });
      marked.use({
        tokenizer: {
          html() { return mode.html ? false : undefined; },
          tag(src) {
            if (mode.html) return false;
            const br = (mode.basicTags || mode.lineBreaks) && LINE_BREAK.exec(src);
            if (br) return { type: 'br', raw: br[0] };
            const tag = mode.basicTags && BASIC_TAG.exec(src);
            return tag ? { type: 'html', raw: tag[0], text: '<' + tag[1] + tag[2].toLowerCase() + '>' } : undefined;
          },
          blockquote(src) { return DEEP_QUOTE.test(src) ? undefined : false; },
          emStrong(src) {
            if (src[0] === '*' || src[0] === '_') work += src.length;
            return work > EMPHASIS_WORK ? undefined : false;
          }
        }
      });

      global.renderMarkdown = wrap(function (input, opts) {
        mode = opts;
        work = 0;
        return marked.parse(opts.html ? input : input.replace(/ {200,}/g, ' '.repeat(200)));
      });
    } catch (err) {
      console.warn('[markdown] marked unavailable, using vanilla fallback:', err);
    } finally {
      if (markReady) markReady();
    }
  })();
})(typeof window !== 'undefined' ? window : globalThis);
