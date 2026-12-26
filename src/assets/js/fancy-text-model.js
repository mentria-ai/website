(function (root) {
  'use strict';

  const UP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const LOW = 'abcdefghijklmnopqrstuvwxyz';
  const DIGITS = '0123456789';
  const SHOWN = 320;

  const spell = (map, from, to) => {
    const next = Array.isArray(to) ? to : [...to];
    [...from].forEach((c, i) => map.set(c, next[i]));
    return map;
  };
  const count = (map, from, start) => spell(map, from, [...from].map((_, i) => String.fromCodePoint(start + i)));
  const letters = (upper, lower, digit, holes) => {
    const map = new Map();
    count(map, UP, upper);
    count(map, LOW, lower);
    if (digit) count(map, DIGITS, digit);
    for (const c in holes || {}) map.set(c, holes[c]);
    return map;
  };

  const bubble = letters(0x24B6, 0x24D0);
  spell(bubble, DIGITS, '⓪①②③④⑤⑥⑦⑧⑨');

  const smallCaps = spell(new Map(), LOW, 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ');
  spell(smallCaps, 'œæ', 'ɶᴁ');

  const wide = new Map([[' ', '\u3000']]);
  for (let code = 0x21; code < 0x7F; code++) wide.set(String.fromCharCode(code), String.fromCharCode(code + 0xFEE0));

  const turned = new Map();
  spell(turned, LOW, 'ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz');
  spell(turned, UP, '∀ᗺƆᗡƎℲ⅁HIſ⋊⅂WNOԀÒᴚS⊥∩ΛMX⅄Z');
  spell(turned, DIGITS, '0ƖᘔƐᔭϛ9ㄥ86');
  spell(turned, 'œæ', 'ᴔᴂ');
  spell(turned, '.,\'"!?¡¿_‾&()[]{}<>«»‘’“”', '˙‘,„¡¿!?‾_⅋)(][}{><»«,,„„');
  spell(turned, '\u0300\u0301\u0302\u0303\u0304\u0306\u0307\u0308\u030A\u030C\u0327', '\u0316\u0317\u032C\u0330\u0331\u032F\u0323\u0324\u0325\u032D\u0312');

  const STYLES = [
    { id: 'bold', map: letters(0x1D5D4, 0x1D5EE, 0x1D7EC) },
    { id: 'italic', map: letters(0x1D608, 0x1D622) },
    { id: 'serif-bold', map: letters(0x1D400, 0x1D41A, 0x1D7CE) },
    { id: 'serif-italic', map: letters(0x1D434, 0x1D44E, 0, { h: 'ℎ' }) },
    { id: 'script', map: letters(0x1D49C, 0x1D4B6, 0, { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' }) },
    { id: 'gothic', map: letters(0x1D504, 0x1D51E, 0, { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' }) },
    { id: 'outline', map: letters(0x1D538, 0x1D552, 0x1D7D8, { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' }) },
    { id: 'bubble', map: bubble, bare: true },
    { id: 'square', map: letters(0x1F130, 0x1F130), bare: true },
    { id: 'small-caps', map: smallCaps, bare: true },
    { id: 'wide', map: wide, bare: true },
    { id: 'strike', mark: '\u0336' },
    { id: 'under', mark: '\u035F' },
    { id: 'upside-down', map: turned, turn: true }
  ];
  const byId = new Map(STYLES.map((s) => [s.id, s]));

  const EMOJI = /\p{Emoji_Presentation}|\p{Regional_Indicator}|[\uFE0F\u20E3]/u;
  const LETTER = /[A-Za-z0-9œæ]/;
  const LINED = /^[!-~\u00A1-\u00AC\u00AE-\u02AF\u0384-\u03CE\u0400-\u0481\u048A-\u0513\u1E00-\u1E9B\u1EA0-\u1EF9\u1F00-\u1FFF\u2010-\u2027\u2030-\u203A\u20A0-\u20BF]/;
  const BORROWED = /[\u1400-\u167F\u2100-\u22FF]/;
  const LEAD = '[\\u1100-\\u115F\\uA960-\\uA97C]';
  const TAIL = '[\\u1160-\\u11FF\\uD7B0-\\uD7FB]';
  const HANGUL = `${LEAD}*(?:[\\uAC00-\\uD7A3]|${TAIL})${TAIL}*|${LEAD}+`;
  const JOINED = '(?:\\u200D\\p{Extended_Pictographic}|[\\p{M}\\p{Emoji_Modifier}\\u200C\\u200D\\uFF9E\\uFF9F\\u{E0020}-\\u{E007F}])*';
  const BY_HAND = new RegExp(`\\r\\n|[\\r\\n]|(?:\\p{Regional_Indicator}{2}|${HANGUL}|\\P{M})${JOINED}|\\p{M}+`, 'gsu');
  const cutter = typeof Intl === 'object' && typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : null;

  function* pieces(text) {
    if (cutter) for (const part of cutter.segment(text)) yield part.segment;
    else for (const part of text.matchAll(BY_HAND)) yield part[0];
  }
  function clusters(text, most) {
    const out = [];
    for (const piece of pieces(text)) {
      if (out.length === most) break;
      out.push(piece);
    }
    return out;
  }

  function fit(cluster, { map, bare }) {
    const parts = [...cluster.normalize('NFD')];
    const first = map.get(parts[0]);
    if (!first || EMOJI.test(cluster)) return null;
    return parts.length > 1 && (bare || BORROWED.test(first)) ? null : parts;
  }
  function swap(cluster, style) {
    if (cluster.length === 1 && style.map.has(cluster)) return style.map.get(cluster);
    const parts = fit(cluster, style);
    if (!parts) return cluster;
    let changed = false;
    let out = '';
    for (const c of parts) {
      const to = style.map.get(c);
      if (to !== undefined && to !== c) changed = true;
      out += to === undefined ? c : to;
    }
    return changed ? out.normalize('NFC') : cluster;
  }
  const mark = (cluster, line) => (LINED.test(cluster) && !EMOJI.test(cluster) ? cluster + line : cluster);

  function turns(text, style) {
    if (!LETTER.test(text) && !LETTER.test(text.normalize('NFD'))) return false;
    for (const piece of pieces(text)) {
      const parts = fit(piece, style);
      if (parts && LETTER.test(parts[0])) return true;
    }
    return false;
  }

  function draw(style, parts) {
    const out = parts.map((c) => (style.mark ? mark(c, style.mark) : swap(c, style)));
    if (style.turn) out.reverse();
    return out.join('');
  }
  function make(id, text) {
    const style = byId.get(id);
    return style.turn && !turns(text, style) ? text : draw(style, clusters(text));
  }

  function ending(text) {
    const from = Math.max(0, text.length - (SHOWN + 2) * 12);
    const parts = clusters(text.slice(from));
    if (from) parts.shift();
    return { parts: parts.slice(-SHOWN), cut: from > 0 || parts.length > SHOWN };
  }
  function opening(text) {
    const parts = clusters(text, SHOWN + 1);
    return { parts: parts.slice(0, SHOWN), cut: parts.length > SHOWN };
  }
  function preview(id, text) {
    const style = byId.get(id);
    const still = style.turn && !turns(text, style);
    const { parts, cut } = style.turn && !still ? ending(text) : opening(text);
    return (still ? parts.join('') : draw(style, parts)) + (cut ? '…' : '');
  }

  root.FancyText = { STYLES: STYLES.map((s) => s.id), make, preview, clusters };
})(typeof self === 'undefined' ? this : self);
