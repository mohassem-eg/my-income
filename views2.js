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
    var monthIncome = sheet.subtotal || 0;
    var pctOf = function (part, whole) { return whole ? Math.round((part / whole) * 100) : 0; };
    var blockFor = {};
    (sheet.blocks || []).forEach(function (b) { blockFor[String(b.source.id)] = b; });
    var values = S.sheetBoxes || {};
    var rows = C.sortSources(S.sources).map(function (s) {
      var mine = (S.details || []).filter(function (d) { return String(d.source_id) === String(s.id); });
      var count = S.entries.filter(function (e) { return String(e.source_id) === String(s.id); }).length;
      var total = st.bySource[String(s.id)] || 0;
      var block = blockFor[String(s.id)];
      var monthTotal = block ? block.total : 0;
      var pins = (S.pins && S.pins[String(s.id)]) || {};
      var entryBlock = block ? '<div class="ml-table src-entry">' +
        block.lines.map(function (l) {
          var on = Object.prototype.hasOwnProperty.call(pins, C.pinKey(l.label));
          return '<div class="src-line">' + V.amountInput(l, values, s, (S.extraBoxes || {})[l.key] || 0) +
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
      var open = false;
      var chipCount = mine.length;
      var shareTxt = (monthTotal && monthIncome) ? pctOf(monthTotal, monthIncome) + '٪' : '';
      var tile = '<button class="src-tile" data-action="src-open" data-id="' + esc(s.id) + '" type="button">' +
        '<span class="st-bar" style="background:' + esc(s.color) + '"></span>' +
        '<span class="st-name">' + esc(C.displayName(s.name)) + '</span>' +
        '<span class="st-amt">' + (monthTotal ? fmt(monthTotal) : '—') + '</span>' +
        '<span class="st-sub">' + C.monthName(mm) + (shareTxt ? ' · ' + shareTxt : '') + '</span>' +
        (chipCount ? '<span class="st-chip">' + chipCount + ' تفصيل</span>' : '<span class="st-chip muted">بدون تفاصيل</span>') +
        '</button>';
      if (!open) return tile;
      return '<div class="src-card open">' + tile +
        '<div class="row between" style="margin-top:10px">' +
        '<div class="row" style="gap:9px;min-width:0">' +
        '<span class="swatch" style="width:12px;height:12px;border-radius:4px;background:' + esc(s.color) + '"></span>' +
        '<div style="min-width:0">' +
        '<div class="sc-name" style="font-weight:900;font-size:16.5px">' + esc(C.displayName(s.name)) + (s.is_default ? ' <span class="tiny muted">· أساسي</span>' : '') + '</div>' +
        '<div class="tiny muted sc-sub" style="font-size:12.5px">' + count + ' سجل · ' + fmt(total) + ' ج.م في ' + S.year + '</div>' +
        '</div></div>' +
        '<div class="row" style="gap:6px">' +
        '<button class="icon-btn sm" data-action="edit-details" data-id="' + esc(s.id) + '" type="button" aria-label="التفاصيل الفرعية">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h10M4 17h7"/></svg></button>' +
        (s.is_default ? '' :
          '<button class="icon-btn sm" data-action="rename-source" data-id="' + esc(s.id) + '" type="button" aria-label="تغيير الاسم">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>' +
          '<button class="icon-btn sm" data-action="color-source" data-id="' + esc(s.id) + '" type="button" aria-label="اللون">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="9.5" r="1.4" fill="currentColor"/><circle cx="15" cy="9.5" r="1.4" fill="currentColor"/><circle cx="9.5" cy="15" r="1.4" fill="currentColor"/></svg></button>' +
          '<button class="icon-btn sm" data-action="del-source" data-id="' + esc(s.id) + '" type="button" aria-label="حذف">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg></button>') +
        '</div></div>' +
        entryBlock +
        (mine.length ? '<div style="margin-top:9px">' + mine.map(function (d) {
          return '<span class="detail-chip">' + esc(C.canonDetail(d.name)) +
            '<button type="button" data-action="del-detail" data-id="' + esc(d.id) + '" aria-label="حذف التفصيل">×</button></span>';
        }).join('') + '</div>' : '') +
        '</div>';
    }).join('');

    var years = C.yearOptions(S.entries, my);
    return '<section class="section fade-up">' +
      V.printBar('مصادر الدخل', C.monthName(mm) + ' ' + my) +
      '<div class="section-title"><span>مصادر الدخل</span><span class="tiny muted">' + S.sources.length + ' مصدر</span></div>' +
      '<div class="card" style="margin-bottom:12px">' +
      '<div class="tiny muted" style="margin-bottom:8px">بتسجّل في شهر</div>' +
      '<div class="row" style="gap:8px">' +
      '<select data-input="src-month" style="flex:1">' +
      C.MONTHS_AR.map(function (n, i) {
        return '<option value="' + (i + 1) + '"' + ((i + 1) === mm ? ' selected' : '') + '>' + n + '</option>';
      }).join('') + '</select>' +
      '<select data-input="src-year" style="flex:1">' +
      years.map(function (y) { return '<option value="' + y + '"' + (y === my ? ' selected' : '') + '>' + y + '</option>'; }).join('') +
      '</select></div></div>' +
      '<div class="src-grid">' + rows + '</div>' +
      '<div class="card grand-total" style="margin-top:12px">' +
      '<div class="row between"><span>إجمالي ' + C.monthName(mm) + ' ' + my + '</span>' +
      '<b id="srcGrand">' + (monthIncome ? fmt(monthIncome) : '—') + ' ج.م</b></div></div>' +
      '<button class="btn primary block" data-action="save-sheet" type="button" style="margin-top:12px">احفظ ' + C.monthName(mm) + ' ' + my + '</button>' +
      '<div class="notice" style="margin-top:12px">المصادر الستة الأساسية أسماؤها ثابتة زي ما اتفقنا. أي مصدر تضيفه إنت تقدر تغيّر اسمه ولونه أو تمسحه.</div>' +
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
        '<div class="src-line">' + V.amountInput(l, values, s, (S.extraBoxes || {})[l.key] || 0) +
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
  function driveBlock() {
    var st = (window.Drive && Drive.status) ? Drive.status() : { connected: false };
    if (!st.connected) {
      return '<button class="btn block primary" data-action="drive-connect" type="button"' +
        (st.busy || st.connecting ? ' disabled' : '') + '>' +
        (st.busy || st.connecting ? 'بستنى جوجل…' : 'اربط Google Drive') + '</button>' +
        '<div class="tiny muted" style="margin-top:8px;line-height:1.8">تدوس مرة واحدة وتوافق على حسابك، وبعد كده التطبيق بيحفظ نسخة لوحده في Drive بعد أي تعديل — ملف واحد بتاريخه، وآخر ٥ نسخ بس. لو النت قطع أو Drive رفض، الحفظ على السيرفر بيكمّل عادي والنسخة بتتحاول تاني بعدين.</div>' +
        '<div class="tiny muted" style="margin-top:8px;line-height:1.8">لازم يكون فيه حساب جوجل متضاف على الجهاز نفسه. لو مفيش، ضيفه من إعدادات الأندرويد ← الحسابات ← Google. ومن غير حساب، الطريق التاني: صدّر ملف JSON من «المشاركة وتصدير البيانات» وارجعه بـ «رجّع نسختك».</div>' +
        '<button class="btn block ghost" data-action="nav" data-view="drive" type="button" style="margin-top:10px">النسخ على Drive</button>';
    }
    var when = '';
    if (st.lastAt) {
      var d = new Date(st.lastAt);
      when = 'آخر نسخة: ' + U.clock(d) + ' — <bdi dir="ltr">' + esc(st.lastName || '') + '</bdi>';
    } else {
      when = 'متصل — لسه مفيش نسخة اتحفظت.';
    }
    var known = (window.Drive && Drive.knownEmail) ? Drive.knownEmail() : null;
    return '<div class="kv"><span>الحالة</span><span>متصل</span></div>' +
      '<div class="kv"><span>الحساب</span><span><bdi dir="ltr">' + esc(known || st.email || '—') + '</bdi></span></div>' +
      '<div class="small muted" style="margin-top:6px;line-height:1.8">' + when + '</div>' +
      (st.lastError ? '<div class="notice warn" style="margin-top:8px">' + esc(st.lastError) + '</div>' : '') +
      (st.busy ? '<div class="tiny muted" style="margin-top:6px">بينسخ دلوقتي…</div>' : '') +
      (st.connecting ? '<div class="notice" style="margin-top:8px">بستنى تسجيل جوجل… لو مفيش حاجة ظهرت، استنى شوية وهتلاقي رسالة بتقول إيه اللي حصل.</div>' : '') +
      '<div class="tiny muted" style="margin-top:6px;line-height:1.8">دي النسخة اللي بتتحفظ لوحدها بعد أي تعديل. لو عايز نسخة دلوقتي، الزرار ده.</div>' +
      '<button class="btn block primary" data-action="drive-backup" type="button" style="margin-top:8px">نسخة على Drive الآن</button>' +
      '<button class="btn block ghost" data-action="nav" data-view="drive" type="button" style="margin-top:10px">النسخ على Drive</button>' +
      '<button class="btn block ghost" data-action="drive-connect" type="button" style="margin-top:8px">بدّل الحساب</button>' +
      '<button class="btn block ghost" data-action="drive-disconnect" type="button" style="margin-top:8px">افصل Drive</button>';
  }

  /* What the last «تحديث من السيرفر» actually did. It stays on the screen, so a
     failure cannot look like a button that does nothing. */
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

  function driveBackupsView(S) {
    var st = (window.Drive && Drive.status) ? Drive.status() : { connected: false };
    var list = S.driveList || { loading: false, error: '', items: [] };
    var head = '<section class="section fade-up">' +
      '<div class="card">' +
      '<div class="section-title"><span>النسخ على Drive</span>' +
      '<span class="small muted">' + (list.items.length ? list.items.length + ' نسخة' : '') + '</span></div>';

    if (!st.connected) {
      return head +
        '<div class="empty">' + V.sun(48) + '<h3>Drive مش مربوط</h3>' +
        '<p>اربط Google Drive الأول من الإعدادات، وبعدها هتقدر تشوف النسخ اللي اتحفظت، تختار اللي يفضل، وتمسح الباقي.</p></div>' +
        '<button class="btn primary block" data-action="drive-connect" type="button">اربط Google Drive</button>' +
        '</div></section>';
    }

    var body;
    if (list.loading) {
      body = '<div class="tiny muted" style="margin-top:10px">بجيب النسخ من Drive…</div>' +
        '<div class="skeleton" style="margin-top:12px"></div><div class="skeleton" style="margin-top:8px;width:70%"></div>';
    } else if (list.error) {
      body = '<div class="notice warn" style="margin-top:10px;line-height:1.8">' + esc(list.error) + '</div>' +
        '<button class="btn ghost block" data-action="drive-list" type="button" style="margin-top:10px">جرّب تاني</button>';
    } else if (!list.items.length) {
      body = '<div class="empty">' + V.sun(48) + '<h3>مفيش نسخ لسه</h3>' +
        '<p>أول ما تحفظ نسخة (تلقائي أو بالزرار) هتظهر هنا.</p></div>';
    } else {
      body = list.items.map(function (f) {
        var d = new Date(f.at);
        var when = U.clock(f.at) + (isNaN(d.getTime()) ? '' : '');
        return '<div class="bk-row">' +
          '<div class="bk-top">' +
          '<b class="bk-name" dir="ltr">' + esc(f.name) + '</b>' +
          (f.keep ? '<span class="bk-keep">مختارة تفضل</span>' : '') +
          '</div>' +
          '<div class="bk-meta">' + when + (f.size ? ' · ' + kb(f.size) : '') + '</div>' +
          '<div class="bk-acts">' +
          '<button class="btn sm" data-action="drive-restore" data-id="' + esc(f.id) + '" data-name="' + esc(f.name) + '" type="button">رجّعها</button>' +
          '<button class="btn sm ghost" data-action="drive-keep" data-id="' + esc(f.id) + '" data-on="' + (f.keep ? '0' : '1') + '" type="button">' +
          (f.keep ? 'شيل الاختيار' : 'خليها') + '</button>' +
          '<button class="btn sm ghost danger" data-action="drive-del" data-id="' + esc(f.id) + '" data-name="' + esc(f.name) + '" type="button">امسحها</button>' +
          '</div>' +
          '</div>';
      }).join('');
    }

    return head + body +
      '<div class="tiny muted" style="margin-top:12px;line-height:1.8">التطبيق بيحفظ آخر ٥ نسخ لوحده. اللي تختار «خليها» مش بيتمسح حتى لو بقى أقدم من الخمسة.</div>' +
      '<button class="btn ghost block" data-action="drive-list" type="button" style="margin-top:10px">حدّث القايمة</button>' +
      '</div></section>';
  }

  /* When the phone last took its own copy, and what is in it. The copy is
     automatic, so the screen has to show that it happened rather than a button. */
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
      '<button class="btn block ghost" data-action="check-update" type="button">تحقق من وجود تحديث</button>' +
      (S.updateOffer && S.updateOffer.entry
        ? '<div class="notice" style="margin-top:8px">فيه نسخة أحدث (' + esc(String(S.updateOffer.entry.version || '')) + ') على الموقع.<br><button class="btn primary block" data-action="do-update" type="button" style="margin-top:8px">نزّل وثبّت</button></div>'
        : '<div class="tiny muted" style="margin-top:6px">التحديث بيتنزّل من نفس المكان اللي كل نسخة بتحدّث منه، وبيتثبّت بمثبّت أندرويد.</div>') +
      '<div class="kv"><span>الإصدار</span><span>' + esc(S.version || '1.0.0') + '</span></div>' +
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

    return '<div class="row between"><b>' + C.monthName(month) + ' ' + year + '</b>' +
      '<span class="small muted">' + (mTotal == null ? 'لا توجد بيانات' : fmt(mTotal) + ' ج.م') + '</span></div>' +
      (suggest ? '<div class="notice warn">دخل الشهر ده أعلى من متوسط شهورك في ' + year + '. تحب تحطله علامة؟ (اقتراح بس — مش هيتحفظ غير لما توافق)</div>' : '') +
      '<div class="field"><label>الرموز</label>' +
      '<div class="chips" style="flex-wrap:wrap" id="markPicker">' +
      C.MARK_SYMBOLS.map(function (sym) {
        return '<button type="button" class="chip ' + (picked.indexOf(sym) !== -1 ? 'on' : '') + '" data-action="toggle-symbol" data-symbol="' + esc(sym) + '">' + sym + '</button>';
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
        return '<div class="kv"><span>' + C.monthName(+m.month) + ' ' + m.year + ' ' + esc((m.symbols || []).join(' ')) + '</span>' +
          '<button class="btn sm ghost" data-action="edit-marks" data-year="' + m.year + '" data-month="' + m.month + '" type="button">تعديل</button></div>';
      }).join('') : '<div class="small muted">لسه مفيش شهور عليها علامات.</div>');
  }

  V.entry = entry;
  V.sources = sources;
  V.sourcePage = sourcePage;
  V.settings = settings;
  V.driveBackups = driveBackupsView;
  V.exportView = exportView;
  V.marksSheet = marksSheet;
  V.expenseSheet = expenseSheet;
  V.marksManager = marksManager;
  V.detailOptions = detailOptions;
})(typeof window !== 'undefined' ? window : globalThis);
