/* My Income — views: entry form, sources, settings, export, month marks. */
(function (root) {
  'use strict';

  var C = root.Core, U = root.UI, V = root.Views;
  var esc = U.esc, fmt = U.fmt;

  /* ============================ entry form ============================ */
  function entry(S) {
    var d = S.draft || {};
    var err = S.draftErrors || {};
    var editing = !!d.id;
    var details = detailOptions(S, d.source_id);

    return '<section class="section fade-up">' +
      '<div class="row between" style="margin-bottom:10px">' +
      '<h1>' + (editing ? 'تعديل دخل' : 'إضافة دخل') + '</h1>' +
      '<button class="icon-btn" data-action="cancel-entry" type="button" aria-label="إغلاق">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '</div>' +
      '<form class="form" data-form="entry" novalidate>' +

      '<div class="field ' + (err.amount ? 'err' : '') + '">' +
      '<label for="amount">المبلغ</label>' +
      '<div class="amount-wrap">' +
      '<input class="amount-input" id="amount" name="amount" type="text" inputmode="decimal" autocomplete="off" dir="ltr" placeholder="0" value="' + esc(d.amount || '') + '" enterkeyhint="done">' +
      '<span class="suffix">ج.م</span>' +
      '</div>' +
      (err.amount ? '<span class="error">' + esc(err.amount) + '</span>' : '<span class="hint">اكتب الرقم زي ما هو — بدون أي مبالغ افتراضية.</span>') +
      '</div>' +

      '<div class="field ' + (err.source_id ? 'err' : '') + '">' +
      '<label for="source_id">المصدر</label>' +
      '<select id="source_id" name="source_id">' +
      '<option value="">— اختار —</option>' +
      S.sources.map(function (s) {
        return '<option value="' + esc(s.id) + '"' + (String(d.source_id) === String(s.id) ? ' selected' : '') + '>' + esc(C.displayName(s.name)) + '</option>';
      }).join('') +
      '</select>' +
      (err.source_id ? '<span class="error">' + esc(err.source_id) + '</span>' : '') +
      '</div>' +

      '<div class="field">' +
      '<label for="detail">التفصيل الفرعي</label>' +
      '<input id="detail" name="detail" type="text" autocomplete="off" list="detailList" placeholder="مثال: Clinic، Dar Misr، Tubal ligation…" value="' + esc(d.detail || '') + '">' +
      '<datalist id="detailList">' + details.map(function (x) { return '<option value="' + esc(x) + '"></option>'; }).join('') + '</datalist>' +
      '<span class="hint">اختياري — تقدر تكتب أي حاجة، أو تختار من تفاصيل المصدر.</span>' +
      '</div>' +

      '<div class="field ' + (err.entry_date ? 'err' : '') + '">' +
      '<label for="entry_date">التاريخ</label>' +
      '<input id="entry_date" name="entry_date" type="date" value="' + esc(d.entry_date || C.todayISO()) + '">' +
      (err.entry_date ? '<span class="error">' + esc(err.entry_date) + '</span>' : '<span class="hint">الشهر والسنة بيتحددوا من التاريخ.</span>') +
      '</div>' +

      '<div class="field">' +
      '<label for="place">الجهة / المستشفى / العقار</label>' +
      '<input id="place" name="place" type="text" autocomplete="off" placeholder="اختياري" value="' + esc(d.place || '') + '">' +
      '</div>' +

      '<div class="field">' +
      '<label for="person">الشخص / الطرف</label>' +
      '<input id="person" name="person" type="text" autocomplete="off" placeholder="اختياري" value="' + esc(d.person || '') + '">' +
      '</div>' +

      '<div class="field">' +
      '<label for="notes">ملاحظات</label>' +
      '<textarea id="notes" name="notes" placeholder="اختياري">' + esc(d.notes || '') + '</textarea>' +
      '</div>' +

      (S.saveError ? '<div class="notice warn">' + esc(S.saveError) + '</div>' : '') +

      '<button class="btn primary block" type="submit" ' + (S.saving ? 'disabled' : '') + '>' +
      (S.saving ? 'بيتحفظ…' : (editing ? 'حفظ التعديل' : 'حفظ')) + '</button>' +
      (editing ? '<button class="btn danger block" type="button" data-action="del-entry" data-id="' + esc(d.id) + '">حذف السجل</button>' : '') +
      '<button class="btn ghost block" type="button" data-action="cancel-entry">إلغاء</button>' +
      '</form></section>';
  }

  function detailOptions(S, sourceId) {
    var set = [];
    (S.details || []).forEach(function (x) {
      if (!sourceId || String(x.source_id) === String(sourceId)) set.push(x.name);
    });
    (S.entries || []).forEach(function (e) {
      if (e.detail && (!sourceId || String(e.source_id) === String(sourceId))) set.push(e.detail);
    });
    var out = [];
    set.forEach(function (x) { if (x && out.indexOf(x) === -1) out.push(x); });
    return out.slice(0, 40);
  }

  /* ============================ sources ============================ */
  /* The sources screen is an entry surface too: the same boxes as the month
     sheet, on the same records, so a number typed here is the same entry. */
  function sources(S) {
    var st = C.stats(S.entries, S.year);
    var my = +S.sheetYear || S.monthView.year;
    var mm = +S.sheetMonth || S.monthView.month;
    var sheet = C.applyPins(C.buildSheet(S.sources, S.entries, my, mm), V.pinTemplates(S, my, mm));
    /* the month's income is the sheet's subtotal plus anything the sheet shows as
       an extra (a split source whose amount carries no detail), so the header and
       the cards can never disagree */
    var monthIncome = C.round2((sheet.subtotal || 0) + (sheet.extrasTotal || 0));
    var pctOf = function (part, whole) { return whole ? Math.round((part / whole) * 100) : 0; };
    var blockFor = {};
    (sheet.blocks || []).forEach(function (b) { blockFor[String(b.source.id)] = b; });
    var values = S.sheetBoxes || {};
    /* his own order for the six he named, then anything he added himself */
    var order = {};
    C.DEFAULT_SOURCES.forEach(function (d, i) { order[d.name] = i; });
    var ordered = C.sortSources(S.sources).slice().sort(function (a, b) {
      var ai = order.hasOwnProperty(a.name) ? order[a.name] : 99;
      var bi = order.hasOwnProperty(b.name) ? order[b.name] : 99;
      if (ai !== bi) return ai - bi;
      return String(a.name) < String(b.name) ? -1 : 1;
    });
    var rows = ordered.map(function (s) {
      var mine = (S.details || []).filter(function (d) { return String(d.source_id) === String(s.id); });
      var count = S.entries.filter(function (e) { return String(e.source_id) === String(s.id); }).length;
      var total = st.bySource[String(s.id)] || 0;
      var block = blockFor[String(s.id)];
      /* straight from the entries, not from the sheet block: a split source whose
         amounts carry no detail lands in the sheet's extras, and reading the block
         alone showed «—» on a card that really had money in it */
      var mineMonth = (S.entries || []).filter(function (e) {
        var d = C.dateOf(e) || '';
        return String(e.source_id) === String(s.id) && d.slice(0, 4) === String(my) && +d.slice(5, 7) === mm;
      });
      var monthTotal = 0;
      mineMonth.forEach(function (e) { monthTotal += C.num(e.amount) || 0; });
      monthTotal = C.round2(monthTotal);
      var pins = (S.pins && S.pins[String(s.id)]) || {};
      var entryBlock = block ? '<div class="ml-table src-entry">' +
        block.lines.map(function (l) {
          var on = Object.prototype.hasOwnProperty.call(pins, C.pinKey(l.label));
          return '<div class="src-line">' + V.amountInput(l, values, s, (S.extraBoxes || {})[l.key] || 0, { dates: true, year: my, month: mm }) +
            '<button class="line-pin' + (on ? ' on' : '') + '" data-action="pin-line" data-source="' + esc(s.id) +
            '" data-label="' + esc(l.label === null ? '' : l.label) + '" type="button" aria-pressed="' + (on ? 'true' : 'false') +
            '" aria-label="تثبيت المبلغ">' + (on ? 'مثبّت' : 'تثبيت') + '</button></div>';
        }).join('') +
        '<div class="ml-total-row"><span>مجموع ' + esc(C.displayName(s.name)) + '</span>' +
        '<b class="ml-sum' + (monthTotal ? '' : ' empty') + '" data-sum-for="' + esc(s.id) + '">' +
        (monthTotal ? fmt(monthTotal) : '—') + '</b></div>' +
        '<div class="src-share" data-share-for="' + esc(s.id) + '">' +
        (monthTotal && monthIncome ? pctOf(monthTotal, monthIncome) + '٪ من دخل ' + C.monthName(mm) : '') + '</div>' +
        '</div>' : '';
      /* One row per source, and nothing else on it: the name, the month's figure
         and how much of the month it is. The amounts themselves are typed inside
         the source's own screen, so there is nothing to save on this one. */
      /* The card is a div, not a button: a delete button inside a button is not
         valid and swallows its own tap. The trash sits next to the pencil, where
         he looked for it. */
      var trashSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" ' +
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>';
      /* his design: a white card, the source's colour as a right edge, an
         illustrated icon in its own tile, the month's figure in green, and the
         chip / pencil / trash along the bottom. The trash he asked for stays,
         small and quiet, next to the pencil. */
      var trashSvg = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" ' +
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>';
      var penSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" ' +
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
      var listSvg = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" ' +
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1.2"/><circle cx="3.5" cy="12" r="1.2"/><circle cx="3.5" cy="18" r="1.2"/></svg>';
      return '<div class="sl-card" data-action="src-open" data-id="' + esc(s.id) + '" role="button" tabindex="0" style="--edge:' + esc(s.color) + '">' +
        '<span class="sl-body">' +
        '<span class="sl-name">' + esc(C.displayName(s.name)) + '</span>' +
        '<span class="sl-amt' + (monthTotal ? '' : ' empty') + '"><b>' + (monthTotal ? fmt(monthTotal) : '—') +
        '</b><small>جنيه</small></span>' +
        '<span class="sl-sub">' + C.monthName(mm) + '</span>' +
        '<span class="sl-foot">' +
        '<button class="sl-chip" type="button" data-action="src-open" data-id="' + esc(s.id) + '">' + listSvg + ' تفاصيل (' + mineMonth.length + ')</button>' +
        '<span class="sl-acts">' +
        '<button class="sl-pen" type="button" data-action="src-open" data-id="' + esc(s.id) + '" aria-label="تعديل المصدر">' + penSvg + '</button>' +
        '<button class="sl-del" type="button" data-action="del-source" data-id="' + esc(s.id) + '" aria-label="حذف المصدر">' + trashSvg + '</button>' +
        '</span></span></span>' +
        '<span class="sl-ico" style="background:' + esc(s.color) + '1f;border:1px solid ' + esc(s.color) + '55;color:' + esc(s.color) + '">' +
        (V.srcIcon ? V.srcIcon(s.name) : '') + '</span>' +
        '</div>';
    }).join('');

    var years = C.yearOptions(S.entries, my);
    var bagSvg = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round"><path d="M9 8.5 12 3l3 5.5"/>' +
      '<path d="M6.2 8.5h11.6l1.6 8.4a2 2 0 0 1-2 2.4H6.6a2 2 0 0 1-2-2.4z"/><path d="M12 12v4"/></svg>';
    var calSvg = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" ' +
      'stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
    var printSvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" ' +
      'stroke-linecap="round" stroke-linejoin="round"><path d="M7 9V3h10v6"/><rect x="4" y="9" width="16" height="7" rx="2"/><path d="M7 14h10v7H7z"/></svg>';
    var coinsSvg = '<svg viewBox="0 0 72 56" width="86" height="66" fill="none">' +
      '<ellipse cx="20" cy="40" rx="13" ry="5" fill="#f0a83c" opacity=".9"/>' +
      '<ellipse cx="20" cy="35" rx="13" ry="5" fill="#ffd166"/>' +
      '<ellipse cx="20" cy="30" rx="13" ry="5" fill="#f7b733"/>' +
      '<ellipse cx="20" cy="25" rx="13" ry="5" fill="#ffd166"/>' +
      '<ellipse cx="42" cy="45" rx="13" ry="5" fill="#f0a83c" opacity=".9"/>' +
      '<ellipse cx="42" cy="40" rx="13" ry="5" fill="#ffd166"/>' +
      '<ellipse cx="42" cy="35" rx="13" ry="5" fill="#f7b733"/>' +
      '<ellipse cx="42" cy="30" rx="13" ry="5" fill="#ffd166"/>' +
      '<ellipse cx="42" cy="25" rx="13" ry="5" fill="#f7b733"/>' +
      '<ellipse cx="42" cy="20" rx="13" ry="5" fill="#ffe08a"/>' +
      '</svg>';
    return '<section class="section fade-up src-light">' +
      '<div class="sl-head"><span class="sl-title">' + bagSvg + ' مصادر الدخل</span>' +
      '<button class="sl-print" data-action="print" type="button">طباعة / PDF ' + printSvg + '</button></div>' +
      '<div class="sl-month">' +
      '<button data-action="src-step" data-dir="-1" type="button" aria-label="الشهر السابق">‹</button>' +
      '<span class="lbl">' + calSvg + ' ' + C.monthName(mm) + ' ' + my +
      (V.symsOf ? (V.symsOf(S, my, mm) ? ' <span class="mrow-sym">' + C.markHtml(V.symsOf(S, my, mm).split(' ')) + '</span>' : '') : '') +
      ' ▾</span>' +
      '<button data-action="src-step" data-dir="1" type="button" aria-label="الشهر التالي">›</button>' +
      '</div>' +
      '<div class="sl-total"><span class="sl-total-l"><span class="sl-total-lbl">إجمالي الدخل الشهري</span>' +
      '<b>' + (monthIncome ? fmt(monthIncome) : '—') + ' <small>جنيه</small></b></span>' +
      '<span class="sl-total-art">' + coinsSvg + '</span></div>' +
      '<div class="sl-grid">' + rows + '</div>' +
      '<button class="sl-add" data-action="focus-new-source" type="button">+ إضافة مصدر دخول</button>' +
      '</section>' +
      '<section class="section fade-up d1">' +
      '<div class="section-title"><span>مصدر جديد</span></div>' +
      '<form class="form" data-form="source">' +
      '<div class="field"><label for="srcName">اسم المصدر</label>' +
      '<input id="srcName" name="name" type="text" placeholder="مثال: Consulting" autocomplete="off"></div>' +
      '<button class="btn primary block" type="submit">أضف المصدر</button>' +
      '</form></section>';
  }

  /* One source on its own page: its details as boxes, each opening its amounts. */
  function sourcePage(S) {
    var s = (S.sources || []).filter(function (x) { return String(x.id) === String(S.openSource); })[0];
    if (!s) return '<section class="section"><div class="card"><div class="empty"><p>المصدر مش موجود.</p></div></div></section>';
    var my = +S.sheetYear || S.monthView.year;
    var mm = +S.sheetMonth || S.monthView.month;
    var sheet = C.applyPins(C.buildSheet(S.sources, S.entries, my, mm), V.pinTemplates(S, my, mm));
    var block = (sheet.blocks || []).filter(function (b) { return String(b.source.id) === String(s.id); })[0];
    var monthIncome = sheet.subtotal || 0;
    var monthTotal = block ? block.total : 0;
    var pct = monthIncome ? Math.round((monthTotal / monthIncome) * 100) : 0;
    var mine = (S.details || []).filter(function (d) { return String(d.source_id) === String(s.id); });
    var values = S.sheetBoxes || {};
    var pins = (S.pins && S.pins[String(s.id)]) || {};

    var tiles = (block ? block.lines : []).map(function (l) {
      var open = String(S.openDetail || '') === String(l.key);
      var on = Object.prototype.hasOwnProperty.call(pins, C.pinKey(l.label));
      var amt = l.amount;
      var head = '<button class="det-tile' + (open ? ' open' : '') + '" data-action="det-toggle" data-key="' + esc(l.key) + '" type="button">' +
        '<span class="dt-name">' + esc(l.label === null ? C.displayName(s.name) : l.label) + '</span>' +
        '<span class="dt-amt">' + (amt === null || amt === undefined ? '—' : fmt(amt)) + '</span>' +
        (monthTotal ? '<span class="dt-share">' + (amt ? Math.round((amt / monthTotal) * 100) : 0) + '٪ من مجموع ' + esc(C.displayName(s.name)) + '</span>' : '') +
        '</button>';
      if (!open) return head;
      return '<div class="det-open">' + head +
        '<div class="src-line">' + V.amountInput(l, values, s, (S.extraBoxes || {})[l.key] || 0, { dates: true, year: my, month: mm }) +
        '<button class="line-pin' + (on ? ' on' : '') + '" data-action="pin-line" data-source="' + esc(s.id) +
        '" data-label="' + esc(l.label === null ? '' : l.label) + '" type="button" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        (on ? 'مثبّت' : 'تثبيت') + '</button></div>' +
        '<div class="ml-total-row"><span>مجموع ' + esc(l.label === null ? C.displayName(s.name) : l.label) + '</span>' +
        '<b class="ml-sum' + (amt ? '' : ' empty') + '" data-sum-for="' + esc(s.id) + '">' + (amt ? fmt(amt) : '—') + '</b></div>' +
        '</div>';
    }).join('');

    return '<section class="section fade-up">' +
      '<div class="row between" style="margin-bottom:12px">' +
      '<span class="tiny muted">بتسجّل في ' + C.monthName(mm) + ' ' + my + '</span></div>' +
      '<div class="card" style="margin-bottom:12px">' +
      '<div class="row between"><span style="font-size:17px;font-weight:900">' + esc(C.displayName(s.name)) + '</span>' +
      '<b style="font-size:19px;font-weight:900;color:var(--yellow)">' + (monthTotal ? fmt(monthTotal) : '—') + '</b></div>' +
      '<div class="src-share" data-share-for="' + esc(s.id) + '">' + (monthTotal && monthIncome ? pct + '٪ من دخل ' + C.monthName(mm) : '') + '</div>' +
      '<div class="tiny muted" style="margin-top:6px">' + mine.length + ' تفصيل · ' + fmt(C.stats(S.entries, S.year).bySource[String(s.id)] || 0) + ' ج.م في ' + S.year + '</div>' +
      '</div>' +
      '<div class="det-grid">' + tiles + '</div>' +
      '<div class="card" style="margin-top:12px">' +
      '<div class="section-title"><span>تفاصيل المصدر</span></div>' +
      (mine.length ? mine.map(function (d) {
        return '<span class="detail-chip">' + esc(C.canonDetail(d.name)) +
          '<button type="button" data-action="del-detail" data-id="' + esc(d.id) + '" aria-label="حذف التفصيل">×</button></span>';
      }).join('') : '<div class="tiny muted">مفيش تفاصيل — المصدر ده بيتسجل بمبلغ واحد.</div>') +
      '<button class="btn ghost block" data-action="edit-details" data-id="' + esc(s.id) + '" type="button" style="margin-top:10px">زوّد أو امسح تفصيل</button>' +
      '</div>' +
      '<button class="btn primary block" data-action="save-sheet" type="button" style="margin-top:12px">احفظ ' + C.monthName(mm) + ' ' + my + '</button>' +
      '</section>';
  }

  /* ============================ settings ============================ */
  /* The Drive section: one connect control, the account, one save, the last
     save, the reason when something fails. No links, no second screen. */
  function driveBlock() {
    var st = (window.Drive && Drive.status) ? Drive.status() : { connected: false };
    var acct = (window.Drive && Drive.knownEmail) ? Drive.knownEmail() : (st.email || null);
    if (!st.connected) {
      return '<button class="btn block primary" data-action="drive-connect" type="button"' +
        (st.busy || st.connecting ? ' disabled' : '') + '>' +
        (st.busy || st.connecting ? 'بستنى جوجل…' : 'اربط حساب جوجل') + '</button>' +
        '<div class="tiny muted" style="margin-top:8px;line-height:1.8">نسختك بتتحفظ على حسابك في جوجل درايف بعد أي تعديل. بياناتك على الموبايل شغالة من غير الحساب ده.</div>';
    }
    return '<div class="kv"><span>الحساب</span><span><bdi dir="ltr">' + esc(acct || '—') + '</bdi></span></div>' +
      '<button class="btn block primary" data-action="drive-backup" type="button" style="margin-top:10px"' +
      (st.busy ? ' disabled' : '') + '>' + (st.busy ? 'بينسخ…' : 'احفظ نسخة على Drive') + '</button>' +
      (st.lastAt ? '<div class="kv" style="margin-top:8px"><span>آخر حفظ</span><span>' + U.clock(new Date(st.lastAt)) + '</span></div>' : '') +
      (st.lastError ? '<div class="notice warn" style="margin-top:8px">' + esc(st.lastError) + '</div>' : '') +
      '<button class="btn block ghost" data-action="drive-disconnect" type="button" style="margin-top:10px">افصل الحساب</button>';
  }

  function refreshBlock(S) {
    var r = S.refresh || {};
    if (!r.at) return '';
    var when = U.clock(new Date(r.at).toISOString());
    if (r.ok) {
      return '<div class="tiny muted" style="margin-top:8px">آخر تحديث من السيرفر: ' + when + ' — تمام.</div>';
    }
    return '<div class="notice warn" style="margin-top:10px;line-height:1.8">' +
      '<b>آخر محاولة تحديث فشلت — ' + when + '</b>' +
      '<div style="margin-top:6px">' + esc(r.text || 'حصل خطأ غير متوقع.') + '</div>' +
      (r.raw ? '<div class="raw" dir="ltr">' + esc(r.raw) + '</div>' : '') +
      '<div style="margin-top:8px">بياناتك على السيرفر زي ما هي، واللي شايفه دلوقتي من آخر مزامنة ناجحة.</div>' +
      '</div>';
  }

  /* ---------------- the backups on Drive ---------------- */
  function kb(n) {
    if (!n) return '';
    if (n < 1024) return n + ' بايت';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' كيلوبايت';
    return (Math.round(n / 1024 / 1024 * 10) / 10) + ' ميجا';
  }

  function phoneCopyLine(S) {
    var st = (window.Offline && window.Offline.status) ? window.Offline.status() : null;
    if (!st) return '<div class="kv"><span>نسخة على الموبايل</span><span>بعد أي تعديل</span></div>';
    if (!st.at) return '<div class="kv"><span>نسخة على الموبايل</span><span>لسه</span></div>';
    var when = U.clock(new Date(st.at).toISOString());
    var counts = (S.entries || []).length + ' سجل و' + (S.sources || []).length + ' مصدر';
    return '<div class="kv"><span>نسخة على الموبايل</span><span>' + when + '</span></div>' +
      '<div class="tiny muted" style="margin-top:2px">آخر نسخة اتاخدت لوحدها وفيها ' + counts +
      (st.pending ? ' — و' + st.pending + ' تعديل لسه مطلوع للسيرفر' : '') + '.</div>';
  }

  /* Only while the app is on Firebase: the empty account is where the move starts,
     so the way to bring his old data in sits right there, not buried. */
  function migrateBlock(S) {
    var CFG = (typeof window !== 'undefined' && window.MY_INCOME_CONFIG) || {};
    if (CFG.BACKEND !== 'firebase') return '';
    if (S.entries && S.entries.length) return '';
    return '<section class="section fade-up d1">' +
      '<div class="card">' +
      '<div class="section-title"><span>نقل بياناتك</span></div>' +
      '<div class="notice" style="line-height:1.8">مفيش سجلات على الموبايل لحد دلوقتي. ' +
      'لو عندك النسخة اللي صدّرتها من التطبيق القديم (ملف JSON)، ارجّعها من هنا وهتلاقي كل حاجة زي ما هي: ' +
      'الدخل والمصادر والتفاصيل والمصاريف والزكاة والملاحظات. النسخة بتتضاف على اللي عندك، مش بتمسحه.</div>' +
      '<button class="btn primary block" data-action="restore-open" type="button" style="margin-top:10px">رجّع نسختك</button>' +
      '</div></section>';
  }

  function settings(S) {
    var totalEntries = S.entries.length;
    return '<section class="section fade-up">' +
      '<div class="card">' +
      '<div class="row" style="gap:12px">' +
      '<div class="avatar">' + esc((S.email || '?').slice(0, 1).toUpperCase()) + '</div>' +
      '<div style="min-width:0"><div style="font-weight:800;font-size:13.5px;direction:ltr;text-align:start">' + esc(S.email || '—') + '</div>' +
      '<div class="tiny muted">حسابك — بياناتك لوحدك</div></div>' +
      '</div>' +
      '<div class="divider"></div>' +
      '<div class="kv"><span>آخر مزامنة</span><span>' + (S.loadedAt ? U.clock(S.loadedAt) : '—') + '</span></div>' +
      '<div class="kv"><span>السجلات على الموبايل</span><span>' + totalEntries + '</span></div>' +
      '<div class="kv"><span>المصادر على الموبايل</span><span>' + S.sources.length + '</span></div>' +
      '</div></section>' +

      migrateBlock(S) +

      /* One model, no two buttons for one job: a copy on the phone, a copy on
         his account, and a copy on Drive all happen by themselves; one export
         makes a file, and one restore takes one. */
      /* No buttons for copying: the phone copy is taken on every change, the
         account copy follows the same change, and Drive keeps its own. One button
         is left — the way back in. */
      '<section class="section fade-up d1">' +
      '<div class="card">' +
      (S.user && !S.user.local ? '' :
        '<div class="notice" style="margin-bottom:10px">التطبيق شغال على بيانات الموبايل. لو عايز تزامن بين أجهزتك، سجّل الدخول.<br>' +
        '<button class="btn primary block" data-action="open-auth" type="button" style="margin-top:8px">تسجيل الدخول للمزامنة</button></div>') +
      '<div class="section-title"><span>النسخ</span><span class="tiny muted">لوحده — من غير زرار</span></div>' +
      phoneCopyLine(S) +
      '<div class="kv"><span>نسخة على حسابك</span><span>' + (S.loadedAt ? U.clock(S.loadedAt) : '—') + '</span></div>' +
      '<button class="btn block ghost" data-action="server-sync" type="button" style="margin-top:10px">مزامنة من السيرفر</button>' +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.8">بينزّل اللي على السيرفر ومش عندك، ويطلّع اللي عندك ومش على السيرفر. مش بيمسح حاجة، ومش بيستبدل صف أحدث عنده.</div>' +
      driveBlock() +
      '</div></section>' +

      '<section class="section fade-up d1">' +
      '<div class="card">' +
      '<div class="section-title"><span>ملف على الموبايل</span></div>' +
      '<button class="btn block primary" data-action="save-phone-json" type="button">حفظ ملف على الموبايل</button>' +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.7">ملف JSON باسم فيه التاريخ، في التنزيلات جوّه My Income، وبيطلعلك خيار تشاركه. الملف ده هو نفسه اللي الاستعادة بتقراه.</div>' +
      '<div class="divider" style="margin:12px 0"></div>' +
      '<div class="section-title"><span>الاسترجاع</span></div>' +
      '<button class="btn block primary" data-action="restore-open" type="button">رجّع من نسخة</button>' +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.7">من ملف على الموبايل، أو من نسخة محفوظة على Drive. الاسترجاع بيضيف اللي مش موجود ويحدّث اللي موجود، ومش بيمسح حاجة.</div>' +
      '</div></section>' +

      '<section class="section fade-up d1">' +
      '<div class="card">' +
      '<div class="section-title"><span>ملفات ومزامنة</span></div>' +
      '<button class="btn block ghost" data-action="nav" data-view="export" type="button" style="margin-top:8px">تصدير CSV</button>' +
      '<div class="tiny muted" style="margin-top:6px">جدول للشهور والمصادر — للاطّلاع والحساب، مش نسخة احتياطية.</div>' +
      '<div class="divider"></div>' +
      '<button class="btn block ghost" data-action="refresh" type="button">حدّث البيانات من حسابك</button>' +
      refreshBlock(S) +
      '<button class="btn block ghost" data-action="nav" data-view="import" type="button" style="margin-top:8px">استيراد بيانات قديمة</button>' +
      '<button class="btn block ghost" data-action="marks-manager" type="button" style="margin-top:8px">علامات الشهور</button>' +
      '</div></section>' +

      '<section class="section fade-up d2">' +
      '<div class="card">' +
      '<div class="section-title"><span>التطبيق</span></div>' +
      '<button class="btn block ghost" data-action="merge-sources" type="button">دمج المصادر المكررة</button>' +
      '<div class="tiny muted" style="margin-top:6px">لو نفس المصدر ظهر أكتر من مرة، الزرار ده بيجمعهم في كارت واحد وبينقل كل مبالغهم — مش بيمسح رقم.</div>' +

      '<div class="kv"><span>الإصدار</span><span dir="ltr">' + esc((window.appBuildLabel ? window.appBuildLabel() : S.version) || '1.0.0') + '</span></div>' +
      '<div class="kv"><span>العملة</span><span>جنيه مصري (EGP)</span></div>' +
      '<div class="notice" style="margin-top:10px;line-height:1.8">' +
      'الدخل بيتسجل بالتفاصيل، والمصاريف رقم شهري واحد بتكتبه بنفسك. المصاريف مش بتتخلط مع الدخل في أي إجمالي. العلامات التعبيرية على الشهور مش بتدخل في أي حساب.' +
      '</div>' +
      '<div class="row between" style="margin-top:10px;gap:10px;align-items:center">' +
      '<span><b style="font-size:13px">قفل ببصمة الإصبع</b>' +
      '<div class="tiny muted" style="margin-top:3px">التطبيق يسأل البصمة قبل ما يفتح. لو الموبايل مفيهوش بصمة، بيفتح عادي.</div></span>' +
      '<button class="btn sm ' + (window.MY_INCOME_FP && window.MY_INCOME_FP() ? 'primary' : 'ghost') + '" data-action="toggle-fingerprint" type="button">' +
      (window.MY_INCOME_FP && window.MY_INCOME_FP() ? 'مقفول' : 'مفتوح') + '</button></div>' +
      '<button class="btn block ghost" data-action="install" type="button" style="margin-top:10px">تثبيت التطبيق على الشاشة</button>' +
      '<button class="btn block danger" data-action="sign-out" type="button" style="margin-top:10px">تسجيل الخروج</button>' +
      '</div></section>';
  }

  /* ============================ export ============================ */
  function exportView(S) {
    var years = C.yearOptions(S.entries, S.year);
    var scope = S.exportScope || 'year';

    return '<section class="section fade-up">' +
      '<h1 style="margin-bottom:12px">تصدير</h1>' +
      '<div class="card">' +
      '<div class="section-title"><span>اختار المدى</span></div>' +
      '<div class="chips" style="margin-bottom:12px">' +
      ['month', 'year', 'all'].map(function (k) {
        var label = k === 'month' ? 'شهر' : k === 'year' ? 'سنة' : 'كل البيانات';
        return '<button class="chip ' + (scope === k ? 'on' : '') + '" data-action="export-scope" data-scope="' + k + '" type="button">' + label + '</button>';
      }).join('') +
      '</div>' +
      (scope !== 'all' ?
        '<div class="field" style="margin-bottom:10px"><label>السنة</label><select data-input="export-year">' +
        years.map(function (y) { return '<option value="' + y + '"' + (y === S.year ? ' selected' : '') + '>' + y + '</option>'; }).join('') +
        '</select></div>' : '') +
      (scope === 'month' ?
        '<div class="field" style="margin-bottom:10px"><label>الشهر</label><select data-input="export-month">' +
        C.MONTHS_AR.map(function (n, i) { return '<option value="' + (i + 1) + '"' + ((i + 1) === S.month ? ' selected' : '') + '>' + n + '</option>'; }).join('') +
        '</select></div>' : '') +
      '<div class="notice warn">الملف فيه بيانات مالية شخصية. خليه على جهازك أو في مكان خاص بيك، ومتبعتوش لحد.</div>' +
      '<button class="btn primary block" data-action="do-export" type="button" style="margin-top:12px">نزّل ملف CSV</button>' +
      '<div class="small muted" style="margin-top:10px;line-height:1.7">الملف بيفتح في Excel بالعربي، وفيه التاريخ والمصدر والتفصيل والمبلغ والجهة والملاحظات، وفي آخره صف الإجمالي.</div>' +
      '</div></section>' +
      '<section class="section"><button class="btn block ghost" data-action="nav" data-view="settings" type="button">رجوع</button></section>';
  }

  /* ============================ monthly expense sheet ============================ */
  function expenseSheet(S, year, month) {
    var sum = C.monthSummary(S.entries, S.expenses, year, month);
    var rec = (S.expenses || []).filter(function (x) { return +x.year === +year && +x.month === +month; })[0];
    return '<div class="row between"><b>' + C.monthName(month) + ' ' + year + '</b>' +
      '<span class="small muted">دخل الشهر: ' + (sum.income === null ? 'لا توجد بيانات' : fmt(sum.income) + ' ج.م') + '</span></div>' +
      '<div class="field"><label for="expenseAmount">مصاريف الشهر (ج.م)</label>' +
      '<div class="amount-wrap">' +
      '<input class="amount-input" id="expenseAmount" type="text" inputmode="decimal" dir="ltr" placeholder="0" value="' +
      (rec ? esc(String(rec.amount)) : '') + '">' +
      '<span class="suffix">ج.م</span></div>' +
      '<span class="hint">رقم واحد للشهر كله — زي ما إنت بتحسبه، مش بنود.</span></div>' +
      '<div class="field"><label for="expenseNote">ملاحظة (اختياري)</label>' +
      '<textarea id="expenseNote" placeholder="مثال: مصاريف البيت والمواصلات">' + esc(rec ? rec.note || '' : '') + '</textarea></div>' +
      '<div class="notice">المصروف هنا مش بيتخصم من أي إجمالي دخل. الادخار بيتحسب لوحده، وبيظهر بس لما يكون للشهر دخل ومصروف.</div>' +
      '<button class="btn primary block" data-action="save-expense" data-year="' + year + '" data-month="' + month + '" type="button">حفظ المصاريف</button>' +
      (rec ? '<button class="btn ghost block" data-action="clear-expense" data-year="' + year + '" data-month="' + month + '" type="button">امسح مصاريف الشهر</button>' : '');
  }

  /* ============================ month marks sheet ============================ */
  function marksSheet(S, year, month) {
    var mark = (S.marks || []).filter(function (m) { return +m.year === +year && +m.month === +month; })[0];
    var picked = mark && mark.symbols ? mark.symbols.slice() : [];
    var st = C.stats(S.entries, year);
    var mTotal = st.months[month - 1] ? st.months[month - 1].total : null;
    var suggest = C.markSuggestion(mTotal, st.average);

    return '<div class="notice" style="line-height:1.8">هتحفظ على: <b>' + C.monthName(month) + ' ' + year + '</b></div>' +
      '<div class="row between"><b>' + C.monthName(month) + ' ' + year + '</b>' +
      '<span class="small muted">' + (mTotal == null ? 'لا توجد بيانات' : fmt(mTotal) + ' ج.م') + '</span></div>' +
      (suggest ? '<div class="notice warn">دخل الشهر ده أعلى من متوسط شهورك في ' + year + '. تحب تحطله علامة؟ (اقتراح بس — مش هيتحفظ غير لما توافق)</div>' : '') +
      '<div class="field"><label>الرموز</label>' +
      '<div class="chips" style="flex-wrap:wrap" id="markPicker">' +
      C.MARK_SYMBOLS.map(function (id) {
        var on = C.markIds(picked).indexOf(id) !== -1;
        return '<button type="button" class="chip mark-chip' + (on ? ' on' : '') + '" data-action="toggle-symbol" data-symbol="' + esc(id) + '" aria-label="' + esc(id) + '">' +
          C.markSvg(id, 20) + '</button>';
      }).join('') +
      '</div>' +
      '<span class="hint">تقدر تختار أكتر من رمز للشهر الواحد.</span></div>' +
      '<div class="field"><label for="markNote">ملاحظة (اختياري)</label>' +
      '<textarea id="markNote" placeholder="مثال: شهر عمليات كتير">' + esc(mark ? mark.note || '' : '') + '</textarea></div>' +
      '<div class="notice">الرموز والملاحظات للعرض بس — مش بتأثر على أي إجمالي أو حساب.</div>' +
      '<button class="btn primary block" data-action="save-marks" data-year="' + year + '" data-month="' + month + '" type="button">حفظ العلامات</button>' +
      (mark ? '<button class="btn ghost block" data-action="clear-marks" data-year="' + year + '" data-month="' + month + '" type="button">مسح علامات الشهر</button>' : '');
  }

  function marksManager(S) {
    var years = C.yearOptions(S.entries, S.year);
    var marked = (S.marks || []).slice().sort(function (a, b) {
      if (+b.year !== +a.year) return +b.year - +a.year;
      return +b.month - +a.month;
    });
    return '<div class="field"><label>اختار شهر تحطله علامة</label>' +
      '<div class="row" style="gap:8px">' +
      '<select id="markYear" style="flex:1">' + years.map(function (y) {
        return '<option value="' + y + '"' + (y === S.year ? ' selected' : '') + '>' + y + '</option>';
      }).join('') + '</select>' +
      '<select id="markMonth" style="flex:1">' + C.MONTHS_AR.map(function (n, i) {
        return '<option value="' + (i + 1) + '"' + ((i + 1) === S.month ? ' selected' : '') + '>' + n + '</option>';
      }).join('') + '</select>' +
      '</div></div>' +
      '<button class="btn primary block" data-action="open-marks" type="button">افتح العلامات</button>' +
      '<div class="divider"></div>' +
      '<div class="section-title"><span>شهور عليها علامات</span></div>' +
      (marked.length ? marked.map(function (m) {
        return '<div class="kv"><span>' + C.monthName(+m.month) + ' ' + m.year + ' ' + C.markHtml(m.symbols || []) + '</span>' +
          '<button class="btn sm ghost" data-action="edit-marks" data-year="' + m.year + '" data-month="' + m.month + '" type="button">تعديل</button></div>';
      }).join('') : '<div class="small muted">لسه مفيش شهور عليها علامات.</div>');
  }

  V.entry = entry;
  /* ======================= one source, one screen ======================= */
  /* He opens a source and types what came in that day. The screen adds the day up
     and the month up, and that month figure is the same record the totals use, so
     it lands in the total income by itself. */
  function dailySource(S) {
    var s = (S.sources || []).filter(function (x) { return String(x.id) === String(S.openSource); })[0];
    if (!s) return '<section class="section"><div class="card"><div class="empty"><p>المصدر مش موجود.</p></div></div></section>';
    var my = +S.sheetYear || S.monthView.year;
    var mm = +S.sheetMonth || S.monthView.month;
    var ms = C.monthSummary(S.entries, S.expenses, my, mm);
    var income = ms.income || 0;
    var mine = (S.entries || []).filter(function (e) { return String(e.source_id) === String(s.id); });
    var inMonth = mine.filter(function (e) {
      var d = C.dateOf(e) || '';
      return d.slice(0, 4) === String(my) && +d.slice(5, 7) === mm;
    });
    var monthTotal = 0;
    inMonth.forEach(function (e) { monthTotal += C.num(e.amount) || 0; });
    monthTotal = C.round2(monthTotal);
    var share = (monthTotal && income) ? Math.round((monthTotal / income) * 100) : 0;

    var days = {};
    inMonth.forEach(function (e) {
      var d = C.dateOf(e) || (my + '-' + ('0' + mm).slice(-2) + '-01');
      (days[d] = days[d] || []).push(e);
    });
    var dayKeys = Object.keys(days).sort().reverse();
    var pad2 = function (n) { return ('0' + n).slice(-2); };
    var lastDay = new Date(my, mm, 0).getDate();
    var minD = my + '-' + pad2(mm) + '-01';
    var maxD = my + '-' + pad2(mm) + '-' + pad2(lastDay);
    var todayISO = C.todayISO();
    var dflt = todayISO.slice(0, 7) === my + '-' + pad2(mm) ? todayISO : minD;
    var today = C.todayISO();

    var dayRows = dayKeys.map(function (k) {
      var list = days[k].slice().sort(function (a, b) { return String(a.id) < String(b.id) ? -1 : 1; });
      var sum = 0;
      list.forEach(function (e) { sum += C.num(e.amount) || 0; });
      var label = (+k.slice(8, 10)) + ' ' + C.monthName(mm) + (k === today ? ' · النهاردة' : '');
      /* Every amount carries its own delete control, even when it is the only
         one on that day: he looked for the × on a single entry and there was
         none, because the chips only appeared from two entries up. */
      var trash = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" ' +
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>';
      return '<div class="day-row">' +
        '<div class="day-head"><span class="day-date">' + label + '</span>' +
        '<b class="day-sum">' + fmt(C.round2(sum)) + '</b></div>' +
        '<div class="day-chips">' + list.map(function (e) {
          return '<span class="amt-chip">' + fmt(e.amount) +
            (e.detail ? '<i>' + esc(e.detail) + '</i>' : '') +
            '<button class="chip-del" type="button" data-action="del-entry" data-id="' + esc(e.id) + '" aria-label="امسح ' + fmt(e.amount) + ' ج.م">' + trash + '</button></span>';
        }).join('') + '</div></div>';
    }).join('');

    return '<section class="section fade-up">' +
      '<div class="hero-total">' +
      '<div class="ht-head"><span class="swatch" style="width:12px;height:12px;border-radius:4px;background:' + esc(s.color) + '"></span>' +
      esc(C.displayName(s.name)) + '<span class="ht-month">' + C.monthName(mm) + ' ' + my + '</span></div>' +
      '<div class="ht-amt">' + (monthTotal ? fmt(monthTotal) : '—') + '</div>' +
      '<div class="ht-cur">ج.م</div>' +
      '<div class="ht-sub">' + (monthTotal
        ? (share ? share + '٪ من دخل ' + C.monthName(mm) : 'إجمالي ' + C.monthName(mm))
        : 'مفيش مبالغ في ' + C.monthName(mm)) + '</div>' +
      '</div>' +

      '<div class="card" style="margin-top:12px">' +
      '<div class="section-title"><span>ضيف مبلغ</span></div>' +
      '<div class="src-add">' +
      '<input id="srcAmt" class="src-amt" type="text" inputmode="decimal" dir="ltr" placeholder="المبلغ" aria-label="المبلغ">' +
      '<div class="src-add-row">' +
      '<input id="srcDate" class="src-date" type="date" value="' + dflt + '" min="' + minD + '" max="' + maxD + '" aria-label="التاريخ">' +
      '<button class="btn primary src-add-btn" data-action="src-add" type="button">ضيف</button>' +
      '</div></div></div>' +

      '<div class="card" style="margin-top:12px">' +
      '<div class="section-title"><span>أيام ' + C.monthName(mm) + '</span>' +
      '<span class="tiny muted">' + fmt(monthTotal) + ' ج.م</span></div>' +
      (dayRows || '<div class="empty-day">لسه مفيش مبالغ في ' + C.monthName(mm) + '. اكتب أول مبلغ فوق.</div>') +
      '</div>' +

      '<button class="btn danger block" data-action="del-source" data-id="' + esc(s.id) + '" type="button" style="margin-top:14px">حذف المصدر</button>' +
      (mine.length > dayKeys.length ? '<div class="tiny muted" style="margin-top:10px;text-align:center">فيه مبالغ لـ ' + esc(C.displayName(s.name)) +
        ' في شهور تانية — كلها محفوظة وبتظهر في شهرها.</div>' : '') +
      '</section>';
  }

  V.dailySource = dailySource;

  V.sources = sources;
  V.sourcePage = sourcePage;
  V.settings = settings;
  /* the old Drive screen is gone: the route shows the settings section */
  V.driveBackups = function () { return ''; };
  V.exportView = exportView;
  V.marksSheet = marksSheet;
  V.expenseSheet = expenseSheet;
  V.marksManager = marksManager;
  V.detailOptions = detailOptions;
})(typeof window !== 'undefined' ? window : globalThis);
