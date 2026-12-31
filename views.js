/* My Income — views: setup, auth, dashboard, chart, months log, month detail. */
(function (root) {
  'use strict';

  var C = root.Core, U = root.UI;
  var esc = U.esc, fmt = U.fmt, money = U.money;

  var MONTH_SHORT = ['ينا', 'فبر', 'مار', 'أبر', 'ماي', 'يون', 'يول', 'أغس', 'سبت', 'أكت', 'نوف', 'ديس'];

  /* ============================ setup ============================ */
  function setup() {
    return '' +
      '<div class="auth">' +
      '<div class="auth-logo">' + sun(76) +
      '<h1>My Income</h1>' +
      '<p>التطبيق لسه مش مربوط بمشروع Supabase بتاعه.</p></div>' +
      '<div class="card">' +
      '<h3>محتاج حاجتين بس</h3>' +
      '<p class="small muted" style="margin:8px 0 0">رابط المشروع، ومفتاح publishable (anon). المفتاح ده مفتاح عام للواجهة — مش مفتاح خدمة، ومش باسورد.</p>' +
      '<div class="notice" style="margin-top:12px">المكان: ملف <b>config.js</b> جوه التطبيق — <code>SUPABASE_URL</code> و <code>SUPABASE_ANON_KEY</code>.</div>' +
      '</div></div>';
  }

  /* ============================ auth ============================ */
  function auth(S) {
    var signup = S.authMode === 'up';
    return '' +
      '<div class="auth">' +
      '<div class="auth-logo">' + sun(76) +
      '<h1>My Income</h1>' +
      '<p>دخلك الشهري والسنوي في مكان واحد — بالجنيه المصري.</p></div>' +
      '<div class="seg">' +
      '<button type="button" data-action="auth-mode" data-mode="in" class="' + (signup ? '' : 'on') + '">دخول</button>' +
      '<button type="button" data-action="auth-mode" data-mode="up" class="' + (signup ? 'on' : '') + '">إنشاء حساب</button>' +
      '</div>' +
      '<form class="form" data-form="auth" novalidate>' +
      '<div class="field">' +
      '<label for="email">الإيميل</label>' +
      '<input id="email" name="email" type="email" inputmode="email" autocomplete="username" dir="ltr" placeholder="name@example.com" value="' + esc(S.authEmail || '') + '" required>' +
      '</div>' +
      '<div class="field">' +
      '<label for="password">الباسورد</label>' +
      '<div class="pass-wrap">' +
      '<input id="password" name="password" type="password" autocomplete="' + (signup ? 'new-password' : 'current-password') + '" dir="ltr" placeholder="••••••" required>' +
      '<button class="pass-eye" type="button" data-action="toggle-pass" aria-label="إظهار الباسورد" aria-pressed="false">' + eye(false) + '</button>' +
      '</div>' +
      (signup ? '<span class="hint">6 حروف أو أرقام على الأقل.</span>' : '') +
      '</div>' +
      (S.authError ? '<div class="notice warn">' + esc(S.authError) + '</div>' : '') +
      '<button class="btn ghost block" type="button" data-action="skip-auth" style="margin-top:8px">استخدم التطبيق من غير حساب</button>' +
      '<div class="tiny muted center" style="margin-top:6px;line-height:1.7">بياناتك بتتخزن على الموبايل وتفضل زي ما هي. الحساب للمزامنة بس.</div>' +
      '<button class="btn primary block" type="submit" ' + (S.authBusy ? 'disabled' : '') + '>' +
      (S.authBusy ? 'لحظة…' : (signup ? 'إنشاء الحساب' : 'دخول')) + '</button>' +
      (signup ? '' : '<button class="btn ghost block" type="button" data-action="forgot">نسيت الباسورد؟</button>') +
      '</form>' +
      '<p class="small muted center" style="margin-top:16px;line-height:1.7">' +
      'حسابك خاص بيك لوحدك. البيانات بتتخزن على السيرفر وبتظهر لك على أي جهاز تدخل منه.' +
      '</p>' +
      '</div>';
  }

  /* ============================ the eye ============================ */
  /* It sits inside the password field: tap to see what was typed, tap again to
     hide it. The same icon is drawn slashed while the password is showing. */
  function eye(shown) {
    var open = '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3.2"/>';
    var slash = '<path d="M3 3l18 18"/>';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + open + (shown ? slash : '') + '</svg>';
  }

  /* ============================ sun mark ============================ */
  function sun(size) {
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

  /* ============================ dashboard ============================ */
  function dash(S) {
    if (!S.entries.length && !S.marks.length) return firstRun(S);

    var st = C.stats(S.entries, S.year);
    var years = C.yearOptions(S.entries, S.year);

    var monthTotals = st.months;
    var sel = monthTotals[S.month - 1] || { total: null, count: 0 };
    var change = C.monthChange(S.entries, S.year, S.month);
    var stack = C.stackData(S.entries, S.sources, S.year, S.hidden);

    return '' +
      yearChips(years, S.year) +

      '<section class="section fade-up">' +
      '<div class="card hero">' +
      '<div class="row between">' +
      '<span class="label">إجمالي دخل سنة ' + S.year + '</span>' +
      '<span class="small muted">' + st.entryCount + ' سجل · ' + st.monthsWithData + ' شهر</span>' +
      '</div>' +
      '<div class="big yellow" data-countup="' + st.yearTotal + '">0</div>' +
      '<div class="small muted" style="margin-top:4px">' +
      (st.monthsWithData ? 'متوسط الشهور اللي فيها دخل: ' + fmt(st.average) + ' ج.م' : 'لسه مفيش سجلات في السنة دي') +
      '</div>' +
      '</div></section>' +

      '<section class="section fade-up d1">' +
      '<div class="section-title"><span>الشهر المختار</span><span class="tiny muted">دوس على شهر</span></div>' +
      monthChips(monthTotals, S.month) +
      '<div class="card" style="margin-top:10px">' +
      '<div class="row between">' +
      '<div><div class="label">دخل ' + C.monthName(S.month) + '</div>' +
      (sel.total == null
        ? '<div class="big muted" style="font-size:28px">—</div>'
        : '<div class="big" style="font-size:28px" data-countup="' + sel.total + '">0</div>') + '</div>' +
      '<div class="center">' + (sel.total == null ? '' : U.deltaBadge(change)) + '</div>' +
      '</div>' +
      '<div class="small muted" style="margin-top:6px">' +
      (sel.total == null ? 'لا توجد بيانات لهذا الشهر' :
        sel.count + ' سجل · مقارنة بـ ' + C.monthName(change.previousMonth) + ' ' + change.previousYear) +
      '</div>' +
      monthMoneyRows(S, S.year, S.month) +
      '</div></section>' +

      '<section class="section fade-up d2">' + yearMoneyCard(S) + '</section>' +

      '<section class="section fade-up d3">' +
      '<div class="grid-2">' +
      kpi('أعلى شهر', st.highest ? fmt(st.highest.total) : '—', st.highest ? C.monthName(st.highest.month) : 'لا توجد بيانات', !!st.highest) +
      kpi('أقل شهر', st.lowest ? fmt(st.lowest.total) : '—', st.lowest ? C.monthName(st.lowest.month) : 'لا توجد بيانات', false) +
      '</div>' +
      '<div class="small muted" style="margin:8px 2px 0;line-height:1.6">الشهور اللي مفيش فيها سجلات مش بتتحسب صفر — بتتساب بره الحساب.</div>' +
      '</section>' +

      '<section class="section fade-up d4">' +
      '<div class="section-title"><span>الشهور</span><span class="tiny muted">يناير لديسمبر ' + S.year +
      (stack.max >= 1000 ? ' · الأرقام بالألف جنيه' : ' · بالجنيه') + '</span></div>' +
      '<div class="card">' + chart(stack, S) + '</div>' +
      '</section>' +

      '<section class="section fade-up d5">' +
      '<div class="section-title"><span>الدخل حسب المصدر — ' + S.year + '</span></div>' +
      '<div class="card">' + sourceTotals(S, st) + '</div>' +
      '</section>';
  }

  /* Income, expenses and net for one month. Every figure stays null when there is
     nothing recorded, and the net only appears when both sides exist. */
  function monthMoneyRows(S, year, month) {
    var sum = C.monthSummary(S.entries, S.expenses, year, month);
    return '<div class="divider"></div>' +
      '<div class="kv"><span>المصاريف</span><span>' +
      (sum.expense === null ? '<span class="muted">لا يوجد رقم</span>' : money(sum.expense)) +
      '</span></div>' +
      '<div class="kv"><span><b>الادخار</b></span><span>' +
      (sum.net === null ? '<span class="muted">—</span>' : '<b>' + money(sum.net) + '</b>') +
      '</span></div>' +
      (sum.net === null ? '<div class="tiny muted" style="margin-top:4px">الادخار بيظهر لما يكون للشهر دخل ومصروف مسجّلين.</div>' : '') +
      '<button class="btn sm ghost block" data-action="edit-expense" data-year="' + year + '" data-month="' + month + '" type="button" style="margin-top:10px">' +
      (sum.expense === null ? 'سجّل مصاريف الشهر' : 'عدّل مصاريف الشهر') + '</button>';
  }

  function yearMoneyCard(S) {
    var y = C.yearSummary(S.entries, S.expenses, S.year);
    var partial = y.expenseMonths > 0 && y.expenseMonths < y.incomeMonths;
    return '<div class="card">' +
      '<div class="section-title"><span>السنة ' + S.year + '</span><span class="tiny muted">دخل · مصروف · ادخار</span></div>' +
      '<div class="grid-3">' +
      '<div class="kpi accent"><div class="label">الدخل</div><div class="value" style="font-size:17px">' +
      (y.income === null ? '—' : fmt(y.income)) + '</div></div>' +
      '<div class="kpi"><div class="label">المصاريف</div><div class="value" style="font-size:17px">' +
      (y.expense === null ? '—' : fmt(y.expense)) + '</div>' +
      '<div class="sub">' + (y.expense === null ? 'مفيش شهور مسجّلة' : y.expenseMonths + ' شهور') + '</div></div>' +
      '<div class="kpi"><div class="label">الادخار</div><div class="value" style="font-size:17px">' +
      (y.net === null ? '—' : fmt(y.net)) + '</div>' +
      '<div class="sub">' + (y.net === null ? 'ناقص بيانات' : 'السنة كاملة') + '</div></div>' +
      '</div>' +
      (partial ? '<div class="tiny muted" style="margin-top:8px">المصاريف مسجّلة في ' + y.expenseMonths +
        ' شهر من ' + y.incomeMonths + ' — الادخار مش هيظهر غير لما تسجّل باقي الشهور.</div>' : '') +
      '</div>';
  }

  function firstRun(S) {
    return '<section class="section fade-up"><div class="card">' +
      '<div class="empty">' + sun(64) +
      '<h3>ابدأ بأول دخل</h3>' +
      '<p>سجّل أول مبلغ، والتطبيق هيجمع الشهر والسنة ويعمل الرسوم لوحده.<br>المصادر الستة جاهزة بالفعل.</p>' +
      '</div>' +
      '<button class="btn primary block" data-action="new-entry" type="button" style="margin-top:8px">سجّل أول دخل</button>' +
      '<button class="btn ghost block" data-action="nav" data-view="sources" type="button" style="margin-top:8px">شوف المصادر</button>' +
      '</div></section>' +
      '<section class="section fade-up d1"><div class="card">' +
      '<div class="kv"><span>المصادر</span><span>' + S.sources.length + '</span></div>' +
      '<div class="kv"><span>السنة</span><span>' + S.year + '</span></div>' +
      '<div class="notice" style="margin-top:10px">مفيش أي بيانات تجريبية في التطبيق — كل رقم هيظهر بعد ما تسجّله بنفسك.</div>' +
      '</div></section>';
  }

  function yearChips(years, current) {
    return '<section class="section"><div class="chips">' +
      years.map(function (y) {
        return '<button class="chip ' + (y === current ? 'on' : '') + '" data-action="set-year" data-year="' + y + '" type="button">' + y + '</button>';
      }).join('') +
      '</div></section>';
  }

  function monthChips(months, selected) {
    return '<div class="chips">' + months.map(function (m) {
      return '<button class="chip ' + (m.month === selected ? 'on' : '') + '" data-action="set-month" data-month="' + m.month + '" type="button">' +
        C.monthName(m.month) + (m.total != null ? '<i class="dot"></i>' : '') + '</button>';
    }).join('') + '</div>';
  }

  function kpi(label, value, sub, accent) {
    return '<div class="kpi ' + (accent ? 'accent' : '') + '">' +
      '<div class="label">' + esc(label) + '</div>' +
      '<div class="value">' + esc(value) + '</div>' +
      '<div class="sub">' + esc(sub) + '</div>' +
      '</div>';
  }

  /* ============================ chart ============================ */
  function niceMax(v) {
    if (!v || v <= 0) return 1000;
    var pow = Math.pow(10, Math.floor(Math.log10(v)));
    var steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    for (var i = 0; i < steps.length; i++) {
      if (steps[i] * pow >= v) return steps[i] * pow;
    }
    return 10 * pow;
  }

  /* Axis numbers stay bare (0, 25, 50 …) so nothing is clipped on a narrow phone;
     the unit is written once under the chart title. */
  function axisNumber(v) {
    if (v >= 1000) return String(Math.round(v / 1000));
    return String(Math.round(v));
  }

  function chart(stack, S) {
    var W = 760, H = 330;
    var padTop = 34, padBottom = 34, padLeft = 6, padRight = 62;
    var plotW = W - padLeft - padRight, plotH = H - padTop - padBottom;
    var max = niceMax(stack.max);
    var slot = plotW / 12;
    var barW = slot * 0.6;
    var svg = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="الدخل الشهري ' + S.year + '">';

    /* grid + axis labels */
    for (var g = 0; g <= 4; g++) {
      var y = padTop + plotH - (plotH * g / 4);
      svg += '<line class="grid-line" x1="' + padLeft + '" x2="' + (W - padRight) + '" y1="' + y + '" y2="' + y + '"/>';
      svg += '<text class="axis-label" x="' + (W - padRight + 6) + '" y="' + (y + 3) + '" text-anchor="start">' +
        esc(axisNumber(max * g / 4)) + '</text>';
    }

    /* bars */
    stack.rows.forEach(function (row, i) {
      var idx = 11 - i;                    /* January on the right, RTL reading */
      var x = padLeft + idx * slot + (slot - barW) / 2;
      var yCursor = padTop + plotH;
      var g2 = '<g class="bar-group" style="animation-delay:' + (i * 26) + 'ms">';
      row.segments.forEach(function (seg, si) {
        var h = max > 0 ? (seg.amount / max) * plotH : 0;
        if (h < 0.6 && seg.amount > 0) h = 0.6;
        yCursor -= h;
        var top = si === row.segments.length - 1;
        g2 += '<rect class="seg" x="' + x + '" y="' + yCursor + '" width="' + barW + '" height="' + Math.max(0.6, h - (si ? 1 : 0)) + '"' +
          ' rx="' + (top ? 3 : 1) + '" fill="' + esc(seg.color) + '"' +
          ' data-action="seg" data-month="' + row.month + '" data-source="' + esc(seg.sourceId) + '">' +
          '<title>' + esc(C.monthName(row.month) + ' — ' + seg.name + ': ' + fmt(seg.amount) + ' ج.م') + '</title></rect>';
      });
      if (row.hasData && row.total > 0) {
        g2 += '<text class="bar-total" x="' + (x + barW / 2) + '" y="' + (yCursor - 7) + '" text-anchor="middle">' +
          esc(fmt(Math.round(row.total))) + '</text>';
      }
      g2 += '</g>';
      /* the month's own tap target is drawn first so the segments stay on top */
      svg += '<rect class="bar-hit" x="' + (padLeft + idx * slot) + '" y="' + padTop + '" width="' + slot + '" height="' + plotH + '"' +
        ' data-action="col" data-month="' + row.month + '"/>';
      svg += g2;
      svg += '<text class="bar-label ' + (row.hasData ? 'on' : '') + '" x="' + (x + barW / 2) + '" y="' + (H - 10) + '" text-anchor="middle">' +
        esc(MONTH_SHORT[row.month - 1]) + '</text>';
    });

    svg += '</svg>';

    var legend = S.sources.map(function (s) {
      var off = S.hidden.indexOf(String(s.id)) !== -1;
      return '<button type="button" class="lg ' + (off ? 'off' : '') + '" data-action="toggle-source" data-source="' + esc(s.id) + '">' +
        '<span class="swatch" style="background:' + esc(s.color) + '"></span>' + esc(C.displayName(s.name)) + '</button>';
    }).join('');

    return '<div class="chart-wrap">' + svg + '</div>' +
      '<div class="chart-info" id="chartInfo"><span class="muted small">دوس على أي شريحة تشوف الشهر والمصدر والمبلغ.</span></div>' +
      '<div class="legend">' + legend + '</div>' +
      (stack.max === 0 ? '<div class="empty" style="padding:16px 0 4px"><p>لا توجد بيانات في سنة ' + S.year + ' — الشهور فاضية.</p></div>' : '');
  }

  /* ============================ source totals ============================ */
  function sourceTotals(S, st) {
    var rows = S.sources.map(function (s) {
      return { s: s, total: st.bySource[String(s.id)] || 0 };
    }).filter(function (r) { return r.total > 0; })
      .sort(function (a, b) { return b.total - a.total; });

    if (!rows.length) {
      return '<div class="empty"><p>لا توجد بيانات في سنة ' + S.year + '.</p></div>';
    }
    var max = rows[0].total;
    return rows.map(function (r) {
      return '<div class="src-row">' +
        '<span class="swatch" style="background:' + esc(r.s.color) + '"></span>' +
        '<div style="flex:1;min-width:0">' +
        '<div class="row between"><span class="nm">' + esc(C.displayName(r.s.name)) + '</span></div>' +
        '<div class="bar"><i style="width:' + Math.max(3, (r.total / max) * 100) + '%;background:' + esc(r.s.color) + '"></i></div>' +
        '</div>' +
        '<span class="val">' + fmt(r.total) + '</span>' +
        '</div>';
    }).join('');
  }

  /* ============================ months log ============================ */
  function months(S) {
    var years = C.yearOptions(S.entries, S.year);

    var log = C.monthLog(S.entries, S.sources, S.marks, S.year).slice().reverse();
    var q = (S.q || '').trim();
    if (q) {
      var hits = C.filterEntries(S.entries, S.sources, { year: S.year, q: q });
      var byMonth = {};
      hits.forEach(function (e) { byMonth[C.monthOf(e)] = (byMonth[C.monthOf(e)] || 0) + 1; });
      log = log.filter(function (m) { return byMonth[m.month]; })
        .map(function (m) { m.hits = byMonth[m.month]; return m; });
    }

    var body = log.map(function (m) { return monthRow(S, m); }).join('');

    return yearChips(years, S.year) +
      '<section class="section"><div class="card tight">' +
      '<input type="text" data-input="q" value="' + esc(S.q || '') + '" placeholder="دوّر على شهر أو مصدر أو جهة…" autocomplete="off">' +
      '</div></section>' +
      '<section class="section fade-up">' +
      '<div class="section-title"><span>سجل شهور ' + S.year + '</span><span class="tiny muted">' +
      (q ? 'نتيجة البحث' : 'اضغط على الشهر') + '</span></div>' +
      '<div class="card" style="padding:4px 14px">' +
      (body || '<div class="empty"><h3>مفيش نتائج</h3><p>جرّب كلمة تانية.</p></div>') +
      '</div></section>' +
      '<section class="section"><button class="btn block ghost" data-action="nav" data-view="export" type="button">تصدير CSV</button></section>';
  }

  function monthRow(S, m) {
    var empty = m.total == null;
    var syms = (m.symbols || []).join(' ');
    return '<button type="button" class="month-row ' + (empty ? 'empty' : '') + '" data-action="open-month" data-month="' + m.month + '">' +
      '<div style="min-width:0">' +
      '<div class="mname">' + C.monthName(m.month) + (syms ? ' <span class="msym">' + esc(syms) + '</span>' : '') + '</div>' +
      '<div class="mmeta">' +
      (empty ? 'لا توجد بيانات' : m.count + ' سجل' + (m.hits ? ' · ' + m.hits + ' مطابق' : '') +
        (m.note ? ' · ' + esc(m.note) : '')) +
      '</div></div>' +
      '<div class="mval">' +
      (empty ? '<b>—</b>' :
        '<b>' + fmt(m.total) + '</b>' +
        (m.change && m.change.hasBoth ? '<span class="tiny ' + (m.change.delta > 0 ? 'up' : m.change.delta < 0 ? 'down' : 'muted') + '">' +
          (m.change.delta > 0 ? '▲ ' : m.change.delta < 0 ? '▼ ' : '= ') + fmt(Math.abs(m.change.delta)) + '</span>' : '')) +
      '</div>' +
      '<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>' +
      '</button>';
  }

  /* ============================ month detail ============================ */
  function monthDetail(S) {
    var year = S.monthView.year, month = S.monthView.month;
    var list = C.filterEntries(S.entries, S.sources, { year: year, month: month });
    var total = C.sumAmounts(list);
    var change = C.monthChange(S.entries, year, month);
    var mark = (S.marks || []).filter(function (m) { return +m.year === year && +m.month === month; })[0];
    var syms = mark && mark.symbols ? mark.symbols.join(' ') : '';
    var bySource = {};
    list.forEach(function (e) {
      bySource[String(e.source_id)] = (bySource[String(e.source_id)] || 0) + C.num(e.amount);
    });

    var grouped = S.sources.map(function (s) {
      var items = list.filter(function (e) { return String(e.source_id) === String(s.id); });
      if (!items.length) return '';
      return '<div class="divider"></div>' +
        '<div class="row between" style="margin-bottom:6px">' +
        '<span class="row" style="gap:7px"><span class="swatch" style="width:9px;height:9px;border-radius:3px;background:' + esc(s.color) + '"></span>' +
        '<b style="font-size:13px">' + esc(C.displayName(s.name)) + '</b></span>' +
        '<span class="amount small muted">' + fmt(bySource[String(s.id)]) + '</span></div>' +
        items.map(function (e) { return entryRow(S, e); }).join('');
    }).join('');

    /* An entry whose source was deleted still counts in the month's total, so it
       has to be visible too — hiding it would leave a total that does not match
       what is on the screen. */
    var known = {};
    S.sources.forEach(function (s) { known[String(s.id)] = true; });
    var orphans = list.filter(function (e) { return !known[String(e.source_id)]; });
    if (orphans.length) {
      var orphanTotal = orphans.reduce(function (a, e) { return a + C.num(e.amount); }, 0);
      grouped += '<div class="divider"></div>' +
        '<div class="row between" style="margin-bottom:6px">' +
        '<span class="row" style="gap:7px"><span class="swatch" style="width:9px;height:9px;border-radius:3px;background:#98a2b3"></span>' +
        '<b style="font-size:13px">مصدر غير موجود</b></span>' +
        '<span class="amount small muted">' + fmt(orphanTotal) + '</span></div>' +
        orphans.map(function (e) { return entryRow(S, e); }).join('');
    }

    return '<section class="section">' +
      '<button class="btn sm ghost" data-action="nav" data-view="months" type="button" style="margin-bottom:10px">' +
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg> سجل الشهور</button>' +
      '<div class="card hero fade-up">' +
      '<div class="row between">' +
      '<span class="label">' + C.monthName(month) + ' ' + year + (syms ? ' <span style="font-size:15px">' + esc(syms) + '</span>' : '') + '</span>' +
      '<span class="small muted">' + list.length + ' سجل</span>' +
      '</div>' +
      '<div class="big yellow" data-countup="' + total + '">0</div>' +
      '<div class="row between" style="margin-top:8px">' +
      U.deltaBadge(change) +
      '<button class="btn sm ghost" data-action="edit-marks" data-year="' + year + '" data-month="' + month + '" type="button">علامات الشهر</button>' +
      '</div>' +
      monthMoneyRows(S, year, month) +
      (mark && mark.note ? '<div class="notice" style="margin-top:10px">' + esc(mark.note) + '</div>' : '') +
      '</div></section>' +
      '<section class="section fade-up d1"><div class="card">' +
      (list.length ? grouped :
        '<div class="empty"><h3>لا توجد بيانات</h3><p>مفيش سجلات في ' + C.monthName(month) + ' ' + year + '.</p></div>') +
      '</div></section>' +
      '<section class="section"><div class="row" style="gap:10px">' +
      '<button class="btn primary" style="flex:1" data-action="new-entry" data-year="' + year + '" data-month="' + month + '" type="button">أضف دخل</button>' +
      '<button class="btn" data-action="export-month" data-year="' + year + '" data-month="' + month + '" type="button">CSV</button>' +
      '</div></section>';
  }

  function entryRow(S, e) {
    var src = S.sources.filter(function (s) { return String(s.id) === String(e.source_id); })[0];
    var color = src ? src.color : '#8E8E99';
    var date = C.dateOf(e) || '';
    var bits = [];
    if (e.detail) bits.push('<span class="pill">' + esc(e.detail) + '</span>');
    if (e.place) bits.push('<span class="pill">' + esc(e.place) + '</span>');
    if (e.person) bits.push('<span class="pill">' + esc(e.person) + '</span>');
    bits.push('<span>' + esc(date.split('-').reverse().join('/')) + '</span>');
    return '<div class="entry">' +
      '<span class="swatch" style="background:' + esc(color) + '"></span>' +
      '<div class="body">' +
      '<div class="top"><span class="src">' + esc(src ? src.name : '—') + '</span>' +
      '<span class="amt">' + fmt(e.amount) + '</span></div>' +
      '<div class="meta">' + bits.join('') + '</div>' +
      (e.notes ? '<div class="notes">' + esc(e.notes) + '</div>' : '') +
      '</div>' +
      '<div class="acts">' +
      '<button class="icon-btn sm" data-action="edit-entry" data-id="' + esc(e.id) + '" type="button" aria-label="تعديل">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>' +
      '<button class="icon-btn sm" data-action="del-entry" data-id="' + esc(e.id) + '" type="button" aria-label="حذف">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg></button>' +
      '</div></div>';
  }

  root.Views = {
    setup: setup, auth: auth, dash: dash, months: months,
    monthMoneyRows: monthMoneyRows, yearMoneyCard: yearMoneyCard,
    monthDetail: monthDetail, chart: chart, sun: sun, eye: eye, kpi: kpi, entryRow: entryRow,
    yearChips: yearChips, MONTH_SHORT: MONTH_SHORT
  };
})(typeof window !== 'undefined' ? window : globalThis);
