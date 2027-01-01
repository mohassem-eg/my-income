/* My Income — the screens his mockups settled on:
   Home (year total, stats strip, month list), Monthly details, Reports, and the
   month sheet where he types a whole month in one numbered list. */
(function (root) {
  'use strict';

  var C = root.Core, U = root.UI, V = root.Views;
  var esc = U.esc, fmt = U.fmt;

  var ICONS = {
    'Side Clinic': '🩺',
    'Operations': '⚙️',
    'Eman': '👩‍⚕️',
    'Pharmacy': '💊',
    'Government Salary': '🏛️',
    'Rent': '🏠'
  };

  var DESCRIPTORS = {
    'Side Clinic': 'دخل العيادة الجانبية',
    'Operations': 'دخل العمليات',
    'Eman': 'كشوفات العيادة والتحويلات',
    'Pharmacy': 'الصيدلية',
    'Government Salary': 'الراتب الحكومي',
    'Rent': 'الإيجارات'
  };

  function sunSvg(size) {
    return '<svg class="sun" style="width:' + size + 'px;height:' + size + 'px" viewBox="0 0 64 64" aria-hidden="true">' +
      '<g stroke="#FFC94A" stroke-width="3.2" stroke-linecap="round">' +
      '<line x1="32" y1="2" x2="32" y2="10"/><line x1="32" y1="54" x2="32" y2="62"/>' +
      '<line x1="2" y1="32" x2="10" y2="32"/><line x1="54" y1="32" x2="62" y2="32"/>' +
      '<line x1="11" y1="11" x2="16.6" y2="16.6"/><line x1="47.4" y1="47.4" x2="53" y2="53"/>' +
      '<line x1="11" y1="53" x2="16.6" y2="47.4"/><line x1="47.4" y1="16.6" x2="53" y2="11"/></g>' +
      '<circle cx="32" cy="32" r="17" fill="#FFC94A"/>' +
      '<circle cx="26.2" cy="29.6" r="2.3" fill="#0B0B0D"/><circle cx="37.8" cy="29.6" r="2.3" fill="#0B0B0D"/>' +
      '<path d="M25.4 37.2 Q32 43.6 38.6 37.2" stroke="#0B0B0D" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>';
  }

  function markOf(S, year, month) {
    return (S.marks || []).filter(function (m) { return +m.year === +year && +m.month === +month; })[0] || null;
  }

  function symsOf(S, year, month) {
    var m = markOf(S, year, month);
    return m && m.symbols ? m.symbols.join(' ') : '';
  }

  /* ============================================================ home */
  function home(S) {
    var st = C.stats(S.entries, S.year);
    var years = C.yearOptions(S.entries, S.year);
    var idx = years.indexOf(S.year);
    var prevYear = years[idx + 1];
    var nextYear = idx > 0 ? years[idx - 1] : null;
    var y = C.yearSummary(S.entries, S.expenses, S.year);
    /* a marked month stays in the list even with no amounts, with «—» for the
       figure: a mark he placed must be visible where he looks for months */
    var log = C.monthLog(S.entries, S.sources, S.marks, S.year).filter(function (m) {
      return m.total !== null || (m.symbols && m.symbols.length);
    });

    /* each month row carries the colour of its biggest source */
    var tints = {};
    C.stackData(S.entries, S.sources, S.year, []).rows.forEach(function (r) {
      var best = null;
      r.segments.forEach(function (sg) { if (!best || sg.amount > best.amount) best = sg; });
      if (best) tints[r.month] = best.color;
    });

    var rows = log.length ? log.map(function (m) {
      var syms = (m.symbols || []).join(' ');
      var tint = tints[m.month] ? tints[m.month] + '1f' : 'transparent';
      return '<button type="button" class="mrow" style="--tint:' + tint + '" data-action="open-month" data-month="' + m.month + '">' +
        '<span class="mrow-ico">' + monthIcon() + '</span>' +
        '<span class="mrow-main"><b>' + C.monthName(m.month) + ' ' + S.year + '</b>' +
        (syms ? '<span class="mrow-sym">' + C.markHtml(m.symbols) + '</span>' : '') + '</span>' +
        '<span class="mrow-amt' + (m.total === null ? ' empty' : '') + '">' +
        (m.total === null ? '—' : fmt(m.total)) + '</span>' +
        '<svg class="mrow-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>' +
        '</button>';
    }).join('') : '<div class="empty" style="padding:18px"><p>لسه مفيش شهور مسجّلة في ' + S.year + '.</p></div>';

    return '<section class="section">' +
      printBar('الدخل', String(S.year)) +
      '<div class="yr-pill">' +
      '<button class="yp-btn" data-action="step-year" data-dir="-1" type="button" aria-label="السنة السابقة"' +
      (prevYear ? '' : ' disabled') + '>' + chev('<path d="M9 6l6 6-6 6"/>') + '</button>' +
      '<span class="yr-lbl">' + calIcon() + '<b>' + S.year + '</b></span>' +
      '<button class="yp-btn" data-action="step-year" data-dir="1" type="button" aria-label="السنة التالية"' +
      (nextYear ? '' : ' disabled') + '>' + chev('<path d="M15 6l-6 6 6 6"/>') + '</button>' +
      '</div>' +

      '<div class="hero-total fade-up">' +
      '<div class="ht-head"><span class="ht-ico">' + coinsIcon() + '</span>' +
      '<span>إجمالي دخل ' + S.year + '</span></div>' +
      '<div class="ht-amt">' + (st.monthsWithData
        ? '<span data-countup="' + st.yearTotal + '">0</span> <span class="ht-cur">ج.م</span>'
        : '<span class="muted" style="font-size:20px">—</span> <span class="ht-cur">ج.م</span>') + '</div>' +
      '<div class="ht-stats">' +
      '<div class="ht-stat avg"><span class="hs-lbl"><span class="hs-ico">' + trendIcon('up') + '</span>متوسط الشهر</span>' +
      '<b>' + (st.average === null ? '—' : fmt(st.average)) + '</b></div>' +
      '<div class="ht-stat hi"><span class="hs-lbl"><span class="hs-ico">' + starIcon() + '</span>أعلى شهر</span>' +
      '<b>' + (st.highest ? fmt(st.highest.total) : '—') + '</b></div>' +
      '<div class="ht-stat lo"><span class="hs-lbl"><span class="hs-ico">' + trendIcon('down') + '</span>أقل شهر</span>' +
      '<b>' + (st.lowest ? fmt(st.lowest.total) : '—') + '</b></div>' +
      '</div>' +
      '</div>' +

      '<div class="row between" style="margin:14px 2px 8px">' +
      '<span class="small muted">' + (log.length ? log.length + ' شهر مسجّل' : 'لا توجد شهور مسجّلة') + '</span>' +
      '<span class="small muted">' + (y.expense === null ? 'المصاريف: —' : 'المصاريف: ' + fmt(y.expense)) +
      (y.net === null ? '' : ' · الادخار: ' + fmt(y.net)) + '</span>' +
      '</div>' +
      '<div class="mlist">' + rows + '</div>' +

      '<button class="btn primary block add-month" data-action="open-sheet" type="button">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>' +
      ' إضافة دخل الشهر</button>' +
      '</section>';
  }

  function chev(inner) {
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
  }

  function calIcon() {
    return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  }

  function coinsIcon() {
    return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<ellipse cx="9" cy="7" rx="5.5" ry="2.6"/><path d="M3.5 7v4c0 1.4 2.5 2.6 5.5 2.6s5.5-1.2 5.5-2.6V7"/>' +
      '<path d="M9 13.6v2.2c0 1.4 2.5 2.6 5.5 2.6s5.5-1.2 5.5-2.6v-4"/>' +
      '<ellipse cx="14.5" cy="11.6" rx="5.5" ry="2.6"/></svg>';
  }

  function trendIcon(dir) {
    if (dir === 'up') {
      return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17l6-6 4 4 6-7"/><path d="M20 8h-5M20 8v5"/></svg>';
    }
    return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7l6 6 4-4 6 7"/><path d="M20 16h-5M20 16v-5"/></svg>';
  }

  function starIcon() {
    return '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.6 9.7l5.8-.8z"/></svg>';
  }

  function barsIcon() {
    return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V11M10 20V4M16 20v-6M22 20H2"/></svg>';
  }

  var SRC_ICON = {
    /* one drawing per source, the way he drew them: a stethoscope, a theatre lamp,
       a pharmacy shop, the government building with its flag, a house with a sign */
    'Side Clinic': '<path d="M6.5 3v5.5a3.5 3.5 0 0 0 7 0V3"/><path d="M10 12v3.5A4.5 4.5 0 0 0 14.5 20h.5"/><circle cx="17.5" cy="19.6" r="2.2"/>',
    'Operations': '<path d="M4.5 9.5a7.5 7.5 0 0 1 15 0z"/><path d="M12 9.5v4.5"/><path d="M9 14h6"/><path d="M8.5 20h7"/><path d="M12 14v6"/>',
    'Eman': '<rect x="4.5" y="3.5" width="15" height="17" rx="2.2"/><path d="M9 8h2M13 8h2M9 12h2M13 12h2M9 16h2M13 16h2"/>',
    'Pharmacy': '<path d="M4 9.6 5.3 5h13.4L20 9.6"/><path d="M4 9.6h16"/><path d="M6 9.6V20h12V9.6"/><path d="M12 11.6v4.2M9.9 13.7h4.2"/>',
    'Government Salary': '<path d="M3.4 9.4 12 4.4l8.6 5"/><path d="M6 9.8V20M18 9.8V20"/><path d="M9.4 20v-4.6h5.2V20"/><path d="M12 4.4V1.9"/><path d="M12 1.9h3.6l-1.1 1.4 1.1 1.4H12"/><path d="M3 20h18"/>',
    'Rent': '<path d="M3.4 11 12 4.2 20.6 11"/><path d="M6.2 10.2V20h11.6v-9.8"/><rect x="8.4" y="12.2" width="7.2" height="4.6" rx="1"/><path d="M9.6 14.5h4.8"/>'
  };

  function srcIcon(name) {
    var d = SRC_ICON[name];
    if (!d) return '<span class="sc2-letter">' + esc(String(name || '?').slice(0, 1)) + '</span>';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  }

  function monthIcon() {
    return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  }

  /* ============================================================ monthly details */
  function monthDetails(S) {
    var year = S.monthView.year, month = S.monthView.month;
    var list = C.filterEntries(S.entries, S.sources, { year: year, month: month });
    var total = C.sumAmounts(list);
    var change = C.monthChange(S.entries, year, month);
    var mark = markOf(S, year, month);
    var syms = mark && mark.symbols ? mark.symbols.join(' ') : '';
    var money = C.monthSummary(S.entries, S.expenses, year, month);

    var cards = S.sources.map(function (src) {
      var items = list.filter(function (e) { return String(e.source_id) === String(src.id); });
      if (!items.length) return '';
      var sum = C.round2(items.reduce(function (a, e) { return a + C.num(e.amount); }, 0));
      var sub = items.length > 1 || items.some(function (e) { return e.detail || e.place; });
      var single = items.length === 1;
      return '<div class="src-card2">' +
        '<div class="sc2-head">' +
        '<span class="sc2-ico" style="background:' + esc(src.color) + '26;border:1px solid ' + esc(src.color) + '66;color:' + esc(src.color) + '">' +
        srcIcon(src.name) + '</span>' +
        '<span class="sc2-name">' + esc(src.name) + '</span>' +
        '<span class="sc2-amt">' + fmt(sum) + '</span>' +
        '</div>' +
        '<div class="sc2-lines">' + items.map(function (e) {
          var what = [e.detail, e.place].filter(Boolean).join(' · ') || (single ? C.monthName(month) + ' ' + year : 'سجل');
          return '<div class="sc2-line">' +
            '<span class="sc2-what">' + esc(what) + '</span>' +
            '<b class="sc2-val">' + fmt(e.amount) + '</b>' +
            '<button class="icon-btn sm sc2-act" type="button" data-action="edit-entry" data-id="' + esc(e.id) + '" aria-label="تعديل السجل">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>' +
            '<button class="icon-btn sm sc2-act danger" type="button" data-action="del-entry" data-id="' + esc(e.id) + '" aria-label="حذف السجل">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg></button>' +
            '</div>';
        }).join('') + '</div>' +
        '</div>';
    }).join('');

    return '<section class="section">' +
      '<div class="row between" style="margin-bottom:10px">' +
      '<button class="icon-btn" data-action="nav" data-view="dash" type="button" aria-label="رجوع">' + chev('<path d="M9 6l6 6-6 6"/>') + '</button>' +
      '<h1 style="font-size:19px">' + C.monthName(month) + ' ' + year + (syms ? ' <span style="font-size:15px">' + C.markHtml(mark.symbols) + '</span>' : '') + '</h1>' +
      '<button class="icon-btn" data-action="edit-marks" data-year="' + year + '" data-month="' + month + '" type="button" aria-label="تعديل">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>' +
      '</div>' +

      '<div class="hero-total fade-up">' +
      '<div class="ht-head"><span class="ht-ico">' + coinsIcon() + '</span><span>فاضل الشهر — الادخار</span></div>' +
      '<div class="ht-amt">' + (money.net === null ? '<span class="muted" style="font-size:20px">—</span>'
        : '<span data-countup="' + money.net + '">0</span>') + ' <span class="ht-cur">ج.م</span></div>' +
      '<div class="ht-stats" style="grid-template-columns:repeat(2,1fr)">' +
      '<div><span>الدخل</span><b>' + (list.length ? fmt(total) : '—') + '</b></div>' +
      '<div><span>المصاريف</span><b>' + (money.expense === null ? 'لا يوجد رقم' : fmt(money.expense)) + '</b></div>' +
      '</div>' +
      '</div>' +

      '<div class="mdet-rows">' +
      '<div class="kv"><span>مقارنة بالشهر اللي فات</span><span>' + U.deltaBadge(change) + '</span></div>' +
      '</div>' +
      '<button class="btn sm ghost block" data-action="edit-expense" data-year="' + year + '" data-month="' + month + '" type="button" style="margin:6px 0 14px">' +
      (money.expense === null ? 'سجّل مصاريف الشهر' : 'عدّل مصاريف الشهر') + '</button>' +

      (cards || '<div class="card"><div class="empty"><p>مفيش سجلات في الشهر ده.</p></div></div>') +

      '<div class="notes-box">' +
      '<div class="nb-title">ملاحظات الشهر</div>' +
      '<div class="nb-body">' + (mark && mark.note ? esc(mark.note) : '<span class="muted">مفيش ملاحظة.</span>') +
      (syms ? '<div class="nb-syms">' + C.markHtml(mark.symbols) + '</div>' : '') + '</div>' +
      '</div>' +

      '<div class="row" style="gap:10px;margin-top:12px">' +
      '<button class="btn primary" style="flex:1" data-action="open-sheet" data-year="' + year + '" data-month="' + month + '" type="button">عدّل الشهر</button>' +
      '<button class="btn" data-action="new-entry" data-year="' + year + '" data-month="' + month + '" type="button">سجل واحد</button>' +
      '</div>' +
      '<button class="btn ghost block" data-action="export-month" data-year="' + year + '" data-month="' + month + '" type="button" style="margin-top:8px">تصدير CSV للشهر</button>' +
      '</section>';
  }

  /* ============================================================ reports */
  function reports(S) {
    var tab = S.reportTab || 'monthly';
    var st = C.stats(S.entries, S.year);
    var change = C.monthChange(S.entries, S.year, S.month);

    var tabs = '<div class="seg" style="margin-bottom:14px">' +
      [['monthly', 'شهري'], ['yearly', 'سنوي'], ['source', 'حسب المصدر']].map(function (t) {
        return '<button type="button" class="' + (tab === t[0] ? 'on' : '') + '" data-action="report-tab" data-tab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>';

    var body = '';
    if (tab === 'monthly') {
      var stack = C.stackData(S.entries, S.sources, S.year, S.hidden);
      body = '<div class="card"><div class="card-title">دخل الشهور — ' + S.year + '</div>' +
        V.chart(stack, S) + '</div>' +
        '<div class="card" style="margin-top:12px"><div class="card-title">الدخل حسب المصدر في ' + S.year + '</div>' +
        donut(S, st) + '</div>' +
        statRow(S, change, st);
    } else if (tab === 'yearly') {
      var years = C.yearsWithData(S.entries);
      if (years.indexOf(S.year) === -1) years.push(S.year);
      years.sort(function (a, b) { return b - a; });
      var maxY = 0;
      var rows = years.map(function (y2) {
        var s2 = C.stats(S.entries, y2);
        if (s2.yearTotal > maxY) maxY = s2.yearTotal;
        return { y: y2, s: s2 };
      });
      body = '<div class="card">' + rows.map(function (r) {
        return '<button type="button" class="yrow" data-action="set-year" data-year="' + r.y + '">' +
          '<span class="yrow-y">' + r.y + '</span>' +
          '<span class="yrow-bar"><i style="width:' + (maxY ? Math.max(3, (r.s.yearTotal / maxY) * 100) : 0) + '%"></i></span>' +
          '<span class="yrow-amt">' + fmt(r.s.yearTotal) + '</span></button>';
      }).join('') + '</div>' +
        '<div class="card" style="margin-top:12px"><div class="kv"><span>شهور فيها دخل في ' + S.year + '</span><span>' + st.monthsWithData + '</span></div>' +
        '<div class="kv"><span>عدد السجلات</span><span>' + st.entryCount + '</span></div></div>';
    } else {
      body = '<div class="card">' + donut(S, st) + '</div>' +
        '<div class="card" style="margin-top:12px">' + sourceBars(S, st) + '</div>';
    }

    /* the same breakdown for the month he is in: each source and its share */
    var ms = C.monthSummary(S.entries, S.expenses, S.monthView.year, S.monthView.month);
    var mRows = (S.sources || []).map(function (s) {
      return { s: s, total: (ms.bySource && ms.bySource[String(s.id)]) || 0 };
    }).filter(function (r) { return r.total > 0; }).sort(function (a, b) { return b.total - a.total; });
    var monthCard = '<div class="card" style="margin-top:12px">' +
      '<div class="section-title"><span>حسب المصدر في ' + C.monthName(S.monthView.month) + ' ' + S.monthView.year +
      (symsOf(S, S.monthView.year, S.monthView.month) ? ' <span class="mrow-sym">' + C.markHtml(symsOf(S, S.monthView.year, S.monthView.month).split(' ')) + '</span>' : '') + '</span>' +
      '<span class="tiny muted">' + (ms.income ? fmt(ms.income) : '—') + ' ج.م</span></div>' +
      (mRows.length ? mRows.map(function (r) {
        return '<div class="src-row">' +
          '<span class="swatch" style="background:' + esc(r.s.color) + '"></span>' +
          '<div style="flex:1;min-width:0"><div class="row between">' +
          '<span class="nm">' + esc(C.displayName(r.s.name)) + '</span>' +
          '<span class="tiny muted">' + (ms.income ? Math.round((r.total / ms.income) * 100) : 0) + '%</span></div></div>' +
          '<span class="val">' + fmt(r.total) + '</span></div>';
      }).join('') : '<div class="empty"><p>مفيش دخل مسجّل في الشهر ده.</p></div>') +
      '</div>';

    return '<section class="section">' +
      printBar('التقارير', String(S.year)) +
      '<div class="rep-head"><span class="rh-ico">' + barsIcon() + '</span>' +
      '<h1>التقارير والتحليلات</h1>' +
      '<select data-input="report-year" aria-label="السنة" style="width:112px;flex:0 0 auto;text-align:center">' +
      C.yearOptions(S.entries, S.year).map(function (y) {
        return '<option value="' + y + '"' + (y === S.year ? ' selected' : '') + '>' + y + '</option>';
      }).join('') +
      '</select></div>' +
      tabs + body + monthCurve(S) + yearCurve(S) + monthCard +
      '<div class="card" style="margin-top:12px"><div class="section-title"><span>ملخص لفترة</span>' +
      '<span class="tiny muted">نص عربي جاهز للمشاركة</span></div>' +
      '<div class="small muted" style="line-height:1.6;margin-bottom:10px">اختار شهر أو أكتر، أو سنة كاملة، ويطلعلك ملخص بالمصادر وإجمالياتها — تقدر تبعته لأي تطبيق ملاحظات زي Google Keep من قايمة المشاركة.</div>' +
      '<button type="button" class="btn" data-action="keep-open">ملخص لفترة → مشاركة</button></div>' +
      '</section>';
  }

  function sourceBars(S, st) {
    var rows = S.sources.map(function (s) { return { s: s, total: st.bySource[String(s.id)] || 0 }; })
      .filter(function (r) { return r.total > 0; })
      .sort(function (a, b) { return b.total - a.total; });
    if (!rows.length) return '<div class="empty"><p>لا توجد بيانات في ' + S.year + '.</p></div>';
    var max = rows[0].total;
    return rows.map(function (r) {
      return '<div class="src-row">' +
        '<span class="swatch" style="background:' + esc(r.s.color) + '"></span>' +
        '<div style="flex:1;min-width:0">' +
        '<div class="row between"><span class="nm">' + esc(C.displayName(r.s.name)) + '</span>' +
        '<span class="tiny muted">' + (st.yearTotal ? Math.round((r.total / st.yearTotal) * 100) : 0) + '%</span></div>' +
        '<div class="bar"><i style="width:' + Math.max(3, (r.total / max) * 100) + '%;background:' + esc(r.s.color) + '"></i></div>' +
        '</div><span class="val">' + fmt(r.total) + '</span></div>';
    }).join('');
  }

  /* One curve over time: the shape of the year, with its highest and lowest
     points marked. Drawn right to left so it reads with the Arabic page. */
  function curveCard(title, sub, rows) {
    var pts = (rows || []).filter(function (r) { return r.value !== null && r.value !== undefined; });
    if (pts.length < 2) {
      return '<div class="card" style="margin-top:12px"><div class="section-title"><span>' + esc(title) + '</span></div>' +
        '<div class="empty"><p>محتاج شهرين على الأقل عشان يترسم الخط.</p></div></div>';
    }
    var W = 340, H = 168, padX = 26, padY = 26;
    var vals = pts.map(function (r) { return r.value; });
    var max = Math.max.apply(null, vals), min = Math.min.apply(null, vals);
    var span = (max - min) || 1;
    var step = (W - padX * 2) / (pts.length - 1);
    var X = function (i) { return W - padX - i * step; };
    var Y = function (v) { return H - padY - ((v - min) / span) * (H - padY * 2); };
    var line = pts.map(function (r, i) { return X(i).toFixed(1) + ',' + Y(r.value).toFixed(1); }).join(' ');
    var area = 'M ' + X(0).toFixed(1) + ',' + (H - padY) + ' L ' + line.split(' ').join(' L ') +
      ' L ' + X(pts.length - 1).toFixed(1) + ',' + (H - padY) + ' Z';
    var hi = 0, lo = 0;
    pts.forEach(function (r, i) { if (r.value > pts[hi].value) hi = i; if (r.value < pts[lo].value) lo = i; });
    var mark = function (i, cls) {
      var r = pts[i];
      return '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(r.value).toFixed(1) + '" r="4.5" class="cv-dot ' + cls + '"/>' +
        '<text x="' + X(i).toFixed(1) + '" y="' + (Y(r.value) - 9).toFixed(1) + '" class="cv-lab ' + cls + '" text-anchor="middle">' +
        esc(r.label) + ' ' + fmt(r.value) + '</text>';
    };
    return '<div class="card" style="margin-top:12px">' +
      '<div class="section-title"><span>' + esc(title) + '</span>' +
      (sub ? '<span class="tiny muted">' + esc(sub) + '</span>' : '') + '</div>' +
      '<svg class="curve" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(title) + '">' +
      '<line x1="0" y1="' + (H - padY) + '" x2="' + W + '" y2="' + (H - padY) + '" class="cv-axis"/>' +
      '<path d="' + area + '" class="cv-area"/>' +
      '<polyline points="' + line + '" class="cv-line"/>' +
      (pts.length > 1 ? mark(hi, 'hi') + mark(lo, 'lo') : '') +
      pts.map(function (r, i) {
        /* twelve Arabic month names do not fit side by side: label every other
           one, and always anchor the two ends so nothing is clipped */
        if (pts.length > 6 && i % 2 === 1) return '';
        var anchor = i === 0 ? 'end' : (i === pts.length - 1 ? 'start' : 'middle');
        return '<text x="' + X(i).toFixed(1) + '" y="' + (H - 8) + '" class="cv-x" text-anchor="' + anchor + '">' +
          esc(r.label) + '</text>';
      }).join('') +
      '</svg></div>';
  }

  function monthCurve(S) {
    var months = C.monthlyTotals(S.entries, S.year) || [];
    var byMonth = {};
    months.forEach(function (m) { byMonth[m.month] = m.total; });
    var rows = [];
    for (var m = 1; m <= 12; m++) {
      rows.push({ label: C.MONTHS_AR[m - 1], value: byMonth[m] === undefined ? null : byMonth[m] });
    }
    return curveCard('شكل الدخل في ' + S.year, 'أعلى شهر وأقل شهر معلّمين', rows);
  }

  function yearCurve(S) {
    var years = C.yearsWithData(S.entries).slice().sort(function (a, b) { return a - b; });
    var rows = years.map(function (y) {
      var st = C.stats(S.entries, y);
      return { label: String(y), value: st.monthsWithData ? st.yearTotal : null };
    });
    return curveCard('سنة ورا سنة', 'كل نقطة إجمالي سنة', rows);
  }

  function donut(S, st) {
    var rows = S.sources.map(function (s) { return { s: s, total: st.bySource[String(s.id)] || 0 }; })
      .filter(function (r) { return r.total > 0; })
      .sort(function (a, b) { return b.total - a.total; });
    if (!rows.length) {
      return '<div class="empty"><p>لا توجد بيانات في ' + S.year + ' — مفيش حاجة تتحسب.</p></div>';
    }
    var R = 54, C2 = 2 * Math.PI * R, cx = 80, cy = 80;
    var offset = 0;
    var arcs = rows.map(function (r) {
      var frac = st.yearTotal ? r.total / st.yearTotal : 0;
      var len = frac * C2;
      var seg = '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="' + esc(r.s.color) + '"' +
        ' stroke-width="22" stroke-dasharray="' + Math.max(0, len - 2) + ' ' + (C2 - len + 2) + '"' +
        ' stroke-dashoffset="' + (-offset) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" stroke-linecap="butt"/>';
      offset += len;
      return seg;
    }).join('');

    var legend = rows.map(function (r) {
      return '<div class="lg-row"><span class="swatch" style="background:' + esc(r.s.color) + '"></span>' +
        '<span class="lg-name">' + esc(C.displayName(r.s.name)) + '</span>' +
        '<span class="lg-pct">' + (st.yearTotal ? Math.round((r.total / st.yearTotal) * 100) : 0) + '%</span></div>';
    }).join('');

    return '<div class="donut-wrap">' +
      '<svg class="donut" viewBox="0 0 160 160">' + arcs +
      '<text x="80" y="74" text-anchor="middle" class="donut-v">' + esc(fmt(st.yearTotal)) + '</text>' +
      '<text x="80" y="92" text-anchor="middle" class="donut-u">جنيه مصري</text></svg>' +
      '<div class="donut-legend">' + legend + '</div>' +
      '</div>' +
      '<div class="tiny muted" style="margin-top:10px">الدخل حسب المصدر في ' + S.year + '</div>';
  }

  function statRow(S, change, st) {
    return '<div class="stat-row">' +
      '<div class="stat-box ' + (change.hasBoth ? (change.delta > 0 ? 'up' : change.delta < 0 ? 'down' : '') : '') + '">' +
      '<div class="sb-lbl">التغيير عن الشهر اللي فات</div>' +
      '<div class="sb-val">' + (change.hasBoth ? (change.delta > 0 ? '▲ +' : change.delta < 0 ? '▼ −' : '= ') +
        fmt(Math.abs(change.delta)) : '—') + '</div>' +
      '<div class="sb-sub">' + (change.pct == null ? C.monthName(S.month) : '<bdi dir="ltr">' +
        (change.pct > 0 ? '+' : '−') + fmt(Math.abs(change.pct)) + '%</bdi>') + '</div>' +
      '</div>' +
      '<div class="stat-box">' +
      '<div class="sb-lbl">أعلى شهر</div>' +
      '<div class="sb-val">' + (st.highest ? fmt(st.highest.total) : '—') + '</div>' +
      '<div class="sb-sub">' + (st.highest ? C.monthName(st.highest.month) + ' ' + S.year : 'لا توجد بيانات') + '</div>' +
      '</div></div>';
  }

  /* ============================================================ notes */
  var NOTE_NUM = ['١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩', '١٠', '١١', '١٢', '١٣', '١٤', '١٥', '١٦', '١٧', '١٨', '١٩', '٢٠'];

  function noteTitle(n, i) {
    var t = String((n && n.title) || '').trim();
    if (t) return t;
    return 'ملاحظة ' + (NOTE_NUM[i] || String(i + 1));
  }

  function notesView(S) {
    var n = S.notes || { ready: true, notes: [] };
    if (n.ready === false) {
      return '<section class="section fade-up"><div class="card">' +
        '<div class="section-title"><span>ملاحظاتي</span></div>' +
        '<div class="empty">' + sunSvg(56) + '<h3>لسه محتاج تشغيل الكود</h3>' +
        '<p>الملاحظات محتاجة جدول واحد في قاعدة البيانات. شغّل بلوك <b>notes.sql</b> مرة واحدة من SQL Editor.</p></div>' +
        '<button class="btn ghost block" data-action="notes-retry" type="button">جرّب تاني</button></div></section>';
    }
    var list = (n.notes || []).slice().sort(function (a, b) {
      return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
    });
    var open = S.noteId ? list.filter(function (x) { return String(x.id) === String(S.noteId); })[0] : null;
    if (open) {
      var idx = list.map(function (x) { return String(x.id); }).indexOf(String(open.id));
      return '<section class="section fade-up">' +
        '<div class="row between" style="margin-bottom:10px">' +
        '<button class="btn ghost sm" data-action="note-close" type="button">رجوع</button>' +
        '<button class="btn danger sm" data-action="note-del" data-id="' + esc(open.id) + '" type="button">امسح</button></div>' +
        '<div class="card">' +
        '<input id="noteTitle" class="note-title" type="text" dir="auto" autocomplete="off" placeholder="' +
        esc(noteTitle(open, idx)) + '" value="' + esc(open.title || '') + '">' +
        '<textarea id="noteBody" class="note-area" dir="auto" rows="16" spellcheck="false" ' +
        'placeholder="الصق أو اكتب هنا…">' + esc(open.body || '') + '</textarea>' +
        '<div class="tiny muted" style="margin-top:8px">العنوان والكلام بيتحفظوا لوحدهم، وزي ما كتبتهم بالظبط.</div></div></section>';
    }
    return '<section class="section fade-up">' +
      '<div class="section-title"><span>ملاحظاتي</span><span class="tiny muted">' + list.length + ' ملاحظة</span></div>' +
      '<button class="btn primary block" data-action="note-new" type="button">أضف ملاحظة</button>' +
      (list.length ? '<div class="notes-grid">' + list.map(function (x, i) {
        var body = String(x.body || '');
        var preview = body.trim() ? body.slice(0, 120) : 'فاضية — دوس تفتحها وتكتب';
        return '<button class="note-card" data-action="note-open" data-id="' + esc(x.id) + '" type="button">' +
          '<span class="nc-title">' + esc(noteTitle(x, i)) + '</span>' +
          '<span class="nc-body">' + esc(preview) + '</span>' +
          '<span class="nc-date">' + esc(String(x.updated_at || '').slice(0, 10)) + '</span></button>';
      }).join('') + '</div>' : '<div class="card" style="margin-top:12px"><div class="empty"><p>مفيش ملاحظات لسه.</p></div></div>') +
      '</section>';
  }

  /* A clean print/PDF header and its button, shared by every section. */
  function printBar(title, sub) {
    return '<div class="print-bar">' +
      '<div class="print-only print-head"><b>My Income and Zakat</b><span>' + esc(title) +
      (sub ? ' — ' + esc(sub) : '') + '</span></div>' +
      '<button class="btn ghost sm print-btn" data-action="print" type="button">طباعة / PDF</button>' +
      '</div>';
  }

  /* ============================================================ landing */
  /* The opening screen he asked for: one coloured box per section. Bright and
     simple; the numbers come from the same data the sections use. */
  function landingView(S) {
    var st = C.monthSummary(S.entries, S.expenses, S.monthView.year, S.monthView.month);
    var ex = C.expenseBoard((S.expItems && S.expItems.items) || [], S.monthView.year, S.monthView.month);
    var z = S.zakat || { years: [], payments: [], entries: [] };
    var zs = C.zakatSummary(z.years, z.payments, S.zakatYear || new Date().getFullYear(),
      z.entriesReady === false ? null : (z.entries || []));
    var ys = C.yearSummary(S.entries, S.expenses, S.monthView.year);
    /* His rule: a month with no figure is "no data", not zero. A tile only shows
       a number when there is something behind it. */
    var incKnown = st.entryCount > 0 && st.income !== null;
    var expKnown = !!(ex.basic && ex.basic.has) || !!(ex.other && ex.other.has);
    var repKnown = ys.income !== null && ys.income !== undefined;
    var zakatKnown = ((z.years || []).length + (z.entries || []).length + (z.payments || []).length) > 0;
    var tiles = [
      { view: 'home', cls: 't-green', label: 'الدخل', value: incKnown ? fmt(st.income) : '—',
        sub: C.monthName(S.monthView.month) + (symsOf(S, S.monthView.year, S.monthView.month) ? ' ' + C.markHtml(symsOf(S, S.monthView.year, S.monthView.month).split(' ')) : ''),
        icon: '<path d="M12 3v18M17 6.5C17 4.6 14.8 3.5 12 3.5S7 4.6 7 6.5s2.2 3 5 3.5 5 1.6 5 3.5-2.2 3-5 3-5-1.1-5-3"/>' },
      { view: 'zakat', cls: 't-purple', label: 'الزكاة', value: zakatKnown ? fmt(zs.remaining) : '—', sub: zakatKnown ? 'فاضل' : 'مفيش بيانات',
        icon: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M4.2 7.5l2.6 1.5M17.2 15l2.6 1.5M4.2 16.5l2.6-1.5M17.2 9l2.6-1.5"/>' },
      { view: 'expenses', cls: 't-pink', label: 'مصاريفي', value: expKnown ? fmt(ex.total) : '—',
        sub: C.monthName(S.monthView.month) + (symsOf(S, S.monthView.year, S.monthView.month) ? ' ' + C.markHtml(symsOf(S, S.monthView.year, S.monthView.month).split(' ')) : ''),
        icon: '<path d="M4 5h13a2 2 0 0 1 2 2v12H6a2 2 0 0 1-2-2V5z"/><path d="M4 17h15"/>' },
      { view: 'sources', cls: 't-blue', label: 'مصادر الدخل', value: String((S.sources || []).length), sub: 'مصدر',
        icon: '<path d="M4 7h16M4 12h16M4 17h10"/><circle cx="19" cy="17" r="2"/>' },
      { view: 'reports', cls: 't-amber', label: 'التقارير', value: repKnown ? fmt(ys.income) : '—', sub: 'السنة ' + S.monthView.year,
        icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
      { view: 'notes', cls: 't-amber', label: 'ملاحظاتي', value: String(((S.notes && S.notes.notes) || []).length), sub: 'ملاحظة',
        icon: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5"/>' },
      { view: 'share', cls: 't-green', label: 'المشاركة وتصدير البيانات', value: '', sub: 'PDF · Word · مشاركة',
        icon: '<path d="M12 16V4"/><path d="M8 8l4-4 4 4"/><path d="M4 14v6h16v-6"/>' },
      { view: 'settings', cls: 't-slate', label: 'الإعدادات', value: '', sub: 'الحساب والتحديث',
        icon: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21"/>' }
    ];
    /* the account and the sync state, in one line, at the very top: what he is
       connected to and whether the last read worked, without opening anything */
    var who = (S.user && S.user.email) ? S.user.email : '';
    var lastSync = '';
    try {
      if (S.refresh && S.refresh.at) lastSync = U.ago(S.refresh.at);
    } catch (e) { }
    var syncOk = !!(S.refresh && S.refresh.ok);
    if (S.localOnly) who = '';
    var syncText = S.localOnly
      ? ('البيانات محفوظة على الجهاز' + (lastSync ? ' · آخر تحديث ' + lastSync : ''))
      : (S.status === 'loading' ? 'بيزامن…'
        : (syncOk ? 'متزامن' + (lastSync ? ' · آخر مرة ' + lastSync : '')
          : (S.errorText ? 'المزامنة مش شغالة — البيانات على الجهاز' : 'متصل')));
    /* The way to Google is a button he presses, in the status row. Nothing on
       this screen opens a system activity by itself. */
    var driveSt = {};
    try { driveSt = (window.Drive && Drive.status) ? (Drive.status() || {}) : {}; } catch (e) { }
    var canConnect = !!(window.MIAndroid && window.MIAndroid.driveConnect) && !driveSt.connected;
    /* one truth per line: linked means the chip is gone and the line says so */
    var driveTxt = driveSt.connected
      ? ('جوجل درايف مربوط' + (driveSt.linkedAt ? ' · ' + U.ago(driveSt.linkedAt) : '') +
        (driveSt.lastAt ? ' · آخر نسخة ' + U.ago(driveSt.lastAt) : ''))
      : 'جوجل درايف مش مربوط';
    var statusBar = '<div class="statusbar ' + (syncOk || S.localOnly ? 'ok' : 'warn') + '">' +
      '<span class="sb-dot"></span>' +
      '<span class="sb-txt">' + esc(who ? ('حساب التطبيق: ' + who) : 'حساب التطبيق مش متصل') + '</span>' +
      '<span class="sb-sep">·</span>' +
      '<span class="sb-sync">' + esc(syncText) + '</span>' +
      '<span class="sb-sep">·</span>' +
      '<span class="sb-sync sb-drive' + (driveSt.connected ? ' on' : '') + '">' + esc(driveTxt) + '</span>' +
      (canConnect
        ? '<button class="sb-connect" data-action="drive-connect" type="button"' +
          (driveSt.busy || driveSt.connecting ? ' disabled' : '') + '>' +
          (driveSt.busy || driveSt.connecting ? 'بستنى جوجل…' : 'اربط حساب جوجل') + '</button>'
        : '') +
      '</div>';
    return '<section class="section fade-up landing">' +
      statusBar +
      '<div class="land-hero">' + sunSvg(58) +
      '<div class="lh-text"><b>نظرة عامة</b><span>كل حاجة في صفحة واحدة — دوس على أي صندوق</span></div></div>' +
      '<div class="land-grid">' +
      tiles.map(function (t) {
        return '<button class="ltile ' + t.cls + '" data-action="nav" data-view="' + t.view + '" type="button">' +
          '<span class="lt-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" ' +
          'stroke-linecap="round" stroke-linejoin="round">' + t.icon + '</svg></span>' +
          '<span class="lt-lbl">' + t.label + '</span>' +
          (t.value ? '<span class="lt-val">' + t.value + '</span>' : '') +
          '<span class="lt-sub">' + t.sub + '</span>' +
          '</button>';
      }).join('') +
      '</div></section>';
  }

  /* ============================================================ month sheet */
  function val(values, key, fallback) {
    if (values && Object.prototype.hasOwnProperty.call(values, key)) return values[key];
    return fallback === null || fallback === undefined ? '' : String(fallback);
  }

  var LINE_LABELS = { 'Eman': 'كشوفات العيادة + التحويلات (إيمان)' };

  /* Every amount on a line is its own box. «+» adds another one for the same
     line, so two operations in one month are two numbers, not one. */
  function amountInput(line, values, source, extra, opts) {
    var vals = values || {};
    var boxes = (line.entries || []).map(function (e, i) {
      var id = line.key + '#' + i;
      var v = Object.prototype.hasOwnProperty.call(vals, id)
        ? vals[id] : (e.amount === null || e.amount === undefined ? '' : String(e.amount));
      return { id: id, value: v };
    });
    /* a line with nothing saved yet still shows one box to type into, and the
       boxes he adds continue from there (never reusing an id) */
    var blanks = (extra || 0) + (boxes.length ? 0 : 1);
    var carriedAmount = (line.carried && line.amount !== null && line.amount !== undefined)
      ? String(line.amount) : null;
    for (var j = 0; j < blanks; j++) {
      var bid = line.key + '#n' + j;
      var bv = Object.prototype.hasOwnProperty.call(vals, bid) ? vals[bid]
        : (j === 0 && carriedAmount !== null ? carriedAmount : '');
      boxes.push({ id: bid, value: bv });
    }
    var carried = !!line.carried;
    var many = boxes.length > 1;
    /* Every amount he adds on the source page carries its own day. The day is kept
       inside the month being entered, so it can never move an amount out of it. */
    var datesHtml = '';
    if (opts && opts.dates) {
      var oy = +opts.year, om = +opts.month;
      var lastDay = new Date(oy, om, 0).getDate();
      var pad2 = function (n) { return ('0' + n).slice(-2); };
      var minD = oy + '-' + pad2(om) + '-01';
      var maxD = oy + '-' + pad2(om) + '-' + pad2(lastDay);
      var todayISO = C.todayISO();
      var dflt = todayISO.slice(0, 7) === oy + '-' + pad2(om) ? todayISO : minD;
      var items = [];
      for (var k = 0; k < blanks; k++) {
        var did = line.key + '#n' + k;
        items.push('<label class="ml-date-item"><span class="tiny muted">تاريخ المبلغ' +
          (blanks > 1 ? ' ' + (k + 1) : '') + '</span>' +
          '<input class="ml-date" type="date" data-date="' + esc(did) + '" value="' + esc(dflt) +
          '" min="' + minD + '" max="' + maxD + '"></label>');
      }
      datesHtml = '<div class="ml-dates" data-min="' + minD + '" data-max="' + maxD + '" data-dflt="' + dflt + '">' + items.join('') + '</div>';
    }
    return '<div class="ml-line' + (many ? ' many' : '') + '">' +
      (line.label
        ? '<span class="ml-lbl">' + esc(line.label) + '</span>'
        : '<span class="ml-lbl' + (source && LINE_LABELS[source.name] ? '' : ' muted') + '">' +
          esc((source && LINE_LABELS[source.name]) || 'المبلغ') + '</span>') +
      '<div class="ml-boxes" data-wrap="' + esc(line.key) + '">' +
      boxes.map(function (bx) {
        var filled = String(bx.value).trim() !== '';
        return '<input class="ml-amt ' + (filled ? 'has' : '') + (carried ? ' carried' : '') + '" type="text" inputmode="decimal" dir="ltr"' +
          (carried ? ' title="من الشهر اللي فات"' : '') +
          ' data-box="' + esc(bx.id) + '" data-line="' + esc(line.key) + '" value="' + esc(bx.value) +
          '" placeholder="—" aria-label="' + esc(line.label || 'المبلغ') + '">';
      }).join('') +
      '<button class="ml-addbox" type="button" data-action="add-box" data-key="' + esc(line.key) + '" aria-label="ضيف مبلغ">+</button>' +
      '</div></div>' + datesHtml;
  }

  /* The button tells the truth: a source is pinned only when a pinned amount is
     actually stored for it. The old server flag alone never shows as pinned,
     because a flag with no amounts behind it was what made numbers repeat. */
  function isPinned(b, S) {
    var id = String(b.source.id);
    var tpl = S.pins && S.pins[id];
    return !!(tpl && Object.keys(tpl).length);
  }

  function pinButtons(b, S) {
    var on = isPinned(b, S);
    return '<span class="ml-pin-wrap">' +
      '<button type="button" class="ml-pin' + (on ? ' on' : '') + '" data-action="toggle-pin" data-source="' +
      esc(b.source.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6z"/><path d="M12 15v5"/></svg>' +
      (on ? 'مثبّت' : 'تثبيت') + '</button>' +
      (on ? '<button type="button" class="ml-pin-edit" data-action="pin-capture" data-source="' + esc(b.source.id) +
        '">تحديث المثبّت</button>' : '') +
      '</span>';
  }

  function monthSheet(S) {
    var sheet = C.applyPins(C.buildSheet(S.sources, S.entries, S.sheetYear, S.sheetMonth), V.pinTemplates(S, S.sheetYear, S.sheetMonth));
    var values = S.sheetValues || {};
    var years = C.yearOptions(S.entries, S.sheetYear);

    var carriedCount = sheet.blocks.reduce(function (n, b) {
      return n + b.lines.filter(function (l) { return l.carried; }).length;
    }, 0);
    var pinnedCount = Object.keys(S.pins || {}).length;
    var carryNote = carriedCount
      ? '<div class="ml-carry-note">' + carriedCount + ' خانة جاية من مصدر مثبّت. عدّلها لو اتغيرت، ولو سبتها زي ما هي هتتحفظ بنفس الرقم.</div>'
      : (pinnedCount ? '<div class="ml-carry-note quiet">فيه ' + pinnedCount + ' مصدر مثبّت، والشهر ده فيه أرقام محفوظة بالفعل فمفيش حاجة اتنسخت فوقيها.</div>' : '');
    var blocks = sheet.blocks.map(function (b) {
      if (b.split) {
        return '<div class="ml-blk">' +
          '<div class="ml-head"><span class="ml-num">' + b.number + '.</span>' +
          '<span class="ml-name">' + esc(C.displayName(b.source.name)) + '</span>' + pinButtons(b, S) + '</div>' +
          '<div class="ml-sub">' + esc(DESCRIPTORS[b.source.name] || '') + '</div>' +
          '<div class="ml-table">' +
          b.lines.map(function (l) { return amountInput(l, values, b.source, (S.extraBoxes || {})[l.key] || 0); }).join('') +
          '<div class="ml-total-row"><span>Total ' + esc(C.displayName(b.source.name)) + '</span>' +
          '<b class="ml-sum' + (b.total ? '' : ' empty') + '" data-sum-for="' + esc(b.source.id) + '">' + (b.total ? fmt(b.total) : '—') + '</b></div>' +
          '</div></div>';
      }
      var line = b.lines[0];
      return '<div class="ml-blk">' +
        '<div class="ml-head"><span class="ml-num">' + b.number + '.</span>' +
        '<span class="ml-name">' + esc(C.displayName(b.source.name)) + '</span>' + pinButtons(b, S) + '</div>' +
        (DESCRIPTORS[b.source.name] ? '<div class="ml-sub">' + esc(DESCRIPTORS[b.source.name]) + '</div>' : '') +
        amountInput(line, values, b.source) +
        '</div>';
    }).join('');

    var plan = C.sheetPlan(sheet, values);
    return '<section class="section">' +
      '<div class="row between" style="margin-bottom:10px">' +
      '<h1>كشف الشهر</h1><span class="ml-egp">EGP</span></div>' +
      '<div class="row" style="gap:8px;margin-bottom:12px">' +
      '<select data-input="sheet-month" style="flex:1">' +
      C.MONTHS_AR.map(function (n, i) {
        return '<option value="' + (i + 1) + '"' + ((i + 1) === S.sheetMonth ? ' selected' : '') + '>' + n + '</option>';
      }).join('') + '</select>' +
      '<select data-input="sheet-year" style="flex:1">' +
      years.map(function (y) {
        return '<option value="' + y + '"' + (y === S.sheetYear ? ' selected' : '') + '>' + y + '</option>';
      }).join('') + '</select></div>' +
      carryNote + '<div class="ml-card">' + blocks + '</div>' +
      (sheet.extras.length ?
        '<div class="ml-card" style="margin-top:10px">' +
        '<div class="row between" style="align-items:center">' +
        '<span class="small muted">سجلات تانية في ' + C.monthName(S.sheetMonth) + ' (' + sheet.extras.length + ') — مش على السطور، ومش هتتغير من هنا</span>' +
        '<b class="amount" data-extras-total>' + fmt(sheet.extrasTotal || 0) + '</b></div></div>' : '') +
      '<div class="ml-subtotal">' +
      '<div class="ml-sub-lbl">إجمالي الشهر</div>' +
      '<div class="ml-sub-amt" id="sheetSubtotal"><span>' + fmt(round2Sum(plan.total, sheet.extrasTotal || 0)) + '</span><small>ج.م</small></div>' +
      '<div class="ml-sub-note">بيجمع اللي كتبته في الكشف ده مع السجلات التانية اللي فوق — عشان الرقم يطابق اللي على الشاشة.</div>' +
      '</div>' +
      '<button class="btn primary block" data-action="save-sheet" type="button">حفظ الشهر</button>' +
      '<button class="btn ghost block" data-action="nav" data-view="dash" type="button" style="margin-top:8px">رجوع</button>' +
      '</section>';
  }

  /* two numbers added the way money is added, without binary noise */
  function round2Sum(a, b) {
    return Math.round(((a || 0) + (b || 0)) * 100) / 100;
  }

  function refreshSheetTotals(S) {
    var sheet = C.applyPins(C.buildSheet(S.sources, S.entries, S.sheetYear, S.sheetMonth), V.pinTemplates(S, S.sheetYear, S.sheetMonth));
    var plan = C.sheetPlanBoxes(sheet, S.sheetBoxes || {}, S.extraBoxes || {});
    var el = document.getElementById('sheetSubtotal');
    if (el) el.innerHTML = '<span>' + fmt(round2Sum(plan.total, sheet.extrasTotal || 0)) + '</span><small>ج.م</small>';
    var perLine = {};
    (sheet.blocks || []).forEach(function (b) {
      b.lines.forEach(function (l) {
        var sum = 0;
        (l.entries || []).forEach(function (e, i) {
          var id = l.key + '#' + i;
          var v = Object.prototype.hasOwnProperty.call(S.sheetBoxes || {}, id)
            ? S.sheetBoxes[id] : (e.amount === null || e.amount === undefined ? '' : String(e.amount));
          sum += String(v).trim() === '' ? 0 : (C.parseAmount(v) || 0);
        });
        var blanks = ((S.extraBoxes || {})[l.key] || 0) + ((l.entries || []).length ? 0 : 1);
        for (var j = 0; j < blanks; j++) {
          var bid = l.key + '#n' + j;
          var rv = (S.sheetBoxes || {})[bid];
          if (rv === undefined && j === 0 && l.carried && l.amount !== null && l.amount !== undefined) {
            sum += l.amount;
            continue;
          }
          sum += (rv === undefined || String(rv).trim() === '') ? 0 : (C.parseAmount(rv) || 0);
        }
        perLine[l.key] = C.round2(sum);
      });
      var node = document.querySelector('[data-sum-for="' + b.source.id + '"]');
      if (node) {
        var t = b.lines.reduce(function (x, l) { return x + (perLine[l.key] || 0); }, 0);
        node.textContent = t ? fmt(C.round2(t)) : '—';
        node.className = 'ml-sum' + (t ? '' : ' empty');
      }
      var share = document.querySelector('[data-share-for="' + b.source.id + '"]');
      if (share) {
        var tot = b.lines.reduce(function (x, l) { return x + (perLine[l.key] || 0); }, 0);
        share.textContent = (tot && plan.total)
          ? Math.round((tot / plan.total) * 100) + '٪ من دخل ' + C.monthName(S.sheetMonth) : '';
      }
    });
    var grand = document.getElementById('srcGrand');
    if (grand) grand.textContent = (plan.total ? fmt(plan.total) : '—') + ' ج.م';
    return plan;
  }

  /* ============================================================ import */
  function importView(S) {
    var p = S.importPreview;
    var html = '<section class="section fade-up">' +
      '<div class="card">' +
      '<div class="section-title"><span>استيراد بيانات قديمة</span></div>' +
      '<div class="notice">الصق الكلام اللي جالك في الشات، أو اختار الملف من الموبايل. مش هيتحفظ حاجة قبل ما تشوف كل شهر ومصادره وتوافق.</div>' +
      '<div class="field"><label>الملف</label>' +
      '<input id="importFile" type="file" accept=".txt,.csv,text/plain" dir="ltr"></div>' +
      '<div class="field"><label>أو الصق هنا</label>' +
      '<textarea id="importText" rows="7" dir="ltr" style="font-family:ui-monospace,monospace;font-size:12px" placeholder="2024-01 | Rent | 3800 | Dar Misr">' +
      esc(S.importText || '') + '</textarea></div>' +
      '<button class="btn primary block" data-action="import-review" type="button">راجع البيانات</button>' +
      '</div>';

    if (p) {
      html += '<div class="card" style="margin-top:12px">' +
        '<div class="section-title"><span>اللي هيتحفظ</span><span class="small muted">' + p.rows.length + ' صف</span></div>' +
        '<div class="kv"><span>عدد الشهور</span><span>' + p.months.length + '</span></div>' +
        '<div class="kv"><span>الإجمالي</span><span>' + fmt(p.total) + ' ج.م</span></div>' +
        (p.errors.length ? '<div class="notice bad" style="margin-top:10px">فيه ' + p.errors.length + ' سطر مش مفهوم، ومش هيتحفظ منهم حاجة. صلّحهم وبعدين راجع تاني:' +
          '<ul style="margin:8px 0 0;padding-inline-start:18px">' +
          p.errors.slice(0, 8).map(function (e) {
            return '<li>سطر ' + e.line + ': ' + esc(e.msg) + '</li>';
          }).join('') + '</ul></div>' : '') +
        '</div>';

      html += '<div class="card" style="margin-top:12px">' +
        '<div class="section-title"><span>شهر بشهر</span></div>' +
        p.months.map(function (m) {
          var y = m.ym.slice(0, 4), mo = +m.ym.slice(5);
          return '<div class="ml-line" style="justify-content:space-between">' +
            '<span class="ml-lbl">' + C.monthName(mo) + ' ' + y + '</span>' +
            '<b style="font-variant-numeric:tabular-nums">' + fmt(m.total) + '</b>' +
            '</div>';
        }).join('') +
        (p.errors.length ? '' :
          '<button class="btn primary block" data-action="import-save" type="button" style="margin-top:14px">احفظ الكل</button>') +
        '<button class="btn ghost block" data-action="import-clear" type="button" style="margin-top:8px">امسح</button>' +
        '</div>';
    }
    return html;
  }

  /* ============================================================ my expenses */
  function expensesView(S) {
    var st = S.expItems || { ready: true, items: [] };
    if (st.ready === false) {
      return '<section class="section fade-up"><div class="card">' +
        '<div class="section-title"><span>مصاريفي</span></div>' +
        '<div class="empty">' + sunSvg(56) + '<h3>لسه محتاج تشغيل الكود</h3>' +
        '<p>المصاريف محتاجة جدول واحد في قاعدة البيانات. شغّل بلوك <b>expenses.sql</b> مرة واحدة من SQL Editor.</p></div>' +
        '<button class="btn ghost block" data-action="expenses-retry" type="button">جرّب تاني</button>' +
        '</div></section>';
    }
    var year = S.expYear || new Date().getFullYear();
    var month = S.expMonth || new Date().getMonth() + 1;
    var board = C.expenseBoard(st.items, year, month);
    var years = C.yearOptions(S.entries, year);

    /* income side, read only */
    var monthIncome = C.monthSummary(S.entries, S.expenses, year, month);
    var yearIncome = C.yearSummary(S.entries, S.expenses, year);
    /* amounts whose source was deleted: they still sit in the year total, so the
       screen has to show them by name and let him clear them */
    var orphans = (S.entries || []).filter(function (e) {
      return !(S.sources || []).some(function (s) { return String(s.id) === String(e.source_id); });
    });
    var orphanTotal = C.round2(orphans.reduce(function (a, e) { return a + C.num(e.amount); }, 0));
    var yearExpenses = 0;
    st.items.forEach(function (r) { if (+r.year === year) yearExpenses += (C.parseAmount(r.amount) || 0); });
    var monthHasFigures = (board.lines || []).some(function (l) { return l.amount !== null && l.amount !== undefined; });
    var yearHasFigures = st.items.some(function (r) { return +r.year === year && (C.parseAmount(r.amount) || 0) > 0; });
    var savedMonth = (monthIncome.income === null || !monthHasFigures) ? null : C.round2(monthIncome.income - board.total);
    var savedYear = (yearIncome.income === null || !yearHasFigures) ? null : C.round2(yearIncome.income - C.round2(yearExpenses));

    var line = function (l) {
      var carried = l.carried ? ' carried' : '';
      var canPin = l.editableLabel || l.fixed;
      return '<div class="ex-row' + (l.pinned ? ' pinned' : '') + (carried ? ' is-carried' : '') + '">' +
        (l.editableLabel
          ? '<input class="ex-name" data-slot="' + esc(l.slot) + '" type="text" placeholder="اسم المصروف" value="' + esc(l.label) + '">'
          : '<span class="ex-name fixed">' + esc(l.label) + '</span>') +
        '<input class="ex-amt' + carried + '" data-slot="' + esc(l.slot) + '" type="text" inputmode="decimal" dir="ltr" placeholder="" value="' +
        (l.amount === null || l.amount === undefined || !l.amount ? '' : String(l.amount)) + '">' +
        (l.editableLabel
          ? '<button class="ex-pin" data-action="exp-promote" data-slot="' + esc(l.slot) + '" type="button" aria-label="نقله للأساسيين">أساسي</button>'
          : (canPin
            ? '<button class="ex-pin' + (l.pinned ? ' on' : '') + '" data-action="exp-pin" data-slot="' + esc(l.slot) +
              '" type="button" aria-pressed="' + (l.pinned ? 'true' : 'false') + '" aria-label="تثبيت المبلغ">' +
              (l.pinned ? 'مثبّت' : 'تثبيت') + '</button>'
            : '')) +
        (l.fixed
          ? '<button class="ex-del" data-action="exp-remove" data-slot="' + esc(l.slot) + '" data-label="' + esc(l.label || '') +
            '" type="button" aria-label="شيل البند من الأساسيين">✕</button>'
          : '') +
        '</div>';
    };

    var fixed = board.lines.filter(function (l) { return l.fixed || l.pinned; });
    var free = board.lines.filter(function (l) { return l.free; });

    return '<section class="section fade-up">' +
      printBar('مصاريفي', C.monthName(month) + ' ' + year) +
      '<div class="row" style="gap:8px;margin-bottom:12px">' +
      '<select data-input="exp-month" style="flex:1">' +
      C.MONTHS_AR.map(function (n, i) {
        return '<option value="' + (i + 1) + '"' + ((i + 1) === month ? ' selected' : '') + '>' + n + '</option>';
      }).join('') + '</select>' +
      '<select data-input="exp-year" style="flex:1">' +
      years.map(function (y) { return '<option value="' + y + '"' + (y === year ? ' selected' : '') + '>' + y + '</option>'; }).join('') +
      '</select></div>' +

      '<div class="hero-total">' +
      '<div class="ht-head"><span class="ht-ico">' + coinsIcon() + '</span>اللي حوشته في ' + C.monthName(month) +
      (symsOf(S, year, month) ? ' <span class="mrow-sym">' + C.markHtml(symsOf(S, year, month).split(' ')) + '</span>' : '') + '</div>' +
      '<div class="ht-amt" id="exSavedBig">' + (savedMonth === null ? '<span class="muted" style="font-size:20px">—</span>' : fmt(savedMonth)) + '</div>' +
      '<div class="ht-cur">ج.م</div>' +
      '<div class="ht-stats" style="grid-template-columns:repeat(2,1fr)">' +
      '<div><span>إجمالي المصاريف</span><b id="exTotal">' + (board.basic.has || board.other.has ? fmt(board.total) : '—') + '</b></div>' +
      '<div><span>دخل الشهر</span><b>' + (monthIncome.income === null ? '—' : fmt(monthIncome.income)) + '</b></div>' +
      '</div></div>' +

      '<div class="card" style="margin-top:12px">' +
      '<div class="section-title"><span>المصاريف الأساسية</span></div>' +
      fixed.map(line).join('') +
      '<div class="ex-sums">' +
      '<div class="ex-sum"><span>إجمالي المصاريف الأساسية</span>' +
      (board.basic.has
        ? '<b id="exBasicTotal">' + fmt(board.basic.total) + ' <span class="cur">ج.م</span></b>'
        : '<b id="exBasicTotal" class="empty">لا توجد بيانات</b>') +
      '</div>' +
      '<div class="ex-sum"><span>إجمالي المصاريف الأخرى</span>' +
      (board.other.has
        ? '<b id="exOtherTotal">' + fmt(board.other.total) + ' <span class="cur">ج.م</span></b>'
        : '<b id="exOtherTotal" class="empty">لا توجد بيانات</b>') +
      '</div>' +
      '</div>' +
      '</div>' +

      '<div class="card" style="margin-top:12px">' +
      '<div class="section-title"><span>مصاريف أخرى</span><span class="small muted">أساسي = ينقله لقايمة الأساسيين</span></div>' +
      free.map(line).join('') +
      '</div>' +

      '<div class="card" style="margin-top:12px">' +
      '<div class="section-title"><span>' + C.monthName(month) + ' ' + year +
      (symsOf(S, year, month) ? ' <span class="mrow-sym">' + C.markHtml(symsOf(S, year, month).split(' ')) + '</span>' : '') + '</span></div>' +
      '<div class="kv"><span>دخل الشهر</span><span>' + (monthIncome.income === null ? 'لا توجد بيانات' : fmt(monthIncome.income) + ' ج.م') + '</span></div>' +
      '<div class="kv"><span>مصاريف أساسية</span><span>' + (board.basic.has ? fmt(board.basic.total) + ' ج.م' : 'لا توجد بيانات') + '</span></div>' +
      '<div class="kv"><span>مصاريف أخرى</span><span>' + (board.other.has ? fmt(board.other.total) + ' ج.م' : 'لا توجد بيانات') + '</span></div>' +
      '<div class="kv"><span>إجمالي مصاريف الشهر</span><span>' + (monthHasFigures ? fmt(C.round2(board.total)) + ' ج.م' : 'لا توجد بيانات') + '</span></div>' +
      '<div class="divider"></div>' +
      '<div class="section-title"><span>السنة ' + year + '</span></div>' +
      '<button class="kv tap" type="button" data-action="year-drill" data-kind="income">' +
      '<span>دخل السنة</span><span>' + (yearIncome.income === null ? 'لا توجد بيانات' : fmt(yearIncome.income) + ' ج.م') +
      ' <i class="kv-arrow">‹</i></span></button>' +
      '<button class="kv tap" type="button" data-action="year-drill" data-kind="expenses">' +
      '<span>مصاريف السنة</span><span>' + (yearHasFigures ? fmt(C.round2(yearExpenses)) + ' ج.م' : 'لا توجد بيانات') +
      ' <i class="kv-arrow">‹</i></span></button>' +
      '<div class="kv total"><span>اللي حوشته في السنة</span><span>' + (savedYear === null ? 'لا توجد بيانات' : fmt(savedYear) + ' ج.م') + '</span></div>' +
      (orphans.length
        ? '<button class="kv tap orphan" type="button" data-action="year-drill" data-kind="orphans">' +
          '<span>مبالغ على مصادر اتمسحت</span><span>' + orphans.length + ' مبلغ · ' + fmt(orphanTotal) + ' ج.م' +
          ' <i class="kv-arrow">‹</i></span></button>'
        : '') +
      '</div></section>';
  }

  /* ============================================================ zakat */
  function zakatView(S) {
    var z = S.zakat || { ready: true, years: [], payments: [] };
    if (z.ready === false) {
      return '<section class="section fade-up"><div class="card">' +
        '<div class="section-title"><span>الزكاة</span></div>' +
        '<div class="empty">' + sunSvg(56) + '<h3>لسه محتاج تشغيل الكود</h3>' +
        '<p>الزكاة محتاجة جدولين في قاعدة البيانات. شغّل بلوك <b>zakat.sql</b> مرة واحدة من SQL Editor، وبعدها التاب دي هتشتغل.</p></div>' +
        '<button class="btn ghost block" data-action="zakat-retry" type="button">جرّب تاني</button>' +
        '</div></section>';
    }
    /* the year must be a plain number here: z.years rows are objects, and printing
       one of them put «[object Object]» on the screen wherever the year shows */
    var year = +S.zakatYear || C.zakatYears(z.years, z.payments, z.entries)[0] || new Date().getFullYear();
    var sum = C.zakatSummary(z.years, z.payments, year,
      z.entriesReady === false ? null : (z.entries || []));
    /* a payment goes to the oldest debt first: the remainder of last year until it
       is cleared, then this year. Nothing is allocated twice. */
    var paidCarry = Math.min(sum.paid, sum.carryIn || 0);
    var paidDue = Math.max(0, sum.paid - paidCarry);
    var alloc = {
      leftCarry: C.round2(Math.max(0, (sum.carryIn || 0) - paidCarry)),
      leftDue: C.round2(Math.max(0, (sum.due || 0) - paidDue))
    };
    var hasPrev = sum.carryIn > 0;
    var zkAfter = {};
    /* no data is not zero: until he enters a base, a rate or a payment, every
       figure on this screen is a dash, not a row of zeros. */
    var anyData = !!(sum.base || sum.rate || sum.paid || sum.carryIn);
    var money = function (v) { return anyData ? (fmt(v) + ' ج.م') : '—'; };

    return '<section class="section fade-up">' +
      printBar('الزكاة', String(year)) +
      '<div class="yr-pill">' +
      '<button class="yp-btn" data-action="zakat-year" data-dir="-1" type="button" aria-label="السنة السابقة">' + chev('<path d="M9 6l6 6-6 6"/>') + '</button>' +
      '<span class="yr-lbl">' + calIcon() + '<b>' + year + '</b></span>' +
      '<button class="yp-btn" data-action="zakat-year" data-dir="1" type="button" aria-label="السنة التالية">' + chev('<path d="M15 6l-6 6 6 6"/>') + '</button>' +
      '</div>' +

      '<div class="card">' +
      '<div class="field"><label>المبلغ الذي تُحسب عليه الزكاة لهذا العام</label>' +
      '<input class="amount-input" id="zkBase" type="text" inputmode="decimal" dir="ltr" placeholder="" value="' +
      (sum.base ? String(sum.base) : '') + '"></div>' +
      '<div class="field"><label>النسبة ٪</label>' +
      '<input class="amount-input" id="zkRate" type="text" inputmode="decimal" dir="ltr" placeholder="٪" value="' +
      (sum.rate ? String(sum.rate) : '') + '"></div>' +
      '</div>' +

      '<div class="hero-total" style="margin-top:12px">' +
      '<div class="ht-head"><span class="ht-ico">' + coinsIcon() + '</span>فاضل زكاة ' + year + '</div>' +
      '<div class="ht-amt" id="zkLeft">' + (anyData ? fmt(sum.remaining) : '—') + '</div>' +
      '<div class="ht-cur">ج.م</div>' +
      /* every figure says what it is: this year's zakat, the remainder carried
         from last year, the total asked, what he paid, and what is left */
      '<div class="zk-lines">' +
      '<div class="zk-line"><span>زكاة هذه السنة ' + year + '</span><b id="zkDue">' + money(sum.due) + '</b></div>' +
      (sum.carryIn > 0
        ? '<div class="zk-line"><span>باقي من ' + (sum.carryFrom || (year - 1)) + '</span><b>' + money(sum.carryIn) + '</b></div>'
        : '') +
      /* the oldest debt is paid first, so each year shows what is still on it */
      '<div class="zk-left-years">' +
      (sum.carryIn > 0
        ? '<div class="zk-line small"><span>فاضل من ' + (sum.carryFrom || (year - 1)) + '</span><b id="zkLeftCarry">' + money(alloc.leftCarry) + '</b></div>'
        : '') +
      '<div class="zk-line small"><span>فاضل من ' + year + '</span><b id="zkLeftDue">' + money(alloc.leftDue) + '</b></div>' +
      '</div>' +
      '<div class="zk-line total"><span>الإجمالي المطلوب</span><b id="zkTotal2">' + money(sum.total) + '</b></div>' +
      '<div class="zk-line"><span>اتدفع</span><b id="zkPaid">' + money(sum.paid) + '</b></div>' +
      '</div>' +
      '<div class="ht-sub zk-owed" id="zkLeftLine">' +
      (sum.paid > 0
        ? ('دفعت ' + fmt(sum.paid) + ' من ' + fmt(sum.total) + ' — فاضل ' + fmt(sum.remaining))
        : 'لسه مفيش دفعات متسجلة') + '</div>' +
      '</div>' +

      (z.entriesReady === false ? '<div class="notice" style="margin-top:12px">الدفعات بالتفصيل (أكتر من دفعة في الشهر) محتاجة كود صغير في قاعدة البيانات: شغّل <b>zakat-entries.sql</b> مرة واحدة، وبعدها هتظهر هنا.</div>' : '') +
      '<div class="card" style="margin-top:12px">' +
      '<div class="section-title"><span>تفصيل زكاة ' + year + '</span><span class="zk-ok" id="zkYearOk"></span></div>' +
      '<button class="btn primary block" data-action="zk-save" type="button" style="margin-bottom:10px">حفظ الزكاة</button>' +
      '<div class="kv"><span>زكاة السنة دي</span><span>' + money(sum.due) + '</span></div>' +
      '<div class="kv"><span>الباقي من زكاة السنة اللي فاتت</span>' +
      '<span class="zk-carry-wrap"><input class="zk-carry" id="zkCarry" type="text" inputmode="decimal" dir="ltr" ' +
      'value="' + (sum.carryIn ? String(sum.carryIn) : '') + '" placeholder="0"></span></div>' +
      '<div class="kv total"><span>إجمالي اللي عليك السنة دي</span><span id="zkTotal">' + money(sum.total) + '</span></div>' +
      (sum.carryEdited ? '<div class="tiny muted" style="margin-top:6px">الرقم اللي كتبته إنت هو المستخدم. سيب الخانة فاضية عشان يرجع يحسبها لوحده من سنة ' +
        (sum.carryFrom || (year - 1)) + '.</div>' : '') +
      '</div>' +
      '<div class="card" style="margin-top:12px">' +
      '<div class="section-title"><span>الدفعات شهر بشهر</span></div>' +
      (function () {
        /* running total: every payment shows what was still owed right after it */
        var running = C.round2(sum.total);
        var after = {};
        sum.months.slice().sort(function (a, b) { return a.month - b.month; }).forEach(function (m) {
          (m.lines || []).forEach(function (l) {
            running = C.round2(running - (C.num(l.amount) || 0));
            after[String(l.id)] = running;
          });
        });
        zkAfter = after;
        return '';
      })() +
      sum.months.map(function (m) {
        return '<div class="zk-month">' +
          '<div class="zk-mhead"><span class="zk-m">' + C.monthName(m.month) + '</span>' +
          '<span class="zk-msub" data-sub="' + m.month + '">' + (m.subtotal ? money(m.subtotal) : '—') + '</span></div>' +
          (m.lines || []).map(function (l) {
            /* the name and the «عبارة عن» each get a full line of their own: a
               box as wide as a number is a box that hides what he typed */
            return '<div class="zk-row">' +
              '<input class="zk-payee" data-id="' + esc(l.id) + '" type="text" placeholder="لمين دفعت" value="' + esc(l.payee) + '">' +
              '<input class="zk-what" data-id="' + esc(l.id) + '" type="text" placeholder="عبارة عن إيه" value="' + esc(l.what || '') + '">' +
              '<div class="zk-line">' +
              '<input class="zk-amt" data-id="' + esc(l.id) + '" type="text" inputmode="decimal" dir="ltr" placeholder="المبلغ" value="' +
              (l.amount ? String(l.amount) : '') + '">' +
              '<button class="zk-del" data-action="zk-del" data-id="' + esc(l.id) + '" type="button" aria-label="امسح الدفعة">✕</button>' +
              '<span class="zk-ok" data-ok="' + esc(l.id) + '"></span>' +
              '</div>' +
              (zkAfter[String(l.id)] !== undefined
                ? '<div class="zk-rem" data-rem="' + esc(l.id) + '">الباقي بعد الدفعة دي: ' + fmt(zkAfter[String(l.id)]) + ' ج.م</div>'
                : '') +
              '</div>';
          }).join('') +
          '<button class="btn ghost small block zk-addbtn" data-action="zk-add" data-month="' + m.month + '" type="button">+ ضيف دفعة</button>' +
          '</div>';
      }).join('') +
      '</div></section>';
  }

  /* Which sources repeat, and with which numbers: the local copy when there is one,
     otherwise the most recent month that has figures for that source. */
  function pinTemplates(S, year, month) {
    var out = {};
    (S.sources || []).forEach(function (s) {
      var id = String(s.id);
      if (!isPinned({ source: s }, S)) return;
      var tpl = S.pins && S.pins[id];
      if (tpl && Object.keys(tpl).length) out[id] = tpl;
    });
    return out;
  }

  V.home = home;
  V.srcIcon = srcIcon;
  V.landing = landingView;
  V.notes = notesView;
  V.printBar = printBar;
  V.pinTemplates = pinTemplates;
  V.symsOf = symsOf;
  V.zakatView = zakatView;
  V.expensesView = expensesView;
  V.importView = importView;
  V.monthDetails = monthDetails;
  V.reports = reports;
  /* ==================================================== مشاركة البيانات */
  function shareData(S) {
    return '<section class="section fade-up">' +
      '<h1 style="margin-bottom:12px">المشاركة وتصدير البيانات</h1>' +
      '<div class="card">' +
      '<div class="notice">التقرير بيتبني من بياناتك على الموبايل — من غير إنترنت ومن غير حساب.</div>' +
      '<button class="btn primary block" data-action="export-pdf" type="button" style="margin-top:12px">تصدير PDF</button>' +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.7">ملف PDF بالعربي فيه الدخل والمصادر والسجلات والمصاريف والزكاة والملاحظات، في التنزيلات باسم فيه التاريخ.</div>' +
      '<button class="btn block ghost" data-action="export-word" type="button" style="margin-top:10px">تصدير Word</button>' +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.7">ملف .doc بيفتح في Word وGoogle Docs، بنفس المحتوى والاتجاه.</div>' +
      '<button class="btn block ghost" data-action="share-report" type="button" style="margin-top:10px">مشاركة</button>' +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.7">بتفتح مشاركة أندرويد — اختار Google Keep أو أي تطبيق تاني، والملف بيتبعت معاه.</div>' +
      '</div></section>';
  }

  V.shareData = shareData;

  /* ============================================== the five-tab bar
     The bar he drew: home, expenses, income, reports, and one sheet for the rest.
     It is navigation only; nothing here writes or reads his data. */
  function tabbar(S) {
    var v = S.view || 'landing';
    var items = [
      { view: 'landing', label: 'الرئيسية', icon: '<path d="M3 11 12 4l9 7"/><path d="M6 10v10h12V10"/>' },
      { view: 'expenses', label: 'المصروفات', icon: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/><circle cx="17" cy="14.5" r="1.2"/>' },
      { view: 'sources', label: 'الدخل', icon: '<ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/><path d="M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>' },
      { view: 'reports', label: 'التقارير', icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
      { view: 'more', label: 'المزيد', icon: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>' }
    ];
    var aliases = { home: 'landing', dash: 'landing', month: 'landing', source: 'sources', sheet: 'sources',
      months: 'sources', notes: 'more', zakat: 'more', share: 'more', settings: 'more', export: 'more',
      import: 'more', entry: 'landing', drive: 'more' };
    var current = aliases[v] || v;
    return '<nav class="tabbar" aria-label="تنقل">' + items.map(function (it) {
      var on = it.view === current;
      return '<button class="tb-item' + (on ? ' on' : '') + '" type="button" ' +
        (it.view === 'more' ? 'data-action="more-menu"' : 'data-action="nav" data-view="' + it.view + '"') +
        ' aria-current="' + (on ? 'page' : 'false') + '">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" ' +
        'stroke-linejoin="round">' + it.icon + '</svg>' +
        '<span>' + it.label + '</span></button>';
    }).join('') + '</nav>';
  }
  V.tabbar = tabbar;

  V.monthSheet = monthSheet;
  V.amountInput = amountInput;
  V.refreshSheetTotals = refreshSheetTotals;
  V.sunSvg = sunSvg;
})(typeof window !== 'undefined' ? window : globalThis);
