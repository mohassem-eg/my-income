/* My Income — application shell: state, routing, auth, data, actions. */
(function () {
  'use strict';

  var C = window.Core, DB = window.DB, U = window.UI, V = window.Views;
  var CFG = window.MY_INCOME_CONFIG || {};
  var APP_VERSION = '2.15.0';

  /* Which sources repeat their numbers into a new month. Kept on this phone, per
     account: nothing is written to the server until he saves a month. */
  function pinStoreKey() { return 'mi.pins.' + ((S.user && S.user.id) || 'anon'); }
  /* A `pinned` flag left on the server by an earlier build (with no amounts
     behind it) used to make every number in that source repeat into the next
     month. One pass clears those flags; a real pin keeps its own flag. */
  function reconcilePins() {
    if (!S.user || !S.sources || !S.sources.length) return;
    var flag = 'mi.pins.clean.v1.' + S.user.id;
    if (localStorage.getItem(flag)) return;
    var stale = (S.sources || []).filter(function (s) {
      var tpl = (S.pins || {})[String(s.id)];
      return s.pinned && !(tpl && Object.keys(tpl).length);
    });
    if (!stale.length) { localStorage.setItem(flag, '1'); return; }
    S.sources = S.sources.map(function (s) {
      return stale.some(function (x) { return String(x.id) === String(s.id); })
        ? Object.assign({}, s, { pinned: false }) : s;
    });
    Promise.all(stale.map(function (s) {
      return DB.updateSource(s.id, { pinned: false }).catch(function () {});
    })).then(function () { localStorage.setItem(flag, '1'); });
  }

  function loadPins() {
    try { S.pins = JSON.parse(localStorage.getItem(pinStoreKey()) || '{}') || {}; }
    catch (e) { S.pins = {}; }
  }
  function savePins() {
    try { localStorage.setItem(pinStoreKey(), JSON.stringify(S.pins || {})); } catch (e) {}
  }
  var CACHE_PREFIX = 'mi.cache.v1.';

  var view = document.getElementById('view');
  var tabs = document.getElementById('tabs');
  var topbarActions = document.getElementById('topbarActions');
  var banners = document.getElementById('banners');

  var S = {
    status: 'boot',            /* setup | auth | loading | ready | stale | error */
    user: null, email: '',
    sources: [], details: [], entries: [], marks: [], expenses: [],
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    view: 'landing',
    monthView: { year: new Date().getFullYear(), month: new Date().getMonth() + 1 },
    hidden: [], q: '', focusId: '',
    loadedAt: null, errorText: '',
    refresh: { at: null, ok: null, text: '', raw: '' },
    driveList: { loading: false, error: '', items: [] },
    driveAsk: null,
    authMode: 'in', authEmail: '', authError: '', authBusy: false,
    draft: null, draftErrors: {}, saving: false, saveError: '',
    exportScope: 'year', version: APP_VERSION,
    zakat: { ready: true, years: [], payments: [] }, zakatYear: null, newVersion: null,
    expItems: { ready: true, items: [] }, expYear: null, expMonth: null,
    markDraft: null, keepSel: null, keepText: '',
    sheetYear: new Date().getFullYear(), sheetMonth: new Date().getMonth() + 1,
    sheetValues: {}, reportTab: 'monthly'
  };

  /* ------------------------------------------------------------------ helpers */
  function online() { return navigator.onLine !== false; }

  /* ---------------- fingerprint lock ----------------
     The app opens locked when he turned the lock on and the phone can actually
     ask for a fingerprint. Anything that stops the prompt from running opens the
     app instead: the lock is never the reason he cannot get in. */
  var FP_KEY = 'mi-fingerprint';
  function fpWanted() { try { return localStorage.getItem(FP_KEY) === '1'; } catch (e) { return false; } }
  function fpSet(on) { try { localStorage.setItem(FP_KEY, on ? '1' : '0'); } catch (e) {} }
  function fpAvailable() {
    try { return !!(window.MIAndroid && window.MIAndroid.fingerprintAvailable && window.MIAndroid.fingerprintAvailable()); }
    catch (e) { return false; }
  }
  function fpAsk() {
    try {
      if (window.MIAndroid && window.MIAndroid.askFingerprint) { window.MIAndroid.askFingerprint(); return true; }
    } catch (e) {}
    return false;
  }

  /* the native side answers here: ok opens, unavailable opens too (never lock
     him out), anything else keeps the app closed with a retry */
  window.MIFingerprint = {
    done: function (result) {
      var r = String(result || '');
      if (r === 'ok' || r === 'unavailable') {
        S.locked = false;
        S.fpError = '';
        render();
        return;
      }
      S.fpError = (r === 'cancelled') ? 'لازم البصمة عشان تفتح التطبيق.' : 'البصمة مش متطابقة. جرّب تاني.';
      render();
    }
  };

  window.MY_INCOME_FP = fpWanted;

  function lockView() {
    return '<div class="lock-screen" style="position:fixed;inset:0;z-index:90;display:flex;flex-direction:column;' +
      'align-items:center;justify-content:center;gap:14px;padding:28px;text-align:center;background:#0e1116">' +
      '<div style="font-size:46px;line-height:1">🔒</div>' +
      '<h2 style="margin:0;color:#fff">دخلي</h2>' +
      '<p style="max-width:280px;line-height:1.8;color:#aab4c0;font-size:14px;margin:0">التطبيق مقفول بالبصمة. حط إصبعك عشان تفتح.</p>' +
      (S.fpError ? '<div class="notice warn" style="max-width:300px">' + U.esc(S.fpError) + '</div>' : '') +
      '<button class="btn primary block" data-action="fp-retry" type="button" style="max-width:280px">افتح بالبصمة</button>' +
      '</div>';
  }

  /* The version of the shape of the data on this phone. It only ever goes up: a
     build that finds a newer number than it knows does not lower it, so data
     written by a newer copy is never treated as an older shape. */
  var SCHEMA = 3;
  function guardSchema() {
    var KEY = 'mi-schema';
    var was = 0;
    try { was = parseInt(localStorage.getItem(KEY) || '0', 10) || 0; } catch (e) { was = 0; }
    if (was > SCHEMA) { S.schemaAhead = was; return; }
    try { localStorage.setItem(KEY, String(SCHEMA)); } catch (e) {}
  }

  function cacheKey() { return CACHE_PREFIX + (S.user ? S.user.id : 'anon'); }

  function saveCache() {
    try {
      localStorage.setItem(cacheKey(), JSON.stringify({
        sources: S.sources, details: S.details, entries: S.entries, marks: S.marks,
        expenses: S.expenses, loadedAt: S.loadedAt,
        zakat: S.zakat || null, notes: S.notes || null, expItems: S.expItems || null, pins: S.pins || null
      }));
      try { localStorage.setItem('mi-last-cache', cacheKey()); } catch (e) {}
    } catch (e) {}
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(cacheKey());
      if (!raw) return null;
      var d = JSON.parse(raw);
      if (!d || !Array.isArray(d.entries)) return null;
      return d;
    } catch (e) { return null; }
  }

  function applyData(d) {
    if (d.zakat) S.zakat = d.zakat;
    if (d.notes) S.notes = d.notes;
    if (d.expItems) S.expItems = d.expItems;
    if (d.pins) S.pins = d.pins;
    S.sources = C.paintSources(C.sortSources(d.sources || []));
    S.details = d.details || [];
    S.entries = d.entries || [];
    S.marks = d.marks || [];
    S.expenses = d.expenses || [];
    S.loadedAt = d.loadedAt || new Date().toISOString();
  }

  /* ------------------------------------------------------------------ deep links
     The phone's back button moves between screens instead of leaving the app. */
  var HASH_LOCK = false;
  var HASH_READY = false;

  function parseHash() {
    HASH_READY = true;
    var h = String(location.hash || '').replace(/^#/, '');
    if (!h) return false;
    var parts = h.split('/');
    if (parts[0] === 'month' && parts[1] && parts[2]) {
      S.monthView = { year: +parts[1], month: +parts[2] };
      S.year = +parts[1]; S.month = +parts[2];
      S.view = 'month';
      return true;
    }
    if (['landing', 'notes', 'source', 'home', 'dash', 'months', 'sources', 'settings', 'export', 'import', 'zakat', 'expenses', 'entry', 'sheet', 'reports', 'drive'].indexOf(parts[0]) !== -1) {
      S.view = parts[0];
      return true;
    }
    return false;
  }

  function setHash() {
    if (!S.user || !HASH_READY) return;
    var h = S.view === 'month' ? 'month/' + S.monthView.year + '/' + S.monthView.month : S.view;
    var target = '#' + h;
    if (location.hash === target) return;
    HASH_LOCK = true;
    try { location.hash = target; } catch (e) {}
    setTimeout(function () { HASH_LOCK = false; }, 0);
  }

  /* ------------------------------------------------------------------ render */
  function render() {
    if (S.locked) {
      view.innerHTML = lockView();
      tabs.hidden = true;
      topbarActions.innerHTML = '';
      return;
    }
    var html = '';
    var signedIn = !!S.user;

    /* Nothing is allowed to leave the screen blank: a view that throws falls back
       to the home screen, and only a home screen that also throws shows a card
       that says what happened. His data is never touched here. */
    try {
    if (S.status === 'setup') {
      html = V.setup();
      tabs.hidden = true;
      topbarActions.innerHTML = '';
    } else if (S.status === 'auth' && (!signedIn || S.localOnly)) {
      /* the sign-in screen is shown only when he asks for it from الإعدادات,
         and it opens from a local session too — that is where an account is
         connected to a phone that has been used with none */
      html = V.auth(S);
      tabs.hidden = true;
      topbarActions.innerHTML = '';
    } else {
      tabs.hidden = true;
      topbarActions.innerHTML =
        '<button class="icon-btn" data-action="refresh" type="button" aria-label="تحديث">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg></button>';

      var INNER = { source: 1, month: 1, months: 1, entry: 1, export: 1, drive: 1 };
      if (S.status === 'loading' && !S.entries.length && !S.sources.length) html = loadingView();
      else if (S.status === 'error' && !S.entries.length) html = errorView();
      else {
        switch (S.view) {
          case 'landing': html = V.landing(S); break;
          case 'notes': html = V.notes(S); break;
          case 'source': html = V.dailySource(S); break;
          case 'months': html = V.months(S); break;
          case 'month': html = V.monthDetails(S); break;
          case 'sheet': html = V.monthSheet(S); break;
          case 'reports': html = V.reports(S); break;
          case 'entry': html = V.entry(S); break;
          case 'sources': html = V.sources(S); break;
          case 'settings': html = V.settings(S); break;
          case 'share': html = V.shareData(S); break;
          case 'export': html = V.exportView(S); break;
          case 'import': html = V.importView(S); break;
          case 'zakat': html = V.zakatView(S); break;
          case 'expenses': html = V.expensesView(S); break;
          case 'drive': html = V.settings(S); break;
          default: html = V.home(S);
        }
        html += V.tabbar(S);
        if (INNER[S.view]) {
          html = '<div class="backbar"><button class="btn ghost sm" data-action="back" type="button">' +
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" ' +
            'stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-inline-end:4px">' +
            '<path d="M15 6l-6 6 6 6"/></svg>رجوع</button></div>' + html;
        }
      }
    }

    } catch (err) {
      noteViewError(err);
      if (S.view !== 'landing') {
        S.view = 'landing';
        try {
          html = V.landing(S);
          tabs.hidden = true;
          topbarActions.innerHTML = '';
        } catch (e2) {
          noteViewError(e2);
          html = viewErrorView(e2);
        }
      } else {
        html = viewErrorView(err);
      }
    }

    view.innerHTML = html;
    try {
      renderBanners();
      updateTabs();
      U.runCountUps(view);
    } catch (e3) { noteViewError(e3); }
    if (S.focusId) {
      var el = document.getElementById(S.focusId);
      if (el) {
        el.focus();
        if (el.setSelectionRange && typeof el.value === 'string') {
          try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {}
        }
      }
    }    centerSelectedChip();
    setHash();
  }

  /* Keep the chosen year/month chip visible on a narrow phone. */
  function centerSelectedChip() {
    var chip = view.querySelector('.chips .chip.on');
    if (!chip) return;
    try { chip.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {}
  }

  /* The screen that replaces a blank one. Short, in his words, and it says the one
     thing that matters: nothing was deleted. */
  function viewErrorView(err) {
    var msg = String((err && err.message) || err || '');
    return '<section class="section"><div class="card">' +
      '<div class="empty">' + V.sun(56) + '<h3>حصل خطأ في عرض الصفحة</h3>' +
      '<p>بياناتك على الجهاز زي ما هي، ومفيش حاجة اتمسحت.</p></div>' +
      '<div class="tiny muted" style="direction:ltr;text-align:left;margin:6px 0 14px;word-break:break-word">' +
      U.esc(msg) + '</div>' +
      '<button class="btn primary block" data-action="refresh" type="button">جرّب تاني</button>' +
      '<button class="btn ghost block" data-action="nav" data-view="settings" type="button" style="margin-top:8px">الإعدادات</button>' +
      '</div></section>';
  }

  /* The same record the page-error sheet reads, so this failure can be sent to me
     instead of disappearing with the screen. */
  function noteViewError(err) {
    try {
      localStorage.setItem('mi.jserr', JSON.stringify({
        kind: 'view', msg: String((err && err.message) || err || '').slice(0, 400),
        stack: String((err && err.stack) || '').slice(0, 1200), at: new Date().toISOString()
      }));
    } catch (e) { }
  }

  /* The build this phone is actually running, straight from the package. */
  function buildLabel() {
    try {
      if (window.MIAndroid && window.MIAndroid.appVersion) {
        var v = String(window.MIAndroid.appVersion() || '');
        if (v) return v;
      }
    } catch (e) { }
    return APP_VERSION;
  }
  try { window.appBuildLabel = buildLabel; } catch (e) { }

  function loadingView() {
    return '<section class="section"><div class="card"><div class="row" style="gap:10px">' +
      V.sun(40) + '<div><b>بيحمّل بياناتك…</b><div class="small muted">لحظة واحدة</div></div></div>' +
      '<div class="skeleton" style="margin-top:16px"></div>' +
      '<div class="skeleton" style="margin-top:10px;width:70%"></div>' +
      '<div class="skeleton" style="margin-top:10px;width:85%"></div>' +
      '</div></section>';
  }

  function errorView() {
    return '<section class="section"><div class="card">' +
      '<div class="empty">' + V.sun(56) + '<h3>مش قادر أجيب البيانات</h3><p>' + U.esc(S.errorText || '') + '</p></div>' +
      '<button class="btn primary block" data-action="refresh" type="button">جرّب تاني</button>' +
      '<button class="btn ghost block" data-action="sign-out" type="button" style="margin-top:8px">تسجيل الخروج</button>' +
      '</div></section>';
  }

  /* GitHub Pages sends the HTML with a ten minute max-age, so a plain reload can show
     the build he already has. These two keep him on the current one. */
  function hardReload() {
    try {
      var base = location.pathname || '/';
      location.replace(base + '?v=' + Date.now() + (location.hash || ''));
    } catch (e) { location.reload(true); }
  }

  function checkVersion() {
    if (!window.fetch) return;
    var urls = ['version.json', '../version.json'];
    var i = 0;
    function attempt() {
      if (i >= urls.length) return;
      fetch(urls[i++] + '?t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (j && j.version) {
            if (String(j.version) !== APP_VERSION) {
              S.newVersion = String(j.version);
              renderBanners();
            }
            return;
          }
          attempt();
        })
        .catch(attempt);
    }
    attempt();
  }

  function renderBanners() {
    var out = '';
    var sync = (S.user && DB.syncState) ? DB.syncState() : null;
    /* The banner names the real reason, in his words. With no account there is
       nowhere to send anything, and that is not "offline": calling it offline
       while his internet is fine is what made him ask what was wrong. */
    var noAccount = !S.user || S.user.local || (sync && sync.local);
    var waiting = sync ? ((sync.pending || 0) + (sync.failed || 0)) : 0;
    if (noAccount) {
      out += '<div class="banner">محلي على الجهاز — مفيش حساب متصل، والتعديلات محفوظة هنا' +
        (waiting ? ' (' + waiting + ' تعديل)' : '') + '.</div>';
    } else if (sync && sync.state === 'offline') {
      out += '<div class="banner warn">أوفلاين — أي تعديل بيتحفظ على الموبايل وبيظهر زي ما هو، وهيروح للسيرفر لوحده أول ما النت يرجع' +
        (sync.pending ? ' (فيه ' + sync.pending + ' تعديل مستني)' : '') + '.</div>';
    } else if (sync && sync.pending) {
      out += '<div class="banner">بيرفع ' + sync.pending + ' تعديل على السيرفر…</div>';
    }
    if (!noAccount && sync && sync.failed) {
      /* rows the server would not take: they are still on the phone, and he can
         see them instead of wondering why a number never arrived */
      out += '<div class="banner warn">فيه ' + sync.failed + ' تعديل مش قادر يطلع للسيرفر. لسه محفوظ على الموبايل.' +
        '<button class="btn sm" data-action="retry-failed" type="button" style="margin-top:8px">جرّب ترفعهم تاني</button></div>';
    } else if (!noAccount && sync && !sync.pending && !sync.failed) {
      out += '<div class="sync-pill">متزامن</div>';
    }
    if (!noAccount && !sync && !online()) {
      /* no offline layer behind this build: say it plainly rather than pretend */
      out += '<div class="banner warn">أوفلاين — التعديلات مش هتتحفظ لحد ما النت يرجع.' +
        (S.loadedAt ? ' اللي شايفه من آخر مزامنة ' + U.ago(S.loadedAt) + '.' : '') + '</div>';
    } else if (!noAccount && S.status === 'stale') {
      out += '<div class="banner warn">مش قادر أحدّث من السيرفر' +
        (S.errorText ? ': ' + U.esc(S.errorText) : '') +
        '. اللي شايفه بيانات آخر مزامنة ' + U.ago(S.loadedAt) + ' — مش محدّثة. بياناتك على السيرفر زي ما هي.' +
        '<button class="btn sm" data-action="refresh" type="button" style="margin-top:8px">جرّب تاني</button></div>';
    }
    if (S.newVersion) {
      out += '<div class="banner warn" style="display:flex;align-items:center;gap:10px">' +
        '<span style="flex:1">فيه تحديث جديد للتطبيق (' + U.esc(S.newVersion) + ').</span>' +
        '<button class="btn sm" data-action="hard-reload" type="button" style="flex:0 0 auto">تحديث</button></div>';
    }
    banners.innerHTML = out;
  }

  function updateTabs() {
    var map = { landing: 'landing', notes: 'notes', source: 'sources', home: 'dash', dash: 'dash', months: 'dash', month: 'dash', sheet: 'add', entry: 'add',
      reports: 'reports', sources: 'sources', settings: 'settings', export: 'settings',
      zakat: 'zakat', expenses: 'expenses' };
    var active = map[S.view] || 'dash';
    Array.prototype.forEach.call(tabs.querySelectorAll('.tab'), function (b) {
      var v = b.getAttribute('data-view');
      b.classList.toggle('on', v === active || (active === 'add' && b.classList.contains('tab-add')));
    });
  }

  /* ------------------------------------------------------------------ auth */
  function boot() {
    guardSchema();
    /* before anything is drawn: is this phone able to ask for a fingerprint at
       all? If not, the lock is skipped rather than leaving him outside. */
    S.locked = false;
    S.fpError = '';
    if (fpWanted() && fpAvailable()) S.locked = true;
    if (S.locked) setTimeout(function () { if (S.locked) fpAsk(); }, 250);
    if ('serviceWorker' in navigator) {
      /* A new build must reach his phone without him clearing anything: check for a
         new worker on every open, and reload once when it takes over. */
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        try { reg.update(); } catch (e) {}
      }).catch(function () {});
      if (!sessionStorage.getItem('mi-reloaded')) {
        navigator.serviceWorker.addEventListener('controllerchange', function () {
          try { sessionStorage.setItem('mi-reloaded', '1'); } catch (e) {}
          location.reload();
        });
      }
    }
    /* One word in config.js picks the backend; everything above this line is the
       same either way. db-fb.js takes over window.DB when it is set to firebase. */
    var BACKEND = CFG.BACKEND === 'firebase' ? 'firebase' : 'supabase';
    var configured = BACKEND === 'firebase'
      ? !!(CFG.FIREBASE && CFG.FIREBASE.apiKey && CFG.FIREBASE.projectId)
      : !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY &&
        String(CFG.SUPABASE_URL).indexOf('PASTE') !== 0 &&
        String(CFG.SUPABASE_ANON_KEY).indexOf('PASTE') !== 0);
    if (!configured) { S.status = 'setup'; render(); return; }
    checkVersion();
    if (!DB.configure(BACKEND === 'firebase' ? CFG.FIREBASE : CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY)) {
      S.status = 'setup'; render(); return;
    }
    DB.onChange(function (event, session) {
      if (event === 'SIGNED_OUT') { S.user = null; openLocalOnly(); }
      else if (event === 'SIGNED_IN' && session && session.user && (!S.user || S.user.id !== session.user.id)) {
        startSession(session.user);
      }
    });
    if (DB.onSync) {
      var wasPending = 0;
      DB.onSync(function (st) {
        renderBanners();
        /* everything waiting has gone up: take the server's word for the rows */
        if (st && st.state === 'synced' && wasPending && S.user) { wasPending = 0; loadData(); }
        if (st && st.pending) wasPending = st.pending;
      });
    }
    DB.getUser().then(function (user) {
      if (user) startSession(user);
      else openLocalOnly();
    }).catch(function () { openLocalOnly(); });

    window.addEventListener('hashchange', function () {
      if (HASH_LOCK) return;
      if (parseHash()) render();
    });
    window.addEventListener('online', function () {
      renderBanners();
      if (!S.user) return;
      var push = (DB.flush ? DB.flush() : Promise.resolve());
      push.then(function () { return flushOffline(); }).then(function () { return loadData(); });
    });
    window.addEventListener('offline', function () { renderBanners(); });

    /* the queue changes on its own — a flush finishing, a row going up after a
       retry — so the banner has to follow the queue, not only the browser's
       online/offline events */
    if (DB.onSync) {
      DB.onSync(function (st) {
        try { renderBanners(); } catch (e) {}
        /* a finished flush means the screen's own rows may be stale */
        if (st && st.state === 'synced' && !st.pending && S.status === 'ready' && !S.locked) {
          try { render(); } catch (e) {}
        }
      });
    }

    /* and it is re-checked on a timer and whenever he comes back to the app:
       neither event fires reliably in a WebView */
    setInterval(function () {
      if (S.locked) return;
      try { flushOffline(); } catch (e) {}
      try { renderBanners(); } catch (e) {}
    }, 20000);
    function recheckNow() {
      if (S.locked) return;
      try { flushOffline(); } catch (e) {}
      try { renderBanners(); } catch (e) {}
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { flushTyped(); return; }
      recheckNow();
    });
    window.addEventListener('pagehide', flushTyped);
    window.addEventListener('focus', recheckNow);
    window.addEventListener('pageshow', recheckNow);
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); S.installPrompt = e; });
  }

  /* Anything typed but not yet sent because the debounce had not fired: send it
     now, so leaving the screen or closing the app cannot drop it. */
  function flushTyped() {
    try {
      Object.keys(zkTimer || {}).forEach(function (id) {
        if (zkTimer[id]) { clearTimeout(zkTimer[id]); zkTimer[id] = null; zakatSaveEntry(id); }
      });
      Object.keys(slotTimer || {}).forEach(function (slot) {
        if (slotTimer[slot]) { clearTimeout(slotTimer[slot]); slotTimer[slot] = null; saveExpenseSlot(slot); }
      });
    } catch (e) {}
  }

  /* No account, or the session expired: open on the phone's own copy. Nothing is
     hidden and nothing is blocked — the account is only needed for syncing, and
     that lives in الإعدادات. */
  function openLocalOnly() {
    var cached = null, lastKey = null;
    try {
      lastKey = localStorage.getItem('mi-last-cache');
      if (lastKey) { var raw = localStorage.getItem(lastKey); if (raw) cached = JSON.parse(raw); }
    } catch (e) { cached = null; }
    if (!cached) cached = readCache();
    /* the phone's own copy opens as a normal session, just without a server:
       every screen keeps working, and الإعدادات offers the sign-in */
    var localId = 'local';
    try { if (lastKey) localId = String(lastKey).split('.').pop() || 'local'; } catch (e) {}
    S.user = { id: localId, email: '', local: true };
    S.email = '';
    S.localOnly = true;
    S.status = 'ready';
    if (cached && Array.isArray(cached.entries)) applyData(cached);
    else { S.sources = S.sources || []; S.details = S.details || []; S.entries = S.entries || []; S.marks = S.marks || []; S.expenses = S.expenses || []; }
    parseHash();
    render();
    /* the phone's own store is the real source of truth here, not the screen
       cache: read it, and let the six default sources be made locally */
    try { Promise.resolve(loadData(true)).catch(function () {}); } catch (e) {}
  }

  function startSession(user) {
    loadZakat();
    loadNotes();
    loadExpenseItems();
    loadPins();
    reconcilePins();
    var same = S.user && S.user.id === user.id;
    S.user = user;
    S.email = user.email || '';
    var cached = readCache();
    if (cached && !same) { applyData(cached); S.status = 'ready'; }
    else if (!same) { S.status = 'loading'; }
    render();
    loadData(same);
  }

  /* ------------------------------------------------------------------ zakat */
  function loadNotes(force) {
    return DB.loadNotes().then(function (n) {
      S.notes = n;
      if (force) U.toast(n.ready ? 'الملاحظات جاهزة' : 'الجدول لسه مش موجود', n.ready ? 'good' : 'bad');
      render();
    }).catch(function (err) {
      S.notes = { ready: false, notes: [], error: DB.describe(err) };
      render();
    });
  }

  function noteNew() {
    DB.saveNote(S.user && S.user.id, null, '', '').then(function (row) {
      S.notes = S.notes || { ready: true, notes: [] };
      S.notes.notes = (S.notes.notes || []).concat([row]);
      S.noteId = row.id;
      render();
      var el = document.getElementById('noteBody');
      if (el && el.focus) el.focus();
    }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  var noteTimer = null;
  function noteChanged() {
    var el = document.getElementById('noteBody');
    var titleEl = document.getElementById('noteTitle');
    if (!el || !S.noteId) return;
    var body = el.value;
    var title = titleEl ? titleEl.value : '';
    var row = ((S.notes && S.notes.notes) || []).filter(function (x) { return String(x.id) === String(S.noteId); })[0];
    if (row) { row.body = body; row.title = title; }
    setSaveState('saving');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () {
      if (!online()) { setSaveState('off'); return; }
      DB.saveNote(S.user && S.user.id, S.noteId, title, body).then(function () {
        setSaveState('saved');
      }).catch(function () { setSaveState('off'); });
    }, 1000);
  }

  function noteDelete(id) {
    DB.deleteNote(S.user && S.user.id, id).then(function () {
      S.notes.notes = ((S.notes && S.notes.notes) || []).filter(function (x) { return String(x.id) !== String(id); });
      S.noteId = null;
      render();
      U.toast('اتمسحت', 'good');
    }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  function loadZakat(force) {
    return DB.loadZakat().then(function (z) {
      S.zakat = z;
      var years = C.zakatYears(z.years, z.payments, z.entries);
      if (!S.zakatYear) S.zakatYear = years[0] || new Date().getFullYear();
      if (force) U.toast(z.ready ? 'الزكاة جاهزة' : 'الجدولين لسه مش موجودين', z.ready ? 'good' : 'bad');
      render();
      migrateZakatPayments();
    }).catch(function (err) {
      S.zakat = { ready: false, years: [], payments: [], error: DB.describe(err) };
      if (force) U.toast(DB.describe(err), 'bad');
      render();
    });
  }

  function zakatYearMark(what) {
    var el = document.getElementById('zkYearOk');
    if (!el) return;
    el.textContent = what === 'saving' ? 'بيتحفظ…' : (what === 'saved' ? 'اتحفظت ✓' : 'مش اتحفظت');
    el.className = 'zk-ok ' + (what === 'failed' ? 'bad' : (what === 'saved' ? 'good' : ''));
    clearTimeout(el._t);
    if (what === 'saved') el._t = setTimeout(function () { if (el.textContent === 'اتحفظت ✓') { el.textContent = ''; } }, 2600);
  }

  function zakatSaveYear(extra) {
    var base = C.parseAmount(document.getElementById('zkBase').value) || 0;
    var rate = C.parseAmount(document.getElementById('zkRate').value) || 0;
    var year = S.zakatYear || new Date().getFullYear();
    var carryEl = document.getElementById('zkCarry');
    var carryRaw = carryEl ? String(carryEl.value).trim() : '';
    var carryOverride = carryRaw === '' ? null : (C.parseAmount(carryRaw) || 0);
    var sendCarry = (extra && extra.carry !== undefined) ? extra.carry : undefined;
    DB.saveZakatYear(S.user && S.user.id, year, base, rate,
      sendCarry !== undefined ? sendCarry : carryOverride).then(function () {
      S.zakat = S.zakat || { ready: true, years: [], payments: [] };
      S.zakat.years = (S.zakat.years || []).filter(function (r) { return +r.year !== +year; })
        .concat([{ year: year, base: base, rate: rate, carry_override: sendCarry !== undefined ? sendCarry : carryOverride }]);
      zakatYearMark('saved');
      if (!(extra && extra.silent)) U.toast('اتحفظ', 'good');
      render();
      zakatYearMark('saved');
    }).catch(function (err) { zakatYearMark('failed'); U.toast(DB.describe(err), 'bad'); });
  }

  function zakatEntries() { return (S.zakat && S.zakat.entries) || []; }

  function zakatSaveEntry(id) {
    var payEl = document.querySelector('.zk-payee[data-id="' + id + '"]');
    var whatEl = document.querySelector('.zk-what[data-id="' + id + '"]');
    var amtEl = document.querySelector('.zk-amt[data-id="' + id + '"]');
    if (!amtEl && !payEl) return;
    var payee = payEl ? payEl.value.trim() : '';
    var what = whatEl ? whatEl.value.trim() : '';
    var amount = amtEl ? (C.parseAmount(amtEl.value) || 0) : 0;
    var row = zakatEntries().filter(function (r) { return String(r.id) === String(id); })[0];
    var month = row ? +row.month : 1;
    zakatMark(id, 'saving');
    DB.updateZakatEntry(S.user && S.user.id, id, { payee: payee, what: what, amount: amount })
      .then(function () {
        if (row) { row.payee = payee; row.what = what; row.amount = amount; }
        zakatRefreshTotals();
        zakatMark(id, 'saved');
      })
      .catch(function (err) {
        zakatMark(id, 'failed');
        U.toast(DB.describe(err), 'bad');
      });
  }

  /* He typed a payment and there is no save button: the row has to say what
     happened, in a word, right where he is looking. */
  function zakatMark(id, what) {
    var el = document.querySelector('.zk-ok[data-ok="' + id + '"]');
    if (!el) return;
    var text = what === 'saving' ? 'بيتحفظ…' : (what === 'saved' ? 'اتحفظت ✓' : 'مش اتحفظت');
    el.textContent = text;
    el.className = 'zk-ok ' + (what === 'failed' ? 'bad' : (what === 'saved' ? 'good' : ''));
    clearTimeout(el._t);
    if (what === 'saved') {
      el._t = setTimeout(function () { if (el.textContent === text) { el.textContent = ''; el.className = 'zk-ok'; } }, 2600);
    }
  }

  function zakatAddEntry(month) {
    var year = S.zakatYear || new Date().getFullYear();
    DB.saveZakatEntry(S.user && S.user.id, null, year, month, '', 0).then(function (row) {
      S.zakat = S.zakat || { ready: true, years: [], payments: [], entries: [] };
      S.zakat.entries = (S.zakat.entries || []).concat([row]);
      render();
      var el = document.querySelector('.zk-payee[data-id="' + row.id + '"]');
      if (el && el.focus) el.focus();
    }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  function zakatDeleteEntry(id) {
    DB.deleteZakatEntry(S.user && S.user.id, id).then(function () {
      S.zakat.entries = zakatEntries().filter(function (r) { return String(r.id) !== String(id); });
      render();
    }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  /* He may have typed payments into the old one-row-per-month boxes before the
     lines existed. Copy those rows into zakat_entries once, so nothing he
     entered disappears; the old rows stay where they are. */
  function migrateZakatPayments() {
    var z = S.zakat || {};
    if (!z.entriesReady || (z.entries || []).length) return;
    if (!(z.payments || []).length) return;
    if (localStorage.getItem('mi.zakat.migrated.v1')) return;
    var rows = z.payments.filter(function (r) { return (C.parseAmount(r.amount) || 0) > 0 || (r.payee || '').trim(); });
    if (!rows.length) { localStorage.setItem('mi.zakat.migrated.v1', '1'); return; }
    Promise.all(rows.map(function (r) {
      return DB.saveZakatEntry(S.user && S.user.id, null, +r.year, +r.month, r.payee || '', C.parseAmount(r.amount) || 0);
    })).then(function () {
      localStorage.setItem('mi.zakat.migrated.v1', '1');
      loadZakat();
    }).catch(function () {});
  }

  /* One write after he stops typing, and none for a value that is not a number. */
  var debouncedZakatSave = U.debounce(function () {
    try {
      var baseEl = document.getElementById('zkBase');
      var rateEl = document.getElementById('zkRate');
      var carryEl = document.getElementById('zkCarry');
      var baseOk = baseEl && (String(baseEl.value).trim() === '' || C.parseAmount(baseEl.value) !== null);
      var rateOk = rateEl && (String(rateEl.value).trim() === '' || C.parseAmount(rateEl.value) !== null);
      var carryOk = !carryEl || String(carryEl.value).trim() === '' || C.parseAmount(carryEl.value) !== null;
      if (!baseOk || !rateOk || !carryOk) return;
      zakatSaveYear({ silent: true });
    } catch (e) { }
  }, 900);

  function zakatRefreshTotals() {
    if (!S.zakat) return;
    var base = C.parseAmount((document.getElementById('zkBase') || {}).value) || 0;
    var rate = C.parseAmount((document.getElementById('zkRate') || {}).value) || 0;
    var entries = zakatEntries().filter(function (r) { return +r.year === +S.zakatYear; });
    var sum = C.zakatSummary(S.zakat.years || [], S.zakat.payments || [], S.zakatYear,
      S.zakat.entriesReady === false ? null : entries);
    var months = sum && sum.months ? sum.months : [];
    document.querySelectorAll('.zk-msub').forEach(function (el) {
      var m = +el.getAttribute('data-sub');
      var sub = months.filter(function (x) { return x.month === m; })[0];
      var v = sub ? sub.subtotal : 0;
      el.textContent = v ? (U.fmt(v) + ' ج.م') : '—';
    });
    var due = Math.round((base * rate / 100) * 100) / 100;
    var total = Math.round((due + sum.carryIn) * 100) / 100;
    var left = Math.round((total - sum.paid) * 100) / 100;
    var over = left < 0 ? -left : 0;
    if (left < 0) left = 0;
    /* no data is not zero: with no base, no rate and no payment every figure
       stays a dash, exactly as the first render shows it */
    var anyData = !!(base || rate || sum.paid || sum.carryIn);
    var set = function (id, v) { var el = document.getElementById(id); if (el) el.textContent = anyData ? U.fmt(v) : '—'; };
    set('zkDue', due); set('zkPaid', sum.paid); set('zkLeft', left); set('zkTotal2', total);
    var leftCarryEl = document.getElementById('zkLeftCarry');
    if (leftCarryEl) leftCarryEl.textContent = anyData ? (U.fmt(Math.max(0, (sum.carryIn || 0) - Math.min(sum.paid, sum.carryIn || 0))) + ' ج.م') : '—';
    var leftDueEl = document.getElementById('zkLeftDue');
    if (leftDueEl) leftDueEl.textContent = anyData ? (U.fmt(Math.max(0, due - Math.max(0, sum.paid - Math.min(sum.paid, sum.carryIn || 0)))) + ' ج.م') : '—';
    var line = document.getElementById('zkLeftLine');
    if (line) line.textContent = sum.paid > 0
      ? (over > 0
        ? 'دفعت ' + U.fmt(sum.paid) + ' من ' + U.fmt(total) + ' — زيادة ' + U.fmt(over) + ' ج.م'
        : (left > 0 ? 'دفعت ' + U.fmt(sum.paid) + ' من ' + U.fmt(total) + ' — فاضل ' + U.fmt(left)
          : 'دفعت ' + U.fmt(sum.paid) + ' من ' + U.fmt(total) + ' — تمام، مفيش باقي'))
      : 'لسه مفيش دفعات متسجلة';
  }

  /* ------------------------------------------------------------------ expenses tab */
  function loadExpenseItems(force) {
    return DB.loadExpenseItems().then(function (r) {
      S.expItems = r;
      if (!S.expYear) S.expYear = new Date().getFullYear();
      if (!S.expMonth) S.expMonth = new Date().getMonth() + 1;
      if (force) U.toast(r.ready ? 'المصاريف جاهزة' : 'الجدول لسه مش موجود', r.ready ? 'good' : 'bad');
      render();
    }).catch(function (err) {
      if (window.console) console.error('expenses:', err && err.stack || err);
      S.expItems = { ready: false, items: [], error: DB.describe(err) };
      render();
    });
  }

  function expItemFor(slot) {
    var y = S.expYear, m = S.expMonth;
    return (S.expItems.items || []).filter(function (r) {
      return +r.year === +y && +r.month === +m && r.slot === slot;
    })[0] || null;
  }

  function expValues(slot) {
    var amtEl = document.querySelector('.ex-amt[data-slot="' + slot + '"]');
    var nameEl = document.querySelector('.ex-name[data-slot="' + slot + '"]');
    return {
      amount: amtEl ? (C.parseAmount(amtEl.value) || 0) : 0,
      label: nameEl && nameEl.tagName === 'INPUT' ? nameEl.value.trim() : (nameEl ? nameEl.textContent.trim() : '')
    };
  }

  function slotIsPinned(slot) {
    return (S.expItems.items || []).some(function (r) { return r.slot === slot && r.pinned; });
  }

  function saveExpenseSlot(slot, extra) {
    var v = expValues(slot);
    var cur = expItemFor(slot);
    var pinned = extra && extra.pinned !== undefined ? extra.pinned
      : (C.isFixedSlot(slot) ? slotIsPinned(slot) : !!(cur && cur.pinned));
    var label = extra && extra.label !== undefined ? extra.label : v.label;
    return DB.saveExpenseItem(S.user && S.user.id, S.expYear, S.expMonth, slot, label, v.amount, pinned)
      .then(function () {
        U.toast('اتحفظ', 'good');
        return loadExpenseItems();
      }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  /* A fixed line pins the same way a free slot does: the pinned amount repeats
     into the following months until he changes it, and an unpinned one leaves
     the next month empty. */
  function pinFixedSlot(slot) {
    var v = expValues(slot);
    if (!v.amount) { U.toast('اكتب المبلغ الأول', 'bad'); return; }
    /* a line he promoted keeps its name: the pin only touches the amount */
    var cur = expItemFor(slot);
    var label = C.isFixedSlot(slot) ? '' : (v.label || (cur && cur.label) || '');
    DB.saveExpenseItem(S.user && S.user.id, S.expYear, S.expMonth, slot, label, v.amount, true)
      .then(function () { return loadExpenseItems(); })
      .then(function () { U.toast('اتثبت — هيتكرر في الشهور الجاية', 'good'); })
      .catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  /* A free slot is not pinned: it is moved up into the fixed list, at the end,
     and from then on it is one of the fixed lines. The slot itself is freed. */
  function promoteExpenseSlot(slot) {
    var v = expValues(slot);
    if (!v.label) { U.toast('اكتب اسم المصروف الأول', 'bad'); return; }
    if (!v.amount) { U.toast('اكتب المبلغ الأول', 'bad'); return; }
    var key = 'x' + Date.now().toString(36);
    var uid = S.user && S.user.id, y = S.expYear, m = S.expMonth;
    DB.saveExpenseItem(uid, y, m, key, v.label, v.amount, true)
      .then(function () { return DB.updateExpenseItem(uid, y, m, slot, { label: '', amount: 0 }); })
      .then(function () { return loadExpenseItems(); })
      .then(function () { U.toast('بقى بند أساسي في القايمة', 'good'); })
      .catch(function (err) { U.toast(DB.describe(err), 'bad'); loadExpenseItems(); });
  }

  /* A fixed line can be cancelled: it leaves the fixed list, and مصاريف أخرى is
     still there with its four free slots for whatever he wants to type instead. */
  function removeFixedSlot(slot, label) {
    (C.EXPENSE_FIXED || []).forEach(function (f) { if (!label && f.slot === slot) label = f.label; });
    U.openSheet('شيل البند',
      '<div class="notice">«' + U.esc(label || 'البند') + '» هيخرج من قايمة الأساسيين. الأرقام اللي اتسجلت قبل كده هتفضل محفوظة في شهورها.<br><br>' +
      'لو عايز تحط مكانه حاجة تانية، اكتبها في واحدة من خانات «مصاريف أخرى» ودوس «أساسي».</div>' +
      '<button class="btn danger block" data-action="confirm-remove-fixed" data-slot="' + U.esc(slot) + '" type="button">أيوه، شيله</button>' +
      '<button class="btn ghost block" data-action="close-sheet" type="button">رجوع</button>');
  }

  function doRemoveFixedSlot(slot) {
    DB.saveExpenseItem(S.user && S.user.id, 1900, 1, 'hide:' + slot, '', 0, false)
      .then(function () { return loadExpenseItems(); })
      .then(function () { U.closeSheet(); U.toast('اتشال من الأساسيين', 'good'); })
      .catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  function pinExpenseSlot(slot) {
    /* anything that is not one of the four free slots is a fixed line already */
    if (C.isFixedSlot(slot) || !C.isFreeSlot(slot)) { pinFixedSlot(slot); return; }
    var v = expValues(slot);
    if (!v.label) { U.toast('اكتب اسم المصروف الأول', 'bad'); return; }
    if (!v.amount) { U.toast('اكتب المبلغ الأول', 'bad'); return; }
    var key = 'c' + Date.now().toString(36);
    var uid = S.user && S.user.id, y = S.expYear, m = S.expMonth;
    /* Empty the slot first, then write the repeating line, then re-read the table.
       If the second write ever failed the amount would sit in both places and the
       month total would count it twice, so the order and the re-read both matter. */
    DB.updateExpenseItem(uid, y, m, slot, { label: '', amount: 0 })
      .then(function () { return DB.saveExpenseItem(uid, y, m, key, v.label, v.amount, true); })
      .then(function () { return loadExpenseItems(); })
      .then(function () { U.toast('اتثبت — هيبقى بند ثابت', 'good'); })
      .catch(function (err) { U.toast(DB.describe(err), 'bad'); loadExpenseItems(); });
  }

  function unpinExpenseSlot(slot) {
    var rows = (S.expItems.items || []).filter(function (r) { return r.slot === slot; });
    if (!rows.length) return;
    var uid = S.user && S.user.id, y = S.expYear, m = S.expMonth;
    var here = expItemFor(slot);
    var shown = expValues(slot).amount;
    Promise.all(rows.map(function (r) {
      return DB.updateExpenseItem(uid, +r.year, +r.month, slot, { pinned: false });
    }))
      /* a fixed line whose amount came from the pin keeps that amount for this
         month only, so unpinning does not wipe the month he is looking at */
      .then(function () {
        if (C.isFixedSlot(slot) && !here && shown) {
          return DB.saveExpenseItem(uid, y, m, slot, '', shown, false);
        }
        return null;
      })
      .then(function () { return loadExpenseItems(); })
      .then(function () { U.toast('اتشال التثبيت', 'good'); })
      .catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  /* ------------------------------------------------------------------ autosave */
  /* Nothing he types is lost: every amount box saves itself a moment after he
     stops typing, the explicit buttons stay, and a save that cannot reach the
     server waits in the phone until the connection comes back. */
  var autoTimer = null;
  var autoJob = null;

  function offlineKey() { return 'mi.pending.' + ((S.user && S.user.id) || 'anon'); }

  function setSaveState(state) {
    var el = document.getElementById('saveState');
    if (!el) return;
    el.textContent = state === 'saving' ? 'بيتحفظ…' : state === 'off' ? 'مش متصل — هيتحفظ لما النت يرجع' : 'اتحفظ';
    el.className = 'save-state' + (state === 'saving' ? ' busy' : state === 'off' ? ' off' : ' done');
    el.hidden = false;
    if (state === 'saved') {
      clearTimeout(el._t);
      el._t = setTimeout(function () { el.hidden = true; }, 2200);
    }
  }

  function queueOffline(job) {
    try {
      var all = JSON.parse(localStorage.getItem(offlineKey()) || '[]');
      all.push(job);
      localStorage.setItem(offlineKey(), JSON.stringify(all));
    } catch (e) {}
  }

  function flushOffline() {
    var all = [];
    try { all = JSON.parse(localStorage.getItem(offlineKey()) || '[]'); } catch (e) {}
    if (!all.length || !online()) return Promise.resolve();
    localStorage.removeItem(offlineKey());
    return all.reduce(function (p, job) {
      return p.then(function () { return saveJob(job); });
    }, Promise.resolve());
  }

  function opsFor(job, withDeletes) {
    var sheet = C.buildSheet(S.sources, S.entries, job.y, job.m);
    var plan = C.sheetPlanBoxes(sheet, job.values || {}, job.extra || {});
    return withDeletes ? plan.ops : plan.ops.filter(function (o) { return o.kind !== 'delete'; });
  }

  function applyOps(ops, y, m) {
    var fallbackDate = (function () {
      var today = C.todayISO();
      return today.slice(0, 7) === y + '-' + ('0' + m).slice(-2) ? today : y + '-' + ('0' + m).slice(-2) + '-01';
    })();
    return Promise.all(ops.map(function (op) {
      if (op.kind === 'delete') return DB.deleteEntry(op.entryId);
      if (op.kind === 'update') return DB.updateEntry(op.entryId, { amount: op.amount });
      return DB.addEntry({ entry_date: fallbackDate, source_id: op.line.sourceId, amount: op.amount,
        detail: op.line.label || null });
    }));
  }

  function saveJob(job) {
    var ops = opsFor(job, false);
    if (!ops.length) return Promise.resolve(true);
    if (!online()) { queueOffline(job); return Promise.resolve(false); }
    return applyOps(ops, job.y, job.m).then(function () { return DB.load(); })
      .then(function (all) { S.entries = all.entries || S.entries; return true; });
  }

  function autosaveSheet() {
    if (!S.user) return;
    autoJob = { y: S.sheetYear, m: S.sheetMonth, values: Object.assign({}, S.sheetBoxes || {}),
      extra: Object.assign({}, S.extraBoxes || {}) };
    setSaveState('saving');
    clearTimeout(autoTimer);
    autoTimer = setTimeout(function () { flushAutosave(); }, 1300);
  }

  function flushAutosave() {
    clearTimeout(autoTimer);
    var job = autoJob;
    autoJob = null;
    if (!job) return Promise.resolve();
    return saveJob(job).then(function (ok) {
      if (!ok) { setSaveState('off'); return; }
      S.sheetBoxes = {};
      S.extraBoxes = {};
      setSaveState('saved');
      render();
    }).catch(function () { setSaveState('off'); });
  }

  /* expenses and zakat save on their own too, a moment after the last keystroke */
  var slotTimer = {};
  function autosaveSlot(slot) {
    clearTimeout(slotTimer[slot]);
    slotTimer[slot] = setTimeout(function () { saveExpenseSlot(slot); }, 1100);
  }
  var zkTimer = {};
  function autosaveZakat(id) {
    clearTimeout(zkTimer[id]);
    zkTimer[id] = setTimeout(function () { zakatSaveEntry(id); }, 1100);
  }

  /* Old English detail names are folded into the Arabic lines he uses now: a row
     whose name maps onto another name is either dropped (when the Arabic row is
     already there) or renamed, so the chips list each line once. */
  function cleanupDetailNames() {
    if (!S.user) return;
    var flag = 'mi.details.clean.v1.' + S.user.id;
    if (localStorage.getItem(flag)) return;
    var rows = S.details || [];
    if (!rows.length) { localStorage.setItem(flag, '1'); return; }
    var bySource = {};
    rows.forEach(function (d) { (bySource[String(d.source_id)] = bySource[String(d.source_id)] || []).push(d); });
    var work = [];
    Object.keys(bySource).forEach(function (sid) {
      var list = bySource[sid];
      var keeper = {};
      list.forEach(function (d) { var k = C.canonDetail(d.name); if (!keeper[k]) keeper[k] = d; });
      list.forEach(function (d) {
        var canon = C.canonDetail(d.name);
        if (canon === String(d.name).trim()) return;
        var have = keeper[canon];
        if (!have || String(have.id) === String(d.id)) {
          work.push(DB.addDetail({ source_id: d.source_id, name: canon }).catch(function () {}));
        }
        work.push(DB.deleteDetail(d.id).catch(function () {}));
      });
    });
    if (!work.length) { localStorage.setItem(flag, '1'); return; }
    Promise.all(work).then(function () {
      localStorage.setItem(flag, '1');
      return loadData(true);
    }).catch(function () {});
  }

  /* ------------------------------------------------------------------ backup */
  /* Everything for his account in one JSON file, and a way back in. The data
     already lives in Supabase behind his sign-in, so a new phone with the same
     account gets it all back on its own; this file is the belt-and-braces copy. */
  var BACKUP_TABLES = ['income_sources', 'source_details', 'income_entries', 'month_marks',
    'month_expenses', 'zakat_years', 'zakat_payments', 'zakat_entries', 'expense_items', 'notes'];

  /* one payload builder for the manual file and the Drive copy */
  function backupPayload() {
    return Promise.all([
      DB.load(), DB.loadZakat(), DB.loadNotes(), DB.loadExpenseItems()
    ]).then(function (r) {
      var all = r[0] || {};
      var z = r[1] || {};
      var tables = {
          income_sources: all.sources || [],
          source_details: all.details || [],
          income_entries: all.entries || [],
          month_marks: all.marks || [],
          month_expenses: all.expenses || [],
          zakat_years: z.years || [],
          zakat_payments: z.payments || [],
          zakat_entries: z.entries || [],
          expense_items: (r[3] && r[3].items) || [],
          notes: (r[2] && r[2].notes) || []
      };
      /* what a copy is, in the file itself: which app, which schema, when, how
         many rows, and a check a reader can repeat without the app */
      var counts = {};
      Object.keys(tables).forEach(function (k) { counts[k] = (tables[k] || []).length; });
      var body = JSON.stringify(tables);
      var h = 5381;
      for (var i = 0; i < body.length; i++) { h = ((h * 33) ^ body.charCodeAt(i)) >>> 0; }
      return {
        app: 'my-income',
        app_name: 'My Income and Zakat',
        backup_version: 1,
        schema_version: 1,
        exported_at: new Date().toISOString(),
        counts: counts,
        checksum: 'djb2:' + h.toString(16) + ':' + body.length,
        tables: tables
      };
    });
  }

  /* The phone keeps its own copy of what it last synced. This turns that copy
     into the same backup file, with no server at all — and it says in the file
     itself what it could not include, so it never looks complete when it is not. */
  var LOCAL_TABLES = ['income_sources', 'source_details', 'income_entries', 'month_marks', 'month_expenses'];
  var SERVER_ONLY_TABLES = ['zakat_years', 'zakat_payments', 'zakat_entries', 'expense_items', 'notes'];

  function cachedBackupPayload() {
    var d = readCache() || {};
    var tables = {};
    LOCAL_TABLES.forEach(function (t) { tables[t] = []; });
    SERVER_ONLY_TABLES.forEach(function (t) { tables[t] = []; });
    tables.income_sources = d.sources || [];
    tables.source_details = d.details || [];
    tables.income_entries = d.entries || [];
    tables.month_marks = d.marks || [];
    tables.month_expenses = d.expenses || [];
    return {
      app: 'my-income',
      exported_at: new Date().toISOString(),
      source: 'phone',
      incomplete: true,
      missing_sections: SERVER_ONLY_TABLES.slice(),
      note: 'نسخة من الموبايل بدون سيرفر. فيها الشهور والمصادر والتفاصيل والعلامات والمصاريف. ' +
        'مش فيها الزكاة ولا ملاحظاتي ولا بنود مصاريفي، لأن دي مش متخزنة على الموبايل.',
      tables: tables
    };
  }

  function backupRowCount(data) {
    return Object.keys(data.tables || {}).reduce(function (n, t) {
      return n + (data.tables[t] || []).length;
    }, 0);
  }

  function showBackupSheet(data, fromPhone) {
    var name = 'my-income-backup-' + C.todayISO() + (fromPhone ? '-phone' : '') + '.json';
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    S.backupFile = { blob: blob, name: name };
    var canShare = false;
    try {
      canShare = !!(navigator.canShare && navigator.share &&
        navigator.canShare({ files: [new File([blob], name, { type: 'application/json' })] }));
    } catch (e) { canShare = false; }
    U.openSheet('النسخة جاهزة',
      (fromPhone
        ? '<div class="notice warn">السيرفر مش متاح، فالنسخة دي من نسخة الموبايل: فيها ' + backupRowCount(data) +
          ' سجل — الشهور والمصادر والتفاصيل والعلامات والمصاريف.<br><br>الناقص: الزكاة، ملاحظاتي، وبنود مصاريفي ' +
          '(مش متخزنة على الموبايل). الملف نفسه مكتوب فيه الناقص ده كمان.</div>'
        : '<div class="notice">فيها ' + backupRowCount(data) + ' سجل من كل الجداول.</div>') +
      '<div class="tiny muted" style="margin-bottom:10px">باسم <bdi dir="ltr">' + U.esc(name) + '</bdi></div>' +
      '<button class="btn primary block" data-action="backup-download" type="button">نزّل الملف</button>' +
      (canShare ? '<button class="btn ghost block" data-action="backup-share" type="button">شارك الملف</button>' : '') +
      '<button class="btn ghost block" data-action="close-sheet" type="button">إغلاق</button>');
  }

  function backupExport() {
    U.toast('بجهّز النسخة…');
    backupPayload().then(function (data) {
      showBackupSheet(data, false);
    }).catch(function () {
      var local = cachedBackupPayload();
      if (!backupRowCount(local)) {
        U.toast('مفيش نسخة على الموبايل، والسيرفر مش متاح.', 'bad');
        return;
      }
      showBackupSheet(local, true);
    });
  }

  /* The same file, taken from the phone on purpose — works with no connection. */
  function backupExportLocal() {
    var local = cachedBackupPayload();
    if (!backupRowCount(local)) { U.toast('مفيش حاجة متخزنة على الموبايل لسه.', 'bad'); return; }
    showBackupSheet(local, true);
  }

  /* One file, on the phone, where he can find it: the same JSON the restore
     reads back. In the Android app the native side writes it into
     Download/My Income and opens the share sheet; on the web it downloads. */
  /* A readable report of what he actually entered, in the same words and the
     same order as the screens. The phone turns this text into a PDF with the
     platform's own Arabic text layout, so nothing has to be downloaded. */
  function reportText() {
    var lines = [];
    var now = new Date();
    lines.push('My Income and Zakat');
    lines.push('تقرير بياناتي — ' + C.todayISO());
    lines.push('');
    var years = (C.yearOptions(S.entries, S.year) || [S.year]).slice(0, 6);
    var year = S.year || (years[0] || now.getFullYear());
    lines.push('السنة ' + year);
    var st = C.stats(S.entries, year);
    lines.push('إجمالي الدخل: ' + (st.yearTotal ? fmtPlain(st.yearTotal) + ' ج.م' : 'لا توجد بيانات'));
    lines.push('عدد السجلات: ' + (S.entries || []).filter(function (e) { return String(e.entry_date || '').slice(0, 4) === String(year); }).length);
    lines.push('');
    lines.push('مصادر الدخل');
    (S.sources || []).forEach(function (src) {
      var sum = (S.entries || []).filter(function (e) { return String(e.source_id) === String(src.id) && String(e.entry_date || '').slice(0, 4) === String(year); })
        .reduce(function (a, e) { return a + C.num(e.amount); }, 0);
      lines.push('• ' + C.displayName(src.name) + ' — ' + (sum ? fmtPlain(sum) + ' ج.م' : 'لا توجد بيانات'));
    });
    lines.push('');
    lines.push('السجلات');
    (S.entries || []).filter(function (e) { return String(e.entry_date || '').slice(0, 4) === String(year); })
      .slice().sort(function (a, b) { return String(b.entry_date).localeCompare(String(a.entry_date)); })
      .forEach(function (e) {
        var src = (S.sources || []).filter(function (x) { return String(x.id) === String(e.source_id); })[0];
        var bits = [String(e.entry_date || '').split('-').reverse().join('/'), src ? C.displayName(src.name) : '—'];
        if (e.detail) bits.push(e.detail);
        if (e.place) bits.push(e.place);
        if (e.person) bits.push(e.person);
        lines.push('• ' + bits.join(' · ') + ' — ' + fmtPlain(e.amount) + ' ج.م' + (e.notes ? ' (' + e.notes + ')' : ''));
      });
    lines.push('');
    lines.push('المصاريف');
    var exp = (S.expenses || []).filter(function (x) { return +x.year === +year; });
    if (!exp.length) lines.push('لا توجد بيانات');
    exp.forEach(function (x) { lines.push('• ' + C.monthName(x.month) + ' ' + x.year + ' — ' + fmtPlain(x.amount) + ' ج.م'); });
    lines.push('');
    lines.push('الزكاة');
    var z = S.zakat || {};
    var zy = (z.years || []).filter(function (y2) { return +y2.year === +year; })[0];
    if (!zy) lines.push('لا توجد بيانات');
    else {
      lines.push('الأساس: ' + fmtPlain(zy.base) + ' ج.م · النسبة: ' + fmtPlain(zy.rate) + '%');
      (z.payments || []).filter(function (p) { return +p.year === +year; }).forEach(function (p) {
        lines.push('• ' + C.monthName(p.month) + ' — ' + fmtPlain(p.amount) + ' ج.م' + (p.payee ? ' · ' + p.payee : ''));
      });
    }
    lines.push('');
    lines.push('ملاحظاتي');
    var notes = (S.notes && S.notes.notes) || [];
    if (!notes.length) lines.push('لا توجد بيانات');
    notes.forEach(function (n) { lines.push('• ' + (n.title || 'ملاحظة') + (n.body ? ': ' + n.body : '')); });
    lines.push('');
    lines.push('حسابك خاص بيك لوحدك. الملف ده فيه بياناتك المالية — خليه في مكان خاص.');
    return lines.join('\n');
  }

  function exportPdf() {
    if (!(window.MIAndroid && window.MIAndroid.exportPdf)) {
      U.toast('تصدير PDF من التطبيق نفسه بس.', 'bad');
      return;
    }
    var name = 'my-income-' + C.todayISO() + '.pdf';
    U.toast('بجهّز الـ PDF…');
    try { window.MIAndroid.exportPdf(reportText(), name); }
    catch (e) { U.toast('مقدرتش أجهّز الملف.', 'bad'); }
  }

  function exportWord() {
    if (!(window.MIAndroid && window.MIAndroid.exportWord)) {
      U.toast('تصدير Word من التطبيق نفسه بس.', 'bad');
      return;
    }
    var name = 'my-income-' + C.todayISO() + '.doc';
    U.toast('بجهّز ملف Word…');
    try { window.MIAndroid.exportWord(reportText(), name); }
    catch (e) { U.toast('مقدرتش أجهّز الملف.', 'bad'); }
  }

  function shareReport() {
    if (!(window.MIAndroid && window.MIAndroid.shareReport)) {
      U.toast('المشاركة من التطبيق نفسه بس.', 'bad');
      return;
    }
    var name = 'my-income-' + C.todayISO() + '.pdf';
    try { window.MIAndroid.shareReport(reportText(), name); }
    catch (e) { U.toast('مقدرتش أشارك.', 'bad'); }
  }

  function savePhoneJson() {
    U.toast('بجهّز الملف…');
    return backupPayload().then(function (data) {
      var name = 'my-income-' + C.todayISO() + '.json';
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      return U.saveFile(name, blob, 'application/json', { label: 'نسخة My Income' }).then(function (r) {
        if (!r || !r.ok) return;
        var rows = backupRowCount(data);
        U.openSheet('الملف اتحفظ',
          '<div class="notice">الملف فيه <b>' + rows + '</b> سجل من كل الجداول: الدخل والمصادر والتفاصيل ' +
          'والعلامات والمصاريف والزكاة وملاحظاتي وبنود مصاريفي.</div>' +
          '<div class="tiny muted" style="margin-bottom:10px">باسم <bdi dir="ltr">' + U.esc(name) + '</bdi>' +
          (r.how === 'share' ? '' : ' — في مجلد التنزيلات، جوّه My Income') + '</div>' +
          '<div class="tiny muted" style="margin-bottom:10px;line-height:1.7">الملف ده هو اللي «استعادة من ملف» بتقراه.</div>' +
          '<button class="btn ghost block" data-action="close-sheet" type="button">تمام</button>');
      });
    }).catch(function () {
      var local = cachedBackupPayload();
      if (!backupRowCount(local)) { U.toast('مش قادر أجهّز الملف دلوقتي.', 'bad'); return; }
      var name = 'my-income-' + C.todayISO() + '-phone.json';
      var blob = new Blob([JSON.stringify(local, null, 2)], { type: 'application/json' });
      U.saveFile(name, blob, 'application/json', { label: 'نسخة My Income' });
      U.toast('السيرفر مش متاح — حفظت نسخة الموبايل. الناقص: الزكاة والملاحظات وبنود المصاريف.', 'bad');
    });
  }

  function backupDownload() {
    var f = S.backupFile;
    if (!f) return;
    U.saveFile(f.name, f.blob, 'application/json', { label: 'نسخة My Income' }).then(function (r) {
      if (!r || !r.ok) return;             /* he closed the dialog: nothing to say */
      U.closeSheet();
      U.toast(r.how === 'download'
        ? 'النسخة نزلت — هتلاقيها في التنزيلات'
        : 'النسخة اتحفظت: ' + (r.name || f.name), 'good');
    }).catch(function () { U.toast('مقدرتش أحفظ الملف', 'bad'); });
  }

  function backupShare() {
    var f = S.backupFile;
    if (!f || !navigator.share) return;
    var file = new File([f.blob], f.name, { type: 'application/json' });
    navigator.share({ files: [file], title: f.name }).then(function () {
      U.closeSheet();
    }).catch(function () { /* he cancelled the share sheet */ });
  }

  function backupRead(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var data = null;
      try { data = JSON.parse(String(reader.result || '')); } catch (e) { data = null; }
      if (!data || !data.tables) { U.toast('الملف ده مش نسخة من التطبيق', 'bad'); return; }
      var counts = BACKUP_TABLES.map(function (t) {
        return { table: t, rows: (data.tables[t] || []).length };
      }).filter(function (x) { return x.rows > 0; });
      var total = counts.reduce(function (a, b) { return a + b.rows; }, 0);
      if (!total) { U.toast('النسخة فاضية', 'bad'); return; }
      S.backupPending = data;
      U.openSheet('استرجاع من نسخة',
        '<div class="notice">النسخة دي اتعملت في ' + U.esc(String(data.exported_at || '').slice(0, 10)) + ' وفيها ' + total + ' سجل:<br>' +
        counts.map(function (x) { return '• ' + x.table + ': ' + x.rows; }).join('<br>') +
        '<br><br>النسخة بتتضاف على اللي عندك، مش بتمسحه. اللي موجود بيتحدّث، واللي مش موجود بيتضاف.' +
        '<br><br>وهحفظ نسخة من اللي عندك دلوقتي الأول، باسم my-income-before-restore.</div>' +
        '<button class="btn primary block" data-action="backup-confirm" type="button">أيوه، رجّعها</button>' +
        '<button class="btn ghost block" data-action="close-sheet" type="button">إلغاء</button>');
    };
    reader.readAsText(file);
  }

  function backupRestore() {
    var data = S.backupPending;
    if (!data) return;
    /* a copy of what is on the phone right now, before anything is written */
    try {
      backupPayload().then(function (now) {
        var name = 'my-income-before-restore-' + C.todayISO() + '.json';
        U.saveFile(name, new Blob([JSON.stringify(now, null, 2)], { type: 'application/json' }),
          'application/json', { label: 'قبل الاسترجاع', noShare: true, noPicker: true });
      }).catch(function () {});
    } catch (e) { }
    if (!online()) { U.toast('محتاج إنترنت عشان ترجّع النسخة.', 'bad'); return; }
    var uid = S.user && S.user.id;
    /* A brand-new account gets the six default sources the moment it signs in. If
       the backup carries its own sources under other names, those defaults stay
       behind as six empty lines next to his real ones. On an account that was
       empty, the unused ones go. */
    var wasEmpty = !S.entries.length;
    var backupSourceNames = ((data.tables && data.tables.income_sources) || [])
      .map(function (r) { return String(r.name || '').trim(); });
    U.closeSheet();
    U.toast('برجّع النسخة…');
    var plan = C.restorePlan(data, S.sources || []);
    var results = [];
    var total = 0;
    /* one table at a time, in dependency order: a row that points at a source
       must never be written before that source exists */
    var retry = [];
    var chain = plan.ops.reduce(function (p, op) {
      return p.then(function () {
        var rows = op.rows.map(function (r) {
          var copy = Object.assign({}, r);
          copy.user_id = uid;
          return copy;
        });
        return DB.importRows(op.table, rows).then(function (res) {
          var n = (res && typeof res.written === 'number') ? res.written : (res || 0);
          var left = (res && res.failedRows) || [];
          results.push({ table: op.table, rows: n, left: left,
            phoneOnly: !!(res && res.phoneOnly),
            error: (res && res.error) ? DB.describe(res.error) : null });
          total += n;
          if (left.length) retry.push({ table: op.table, rows: left });
        }).catch(function (err) {
          results.push({ table: op.table, rows: 0, left: rows, error: DB.describe(err) });
          retry.push({ table: op.table, rows: rows });
        });
      });
    }, Promise.resolve());
    chain.then(function () {
      S.backupPending = null;
      return Promise.all([
        loadData(true),
        loadZakat(),
        loadNotes(),
        loadExpenseItems()
      ]).then(function () {
        /* Every row in the file must be readable again afterwards. A table that
           says it took the rows but does not show them is the failure that would
           look like success, so the count is checked, not assumed. */
        if (wasEmpty) return pruneEmptyDefaults(backupSourceNames).then(function () { return null; });
        return null;
      }).then(function () {
        var check = verifyRestore(plan, results);
        var bad = results.filter(function (r) { return r.error; });
        var onPhone = results.filter(function (r) { return r.phoneOnly; });
        if (onPhone.length) {
          /* the rows are on the phone and will go up by themselves: that is a
             restore that worked, said in the terms that are true right now */
          S.restoreRetry = [];
          U.openSheet('رجعت على الموبايل',
            '<div class="notice">وصل ' + total + ' سجل على الموبايل، وكل حاجة موجودة دلوقتي. ' +
            'اللي ما قدرتش أوصّله للسيرفر دلوقتي هيروح لوحده أول ما الاتصال يرجع — مش محتاج تعمل حاجة.</div>' +
            '<button class="btn primary block" data-action="close-sheet" type="button">تمام</button>');
          return;
        }
        var planned = plan.ops.reduce(function (n, op) { return n + op.rows.length; }, 0);
        S.restoreRetry = retry;
        if (!bad.length && check.ok) {
          U.toast('رجعت ' + total + ' سجل — واتأكدت إنهم موجودين', 'good');
          return;
        }
        /* a restore that stopped partway says so in numbers, and offers to send
           exactly the rows that did not land */
        if (retry.length) {
          U.openSheet('الاسترجاع ما كملش',
            '<div class="notice warn">وصل ' + total + ' سجل من ' + planned + '، و' +
            retry.reduce(function (n, r) { return n + r.rows.length; }, 0) + ' ما وصلوش.</div>' +
            '<div class="small muted" style="line-height:1.7;margin:8px 0 12px">اللي وصل موجود ومش هيتكرر، واللي ما وصلش لسه في الملف. جرّب تاني وهيكمّل من غير ما يمسح حاجة عندك.</div>' +
            '<button class="btn primary block" data-action="restore-retry" type="button">جرّب تاني للباقي</button>' +
            '<button class="btn ghost block" data-action="close-sheet" type="button" style="margin-top:8px">سيبها كده دلوقتي</button>');
          return;
        }
        U.openSheet('الاسترجاع خلص',
          '<div class="notice warn">اترجعت ' + total + ' سجل. دي الأجزاء اللي محتاجة نظرة:</div>' +
          bad.map(function (r) {
            return '<div class="kv"><span>' + U.esc(r.table) + '</span><span class="tiny muted">' + U.esc(r.error) + '</span></div>';
          }).join('') +
          check.short.map(function (x) {
            return '<div class="kv"><span>' + U.esc(x.table) + '</span><span class="tiny muted">في الملف ' +
              x.expected + ' — وصل ' + x.actual + '</span></div>';
          }).join('') +
          '<button class="btn ghost block" data-action="close-sheet" type="button">تمام</button>');
      });
    }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  /* ------------------------------------------------- the backups on Drive */
  function loadDriveList(loud) {
    if (!window.Drive) return;
    if (!Drive.status().connected) { S.driveList = { loading: false, error: '', items: [] }; render(); return; }
    S.driveList = { loading: true, error: '', items: S.driveList.items || [] };
    render();
    Drive.listBackups().then(function (items) {
      S.driveList = { loading: false, error: '', items: items };
      render();
      if (loud) U.toast(items.length + ' نسخة على Drive', 'good');
    }).catch(function (err) {
      var msg = String((err && err.message) || err);
      var text = /not_connected/.test(msg)
        ? 'Drive مش مربوط دلوقتي.'
        : /timeout|popup|no_token|sign_in/.test(msg)
          ? 'محتاج تدوس «اربط Google Drive» مرة تانية عشان أقدر أجيب القايمة.'
          : 'مش قادر أجيب النسخ من Drive: ' + DB.describe(err);
      S.driveList = { loading: false, error: text, items: [] };
      render();
    });
  }

  function toggleDriveKeep(id, on) {
    if (!id) return;
    Drive.keepBackup(id, on);
    S.driveList.items = (S.driveList.items || []).map(function (f) {
      return f.id === id ? Object.assign({}, f, { keep: !!on }) : f;
    });
    render();
    U.toast(on ? 'النسخة دي مش هتتمسح لوحدها' : 'شيلت الاختيار — هتتمسح لو بقت أقدم من الخمسة', on ? 'good' : null);
  }

  function askDeleteDriveBackup(id, name) {
    if (!id) return;
    S.driveAsk = { id: id, name: name };
    U.openSheet('مسح نسخة من Drive',
      '<div class="notice warn">هتمسح النسخة دي من Google Drive نهائي — مش هينفع ترجعها.<br><b dir="ltr" style="display:block;margin-top:6px;font-size:12.5px">' +
      U.esc(name || '') + '</b></div>' +
      '<div class="tiny muted" style="margin-top:8px">النسخ التانية وبياناتك في التطبيق مش هيتأثروا.</div>' +
      '<button class="btn block danger" data-action="drive-del-yes" type="button" style="margin-top:12px">أيوه، امسحها</button>' +
      '<button class="btn ghost block" data-action="close-sheet" type="button">إلغاء</button>');
  }

  function deleteDriveBackup(id) {
    if (!id) return;
    U.closeSheet();
    U.toast('بمسح النسخة…');
    Drive.removeBackup(id).then(function () {
      S.driveAsk = null;
      U.toast('النسخة اتمسحت من Drive', 'good');
      loadDriveList(false);
    }).catch(function (err) {
      var msg = String((err && err.message) || err);
      U.toast(/timeout|popup|no_token|sign_in/.test(msg)
        ? 'محتاج تربط Drive تاني عشان أقدر أمسح.'
        : 'مش قادر أمسح النسخة: ' + DB.describe(err), 'bad');
    });
  }

  /* Restoring never overwrites blindly: a fresh copy of what is on the phone
     right now goes to Drive first, so there is always a way back. */
  function askRestoreDriveBackup(id, name) {
    if (!id) return;
    S.driveAsk = { id: id, name: name };
    U.openSheet('استرجاع نسخة من Drive',
      '<div class="notice">هجيب النسخة دي وأرجّعها في التطبيق:<br><b dir="ltr" style="display:block;margin-top:6px;font-size:12.5px">' +
      U.esc(name || '') + '</b><br><br>' +
      'النسخة بتتضاف على اللي عندك، مش بتمسحه. اللي موجود بيتحدّث، واللي مش موجود بيتضاف. وقبلها هحفظ نسخة من الوضع الحالي على Drive.' +
      '</div>' +
      '<button class="btn primary block" data-action="drive-restore-yes" type="button" style="margin-top:12px">أيوه، رجّعها</button>' +
      '<button class="btn ghost block" data-action="close-sheet" type="button">إلغاء</button>');
  }

  function restoreDriveBackup() {
    var ask = S.driveAsk;
    if (!ask || !ask.id) return;
    if (!online()) { U.toast('محتاج إنترنت عشان ترجّع النسخة.', 'bad'); return; }
    U.closeSheet();
    U.toast('بحفظ نسخة من الوضع الحالي الأول…');
    var saved = null;
    Drive.backupNow().then(function (r) {
      saved = r && r.ok ? r.name : null;
      U.toast('بجيب النسخة من Drive…');
      return Drive.downloadBackup(ask.id);
    }).then(function (data) {
      var counts = BACKUP_TABLES.map(function (t) { return { table: t, rows: (data.tables[t] || []).length }; })
        .filter(function (x) { return x.rows > 0; });
      var total = counts.reduce(function (a, b) { return a + b.rows; }, 0);
      if (!total) throw new Error('empty_backup');
      S.backupPending = data;
      S.driveAsk = null;
      backupRestore();
      if (saved) U.toast('اتحفظت نسخة من الوضع الحالي: ' + saved, 'good');
    }).catch(function (err) {
      var msg = String((err && err.message) || err);
      U.toast(/not_a_backup|empty_backup/.test(msg)
        ? 'الملف ده مش نسخة صالحة من التطبيق'
        : /timeout|popup|no_token|sign_in/.test(msg)
          ? 'محتاج تربط Drive تاني عشان أقدر أجيب النسخة'
          : 'مش قادر أجيب النسخة: ' + DB.describe(err), 'bad');
    });
  }

  /* What each table should hold now that the file went in, against what the app
     can actually read back. Rows that were already there only make the count
     larger, so the test is "at least what the file had". */
  function currentRows(table) {
    var z = S.zakat || {};
    var map = {
      income_sources: S.sources, source_details: S.details, income_entries: S.entries,
      month_marks: S.marks, month_expenses: S.expenses,
      zakat_years: z.years, zakat_payments: z.payments, zakat_entries: z.entries,
      expense_items: (S.expItems && S.expItems.items) || [],
      notes: (S.notes && S.notes.notes) || []
    };
    return (map[table] || []).length;
  }

  /* Only on an account that was empty: the six defaults that came with it, that
     nothing points at, and that the backup does not name, are not his. */
  function pruneEmptyDefaults(backupNames) {
    var used = {};
    (S.entries || []).forEach(function (e) { used[String(e.source_id)] = true; });
    (S.details || []).forEach(function (d) { used[String(d.source_id)] = true; });
    var spare = (S.sources || []).filter(function (s) {
      return s.is_default && !used[String(s.id)] &&
        (backupNames || []).indexOf(String(s.name || '').trim()) === -1;
    });
    if (!spare.length) return Promise.resolve(0);
    var gone = 0;
    return spare.reduce(function (chain, s) {
      return chain.then(function () {
        return DB.deleteSource(s.id).then(function () { gone++; }, function () {});
      });
    }, Promise.resolve()).then(function () {
      return loadData(true).then(function () { return gone; });
    }).then(function (n) {
      if (n) U.toast('اتشالوا ' + n + ' مصدر افتراضي مالهمش سجلات', 'good');
      return n;
    });
  }

  /* ---------------- ملخص لفترة، جاهز للمشاركة ---------------- */
  /* Google Keep takes text through the phone's share sheet, not a file, so the
     summary is a short Arabic note: each source with its total, then the period
     total. Income only — expenses, zakat and month marks never enter it. */
  /* ---------------- من السيرفر القديم ---------------- */
  /* His rows from before the move live on Supabase under his own login. This
     reads them with the public key that already ships in the app, signs in with
     the account he already had, and pushes them through the same import path the
     file restore uses. Nothing is written to Supabase. */
  function oldServerSheet(error) {
    var CFG = window.MY_INCOME_CONFIG || {};
    var has = !!(window.supabase && CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
    U.openSheet('هات بياناتك من السيرفر القديم',
      (error ? '<div class="notice warn">' + U.esc(error) + '</div>' : '') +
      '<div class="small muted" style="line-height:1.7;margin-bottom:10px">' +
      'اكتب الإيميل والباسورد اللي كنت بتدخل بيهم على النسخة القديمة. البيانات بتتقرأ مرة واحدة وتتحفظ في حسابك الجديد — ومش بيتغيّر أي حاجة على السيرفر القديم.</div>' +
      (has ? '' : '<div class="notice warn">إعدادات السيرفر القديم مش موجودة في النسخة دي.</div>') +
      '<div class="field"><label for="oldEmail">الإيميل القديم</label>' +
      '<input id="oldEmail" type="email" inputmode="email" dir="ltr" autocomplete="username" placeholder="name@example.com"></div>' +
      '<div class="field"><label for="oldPass">الباسورد القديم</label>' +
      '<div class="pass-wrap">' +
      '<input id="oldPass" type="password" dir="ltr" autocomplete="current-password" placeholder="••••••">' +
      '<button class="pass-eye" type="button" data-action="toggle-pass" data-target="oldPass" aria-label="إظهار الباسورد" aria-pressed="false">' + (V.eye ? V.eye(false) : '') + '</button>' +
      '</div></div>' +
      '<button class="btn block primary" data-action="old-server-pull" type="button"' + (has ? '' : ' disabled') + '>هات البيانات</button>');
  }

  function oldServerPull() {
    var CFG = window.MY_INCOME_CONFIG || {};
    var em = (document.getElementById('oldEmail') || {}).value || '';
    var pw = (document.getElementById('oldPass') || {}).value || '';
    em = String(em).trim();
    if (!em || !pw) return Promise.resolve(oldServerSheet('اكتب الإيميل والباسورد.'));
    var sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
    U.openSheet('بجيب البيانات…', '<div class="small muted">بستنى السيرفر القديم…</div>');
    return sb.auth.signInWithPassword({ email: em, password: pw }).then(function (r) {
      if (r && r.error) throw new Error(r.error.message || 'signin_failed');
      var order = C.RESTORE_ORDER;
      var got = {};
      return order.reduce(function (chain, table) {
        return chain.then(function () {
          return sb.from(table).select('*').then(function (res) {
            if (res && res.error) throw new Error(table + ': ' + (res.error.message || 'read_failed'));
            got[table] = (res && res.data) || [];
          });
        });
      }, Promise.resolve()).then(function () {
        var total = order.reduce(function (n, t) { return n + got[t].length; }, 0);
        if (!total) throw new Error('empty');
        return order.reduce(function (chain, table) {
          return chain.then(function () { return DB.importRows(table, got[table]); });
        }, Promise.resolve()).then(function () {
          return sb.auth.signOut().catch(function () {});
        }).then(function () {
          return loadData(true);
        }).then(function () {
          var lines = order.filter(function (t) { return got[t].length; }).map(function (t) {
            return '<div class="kv"><span>' + t + '</span><span>' + got[t].length + '</span></div>';
          }).join('');
          U.openSheet('وصلت البيانات',
            '<div class="notice">اتنقلت ' + total + ' سجل من السيرفر القديم لحسابك الجديد، واتأكدت إنها موجودة.</div>' + lines +
            '<button class="btn block primary" data-action="close-sheet" type="button" style="margin-top:10px">تمام</button>');
        });
      });
    }).catch(function (err) {
      var msg = String((err && err.message) || err);
      var arabic = /invalid login|invalid_credentials|400/i.test(msg)
        ? 'الإيميل أو الباسورد مش صح على السيرفر القديم.'
        : /empty/.test(msg)
          ? 'الحساب ده مفيهوش بيانات على السيرفر القديم.'
          : 'مقدرتش أجيب البيانات: ' + msg.slice(0, 120);
      oldServerSheet(arabic);
    });
  }

  /* ---------------- الدخول بحساب جوجل ---------------- */
  /* In the browser the Google popup hands Firebase an ID token. In the Android
     app the popup cannot open, so the sign-in goes out to the system browser and
     comes back through the app's own link — that path needs the Android client id
     from the console, and says so plainly until it is there. */
  /* The update path for the personal build: one file in his own Drive, read with
     the sign-in he already has. It never offers the public build. */
  /* There is deliberately no update path in the page. Android Play will carry
     updates; until then a new build is installed by hand, and nothing inside the
     app may download or install anything. The native install hook stays in the
     APK, unused, and wiring it is a decision for later. */

  function keepPicks() {
    var sel = S.keepSel || {};
    var out = [];
    Object.keys(sel).forEach(function (k) {
      if (!sel[k]) return;
      var m = /^(\d{4})-(\d{1,2})$/.exec(k);
      if (m) out.push({ year: +m[1], month: +m[2] });
      else if (/^\d{4}$/.test(k)) out.push({ year: +k, month: null });
    });
    return out;
  }

  function keepSheet() {
    var years = C.yearsWithData(S.entries);
    if (years.indexOf(S.year) === -1) years.push(S.year);
    years.sort(function (a, b) { return b - a; });
    var sel = S.keepSel || {};
    var intro = '<div class="small muted" style="line-height:1.6;margin-bottom:10px">اختار شهر أو أكتر، أو سنة كاملة. الملخص فيه الدخل بس — المصاريف والزكاة وعلامات الشهور مش بتدخل فيه.</div>';

    var picks = keepPicks();
    var sum = C.periodSummary(S.entries, S.sources, picks);
    S.keepText = sum.empty ? '' : sum.text;
    var result = '';
    if (!picks.length) {
      result = '<div class="notice">لسه مختارتش حاجة.</div>';
    } else if (sum.empty) {
      result = '<div class="notice warn">مفيش دخل مسجّل في الفترة دي، فمفيش حاجة تتبعت.</div>';
    } else {
      result = '<div class="card"><div class="section-title"><span>الملخص</span>' +
        '<span class="tiny muted">' + C.formatEGP(sum.total) + ' ج.م</span></div>' +
        '<div id="keepPreview" dir="rtl" style="white-space:pre-wrap;line-height:1.8;font-size:13.5px"></div></div>' +
        '<div class="row" style="gap:8px;margin:10px 0 12px">' +
        '<button type="button" class="btn" data-action="keep-share" style="flex:1">مشاركة</button>' +
        '<button type="button" class="btn ghost" data-action="keep-copy" style="flex:0 0 auto">نسخ النص</button></div>';
    }

    var picker = years.map(function (y) {
      var months = '';
      for (var m = 1; m <= 12; m++) {
        var key = y + '-' + m;
        months += '<button type="button" class="chip' + (sel[key] ? ' on' : '') + '" data-action="keep-toggle" data-key="' + key + '">' + C.monthName(m) + '</button>';
      }
      return '<div class="card" style="margin-bottom:10px">' +
        '<div class="section-title"><span>' + y + '</span>' +
        '<button type="button" class="chip' + (sel[String(y)] ? ' on' : '') + '" data-action="keep-toggle" data-key="' + y + '">السنة كلها</button></div>' +
        '<div class="chips" style="flex-wrap:wrap">' + months + '</div></div>';
    }).join('');

    /* the summary and its buttons come first, so a share is one tap; picking a
       different period is a scroll away, and the sheet keeps its place while he
       taps through the months */
    var body = document.getElementById('sheetBody');
    var keepScroll = body ? body.scrollTop : 0;
    U.openSheet('ملخص لفترة', intro + result + picker);
    var pre = document.getElementById('keepPreview');
    if (pre) pre.textContent = S.keepText;
    var nb = document.getElementById('sheetBody');
    if (nb) nb.scrollTop = keepScroll;
  }

  function keepToggle(key) {
    if (!S.keepSel) S.keepSel = {};
    var k = String(key);
    if (S.keepSel[k]) delete S.keepSel[k];
    else S.keepSel[k] = true;
    keepSheet();
  }

  function keepShare() {
    if (!S.keepText) return;
    var text = S.keepText;
    if (navigator.share) {
      navigator.share({ title: 'ملخص الدخل', text: text }).then(function () {
        U.toast('الملخص اتبعت', 'good');
      }, function (err) {
        /* he closed the share sheet — that is not an error worth a message */
        if (err && err.name === 'AbortError') return;
        keepCopy();
      });
      return;
    }
    keepCopy();
  }

  function keepCopy() {
    if (!S.keepText) return;
    var text = S.keepText;
    /* The old copy command works everywhere, including the phones where the
       clipboard promise never settles; the modern one is the second try. */
    var done = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      done = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) { done = false; }
    if (done) { U.toast('النص اتنسخ — الصقه في أي ملاحظة', 'good'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        U.toast('النص اتنسخ — الصقه في أي ملاحظة', 'good');
      }, function () { U.toast('مقدرتش أنسخ — علّم على النص وانسخه بإيدك.', 'bad'); });
      return;
    }
    U.toast('مقدرتش أنسخ — علّم على النص وانسخه بإيدك.', 'bad');
  }

  function verifyRestore(plan, results) {
    var short = [];
    (plan.ops || []).forEach(function (op) {
      var expected = (op.rows || []).length;
      if (!expected) return;
      var actual = currentRows(op.table);
      if (actual < expected) short.push({ table: op.table, expected: expected, actual: actual });
    });
    return { ok: !short.length, short: short };
  }

  /* ------------------------------------------------------------------ pins */
  function sheetBlockFor(sourceId) {
    var sheet = C.buildSheet(S.sources, S.entries, S.sheetYear, S.sheetMonth);
    return sheet.blocks.filter(function (b) { return String(b.source.id) === String(sourceId); })[0] || null;
  }

  function setPinned(sourceId, on) {
    S.sources = (S.sources || []).map(function (s) {
      return String(s.id) === String(sourceId) ? Object.assign({}, s, { pinned: on }) : s;
    });
  }

  function togglePin(sourceId) {
    var id = String(sourceId);
    S.pins = S.pins || {};
    var src = (S.sources || []).filter(function (s) { return String(s.id) === id; })[0];
    if (!src) return;
    var stored = S.pins[id];
    var on = !!(stored && Object.keys(stored).length);

    if (on) {
      delete S.pins[id];
      savePins();
      setPinned(id, false);
      render();
      DB.updateSource(id, { pinned: false })
        .then(function () { U.toast('اتشال التثبيت', 'good'); })
        .catch(function () { /* an install without the column keeps the local answer */ });
      return;
    }

    var block = sheetBlockFor(id);
    if (!block) return;
    var tpl = C.pinTemplate(block, S.sheetValues || {});
    if (!Object.keys(tpl).length) { U.toast('اكتب مبلغ الأول، وبعدها ثبّته', 'bad'); return; }
    S.pins[id] = tpl;
    savePins();
    setPinned(id, true);
    render();
    DB.updateSource(id, { pinned: true })
      .then(function () { U.toast('اتثبت — الأرقام دي هتنزل في كل شهر جديد', 'good'); })
      .catch(function () { U.toast('اتثبت على الجهاز ده', 'good'); });
  }

  /* A single amount line can be pinned from the sources screen. Same store as
     the month sheet's pin, so it is the same pin either way. */
  function pinLine(sourceId, label) {
    var id = String(sourceId);
    var key = C.pinKey(label === '' ? null : label);
    S.pins = S.pins || {};
    var tpl = S.pins[id] || {};
    var on = Object.prototype.hasOwnProperty.call(tpl, key);
    if (on) {
      delete tpl[key];
      if (Object.keys(tpl).length) S.pins[id] = tpl;
      else { delete S.pins[id]; setPinned(id, false); DB.updateSource(id, { pinned: false }).catch(function () {}); }
      savePins();
      render();
      U.toast('اتشال التثبيت', 'good');
      return;
    }
    var block = sheetBlockFor(id);
    if (!block) return;
    var line = block.lines.filter(function (l) { return C.pinKey(l.label) === key; })[0];
    if (!line) return;
    /* what he typed on the screen wins over what is stored, so he can type a new
       figure and pin it in one go */
    var typed = 0, typedAny = false;
    Array.prototype.forEach.call(document.querySelectorAll('[data-box]'), function (el) {
      var bid = el.getAttribute('data-box') || '';
      if (bid.indexOf(line.key + '#') !== 0) return;
      if (String(el.value).trim() === '') return;
      typed += C.parseAmount(el.value) || 0;
      typedAny = true;
    });
    var amount = typedAny ? C.round2(typed) : line.amount;
    if (amount === null || amount === undefined) { U.toast('اكتب مبلغ الأول، وبعدها ثبّته', 'bad'); return; }
    tpl[key] = amount;
    S.pins[id] = tpl;
    savePins();
    setPinned(id, true);
    render();
    DB.updateSource(id, { pinned: true }).catch(function () {});
    U.toast('اتثبت — هينزل لوحده في الشهور الجاية', 'good');
  }

  function capturePin(sourceId) {
    var id = String(sourceId);
    var block = sheetBlockFor(id);
    if (!block) return;
    var tpl = C.pinTemplate(block, S.sheetValues || {});
    if (!Object.keys(tpl).length) { U.toast('مفيش أرقام تتثبت', 'bad'); return; }
    S.pins = S.pins || {};
    S.pins[id] = tpl;
    savePins();
    U.toast('اتحدث المثبّت', 'good');
    render();
  }

  /* ------------------------------------------------------------------ import */
  function reviewImport(text) {
    /* An explicit text always wins: a file that just loaded must not be thrown away
       because the box on screen still holds the old, empty value. */
    var el = document.getElementById('importText');
    var src = (text === undefined || text === null)
      ? (el ? el.value : (S.importText || ''))
      : String(text);
    S.importText = src;
    var parsed = C.parseImport(src);
    S.importPreview = (parsed.rows.length || parsed.errors.length) ? parsed : null;
    if (!S.importPreview) {
      U.toast(src.trim()
        ? 'مفيش سطور مفهومة — كل سطر لازم يبقى: شهر | مصدر | مبلغ'
        : 'مفيش حاجة في الخانة', 'bad');
    }
    render();
  }

  function startImport(confirmed) {
    var p = S.importPreview;
    if (!p || !p.rows.length) { U.toast('راجع البيانات الأول', 'bad'); return; }
    if (p.errors.length) { U.toast('فيه سطور مش مفهومة', 'bad'); return; }
    if (!confirmed) {
      var months = {};
      p.months.forEach(function (m) { months[m.ym] = true; });
      var clash = (S.entries || []).filter(function (e) {
        var d = C.dateOf ? C.dateOf(e) : (e.entry_date || '');
        return months[String(d).slice(0, 7)];
      });
      if (clash.length) {
        U.openSheet('تأكيد',
          '<div class="notice">فيه ' + clash.length + ' سجل موجود بالفعل في الشهور اللي في الملف. لو كملت هيتضافوا فوقيهم، مش هيتمسحوا.</div>' +
          '<button class="btn primary block" data-action="import-save-confirmed" type="button">أيوه، كمّل</button>' +
          '<button class="btn ghost block" data-action="close-sheet" type="button">رجوع</button>');
        return;
      }
    }
    U.closeSheet();
    U.toast('بيتحفظ…');

    var byName = {};
    (S.sources || []).forEach(function (s) { byName[String(s.name).toLowerCase()] = s; });
    /* a block may name a source the way the app shows it */
    var SOURCE_ALIASES = { 'إيمان': 'Eman' };
    function canonSource(n) { return SOURCE_ALIASES[String(n).trim()] || String(n).trim(); }
    var missing = p.sourceNames.map(canonSource).filter(function (n, i, all) {
      return all.indexOf(n) === i && !byName[n.toLowerCase()];
    });

    var work = missing.reduce(function (chain, name) {
      return chain.then(function () {
        var color = C.pickColor((S.sources || []).map(function (s) { return s.color; }));
        var order = (S.sources || []).reduce(function (a, s) { return Math.max(a, s.sort_order || 0); }, 10) + 1;
        return DB.addSource({ name: name, color: color, is_default: false, sort_order: order })
          .then(function (saved) {
            S.sources = C.sortSources((S.sources || []).concat([saved]));
            byName[String(saved.name).toLowerCase()] = saved;
          });
      });
    }, Promise.resolve());

    work.then(function () {
      var rows = p.rows.map(function (r) {
        return {
          entry_date: r.ym + '-01',
          source_id: byName[canonSource(r.source).toLowerCase()].id,
          amount: r.amount,
          detail: r.detail ? C.canonDetail(r.detail) : null
        };
      });
      var chunks = [];
      for (var i = 0; i < rows.length; i += 40) chunks.push(rows.slice(i, i + 40));
      return chunks.reduce(function (chain, chunk) {
        return chain.then(function () {
          return Promise.all(chunk.map(function (row) { return DB.addEntry(row); }));
        });
      }, Promise.resolve());
    }).then(function () {
      S.importPreview = null;
      S.importText = '';
      return loadData(true).then(function () {
        S.view = 'landing';
        U.toast('اتحفظت ' + p.rows.length + ' سجل', 'good');
        render();
      });
    }).catch(function (err) {
      U.toast(DB.describe(err), 'bad');
    });
  }

  /* report=true means he pressed the button, so the answer must be visible
     whatever the cache holds: a toast, and a line on الإعدادات that stays. */
  function loadData(quiet, report) {
    /* a local session loads too: its rows come from the phone, and the six
       default sources are made there when the store is empty */
    if (!S.user) return;
    if (!quiet) { if (!S.entries.length) S.status = 'loading'; }
    render();
    return DB.load().then(function (d) {
      applyData(d);
      S.status = 'ready';
      S.errorText = '';
      S.refresh = { at: Date.now(), ok: true, text: '', raw: '' };
      saveCache();
      parseHash();
      render();
      if (report) U.toast('اتحدّث من السيرفر — ' + S.entries.length + ' سجل', 'good');
      setTimeout(cleanupDetailNames, 800);
      /* the same name twice is never what he wants: three Side Clinic cards was
         three rows with the same name. This runs once a session, after the data
         is in, and moves every row onto the copy that carries the rows. */
      if (!S._merging && duplicateGroups().length) {
        S._merging = true;
        setTimeout(function () {
          mergeDuplicateSources().catch(function () {}).then(function () { S._merging = false; });
        }, 800);
      }
      return ensureDefaults();
    }).catch(function (err) {
      S.errorText = DB.describe(err);
      S.refresh = { at: Date.now(), ok: false, text: S.errorText,
        raw: DB.rawError ? DB.rawError(err) : String((err && err.message) || err || '') };
      if (!S.entries.length && !S.sources.length) S.status = 'error';
      else S.status = 'stale';
      render();
      if (report) U.toast('التحديث فشل: ' + S.errorText, 'bad');
    });
  }

  /* An account created before the schema ran has no default sources yet. */
  function ensureDefaults() {
    /* The six are made once, on an empty store, and never again: putting back any
       missing name is what let two loads create the same default twice. */
    if ((S.sources || []).length > 0 || !online()) return Promise.resolve();
    var have = [];
    var missing = C.DEFAULT_SOURCES.slice();
    /* Two loads can land at once (the app reloads itself when the service worker
       takes over). Supabase refuses the second set with a unique index; Firestore
       has no such rule, so the server is asked again before anything is written. */
    return DB.load().then(function (fresh) {
      var now = ((fresh && fresh.sources) || []).map(function (s) { return s.name; });
      var still = missing.filter(function (d) { return now.indexOf(d.name) === -1; });
      if (!still.length) return null;
      return Promise.all(still.map(function (d, i) {
        return DB.addSource({ name: d.name, color: d.color, is_default: true, sort_order: i + 1 }).catch(function () { return null; });
      }));
    }).then(function () { return loadData(true); }).then(function () { return dedupeSources(); });
  }

  /* The same name twice is never what he wants. Keep the copy that carries rows,
     and only ever drop one that nothing points at. */
  function dedupeSources() {
    var byName = {}, used = {};
    (S.entries || []).forEach(function (e) { used[String(e.source_id)] = true; });
    (S.details || []).forEach(function (d) { used[String(d.source_id)] = true; });
    (S.sources || []).forEach(function (s) {
      var k = String(s.name || '').trim();
      (byName[k] = byName[k] || []).push(s);
    });
    var extra = [];
    Object.keys(byName).forEach(function (k) {
      var list = byName[k];
      if (list.length < 2) return;
      var keeper = list.filter(function (s) { return used[String(s.id)]; })[0] || list[0];
      list.forEach(function (s) { if (String(s.id) !== String(keeper.id) && !used[String(s.id)]) extra.push(s); });
    });
    if (!extra.length) return Promise.resolve(0);
    return extra.reduce(function (chain, s) {
      return chain.then(function () { return DB.deleteSource(s.id).catch(function () {}); });
    }, Promise.resolve()).then(function () { return loadData(true); }).then(function () { return extra.length; });
  }

  /* One name, one card. Every row of every duplicate moves onto the copy that
     carries the rows, then the duplicate is removed, so no amount is ever lost.
     It runs by itself after a load while duplicates exist, and from الإعدادات. */
  function sourceKey(name) {
    return String(name || '')
      .replace(/[\u200e\u200f\u061c\u00a0]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function duplicateGroups() {
    var groups = {};
    (S.sources || []).forEach(function (s) {
      var k = sourceKey(s.name);
      (groups[k] = groups[k] || []).push(s);
    });
    var out = [];
    Object.keys(groups).forEach(function (k) { if (groups[k].length > 1) out.push(groups[k]); });
    return out;
  }

  function rowsFor(sourceId) {
    var n = 0;
    (S.entries || []).forEach(function (e) { if (String(e.source_id) === String(sourceId)) n++; });
    (S.details || []).forEach(function (d) { if (String(d.source_id) === String(sourceId)) n++; });
    return n;
  }

  function mergeDuplicateSources(manual) {
    var groups = duplicateGroups();
    if (!groups.length) {
      if (manual) U.toast('مفيش مصادر مكررة — كل اسم عنده كارت واحد', 'good');
      return Promise.resolve({ merged: 0, moved: 0, failed: 0 });
    }
    var plans = groups.map(function (list) {
      var sorted = list.slice().sort(function (a, b) { return rowsFor(b.id) - rowsFor(a.id); });
      return { keeper: sorted[0], others: sorted.slice(1) };
    });
    var chain = Promise.resolve();
    var moved = 0, removed = 0, failed = 0;
    plans.forEach(function (p) {
      p.others.forEach(function (dup) {
        (S.entries || []).forEach(function (e) {
          if (String(e.source_id) !== String(dup.id)) return;
          moved++;
          chain = chain.then(function () {
            return DB.updateEntry(e.id, { source_id: p.keeper.id }).catch(function () { failed++; });
          });
        });
        (S.details || []).forEach(function (d) {
          if (String(d.source_id) !== String(dup.id)) return;
          chain = chain.then(function () { return DB.deleteDetail(d.id).catch(function () {}); });
        });
        removed++;
        chain = chain.then(function () { return DB.deleteSource(dup.id).catch(function () { failed++; }); });
      });
    });
    if (manual) U.toast('بيدمج المصادر…');
    return chain.then(function () { return loadData(true); }).then(function () {
      if (manual) {
        if (failed) U.toast('اتدمج ' + (removed - failed) + ' من ' + removed + '، وفيه ' + failed + ' ما اتمسحوش', 'bad');
        else U.toast('اتدمج ' + removed + ' مصدر مكرر، واتنقل ' + moved + ' مبلغ — مفيش رقم ضاع', 'good');
      }
      return { merged: removed - failed, moved: moved, failed: failed };
    });
  }

  /* Show or hide the password he is typing. It never submits the form and never
     touches the value: only the input type changes, and the caret stays put. */
  function togglePassword(target) {
    var input = document.getElementById(target || 'password') || document.getElementById('password');
    if (!input) return;
    var show = input.type === 'password';
    var start = null, end = null;
    try { start = input.selectionStart; end = input.selectionEnd; } catch (e) {}
    input.type = show ? 'text' : 'password';
    var btn = document.querySelector('.pass-eye[data-target="' + (target || '') + '"]') ||
              (input.parentNode && input.parentNode.querySelector('.pass-eye'));
    if (btn) {
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      btn.setAttribute('aria-label', show ? 'إخفاء الباسورد' : 'إظهار الباسورد');
      btn.classList.toggle('on', show);
      btn.innerHTML = V.eye ? V.eye(show) : btn.innerHTML;
    }
    try {
      input.focus();
      if (start !== null) input.setSelectionRange(start, end);
    } catch (e) {}
  }

  function doAuth(form) {
    var email = (form.email.value || '').trim();
    var pass = form.password.value || '';
    S.authEmail = email;
    S.authError = '';
    if (!email || email.indexOf('@') === -1) { S.authError = 'اكتب الإيميل صح.'; render(); return; }
    if (pass.length < 6) { S.authError = 'الباسورد 6 حروف أو أرقام على الأقل.'; render(); return; }
    if (!online()) { S.authError = 'محتاج إنترنت عشان تسجّل الدخول.'; render(); return; }
    S.authBusy = true; render();

    var p = S.authMode === 'up' ? DB.signUp(email, pass) : DB.signIn(email, pass);
    p.then(function (res) {
      S.authBusy = false;
      if (res && res.needsConfirm) {
        S.authError = 'اتعمل حساب، لكن لازم تأكد الإيميل الأول. افتح الرسالة اللي وصلت على ' + email + ' ودوس التأكيد، وبعدها سجّل الدخول.';
        S.authMode = 'in';
        render();
        return;
      }
      var user = res && res.user ? res.user : res;
      if (user && user.id) startSession(user);
      else { S.authError = 'حصلت مشكلة في تسجيل الدخول. جرّب تاني.'; render(); }
    }).catch(function (err) {
      S.authBusy = false;
      S.authError = DB.describe(err);
      render();
    });
  }

  function signOut() {
    try { localStorage.removeItem(cacheKey()); } catch (e) {}
    S.user = null; S.email = ''; S.sources = []; S.entries = []; S.marks = []; S.details = []; S.expenses = [];
    S.status = 'auth'; S.view = 'dash';
    DB.signOut();
    render();
  }

  /* ------------------------------------------------------------------ entries */
  function openEntry(opts) {
    var o = opts || {};
    var d = { entry_date: C.todayISO(), source_id: '', detail: '', amount: '', place: '', person: '', notes: '' };
    if (o.id) {
      var e = S.entries.filter(function (x) { return String(x.id) === String(o.id); })[0];
      if (!e) return;
      d = {
        id: e.id, entry_date: C.dateOf(e) || C.todayISO(), source_id: e.source_id,
        detail: e.detail || '', amount: String(e.amount), place: e.place || '',
        person: e.person || '', notes: e.notes || ''
      };
    } else {
      if (o.year && o.month) {
        var y = o.year, m = ('0' + o.month).slice(-2);
        var today = C.todayISO();
        d.entry_date = (today.slice(0, 7) === y + '-' + m) ? today : y + '-' + m + '-01';
      }
      if (o.sourceId) d.source_id = o.sourceId;
    }
    S.draft = d; S.draftErrors = {}; S.saveError = '';
    S.view = 'entry';
    render();
    var el = document.getElementById('amount');
    if (el && !o.id) el.focus();
  }

  function readEntryForm(form) {
    return {
      id: S.draft && S.draft.id,
      entry_date: form.entry_date.value,
      source_id: form.source_id.value,
      detail: form.detail.value,
      amount: form.amount.value,
      place: form.place.value,
      person: form.person.value,
      notes: form.notes.value
    };
  }

  function saveEntry(form) {
    var draft = readEntryForm(form);
    var check = C.validateEntry(draft, S.sources);
    S.draft = draft;
    S.draftErrors = check.errors;
    S.saveError = '';
    if (!check.ok) {
      render();
      /* the form can be longer than the screen: bring the first thing that needs
         fixing into view and say it out loud, so the save never looks dead */
      var firstBad = document.querySelector('.field.err input, .field.err select, .field.err textarea, .field.err');
      if (firstBad && firstBad.scrollIntoView) firstBad.scrollIntoView({ block: 'center' });
      var why = Object.keys(check.errors || {}).map(function (k) { return check.errors[k]; }).filter(Boolean)[0];
      if (why) U.toast(why, 'bad');
      return;
    }
    if (!online()) { S.saveError = 'محتاج إنترنت عشان تحفظ.'; render(); return; }

    var row = {
      entry_date: check.date, source_id: draft.source_id, detail: draft.detail,
      amount: check.amount, place: draft.place, person: draft.person, notes: draft.notes
    };
    S.saving = true; render();
    var p = draft.id ? DB.updateEntry(draft.id, row) : DB.addEntry(row);
    p.then(function (saved) {
      S.saving = false;
      if (draft.id) {
        S.entries = S.entries.map(function (e) { return String(e.id) === String(saved.id) ? saved : e; });
      } else {
        S.entries = [saved].concat(S.entries);
      }
      saveCache();
      U.toast(draft.id ? 'اتعدّل' : 'اتحفظ', 'good');
      S.monthView = { year: C.yearOf(saved), month: C.monthOf(saved) };
      S.year = C.yearOf(saved); S.month = C.monthOf(saved);
      S.view = 'month';
      S.draft = null;
      render();
    }).catch(function (err) {
      S.saving = false;
      S.saveError = DB.describe(err);
      render();
    });
  }

  function confirmDeleteEntry(id) {
    var e = S.entries.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!e) return;
    U.openSheet('تأكيد الحذف',
      '<div class="notice">هتحذف سجل <b>' + U.esc(fmtPlain(e.amount)) + ' ج.م</b> — ' +
      U.esc(C.sourceName(S.sources, e.source_id)) + ' — ' + U.esc(C.dateOf(e) || '') + '.</div>' +
      '<button class="btn danger block" data-action="confirm-del-entry" data-id="' + U.esc(id) + '" type="button">أيوه، احذفه</button>' +
      '<button class="btn ghost block" data-action="close-sheet" type="button">إلغاء</button>');
  }

  function fmtPlain(n) { return C.formatEGP(n); }

  /* ------------------------------------------------------------------ drill-down
     Every year figure opens the rows behind it: the months that carry a number,
     then the rows inside the month with the source, the date and the amount. */
  function yearRows(kind, year) {
    var rows = [];
    if (kind === 'expenses') {
      var byMonth = {};
      ((S.expItems && S.expItems.items) || []).forEach(function (r) {
        if (+r.year !== +year) return;
        var a = C.parseAmount(r.amount) || 0;
        if (!a) return;
        byMonth[+r.month] = C.round2((byMonth[+r.month] || 0) + a);
      });
      Object.keys(byMonth).sort(function (a, b) { return a - b; }).forEach(function (m) {
        rows.push({ month: +m, total: byMonth[m] });
      });
    } else {
      C.monthlyTotals(S.entries, year).forEach(function (m) {
        if (m.total === null) return;
        rows.push({ month: m.month, total: m.total, count: m.count });
      });
    }
    return rows;
  }

  function monthRows(kind, year, month) {
    var rows = [];
    if (kind === 'expenses') {
      /* the fixed lines carry their name on the board, not on the row */
      var nameOf = {};
      try {
        (C.expenseBoard((S.expItems && S.expItems.items) || [], year, month).lines || []).forEach(function (l) {
          if (l && l.slot) nameOf[String(l.slot)] = l.label;
        });
      } catch (e) { }
      ((S.expItems && S.expItems.items) || []).forEach(function (r) {
        if (+r.year !== +year || +r.month !== +month) return;
        var a = C.parseAmount(r.amount) || 0;
        if (!a) return;
        rows.push({ label: (r.label && r.label.trim()) || nameOf[String(r.slot)] || 'بند', amount: a });
      });
    } else {
      S.entries.filter(function (e) { return C.yearOf(e) === +year && C.monthOf(e) === +month; })
        .sort(function (a, b) { return String(C.dateOf(a)).localeCompare(String(C.dateOf(b))); })
        .forEach(function (e) {
          var src = (S.sources || []).filter(function (s) { return String(s.id) === String(e.source_id); })[0];
          rows.push({
            label: src ? C.displayName(src.name) : 'مصدر محذوف',
            amount: C.num(e.amount), date: C.dateOf(e) || '', id: e.id, orphan: !src
          });
        });
    }
    return rows;
  }

  function yearDrillSheet(kind) {
    var year = S.expYear || new Date().getFullYear();
    if (kind === 'orphans') {
      var orph = S.entries.filter(function (e) {
        return !(S.sources || []).some(function (s) { return String(s.id) === String(e.source_id); });
      }).sort(function (a, b) { return String(C.dateOf(a)).localeCompare(String(C.dateOf(b))); });
      var tot = C.round2(orph.reduce(function (a, e) { return a + C.num(e.amount); }, 0));
      var oh = orph.length
        ? '<div class="notice">المبالغ دي اتسجلت على مصادر اتمسحت، وعشان كده مفيش مصدر بيعرضها، لكنها لسه داخلة في إجمالي دخل السنة. امسحها من هنا وهيخرج من الإجمالي.</div>' +
          '<div class="kv total"><span>الإجمالي</span><span>' + U.fmt(tot) + ' ج.م</span></div>' +
          orph.map(function (e) {
            return '<div class="drill-row"><span class="drill-l">مصدر محذوف <i>' + U.esc(C.dateOf(e) || '') + '</i></span>' +
              '<b>' + U.fmt(C.num(e.amount)) + ' ج.م</b>' +
              '<button class="drill-x" type="button" data-action="del-entry" data-id="' + U.esc(e.id) + '" aria-label="امسح المبلغ">✕</button></div>';
          }).join('')
        : '<div class="notice">مفيش أي مبالغ على مصادر متمسحة.</div>';
      U.openSheet('مبالغ على مصادر اتمسحت', oh + '<button class="btn ghost block" data-action="close-sheet" type="button">تمام</button>');
      return;
    }
    var rows = yearRows(kind, year);
    var total = C.round2(rows.reduce(function (a, r) { return a + r.total; }, 0));
    var label = kind === 'expenses' ? 'مصاريف السنة ' : 'دخل السنة ';
    /* the same shape as the income screen: a stacked list of months, each one
       opening onto the sources (or the expense lines) that make it up */
    var list = rows.length ? rows.map(function (r) {
      return '<button type="button" class="mrow" data-action="drill-month" data-kind="' + U.esc(kind) +
        '" data-year="' + year + '" data-month="' + r.month + '">' +
        '<span class="mrow-ico">' + '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>' + '</span>' +
        '<span class="mrow-main"><b>' + C.monthName(r.month) + ' ' + year + '</b>' +
        (r.count ? '<span class="mrow-sym">' + r.count + ' سجل</span>' : '') + '</span>' +
        '<span class="mrow-amt">' + U.fmt(r.total) + '</span>' +
        '<svg class="mrow-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>' +
        '</button>';
    }).join('') : '<div class="empty" style="padding:18px"><p>مفيش أي أرقام للسنة دي لسه.</p></div>';
    var html = '<div class="kv total"><span>إجمالي ' + label + year + '</span><span>' +
      (rows.length ? U.fmt(total) + ' ج.م' : '—') + '</span></div>' +
      '<div class="mlist" style="margin-top:10px">' + list + '</div>' +
      '<div class="small muted" style="margin-top:10px">دوس على أي شهر تشوف ' + (kind === 'expenses' ? 'بنود الشهر' : 'مصادر الشهر') + '.</div>';
    U.openSheet(label + year, html + '<button class="btn ghost block" data-action="close-sheet" type="button">تمام</button>');
  }

  function monthDrillSheet(kind, year, month) {
    var rows = monthRows(kind, year, month);
    var total = C.round2(rows.reduce(function (a, r) { return a + r.amount; }, 0));
    var body = '';
    if (!rows.length) {
      body = '<div class="notice">مفيش أي بند في الشهر ده.</div>';
    } else if (kind === 'expenses') {
      body = rows.map(function (r) {
        return '<div class="mrow static"><span class="mrow-main"><b>' + U.esc(r.label) + '</b></span>' +
          '<span class="mrow-amt">' + U.fmt(r.amount) + '</span></div>';
      }).join('');
    } else {
      /* one row per source, with the number of amounts behind it */
      var order = [], groups = {};
      rows.forEach(function (r) {
        if (r.orphan) { order.push({ key: 'orphan:' + r.id, label: 'مصدر محذوف', date: r.date, amount: r.amount, id: r.id, orphan: true }); return; }
        if (!groups[r.label]) { groups[r.label] = { key: r.label, label: r.label, amount: 0, count: 0 }; order.push(groups[r.label]); }
        groups[r.label].amount = C.round2(groups[r.label].amount + r.amount);
        groups[r.label].count++;
      });
      body = order.map(function (g) {
        return '<div class="mrow static"><span class="mrow-main"><b>' + U.esc(g.label) + '</b>' +
          '<span class="mrow-sym">' + (g.orphan ? U.esc(g.date || '') : g.count + ' مبلغ') + '</span></span>' +
          '<span class="mrow-amt">' + U.fmt(g.amount) + '</span>' +
          (g.orphan ? '<button class="drill-x" type="button" data-action="del-entry" data-id="' + U.esc(g.id) + '" aria-label="امسح المبلغ">✕</button>' : '') +
          '</div>';
      }).join('');
    }
    var html = '<div class="kv total"><span>إجمالي الشهر</span><span>' + U.fmt(total) + ' ج.م</span></div>' +
      '<div class="mlist" style="margin-top:10px">' + body + '</div>';
    U.openSheet((kind === 'expenses' ? 'مصاريف ' : 'دخل ') + C.monthName(month) + ' ' + year, html +
      '<button class="btn ghost block" data-action="close-sheet" type="button">تمام</button>');
  }

  function deleteEntry(id) {
    /* no internet guard: his data lives on the phone, and a delete that only
       works online would leave him stuck with a wrong amount */
    DB.deleteEntry(id).then(function () {
      S.entries = S.entries.filter(function (e) { return String(e.id) !== String(id); });
      saveCache();
      U.closeSheet();
      U.toast('اتحذف', 'good');
      if (S.view === 'entry') { S.view = 'month'; S.draft = null; }
      render();
    }).catch(function (err) { U.closeSheet(); U.toast(DB.describe(err), 'bad'); });
  }

  /* ------------------------------------------------------------------ sources */
  function addSource(form) {
    var name = (form.name.value || '').trim();
    if (!name) { U.toast('اكتب اسم المصدر', 'bad'); return; }
    if (S.sources.some(function (s) { return s.name.toLowerCase() === name.toLowerCase(); })) {
      U.toast('الاسم ده موجود بالفعل', 'bad'); return;
    }
    if (!online()) { U.toast('محتاج إنترنت.', 'bad'); return; }
    var color = C.pickColor(S.sources.map(function (s) { return s.color; }));
    var order = S.sources.reduce(function (a, s) { return Math.max(a, s.sort_order || 0); }, 10) + 1;
    DB.addSource({ name: name, color: color, is_default: false, sort_order: order }).then(function (saved) {
      S.sources = C.sortSources(S.sources.concat([saved]));
      saveCache(); U.toast('اتضاف المصدر', 'good'); render();
    }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  function renameSource(id) {
    var s = S.sources.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!s || s.is_default) return;
    U.openSheet('اسم المصدر',
      '<div class="field"><label>الاسم</label><input id="newName" type="text" value="' + U.esc(s.name) + '"></div>' +
      '<button class="btn primary block" data-action="save-rename" data-id="' + U.esc(id) + '" type="button">حفظ</button>');
    var el = document.getElementById('newName');
    if (el) { el.focus(); el.select(); }
  }

  function colorSource(id) {
    var s = S.sources.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!s || s.is_default) return;
    U.openSheet('لون المصدر',
      '<div class="swatches">' + C.PALETTE.map(function (c) {
        return '<button type="button" class="swatch-btn ' + (c.toLowerCase() === String(s.color).toLowerCase() ? 'on' : '') + '"' +
          ' style="background:' + c + '" data-action="save-color" data-id="' + U.esc(id) + '" data-color="' + c + '" aria-label="' + c + '"></button>';
      }).join('') + '</div>');
  }

  function deleteSource(id) {
    var s = S.sources.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!s) return;
    /* The six he named stay protected: they are the list he agreed on, and a
       deleted one would leave him with a source list that no longer matches it.
       The control is still there and says why, in a sheet, not a toast. */
    if (s.is_default) {
      U.openSheet('المصادر الستة الأساسية',
        '<div class="notice">«' + U.esc(C.displayName(s.name)) + '» واحد من الستة اللي إنت سميتهم، ومش بيتمسح. ' +
        'تقدر تغيّر اسمه أو لونه من جوه المصدر، أو تضيف مصادر تانية وتشيلها زي ما تحب.</div>' +
        '<button class="btn block" data-action="close-sheet" type="button">تمام</button>');
      return;
    }
    var mine = S.entries.filter(function (e) { return String(e.source_id) === String(id); });
    var others = C.sortSources(S.sources).filter(function (x) { return String(x.id) !== String(id); });
    if (!mine.length) {
      U.openSheet('حذف مصدر',
        '<div class="notice">هتحذف «' + U.esc(C.displayName(s.name)) + '». مفيش أي مبلغ عليه، فمش هيأثر على أي سجل.' +
        '</div>' +
        '<button class="btn danger block" data-action="confirm-del-source" data-id="' + U.esc(id) + '" type="button">أيوه، احذفه</button>' +
        '<button class="btn ghost block" data-action="close-sheet" type="button">إلغاء</button>');
      return;
    }
    /* it carries amounts: say how many and how much, and give him a way to keep
       them by moving them somewhere else first */
    var total = 0;
    mine.forEach(function (e) { total += C.num(e.amount) || 0; });
    U.openSheet('حذف مصدر عليه مبالغ',
      '<div class="notice">«' + U.esc(C.displayName(s.name)) + '» عليه <b>' + mine.length + '</b> مبلغ بإجمالي <b>' +
      U.fmt(C.round2(total)) + ' ج.م</b>. لو مسحت المصدر، المبالغ دي هتتمسح معاه.' +
      '</div>' +
      (others.length
        ? '<div class="field" style="margin-top:10px"><label for="moveTo">انقلهم لمصدر تاني الأول</label>' +
          '<select id="moveTo" data-input="move-to">' + others.map(function (o) {
            return '<option value="' + U.esc(o.id) + '">' + U.esc(C.displayName(o.name)) + '</option>';
          }).join('') + '</select></div>' +
          '<button class="btn primary block" data-action="move-source-rows" data-id="' + U.esc(id) + '" type="button">انقل المبالغ وبعدين امسح المصدر</button>'
        : '') +
      '<button class="btn danger block" data-action="confirm-del-source" data-id="' + U.esc(id) + '" type="button" style="margin-top:10px">امسح المصدر ومبالغه (' + mine.length + ')</button>' +
      '<button class="btn ghost block" data-action="close-sheet" type="button" style="margin-top:8px">إلغاء</button>');
  }

  /* Move every amount of one source to another, then remove the empty source. */
  function moveSourceRows(fromId, toId) {
    var rows = (S.entries || []).filter(function (e) { return String(e.source_id) === String(fromId); });
    if (!rows.length) return Promise.resolve(0);
    var chain = Promise.resolve(), failed = 0;
    rows.forEach(function (e) {
      chain = chain.then(function () {
        return DB.updateEntry(e.id, { source_id: toId }).catch(function () { failed++; });
      });
    });
    return chain.then(function () {
      if (failed) throw new Error('move_failed');
      return DB.deleteSource(fromId);
    }).then(function () { return loadData(true); }).then(function () {
      U.closeSheet();
      U.toast('اتنقل ' + (rows.length - failed) + ' مبلغ، واتمسح المصدر', 'good');
      return rows.length;
    });
  }

  function detailsSheet(id) {
    var s = S.sources.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!s) return;
    var mine = (S.details || []).filter(function (d) { return String(d.source_id) === String(id); });
    U.openSheet('تفاصيل «' + s.name + '»',
      (mine.length ? mine.map(function (d) {
        return '<div class="row between"><span>' + U.esc(d.name) + '</span>' +
          '<button class="icon-btn sm" data-action="del-detail" data-id="' + U.esc(d.id) + '" data-source="' + U.esc(id) + '" type="button" aria-label="حذف">×</button></div>';
      }).join('') : '<div class="small muted">مفيش تفاصيل فرعية لسه.</div>') +
      '<div class="divider"></div>' +
      '<div class="inline-form"><input id="newDetail" type="text" placeholder="تفصيل جديد" autocomplete="off">' +
      '<button class="btn primary sm" data-action="add-detail" data-source="' + U.esc(id) + '" type="button">أضف</button></div>' +
      '<div class="notice">التفاصيل بتظهر كاقتراحات في شاشة إضافة الدخل — تقدر تكتب أي تفصيل تاني وقتها.</div>');
  }

  /* ------------------------------------------------------------------ month sheet */
  function openSheetFor(opts) {
    var o = opts || {};
    var y = +o.year || S.monthView.year || new Date().getFullYear();
    var m = +o.month || S.monthView.month || (new Date().getMonth() + 1);
    S.sheetYear = y;
    S.sheetMonth = m;
    S.sheetValues = {};
    S.sheetBoxes = {};
    S.extraBoxes = {};
    S.view = 'sheet';
    render();
  }

  function collectSheetValues() {
    var out = {};
    Array.prototype.forEach.call(view.querySelectorAll('[data-box]'), function (el) {
      out[el.getAttribute('data-box')] = el.value;
    });
    /* the day he picked for each new amount, kept beside the amount itself */
    S.sheetDates = {};
    Array.prototype.forEach.call(view.querySelectorAll('[data-date]'), function (el) {
      S.sheetDates[el.getAttribute('data-date')] = el.value;
    });
    return out;
  }

  /* A new box is added into the page itself, so nothing he already typed is
     re-rendered or lost. The id continues the #n0, #n1… series of that line. */
  function addSheetBox(key) {
    var wrap = document.querySelector('.ml-boxes[data-wrap="' + key.replace(/"/g, '') + '"]');
    if (!wrap) return;
    var blanks = Array.prototype.filter.call(wrap.querySelectorAll('[data-box]'), function (el) {
      return /#n\d+$/.test(el.getAttribute('data-box'));
    }).length;
    var box = document.createElement('input');
    box.className = 'ml-amt';
    box.type = 'text';
    box.inputMode = 'decimal';
    box.dir = 'ltr';
    box.placeholder = '—';
    box.setAttribute('data-box', key + '#n' + blanks);
    box.setAttribute('data-line', key);
    box.setAttribute('aria-label', 'مبلغ');
    var btn = wrap.querySelector('[data-action="add-box"]');
    wrap.insertBefore(box, btn || null);
    S.extraBoxes = S.extraBoxes || {};
    S.extraBoxes[key] = blanks + 1;
    /* the new amount needs its own day as well: copy the day box already on the
       line, so the month limits and the default stay exactly the same */
    var lineEl = (wrap.closest ? wrap.closest('.ml-line') : null) || wrap.parentNode;
    var dates = (lineEl && lineEl.nextElementSibling && lineEl.nextElementSibling.classList &&
      lineEl.nextElementSibling.classList.contains('ml-dates')) ? lineEl.nextElementSibling
      : (lineEl && lineEl.parentNode ? lineEl.parentNode.querySelector('.ml-dates') : null);
    if (dates) {
      var item = document.createElement('label');
      item.className = 'ml-date-item';
      var lbl = document.createElement('span');
      lbl.className = 'tiny muted';
      var d = document.createElement('input');
      d.className = 'ml-date';
      d.type = 'date';
      d.setAttribute('data-date', key + '#n' + blanks);
      /* the limits and the default come from the line itself, so the day can never
         fall outside the month being saved */
      d.value = dates.getAttribute('data-dflt') || '';
      if (dates.getAttribute('data-min')) d.min = dates.getAttribute('data-min');
      if (dates.getAttribute('data-max')) d.max = dates.getAttribute('data-max');
      item.appendChild(lbl); item.appendChild(d);
      dates.appendChild(item);
      Array.prototype.forEach.call(dates.querySelectorAll('.ml-date-item .tiny'), function (el, i) {
        el.textContent = 'تاريخ المبلغ ' + (i + 1);
      });
    }
    if (box.focus) box.focus();
  }

  function saveSheet() {
    var values = collectSheetValues();
    S.sheetBoxes = values;
    var sheet = C.buildSheet(S.sources, S.entries, S.sheetYear, S.sheetMonth);
    var plan = C.sheetPlanBoxes(sheet, values, S.extraBoxes || {});
    if (!plan.ops.length) { U.toast('مفيش حاجة اتغيرت', 'good'); return; }
    var bad = Object.keys(values).filter(function (k) {
      return String(values[k]).trim() !== '' && C.parseAmount(values[k]) === null;
    });
    if (bad.length) { U.toast('فيه مبلغ مش مكتوب بالأرقام', 'bad'); return; }

    if (plan.deletes > 0) {
      U.openSheet('تأكيد',
        '<div class="notice">هتشيل ' + plan.deletes + ' مبلغ كان مسجّل في الشهر ده، لأنك سيبته فاضي. الباقي هيتحفظ.</div>' +
        '<button class="btn primary block" data-action="confirm-save-sheet" type="button">أيوه، احفظ</button>' +
        '<button class="btn ghost block" data-action="close-sheet" type="button">رجوع</button>');
      return;
    }
    commitSheet(plan);
  }

  function commitSheet(plan) {
    U.closeSheet();
    var month = S.sheetMonth, year = S.sheetYear;
    var backTo = S.view === 'sources' ? 'sources' : 'month';
    var fallbackDate = (function () {
      var today = C.todayISO();
      return today.slice(0, 7) === year + '-' + ('0' + month).slice(-2) ? today : year + '-' + ('0' + month).slice(-2) + '-01';
    })();
    var monthPrefix = year + '-' + ('0' + month).slice(-2) + '-';
    /* the day he picked, or the day it is, never nothing: an amount with no date
       would vanish from every month */
    var dateFor = function (op) {
      var picked = (S.sheetDates || {})[op.boxId];
      if (typeof picked === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(picked) && picked.indexOf(monthPrefix) === 0) return picked;
      return fallbackDate;
    };
    var work = plan.ops.map(function (op) {
      if (op.kind === 'delete') return DB.deleteEntry(op.entryId);
      if (op.kind === 'update') return DB.updateEntry(op.entryId, { amount: op.amount });
      return DB.addEntry({
        entry_date: dateFor(op), source_id: op.line.sourceId, amount: op.amount,
        detail: op.line.label || null
      });
    });
    U.toast('بيتحفظ…');
    Promise.all(work).then(function () {
      S.sheetValues = {};
      return loadData(true).then(function () {
        S.monthView = { year: year, month: month };
        S.year = year; S.month = month;
        S.view = backTo;
        U.toast('اتحفظ الشهر', 'good');
        render();
      });
    }).catch(function (err) {
      U.toast(DB.describe(err), 'bad');
    });
  }

  /* ------------------------------------------------------------------ expenses */
  function openExpense(year, month) {
    U.openSheet('مصروف ' + C.monthName(month) + ' ' + year, V.expenseSheet(S, year, month));
    var el = document.getElementById('expenseAmount');
    if (el) { el.focus(); }
  }

  function saveExpense(year, month) {
    var el = document.getElementById('expenseAmount');
    var noteEl = document.getElementById('expenseNote');
    var amount = C.parseAmount(el ? el.value : '');
    if (amount == null || amount < 0) {
      U.toast('اكتب مبلغ المصاريف بالأرقام', 'bad');
      return;
    }
    DB.saveExpense(+year, +month, amount, noteEl ? noteEl.value.trim() : '').then(function (saved) {
      S.expenses = S.expenses.filter(function (x) { return !(+x.year === +year && +x.month === +month); }).concat([saved]);
      saveCache();
      U.closeSheet();
      U.toast('اتحفظ المصاريف', 'good');
      render();
    }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  function clearExpense(year, month) {
    if (!online()) { U.toast('محتاج إنترنت.', 'bad'); return; }
    DB.deleteExpense(+year, +month).then(function () {
      S.expenses = S.expenses.filter(function (x) { return !(+x.year === +year && +x.month === +month); });
      saveCache(); U.closeSheet(); U.toast('اتشالت المصاريف', 'good'); render();
    }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  /* ------------------------------------------------------------------ marks */
  function openMarks(year, month) {
    U.openSheet('علامات ' + C.monthName(month) + ' ' + year, V.marksSheet(S, year, month));
    S.markDraft = { year: +year, month: +month, symbols: currentMarkSymbols(year, month) };
  }

  function currentMarkSymbols(year, month) {
    var m = (S.marks || []).filter(function (x) { return +x.year === +year && +x.month === +month; })[0];
    return m && m.symbols ? m.symbols.slice() : [];
  }

  function toggleSymbol(sym) {
    if (!S.markDraft) return;
    var i = S.markDraft.symbols.indexOf(sym);
    if (i === -1) S.markDraft.symbols.push(sym); else S.markDraft.symbols.splice(i, 1);
    var btn = document.querySelector('[data-action="toggle-symbol"][data-symbol="' + sym + '"]');
    if (btn) btn.classList.toggle('on', S.markDraft.symbols.indexOf(sym) !== -1);
  }

  function saveMarks(year, month) {
    var symbols = C.normalizeSymbols(S.markDraft ? S.markDraft.symbols : currentMarkSymbols(year, month));
    var noteEl = document.getElementById('markNote');
    var note = noteEl ? noteEl.value.trim() : '';
    if (!online()) { U.toast('محتاج إنترنت عشان تحفظ العلامات.', 'bad'); return; }
    DB.saveMark(+year, +month, symbols, note).then(function (saved) {
      S.marks = S.marks.filter(function (m) { return !(+m.year === +year && +m.month === +month); }).concat([saved]);
      saveCache();
      U.closeSheet();
      U.toast(symbols.length ? 'العلامات اتحفظت' : 'العلامات اتشالت', 'good');
      render();
    }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  function clearMarks(year, month) {
    if (!online()) { U.toast('محتاج إنترنت.', 'bad'); return; }
    DB.deleteMark(+year, +month).then(function () {
      S.marks = S.marks.filter(function (m) { return !(+m.year === +year && +m.month === +month); });
      saveCache(); U.closeSheet(); U.toast('اتشالت', 'good'); render();
    }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
  }

  /* ------------------------------------------------------------------ export */
  function doExport() {
    var scope = S.exportScope || 'year';
    var year = S.year, month = S.month;
    var yEl = document.querySelector('[data-input="export-year"]');
    var mEl = document.querySelector('[data-input="export-month"]');
    if (yEl) year = +yEl.value;
    if (mEl) month = +mEl.value;
    var filter = scope === 'all' ? {} : (scope === 'year' ? { year: year } : { year: year, month: month });
    var csv = C.toCSV(S.entries, S.sources, filter, S.expenses);
    var rows = C.filterEntries(S.entries, S.sources, filter).length;
    if (!rows) { U.toast('مفيش سجلات في المدى ده.', 'bad'); return; }
    U.download(C.csvFilename(scope, year, month), csv, 'text/csv').then(function (r) {
      if (!r || !r.ok) return;
      U.toast('اتحفظ الملف — فيه ' + rows + ' سجل. خليه في مكان خاص.', 'good');
    });
  }

  /* A page error must leave a note instead of an empty screen: the message and
     the first lines of the stack go to storage and are shown on the next open. */
  (function () {
    function note(kind, msg, stack) {
      try {
        localStorage.setItem('mi.jserr', JSON.stringify({
          kind: kind, msg: String(msg || '').slice(0, 400),
          stack: String(stack || '').slice(0, 1200), at: new Date().toISOString()
        }));
      } catch (e) { }
    }
    window.addEventListener('error', function (e) {
      note('error', (e && e.message) || 'error', (e && (e.error && e.error.stack)) || '');
    });
    window.addEventListener('unhandledrejection', function (e) {
      var r = e && e.reason;
      note('promise', (r && (r.message || r)) || 'rejection', (r && r.stack) || '');
    });
    /* shown once, and only if the app is still standing */
    setTimeout(function () {
      var raw = null;
      try { raw = localStorage.getItem('mi.jserr'); } catch (e) { return; }
      if (!raw) return;
      try { localStorage.removeItem('mi.jserr'); } catch (e) { }
      var o = {};
      try { o = JSON.parse(raw); } catch (e) { o = { msg: raw }; }
      try {
        U.openSheet('خطأ في الصفحة',
          '<div style="line-height:1.85">حصل خطأ والتطبيق مكمّلش. ده نصه، ومحتاجينه عشان يتصلح:</div>' +
          '<div class="tiny" dir="ltr" style="margin-top:10px;white-space:pre-wrap;text-align:start;max-height:220px;overflow:auto">' +
          U.esc(String(o.kind || '') + ': ' + String(o.msg || '') + '\n' + String(o.stack || '').slice(0, 800)) + '</div>' +
          '<button class="btn block ghost" data-action="close-sheet" type="button" style="margin-top:10px">قفل</button>');
      } catch (e) { }
    }, 4000);
  })();

  /* ------------------------------------------------------------------ actions */
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!el) return;
    /* a control with a handler never also does its default (a link navigating the
       WebView is how a tap can end up in another app) */
    try { ev.preventDefault(); } catch (e) { }
    var a = el.getAttribute('data-action');
    var d = el.dataset || {};

    switch (a) {
      case 'nav':
        /* one tap: the sheet he tapped in closes and the screen opens behind it,
           so he never has to hunt for the X to see what he asked for */
        try { if (U.sheetOpen && U.sheetOpen()) U.closeSheet(); } catch (e) { }
        flushAutosave();
        S.prev = S.view;
        S.view = d.view;
        S.focusId = '';
        if (d.view === 'sources' && !S.sheetYear) {
          S.sheetYear = S.monthView.year;
          S.sheetMonth = S.monthView.month;
        }
        render();
        break;
      case 'set-year': S.year = +d.year; S.focusId = ''; render(); break;
      case 'set-month': S.month = +d.month; S.focusId = ''; render(); break;
      case 'open-month':
        try { if (U.sheetOpen && U.sheetOpen()) U.closeSheet(); } catch (e) { }
        S.monthView = { year: S.year, month: +d.month }; S.prev = S.view; S.view = 'month'; render(); break;
      case 'new-entry': openEntry(d); break;
      case 'open-sheet': openSheetFor(d); break;
      case 'save-sheet': saveSheet(); break;
      case 'add-box': addSheetBox(d.key); break;
      case 'report-tab': S.reportTab = d.tab; render(); break;
      case 'step-year': {
        var ys = C.yearOptions(S.entries, S.year);
        var at = ys.indexOf(S.year) + (+d.dir > 0 ? -1 : 1);
        if (at >= 0 && at < ys.length) { S.year = ys[at]; render(); }
        break;
      }
      case 'edit-entry': openEntry({ id: d.id }); break;
      case 'del-entry': confirmDeleteEntry(d.id); break;
      case 'year-drill': yearDrillSheet(d.kind); break;
      case 'drill-month': monthDrillSheet(d.kind, +d.year, +d.month); break;
      case 'confirm-del-entry': deleteEntry(d.id); break;
      case 'cancel-entry': S.draft = null; S.view = 'month'; render(); break;
      case 'keep-open': {
        /* the month he is looking at, or the newest month that actually has
           income, so the sheet never opens on an empty period */
        S.keepSel = {};
        var mv = S.monthView;
        var here = C.periodSummary(S.entries, S.sources, [{ year: mv.year, month: mv.month }]);
        if (!here.empty) { S.keepSel[mv.year + '-' + mv.month] = true; }
        else {
          var newest = C.yearsWithData(S.entries).sort(function (a, b) { return b - a; })[0];
          if (newest) {
            var months = (S.entries || []).filter(function (e) {
              return String(e.entry_date || '').slice(0, 4) === String(newest);
            }).map(function (e) { return +String(e.entry_date).slice(5, 7); }).sort(function (a, b) { return b - a; });
            if (months.length) S.keepSel[newest + '-' + months[0]] = true;
          }
        }
        keepSheet();
        break;
      }
      case 'keep-toggle': keepToggle(d.key); break;
      case 'keep-share': keepShare(); break;
      case 'keep-copy': keepCopy(); break;

      case 'auth-mode': S.authMode = d.mode; S.authError = ''; render(); break;
      case 'open-auth': S.status = 'auth'; S.authError = ''; render(); break;
      case 'skip-auth': openLocalOnly(); break;
      case 'forgot': {
        var emEl = document.getElementById('email');
        var em = (emEl && emEl.value || S.authEmail || '').trim();
        if (!em || em.indexOf('@') === -1) {
          S.authError = 'اكتب إيميلك فوق الأول، وبعدين دوس «نسيت الباسورد؟».';
          render();
          break;
        }
        S.authError = '';
        DB.resetPassword(em, location.origin + location.pathname).then(function () {
          S.authError = 'بعتنالك إيميل فيه رابط تغيير الباسورد على ' + em + '. بص في الـ Spam كمان لو مش لاقيه.';
          render();
        }).catch(function (err) {
          /* the Google paths set their own Arabic line; a mapped email/password
             message would be wrong for them */
          if (!err || !err.miGoogle) S.authError = DB.describe(err);
          render();
        });
        break;
      }
      case 'toggle-source': {
        var id = String(d.source);
        var i = S.hidden.indexOf(id);
        if (i === -1) S.hidden.push(id); else S.hidden.splice(i, 1);
        render();
        break;
      }
      case 'seg': {
        var month = +d.month, srcId = d.source;
        var seg = C.stackData(S.entries, S.sources, S.year, S.hidden).rows[month - 1]
          .segments.filter(function (x) { return String(x.sourceId) === String(srcId); })[0];
        var info = document.getElementById('chartInfo');
        if (info && seg) {
          info.innerHTML = '<span class="swatch" style="background:' + U.esc(seg.color) + '"></span>' +
            '<span>' + U.esc(C.monthName(month)) + ' — ' + U.esc(seg.name) + '</span>' +
            '<span class="amt">' + C.formatEGP(seg.amount) + ' ج.م</span>';
        }
        break;
      }
      case 'col': S.monthView = { year: S.year, month: +d.month }; S.view = 'month'; render(); break;
      case 'edit-expense': openExpense(+d.year, +d.month); break;
      case 'save-expense': saveExpense(+d.year, +d.month); break;
      case 'confirm-save-sheet': {
        var sh = C.buildSheet(S.sources, S.entries, S.sheetYear, S.sheetMonth);
        commitSheet(C.sheetPlan(sh, S.sheetValues || {}));
        break;
      }
      case 'clear-expense': clearExpense(+d.year, +d.month); break;
      case 'edit-marks': openMarks(+d.year, +d.month); break;
      case 'toggle-symbol': toggleSymbol(d.symbol); break;
      case 'save-marks': saveMarks(+d.year, +d.month); break;
      case 'clear-marks': clearMarks(+d.year, +d.month); break;
      case 'marks-manager': {
        U.openSheet('علامات الشهور', V.marksManager(S));
        break;
      }
      case 'open-marks': {
        var y = +(document.getElementById('markYear') || {}).value || S.year;
        var m = +(document.getElementById('markMonth') || {}).value || S.month;
        openMarks(y, m);
        break;
      }
      case 'rename-source': renameSource(d.id); break;
      case 'color-source': colorSource(d.id); break;
      case 'merge-sources': mergeDuplicateSources(true); break;
      case 'src-step': {
        var m2 = (+S.sheetMonth || S.monthView.month) + (+d.dir);
        var y2 = +S.sheetYear || S.monthView.year;
        if (m2 < 1) { m2 = 12; y2 -= 1; }
        if (m2 > 12) { m2 = 1; y2 += 1; }
        S.sheetMonth = m2; S.sheetYear = y2;
        S.monthView = { year: y2, month: m2 };
        S.sheetBoxes = {}; S.extraBoxes = {}; S.sheetDates = {};
        render();
        break;
      }
      case 'focus-new-source': {
        var nameEl = document.getElementById('srcName');
        if (nameEl) { nameEl.scrollIntoView({ block: 'center' }); nameEl.focus(); }
        break;
      }
      case 'move-source-rows': {
        var sel = document.getElementById('moveTo');
        var to = sel ? sel.value : '';
        if (!to) { U.toast('اختار المصدر اللي هتنقل عليه', 'bad'); break; }
        moveSourceRows(d.id, to).catch(function () { U.toast('النقل مش كامل — جرّب تاني', 'bad'); });
        break;
      }
      case 'del-source': deleteSource(d.id); break;
      case 'edit-details': detailsSheet(d.id); break;
      case 'add-detail': {
        var input = document.getElementById('newDetail');
        var name = input ? input.value.trim() : '';
        if (!name) return;
        DB.addDetail({ source_id: d.source, name: name }).then(function (saved) {
          S.details = S.details.concat([saved]);
          saveCache();
          detailsSheet(d.source);
        }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
        break;
      }
      case 'del-detail': {
        DB.deleteDetail(d.id).then(function () {
          S.details = S.details.filter(function (x) { return String(x.id) !== String(d.id); });
          saveCache();
          if (d.source) detailsSheet(d.source); else U.closeSheet();
        }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
        break;
      }
      case 'save-rename': {
        var el2 = document.getElementById('newName');
        var nm = el2 ? el2.value.trim() : '';
        if (!nm) { U.toast('اكتب اسم', 'bad'); return; }
        DB.updateSource(d.id, { name: nm }).then(function (saved) {
          S.sources = C.sortSources(S.sources.map(function (s) { return String(s.id) === String(saved.id) ? saved : s; }));
          saveCache(); U.closeSheet(); U.toast('اتغيّر', 'good'); render();
        }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
        break;
      }
      case 'save-color': {
        DB.updateSource(d.id, { color: d.color }).then(function (saved) {
          S.sources = C.sortSources(S.sources.map(function (s) { return String(s.id) === String(saved.id) ? saved : s; }));
          saveCache(); U.closeSheet(); render();
        }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
        break;
      }
      case 'confirm-del-source': {
        /* the amounts go with the source. Leaving them behind kept them in the
           year total where no source card could ever show them. */
        var doomed = S.entries.filter(function (e) { return String(e.source_id) === String(d.id); });
        Promise.all(doomed.map(function (e) { return DB.deleteEntry(e.id).catch(function () { }); }))
          .then(function () { return DB.deleteSource(d.id); })
          .then(function () {
            var gone = {};
            doomed.forEach(function (e) { gone[String(e.id)] = true; });
            S.entries = S.entries.filter(function (e) { return !gone[String(e.id)]; });
            S.sources = S.sources.filter(function (s) { return String(s.id) !== String(d.id); });
            S.details = S.details.filter(function (x) { return String(x.source_id) !== String(d.id); });
            saveCache(); U.closeSheet(); U.toast('اتحذف', 'good'); render();
          }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
        break;
      }
      case 'export-scope': S.exportScope = d.scope; render(); break;
      case 'do-export': doExport(); break;
      case 'export-month': {
        var csv = C.toCSV(S.entries, S.sources, { year: +d.year, month: +d.month }, S.expenses);
        U.download(C.csvFilename('month', +d.year, +d.month), csv, 'text/csv').then(function (r) {
          if (r && r.ok) U.toast('اتحفظ ملف الشهر. خليه في مكان خاص.', 'good');
        });
        break;
      }
      case 'toggle-pin': togglePin(d.source); break;
      case 'zakat-year': S.zakatYear = (S.zakatYear || new Date().getFullYear()) + (+d.dir); render(); break;
      case 'zakat-retry': loadZakat(true); break;
      case 'zk-save': {
        /* he wants a button he can press, even though the rows save themselves.
           Pressing it when nothing changed says so instead of pretending. */
        var changedRows = 0;
        Array.prototype.forEach.call(document.querySelectorAll('.zk-row'), function (r) {
          var amtEl = r.querySelector('.zk-amt');
          if (!amtEl) return;
          var rid = amtEl.getAttribute('data-id');
          var pay = (r.querySelector('.zk-payee') || {}).value || '';
          var what = (r.querySelector('.zk-what') || {}).value || '';
          var amt = C.parseAmount(amtEl.value) || 0;
          var known = zakatEntries().filter(function (x) { return String(x.id) === String(rid); })[0] || {};
          if (String(known.payee || '') !== pay.trim() || String(known.what || '') !== what.trim() || +(known.amount || 0) !== amt) changedRows++;
          zakatSaveEntry(rid);
        });
        zakatSaveYear({ silent: true });
        U.toast(changedRows ? 'اتحفظت' : 'كله محفوظ خلاص — مفيش حاجة جديدة', 'good');
        break;
      }
      case 'zk-add': zakatAddEntry(+d.month); break;
      case 'notes-retry': loadNotes(true); break;
      case 'note-new': noteNew(); break;
      case 'note-open': S.noteId = d.id; render(); break;
      case 'note-close': S.noteId = null; render(); break;
      case 'note-del': noteDelete(d.id); break;
      case 'zk-del': zakatDeleteEntry(d.id); break;
      case 'expenses-retry': loadExpenseItems(true); break;
      case 'exp-pin':
        if (slotIsPinned(d.slot)) unpinExpenseSlot(d.slot);
        else pinExpenseSlot(d.slot);
        break;
      case 'exp-promote': promoteExpenseSlot(d.slot); break;
      case 'exp-remove': removeFixedSlot(d.slot, d.label); break;
      case 'pin-line': pinLine(d.source, d.label); break;
      case 'backup-export': backupExport(); break;
      case 'backup-export-local': backupExportLocal(); break;
      case 'more-menu':
        U.openSheet('المزيد',
          '<button class="btn block ghost" data-action="nav" data-view="zakat" type="button">الزكاة</button>' +
          '<button class="btn block ghost" data-action="nav" data-view="notes" type="button">ملاحظاتي</button>' +
          '<button class="btn block ghost" data-action="nav" data-view="share" type="button">المشاركة وتصدير البيانات</button>' +
          '<button class="btn block ghost" data-action="nav" data-view="settings" type="button">الإعدادات</button>');
        break;
      case 'drive-connect':
        try { if (U.sheetOpen && U.sheetOpen()) U.closeSheet(); } catch (e) { }
        /* every answer comes from Drive.connect: the sheet it leaves behind says
           what is missing, and «ضيف حساب» is one tap away when there is none */
        Drive.connect().catch(function () { U.toast('مقدرتش أفتح تسجيل Google', 'bad'); render(); });
        break;
      case 'server-sync': {
        if (!window.DB || !DB.syncFromServer) { U.toast('المزامنة مش متاحة في النسخة دي', 'bad'); break; }
        U.closeSheet();
        U.toast('بزامن مع السيرفر…');
        DB.syncFromServer().then(function (r) {
          var why = r && r.error;
          var head = '';
          if (why === 'no-config') head = 'السيرفر مش مضبوط في النسخة دي. التطبيق شغال على بيانات الموبايل، وكل حاجة محفوظة عليه.';
          else if (why === 'no-account') head = 'محتاج تسجل دخول بحسابك الأول عشان المزامنة تشتغل. من نفس الشاشة: «تسجيل الدخول للمزامنة».';
          else if (why === 'offline') head = 'مفيش نت دلوقتي، فمفيش مزامنة. اللي عملته محفوظ على الموبايل وهيتزامن أول ما النت يرجع.';
          else if (why === 'server') head = 'السيرفر مردّش دلوقتي' + (r.detail ? ' (' + U.esc(r.detail) + ')' : '') + '. بياناتك على الموبايل زي ما هي، وجرّب تاني بعد شوية.';
          if (why) {
            U.openSheet('مزامنة من السيرفر',
              '<div class="notice warn" style="line-height:1.85">' + head + '</div>' +
              '<button class="btn block primary" data-action="server-sync" type="button" style="margin-top:12px">جرّب تاني</button>' +
              '<button class="btn block ghost" data-action="close-sheet" type="button" style="margin-top:8px">قفل</button>');
            render();
            return;
          }
          var t = r.tables || {};
          var names = { income_sources: 'مصادر الدخل', source_details: 'تفاصيل المصادر', income_entries: 'السجلات',
            month_marks: 'الملاحظات الشهرية', month_expenses: 'المصاريف', zakat_years: 'سنين الزكاة',
            zakat_payments: 'مدفوعات الزكاة', zakat_entries: 'بنود الزكاة' };
          var rows = Object.keys(t).map(function (k) {
            var x = t[k] || {};
            var label = names[k] || k;
            if (x.kept) return '<div class="kv"><span>' + label + '</span><span>السيرفر رجّع فاضي — سيبت اللي عندك (' + x.local + ')</span></div>';
            return '<div class="kv"><span>' + label + '</span><span>' + (x.new ? 'نزل ' + x.new : 'مفيش جديد') + ' — على السيرفر ' + x.server + '</span></div>';
          }).join('');
          var kept = (r.keptLocal || []).length;
          var refused = (r.refused || []).length;
          U.openSheet('مزامنة من السيرفر',
            '<div class="notice good" style="line-height:1.85">خلصت. نزّل ' + r.pulled + ' صف من السيرفر، وطلّع ' + r.sent + ' صف ليه.</div>' +
            '<div style="margin-top:10px">' + rows + '</div>' +
            (kept ? '<div class="notice warn" style="margin-top:10px;line-height:1.8">السيرفر رجّع جداول فاضية في ' + kept + ' حالة، فمسحتش حاجة عندك.</div>' : '') +
            (refused ? '<div class="notice warn" style="margin-top:10px;line-height:1.8">السيرفر رفض ' + refused + ' صف. دول لسه على الموبايل ومش اتحلّوا لوحدهم — محتاجين نظرة.</div>' : '') +
            '<div class="kv" style="margin-top:10px"><span>آخر مزامنة</span><span>' + U.clock(new Date(r.at)) + '</span></div>' +
            '<button class="btn block ghost" data-action="close-sheet" type="button" style="margin-top:10px">تمام</button>');
          render();
        }).catch(function (e) {
          U.openSheet('مزامنة من السيرفر',
            '<div class="notice warn" style="line-height:1.85">حصل خطأ مش متوقع في المزامنة (' + U.esc(String((e && e.message) || e).slice(0, 120)) + '). بياناتك على الموبايل زي ما هي.</div>' +
            '<button class="btn block ghost" data-action="close-sheet" type="button" style="margin-top:10px">قفل</button>');
        });
        break;
      }
      case 'drive-prompt-later':
        try { if (window.Drive && Drive.markPrompted) Drive.markPrompted(); } catch (e) { }
        U.closeSheet();
        U.toast('تمام — تقدر تربط الحساب في أي وقت من الإعدادات');
        break;
      case 'drive-clear-crash':
        try { if (window.MIAndroid && MIAndroid.driveClearCrash) MIAndroid.driveClearCrash(); } catch (e) { }
        U.closeSheet();
        U.toast('اتمسحت');
        break;
      case 'drive-add-account':
        /* Google's own chooser, where he can pick an existing account or add one
           and grant the drive.file permission. Never the phone's Settings. */
        try { if (U.sheetOpen && U.sheetOpen()) U.closeSheet(); } catch (e) { }
        Drive.connect().catch(function () { U.toast('مقدرتش أفتح اختيار حساب جوجل', 'bad'); });
        break;
      case 'drive-backup': {
        /* the one he presses: a copy right now, not the automatic one */
        if (!window.Drive) { U.toast('النسخة على Drive مش متاحة في النسخة دي', 'bad'); break; }
        if (!Drive.status().connected) {
          U.toast('اربط Google Drive الأول');
          Drive.connect().catch(function () { U.toast('مقدرتش أفتح تسجيل Google', 'bad'); });
          break;
        }
        U.toast('بنسخ على Drive…');
        Drive.backupNow().then(function (r) {
          if (r && r.ok) {
            var st = Drive.status();
            /* the sheet is the proof, so no toast rides on top of it */
            U.openSheet('النسخة اتحفظت على Google Drive',
              '<div class="notice" style="line-height:1.9">النسخة دي اتحفظت دلوقتي في Drive بتاعك.' +
              '<div class="kv" style="margin-top:8px"><span>اسم الملف</span><span><bdi dir="ltr">' + U.esc(r.name || '') + '</bdi></span></div>' +
              '<div class="kv"><span>الوقت</span><span>' + U.clock(r.at) + '</span></div>' +
              (st.lastSize ? '<div class="kv"><span>الحجم</span><span>' + Math.round(st.lastSize / 1024) + ' كيلوبايت</span></div>' : '') +
              '</div>' +
              '<button class="btn ghost block" data-action="nav" data-view="drive" type="button" style="margin-top:10px">شوف النسخ كلها</button>' +
              '<button class="btn ghost block" data-action="close-sheet" type="button">تمام</button>');
          } else {
            U.toast((r && r.error) || 'النسخة ما اتحفظتش دلوقتي', 'bad');
          }
          render();
        });
        break;
      }
      case 'drive-disconnect': Drive.disconnect(); render(); break;
      case 'drive-list': loadDriveList(true); break;
      case 'drive-keep': toggleDriveKeep(d.id, d.on === '1'); break;
      case 'drive-del': askDeleteDriveBackup(d.id, d.name); break;
      case 'drive-restore': askRestoreDriveBackup(d.id, d.name); break;
      case 'drive-del-yes': deleteDriveBackup(S.driveAsk && S.driveAsk.id); break;
      case 'drive-restore-yes': restoreDriveBackup(); break;
      case 'print': window.print(); break;
      case 'save-phone-json': savePhoneJson(); break;
      case 'export-pdf': exportPdf(); break;
      case 'export-word': exportWord(); break;
      case 'share-report': shareReport(); break;
      case 'backup-download': backupDownload(); break;
      case 'backup-share': backupShare(); break;
      case 'restore-open': {
        /* one way back in, and it asks where the copy is */
        /* Every way back in says what it needs and what state it is in, right
           here: a button that leads to another screen which then explains why it
           cannot work reads as "nothing works online". */
        var dstat = (window.Drive && Drive.status) ? Drive.status() : { connected: false };
        var dcount = (S.driveList && S.driveList.items) ? S.driveList.items.length : 0;
        var driveLine = dstat.connected
          ? (dcount ? 'مربوط — فيه ' + dcount + ' نسخة على Drive' : 'مربوط — بس مفيش نسخ محفوظة عليه لسه')
          : 'لسه مش مربوط — لازم تربط Google Drive الأول عشان أقدر أشوف النسخ';
        var cfgOld = window.MY_INCOME_CONFIG || {};
        var oldLine = (window.supabase && cfgOld.SUPABASE_URL && cfgOld.SUPABASE_ANON_KEY)
          ? 'بيجيب اللي كان على Supabase — محتاج إيميل وباسورد النسخة القديمة'
          : 'السيرفر القديم مش متاح في النسخة دي';
        U.openSheet('رجّع من نسخة',
          '<div class="small muted" style="line-height:1.7;margin-bottom:10px">النسخة بتتضاف على اللي عندك، مش بتمسحه. اللي موجود بيتحدّث، واللي مش موجود بيتضاف.</div>' +
          '<button class="btn block primary" data-action="backup-import" type="button">من ملف على الموبايل</button>' +
          '<div class="tiny muted" style="margin:4px 2px 0;line-height:1.7">الملف اللي صدّرته من التطبيق القديم (JSON) — ده الطريق اللي فيه بياناتك القديمة.</div>' +
          '<input id="backupFile" type="file" accept="application/json,.json" hidden>' +
          '<button class="btn block ghost" data-action="' + (dstat.connected ? 'drive-restore-open' : 'drive-connect') + '" type="button" style="margin-top:10px">' +
          (dstat.connected ? 'من نسخة على Google Drive' : 'اربط Google Drive وارجع من هناك') + '</button>' +
          '<div class="tiny muted" style="margin:4px 2px 0;line-height:1.7">' + U.esc(driveLine) + '</div>' +
          '<div class="divider" style="margin:12px 0"></div>' +
          '<button class="btn block ghost" data-action="old-server-open" type="button">من السيرفر القديم</button>' +
          '<div class="tiny muted" style="margin-top:6px;line-height:1.7">' + U.esc(oldLine) + ' — قراءة بس، ومش بيغيّر حاجة هناك.</div>');
        break;
      }
      case 'drive-restore-open': U.closeSheet(); S.view = 'settings'; render(); break;
      case 'old-server-open': oldServerSheet(); break;
      case 'old-server-pull': oldServerPull(); break;
      case 'backup-import': { var bf = document.getElementById('backupFile'); if (bf) bf.click(); break; }
      case 'backup-confirm': backupRestore(); break;
      case 'src-open': S.openSource = d.id; S.openDetail = null; S.prev = 'sources'; S.view = 'source'; render(); break;
      case 'src-add': {
        /* what came in that day, written straight into the same records the
           totals read, so the month figure moves at once */
        var amtEl = document.getElementById('srcAmt');
        var dateEl = document.getElementById('srcDate');
        var amt = C.parseAmount(amtEl ? amtEl.value : '');
        if (amt === null || !(amt > 0)) { U.toast('اكتب المبلغ بالأرقام', 'bad'); break; }
        var day = (dateEl && dateEl.value) ? String(dateEl.value) : C.todayISO();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) day = C.todayISO();
        DB.addEntry({ entry_date: day, source_id: S.openSource, amount: amt, detail: null })
          .then(function () { return loadData(true); })
          .then(function () { U.toast('اتحفظ', 'good'); render(); })
          .catch(function (err) { U.toast(DB.describe(err), 'bad'); });
        break;
      }
      case 'src-back': S.view = 'sources'; S.openDetail = null; render(); break;
      case 'back': flushAutosave(); S.view = S.prev || 'landing'; S.openDetail = null; render(); break;
      case 'det-toggle': S.openDetail = (String(S.openDetail || '') === String(d.key)) ? null : d.key; render(); break;
      case 'confirm-remove-fixed': doRemoveFixedSlot(d.slot); break;
      case 'exp-unpin': unpinExpenseSlot(d.slot); break;
      case 'pin-capture': capturePin(d.source); break;
      case 'import-review': reviewImport(); break;
      case 'import-save': startImport(false); break;
      case 'import-save-confirmed': startImport(true); break;
      case 'import-clear': S.importText = ''; S.importPreview = null; render(); break;
      case 'refresh': loadData(true, true); checkVersion(); break;
      case 'toggle-pass': togglePassword(d.target); break;
      case 'hard-reload': hardReload(); break;
      case 'sign-out': signOut(); break;
      case 'close-sheet': U.closeSheet(); break;
      case 'restore-retry': {
        var todo = S.restoreRetry || [];
        if (!todo.length) { U.toast('مفيش حاجة مستنية تترجع', 'good'); break; }
        U.closeSheet && U.closeSheet();
        var left = [];
        var chain2 = todo.reduce(function (p, op) {
          return p.then(function () {
            return DB.importRows(op.table, op.rows).then(function (res) {
              var n = (res && typeof res.written === 'number') ? res.written : (res || 0);
              total2 += n;
              if (res && res.failedRows && res.failedRows.length) left.push({ table: op.table, rows: res.failedRows });
            }).catch(function () { left.push(op); });
          });
        }, Promise.resolve());
        var total2 = 0;
        chain2.then(function () {
          S.restoreRetry = left;
          return loadData(true);
        }).then(function () {
          if (left.length) {
            U.openSheet('لسه فيه سجلات ما وصلتش',
              '<div class="notice warn">وصل ' + total2 + ' كمان، و' + left.reduce(function (n, r) { return n + r.rows.length; }, 0) + ' لسه ما وصلوش.</div>' +
              '<button class="btn primary block" data-action="restore-retry" type="button">جرّب تاني للباقي</button>' +
              '<button class="btn ghost block" data-action="close-sheet" type="button" style="margin-top:8px">سيبها كده دلوقتي</button>');
          } else {
            U.toast('وصل ' + total2 + ' سجل كمان — كله موجود دلوقتي', 'good');
          }
        }).catch(function (err) { U.toast(DB.describe(err), 'bad'); });
        break;
      }
      case 'retry-failed': {
        var n = (window.Offline && window.Offline.retryFailed) ? window.Offline.retryFailed() : 0;
        U.toast(n ? ('رجّعت ' + n + ' تعديل للطابور، بجرّب أرفعهم دلوقتي') : 'مفيش حاجة مستنية', n ? 'good' : 'bad');
        renderBanners();
        break;
      }
      case 'fp-retry': { S.fpError = ''; render(); fpAsk(); break; }
      case 'toggle-fingerprint': {
        if (fpWanted()) {
          fpSet(false);
          U.toast('قفل البصمة اتقفل', 'good');
        } else if (!fpAvailable()) {
          U.toast('الموبايل ده مفيهوش بصمة متسجلة، فمش هينفع أقفل التطبيق بيها', 'bad');
        } else {
          fpSet(true);
          U.toast('قفل البصمة اتفتح — هيتطلب أول ما تفتح التطبيق', 'good');
        }
        render();
        break;
      }
      case 'install': {
        if (S.installPrompt) { S.installPrompt.prompt(); S.installPrompt = null; }
        else {
          U.openSheet('تثبيت التطبيق',
            '<div class="notice">على أندرويد: من قائمة المتصفح (⋮) اختار «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».<br><br>' +
            'على آيفون: من Safari دوس زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».</div>');
        }
        break;
      }
      default: break;
    }
  });

  /* Nothing fails in silence. A write that rejects with nobody catching it — a
     path added later, a network that dropped mid-save — still says something on
     the screen instead of looking like a tap that did nothing. */
  window.addEventListener('unhandledrejection', function (ev) {
    var err = (ev && ev.reason) || null;
    var msg = (DB && DB.describe) ? DB.describe(err) : 'حصلت مشكلة وأنا بحفظ. جرّب تاني.';
    try { U.toast(msg, 'bad'); } catch (e) {}
    if (S && S.view === 'entry') { S.saving = false; S.saveError = msg; try { render(); } catch (e) {} }
  });

  document.addEventListener('submit', function (ev) {
    var form = ev.target;
    var kind = form.getAttribute && form.getAttribute('data-form');
    if (!kind) return;
    ev.preventDefault();
    if (kind === 'auth') doAuth(form);
    else if (kind === 'entry') saveEntry(form);
    else if (kind === 'source') addSource(form);
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.getAttribute) return;
    if (el.getAttribute && el.getAttribute('data-input') === 'sheet-month') {
      S.sheetMonth = +el.value; S.sheetValues = {}; render(); return;
    }
    if (el.getAttribute && el.getAttribute('data-input') === 'sheet-year') {
      S.sheetYear = +el.value; S.sheetValues = {}; render(); return;
    }
    if (el.getAttribute && el.getAttribute('data-input') === 'src-month') { S.sheetMonth = +el.value; render(); return; }
    if (el.getAttribute && el.getAttribute('data-input') === 'src-year') { S.sheetYear = +el.value; render(); return; }
    if (el.getAttribute && el.getAttribute('data-input') === 'exp-month') { S.expMonth = +el.value; render(); return; }
    if (el.getAttribute && el.getAttribute('data-input') === 'exp-year') { S.expYear = +el.value; render(); return; }
    if (el.getAttribute && el.getAttribute('data-input') === 'report-year') { S.year = +el.value; render(); return; }
    if (el.classList && el.classList.contains('ex-amt')) { saveExpenseSlot(el.getAttribute('data-slot')); return; }
    if (el.classList && el.classList.contains('ex-name')) { saveExpenseSlot(el.getAttribute('data-slot')); return; }
    /* Typing a percentage used to fire a write on every change, and an empty or
       half-typed value was written as 0. The write now waits until he stops and
       only goes when the value is a real number. */
    if (el.id === 'zkBase' || el.id === 'zkRate' || el.id === 'zkCarry') { debouncedZakatSave(); return; }
    if (el.classList && el.classList.contains('zk-amt')) { zakatSaveEntry(el.getAttribute('data-id')); return; }
    if (el.classList && el.classList.contains('zk-payee')) { zakatSaveEntry(el.getAttribute('data-id')); return; }
    if (el.id === 'importFile') {
      var f = el.files && el.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        reviewImport(String(reader.result || ''));
      };
      reader.onerror = function () { U.toast('مش قادر أقرا الملف', 'bad'); };
      reader.readAsText(f);
      return;
    }
    if (el.id === 'source_id') {
      var list = document.getElementById('detailList');
      if (list) {
        var opts = V.detailOptions(S, el.value);
        list.innerHTML = opts.map(function (x) { return '<option value="' + U.esc(x) + '"></option>'; }).join('');
      }
    }
  });

  document.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el || !el.getAttribute) return;
    if (el.id === 'zkBase' || el.id === 'zkRate') { zakatRefreshTotals(); return; }
    if (el.hasAttribute && el.hasAttribute('data-box')) {
      S.sheetBoxes = S.sheetBoxes || {};
      S.sheetBoxes[el.getAttribute('data-box')] = el.value;
      el.classList.toggle('has', String(el.value).trim() !== '');
      V.refreshSheetTotals(S);
      autosaveSheet();
      return;
    }
    if (el.id === 'backupFile') {
      var f = el.files && el.files[0];
      backupRead(f);
      el.value = '';
      return;
    }
    if (el.id === 'noteBody' || el.id === 'noteTitle') { noteChanged(); return; }
    if (el.classList && el.classList.contains('ex-amt')) { autosaveSlot(el.getAttribute('data-slot')); return; }
    if (el.classList && (el.classList.contains('zk-amt') || el.classList.contains('zk-what') || el.classList.contains('zk-payee'))) {
      /* the row saves itself a moment after he stops typing, and the totals move
         with it — this used to only refresh the numbers and never schedule the
         save, so a row typed and left without blurring was never sent */
      zakatRefreshTotals();
      autosaveZakat(el.getAttribute('data-id'));
      return;
    }
    if (el.getAttribute('data-input') === 'q') {
      S.q = el.value;
      S.focusId = 'q';
      debouncedSearch();
    }
  });

  var debouncedSearch = U.debounce(function () {
    if (S.view === 'months') render();
  }, 320);

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && U.sheetOpen()) U.closeSheet();
  });

  /* ------------------------------------------------------------------ start */
  /* the automatic Drive copy rides on db.js writes; a failure there never
     touches a save, it only shows a quiet line in الإعدادات */
  if (window.Drive) {
    Drive.init({ backupPayload: backupPayload });
    /* Nothing opens Google on its own: no card over his data, no system screen
       at launch. The account is a button he presses — in the status row on the
       home screen, and in الإعدادات. */
    try { if (Drive.markPrompted) Drive.markPrompted(); } catch (e) { }
    Drive.on(function () {
      if (S.view === 'settings') render();
    });
  }
  /* db-fb.js resolves this once the Firebase SDK is loaded; with Supabase there is
     nothing to wait for and boot runs straight away. */
  if (root_ready()) root_ready().then(boot, boot);
  else boot();

  function root_ready() {
    return typeof window !== 'undefined' ? window.DBReady : null;
  }

  /* The data on this phone was written by a newer build than this one. Say it
     once, and do not touch the version: an older copy must not lower it. */
  if (typeof window !== 'undefined') {
    setTimeout(function () {
      if (S && S.schemaAhead && U && U.toast) {
        U.toast('البيانات دي مكتوبة بنسخة أحدث من التطبيق. حدّث التطبيق الأول قبل ما تعدّل.', 'bad');
      }
    }, 1500);
  }
})();
