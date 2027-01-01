/* My Income — pure logic. No DOM, no network. Runs in the browser and in Node tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  /* The six sources the requirements document names. Order, names and colours are fixed.
     Nothing here carries an amount: every figure comes from what the user types. */
  var DEFAULT_SOURCES = [
    { name: 'Side Clinic', color: '#2DD4BF', details: [] },
    { name: 'Operations', color: '#F5C13C', details: ['Administration fees', 'Outside operations'] },
    { name: 'Eman', color: '#3B82F6', details: ['Clinic', 'Lab'] },
    { name: 'Pharmacy', color: '#EC4899', details: [] },
    { name: 'Government Salary', color: '#22C55E', details: [] },
    { name: 'Rent', color: '#8B5CF6', details: ['شقق دار مصر', 'محل رقم ٢', 'شقة الدور الخامس في النزهة', 'المخزن + شقة الدور الأول (محمود)'] }
  ];

  /* Colours for sources the user adds later. Fixed once assigned, so a source keeps
     the same colour across every month and year. */
  var PALETTE = ['#F5C13C', '#3B82F6', '#EC4899', '#22C55E', '#8B5CF6', '#2DD4BF',
    '#F4A3FF', '#9BE15D', '#FF6B6B', '#C0CA33', '#64B5F6', '#FF9F45'];

  /* The colours his mockup settled on. A source still carrying an older default colour
     is shown in the mockup colour; a colour he picked himself is left alone.
     One source, one colour: row, card icon, bar segment, donut slice, legend chip. */
  var OLD_COLORS = {
    'Side Clinic': ['#FFC94A'],
    'Operations': ['#4EA8FF'],
    'Eman': ['#FF7A9A'],
    'Pharmacy': ['#7BD88F'],
    'Government Salary': ['#B388FF'],
    'Rent': ['#FF9F45']
  };

  /* What the app shows for a source. The stored name stays as it is, so the
     import block and every saved row keep matching. */
  var DISPLAY_NAMES = { 'Eman': 'إيمان', 'Government Salary': 'الراتب الحكومي', 'Rent': 'الإيجارات' };

  function displayName(name) {
    return DISPLAY_NAMES[name] || name;
  }

  function paintSources(list) {
    return (list || []).map(function (s) {
      var old = OLD_COLORS[s.name];
      if (!old) return s;
      var def = DEFAULT_SOURCES.filter(function (d) { return d.name === s.name; })[0];
      if (!def) return s;
      var cur = String(s.color || '').toUpperCase();
      var want = String(def.color).toUpperCase();
      if (cur === want) return s;
      if (old.indexOf(cur) === -1) return s;
      var copy = {};
      for (var k in s) copy[k] = s[k];
      copy.color = def.color;
      return copy;
    });
  }

  /* Plain glyphs, not emoji: these come from the normal text font on every
     Android device, so a mark can never show up as an empty box. Emoji need a
     colour font, and a missing one turns the whole row into tofu. */
  /* Month marks are stored as ids, not characters: "fire", "moon", "star".
     Each one is drawn as a small inline SVG in its own colour, so the shape he
     asked for appears on every device with no colour-emoji font involved. Old
     marks saved as characters or emoji keep working through MARK_LEGACY. */
  var MARK_SYMBOLS = ['fire', 'heart', 'sun', 'moon', 'star', 'star2', 'diamond', 'check', 'dot', 'tri', 'asterisk', 'plus'];
  var MARK_COLOR = {
    fire: '#E8590C', heart: '#DC2626', sun: '#E8A400', moon: '#6366F1',
    star: '#D99A12', star2: '#D99A12', diamond: '#4F46E5', check: '#0B7A46',
    dot: '#2563EB', tri: '#0F9D58', asterisk: '#B45309', plus: '#0E7490'
  };
  /* what a mark saved before this change looks like, mapped onto an id */
  var MARK_LEGACY = {
    '★': 'star', '⭐': 'star', '🌟': 'star', '✦': 'star', '☆': 'star2',
    '◆': 'diamond', '♦️': 'diamond', '♦': 'diamond',
    '✓': 'check', '✔': 'check', '✔️': 'check',
    '●': 'dot', '▲': 'tri', '✱': 'asterisk', '✚': 'plus',
    '♥': 'heart', '❤️': 'heart', '❤': 'heart',
    '🔥': 'fire', '☀️': 'sun', '☀': 'sun', '🌻': 'sun', '🍊': 'sun',
    '🌙': 'moon', '🌛': 'moon', '🌜': 'moon', '💥': 'fire'
  };
  function markId(sym) {
    var v = String(sym == null ? '' : sym).trim();
    if (!v) return '';
    if (MARK_COLOR[v]) return v;
    return MARK_LEGACY[v] || '';
  }
  /* the shape itself, filled with its own colour */
  var MARK_PATHS = {
    fire: '<path d="M12 2c.6 3.2-1.2 4.6-2.6 6.1C8 9.7 6.5 11.4 6.5 14a5.5 5.5 0 0 0 11 0c0-2.2-1-3.7-2.1-5-.4 1-1 1.6-1.7 1.9.5-3.3-.6-6.4-1.7-8.9z" fill="CUR"/>',
    heart: '<path d="M12 20.3 4.9 13a4.6 4.6 0 0 1 6.5-6.5l.6.6.6-.6A4.6 4.6 0 0 1 19.1 13z" fill="CUR"/>',
    sun: '<circle cx="12" cy="12" r="4.2" fill="CUR"/><g stroke="CUR" stroke-width="1.9" stroke-linecap="round"><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4 17 7M7 17l-1.6 1.6"/></g>',
    moon: '<path d="M15.6 3.2a8.6 8.6 0 1 0 5.2 12.1A7 7 0 0 1 15.6 3.2z" fill="CUR"/>',
    star: '<path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z" fill="CUR"/>',
    star2: '<path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z" fill="none" stroke="CUR" stroke-width="1.8" stroke-linejoin="round"/>',
    diamond: '<path d="M12 2.4 21.6 12 12 21.6 2.4 12z" fill="CUR"/>',
    check: '<path d="m4.5 12.6 4.9 4.9 10-10.4" fill="none" stroke="CUR" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
    dot: '<circle cx="12" cy="12" r="6.4" fill="CUR"/>',
    tri: '<path d="M12 3.4 21.2 19.6H2.8z" fill="CUR"/>',
    asterisk: '<g stroke="CUR" stroke-width="2.2" stroke-linecap="round"><path d="M12 3.2v17.6M4.4 7.6l15.2 8.8M19.6 7.6 4.4 16.4"/></g>',
    plus: '<g stroke="CUR" stroke-width="2.4" stroke-linecap="round"><path d="M12 4.4v15.2M4.4 12h15.2"/></g>'
  };
  function markSvg(id, size) {
    var key = markId(id);
    if (!key) return '';
    var col = MARK_COLOR[key] || '#0B2141';
    var body = String(MARK_PATHS[key] || '').split('CUR').join(col);
    return '<svg viewBox="0 0 24 24" width="' + (size || 18) + '" height="' + (size || 18) +
      '" aria-hidden="true" focusable="false" style="display:block">' + body + '</svg>';
  }
  /* ids or old characters in, coloured icons out; the same mark is never drawn twice */
  function markHtml(symbols, size) {
    var list = symbols;
    if (typeof list === 'string') list = String(list).split(/\s+/);
    var seen = {};
    return (list || []).map(markId).filter(function (id) {
      if (!id || seen[id]) return false;
      seen[id] = true;
      return true;
    }).map(function (id) {
      return '<span class="msym m-' + id + '">' + markSvg(id, size) + '</span>';
    }).join('');
  }
  function markIds(symbols) {
    var list = symbols;
    if (typeof list === 'string') list = String(list).split(/\s+/);
    var out = [];
    (list || []).forEach(function (x) {
      var id = markId(x);
      if (id && out.indexOf(id) === -1) out.push(id);
    });
    return out;
  }
  function pickColor(usedColors) {
    var used = {};
    (usedColors || []).forEach(function (c) { used[String(c).toLowerCase()] = true; });
    for (var i = 0; i < PALETTE.length; i++) {
      if (!used[PALETTE[i].toLowerCase()]) return PALETTE[i];
    }
    return PALETTE[(usedColors || []).length % PALETTE.length];
  }

  /* ---------- numbers ---------- */
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

  function toWesternDigits(s) {
    return String(s == null ? '' : s).replace(/[٠-٩]/g, function (d) {
      return String(AR_DIGITS.indexOf(d));
    });
  }

  /* Accepts "12,500", "12 500", "١٢٥٠٠", "12500.5". Returns a number or null. */
  function parseAmount(input) {
    if (input == null) return null;
    var s = toWesternDigits(input).trim();
    if (!s) return null;
    s = s.replace(/[\s\u00a0\u202f,]/g, '').replace(/[٠-٩]/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    var n = Number(s);
    if (!isFinite(n)) return null;
    return round2(n);
  }

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function num(v) {
    if (v == null || v === '') return 0;
    var n = typeof v === 'number' ? v : Number(toWesternDigits(String(v)).replace(/,/g, ''));
    return isFinite(n) ? n : 0;
  }

  function formatEGP(n, opts) {
    var v = round2(num(n));
    var neg = v < 0;
    var abs = Math.abs(v);
    var hasFrac = Math.abs(abs - Math.round(abs)) > 0.004;
    var s = abs.toLocaleString('en-US', {
      minimumFractionDigits: hasFrac ? 2 : 0,
      maximumFractionDigits: 2
    });
    if (opts && opts.plain) return (neg ? '-' : '') + s;
    return (neg ? '−' : '') + s;
  }

  function formatShortEGP(n) {
    var v = Math.abs(round2(num(n)));
    if (v >= 1000000) return (v / 1000000).toFixed(v >= 10000000 ? 0 : 1).replace(/\.0$/, '') + ' م';
    if (v >= 1000) return (v / 1000).toFixed(v >= 100000 ? 0 : 1).replace(/\.0$/, '') + ' ألف';
    return String(Math.round(v));
  }

  /* ---------- dates ---------- */
  /* Entry dates are stored as 'YYYY-MM-DD' strings and are never shifted by a timezone. */
  function normalizeDate(value) {
    if (!value) return null;
    var s = toWesternDigits(String(value)).trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) {
      var y = +m[1], mo = +m[2], d = +m[3];
      return validYmd(y, mo, d) ? pad4(y) + '-' + pad2(mo) + '-' + pad2(d) : null;
    }
    m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(s);
    if (m) {
      var a = +m[1], b = +m[2], yy = +m[3];
      /* day/month/year — the order used on Egyptian paperwork */
      if (validYmd(yy, b, a)) return pad4(yy) + '-' + pad2(b) + '-' + pad2(a);
      if (validYmd(yy, a, b)) return pad4(yy) + '-' + pad2(a) + '-' + pad2(b);
    }
    return null;
  }

  function validYmd(y, m, d) {
    if (!(y >= 1900 && y <= 2200)) return false;
    if (!(m >= 1 && m <= 12)) return false;
    if (!(d >= 1 && d <= 31)) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function pad4(n) { return String(n); }

  function dateOf(entry) { return normalizeDate(entry && entry.entry_date); }
  /* Month is 1..12 everywhere: in the app, in the database and in the CSV. */
  function monthOf(entry) {
    var d = dateOf(entry);
    return d ? +d.slice(5, 7) : null;
  }
  function yearOf(entry) {
    var d = dateOf(entry);
    return d ? +d.slice(0, 4) : null;
  }
  function monthName(month) { return MONTHS_AR[month - 1] || ''; }

  function todayISO(now) {
    var d = now ? new Date(now) : new Date();
    return pad4(d.getFullYear()) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /* ---------- validation ---------- */
  function validateEntry(draft, sources) {
    var errors = {};
    var date = normalizeDate(draft.entry_date);
    if (!date) errors.entry_date = 'اكتب التاريخ صح (يوم/شهر/سنة)';
    var amount = parseAmount(draft.amount);
    if (amount == null) errors.amount = 'اكتب المبلغ بالأرقام';
    else if (amount <= 0) errors.amount = 'المبلغ لازم يكون أكبر من صفر';
    else if (amount > 99999999) errors.amount = 'المبلغ كبير جداً — راجع الرقم';
    var sourceId = draft.source_id || '';
    var found = (sources || []).some(function (s) { return String(s.id) === String(sourceId); });
    if (!sourceId) errors.source_id = 'اختار المصدر';
    else if (!found) errors.source_id = 'المصدر ده مش موجود — اختار مصدر تاني';
    return { ok: Object.keys(errors).length === 0, errors: errors, date: date, amount: amount };
  }

  /* ---------- totals ---------- */
  function entriesOfYear(entries, year) {
    return (entries || []).filter(function (e) { return yearOf(e) === +year; });
  }

  function sumAmounts(list) {
    var total = 0;
    (list || []).forEach(function (e) { total += num(e.amount); });
    return round2(total);
  }

  /* Monthly totals for a year: index 0 = January. A month with no entries is null,
     never 0 — an empty month is "no data", not "zero income". */
  function monthlyTotals(entries, year) {
    var out = new Array(12).fill(null);
    var counts = new Array(12).fill(0);
    entriesOfYear(entries, year).forEach(function (e) {
      var m = monthOf(e);
      if (!m) return;
      out[m - 1] = round2((out[m - 1] || 0) + num(e.amount));
      counts[m - 1]++;
    });
    return out.map(function (v, i) { return { month: i + 1, total: v, count: counts[i] }; });
  }

  function bySource(entries, year) {
    var map = {};
    entriesOfYear(entries, year).forEach(function (e) {
      var k = String(e.source_id);
      map[k] = round2((map[k] || 0) + num(e.amount));
    });
    return map;
  }

  function stats(entries, year) {
    var months = monthlyTotals(entries, year);
    var filled = months.filter(function (m) { return m.total !== null; });
    var yearTotal = round2(filled.reduce(function (a, m) { return a + m.total; }, 0));
    var average = filled.length ? round2(yearTotal / filled.length) : null;
    var highest = null, lowest = null;
    filled.forEach(function (m) {
      if (!highest || m.total > highest.total) highest = { month: m.month, total: m.total };
      if (!lowest || m.total < lowest.total) lowest = { month: m.month, total: m.total };
    });
    return {
      year: +year,
      yearTotal: yearTotal,
      months: months,
      monthsWithData: filled.length,
      average: average,
      highest: highest,
      lowest: lowest,
      bySource: bySource(entries, year),
      entryCount: entriesOfYear(entries, year).length
    };
  }

  /* Month-over-month change. When either month has no data there is no percentage. */
  function monthChange(entries, year, month) {
    var months = monthlyTotals(entries, year);
    var cur = months[month - 1] ? months[month - 1].total : null;
    var prevMonth = month - 1, prevYear = +year;
    if (prevMonth === 0) { prevMonth = 12; prevYear = +year - 1; }
    var prevMonths = prevYear === +year ? months : monthlyTotals(entries, prevYear);
    var prev = prevMonths[prevMonth - 1] ? prevMonths[prevMonth - 1].total : null;
    var delta = (cur !== null && prev !== null) ? round2(cur - prev) : null;
    var pct = (delta !== null && prev > 0) ? round2((delta / prev) * 100) : null;
    return {
      current: cur, previous: prev, previousMonth: prevMonth, previousYear: prevYear,
      delta: delta, pct: pct, hasBoth: delta !== null
    };
  }

  /* ---------- monthly expenses ----------
     One hand-typed figure per month. Stored apart from every income row, so an
     expense can never reach an income total. A month with no figure is null —
     "no data", not zero — and a net figure is only shown when both sides exist. */
  function expenseOf(expenses, year, month) {
    var hit = (expenses || []).filter(function (x) {
      return +x.year === +year && +x.month === +month;
    })[0];
    if (!hit) return null;
    var v = num(hit.amount);
    return round2(v);
  }

  function expenseMonths(expenses, year) {
    var out = new Array(12).fill(null);
    (expenses || []).forEach(function (x) {
      if (+x.year !== +year) return;
      if (!(x.month >= 1 && x.month <= 12)) return;
      out[x.month - 1] = round2(num(x.amount));
    });
    return out.map(function (v, i) { return { month: i + 1, amount: v }; });
  }

  function expenseStats(expenses, year) {
    var months = expenseMonths(expenses, year);
    var known = months.filter(function (m) { return m.amount !== null; });
    return {
      year: +year,
      months: months,
      monthsWithData: known.length,
      /* only the months he actually entered a figure for */
      yearTotal: known.length ? round2(known.reduce(function (a, m) { return a + m.amount; }, 0)) : null
    };
  }

  /* Net needs both numbers. If either is missing there is no net figure. */
  function netOf(income, expense) {
    if (income === null || income === undefined) return null;
    if (expense === null || expense === undefined) return null;
    return round2(num(income) - num(expense));
  }

  function monthSummary(entries, expenses, year, month) {
    var months = monthlyTotals(entries, year);
    var income = months[month - 1] ? months[month - 1].total : null;
    var expense = expenseOf(expenses, year, month);
    /* each source's own total in that month, so a screen can list them */
    var bySource = {};
    (entries || []).forEach(function (e) {
      var d = String((e && e.entry_date) || '');
      if (+d.slice(0, 4) !== +year || +d.slice(5, 7) !== +month) return;
      var k = String(e.source_id);
      bySource[k] = round2((bySource[k] || 0) + num(e.amount));
    });
    return {
      year: +year, month: +month,
      income: income,
      expense: expense,
      net: netOf(income, expense),
      entryCount: months[month - 1] ? months[month - 1].count : 0,
      bySource: bySource
    };
  }

  function yearSummary(entries, expenses, year) {
    var st = stats(entries, year);
    var ex = expenseStats(expenses, year);
    var income = st.monthsWithData ? st.yearTotal : null;
    /* Equal counts of months are not the same months: a year with income in
       January and an expense figure in December has two months of data and no
       savings to speak of. The net is only a net when both sides cover exactly
       the same months. */
    var incMonths = {}, expMonths = {};
    (entries || []).forEach(function (e) { if (yearOf(e) === +year) incMonths[monthOf(e)] = true; });
    (expenses || []).forEach(function (x) {
      if (+x.year !== +year) return;
      var amt = x.amount;
      if (amt === null || amt === undefined || String(amt).trim() === '') return;
      expMonths[+x.month] = true;
    });
    var incKeys = Object.keys(incMonths), expKeys = Object.keys(expMonths);
    var sameMonths = incKeys.length > 0 &&
      incKeys.every(function (k) { return expMonths[k]; }) &&
      expKeys.every(function (k) { return incMonths[k]; });
    var net = (income !== null && sameMonths) ? round2(income - ex.yearTotal) : null;
    return {
      year: +year,
      income: income,
      incomeMonths: st.monthsWithData,
      expense: ex.yearTotal,
      expenseMonths: ex.monthsWithData,
      net: net,
      netIsComplete: net !== null
    };
  }

  /* ---------- chart data ---------- */
  /* Stacked columns for the year. Segments keep a stable order (source sort order)
     so colours never move between months. */
  function stackData(entries, sources, year, hiddenSourceIds) {
    var hidden = {};
    (hiddenSourceIds || []).forEach(function (id) { hidden[String(id)] = true; });
    var ordered = (sources || []).slice();
    var months = monthlyTotals(entries, year);
    var rows = months.map(function (m) {
      var segments = [];
      var total = 0;
      var inMonth = entriesOfYear(entries, year).filter(function (e) { return monthOf(e) === m.month; });
      ordered.forEach(function (s) {
        if (hidden[String(s.id)]) return;
        var amt = round2(inMonth.filter(function (e) { return String(e.source_id) === String(s.id); })
          .reduce(function (a, e) { return a + num(e.amount); }, 0));
        if (amt > 0) { segments.push({ sourceId: s.id, name: s.name, color: s.color, amount: amt }); total = round2(total + amt); }
      });
      return { month: m.month, segments: segments, total: total, hasData: m.total !== null };
    });
    var max = 0;
    rows.forEach(function (r) { if (r.total > max) max = r.total; });
    return { rows: rows, max: max };
  }

  /* ---------- filtering ---------- */
  function matchesQuery(entry, sourceName, q) {
    if (!q) return true;
    var needle = toWesternDigits(String(q)).toLowerCase().trim();
    if (!needle) return true;
    var hay = [entry.detail, entry.place, entry.notes, entry.person, sourceName,
      formatEGP(entry.amount), String(entry.entry_date), monthName(monthOf(entry) || 0)]
      .filter(Boolean).join(' ').toLowerCase();
    return hay.indexOf(needle) !== -1;
  }

  function filterEntries(entries, sources, filter) {
    var f = filter || {};
    var byId = {};
    (sources || []).forEach(function (s) { byId[String(s.id)] = s; });
    return (entries || []).filter(function (e) {
      var y = yearOf(e), m = monthOf(e);
      if (f.year && y !== +f.year) return false;
      if (f.month && m !== +f.month) return false;
      if (f.sourceId && String(e.source_id) !== String(f.sourceId)) return false;
      if (f.from && (dateOf(e) || '') < f.from) return false;
      if (f.to && (dateOf(e) || '') > f.to) return false;
      if (f.place && String(e.place || '').toLowerCase().indexOf(String(f.place).toLowerCase()) === -1) return false;
      var src = byId[String(e.source_id)];
      if (!matchesQuery(e, src ? src.name : '', f.q)) return false;
      return true;
    }).sort(function (a, b) {
      var da = dateOf(a) || '', db = dateOf(b) || '';
      if (da !== db) return da < db ? 1 : -1;
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });
  }

  /* ---------- the month sheet ----------
     The month screen is one numbered list: a line per amount the user types.
     Every line maps to an ordinary income entry, so the totals, the chart and the
     CSV never learn about it. Nothing is carried over from another month. */

  /* Which lines a source offers. Single-line sources take one amount; Operations
     and Rent split into the lines the document names. */
  var SHEET_LINES = {
    'Operations': ['Operation income', 'Administration fees'],
    'Rent': ['شقق دار مصر', 'محل رقم ٢', 'شقة الدور الخامس في النزهة', 'المخزن + شقة الدور الأول (محمود)']
  };

  /* Old English names still live in saved rows and in the import block he already has.
     They map onto the Arabic lines, and two of them share one line. */
  var DETAIL_ALIASES = {
    'dar misr': 'شقق دار مصر',
    'shop / محل': 'محل رقم ٢',
    'shop': 'محل رقم ٢',
    'محل': 'محل رقم ٢',
    '5th floor flat': 'شقة الدور الخامس في النزهة',
    '1st floor flat – mahmoud': 'المخزن + شقة الدور الأول (محمود)',
    '1st floor flat - mahmoud': 'المخزن + شقة الدور الأول (محمود)',
    'underground store (share)': 'المخزن + شقة الدور الأول (محمود)'
  };

  /* A detail label he typed with a number in front («٩- سونار…», «9. …») loses the
     number: the order he wrote it in is not part of the name. Obvious spelling is
     tidied at the same time; anything else he wrote stays exactly as he wrote it. */
  var DETAIL_SPELL = [
    [/ثلى/g, 'ثلاثي'],
    [/الابعاد/g, 'الأبعاد'],
    [/ثلاثي\s*الابعاد/g, 'ثلاثي الأبعاد'],
    [/ثلاثي\s+الأبعاد/g, 'ثلاثي الأبعاد']
  ];
  function cleanDetail(name) {
    var s = String(name == null ? '' : name).trim().replace(/\s+/g, ' ');
    s = s.replace(/^[\(\[]?[0-9\u0660-\u0669]+[\)\]]?\s*[-–.:)]\s*/, '');
    DETAIL_SPELL.forEach(function (p) { s = s.replace(p[0], p[1]); });
    return s.trim();
  }

  /* One spelling per line: trims, unifies dashes, and applies the alias map. */
  function canonDetail(name) {
    var s = cleanDetail(name);
    if (!s) return '';
    var key = s.toLowerCase().replace(/[—–]/g, '-');
    var hit = DETAIL_ALIASES[key] || DETAIL_ALIASES[key.replace('-', '–')];
    return hit || s;
  }

  function linesForSource(source) {
    return SHEET_LINES[source.name] || [null];
  }

  /* An entry belongs to a line when the source matches and, for a split source,
     the detail matches. A single-line source takes the month's only entry. */
  function matchEntry(entries, source, label) {
    var mine = (entries || []).filter(function (e) {
      return String(e.source_id) === String(source.id);
    });
    if (!mine.length) return null;
    if (label === null) {
      /* one line: use the earliest entry so an edited month keeps its history */
      return mine.slice().sort(function (a, b) {
        return String(dateOf(a) || '').localeCompare(String(dateOf(b) || ''));
      })[0];
    }
    var want = canonDetail(label);
    var hits = mine.filter(function (e) { return canonDetail(e.detail) === want; });
    return hits[0] || null;
  }

  /* Every entry that belongs to one line: a merged line can carry two of them. */
  function matchEntries(entries, source, label) {
    var mine = (entries || []).filter(function (e) {
      return String(e.source_id) === String(source.id);
    });
    if (!mine.length) return [];
    /* a source without details takes every amount of the month, one box each */
    if (label === null) {
      return mine.slice().sort(function (a, b) {
        return String(dateOf(a) || '').localeCompare(String(dateOf(b) || ''));
      });
    }
    var want = canonDetail(label);
    return mine.filter(function (e) { return canonDetail(e.detail) === want; });
  }

  function buildSheet(sources, entries, year, month) {
    var inMonth = filterEntries(entries, sources, { year: year, month: month });
    var used = {};
    var blocks = (sources || []).map(function (src, i) {
      var labels = linesForSource(src);
      var lines = labels.map(function (label, j) {
        var hits = matchEntries(inMonth, src, label);
        hits.forEach(function (h) { used[String(h.id)] = true; });
        var sum = hits.reduce(function (a, h) { return a + num(h.amount); }, 0);
        var ordered = hits.slice().sort(function (a, b) {
          return String(dateOf(a) || '').localeCompare(String(dateOf(b) || ''));
        });
        return {
          key: String(src.id) + '|' + (label === null ? '' : label),
          label: label,
          sourceId: src.id,
          entryId: hits.length ? hits[0].id : null,
          entryIds: hits.map(function (h) { return h.id; }),
          /* every amount on this line, one box each, so two operations in one
             month are two numbers he can see and edit separately */
          entries: ordered.map(function (h) { return { id: h.id, amount: num(h.amount) }; }),
          amount: hits.length ? round2(sum) : null,
          entryDate: hits.length ? dateOf(hits[0]) : null,
          carried: false
        };
      });
      var total = lines.reduce(function (a, l) { return a + (l.amount || 0); }, 0);
      return {
        number: i + 1,
        source: src,
        split: labels.length > 1,
        lines: lines,
        total: round2(total),
        hasAny: lines.some(function (l) { return l.amount !== null; })
      };
    });

    /* anything in the month that the sheet does not show stays visible, never lost */
    var extras = inMonth.filter(function (e) { return !used[String(e.id)]; });
    var subtotal = round2(blocks.reduce(function (a, b) {
      return a + b.lines.reduce(function (x, l) { return x + (l.amount || 0); }, 0);
    }, 0));
    /* The extras are shown on the sheet, so they are part of the number at the
       bottom: a row on the screen that the total ignores is a total that lies. */
    var extrasTotal = round2(extras.reduce(function (a, e) { return a + num(e.amount); }, 0));

    return { year: +year, month: +month, blocks: blocks, extras: extras, subtotal: subtotal,
      extrasTotal: extrasTotal, monthTotal: round2(subtotal + extrasTotal) };
  }

  /* What the sheet would do if saved: which lines change, and what that means. */
  /* A line that is not in `values` was never touched and keeps its amount.
     A line present but empty was cleared by the user and becomes a delete. */
  function sheetValueOf(line, values) {
    if (!values || !Object.prototype.hasOwnProperty.call(values, line.key)) {
      return { untouched: true, typed: line.amount };
    }
    var raw = values[line.key];
    if (raw === null || String(raw).trim() === '') return { untouched: false, typed: null };
    return { untouched: false, typed: parseAmount(raw) };
  }

  /* A pinned source repeats its numbers into a new month. Only a line with nothing
     saved for that month is filled, so a saved or imported value is never overwritten
     and never counted twice. The template is kept by the app, per source. */
  function pinKey(label) { return label === null || label === undefined ? '' : canonDetail(label); }

  function applyPins(sheet, pins) {
    (sheet.blocks || []).forEach(function (b) {
      var tpl = pins && pins[String(b.source.id)];
      if (!tpl) return;
      b.lines.forEach(function (l) {
        if (l.amount !== null) return;
        var v = tpl[pinKey(l.label)];
        if (v === undefined || v === null || v === '') return;
        l.amount = round2(num(v));
        l.carried = true;
      });
      b.total = round2(b.lines.reduce(function (a, l) { return a + (l.amount || 0); }, 0));
      b.hasAny = b.lines.some(function (l) { return l.amount !== null; });
    });
    sheet.subtotal = round2((sheet.blocks || []).reduce(function (a, b) {
      return a + b.lines.reduce(function (x, l) { return x + (l.amount || 0); }, 0);
    }, 0));
    return sheet;
  }

  /* What a source's pin should remember: every line that has a number on screen now. */
  /* The numbers a pinned source should repeat when this phone has no local copy:
     taken from the most recent month before this one that has entries for it. */
  function pinTemplateFor(entries, sources, source, year, month) {
    var ym = function (e) { var d = String(dateOf(e) || ''); return d.slice(0, 7); };
    var target = String(year) + '-' + ('0' + month).slice(-2);
    var mine = (entries || []).filter(function (e) {
      return String(e.source_id) === String(source.id) && ym(e) < target;
    });
    if (!mine.length) return {};
    var latest = mine.map(ym).sort().pop();
    var sheet = buildSheet(sources, entries, +latest.slice(0, 4), +latest.slice(5));
    var block = (sheet.blocks || []).filter(function (b) {
      return String(b.source.id) === String(source.id);
    })[0];
    return block ? pinTemplate(block, {}) : {};
  }

  function pinTemplate(block, values) {
    var tpl = {};
    (block.lines || []).forEach(function (l) {
      var raw = values && Object.prototype.hasOwnProperty.call(values, l.key) ? values[l.key] : l.amount;
      if (raw === null || raw === undefined || String(raw).trim() === '') return;
      var v = parseAmount(raw);
      if (v === null || !v) return;
      tpl[pinKey(l.label)] = round2(v);
    });
    return tpl;
  }

  function sheetPlan(sheet, values) {
    var ops = [];
    var total = 0;
    (sheet.blocks || []).forEach(function (b) {
      b.lines.forEach(function (l) {
        var v = sheetValueOf(l, values);
        total += v.typed || 0;
        if (v.untouched) {
          /* a carried number is written only when he saves the month */
          if (l.carried && l.amount !== null && !l.entryId) {
            ops.push({ kind: 'insert', line: l, amount: l.amount });
          }
          return;
        }
        var had = l.amount;
        if (v.typed === null && had === null) return;
        if (v.typed === null && had !== null) { if (l.entryId) ops.push({ kind: 'delete', line: l }); return; }
        if (v.typed !== null && had === null) { ops.push({ kind: 'insert', line: l, amount: v.typed }); return; }
        if (v.typed !== null && had !== null && round2(v.typed) !== round2(had)) {
          ops.push({ kind: 'update', line: l, amount: v.typed });
        }
      });
    });
    return { ops: ops, total: round2(total),
      inserts: ops.filter(function (o) { return o.kind === 'insert'; }).length,
      updates: ops.filter(function (o) { return o.kind === 'update'; }).length,
      deletes: ops.filter(function (o) { return o.kind === 'delete'; }).length };
  }

  /* The sheet with every amount as its own box: the ones already saved, plus the
     empty boxes he added with «+». boxValues is keyed by box id. */
  function sheetPlanBoxes(sheet, boxValues, extraCounts) {
    var vals = boxValues || {}, extra = extraCounts || {};
    var ops = [], total = 0;
    (sheet.blocks || []).forEach(function (b) {
      b.lines.forEach(function (l) {
        var mine = (l.entries || []);
        var lineTotal = 0;
        mine.forEach(function (e, i) {
          var id = l.key + '#' + i;
          var raw = Object.prototype.hasOwnProperty.call(vals, id)
            ? vals[id] : (e.amount === null || e.amount === undefined ? '' : String(e.amount));
          if (String(raw).trim() === '') { ops.push({ kind: 'delete', entryId: e.id, line: l }); return; }
          var v = parseAmount(raw);
          if (v === null) { ops.push({ kind: 'delete', entryId: e.id, line: l }); return; }
          lineTotal += v;
          if (round2(v) !== round2(e.amount)) ops.push({ kind: 'update', entryId: e.id, line: l, amount: v });
        });
        /* a line with nothing saved yet always shows one empty box */
        var blanks = (extra[l.key] || 0) + (mine.length ? 0 : 1);
        for (var j = 0; j < blanks; j++) {
          var bid = l.key + '#n' + j;
          /* A value that only repeats because the source is pinned is shown, never
             saved: it must not become an income row he did not type. Only a box he
             actually typed into is written. */
          var raw2 = vals[bid];
          if (raw2 === undefined || String(raw2).trim() === '') continue;
          var v2 = parseAmount(raw2);
          if (v2 === null) continue;
          lineTotal += v2;
          ops.push({ kind: 'insert', line: l, amount: v2, boxId: bid });
        }
        total += lineTotal;
      });
    });
    return {
      ops: ops, total: round2(total),
      inserts: ops.filter(function (o) { return o.kind === 'insert'; }).length,
      updates: ops.filter(function (o) { return o.kind === 'update'; }).length,
      deletes: ops.filter(function (o) { return o.kind === 'delete'; }).length
    };
  }

  /* ---------- restoring a backup into an account ----------
     A new account is seeded with the six default sources, so a backup made in
     another account cannot simply be inserted row by row: the source ids differ
     and the names collide. This maps every source in the file onto the account's
     own source of the same name, keeps the rest, and rewrites the references.
     Order matters: sources first, then what points at them. */
  var RESTORE_ORDER = ['income_sources', 'source_details', 'income_entries', 'month_marks',
    'month_expenses', 'zakat_years', 'zakat_payments', 'zakat_entries', 'expense_items', 'notes'];

  function nameKey(s) { return String(s == null ? '' : s).trim().replace(/\s+/g, ' ').toLowerCase(); }

  function restorePlan(data, existingSources) {
    var tables = (data && data.tables) || {};
    var byName = {};
    (existingSources || []).forEach(function (s) { byName[nameKey(s.name)] = s; });
    var idMap = {};
    var ops = [];
    var skipped = [];

    var sources = (tables.income_sources || []).slice();
    var sourceRows = [];
    sources.forEach(function (r) {
      var hit = byName[nameKey(r.name)];
      if (hit) { idMap[String(r.id)] = hit.id; return; }   /* already there: keep the account's own row */
      idMap[String(r.id)] = r.id;
      sourceRows.push(r);
    });
    if (sourceRows.length) ops.push({ table: 'income_sources', rows: sourceRows });

    RESTORE_ORDER.slice(1).forEach(function (t) {
      var rows = (tables[t] || []).slice();
      if (!rows.length) return;
      if (t === 'source_details' || t === 'income_entries') {
        var kept = [];
        rows.forEach(function (r) {
          var mapped = idMap[String(r.source_id)];
          if (!mapped) { skipped.push({ table: t, id: r.id, why: 'source not in this backup' }); return; }
          kept.push(Object.assign({}, r, { source_id: mapped }));
        });
        if (kept.length) ops.push({ table: t, rows: kept });
        return;
      }
      ops.push({ table: t, rows: rows });
    });
    return { ops: ops, skipped: skipped, order: RESTORE_ORDER };
  }

  /* ---------- months log ---------- */
  function yearsWithData(entries) {
    var set = {};
    (entries || []).forEach(function (e) { var y = yearOf(e); if (y) set[y] = true; });
    return Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
  }

  /* Every year picker in the app offers this same range — 2019 up to five years
     past today — plus any year that already has data, so he can reach a year
     before it has entries and a year he imported from long ago. The end moves
     on its own each January; nothing is hardcoded. */
  var YEAR_MIN = 2019;
  function yearMax() { return new Date().getFullYear() + 5; }
  function yearOptions(entries, selected) {
    var set = {};
    var top = yearMax();
    for (var y = YEAR_MIN; y <= top; y++) set[y] = true;
    yearsWithData(entries).forEach(function (v) { set[v] = true; });
    if (selected) set[+selected] = true;
    return Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
  }

  function monthLog(entries, sources, marks, year) {
    var months = monthlyTotals(entries, year);
    var markMap = {};
    (marks || []).forEach(function (m) {
      if (+m.year === +year) markMap[+m.month] = m;
    });
    return months.map(function (m) {
      var mark = markMap[m.month];
      return {
        month: m.month,
        total: m.total,
        count: m.count,
        symbols: mark && mark.symbols ? mark.symbols.slice() : [],
        note: mark ? (mark.note || '') : '',
        change: m.total !== null ? monthChange(entries, year, m.month) : null
      };
    });
  }

  /* ---------- month marks ---------- */
  /* A mark is the user's own annotation. It never enters a total. */
  function markSuggestion(total, average) {
    if (total == null || !average || average <= 0) return false;
    return total > average;
  }

  function normalizeSymbols(list) {
    var out = [];
    (list || []).forEach(function (s) {
      var id = markId(s);
      if (id && out.indexOf(id) === -1 && out.length < 12) out.push(id);
    });
    return out;
  }

  /* ---------- CSV ---------- */
  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; /* keep Excel from running a cell as a formula */
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCSV(entries, sources, filter, expenses) {
    var f = filter || {};
    var rows = filterEntries(entries, sources, f);
    var byId = {};
    (sources || []).forEach(function (s) { byId[String(s.id)] = s; });
    var lines = [];
    lines.push(['التاريخ', 'الشهر', 'السنة', 'المصدر', 'التفصيل', 'المبلغ (EGP)',
      'الجهة / المستشفى / العقار', 'الشخص', 'ملاحظات'].map(csvCell).join(','));
    rows.forEach(function (e) {
      var src = byId[String(e.source_id)];
      lines.push([
        dateOf(e) || '',
        monthName(monthOf(e) || 0),
        yearOf(e) || '',
        src ? src.name : '',
        e.detail || '',
        String(round2(num(e.amount))),
        e.place || '',
        e.person || '',
        e.notes || ''
      ].map(csvCell).join(','));
    });
    var total = round2(rows.reduce(function (a, e) { return a + num(e.amount); }, 0));
    lines.push('');
    lines.push([csvCell('إجمالي الدخل'), csvCell(''), csvCell(''), csvCell(''), csvCell(''),
      csvCell(String(total)), csvCell(''), csvCell(''), csvCell('')].join(','));

    /* Month by month, with the hand-typed expense and the net. A month with no
       expense figure leaves the net empty instead of calling it income. */
    if (expenses && expenses.length !== undefined) {
      var yearsInScope = f.year ? [+f.year] : yearsWithData(entries);
      lines.push('');
      lines.push([csvCell('ملخص الشهور'), csvCell('الشهر'), csvCell('السنة'), csvCell('الدخل (EGP)'),
        csvCell('المصاريف (EGP)'), csvCell('الادخار (EGP)')].join(','));
      yearsInScope.forEach(function (y) {
        var inc = monthlyTotals(entries, y);
        var exp = expenseMonths(expenses, y);
        for (var m = 1; m <= 12; m++) {
          if (f.month && +f.month !== m) continue;
          var i2 = inc[m - 1] ? inc[m - 1].total : null;
          var e2 = exp[m - 1] ? exp[m - 1].amount : null;
          if (i2 === null && e2 === null) continue;
          var n2 = netOf(i2, e2);
          lines.push([csvCell(''), csvCell(monthName(m)), csvCell(String(y)),
            csvCell(i2 === null ? '' : String(i2)),
            csvCell(e2 === null ? '' : String(e2)),
            csvCell(n2 === null ? '' : String(n2))].join(','));
        }
      });
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function csvFilename(scope, year, month) {
    if (scope === 'month') return 'my-income-' + year + '-' + pad2(month) + '.csv';
    if (scope === 'year') return 'my-income-' + year + '.csv';
    return 'my-income-all.csv';
  }

  /* ---------- misc ---------- */
  /* ---------- import: a plain block of lines the user pastes or picks ----------
     Format, one entry per line:  2024-01 | Rent | 3800 | Dar Misr
     Month, source and amount are required; the detail is optional. */
  function normDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
  }

  function parseImport(text) {
    var rows = [], errors = [];
    String(text == null ? '' : text).split(/\r?\n/).forEach(function (raw, i) {
      var line = raw.trim();
      if (!line || line.charAt(0) === '#') return;
      var parts = line.split('|').map(function (x) { return x.trim(); });
      if (parts.length < 3) {
        errors.push({ line: i + 1, text: raw, msg: 'السطر ناقص: محتاج شهر | مصدر | مبلغ' });
        return;
      }
      var ym = normDigits(parts[0]).replace(/\s+/g, '');
      var m = /^(\d{4})-(\d{1,2})$/.exec(ym);
      if (!m || +m[2] < 1 || +m[2] > 12) {
        errors.push({ line: i + 1, text: raw, msg: 'الشهر مش مفهوم (المطلوب 2024-01)' });
        return;
      }
      var source = parts[1];
      if (!source) {
        errors.push({ line: i + 1, text: raw, msg: 'اسم المصدر فاضي' });
        return;
      }
      var amountRaw = normDigits(parts[2]).replace(/[\s,]/g, '');
      if (!/^\d+(\.\d+)?$/.test(amountRaw) || !(+amountRaw > 0)) {
        errors.push({ line: i + 1, text: raw, msg: 'المبلغ مش رقم' });
        return;
      }
      rows.push({
        ym: m[1] + '-' + ('0' + m[2]).slice(-2),
        source: source,
        amount: round2(+amountRaw),
        detail: (parts[3] || '').trim(),
        line: i + 1
      });
    });
    var byMonth = {};
    rows.forEach(function (r) { (byMonth[r.ym] = byMonth[r.ym] || []).push(r); });
    var months = Object.keys(byMonth).sort().map(function (ym) {
      var total = byMonth[ym].reduce(function (a, r) { return a + r.amount; }, 0);
      var bySource = {};
      byMonth[ym].forEach(function (r) { bySource[r.source] = round2((bySource[r.source] || 0) + r.amount); });
      return { ym: ym, count: byMonth[ym].length, total: round2(total), bySource: bySource };
    });
    var sources = {};
    rows.forEach(function (r) { sources[r.source] = true; });
    return {
      rows: rows,
      errors: errors,
      months: months,
      total: round2(rows.reduce(function (a, r) { return a + r.amount; }, 0)),
      sourceNames: Object.keys(sources)
    };
  }

  /* ---------- zakat ----------
     due = base x rate / 100 for the year. Whatever is left unpaid at the end of a
     year rolls into the next one, in year order, and is derived - never stored - so
     a remainder can never be counted twice. */
  /* Payments are lines now: a month can hold several, to different people.
     When entryRows is given it is the source of truth; otherwise the old
     one-row-per-month payments are read as single lines. */
  function zakatSummary(yearRows, paymentRows, year, entryRows) {
    var ys = {}, ps = {}, lines = {}, keys = [];
    (yearRows || []).forEach(function (r) {
      ys[+r.year] = { base: num(r.base), rate: num(r.rate), carry_override: r.carry_override };
      keys.push(+r.year);
    });
    var push = function (y, m, line) {
      var k = y + ':' + m;
      lines[k] = lines[k] || [];
      lines[k].push(line);
    };
    if (entryRows) {
      entryRows.forEach(function (r) {
        var y = +r.year, m = +r.month;
        if (!y || !m) return;
        push(y, m, { id: r.id, payee: r.payee || '', what: r.what || '', amount: num(r.amount) });
        keys.push(y);
      });
    } else {
      (paymentRows || []).forEach(function (r) {
        var y = +r.year;
        push(y, +r.month, { id: 'zp-' + y + '-' + (+r.month), payee: r.payee || '', what: '', amount: num(r.amount) });
        keys.push(y);
      });
    }
    var monthLines = function (y, m) { return (lines[y + ':' + m] || []); };
    var monthPaid = function (y, m) {
      return monthLines(y, m).reduce(function (a, l) { return a + (l.amount || 0); }, 0);
    };
    var yearPaid = function (y) {
      var t = 0;
      Object.keys(lines).forEach(function (k) {
        if (+k.split(':')[0] === y) t += lines[k].reduce(function (a, l) { return a + (l.amount || 0); }, 0);
      });
      return t;
    };
    var target = +year;
    var earliest = keys.length ? Math.min.apply(null, keys) : target;
    if (earliest > target) earliest = target;

    var carry = 0, carryFrom = null;
    for (var y = earliest; y < target; y++) {
      var dueY = ys[y] ? round2(ys[y].base * ys[y].rate / 100) : 0;
      var left = round2(dueY + carry - yearPaid(y));
      carry = left > 0 ? left : 0;
      carryFrom = carry > 0 ? y : null;
    }

    var cur = ys[target] || { base: 0, rate: 0 };
    var due = round2(cur.base * cur.rate / 100);
    /* he can type the carried figure himself; that number wins over the computed one */
    var carryEdited = cur.carry_override !== null && cur.carry_override !== undefined && cur.carry_override !== '';
    if (carryEdited) carry = round2(num(cur.carry_override));
    var months = [], paid = 0;
    for (var m = 1; m <= 12; m++) {
      var ls = monthLines(target, m).map(function (l) {
        return { id: l.id, payee: l.payee, what: l.what || '', amount: round2(l.amount || 0) };
      });
      var sub = round2(monthPaid(target, m));
      paid += sub;
      months.push({
        month: m, lines: ls, subtotal: sub,
        payee: ls.length ? ls[0].payee : '', amount: sub
      });
    }
    var total = round2(due + carry);
    var remaining = round2(total - paid);
    if (remaining < 0) remaining = 0;
    return {
      year: target, base: cur.base, rate: cur.rate, due: due,
      carryIn: round2(carry), carryFrom: carryFrom,
      total: total, paid: round2(paid), remaining: remaining,
      carryEdited: !!carryEdited, computedCarry: round2(carry),
      months: months
    };
  }

  function zakatYears(yearRows, paymentRows, entryRows) {
    var set = {};
    (yearRows || []).forEach(function (r) { set[+r.year] = true; });
    (paymentRows || []).forEach(function (r) { set[+r.year] = true; });
    (entryRows || []).forEach(function (r) { set[+r.year] = true; });
    return Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
  }

  /* ---------- expenses tab ----------
     Eight fixed lines, four free slots, and any slot he pins becoming a permanent
     line. Nothing here ever reaches an income total. */
  var EXPENSE_FIXED = [
    { slot: 'fuel', label: 'بنزين العربية' },
    { slot: 'electricity', label: 'كهرباء' },
    { slot: 'water', label: 'المية' },
    { slot: 'gas', label: 'الغاز' },
    { slot: 'car_service', label: 'صيانة للعربية' },
    { slot: 'marwan', label: 'تدريبات الابن الأول' },
    { slot: 'noura', label: 'تدريبات الابن الثاني' },
    { slot: 'kids', label: 'تدريبات الابن الثالث' }
  ];
  var FREE_SLOTS = ['slot1', 'slot2', 'slot3', 'slot4'];

  function isFreeSlot(slot) { return FREE_SLOTS.indexOf(String(slot)) !== -1; }

  function isFixedSlot(slot) {
    return EXPENSE_FIXED.some(function (f) { return f.slot === slot; });
  }

  function expenseBoard(rows, year, month) {
    var all = rows || [];
    var mine = all.filter(function (r) { return +r.year === +year && +r.month === +month; });
    var bySlot = {};
    mine.forEach(function (r) { bySlot[r.slot] = r; });

    /* the latest pinned row for a custom slot is the one that repeats */
    /* only pins from this month or earlier can repeat into this month */
    var pinnedLatest = {};
    all.filter(function (r) {
      return r.pinned && (+r.year < +year || (+r.year === +year && +r.month <= +month));
    })
      .slice()
      .sort(function (a, b) { return (+a.year - +b.year) || (+a.month - +b.month); })
      .forEach(function (r) { pinnedLatest[r.slot] = r; });

    /* Items he moved up from مصاريف أخرى are fixed lines now. Their slot key is
       what marks them (x…, or c… from the older pin), so they keep their place
       in the list and take their label from the first row that carried one. */
    var customSlots = [], customLabels = {};
    all.slice().sort(function (a, b) { return (+a.year - +b.year) || (+a.month - +b.month); })
      .forEach(function (r) {
        var slot = String(r.slot || '');
        if (!/^[xc]/.test(slot)) return;
        if (customSlots.indexOf(slot) === -1) customSlots.push(slot);
        if (r.label && !customLabels[slot]) customLabels[slot] = r.label;
      });

    /* a fixed line he cancelled leaves the list; the marker lives on the server as
       a row in a year the app never shows, so it survives a reinstall */
    var hidden = {};
    all.forEach(function (r) {
      if (+r.year === 1900 && String(r.slot).indexOf('hide:') === 0) hidden[String(r.slot).slice(5)] = true;
    });
    var defs = EXPENSE_FIXED.filter(function (f) { return !hidden[f.slot]; })
      .map(function (f) { return { slot: f.slot, label: f.label, custom: false }; })
      .concat(customSlots.map(function (s) { return { slot: s, label: customLabels[s] || '', custom: true }; }));

    var lines = defs.map(function (f) {
      var r = bySlot[f.slot];
      var p = pinnedLatest[f.slot];
      return { key: 'f:' + f.slot, slot: f.slot, label: f.label, fixed: true, editableLabel: false,
        custom: !!f.custom, pinned: !!p, amount: r ? num(r.amount) : (p ? num(p.amount) : null),
        rowId: r ? r.id : null, carried: !r && !!p };
    });

    FREE_SLOTS.forEach(function (slot) {
      var r = bySlot[slot];
      lines.push({ key: 's:' + slot, slot: slot, label: r ? (r.label || '') : '', fixed: false,
        editableLabel: true, pinned: false, amount: r ? num(r.amount) : null,
        rowId: r ? r.id : null, carried: false, free: true });
    });

    var total = lines.reduce(function (a, l) { return a + (l.amount || 0); }, 0);

    /* The basic lines add up on their own: the fixed list plus whatever he moved
       up from مصاريف أخرى. The four free slots stay out of this figure. A month
       where none of them carries a number has no figure at all, not zero. */
    var basic = lines.filter(function (l) { return l.fixed || l.pinned; });
    var basicWithFigures = basic.filter(function (l) { return l.amount !== null && l.amount !== undefined; });
    var basicTotal = basicWithFigures.reduce(function (a, l) { return a + (l.amount || 0); }, 0);

    /* and the four free slots add up the same way, as مصاريف أخرى */
    var other = lines.filter(function (l) { return l.free; });
    var otherWithFigures = other.filter(function (l) { return l.amount !== null && l.amount !== undefined; });
    var otherTotal = otherWithFigures.reduce(function (a, l) { return a + (l.amount || 0); }, 0);

    return { year: +year, month: +month, lines: lines, total: round2(total),
      basic: { total: round2(basicTotal), has: basicWithFigures.length > 0, count: basicWithFigures.length },
      other: { total: round2(otherTotal), has: otherWithFigures.length > 0, count: otherWithFigures.length } };
  }

  function sortSources(list) {
    return (list || []).slice().sort(function (a, b) {
      var sa = a.sort_order == null ? 999 : a.sort_order;
      var sb = b.sort_order == null ? 999 : b.sort_order;
      if (sa !== sb) return sa - sb;
      return String(a.name).localeCompare(String(b.name), 'en');
    });
  }

  function sourceName(sources, id) {
    var found = (sources || []).filter(function (s) { return String(s.id) === String(id); })[0];
    return found ? found.name : '—';
  }

  /* ---------- a period summary, made for a note app ---------- */
  /* Google Keep takes text through the phone's share sheet, not a file, so this
     is the same numbers as a short Arabic note: every source with its total and
     the period total. Income only — month marks, expenses and zakat never enter
     it, the same rule as every other income total in the app. */
  function periodSummary(entries, sources, picks) {
    var list = (picks || []).slice().sort(function (a, b) {
      return (a.year - b.year) || ((a.month || 0) - (b.month || 0));
    });
    var names = {};
    (sources || []).forEach(function (s) { names[String(s.id)] = displayName(s.name); });
    var blocks = [];
    var grand = 0;
    var count = 0;
    list.forEach(function (p) {
      var y = +p.year, m = p.month ? +p.month : null;
      var sums = {};
      var total = 0, n = 0;
      (entries || []).forEach(function (e) {
        var d = String((e && e.entry_date) || '');
        if (+d.slice(0, 4) !== y) return;
        if (m && +d.slice(5, 7) !== m) return;
        var amt = num(e.amount);
        if (!amt) return;
        var k = String(e.source_id);
        sums[k] = (sums[k] || 0) + amt;
        total += amt;
        n++;
      });
      var rows = Object.keys(sums).map(function (k) {
        return { name: names[k] || '—', total: round2(sums[k]) };
      }).sort(function (a, b) { return b.total - a.total; });
      blocks.push({ year: y, month: m, label: m ? (monthName(m) + ' ' + y) : ('سنة ' + y),
        rows: rows, total: round2(total), count: n });
      grand += total;
      count += n;
    });
    var live = blocks.filter(function (b) { return b.count > 0; });
    if (!live.length) return { text: '', empty: true, total: 0, count: 0, blocks: [] };
    var money = function (v) { return formatEGP(v) + ' ج.م'; };
    var title = live.length === 1 ? live[0].label
      : live.length === 2 ? live[0].label + ' و' + live[1].label
        : live.length + ' فترات';
    var lines = ['ملخص الدخل — ' + title, ''];
    live.forEach(function (b) {
      if (live.length > 1) lines.push(b.label);
      b.rows.forEach(function (r) { lines.push(r.name + ': ' + money(r.total)); });
      lines.push((live.length > 1 ? 'إجمالي ' + b.label : 'الإجمالي') + ': ' + money(b.total));
      if (live.length > 1) lines.push('');
    });
    if (live.length > 1) lines.push('الإجمالي الكلي: ' + money(round2(grand)));
    lines.push('');
    lines.push('— My Income and Zakat');
    return { text: lines.join('\n'), empty: false, total: round2(grand), count: count, blocks: live };
  }

  return {
    MONTHS_AR: MONTHS_AR,
    DEFAULT_SOURCES: DEFAULT_SOURCES,
    PALETTE: PALETTE,
    paintSources: paintSources,
    MARK_SYMBOLS: MARK_SYMBOLS,
    MARK_COLOR: MARK_COLOR,
    MARK_LEGACY: MARK_LEGACY,
    markId: markId,
    markIds: markIds,
    markSvg: markSvg,
    markHtml: markHtml,
    pickColor: pickColor,
    parseAmount: parseAmount,
    round2: round2,
    num: num,
    formatEGP: formatEGP,
    formatShortEGP: formatShortEGP,
    normalizeDate: normalizeDate,
    todayISO: todayISO,
    dateOf: dateOf,
    monthOf: monthOf,
    yearOf: yearOf,
    monthName: monthName,
    validateEntry: validateEntry,
    entriesOfYear: entriesOfYear,
    sumAmounts: sumAmounts,
    monthlyTotals: monthlyTotals,
    bySource: bySource,
    periodSummary: periodSummary,
    stats: stats,
    monthChange: monthChange,
    stackData: stackData,
    filterEntries: filterEntries,
    yearsWithData: yearsWithData,
    restorePlan: restorePlan,
    RESTORE_ORDER: RESTORE_ORDER,
    yearOptions: yearOptions,
    YEAR_MIN: YEAR_MIN,
    yearMax: yearMax,
    monthLog: monthLog,
    SHEET_LINES: SHEET_LINES,
    linesForSource: linesForSource,
    buildSheet: buildSheet,
    applyPins: applyPins,
    pinTemplate: pinTemplate,
    pinTemplateFor: pinTemplateFor,
    pinKey: pinKey,
    canonDetail: canonDetail,
    cleanDetail: cleanDetail,
    displayName: displayName,
    zakatSummary: zakatSummary,
    EXPENSE_FIXED: EXPENSE_FIXED,
    FREE_SLOTS: FREE_SLOTS,
    expenseBoard: expenseBoard,
    isFixedSlot: isFixedSlot,
    isFreeSlot: isFreeSlot,
    zakatYears: zakatYears,
    DISPLAY_NAMES: DISPLAY_NAMES,
    matchEntries: matchEntries,
    DETAIL_ALIASES: DETAIL_ALIASES,
    sheetPlan: sheetPlan,
    sheetPlanBoxes: sheetPlanBoxes,
    expenseOf: expenseOf,
    expenseMonths: expenseMonths,
    expenseStats: expenseStats,
    netOf: netOf,
    monthSummary: monthSummary,
    yearSummary: yearSummary,
    markSuggestion: markSuggestion,
    normalizeSymbols: normalizeSymbols,
    toCSV: toCSV,
    csvFilename: csvFilename,
    sortSources: sortSources,
    parseImport: parseImport,
    normDigits: normDigits,
    sourceName: sourceName
  };
});
