(function (root) {
  'use strict';

  const PLAIN = 1;
  const SPACE = 2;
  const FULL = 4;
  const SPLIT = 8;
  const LETTER = 16;
  const DIGIT = 32;
  const HIDDEN = 64;
  const KNOWN = 128;

  const NL = 10;
  const CR = 13;
  const isBreak = (code) => code === NL || code === CR || code === 11 || code === 0x2028 || code === 0x2029;

  const SPLITS = [[0x2E80, 0x2FFF], [0x3001, 0x303F], [0x3041, 0x312F], [0x3190, 0x9FFF], [0xF900, 0xFAFF], [0xFE30, 0xFE4F], [0xFF01, 0xFF0F], [0xFF1A, 0xFF20], [0xFF3B, 0xFF40], [0xFF5B, 0xFF9F], [0xFFE0, 0xFFE6]];
  const FULLS = [[0x1100, 0x115F], [0x2460, 0x24FF], [0x2776, 0x2793], [0x2E80, 0x303E], [0x3041, 0xA4CF], [0xA960, 0xA97F], [0xAC00, 0xD7A3], [0xF900, 0xFAFF], [0xFE10, 0xFE19], [0xFE30, 0xFE6F], [0xFF01, 0xFF60], [0xFFE0, 0xFFE6]];
  const PLAINS = [[0x20, 0x7E], [0xA0, 0xAC], [0xAE, 0x2FF], [0x370, 0x3FF], [0x400, 0x482], [0x48A, 0x52F], [0x2000, 0x200A], [0x2010, 0x2027], [0x202F, 0x205F], [0x20A0, 0x20C0], [0x2100, 0x2BFF], [0x2E80, 0x3029], [0x3030, 0x3098], [0x309B, 0x312F], [0x3131, 0x318E], [0x3190, 0xA48C], [0xAC00, 0xD7A3], [0xF900, 0xFAFF], [0xFF01, 0xFF9F], [0xFFE0, 0xFFE6]];
  const HIDDENS = [[0, 8], [0x0C, 0x0C], [0x0E, 0x1F], [0x7F, 0x9F], [0xAD, 0xAD], [0x61C, 0x61C], [0x180B, 0x180F], [0x200B, 0x200F], [0x202A, 0x202E], [0x2060, 0x206F], [0xFE00, 0xFE0F], [0xFEFF, 0xFEFF], [0xFFF9, 0xFFFB], [0xE0000, 0xE0FFF]];
  const CIRCLED = [[0x2460, 0x24FF], [0x2776, 0x2793]];
  const inside = (list, code) => { for (let i = 0; i < list.length; i++) if (code >= list[i][0] && code <= list[i][1]) return true; return false; };

  const IS_LETTER = /\p{L}/u;
  const IS_DIGIT = /\p{N}/u;
  const IS_PICTURE = /\p{Extended_Pictographic}/u;
  const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}\p{Regional_Indicator}/u;

  const TYPED = { 0x301C: 2, 0x2212: 2, 0x2016: 2, 0x2014: 2, 0xA2: 2, 0xA3: 2, 0xAC: 2, 0xA5: 1, 0x203E: 1 };
  let shift = null;
  function shiftSizes() {
    if (shift) return shift;
    const sizes = new Uint8Array(65536);
    for (let c = 0; c < 0x80; c++) sizes[c] = 1;
    for (let c = 0xFF61; c <= 0xFF9F; c++) sizes[c] = 1;
    try {
      const bytes = [];
      for (let lead = 0x81; lead <= 0xFC; lead++) {
        if (lead > 0x9F && lead < 0xE0) continue;
        for (let trail = 0x40; trail <= 0xFC; trail++) if (trail !== 0x7F) bytes.push(lead, trail, NL);
      }
      new root.TextDecoder('shift_jis').decode(new Uint8Array(bytes)).split('\n').forEach((c) => {
        const code = c.charCodeAt(0);
        if (c.length === 1 && code >= 0x80 && code !== 0xFFFD && !(code >= 0xE000 && code < 0xF900) && !sizes[code]) sizes[code] = 2;
      });
    } catch (_) {}
    for (const code of Object.keys(TYPED)) sizes[code] = TYPED[code];
    shift = sizes;
    return shift;
  }

  const known = new Uint8Array(65536);
  function learn(code) {
    const c = String.fromCharCode(code);
    let f = KNOWN;
    const hidden = inside(HIDDENS, code);
    if (inside(PLAINS, code)) f |= PLAIN;
    if (hidden) f |= HIDDEN;
    else if (/\s/.test(c)) f |= SPACE;
    if (inside(SPLITS, code)) f |= SPLIT;
    else if (IS_LETTER.test(c)) f |= LETTER;
    else if (IS_DIGIT.test(c) && !inside(CIRCLED, code)) f |= DIGIT;
    if (inside(FULLS, code) || (code > 0x7F && shiftSizes()[code] === 2) || (code >= 0x2000 && IS_PICTURE.test(c))) f |= FULL;
    known[code] = f;
    return f;
  }
  const kindOf = (code) => known[code] || learn(code);

  let joined = null;
  function byHand(text, visit) {
    if (!joined) {
      const mark = '[\\p{M}\\u200C\\u200D\\u{1F3FB}-\\u{1F3FF}\\u{E0020}-\\u{E007F}\\uFF9E\\uFF9F]*';
      const tail = '[\\p{M}\\u200C\\u{1F3FB}-\\u{1F3FF}\\u{E0020}-\\u{E007F}\\uFF9E\\uFF9F]*';
      joined = new RegExp('\\p{Regional_Indicator}\\p{Regional_Indicator}' + mark +
        '|\\p{Extended_Pictographic}' + tail + '(?:\\u200D\\p{Extended_Pictographic}' + tail + ')*' + mark +
        '|[\\u1100-\\u115F\\uA960-\\uA97C]*(?:[\\uAC00-\\uD7A3]|[\\u1160-\\u11A7\\uD7B0-\\uD7C6])[\\u1160-\\u11A7\\uD7B0-\\uD7C6]*[\\u11A8-\\u11FF\\uD7CB-\\uD7FB]*' + mark +
        '|[\\u1100-\\u115F\\uA960-\\uA97C]+' + mark +
        '|[\\p{Cc}\\u200B\\u200E\\u200F\\u2028-\\u202E\\u2060-\\u206F\\uFEFF\\u00AD]' +
        '|[^]' + mark, 'gu');
    }
    joined.lastIndex = 0;
    for (let m = joined.exec(text); m; m = joined.exec(text)) visit(m.index, m.index + m[0].length);
  }

  const canSegment = typeof Intl === 'object' && typeof Intl.Segmenter === 'function';
  let cutter = null;
  function cut(text, visit) {
    if (!canSegment) { byHand(text, visit); return; }
    if (!cutter) cutter = new Intl.Segmenter('en', { granularity: 'grapheme' });
    for (const s of cutter.segment(text)) visit(s.index, s.index + s.segment.length);
  }

  function clusters(text, visit) {
    const n = text.length;
    let i = 0;
    while (i < n) {
      const code = text.charCodeAt(i);
      if (isBreak(code)) {
        const end = code === CR && text.charCodeAt(i + 1) === NL ? i + 2 : i + 1;
        if (visit(i, end, NL) === false) return;
        i = end;
        continue;
      }
      const next = i + 1 < n ? text.charCodeAt(i + 1) : NL;
      const alone = kindOf(code) & PLAIN;
      if (alone && (isBreak(next) || kindOf(next) & PLAIN)) {
        if (visit(i, i + 1, code) === false) return;
        i++;
        continue;
      }
      let end = i + 1;
      while (end < n) {
        const a = text.charCodeAt(end - 1);
        const b = text.charCodeAt(end);
        if (isBreak(b) || (kindOf(a) & PLAIN && kindOf(b) & PLAIN)) break;
        end++;
      }
      const run = text.slice(i, end);
      const base = i;
      let stop = false;
      cut(run, (a, b) => {
        if (stop) return;
        let from = a;
        for (let k = a + 1; k <= b; k++) {
          const here = k < b ? run.charCodeAt(k) : 0;
          if (k === b || here === 0xFF9E || here === 0xFF9F || (run.charCodeAt(k - 1) === 0xFF9E || run.charCodeAt(k - 1) === 0xFF9F)) {
            if (visit(base + from, base + k, run.charCodeAt(from)) === false) { stop = true; return; }
            from = k;
          }
        }
      });
      if (stop) return;
      i = end;
    }
  }

  const breakSize = (text, start, wide) => { const c = text.charCodeAt(start); return c > 0x7F ? 3 : c === 11 ? 1 : wide; };
  const composed = (s) => { try { return s.normalize('NFC'); } catch (_) { return s; } };

  function traits(text, start, end, code, out) {
    if (end - start === 1 && (code < 0xD800 || code > 0xDFFF)) {
      const f = kindOf(code);
      out.hidden = (f & HIDDEN) !== 0;
      out.space = (f & SPACE) !== 0;
      out.full = (f & FULL) !== 0;
      out.split = (f & SPLIT) !== 0;
      out.letter = (f & LETTER) !== 0;
      out.digit = (f & DIGIT) !== 0;
      out.utf8 = code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
      out.sjis = code < 0x80 ? 1 : shiftSizes()[code];
      return out;
    }
    const s = text.slice(start, end);
    const first = s.codePointAt(0);
    let hidden = true;
    let utf8 = 0;
    let letter = false;
    let digit = false;
    for (const c of s) {
      const p = c.codePointAt(0);
      if (!inside(HIDDENS, p)) hidden = false;
      utf8 += p < 0x80 ? 1 : p < 0x800 ? 2 : p < 0x10000 ? 3 : 4;
    }
    const f = first < 0x10000 ? kindOf(first) : 0;
    const split = first < 0x10000 ? (f & SPLIT) !== 0 : first >= 0x1B000 && first < 0x1B170 || first >= 0x20000 && first < 0x40000;
    if (!split) { letter = IS_LETTER.test(s); digit = !letter && !EMOJI.test(s) && IS_DIGIT.test(s); }
    let sjis = 0;
    const sizes = shiftSizes();
    const c = composed(s);
    for (let i = 0; i < c.length; i++) {
      const size = sizes[c.charCodeAt(i)];
      if (!size) { sjis = 0; break; }
      sjis += size;
    }
    out.hidden = hidden;
    out.space = (f & SPACE) !== 0;
    out.full = (f & FULL) !== 0 || (first >= 0x1F000 && first < 0x1FB00) || (first >= 0x1B000 && first < 0x1B170) || (first >= 0x20000 && first < 0x40000) || EMOJI.test(s);
    out.split = split;
    out.letter = letter;
    out.digit = digit;
    out.utf8 = utf8;
    out.sjis = sjis;
    return out;
  }

  function wordReader(found) {
    let start = -1;
    let letter = false;
    let digit = false;
    let touches = false;
    const close = (bySplit) => {
      if (start < 0) return true;
      const ok = letter || (digit && !touches && !bySplit);
      const at = start;
      start = -1;
      return ok ? found(at) !== false : true;
    };
    return {
      close,
      take(at, t, isBreak) {
        if (isBreak || t.space) { touches = false; return close(false); }
        if (t.split) { const go = close(true); touches = true; return go; }
        if (t.hidden) return true;
        if (start < 0) { start = at; letter = false; digit = false; }
        if (t.letter) letter = true;
        if (t.digit) digit = true;
        return true;
      }
    };
  }

  function count(text, opts) {
    const breakBytes = opts && opts.crlf ? 2 : 1;
    const r = { chars: 0, solid: 0, breaks: 0, full: 0, half: 0, wide: 0, lines: 0, paragraphs: 0, words: 0, spaceless: 0, utf8: 0, sjis: 0, lost: [], hidden: 0 };
    if (!text) return r;
    const lost = new Map();
    const t = {};
    let filled = false;
    const words = wordReader(() => { r.words++; });
    clusters(text, (start, end, code) => {
      if (code === NL) {
        r.breaks++;
        r.utf8 += breakSize(text, start, breakBytes);
        r.sjis += breakBytes;
        if (filled) r.paragraphs++;
        filled = false;
        words.take(start, t, true);
        return;
      }
      traits(text, start, end, code, t);
      r.utf8 += t.utf8;
      words.take(start, t, false);
      if (t.hidden) { r.hidden++; return; }
      r.chars++;
      if (t.full) r.full++; else r.half++;
      if (!t.space) { r.solid++; filled = true; }
      if (t.split) r.spaceless++;
      if (t.sjis) r.sjis += t.sjis;
      else { const s = text.slice(start, end); lost.set(s, (lost.get(s) || 0) + 1); }
    });
    words.close(false);
    if (filled) r.paragraphs++;
    r.lines = r.breaks + 1;
    r.wide = r.full + r.half / 2;
    r.lost = [...lost];
    return r;
  }

  const ENDINGS = 'com|net|org|info|edu|gov|biz|io|ai|app|dev|me|tv|co|jp|kr|cn|tw|us|uk|ca|au|in|es|mx|ar|cl|br|pt|fr|be|ch|de|it|nl|eu';
  const LINK = new RegExp('(^|[^@\\w.\\-/])((?:https?:\\/\\/[^\\s\\u3000-\\u30FF\\u3400-\\u9FFF\\uFF00-\\uFFEF]+)|(?:(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:' + ENDINGS + ')(?![\\w\\-@])(?:\\/[^\\s\\u3000-\\u30FF\\u3400-\\u9FFF\\uFF00-\\uFFEF]*)?))', 'gi');
  function links(text) {
    const found = [];
    if (text.indexOf('.') < 0) return found;
    LINK.lastIndex = 0;
    for (let m = LINK.exec(text); m; m = LINK.exec(text)) {
      const start = m.index + m[1].length;
      const link = m[2].replace(/[.,!?;:'"’”)\]}]+$/, '');
      if (/^https?:\/\/[^/]/i.test(link) || !/^https?:/i.test(link)) found.push([start, start + link.length]);
      LINK.lastIndex = start + m[2].length;
    }
    return found;
  }

  const postWeight = (p) => (p <= 4351 || (p >= 8192 && p <= 8205) || (p >= 8208 && p <= 8223) || (p >= 8242 && p <= 8247) ? 1 : 2);
  function postOf(text, start, end, code) {
    if (code === NL) return 1;
    if (end - start === 1) return postWeight(code);
    const s = text.slice(start, end);
    if (EMOJI.test(s)) return 2;
    let w = 0;
    for (const c of composed(s)) w += postWeight(c.codePointAt(0));
    return w;
  }
  function eachPost(text, visit) {
    const found = links(text);
    let k = 0;
    clusters(text, (start, end, code) => {
      while (k < found.length && start >= found[k][1]) k++;
      if (k < found.length && start >= found[k][0]) return start === found[k][0] ? visit(start, 23) : true;
      return visit(start, postOf(text, start, end, code));
    });
    return found.length;
  }
  function post(text) {
    let total = 0;
    const found = eachPost(text, (_, w) => { total += w; });
    return { count: total, links: found };
  }

  const BASIC = new Set("@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà");
  const DOUBLE = new Set('^{}\\[]~|€');
  function pack(sizes, units, one, many) {
    if (!units) return { messages: 0, per: one, left: one };
    if (units <= one) return { messages: 1, per: one, left: one - units };
    let messages = 1;
    let used = 0;
    for (let i = 0; i < sizes.length; i++) {
      if (used + sizes[i] > many) { messages++; used = 0; }
      used += sizes[i];
    }
    return { messages, per: many, left: many - used };
  }
  function sms(text) {
    const sizes = [];
    const wide = [];
    const odd = new Set();
    let units = 0;
    let long = 0;
    for (const c of text.replace(/\r\n?|[\u000B\u2028\u2029]/g, '\n')) {
      const size = DOUBLE.has(c) ? 2 : 1;
      if (size === 1 && !BASIC.has(c)) odd.add(c);
      sizes.push(size);
      units += size;
      wide.push(c.length);
      long += c.length;
    }
    const plain = pack(sizes, units, 160, 153);
    if (!odd.size) return { units, plain: true, odd: [], instead: plain.messages, ...plain };
    return { units: long, plain: false, odd: [...odd], instead: plain.messages, ...pack(wide, long, 70, 67) };
  }

  function sjis(text) {
    let total = 0;
    const t = {};
    clusters(text, (start, end, code) => { total += code === NL ? 1 : traits(text, start, end, code, t).sjis; });
    return total;
  }

  function measure(text, unit, opts) {
    if (unit === 'post') return post(text).count;
    if (unit === 'sms') return sms(text).units;
    return count(text, opts)[unit];
  }

  function indexAt(text, unit, max, opts) {
    const breakBytes = opts && opts.crlf ? 2 : 1;
    let at = text.length;
    if (unit === 'words') {
      let n = 0;
      const t = {};
      const reader = wordReader((start) => { if (++n > max) { at = start; return false; } return true; });
      let open = true;
      clusters(text, (start, end, code) => {
        if (code !== NL) traits(text, start, end, code, t);
        open = reader.take(start, t, code === NL);
        return open;
      });
      if (open) reader.close(false);
      return at;
    }
    let sum = 0;
    const take = (start, w) => {
      if (w && sum + w > max) { at = start; return false; }
      sum += w;
      return true;
    };
    if (unit === 'post') { eachPost(text, take); return at; }
    const t = {};
    clusters(text, (start, end, code) => {
      if (code === NL) return take(start, unit === 'utf8' ? breakSize(text, start, breakBytes) : unit === 'sjis' ? breakBytes : 0);
      traits(text, start, end, code, t);
      if (unit === 'utf8') return take(start, t.utf8);
      if (t.hidden) return true;
      if (unit === 'sjis') return take(start, t.sjis);
      if (unit === 'solid') return take(start, t.space ? 0 : 1);
      if (unit === 'wide') return take(start, t.full ? 1 : 0.5);
      return take(start, 1);
    });
    return at;
  }

  function eachHalf(text, visit) {
    const t = {};
    clusters(text, (start, end, code) => {
      if (code === NL) return true;
      traits(text, start, end, code, t);
      return t.hidden || t.full ? true : visit(start, end);
    });
  }
  function half(text) {
    const seen = new Map();
    eachHalf(text, (a, b) => { const c = text.slice(a, b); seen.set(c, (seen.get(c) || 0) + 1); return true; });
    return [...seen];
  }
  function halfAt(text, char, from) {
    let first = null;
    let hit = null;
    eachHalf(text, (a, b) => {
      if (text.slice(a, b) !== char) return true;
      if (!first) first = [a, b];
      if (a >= from) { hit = [a, b]; return false; }
      return true;
    });
    return hit || first;
  }

  root.CounterModel = { clusters, count, measure, indexAt, post, sms, sjis, half, halfAt, traits, segmenter: canSegment };
})(self);
