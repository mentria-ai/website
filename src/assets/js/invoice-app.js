(() => {
  'use strict';
  const M = window.InvoiceModel;
  const COPY = window.INVOICE_COPY;
  const store = window.MentriaStore;
  const root = document.getElementById('iv');
  if (!M || !COPY || !root) return;

  const $ = (id) => document.getElementById(id);
  const NS = 'invoice';
  const RAW = 'mentria-iv-';
  const lang = document.documentElement.lang || 'en';
  const tags = navigator.languages && navigator.languages.length ? [...navigator.languages] : [navigator.language || lang];
  const region = M.regionOf(tags);
  const localeOf = (l) => tags.find((t) => t.toLowerCase().split('-')[0] === l.toLowerCase().split('-')[0]) || l;
  const locale = localeOf(lang);
  const pageMark = (() => { try { return (new Intl.NumberFormat(lang).formatToParts(1.5).find((p) => p.type === 'decimal') || {}).value; } catch (_) { return '.'; } })();
  const words = { account: COPY.pay_account, holder: COPY.pay_holder, bank: COPY.pay_bank, mark: pageMark };
  const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  const toast = (text) => { if (window.MentriaUI && MentriaUI.toast) MentriaUI.toast(text); };
  let formUndo = null;
  const undo = (text, back) => (window.MentriaUI && MentriaUI.undoToast ? MentriaUI.undoToast(text, back) : null);
  const undoInForm = (text, back) => { formUndo = undo(text, back); };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const doc = $('iv-doc');
  const rowsBody = $('iv-rows');
  const table = $('iv-table');
  const payBox = $('iv-pay');
  const factsBox = $('iv-facts');
  const fileInput = $('iv-file');
  const logoFile = $('iv-logo-file');

  const home = { lang, locale, copy: COPY };
  let say = home;
  const voiceOf = (l) => {
    const copy = l && l !== lang && (window.INVOICE_PAPER || {})[l];
    return copy ? { lang: l, locale: localeOf(l), copy } : home;
  };
  const speaking = (l, act) => {
    say = voiceOf(l);
    try { return act(); } finally { say = home; }
  };
  const formats = new Map();
  const format = (opts) => {
    const key = say.locale + JSON.stringify(opts);
    if (!formats.has(key)) formats.set(key, new Intl.NumberFormat(say.locale, opts));
    return formats.get(key);
  };
  const markOf = (type) => {
    try { return (format({ style: 'currency', currency: 'EUR' }).formatToParts(1234567.5).find((p) => p.type === type) || {}).value; }
    catch (_) { return ''; }
  };
  const num = M.numbers(markOf('decimal') === ',' ? ',' : '.', lang.startsWith('en') && markOf('group') !== '.');
  const money = (minor, code, digits) => {
    const text = M.text(minor, digits);
    try { return format({ style: 'currency', currency: code, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(text); }
    catch (_) { return code + ' ' + text; }
  };
  const unitMoney = (canon, code, digits) => {
    const places = Math.min(12, Math.max(digits, (String(canon).split('.')[1] || '').length));
    try { return format({ style: 'currency', currency: code, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: places }).format(canon || '0'); }
    catch (_) { return code + ' ' + canon; }
  };
  const plainNumber = (canon) => { try { return format({ maximumFractionDigits: 12 }).format(canon || '0'); } catch (_) { return canon; } };
  const percent = (canon) => {
    const at = String(canon).split('.')[1] || '';
    try { return format({ style: 'unit', unit: 'percent', unitDisplay: 'short', maximumFractionDigits: Math.min(12, at.length) }).format(canon || '0'); }
    catch (_) { return canon + '%'; }
  };
  const today = () => {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const niceDate = (iso) => {
    const [y, m, d] = String(iso || '').split('-').map(Number);
    if (!y || !m || !d) return '';
    const at = new Date(2000, m - 1, d);
    at.setFullYear(y);
    try { return new Intl.DateTimeFormat(say.locale, { dateStyle: 'medium' }).format(at); }
    catch (_) { return String(iso); }
  };

  const unsaved = $('iv-unsaved');
  const failed = new Set();
  let why = null;
  const trouble = () => {
    if (!store) return 'blocked';
    const s = store.status();
    return s === 'blocked' || s === 'full' ? s : null;
  };
  const showUnsaved = (next) => {
    if (next === why) return;
    why = next;
    unsaved.hidden = !next;
    unsaved.querySelectorAll('[data-unsaved]').forEach((s) => { s.hidden = s.dataset.unsaved !== next; });
  };
  const noted = (key, ok) => {
    if (ok) failed.delete(key);
    else failed.add(key);
    showUnsaved(failed.size ? (trouble() === 'blocked' ? 'blocked' : 'full') : null);
    return ok;
  };
  if (trouble() === 'blocked') showUnsaved('blocked');
  const load = (key) => (store ? store.get(NS, key) : null);
  const save = (key, value) => noted(key, !!store && store.set(NS, key, value));
  const drop = (key) => { if (store && load(key) != null && store.remove(NS, key)) noted(key, true); };
  const getList = (key) => { const v = load(key); return Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && x.id) : []; };
  const getDocs = () => getList('docs').filter((d) => d.data && typeof d.data === 'object');
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const quiet = (key, value) => !!store && store.set(NS, key, value);
  const isOld = (d) => !(Number(d.data.version) >= 2);
  const alike = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const keptBook = () => { const v = load('kept'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
  const OLD_LABELS = ['pay_account', 'pay_holder', 'pay_bank'];
  const lift = (data) => {
    const p = M.upgrade(data, words);
    if (!(Number(data.version) >= 2)) p.pay.forEach((x) => {
      const key = OLD_LABELS.find((k) => COPY[k] === x.label);
      if (key) x.key = key;
    });
    return p;
  };
  const upgraded = (d) => {
    const k = isOld(d) && keptBook()[d.id];
    return k && k.d ? M.rejoin(d.data, k, words) : lift(d.data);
  };
  const remember = (docs, id, p, was) => {
    const book = keptBook(), next = {};
    docs.forEach((d) => { if (book[d.id]) next[d.id] = book[d.id]; });
    next[id] = { d: p, s: was || (book[id] || {}).s };
    quiet('kept', next);
  };
  const rejoinOld = () => {
    const docs = getDocs(), book = keptBook();
    let some = false;
    docs.forEach((d, i) => {
      const k = book[d.id];
      if (!k || !k.d || !isOld(d)) return;
      const p = M.rejoin(d.data, k, words);
      docs[i] = { id: d.id, savedAt: d.savedAt, data: p };
      book[d.id] = { d: p, s: d.data };
      some = true;
    });
    if (some && save('docs', docs)) quiet('kept', book);
  };
  const oldKeys = () => store.list(NS).filter(M.isOldField);
  const readOldForm = () => {
    const f = {};
    oldKeys().sort().forEach((k) => { f[k] = store.get(NS, k); });
    return f;
  };
  const dropOldForm = () => {
    oldKeys().forEach((k) => store.remove(NS, k));
    ['current_id', 'old_seen'].forEach((k) => { if (load(k) != null) store.remove(NS, k); });
  };
  const noteOldForm = () => {
    if (!store) return;
    const id = load('current_id'), book = keptBook(), k = id != null && book[id];
    const d = k && k.d && getDocs().find((x) => x.id === id);
    if (!d || isOld(d)) return;
    const form = M.fromFields(readOldForm(), d.data);
    if (!form || !M.hasContent(form) || alike(form, k.s)) return;
    const own = M.upgrade(k.d, words);
    if (!alike(Object.assign(M.rejoin(form, { d: k.d }, words), { pay: own.pay }), own)) return;
    k.s = form;
    quiet('kept', book);
  };
  const MONTH = 30 * 864e5;
  const noonOf = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(iso + 'T12:00').getTime() || 0 : 0);
  const moveOldForm = () => {
    if (!store) return null;
    try {
      const raw = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf(RAW) === 0) raw.push(k);
      }
      raw.forEach((k) => {
        const id = k.slice(RAW.length), value = localStorage.getItem(k);
        const opts = id === 'invoiceDate' && noonOf(value) ? { mtime: noonOf(value) } : {};
        if (load(id) != null || store.set(NS, id, value, opts)) localStorage.removeItem(k);
      });
    } catch (_) {}
    const f = readOldForm();
    const id = load('current_id');
    if (!Object.keys(f).length && id == null) return null;
    const docs = getDocs();
    const at = id == null ? -1 : docs.findIndex((d) => d.id === id);
    const form = M.fromFields(f, at < 0 ? null : docs[at].data);
    const print = M.printOf([id, f]);
    const first = at < 0 ? null : { id };
    if (load('old_seen') === print) {
      const last = Math.max(0, ...[...oldKeys(), 'current_id'].map((k) => (store.getMeta(NS, k) || {}).mtime || 0));
      if (Date.now() - last > MONTH && (load('open_id') != null || !first || save('open_id', id))) dropOldForm();
      return first;
    }
    const now = Date.now();
    if (at >= 0) {
      if (form && isOld(docs[at]) && M.hasContent(form) && !alike(M.upgrade(docs[at].data, words), M.upgrade(form, words))) {
        docs[at] = { id, savedAt: now, data: form };
        if (!save('docs', docs)) return { id, data: form };
      }
    } else if (form && M.hasContent(form)) {
      const own = id == null ? newId() : id;
      docs.push({ id: own, savedAt: now, data: form });
      if (!save('docs', docs)) return { id: own, data: form };
      if (id == null) quiet('current_id', own);
      quiet('old_seen', M.printOf([own, f]));
      return { id: own };
    } else if (form && load('draft') == null && load('open_id') == null) save('draft', { savedAt: (store.getMeta(NS, 'invoiceDate') || {}).mtime || noonOf(form.meta.invoiceDate) || now, data: form });
    quiet('old_seen', print);
    return first;
  };

  const amounts = new WeakMap();
  const isAmount = (n) => !!n && n.tagName === 'INPUT' && n.classList.contains('iv__amt');
  const isRate = (n) => 'rate' in n.dataset;
  const isOptional = (n) => n.classList.contains('iv__opt');
  const isMoney = (n) => 'money' in n.dataset || (n.id === 'discountInp' && picks.discountKind === 'amount');
  const style = () => M.moneyStyle(code(), region, tags);
  const readAmount = (n) => num.parse(n.value, isRate(n), isMoney(n) ? style() : null);
  const askIn = (n) => n.closest('td, .iv__sum-box');
  const unask = (n) => { const old = askIn(n).querySelector('.iv__ask'); if (old) old.remove(); };
  const unaskAll = () => doc.querySelectorAll('.iv__ask').forEach((x) => x.remove());
  const setAmount = (n, canon) => {
    const value = 'plus' in n.dataset && canon.startsWith('-') ? canon.slice(1) : canon;
    amounts.set(n, value);
    n.value = num.show(value);
  };
  const amountOf = (n) => (amounts.has(n) ? amounts.get(n) : readAmount(n));

  const growable = !CSS.supports('field-sizing', 'content');
  const grow = (ta) => {
    if (!growable || !ta.getClientRects().length) return;
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 2 + 'px';
  };
  const growAll = () => { if (growable) doc.querySelectorAll('textarea').forEach(grow); };

  const picks = { lang: '', dueTerm: '', showCode: false, taxMode: '', taxIncl: false, discountKind: 'percent' };
  const opened = { discount: false, shipping: false };
  const code = () => $('currencyInp').value;
  const taxName = () => $('taxNameInp').value.trim() || COPY.tax_default;

  const rows = () => [...rowsBody.children];
  const part = (row, f) => row.querySelector('[data-f="' + f + '"]');
  const readRow = (row) => ({
    Description: part(row, 'desc').value,
    Code: part(row, 'code').value,
    Quantity: amountOf(part(row, 'qty')),
    'Unit Price': amountOf(part(row, 'price')),
    Tax: amountOf(part(row, 'tax'))
  });
  const readPair = (row) => {
    const pair = { label: row.querySelector('[data-p="label"]').value, value: row.querySelector('[data-p="value"]').value }, { key } = row.dataset;
    return key && pair.label === COPY[key] ? Object.assign(pair, { key }) : pair;
  };
  const readPairs = (box) => [...box.children].map(readPair).filter((x) => x.label || x.value);
  const fields = (ids) => ids.reduce((o, id) => { o[id] = $(id).value; return o; }, {});
  const collect = () => ({
    version: 2,
    from: fields(M.FROM),
    billTo: fields(M.BILL),
    meta: {
      docTitle: $('docTitleInp').value,
      invnoInp: $('invnoInp').value,
      invoiceDate: $('invoiceDate').value,
      dueDate: $('dueDate').value,
      dueTerm: picks.dueTerm,
      currencyInp: code(),
      lang: picks.lang,
      showCode: picks.showCode,
      taxMode: picks.taxMode,
      taxName: $('taxNameInp').value,
      taxRate: amountOf($('taxRateInp')),
      taxIncl: picks.taxIncl,
      discount: amountOf($('discountInp')),
      discountKind: picks.discountKind,
      shipping: amountOf($('shippingInp')),
      shippingTax: $('shippingTaxInp').checked
    },
    lines: rows().map(readRow),
    pay: readPairs(payBox),
    facts: readPairs(factsBox),
    notes: $('notesInp').value,
    terms: $('termsInp').value
  });

  const name = () => rows().forEach((row, i) => row.querySelectorAll('[data-f]').forEach((n) => { n.id = n.dataset.f + (i + 1) + 'Inp'; }));
  const makeRow = (line) => {
    const row = $('iv-row').content.firstElementChild.cloneNode(true);
    part(row, 'desc').value = line.Description;
    part(row, 'code').value = line.Code;
    setAmount(part(row, 'qty'), line.Quantity);
    setAmount(part(row, 'price'), line['Unit Price']);
    setAmount(part(row, 'tax'), line.Tax);
    return row;
  };
  const addRow = (line, at) => {
    const row = makeRow(line);
    rowsBody.insertBefore(row, at == null ? null : rowsBody.children[at] || null);
    name();
    grow(part(row, 'desc'));
    return row;
  };
  const nextLine = () => {
    const last = rows().map((r) => amountOf(part(r, 'tax'))).filter(Boolean).pop();
    return M.blankLine(picks.taxMode === 'line' ? last || '' : '');
  };
  const makePair = (box, entry) => {
    const row = $('iv-pay-row').content.firstElementChild.cloneNode(true);
    const own = entry.key && COPY[entry.key];
    if (own) row.dataset.key = entry.key;
    if (box === factsBox) ['title', 'aria-label'].forEach((a) => row.querySelector('.iv__x').setAttribute(a, COPY.row_remove));
    row.querySelector('[data-p="label"]').value = own || entry.label;
    row.querySelector('[data-p="value"]').value = entry.value;
    return row;
  };

  const currencyNames = (() => { try { return new Intl.DisplayNames([lang], { type: 'currency' }); } catch (_) { return null; } })();
  const optionFor = (c) => {
    let label = c;
    try {
      const n = currencyNames && currencyNames.of(c);
      if (n && n !== c) label += ' · ' + n;
      const sign = (format({ style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((p) => p.type === 'currency') || {}).value;
      if (sign && sign !== c) label += ' (' + sign + ')';
    } catch (_) {}
    const o = el('option', '', label);
    o.value = c;
    return o;
  };
  const buildCurrencies = () => {
    const used = getDocs().map((d) => upgraded(d).meta.currencyInp).filter(Boolean).reverse();
    const first = [...new Set([...used, M.currencyFor(region), 'USD', 'EUR', 'GBP'])].slice(0, 7);
    const near = el('optgroup');
    near.label = COPY.cur_suggested;
    near.append(...first.map(optionFor));
    const all = el('optgroup');
    all.label = COPY.cur_all;
    all.append(...M.CURRENCIES.map(optionFor));
    $('currencyInp').append(near, all);
  };
  const setCurrency = (c) => {
    const select = $('currencyInp');
    const want = M.isCurrency(c) ? c : M.currencyFor(region);
    if (![...select.options].some((o) => o.value === want)) select.append(optionFor(want));
    select.value = want;
  };

  const press = (group, value) => group.querySelectorAll('[data-value]').forEach((b) => {
    const on = b.dataset.value === value;
    b.setAttribute('aria-pressed', String(on));
    b.classList.toggle('is-active', on);
  });
  const markSigns = (row) => row.querySelectorAll('.iv__sign').forEach((b) => {
    const n = b.parentElement.querySelector('input');
    b.setAttribute('aria-pressed', String(amountOf(n).startsWith('-') || n.value.trim() === '-'));
  });

  const taxLine = (t, m, c, digits) => fill(m.taxIncl ? say.copy.tax_in : say.copy.tax_on, { name: m.taxName.trim() || say.copy.tax_default, rate: percent(t.rate), base: money(t.base, c, digits) });
  let last = null;
  const recount = () => {
    const p = collect();
    const c = p.meta.currencyInp, digits = M.digitsOf(c);
    const t = M.totals(p, digits);
    last = { p, t, c, digits };
    rows().forEach((row, i) => {
      row.querySelector('.line-total').textContent = money(t.lines[i], c, digits);
      markSigns(row);
    });
    root.querySelectorAll('.grand-total').forEach((n) => { n.textContent = money(t.total, c, digits); });
    root.querySelectorAll('[data-iv-code]').forEach((n) => { n.textContent = c; });
    $('iv-subtotal-label').textContent = p.meta.taxMode && p.meta.taxIncl ? COPY.subtotal_incl : COPY.subtotal;
    $('iv-subtotal').textContent = money(t.subtotal, c, digits);
    $('iv-discount').textContent = money(-t.discount, c, digits);
    $('iv-shipping').textContent = money(t.shipping, c, digits);
    const taxes = $('iv-taxes');
    taxes.replaceChildren(...t.taxes.map((x) => {
      const r = el('div', 'iv__sum-row');
      r.append(el('span', '', taxLine(x, p.meta, c, digits)), el('span', 'iv__sum-value', money(x.tax, c, digits)));
      return r;
    }));
    const perLine = p.meta.taxMode === 'line';
    table.classList.toggle('has-tax', perLine);
    table.classList.toggle('has-code', picks.showCode);
    const label = taxName() + ' %';
    table.querySelector('[data-iv-tax]').textContent = label;
    if (perLine) rowsBody.querySelectorAll('.iv__c-tax').forEach((n) => { n.dataset.label = label; });
    $('iv-rate').hidden = perLine;
    $('iv-tax-box').hidden = !p.meta.taxMode;
    $('iv-discount-box').hidden = !(opened.discount || p.meta.discount !== '');
    $('iv-shipping-box').hidden = !(opened.shipping || p.meta.shipping !== '');
    $('iv-ship-tax').hidden = p.meta.taxMode !== 'one';
    const add = $('iv-add');
    add.querySelector('[data-add="discount"]').hidden = !$('iv-discount-box').hidden;
    add.querySelector('[data-add="tax"]').hidden = !!p.meta.taxMode;
    add.querySelector('[data-add="shipping"]').hidden = !$('iv-shipping-box').hidden;
    add.hidden = [...add.children].every((b) => b.hidden);
    press($('iv-tax-mode'), p.meta.taxMode);
    press($('iv-tax-incl'), p.meta.taxIncl ? 'yes' : 'no');
    press($('iv-discount-kind'), p.meta.discountKind);
    $('iv-codes').setAttribute('aria-pressed', String(picks.showCode));
    $('iv-net').querySelectorAll('[data-net]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.net === picks.dueTerm)));
    [[payBox, 'iv-pay-add'], [factsBox, 'iv-facts-add']].forEach(([box, adder]) => {
      const there = new Set([...box.children].map((r) => r.querySelector('[data-p="label"]').value.trim()));
      $(adder).querySelectorAll('[data-pair]').forEach((b) => { b.hidden = !!b.dataset.pair && there.has(b.dataset.pair); });
    });
    note('date', 'iv-date-note', p.meta.dueDate && p.meta.invoiceDate && p.meta.dueDate < p.meta.invoiceDate ? COPY.date_note : '');
    note('discount', 'iv-discount-note', t.capped ? COPY.discount_note : '');
    drawSoon();
  };

  const apply = (p) => {
    if (formUndo) formUndo.dismiss();
    formUndo = null;
    unaskAll();
    [...M.FROM, ...M.BILL].forEach((id) => { $(id).value = (id in p.from ? p.from : p.billTo)[id]; });
    ['docTitleInp', 'taxNameInp', 'invnoInp', 'invoiceDate', 'dueDate'].forEach((id) => { $(id).value = p.meta[{ docTitleInp: 'docTitle', taxNameInp: 'taxName' }[id] || id]; });
    setCurrency(p.meta.currencyInp);
    ['lang', 'dueTerm', 'showCode', 'taxMode', 'taxIncl', 'discountKind'].forEach((k) => { picks[k] = p.meta[k]; });
    opened.discount = p.meta.discount !== '';
    opened.shipping = p.meta.shipping !== '';
    setAmount($('taxRateInp'), p.meta.taxRate);
    setAmount($('discountInp'), p.meta.discount);
    setAmount($('shippingInp'), p.meta.shipping);
    $('shippingTaxInp').checked = p.meta.shippingTax;
    $('notesInp').value = p.notes;
    $('termsInp').value = p.terms;
    rowsBody.replaceChildren(...p.lines.map(makeRow));
    name();
    $('iv-lang').value = voiceOf(picks.lang).lang;
    payBox.replaceChildren(...p.pay.map((x) => makePair(payBox, x)));
    factsBox.replaceChildren(...p.facts.map((x) => makePair(factsBox, x)));
    recount();
    growAll();
  };

  let cur = null, stamp = 0, dirty = false, timer = 0, given = false;
  const numberOf = (d) => String((d.data.meta || {}).invnoInp || '');
  const nextIn = (docs, n) => M.nextNumber(docs.map(numberOf), n, [today(), ...docs.filter((d) => numberOf(d) === n).map((d) => String(d.data.meta.invoiceDate || ''))].map((d) => d.slice(0, 4)));
  const following = (n) => { const docs = getDocs(); return !n || docs.some((d) => numberOf(d) === n) ? nextIn(docs, n) : n; };
  const notes = {};
  const note = (what, id, text, act) => {
    const box = $(id), now = text + (act ? act.textContent : '');
    if (box.dataset.says === now) return;
    box.dataset.says = now;
    notes[what] = text;
    box.hidden = !text;
    box.replaceChildren(...(text ? [text, ...(act ? [' ', act] : [])] : []));
    const onPaper = $('iv-paper-note');
    onPaper.textContent = Object.values(notes).filter(Boolean).join(' ');
    onPaper.hidden = !onPaper.textContent;
  };
  const checkNumber = () => {
    const n = $('invnoInp').value.trim();
    const others = getDocs().filter((d) => d.id !== cur);
    if (!n || !others.some((d) => numberOf(d).trim() === n)) { note('number', 'iv-number-note', ''); return; }
    const free = nextIn(others, n);
    const b = el('button', 'iv__ask-act', fill(COPY.num_use, { n: free }));
    b.type = 'button';
    b.addEventListener('click', () => {
      $('invnoInp').value = free;
      given = false;
      touch();
      checkNumber();
      $('invnoInp').focus();
    });
    note('number', 'iv-number-note', fill(COPY.num_used, { n }), b);
  };
  const renumber = () => {
    const n = following($('invnoInp').value);
    if (n === $('invnoInp').value) return;
    $('invnoInp').value = n;
    recount();
  };
  const saveNow = () => {
    clearTimeout(timer);
    timer = 0;
    if (!dirty) return;
    dirty = false;
    let p = collect();
    const docs = getDocs();
    const at = cur ? docs.findIndex((d) => d.id === cur) : -1;
    if (at < 0 && !M.hasContent(p)) {
      save('draft', { savedAt: Date.now(), data: p, given });
      return;
    }
    if (at < 0 && given) {
      renumber();
      p = collect();
    }
    if (!cur) cur = newId();
    stamp = Date.now();
    const entry = { id: cur, savedAt: stamp, data: p };
    const was = at >= 0 && isOld(docs[at]) ? docs[at].data : null;
    if (at < 0) docs.push(entry);
    else docs[at] = entry;
    if (!save('docs', docs)) dirty = true;
    else {
      drop('draft');
      remember(docs, cur, p, was);
    }
    if (load('open_id') !== cur) save('open_id', cur);
    showSaved();
  };
  const touch = () => {
    dirty = true;
    recount();
    clearTimeout(timer);
    timer = setTimeout(saveNow, 500);
  };
  const open = (d) => {
    cur = d.id;
    stamp = d.savedAt || 0;
    dirty = false;
    given = false;
    apply(upgraded(d));
    if (load('open_id') !== cur) save('open_id', cur);
    showSaved();
  };
  const openAs = (p, numbered) => {
    cur = null;
    apply(p);
    given = !!numbered;
    dirty = true;
    drop('open_id');
    saveNow();
    showSaved();
  };
  const blankFrom = (p) => {
    const issue = today();
    const m = p.meta;
    return M.upgrade({
      version: 2,
      from: p.from,
      meta: { docTitle: m.docTitle, invnoInp: following(m.invnoInp), invoiceDate: issue, dueTerm: m.dueTerm, dueDate: m.dueTerm ? M.addDays(issue, m.dueTerm) : '', currencyInp: m.currencyInp, lang: m.lang, showCode: m.showCode, taxMode: m.taxMode, taxName: m.taxName, taxRate: m.taxRate, taxIncl: m.taxIncl, discountKind: m.discountKind, shippingTax: m.shippingTax },
      lines: [M.blankLine(m.taxMode === 'line' ? (p.lines.map((l) => l.Tax).filter(Boolean).pop() || '') : '')],
      pay: p.pay,
      facts: p.facts.filter((x) => x.label).map((x) => Object.assign({}, x, { value: '' })),
      terms: p.terms
    }, words);
  };
  const toTop = () => $('iv-doc').scrollIntoView({ block: 'start', behavior: 'auto' });
  const startNew = () => {
    saveNow();
    openAs(blankFrom(collect()), true);
    show('edit');
    toTop();
  };
  const duplicate = (id) => {
    saveNow();
    const d = getDocs().find((x) => x.id === id);
    if (!d) return;
    const p = upgraded(d);
    const issue = today();
    p.meta.invnoInp = nextIn(getDocs(), p.meta.invnoInp);
    p.meta.invoiceDate = issue;
    p.meta.dueDate = p.meta.dueTerm ? M.addDays(issue, p.meta.dueTerm) : '';
    p.facts.forEach((x) => { if (x.key === 'fact_service') x.value = ''; });
    openAs(p, true);
    show('edit');
    toTop();
  };
  const remove = (id) => {
    saveNow();
    const docs = getDocs();
    const at = docs.findIndex((d) => d.id === id);
    if (at < 0) return;
    const gone = docs.splice(at, 1)[0];
    if (!save('docs', docs)) return;
    if (load('current_id') === id) dropOldForm();
    const was = cur === id;
    if (was) {
      const next = docs.slice().sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0];
      if (next) open(next);
      else openAs(blankFrom(upgraded(gone)), true);
    }
    showSaved();
    undo(fill(COPY.saved_deleted, { n: (gone.data.meta && gone.data.meta.invnoInp) || '' }), () => {
      saveNow();
      const now = getDocs();
      if (now.some((d) => d.id === gone.id)) return;
      const twin = given && numberOf(gone) ? now.findIndex((d) => d.id === cur && numberOf(d) === numberOf(gone)) : -1;
      if (twin >= 0) {
        const data = JSON.parse(JSON.stringify(now[twin].data));
        data.meta.invnoInp = nextIn([...now, gone], numberOf(gone));
        now[twin] = Object.assign({}, now[twin], { data });
        $('invnoInp').value = data.meta.invnoInp;
        recount();
      }
      now.splice(Math.min(at, now.length), 0, gone);
      if (!save('docs', now)) return;
      if (twin >= 0) remember(now, cur, now.find((d) => d.id === cur).data);
      if (!isOld(gone)) remember(now, gone.id, gone.data);
      if (was) open(gone);
      else showSaved();
    });
  };

  const small = (text, act, id, cls) => {
    const b = el('button', 'm-btn iv__small ' + (cls || 'm-btn--ghost'), text);
    b.type = 'button';
    b.dataset.act = act;
    b.dataset.id = id;
    return b;
  };
  const nameButtons = (acts, of) => acts.querySelectorAll('button').forEach((b) => b.setAttribute('aria-label', b.textContent + ': ' + of));
  const empty = (list, text) => list.replaceChildren(el('li', 'iv__list-empty', text));
  const showSaved = () => {
    const list = $('iv-saved-list');
    const docs = getDocs().sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    $('iv-saved-count').textContent = docs.length ? String(docs.length) : '';
    checkNumber();
    if (!docs.length) { empty(list, COPY.saved_empty); return; }
    list.replaceChildren(...docs.map((d) => {
      const p = upgraded(d);
      const c = p.meta.currencyInp || M.currencyFor(region), digits = M.digitsOf(c);
      const li = el('li', 'iv__list-item iv__saved-item' + (d.id === cur ? ' is-current' : ''));
      const info = el('div', 'iv__list-info');
      info.append(el('span', 'iv__list-no', p.meta.invnoInp || '—'), el('span', 'iv__list-name', p.billTo.companyNameInp.trim() || COPY.saved_no_client), el('span', 'iv__list-dim', niceDate(p.meta.invoiceDate)), el('span', 'iv__list-dim', money(M.totals(p, digits).total, c, digits)));
      const acts = el('div', 'iv__list-acts');
      if (d.id === cur) acts.append(el('span', 'iv__list-badge', COPY.saved_editing));
      else acts.append(small(COPY.saved_open, 'open', d.id));
      acts.append(small(COPY.saved_duplicate, 'duplicate', d.id), small(COPY.saved_delete, 'delete', d.id, 'm-btn--danger'));
      nameButtons(acts, [p.meta.invnoInp || '—', p.billTo.companyNameInp.trim() || COPY.saved_no_client].join(', '));
      li.append(info, acts);
      return li;
    }));
  };
  const showPicks = (key, listId, countId, none, describe) => {
    const all = getList(key).sort((a, b) => describe(a)[0].localeCompare(describe(b)[0], lang));
    $(countId).textContent = all.length ? String(all.length) : '';
    if (!all.length) { empty($(listId), none); return; }
    $(listId).replaceChildren(...all.map((x) => {
      const li = el('li', 'iv__list-item');
      const info = el('div', 'iv__list-info');
      const [title, ...rest] = describe(x);
      info.append(el('span', 'iv__list-name', title), ...rest.filter(Boolean).map((r) => el('span', 'iv__list-dim', r)));
      const acts = el('div', 'iv__list-acts');
      acts.append(small(COPY.use, 'use', x.id), small(COPY.saved_delete, 'delete', x.id, 'm-btn--danger'));
      nameButtons(acts, title);
      li.append(info, acts);
      return li;
    }));
  };
  const showClients = () => showPicks('clients', 'iv-clients-list', 'iv-clients-count', COPY.clients_empty, (c) => [String(c.companyNameInp || ''), String(c.companyCityInp || c.companyCountryInp || '')]);
  const showItems = () => showPicks('items', 'iv-items-list', 'iv-items-count', COPY.items_empty, (i) => [String(i.Description || '').split('\n')[0], plainNumber(i['Unit Price']), i.Tax ? percent(i.Tax) : '']);
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const dropFrom = (key, id, text, redraw) => {
    const all = getList(key);
    const at = all.findIndex((x) => x.id === id);
    if (at < 0) return;
    const gone = all.splice(at, 1)[0];
    save(key, all);
    redraw();
    undo(text, () => {
      const now = getList(key);
      if (now.some((x) => x.id === gone.id)) return;
      now.push(gone);
      save(key, now);
      redraw();
    });
  };

  const saveClient = (c) => {
    const all = getList('clients');
    const at = all.findIndex((x) => same(x.companyNameInp, c.companyNameInp));
    if (at >= 0) all[at] = Object.assign({ id: all[at].id }, c);
    else all.push(Object.assign({ id: newId() }, c));
    if (save('clients', all)) toast(COPY.client_saved);
    showClients();
  };
  $('iv-client-save').addEventListener('click', () => {
    const c = fields(M.BILL);
    if (!c.companyNameInp.trim()) { toast(COPY.client_need); $('companyNameInp').focus(); return; }
    saveClient(c);
  });
  const offered = new Set();
  const offerClient = () => {
    const c = fields(M.BILL), who = c.companyNameInp.trim(), id = who.toLowerCase();
    if (!store || !who || offered.has(id) || getList('clients').some((x) => same(x.companyNameInp, who))) return;
    offered.add(id);
    MentriaUI.undoToast(fill(COPY.client_offer, { name: who }), () => saveClient(c), { label: COPY.client_offer_ok, duration: 12000 });
  };
  $('iv-clients-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'delete') { dropFrom('clients', b.dataset.id, COPY.client_deleted, showClients); return; }
    const c = getList('clients').find((x) => x.id === b.dataset.id);
    if (!c) return;
    const was = fields(M.BILL);
    const put = (v) => { M.BILL.forEach((id) => { $(id).value = v[id] || ''; }); touch(); };
    put(c);
    $('iv-clients').open = false;
    if (Object.values(was).some((v) => v.trim()) && M.BILL.some((id) => was[id] !== (c[id] || ''))) undoInForm(COPY.client_used, () => put(was));
  });
  $('iv-items-save').addEventListener('click', () => {
    const lines = rows().map(readRow).filter((l) => l.Description.trim());
    if (!lines.length) {
      toast(COPY.items_need);
      (rows().length ? part(rows()[0], 'desc') : doc.querySelector('.add-row')).focus();
      return;
    }
    const all = getList('items');
    lines.forEach((l) => {
      const at = all.findIndex((x) => same(x.Description, l.Description));
      const entry = { Description: l.Description, Code: l.Code, Quantity: l.Quantity, 'Unit Price': l['Unit Price'], Tax: l.Tax };
      if (at >= 0) all[at] = Object.assign({ id: all[at].id }, entry);
      else all.push(Object.assign({ id: newId() }, entry));
    });
    if (save('items', all)) toast(COPY.items_saved);
    showItems();
  });
  $('iv-items-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'delete') { dropFrom('items', b.dataset.id, COPY.item_deleted, showItems); return; }
    const i = getList('items').find((x) => x.id === b.dataset.id);
    if (!i) return;
    const line = M.upgrade({ version: 2, lines: [i] }, words).lines[0];
    if (!line.Tax) line.Tax = nextLine().Tax;
    const free = rows().findIndex((r) => M.isBlank(readRow(r)));
    if (free >= 0) rowsBody.children[free].remove();
    if (line.Code.trim()) picks.showCode = true;
    addRow(line, free >= 0 ? free : null);
    touch();
  });
  $('iv-saved-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'open') {
      saveNow();
      const d = getDocs().find((x) => x.id === b.dataset.id);
      if (d) { open(d); toTop(); }
    } else if (b.dataset.act === 'duplicate') duplicate(b.dataset.id);
    else remove(b.dataset.id);
  });

  const flip = (n) => {
    const canon = readAmount(n);
    unask(n);
    if (!/[1-9]/.test(canon)) {
      n.value = n.value.trim() === '-' ? '0' : '-';
      n.focus();
      n.setSelectionRange(1, 1);
      n.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    setAmount(n, canon.startsWith('-') ? canon.slice(1) : '-' + canon);
    touch();
  };
  let pressed = null;
  doc.addEventListener('pointerdown', (e) => { pressed = isAmount(e.target) && document.activeElement !== e.target ? e.target : null; });
  doc.addEventListener('mousedown', (e) => { if (e.target.closest('.iv__sign')) e.preventDefault(); });
  doc.addEventListener('focusin', (e) => { if (isAmount(e.target)) e.target.select(); });
  doc.addEventListener('focusout', (e) => {
    const n = e.target;
    if (!isAmount(n) || !/^\s*-\s*$/.test(n.value)) return;
    setAmount(n, isOptional(n) ? '' : '0');
    touch();
  });
  doc.addEventListener('click', (e) => {
    const sign = e.target.closest('.iv__sign');
    if (sign) { flip(sign.parentElement.querySelector('input')); return; }
    const n = e.target;
    const was = n.value;
    const all = () => { if (document.activeElement === n && n.value === was) n.setSelectionRange(0, was.length); };
    if (n === pressed && (n.selectionStart === n.selectionEnd || n.selectionEnd - n.selectionStart === n.value.length)) { all(); setTimeout(all, 0); }
    pressed = null;
  });

  const typed = (n) => {
    const before = n.value;
    const after = num.clean(before);
    if (before !== after) {
      const at = (n.selectionStart || 0) - (before.length - after.length);
      n.value = after;
      n.setSelectionRange(Math.max(0, at), Math.max(0, at));
    }
    const canon = readAmount(n);
    unask(n);
    amounts.set(n, 'plus' in n.dataset ? canon.replace('-', '') : canon);
  };
  let held = false;
  window.addEventListener('pointerdown', () => { held = true; }, true);
  ['pointerup', 'pointercancel'].forEach((type) => window.addEventListener(type, () => { held = false; }, true));
  const afterPress = (act) => {
    if (!held) { setTimeout(act, 0); return; }
    const go = () => {
      ['pointerup', 'pointercancel'].forEach((type) => window.removeEventListener(type, go, true));
      setTimeout(act, 0);
    };
    ['pointerup', 'pointercancel'].forEach((type) => window.addEventListener(type, go, true));
  };
  const ask = (n, other) => {
    unask(n);
    if (!other) return;
    const c = code(), digits = M.digitsOf(c);
    const box = el('p', 'iv__ask'), text = el('span'), b = el('button', 'iv__ask-act');
    box.setAttribute('role', 'status');
    b.type = 'button';
    let next = M.neat(other, digits);
    const tell = () => {
      text.textContent = fill(COPY.ask_read, { a: unitMoney(amountOf(n), c, digits) });
      b.textContent = fill(COPY.ask_change, { b: unitMoney(next, c, digits) });
    };
    b.addEventListener('click', () => {
      const was = amountOf(n);
      setAmount(n, next);
      next = was;
      tell();
      touch();
    });
    tell();
    box.append(text, ' ', b);
    askIn(n).append(box);
  };
  doc.addEventListener('input', (e) => {
    const n = e.target;
    if (n === logoFile) return;
    if (isAmount(n)) {
      if (e.isComposing) return;
      typed(n);
    } else if (n.tagName === 'TEXTAREA') grow(n);
    if (n.id === 'invoiceDate' && picks.dueTerm) $('dueDate').value = M.addDays(n.value, picks.dueTerm);
    if (n.id === 'dueDate') picks.dueTerm = '';
    if (n.id === 'invnoInp') {
      given = false;
      note('number', 'iv-number-note', '');
    }
    touch();
  });
  doc.addEventListener('compositionend', (e) => {
    if (!isAmount(e.target)) return;
    typed(e.target);
    touch();
  });
  doc.addEventListener('change', (e) => {
    const n = e.target;
    if (n === logoFile) return;
    if (!isAmount(n)) {
      if (n.id === 'currencyInp') unaskAll();
      if (n.id === 'invnoInp') afterPress(checkNumber);
      touch();
      return;
    }
    let canon = readAmount(n) || (n.value.trim() && !isOptional(n) ? '0' : '');
    const other = isMoney(n) ? num.doubt(n.value, style()) : '';
    if (isMoney(n)) canon = M.neat(canon, M.digitsOf(code()));
    if ('plus' in n.dataset) canon = canon.replace('-', '');
    if (canon !== amounts.get(n) || num.show(canon) !== n.value) {
      setAmount(n, canon);
      touch();
    }
    unask(n);
    if (other) afterPress(() => { if (n.isConnected && amounts.get(n) === canon) ask(n, 'plus' in n.dataset ? other.replace('-', '') : other); });
  });

  rowsBody.addEventListener('click', (e) => {
    const b = e.target.closest('.remove-row');
    if (!b) return;
    const row = b.closest('tr');
    const at = rows().indexOf(row);
    const line = readRow(row);
    row.remove();
    name();
    touch();
    const next = rowsBody.children[at] || rowsBody.lastElementChild;
    (next ? next.querySelector('.remove-row') : table.parentElement.querySelector('.add-row')).focus();
    undoInForm(COPY.row_removed, () => {
      const back = addRow(line, at);
      touch();
      part(back, 'desc').focus();
    });
  });
  doc.querySelector('.add-row').addEventListener('click', () => {
    const row = addRow(nextLine());
    touch();
    part(row, 'desc').focus();
  });
  $('iv-codes').addEventListener('click', () => {
    picks.showCode = !picks.showCode;
    touch();
  });
  $('iv-net').addEventListener('click', (e) => {
    const b = e.target.closest('[data-net]');
    if (!b) return;
    picks.dueTerm = picks.dueTerm === b.dataset.net ? '' : b.dataset.net;
    $('dueDate').value = picks.dueTerm ? M.addDays($('invoiceDate').value || today(), picks.dueTerm) : '';
    touch();
  });
  $('iv-add').addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    const what = b.dataset.add;
    if (what === 'tax') picks.taxMode = 'one';
    else opened[what] = true;
    touch();
    $({ tax: 'taxRateInp', discount: 'discountInp', shipping: 'shippingInp' }[what]).focus();
  });
  doc.addEventListener('click', (e) => {
    const b = e.target.closest('[data-drop]');
    if (!b) return;
    const what = b.dataset.drop;
    if (what === 'tax') picks.taxMode = '';
    else {
      opened[what] = false;
      setAmount($(what + 'Inp'), '');
    }
    touch();
    const back = $('iv-add').querySelector('[data-add="' + what + '"]');
    if (back) back.focus();
  });
  const choose = (id, then) => $(id).addEventListener('click', (e) => {
    const b = e.target.closest('[data-value]');
    if (b) then(b.dataset.value);
  });
  choose('iv-discount-kind', (v) => { picks.discountKind = v; unask($('discountInp')); touch(); });
  choose('iv-tax-incl', (v) => { picks.taxIncl = v === 'yes'; touch(); });
  choose('iv-tax-mode', (v) => {
    if (v === picks.taxMode) return;
    const whole = $('taxRateInp');
    const cells = rows().map((r) => part(r, 'tax'));
    if (v === 'line') cells.forEach((n) => { if (!amountOf(n)) setAmount(n, amountOf(whole)); });
    else if (!amountOf(whole)) setAmount(whole, cells.map(amountOf).find(Boolean) || '');
    picks.taxMode = v;
    touch();
  });
  [[payBox, 'iv-pay-add'], [factsBox, 'iv-facts-add']].forEach(([box, adder]) => {
    $(adder).addEventListener('click', (e) => {
      const b = e.target.closest('[data-pair]');
      if (!b) return;
      const row = makePair(box, { label: b.dataset.pair, value: '', key: b.dataset.key });
      box.append(row);
      touch();
      row.querySelector(b.dataset.pair ? '[data-p="value"]' : '[data-p="label"]').focus();
    });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('.iv__x');
      if (!b) return;
      const row = b.closest('.iv__pay-row');
      const at = [...box.children].indexOf(row);
      const entry = readPair(row);
      row.remove();
      touch();
      const near = box.children[at] || box.lastElementChild;
      (near ? near.querySelector('.iv__x') : $(adder).lastElementChild).focus();
      if (entry.value.trim()) undoInForm(COPY.row_removed, () => { box.insertBefore(makePair(box, entry), box.children[at] || null); touch(); });
    });
  });

  let logo = '', logoUndo = null;
  const paperLogo = el('img', 'ivp__logo');
  paperLogo.alt = '';
  paperLogo.addEventListener('load', () => drawSoon());
  const isPicture = (v) => typeof v === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(v);
  const showLogo = () => {
    const v = load('logo');
    logo = isPicture(v) ? v : '';
    const img = $('iv-logo');
    img.hidden = !logo;
    if (logo) img.src = paperLogo.src = logo;
    else img.removeAttribute('src');
    $('iv-logo-add').textContent = logo ? COPY.logo_change : COPY.logo_add;
    $('iv-logo-drop').hidden = !logo;
  };
  const LOGO_MAX = 160000;
  const shrinkLogo = async (file) => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const w = img.naturalWidth || 480, h = img.naturalHeight || 240;
      let k = Math.min(720 / w, 320 / h, file.type === 'image/svg+xml' ? 8 : 1);
      for (let i = 0; i < 6; i++, k *= 0.75) {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * k));
        canvas.height = Math.max(1, Math.round(h * k));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const png = canvas.toDataURL('image/png');
        if (png.length <= LOGO_MAX) return png;
        const webp = canvas.toDataURL('image/webp', 0.9);
        if (webp.startsWith('data:image/webp') && webp.length <= LOGO_MAX) return webp;
      }
    } finally { URL.revokeObjectURL(url); }
    throw new Error('too big');
  };
  $('iv-logo-add').addEventListener('click', () => logoFile.click());
  logoFile.addEventListener('change', async () => {
    const file = logoFile.files[0];
    logoFile.value = '';
    if (!file) return;
    let data = '';
    try { data = await shrinkLogo(file); }
    catch (_) { mentriaAlert(COPY.logo_bad); return; }
    if (!store || !store.set(NS, 'logo', data)) { mentriaAlert(COPY.logo_full); return; }
    if (logoUndo) logoUndo.dismiss();
    logoUndo = null;
    showLogo();
    drawSoon();
  });
  $('iv-logo-drop').addEventListener('click', () => {
    const was = logo;
    drop('logo');
    showLogo();
    drawSoon();
    $('iv-logo-add').focus();
    logoUndo = undo(COPY.logo_removed, () => { save('logo', was); showLogo(); drawSoon(); });
  });

  const isLines = (v) => Array.isArray(v) && v.every((l) => l && typeof l === 'object' && ['Description', 'Quantity', 'Unit Price'].some((k) => k in l));
  const mergeInto = (key, by, his) => {
    const all = getList(key);
    const fresh = his.filter((x, i) => x[by].trim() && !all.some((o) => same(o[by], x[by])) && his.findIndex((o) => same(o[by], x[by])) === i);
    return fresh.length > 0 && save(key, all.concat(fresh.map((x) => Object.assign({ id: newId() }, x))));
  };
  const importAll = (got) => {
    saveNow();
    const p = collect(), docs = getDocs(), fresh = [];
    const bare = !cur && !M.hasContent(p) && !M.FROM.some((id) => p.from[id].trim());
    got.invoices.forEach((x) => {
      const data = x && x.data;
      if (!data || typeof data !== 'object' || !isLines(data.lines)) return;
      const d = { id: typeof x.id === 'string' && x.id ? x.id : newId(), savedAt: Number(x.savedAt) || Date.now(), data: M.upgrade(data, words) };
      const at = docs.findIndex((o) => o.id === d.id);
      if (at >= 0 && (docs[at].savedAt || 0) >= d.savedAt) return;
      if (at < 0) docs.push(d);
      else docs[at] = d;
      fresh.push(d);
    });
    if (fresh.length) {
      if (!save('docs', docs)) return;
      const book = keptBook();
      fresh.forEach((d) => { book[d.id] = { d: d.data }; });
      quiet('kept', book);
    }
    const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
    const clients = mergeInto('clients', 'companyNameInp', list(got.clients).map((c) => M.upgrade({ version: 2, billTo: c }, words).billTo));
    const items = mergeInto('items', 'Description', M.upgrade({ version: 2, lines: list(got.items) }, words).lines);
    const pic = !load('logo') && isPicture(got.logo) && save('logo', got.logo);
    const now = fresh.find((d) => d.id === cur) || (bare && fresh.slice().sort((a, b) => b.savedAt - a.savedAt)[0]);
    if (now) open(now);
    else if (!cur && given) renumber();
    showSaved();
    showClients();
    showItems();
    showLogo();
    drawSoon();
    toast(fresh.length ? fill(COPY.imported_all, { n: fresh.length }) : clients || items || pic ? COPY.imported_lists : COPY.imported_none);
  };
  const importText = (text) => {
    let got;
    try { got = JSON.parse(text); }
    catch (_) { mentriaAlert(COPY.alert_invalid_json); return; }
    if (got && Array.isArray(got.invoices)) { importAll(got); return; }
    if (!isLines(Array.isArray(got) ? got : got && got.lines)) { mentriaAlert(COPY.alert_unknown_format); return; }
    saveNow();
    openAs(Array.isArray(got) ? Object.assign(collect(), { lines: M.upgrade({ lines: got }, words).lines }) : lift(got));
    toTop();
  };
  $('iv-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    if (file.type !== 'application/json' && !file.name.toLowerCase().endsWith('.json')) { mentriaAlert(COPY.alert_select_json); return; }
    const reader = new FileReader();
    reader.onload = () => importText(reader.result);
    reader.onerror = () => mentriaAlert(COPY.alert_invalid_json);
    reader.readAsText(file);
  });
  $('iv-export').addEventListener('click', () => {
    const p = collect();
    const n = p.meta.invnoInp.replace(/[^A-Za-z0-9_-]/g, '') || 'draft';
    MentriaUI.downloadFile('invoice-' + n + '-' + (p.meta.invoiceDate || today()) + '.json', new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }));
  });
  $('iv-new').addEventListener('click', startNew);
  $('iv-export-all').addEventListener('click', () => {
    saveNow();
    const all = { version: 2, kind: 'mentria-invoices', invoices: getDocs().map((d) => ({ id: d.id, savedAt: d.savedAt, data: upgraded(d) })), clients: getList('clients'), items: getList('items'), logo };
    if (!all.invoices.length && !all.clients.length && !all.items.length && !logo) { toast(COPY.saved_empty); return; }
    MentriaUI.downloadFile('invoices-' + today() + '.json', new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' }));
  });
  $('iv-clear').addEventListener('click', () => {
    saveNow();
    const was = collect(), id = cur, auto = given;
    const put = (p) => {
      apply(p);
      given = auto;
      dirty = true;
      saveNow();
      showSaved();
    };
    const p = blankFrom(was);
    p.meta.invnoInp = was.meta.invnoInp;
    put(p);
    undo(COPY.cleared, () => {
      if (cur === id) { put(was); return; }
      if (!id) return;
      saveNow();
      const docs = getDocs(), at = docs.findIndex((d) => d.id === id);
      const back = { id, savedAt: Date.now(), data: was };
      if (at < 0) docs.push(back);
      else docs[at] = back;
      if (save('docs', docs)) remember(docs, id, was);
      showSaved();
    });
  });
  $('iv-wipe').addEventListener('click', async () => {
    if (!(await mentriaConfirm(COPY.confirm_clear, { danger: true, ok: COPY.btn_wipe }))) return;
    clearTimeout(timer);
    dirty = false;
    if (store) store.clear(NS);
    try { Object.keys(localStorage).filter((k) => k.startsWith(RAW)).forEach((k) => localStorage.removeItem(k)); } catch (_) {}
    location.reload();
  });

  const paperBox = $('iv-paper');
  const measure = $('iv-measure');
  let paper = 'A4';
  const pageRule = document.head.appendChild(el('style'));
  const setPaper = (size) => {
    paper = size;
    root.dataset.paper = size;
    press($('iv-paper-size'), size);
    pageRule.textContent = '@page { size: ' + (size === 'A4' ? 'A4' : 'letter') + '; margin: 0; } @media print { html, body { min-width: ' + (size === 'A4' ? '210mm' : '8.5in') + '; } }';
  };
  $('iv-lang').addEventListener('change', (e) => {
    picks.lang = e.target.value;
    touch();
    draw();
  });
  choose('iv-paper-size', (v) => {
    setPaper(v);
    save('prefs', Object.assign({}, load('prefs'), { paper: v }));
    draw();
  });

  const ownLabel = (x) => (x.key && say.copy[x.key]) || x.label;
  const block = (cls, title, text) => {
    const b = el('div', 'ivp__block ' + cls);
    if (title) b.append(el('h3', 'ivp__label', title));
    b.append(el('p', 'ivp__text', text));
    return b;
  };
  const lineEls = ({ p, t, c, digits }) => p.lines.map((l, i) => {
    if (M.isBlank(l)) return null;
    const tr = el('tr');
    const cell = (cls, text) => { const td = el('td', cls, text); tr.append(td); return td; };
    cell('ivp__desc', l.Description);
    if (codes(p)) cell('ivp__code', l.Code);
    cell('ivp__n', plainNumber(l.Quantity || '0'));
    cell('ivp__n', unitMoney(l['Unit Price'], c, digits));
    if (p.meta.taxMode === 'line') cell('ivp__n', l.Tax === '' ? '' : percent(l.Tax));
    cell('ivp__n ivp__strong', money(t.lines[i], c, digits));
    return tr;
  }).filter(Boolean);
  const codes = (p) => p.meta.showCode && p.lines.some((l) => l.Code.trim());
  const sumEl = ({ p, t, c, digits }) => {
    const box = el('div', 'ivp__block ivp__sum');
    const row = (label, value, cls) => {
      const r = el('div', 'ivp__sum-row' + (cls ? ' ' + cls : ''));
      r.append(el('span', '', label), el('span', 'ivp__sum-value', value));
      box.append(r);
    };
    const m = p.meta;
    const more = t.discount || t.shipping || m.shipping !== '' || t.taxes.length;
    if (more) row(m.taxMode && m.taxIncl ? say.copy.subtotal_incl : say.copy.subtotal, money(t.subtotal, c, digits));
    if (t.discount) row(say.copy.discount + (m.discountKind === 'percent' ? ' ' + percent(t.capped ? '100' : m.discount) : ''), money(-t.discount, c, digits));
    const ship = () => { if (t.shipping || m.shipping !== '') row(say.copy.shipping, money(t.shipping, c, digits)); };
    const taxes = () => t.taxes.forEach((x) => row(taxLine(x, m, c, digits), money(x.tax, c, digits), m.taxIncl ? 'ivp__sum-row--in' : ''));
    if (m.taxIncl || m.shippingTax) ship();
    if (!m.taxIncl) taxes();
    if (!m.taxIncl && !m.shippingTax) ship();
    row(say.copy.total + ' (' + c + ')', money(t.total, c, digits), 'ivp__sum-row--total');
    if (m.taxIncl) taxes();
    return box;
  };
  const headEl = ({ p, t, c, digits }) => {
    const head = el('div', 'ivp__head');
    const left = el('div', 'ivp__from');
    if (logo) left.append(paperLogo);
    const lines = (box, first, rest) => {
      if (first.trim()) box.append(el('p', 'ivp__name', first));
      rest.filter((x) => x && x.trim()).forEach((x) => box.append(el('p', 'ivp__line', x)));
    };
    const f = p.from, b = p.billTo, m = p.meta;
    const id = (v) => (v.trim() ? say.copy.lbl_tax_id + (say.lang === 'ja' ? '：' : say.lang === 'fr' ? '\u00a0: ' : ': ') + v : '');
    lines(left, f.nameInp, [f.addr1Inp, f.addr2Inp, f.emailInp, f.phoneInp, f.extraInp, id(f.taxIdInp)]);
    const right = el('div', 'ivp__meta');
    right.append(el('h2', 'ivp__title', m.docTitle.trim() || say.copy.hdr_invoice));
    const dl = el('dl', 'ivp__facts');
    [[say.copy.meta_number, m.invnoInp], [say.copy.meta_issue, niceDate(m.invoiceDate)], [say.copy.meta_due, niceDate(m.dueDate)], ...p.facts.filter((x) => x.value.trim()).map((x) => [ownLabel(x), x.value])].forEach(([k, v]) => {
      if (String(v).trim()) dl.append(el('dt', '', k), el('dd', '', v));
    });
    right.append(dl);
    head.append(left, right);
    const second = el('div', 'ivp__second');
    const to = el('div', 'ivp__to');
    if (M.BILL.some((k) => b[k].trim())) {
      to.append(el('h3', 'ivp__label', say.copy.section_bill_to));
      lines(to, b.companyNameInp, [b.companyStreetInp, b.companyCityInp, b.companyCountryInp, id(b.companyVatInp)]);
    }
    const due = el('div', 'ivp__due');
    due.append(el('p', 'ivp__label', say.copy.amount_due), el('p', 'ivp__due-value', money(t.total, c, digits)));
    second.append(to, due);
    const top = el('div', 'ivp__top');
    top.append(head, second);
    return top;
  };
  const tableEl = (p, widths) => {
    const tb = el('table', 'ivp__lines');
    const names = [[say.copy.tbl_description, 'ivp__desc']];
    if (codes(p)) names.push([say.copy.tbl_code, 'ivp__code']);
    names.push([say.copy.tbl_quantity, 'ivp__n'], [say.copy.tbl_unit_price, 'ivp__n']);
    if (p.meta.taxMode === 'line') names.push([p.meta.taxName.trim() || say.copy.tax_default, 'ivp__n ivp__tax']);
    names.push([say.copy.tbl_total, 'ivp__n']);
    if (widths) {
      tb.classList.add('ivp__lines--set');
      const group = el('colgroup');
      widths.forEach((w) => { const col = el('col'); col.style.width = w + 'px'; group.append(col); });
      tb.append(group);
    }
    const tr = el('tr');
    names.forEach(([text, cls]) => { const th = el('th', cls); th.append(el('span', '', text)); th.scope = 'col'; tr.append(th); });
    const head = el('thead');
    head.append(tr);
    const body = el('tbody');
    tb.append(head, body);
    return { table: tb, body };
  };
  const payEl = (p) => {
    const list = p.pay.filter((x) => x.value.trim());
    if (!list.length) return null;
    const box = el('div', 'ivp__block ivp__pay');
    box.append(el('h3', 'ivp__label', say.copy.section_pay));
    const dl = el('dl', 'ivp__facts ivp__facts--pay');
    list.forEach((x) => dl.append(el('dt', '', ownLabel(x)), el('dd', '', x.value)));
    box.append(dl);
    return box;
  };

  const cutAt = (text, fits) => {
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (fits(text.slice(0, mid))) lo = mid;
      else hi = mid - 1;
    }
    if (lo >= text.length) return text.length;
    const back = text.slice(0, lo + 1).search(/\s\S*$/);
    if (back > lo * 0.6) return back + 1;
    return /[\ud800-\udbff]/.test(text[lo - 1] || '') ? lo - 1 : lo;
  };
  const layout = (state) => speaking(state.p.meta.lang, () => pagesOf(state));
  const pagesOf = (state) => {
    const pages = [];
    const room = M.PAPERS[paper].height - 104;
    let body = null;
    const turn = () => {
      const page = el('div', 'ivp');
      body = el('div', 'ivp__body');
      page.append(body);
      measure.append(page);
      pages.push(page);
    };
    const tall = () => body.getBoundingClientRect().height;
    const over = () => tall() > room + 0.5;
    measure.replaceChildren();
    turn();
    const { p } = state;
    const lines = lineEls(state);
    const texts = [[say.copy.section_notes, p.notes], [say.copy.section_terms, p.terms]].filter(([, x]) => x.trim());
    const all = tableEl(p);
    all.body.append(...lines);
    const sum = sumEl(state), pay = payEl(p);
    body.append(headEl(state), all.table, sum);
    const wide = body.getBoundingClientRect().width;
    let shares = null;
    if (all.table.getBoundingClientRect().width > wide + 1) {
      const n = all.table.querySelectorAll('th').length;
      shares = Array.from({ length: n }, (x, i) => wide * (i ? 0.76 / (n - 1) : 0.24));
      const tight = tableEl(p, shares);
      tight.table.classList.add('ivp__lines--tight');
      tight.body.append(...lines);
      all.table.replaceWith(tight.table);
      all.table = tight.table;
    }
    if (pay) body.append(pay);
    texts.forEach(([title, text]) => body.append(block('ivp__note', title, text)));
    if (!over()) return pages;

    const widths = shares || [...all.table.querySelectorAll('th')].map((n) => n.getBoundingClientRect().width);
    body.replaceChildren(body.firstElementChild);
    let now = null;
    const open = () => { now = tableEl(p, widths); now.table.classList.toggle('ivp__lines--tight', !!shares); body.append(now.table); };
    open();
    lines.forEach((tr) => {
      now.body.append(tr);
      if (!over()) return;
      tr.remove();
      if (now.body.children.length || body.children.length > 1) {
        if (!now.body.children.length) now.table.remove();
        turn();
        open();
        now.body.append(tr);
      } else now.body.append(tr);
      for (let guard = 0; over() && guard < 40; guard++) {
        const cell = tr.firstElementChild, text = cell.textContent;
        const at = cutAt(text, (s) => { cell.textContent = s; return !over(); });
        if (at < 1 || at >= text.length) { cell.textContent = text; break; }
        cell.textContent = text.slice(0, at).trimEnd();
        const rest = tr.cloneNode(true);
        [...rest.children].forEach((n) => { n.textContent = ''; });
        rest.firstElementChild.textContent = text.slice(at);
        turn();
        open();
        now.body.append(rest);
        tr = rest;
      }
    });
    const put = (node) => {
      body.append(node);
      if (!over()) return;
      node.remove();
      const orphan = node === sum && now.body.children.length > 1 ? now.body.lastElementChild : null;
      turn();
      if (orphan) { open(); now.body.append(orphan); }
      body.append(node);
    };
    put(sum);
    if (pay) put(pay);
    texts.forEach(([title, text]) => {
      let left = text, label = title;
      for (let guard = 0; left && guard < 60; guard++) {
        const node = block('ivp__note', label, left);
        body.append(node);
        if (!over()) return;
        const para = node.lastElementChild;
        const at = cutAt(left, (s) => { para.textContent = s; return !over(); });
        if (at < Math.min(80, left.length)) {
          node.remove();
          if (body.children.length) { turn(); continue; }
          para.textContent = left;
          body.append(node);
          return;
        }
        para.textContent = left.slice(0, at).trimEnd();
        left = left.slice(at).trimStart();
        label = '';
        turn();
      }
    });
    pages.forEach((page, i) => {
      const foot = el('div', 'ivp__foot');
      foot.append(el('span', '', p.meta.invnoInp), el('span', '', fill(say.copy.page_of, { n: i + 1, all: pages.length })));
      page.append(foot);
      page.classList.add('ivp--full');
    });
    return pages;
  };
  let drawing = 0;
  const draw = () => {
    clearTimeout(drawing);
    drawing = 0;
    if (!last) return;
    const pages = layout(last);
    paperBox.lang = voiceOf(last.p.meta.lang).lang;
    paperBox.replaceChildren(...pages.map((page) => {
      const sheet = el('div', 'iv__sheet');
      sheet.append(page);
      return sheet;
    }));
  };
  function drawSoon() {
    clearTimeout(drawing);
    drawing = setTimeout(draw, 120);
  }
  const side = paperBox.parentElement;
  const fit = () => {
    const w = paperBox.clientWidth, size = M.PAPERS[paper];
    if (!w) return;
    let k = Math.min(1, w / size.width);
    const whole = (parseFloat(getComputedStyle(side).maxHeight) - (paperBox.getBoundingClientRect().top - side.getBoundingClientRect().top + side.scrollTop) - 2) / size.height;
    if (whole >= 0.48) k = Math.min(k, whole);
    root.style.setProperty('--ivk', k.toFixed(4));
  };
  let fitting = 0;
  const fitSoon = () => { if (!fitting) fitting = requestAnimationFrame(() => { fitting = 0; fit(); }); };
  new ResizeObserver(fitSoon).observe(paperBox);
  window.addEventListener('resize', fitSoon);
  $('iv-paper-size').addEventListener('click', fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawSoon);

  const show = (view) => {
    root.dataset.view = view;
    $('iv-view').querySelectorAll('[data-view]').forEach((b) => {
      const on = b.dataset.view === view;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-active', on);
    });
    if (view === 'preview') { draw(); fit(); }
    else growAll();
  };
  $('iv-view').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) show(b.dataset.view);
  });

  let title = null, titleTimer = 0;
  const nameFile = () => {
    clearTimeout(titleTimer);
    if (title == null) title = document.title;
    const p = last.p;
    document.title = [fill(voiceOf(p.meta.lang).copy.file_name, { n: p.meta.invnoInp }), p.billTo.companyNameInp].map((s) => s.trim()).filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-');
  };
  const unname = () => {
    clearTimeout(titleTimer);
    if (title != null) document.title = title;
    title = null;
  };
  window.addEventListener('beforeprint', () => { saveNow(); draw(); nameFile(); });
  window.addEventListener('afterprint', () => { titleTimer = setTimeout(unname, 300); offerClient(); MentriaUI.goodMoment('invoice'); });
  $('iv-print').addEventListener('click', () => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    saveNow();
    draw();
    nameFile();
    window.print();
    clearTimeout(titleTimer);
    titleTimer = setTimeout(unname, 1500);
  });

  const away = () => { if (document.visibilityState === 'hidden') saveNow(); };
  document.addEventListener('visibilitychange', away);
  window.addEventListener('pagehide', saveNow);
  const fromElsewhere = () => {
    if (store) rejoinOld();
    noteOldForm();
    showSaved();
    showClients();
    showItems();
    showLogo();
    if (!cur && given) renumber();
    if (dirty || !cur || (document.hasFocus() && doc.contains(document.activeElement))) return;
    const d = getDocs().find((x) => x.id === cur);
    if (d && (d.savedAt || 0) > stamp) open(d);
    else drawSoon();
  };
  let hearing = 0;
  const hear = () => { clearTimeout(hearing); hearing = setTimeout(fromElsewhere, 60); };
  window.addEventListener('storage', (e) => { if (!e.key || e.key.indexOf('mentria.store.' + NS + '.') === 0) hear(); });
  if (store) window.addEventListener(store.EVENT_NAME, (e) => { if (e.detail && e.detail.ns === NS && e.detail.remote) hear(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) fromElsewhere(); });

  const start = () => {
    const moved = moveOldForm();
    if (store) rejoinOld();
    noteOldForm();
    buildCurrencies();
    const prefs = load('prefs');
    setPaper(prefs && M.PAPERS[prefs.paper] ? prefs.paper : M.paperFor(region));
    showLogo();
    showClients();
    showItems();
    const docs = getDocs();
    if (moved && moved.data) {
      cur = moved.id;
      apply(lift(moved.data));
      dirty = true;
      saveNow();
      showSaved();
      return;
    }
    const openId = load('open_id');
    const now = docs.find((d) => d.id === (openId == null && moved ? moved.id : openId));
    if (now) { open(now); return; }
    const draft = load('draft');
    if (draft && draft.data) {
      const p = upgraded(draft);
      const day = new Date(Number(draft.savedAt) || 0);
      const auto = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');
      if (!p.meta.invoiceDate || p.meta.invoiceDate === auto) {
        p.meta.invoiceDate = today();
        if (p.meta.dueTerm) p.meta.dueDate = M.addDays(p.meta.invoiceDate, p.meta.dueTerm);
      }
      given = draft.given !== false;
      if (given) p.meta.invnoInp = following(p.meta.invnoInp);
      apply(p);
    } else {
      const recent = docs.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0];
      apply(blankFrom(recent ? upgraded(recent) : M.upgrade({ version: 2 }, words)));
      given = true;
    }
    showSaved();
  };
  start();
})();
