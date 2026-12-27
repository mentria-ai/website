(() => {
  'use strict';
  const PLACES = 'EUR:AD AT AX BE BG BL CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM TF VA XK YT 150;'
    + 'USD:AS BQ EC FM GU IO MH MP PR PW TC TL UM US SV VG VI 419;GBP:GB GG GS IM JE;AUD:AU CC CX HM KI NF NR TV;NZD:CK NU NZ PN TK;'
    + 'XOF:BF BJ CI GW ML NE SN TG;XAF:CF CG CM GA GQ TD;XPF:NC PF WF;XCD:AG AI DM GD KN LC MS VC;CHF:CH LI;DKK:DK FO GL;NOK:BV NO SJ;ILS:IL PS;MAD:EH MA;XCG:CW SX;'
    + 'AED:AE;AFN:AF;ALL:AL;AMD:AM;AOA:AO;ARS:AR;AWG:AW;AZN:AZ;BAM:BA;BBD:BB;BDT:BD;BHD:BH;BIF:BI;BMD:BM;BND:BN;BOB:BO;BRL:BR;BSD:BS;BTN:BT;BWP:BW;BYN:BY;BZD:BZ;'
    + 'CAD:CA;CDF:CD;CLP:CL;CNY:CN;COP:CO;CRC:CR;CUP:CU;CVE:CV;CZK:CZ;DJF:DJ;DOP:DO;DZD:DZ;EGP:EG;ERN:ER;ETB:ET;FJD:FJ;FKP:FK;GEL:GE;GHS:GH;GIP:GI;GMD:GM;GNF:GN;GTQ:GT;GYD:GY;'
    + 'HKD:HK;HNL:HN;HTG:HT;HUF:HU;IDR:ID;INR:IN;IQD:IQ;IRR:IR;ISK:IS;JMD:JM;JOD:JO;JPY:JP;KES:KE;KGS:KG;KHR:KH;KMF:KM;KPW:KP;KRW:KR;KWD:KW;KYD:KY;KZT:KZ;'
    + 'LAK:LA;LBP:LB;LKR:LK;LRD:LR;LSL:LS;LYD:LY;MDL:MD;MGA:MG;MKD:MK;MMK:MM;MNT:MN;MOP:MO;MRU:MR;MUR:MU;MVR:MV;MWK:MW;MXN:MX;MYR:MY;MZN:MZ;NAD:NA;NGN:NG;NIO:NI;NPR:NP;'
    + 'OMR:OM;PAB:PA;PEN:PE;PGK:PG;PHP:PH;PKR:PK;PLN:PL;PYG:PY;QAR:QA;RON:RO;RSD:RS;RUB:RU;RWF:RW;SAR:SA;SBD:SB;SCR:SC;SDG:SD;SEK:SE;SGD:SG;SHP:SH;SLE:SL;SOS:SO;SRD:SR;SSP:SS;STN:ST;SYP:SY;SZL:SZ;'
    + 'THB:TH;TJS:TJ;TMT:TM;TND:TN;TOP:TO;TRY:TR;TTD:TT;TWD:TW;TZS:TZ;UAH:UA;UGX:UG;UYU:UY;UZS:UZ;VES:VE;VND:VN;VUV:VU;WST:WS;YER:YE;ZAR:ZA;ZMW:ZM;ZWG:ZW';
  const MONEY = new Map();
  PLACES.split(';').forEach((group) => {
    const [code, regions] = group.split(':');
    regions.split(' ').forEach((r) => MONEY.set(r, code));
  });
  const CURRENCIES = [...new Set([...MONEY.values(), 'CLF', 'SVC', 'VED'])].sort();
  const DECIMALS = new Map([
    ...'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF'.split(' ').map((c) => [c, 0]),
    ...'BHD IQD JOD KWD LYD OMR TND'.split(' ').map((c) => [c, 3]),
    ['CLF', 4]
  ]);
  const LETTER = new Set('BZ CA CL CO CR GT MX NI PA PH PR SV US VE'.split(' '));
  const PAPERS = { A4: { width: 210 / 25.4 * 96, height: 297 / 25.4 * 96 }, Letter: { width: 816, height: 1056 } };

  const regionOf = (tags) => {
    const list = (tags || []).map((t) => { try { return new Intl.Locale(t); } catch (_) { return null; } }).filter(Boolean);
    const named = list.find((l) => l.region && MONEY.has(l.region));
    if (named) return named.region;
    for (const l of list) {
      const r = l.maximize().region;
      if (MONEY.has(r)) return r;
    }
    return '';
  };
  const currencyFor = (region) => MONEY.get(region) || 'USD';
  const paperFor = (region) => (LETTER.has(region) ? 'Letter' : 'A4');
  const isCurrency = (code) => /^[A-Z]{3}$/.test(code || '');
  const digitsOf = (code) => DECIMALS.get(code) ?? 2;

  const marksOf = (tag) => {
    try {
      const f = new Intl.NumberFormat(tag, { style: 'currency', currency: 'EUR' });
      const part = (type) => (f.formatToParts(1234567.5).find((p) => p.type === type) || {}).value || '';
      return { decimal: /[,\u066c]/.test(part('decimal')) ? ',' : '.', group: part('group') };
    } catch (_) { return { decimal: '.', group: ',' }; }
  };
  const spokenIn = (region) => { try { return new Intl.Locale('und-' + region).maximize().language; } catch (_) { return 'en'; } };
  const regionMark = (region, tags) => {
    if (!region) return '';
    const own = (tags || []).map((t) => { try { return new Intl.Locale(t); } catch (_) { return null; } }).find((l) => l && l.region === region);
    const spoken = spokenIn(region);
    const language = own && !(own.language === 'en' && spoken !== 'en') ? own.language : spoken;
    const { decimal, group } = marksOf(language + '-' + region);
    return language === 'en' && decimal === ',' && group !== '.' ? '' : decimal;
  };
  const commas = new Map();
  const moneyMark = (code) => {
    if (!commas.has(code)) {
      const marks = [...MONEY].filter(([, c]) => c === code).map(([r]) => marksOf(spokenIn(r) + '-' + r).decimal);
      commas.set(code, marks.filter((m) => m === ',').length * 2 > marks.length ? ',' : '.');
    }
    return commas.get(code);
  };
  const moneyStyle = (code, region, tags) => {
    const here = regionMark(region, tags);
    return { here, there: MONEY.get(region) === code ? here : moneyMark(code), digits: digitsOf(code) };
  };
  const neat = (canon, digits) => {
    const [whole, part] = String(canon).split('.');
    if (!part || part.length <= digits) return canon;
    const kept = part.slice(0, digits) + part.slice(digits).replace(/0+$/, '');
    return kept ? whole + '.' + kept : whole;
  };

  const ZEROS = [0x660, 0x6f0, 0x966, 0x9e6];
  const latin = (value) => String(value == null ? '' : value)
    .replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef]/g, (c) => {
      const n = c.charCodeAt(0);
      return String(n - ZEROS.find((z) => n >= z && n < z + 10));
    })
    .replace(/[\u3002\uff61\u066b]/g, '.')
    .replace(/[\u3001\u066c]/g, ',')
    .replace(/\u30fc/g, '-');
  const clean = (value) => latin(value).replace(/[^0-9.,()\-\u2212\u2010-\u2015\s\u00a0\u202f]/g, '');
  const tidy = (int, frac, minus) => (minus && /[1-9]/.test(int + frac) ? '-' : '') + (int.replace(/^0+(?=\d)/, '') || '0') + (frac ? '.' + frac : '');

  const SHORT = /^([1-9]\d{0,2})([.,])(\d{3})$/;
  const squeeze = (value) => latin(value).replace(/[\s\u00a0\u202f'\u2019]/g, '').replace(/[\u2212\u2010-\u2015]/g, '-')
    .replace(/([.,])-+(?=\D*$)/, '$1').replace(/([.,])-(?=-)/g, '$1');

  const numbers = (sep, pointIsDecimal) => {
    const pageDecimal = (mark) => mark === sep || (mark === '.' && !!pointIsDecimal);
    const decimalHere = (mark, m) => (m.here ? m.here === mark : pageDecimal(mark));
    const votes = (mark, m) => [...[m.here, m.there].filter(Boolean).map((x) => x === mark), pageDecimal(mark)];
    const splits = (mark, m) => {
      if (!m) return !pageDecimal(mark);
      return m.digits === 3 ? !decimalHere(mark, m) : votes(mark, m).includes(false);
    };
    const unsure = (mark, m) => {
      const group = splits(mark, m);
      if (m.digits === 3) return votes(mark, m).includes(group);
      return group ? decimalHere(mark, m) : m.digits === 0;
    };
    const plain = (s, rate, m) => {
      const lastComma = s.lastIndexOf(','), lastDot = s.lastIndexOf('.');
      let dec = '';
      if (lastComma !== -1 && lastDot !== -1) dec = lastComma > lastDot ? ',' : '.';
      else if (lastComma !== -1 || lastDot !== -1) {
        const mark = lastComma !== -1 ? ',' : '.';
        const parts = s.split(mark);
        const grouping = parts.length > 2 || (!rate && SHORT.test(s) && splits(mark, m));
        if (!grouping) dec = mark;
      }
      const at = dec ? s.lastIndexOf(dec) : s.length;
      return tidy(s.slice(0, at).replace(/\D/g, ''), s.slice(at + 1).replace(/\D/g, ''));
    };
    const parse = (value, rate, m) => {
      const typed = squeeze(value);
      if (!/\d/.test(typed)) return '';
      const rest = typed.replace(/^[^1-9]*-/, '');
      const terms = rest.replace(/[()]/g, '').split('-').filter((t) => /\d/.test(t)).map((t) => plain(t, rate, m));
      const minus = rest !== typed || /^\D*\(.*\)\D*$/.test(typed) || (terms.length < 2 && /-\D*$/.test(typed));
      if (terms.length < 2) return minus && /[1-9]/.test(terms[0] || '') ? '-' + terms[0] : terms[0] || '0';
      const places = Math.min(12, Math.max(...terms.map((t) => (t.split('.')[1] || '').length)));
      const sum = terms.slice(1).reduce((n, t) => n - Number(t), Number(terms[0]) * (minus ? -1 : 1)).toFixed(places);
      return Number(sum) ? sum : '0';
    };
    const read = (value, rate) => {
      const s = typeof value === 'number'
        ? (isFinite(value) ? value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 }) : '')
        : String(value == null || typeof value === 'object' ? '' : value).trim();
      const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s);
      return m && (m[2] || m[3]) ? tidy(m[2], m[3] || '', !!m[1]) : parse(s, rate);
    };
    const doubt = (value, m) => {
      const s = SHORT.exec(squeeze(value).replace(/^[(-]+|[)-]+$/g, ''));
      if (!s || !unsure(s[2], m)) return '';
      return (parse(value, false, m).startsWith('-') ? '-' : '') + s[1] + (splits(s[2], m) ? '.' : '') + s[3];
    };
    const show = (canon) => (sep === '.' ? canon : canon.replace('.', sep));
    return { clean, parse, read, doubt, show };
  };
  const stored = numbers('.');

  const dec = (canon) => {
    const m = /^(-?)(\d+)(?:\.(\d*))?$/.exec(canon == null ? '' : String(canon));
    if (!m) return null;
    const f = m[3] || '';
    return { n: BigInt(m[1] + m[2] + f), s: f.length };
  };
  const ten = (k) => 10n ** BigInt(k);
  const abs = (n) => (n < 0n ? -n : n);
  const div = (n, d) => {
    const q = (abs(n) * 2n + d) / (d * 2n);
    return n < 0n ? -q : q;
  };
  const minor = (x, digits) => (x.s <= digits ? x.n * ten(digits - x.s) : div(x.n, ten(x.s - digits)));
  const text = (n, digits) => {
    const s = abs(n).toString().padStart(digits + 1, '0');
    const at = s.length - digits;
    return (n < 0n ? '-' : '') + s.slice(0, at) + (digits ? '.' + s.slice(at) : '');
  };
  const rateKey = (canon) => {
    const s = String(canon == null ? '' : canon);
    if (!dec(s)) return '';
    const t = s.includes('.') ? s.replace(/\.?0+$/, '') : s;
    return /[1-9]/.test(t) ? t : '0';
  };

  const lineTotal = (l, digits) => {
    const q = dec(l.Quantity), u = dec(l['Unit Price']);
    return q && u ? minor({ n: q.n * u.n, s: q.s + u.s }, digits) : 0n;
  };
  const isBlank = (l) => {
    const u = dec(l['Unit Price']);
    return !String(l.Description || '').trim() && !(u && u.n);
  };

  const totals = (p, digits) => {
    const m = p.meta;
    const lines = p.lines.map((l) => lineTotal(l, digits));
    const subtotal = lines.reduce((a, b) => a + b, 0n);
    const off = dec(m.discount);
    const size = abs(subtotal);
    const cut = !off ? 0n
      : m.discountKind === 'amount' ? minor({ n: abs(off.n), s: off.s }, digits)
        : div(size * abs(off.n), 100n * ten(off.s));
    const least = cut > size ? size : cut;
    const capped = !!off && (m.discountKind === 'amount' ? !!size && cut > size : abs(off.n) > 100n * ten(off.s));
    const discount = subtotal < 0n ? -least : least;
    const ship = dec(m.shipping);
    const shipping = ship ? minor(ship, digits) : 0n;
    const groups = new Map();
    const put = (rate, amount) => groups.set(rate, (groups.get(rate) || 0n) + amount);
    if (m.taxMode === 'line') p.lines.forEach((l, i) => { if (!isBlank(l)) put(rateKey(l.Tax), lines[i]); });
    else put(m.taxMode === 'one' ? rateKey(m.taxRate) : '', subtotal);
    if (discount) {
      const all = [...groups.entries()];
      const big = all.reduce((a, b) => (abs(b[1]) > abs(a[1]) ? b : a));
      let left = discount;
      all.forEach(([rate, base]) => {
        if (rate === big[0]) return;
        const part = div(least * base, size);
        left -= part;
        put(rate, -part);
      });
      put(big[0], -left);
    }
    if (shipping && m.taxMode === 'one' && m.shippingTax) put(rateKey(m.taxRate), shipping);
    const taxes = [...groups.entries()].filter(([rate]) => rate !== '').map(([rate, base]) => {
      const r = dec(rate);
      const whole = 100n * ten(r.s);
      if (!m.taxIncl) return { rate, base, tax: div(base * r.n, whole) };
      const tax = whole + r.n > 0n ? div(base * r.n, whole + r.n) : 0n;
      return { rate, base: base - tax, tax };
    }).sort((a, b) => Number(b.rate) - Number(a.rate));
    const total = subtotal - discount + shipping + (m.taxIncl ? 0n : taxes.reduce((a, t) => a + t.tax, 0n));
    return { lines, subtotal, discount, capped, shipping, taxes, total };
  };

  const FROM = ['nameInp', 'addr1Inp', 'addr2Inp', 'phoneInp', 'emailInp', 'extraInp', 'taxIdInp'];
  const BILL = ['companyNameInp', 'companyStreetInp', 'companyCityInp', 'companyCountryInp', 'companyVatInp'];
  const OLD_META = ['invnoInp', 'invoiceDate', 'currencyInp'];
  const OLD_BANK = ['panInp', 'bankAccNoInp', 'accHolderNameInp', 'ifscCodeInp', 'bankNameInp'];
  const OLD_MONEY = { '\u20b9': 'INR', '\u20ac': 'EUR', $: 'USD' };
  const OLD_CODE = '998314';
  const OLD_NAME = 'John Doe';

  const str = (v) => (v == null || typeof v === 'object' ? '' : String(v));
  const bag = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const pick = (ids, from) => ids.reduce((o, id) => { o[id] = str(from[id]); return o; }, {});
  const number = (v, empty, rate, reader) => (v == null || typeof v === 'object' ? empty : (reader || stored).read(v, rate));
  const typedMark = (lines, fallback) => {
    const marks = new Set();
    lines.forEach((l) => [l.Quantity, l['Unit Price']].forEach((v) => {
      const s = typeof v === 'string' ? v.replace(/[^\d.,]/g, '') : '';
      const comma = s.lastIndexOf(','), point = s.lastIndexOf('.');
      if (comma < 0 && point < 0) return;
      const mark = comma > point ? ',' : '.', other = mark === ',' ? '.' : ',';
      const parts = s.split(mark);
      if (comma >= 0 && point >= 0) marks.add(mark);
      else if (parts.length > 2) marks.add(other);
      else if (!/^[1-9]\d{0,2}$/.test(parts[0]) || !/^\d{3}$/.test(parts[1])) marks.add(mark);
    }));
    return marks.size === 1 ? [...marks][0] : fallback === ',' ? ',' : '.';
  };
  const pairs = (v) => (Array.isArray(v) ? v : []).map((x) => {
    const b = bag(x), pair = { label: str(b.label), value: str(b.value) };
    return /^(pay|fact)_[a-z]+$/.test(str(b.key)) ? Object.assign(pair, { key: b.key }) : pair;
  }).filter((x) => x.label || x.value);
  const blankLine = (tax) => ({ Description: '', Code: '', Quantity: '1', 'Unit Price': '0', Tax: tax || '' });

  const upgrade = (raw, words) => {
    const d = bag(raw), meta = bag(d.meta), bank = bag(d.bank), old = !(Number(d.version) >= 2);
    const from = pick(FROM, bag(d.from));
    if (old && from.nameInp === OLD_NAME) from.nameInp = '';
    const rows = (Array.isArray(d.lines) ? d.lines : []).map(bag);
    const reader = old ? numbers(typedMark(rows, words.mark)) : stored;
    const lines = rows.map((l) => {
      const line = {
        Description: str(l.Description),
        Code: str(l.Code != null ? l.Code : l['SAC code']),
        Quantity: number(l.Quantity, '1', false, reader),
        'Unit Price': number(l['Unit Price'], '0', false, reader),
        Tax: number(l.Tax, '', true)
      };
      if (old && line.Code === OLD_CODE && isBlank(line)) line.Code = '';
      return line;
    });
    if (!lines.length) lines.push(blankLine());
    const pay = pairs(d.pay);
    const pan = str(bank.panInp).trim();
    if (pan) {
      const named = /^pan\b/i.test(pan) ? pan : 'PAN ' + pan;
      if (from.taxIdInp) pay.push({ label: 'PAN', value: pan });
      else from.taxIdInp = named;
    }
    [['bankAccNoInp', words.account], ['accHolderNameInp', words.holder], ['ifscCodeInp', 'IFSC'], ['bankNameInp', words.bank]].forEach(([id, label]) => {
      const value = str(bank[id]);
      if (value.trim()) pay.push({ label, value });
    });
    const money = str(meta.currencyInp);
    const code = OLD_MONEY[money] || (isCurrency(money) ? money : '');
    return {
      version: 2,
      from,
      billTo: pick(BILL, bag(d.billTo)),
      meta: {
        docTitle: str(meta.docTitle),
        invnoInp: str(meta.invnoInp),
        invoiceDate: str(meta.invoiceDate),
        dueDate: str(meta.dueDate),
        dueTerm: /^(0|7|14|30)$/.test(str(meta.dueTerm)) ? str(meta.dueTerm) : '',
        currencyInp: code,
        lang: /^[a-z]{2}(-[A-Z]{2})?$/.test(str(meta.lang)) ? str(meta.lang) : '',
        showCode: old ? lines.some((l) => l.Code.trim()) : !!meta.showCode,
        taxMode: /^(one|line)$/.test(str(meta.taxMode)) ? str(meta.taxMode) : '',
        taxName: str(meta.taxName),
        taxRate: number(meta.taxRate, '', true),
        taxIncl: !!meta.taxIncl,
        discount: number(meta.discount, ''),
        discountKind: meta.discountKind === 'amount' ? 'amount' : 'percent',
        shipping: number(meta.shipping, ''),
        shippingTax: !!meta.shippingTax
      },
      lines,
      pay,
      facts: pairs(d.facts),
      notes: typeof d.notes === 'string' ? d.notes : '',
      terms: typeof d.terms === 'string' ? d.terms : ''
    };
  };

  const LINE = ['Description', 'Quantity', 'Unit Price'];
  const edited = (mine, his, before, blank) => (his === blank || his === mine || his === before ? mine : his);
  const pairUp = (from, to) => {
    const free = to.map(() => true), out = from.map(() => -1);
    const take = (i, j) => { if (out[i] < 0 && j >= 0 && j < to.length && free[j]) { out[i] = j; free[j] = false; } };
    const alike = (i, j) => !!to[j] && to[j].Description === from[i].Description;
    from.forEach((x, i) => { if (alike(i, i)) take(i, i); });
    from.forEach((x, i) => { if (out[i] < 0) take(i, to.findIndex((y, j) => free[j] && alike(i, j))); });
    from.forEach((x, i) => take(i, i));
    return out;
  };
  const rejoinLines = (ours, theirs, seen) => {
    const mine = ours.lines, his = theirs.lines, before = seen ? seen.lines : mine;
    if (his.every(isBlank)) return mine;
    const toBefore = pairUp(his, before), toMine = seen ? pairUp(before, mine) : mine.map((l, i) => i);
    const used = new Set(), out = [];
    his.forEach((h, i) => {
      const b = before[toBefore[i]], m = b && mine[toMine[toBefore[i]]];
      if (!m) {
        if (!b || LINE.some((k) => h[k] !== b[k])) out.push(Object.assign({}, h, { Code: h.Code === OLD_CODE && !mine.some((x) => x.Code === OLD_CODE) ? '' : h.Code }));
        return;
      }
      used.add(m);
      const line = Object.assign({}, m);
      LINE.forEach((k) => { line[k] = h[k] === b[k] ? m[k] : h[k]; });
      if (h.Code && h.Code !== OLD_CODE && h.Code !== b.Code) line.Code = h.Code;
      out.push(line);
    });
    const old = new Set(toMine.map((j) => mine[j]));
    mine.forEach((m, i) => { if (!used.has(m) && !old.has(m)) out.splice(Math.min(i, out.length), 0, m); });
    return out;
  };
  const rejoin = (raw, kept, words) => {
    const ours = upgrade(kept.d, words), theirs = upgrade(raw, words), seen = kept.s ? upgrade(kept.s, words) : null;
    const p = upgrade(kept.d, words);
    const part = (group, ids) => ids.forEach((id) => { p[group][id] = edited(ours[group][id], theirs[group][id], seen ? seen[group][id] : '', ''); });
    if (!hasContent(theirs)) return p;
    part('from', FROM);
    part('billTo', BILL);
    part('meta', OLD_META);
    p.notes = edited(ours.notes, theirs.notes, seen ? seen.notes : '', '');
    p.lines = rejoinLines(ours, theirs, seen);
    if (p.lines.some((l, i) => l.Code && !(ours.lines[i] && ours.lines[i].Code === l.Code))) p.meta.showCode = true;
    if (p.meta.dueTerm && p.meta.invoiceDate !== ours.meta.invoiceDate) p.meta.dueDate = addDays(p.meta.invoiceDate, p.meta.dueTerm);
    const known = new Set([...ours.pay, ...(seen ? seen.pay : [])].map((x) => x.value));
    p.pay.push(...theirs.pay.filter((x) => !known.has(x.value)));
    return p;
  };

  const ROW_FIELD = /^(desc|sac|qty|price)(\d+)Inp$/;
  const isOldField = (id) => ROW_FIELD.test(id) || id === 'notesInp' || FROM.includes(id) || BILL.includes(id) || OLD_META.includes(id) || OLD_BANK.includes(id);
  const over = (ids, f, base) => ids.reduce((o, id) => { o[id] = str(f[id] == null ? bag(base)[id] : f[id]); return o; }, {});
  const fromFields = (f, saved) => {
    const ids = Object.keys(f).filter(isOldField);
    if (!ids.length) return null;
    const base = bag(saved);
    const lines = (Array.isArray(base.lines) ? base.lines : []).map((l) => Object.assign({}, bag(l)));
    const count = ids.reduce((n, id) => { const m = ROW_FIELD.exec(id); return m ? Math.max(n, Number(m[2])) : n; }, 1);
    for (let i = 1; i <= Math.min(count, 5000); i++) {
      const at = (k) => f[k + i + 'Inp'];
      const have = ['desc', 'sac', 'qty', 'price'].some((k) => at(k) != null);
      if (!lines[i - 1]) {
        if (i > 1 && !have) break;
        lines[i - 1] = { Description: '', 'SAC code': '', Quantity: '1', 'Unit Price': '0' };
      }
      [['desc', 'Description'], ['sac', 'SAC code'], ['qty', 'Quantity'], ['price', 'Unit Price']].forEach(([k, name]) => { if (at(k) != null) lines[i - 1][name] = at(k); });
    }
    const out = { version: 1, from: over(FROM, f, base.from), billTo: over(BILL, f, base.billTo), meta: over(OLD_META, f, base.meta), lines, notes: str(f.notesInp == null ? base.notes : f.notesInp), bank: over(OLD_BANK, f, base.bank) };
    if (f.currencyInp == null && bag(base.meta).currencyInp == null && hasContent(out)) out.meta.currencyInp = '\u20b9';
    return out;
  };

  const some = (v) => /[1-9]/.test(number(v, ''));
  const hasContent = (p) => !!(str(bag(p.billTo).companyNameInp).trim() || str(p.notes).trim() || some(bag(p.meta).discount) || some(bag(p.meta).shipping)
    || (Array.isArray(p.lines) ? p.lines : []).some((x) => {
      const l = bag(x);
      return !isBlank({ Description: str(l.Description), 'Unit Price': number(l['Unit Price'], '0') });
    }));

  const split = (raw, years) => {
    const s = str(raw);
    const groups = [...s.matchAll(/\d+/g)];
    if (!groups.length) return null;
    const isYear = (i) => i >= 0 && years.includes(groups[i][0]);
    const last = groups.length - 1;
    const at = groups[last > 0 && isYear(last) && !isYear(last - 1) ? last - 1 : last];
    return { pre: s.slice(0, at.index), n: BigInt(at[0]), width: at[0].length, post: s.slice(at.index + at[0].length) };
  };
  const nextNumber = (used, last, years) => {
    const all = used.map((n) => split(n, years || [])).filter(Boolean);
    const base = split(last, years || []) || all[0];
    if (!base) return '0001';
    const best = all.filter((x) => x.pre === base.pre && x.post === base.post).reduce((a, b) => (b.n > a.n ? b : a), base);
    return best.pre + String(best.n + 1n).padStart(best.width, '0') + best.post;
  };

  const addDays = (iso, days) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(days)));
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  };

  const printOf = (value) => {
    const s = JSON.stringify(value);
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      a = Math.imul(a ^ s.charCodeAt(i), 2654435761);
      b = Math.imul(b ^ s.charCodeAt(i), 1597334677);
    }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
  };

  window.InvoiceModel = {
    MONEY, CURRENCIES, PAPERS, FROM, BILL,
    regionOf, currencyFor, paperFor, isCurrency, digitsOf, regionMark, moneyMark, moneyStyle, neat,
    numbers, dec, text, lineTotal, totals, isBlank, blankLine,
    upgrade, rejoin, fromFields, isOldField, hasContent, nextNumber, addDays, printOf
  };
})();
