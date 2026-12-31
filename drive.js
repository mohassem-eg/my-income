/* My Income — automatic backup to his own Google Drive.
   One dated JSON file in his Drive after a change (debounced), keeping the last
   few. Supabase stays the source of truth: if Drive fails, the app says so
   quietly and keeps working. Nothing here ever blocks a save. */
var Drive = (function () {
  var CFG = window.MY_INCOME_CONFIG || {};
  var KEY = 'mi.drive.v1';
  var KEEP = 5;
  var state = load();
  var token = null;      /* { value, exp } — in memory only, never stored */
  var timer = null;
  var busy = false;
  var app = null;        /* { backupPayload, render, toast } supplied by app.js */
  var listeners = [];

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function store() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  function emit() {
    listeners.forEach(function (f) { try { f(status()); } catch (e) {} });
  }
  function on(fn) { listeners.push(fn); }

  /* a Drive token for the update check: same sign-in, no new consent screen.
     In the Android app the token was handed over by the account picker, so this
     simply returns it. */
  function tokenFor(interactive) {
    if (token && token.exp > Date.now() + 60000) return Promise.resolve(token.value);
    return requestToken(!!interactive, !interactive);
  }

  function status() {
    return {
      connected: !!state.connected,
      keep: (state.keep || []).slice(),
      lastAt: state.lastAt || null,
      lastName: state.lastName || null,
      lastError: state.lastError || null,
      lastSize: state.lastSize || null,
      needsTap: !!state.needsTap,
      busy: busy,
      connecting: !!state.timer
    };
  }

  function available() {
    return !!(CFG.GOOGLE_CLIENT_ID && window.google && google.accounts && google.accounts.oauth2);
  }

  function requestToken(interactive, gentle) {
    return new Promise(function (resolve, reject) {
      if (!available()) { reject(new Error('google_sign_in_not_loaded')); return; }
      if (token && token.exp > Date.now() + 60000) { resolve(token.value); return; }
      var settled = false;
      var client;
      try {
        client = google.accounts.oauth2.initTokenClient({
          client_id: CFG.GOOGLE_CLIENT_ID,
          scope: CFG.DRIVE_SCOPE || 'https://www.googleapis.com/auth/drive.file',
          callback: function (r) {
            if (settled) return;
            settled = true;
            if (r && r.access_token) {
              token = { value: r.access_token, exp: Date.now() + ((+r.expires_in || 3600) - 60) * 1000 };
              resolve(token.value);
            } else {
              reject(new Error((r && r.error) || 'no_token'));
            }
          },
          error_callback: function (e) {
            if (settled) return;
            settled = true;
            reject(new Error((e && e.type) || 'sign_in_closed'));
          }
        });
      } catch (e) { reject(e); return; }
      try { client.requestAccessToken({ prompt: (interactive && !gentle) ? 'consent' : '' }); }
      catch (e) { settled = true; reject(e); return; }
      setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error('sign_in_timeout'));
      }, interactive ? 180000 : 9000);
    });
  }

  function stamp() {
    var d = new Date();
    function p(n) { return ('0' + n).slice(-2); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  function check(res) {
    if (res.ok) return res.json();
    return res.text().then(function (t) {
      throw new Error('drive_' + res.status + ': ' + String(t).slice(0, 160));
    });
  }

  function upload(tk, name, json) {
    var boundary = 'myincome' + Date.now().toString(36);
    var meta = JSON.stringify({ name: name, mimeType: 'application/json' });
    var body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta +
      '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + json +
      '\r\n--' + boundary + '--';
    return fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime,size', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: body
    }).then(check);
  }

  function prune(tk) {
    var q = encodeURIComponent("name contains 'my-income-backup-' and trashed = false");
    return fetch('https://www.googleapis.com/drive/v3/files?q=' + q +
      '&orderBy=createdTime desc&pageSize=50&fields=files(id,name,createdTime)&spaces=drive', {
      headers: { Authorization: 'Bearer ' + tk }
    }).then(check).then(function (r) {
      var files = (r && r.files) || [];
      var keep = state.keep || [];
      /* the five newest stay; anything older goes, except the ones he pinned */
      var extra = files.slice(KEEP).filter(function (f) { return keep.indexOf(f.id) === -1; });
      return Promise.all(extra.map(function (f) {
        return fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(f.id), {
          method: 'DELETE', headers: { Authorization: 'Bearer ' + tk }
        }).catch(function () {});
      }));
    }).catch(function () { /* keeping a few extra copies is harmless */ });
  }

  /* Real content, not the six default sources a new account comes with. */
  function hasAnything(data) {
    var t = (data && data.tables) || {};
    return ['income_entries', 'source_details', 'month_marks', 'month_expenses',
      'zakat_years', 'zakat_payments', 'zakat_entries', 'expense_items', 'notes']
      .some(function (k) { return ((t[k] || []).length) > 0; });
  }

  function backup(reason) {
    var manual = reason === 'manual';
    var out = { ok: false, name: null, at: null, error: null };
    if (busy) { out.error = 'فيه نسخة شغالة دلوقتي، استنى ثانية'; return Promise.resolve(out); }
    if (!state.connected) { out.error = 'لسه مش مربوط بـ Google Drive'; return Promise.resolve(out); }
    if (!app) { out.error = 'التطبيق لسه بيقوم'; return Promise.resolve(out); }
    /* the copy he pressed for already carries everything the timer was waiting
       for, so the automatic one it would have made is not needed */
    if (manual) clearTimeout(timer);
    busy = true;
    emit();
    var tk;
    return requestToken(manual, true)
      .then(function (t) { tk = t; return app.backupPayload(); })
      .then(function (data) {
        /* An account with nothing in it yet must not push a copy: a new sign-in
           seeds the six sources, and that alone would write an empty backup and
           then prune one of his real ones to keep only the newest five. The
           automatic copy waits until there is something worth saving. */
        if (!manual && !hasAnything(data)) { out.skipped = true; return null; }
        var name = 'my-income-backup-' + stamp() + '.json';
        out.name = name;
        return upload(tk, name, JSON.stringify(data, null, 1));
      })
      .then(function (file) {
        if (!file) return null;   /* skipped on purpose, nothing to record */
        state.lastAt = new Date().toISOString();
        state.lastName = (file && file.name) || out.name;
        state.lastSize = file && file.size ? +file.size : null;
        state.lastError = null;
        store();
        out.ok = true;
        out.name = state.lastName;
        out.at = state.lastAt;
        return prune(tk);
      })
      .catch(function (err) {
        var msg = String((err && err.message) || err);
        /* Google only hands a fresh token back inside a click, so after the
           hour is up the next copy needs one tap in الإعدادات. Say that plainly
           instead of showing a Google error he cannot read. */
        state.needsTap = /timeout|popup|no_token|sign_in/.test(msg);
        state.lastError = state.needsTap
          ? 'محتاج تدوس «اربط Google Drive» مرة تانية عشان النسخة الجديدة تكمل. بياناتك على السيرفر زي ما هي.'
          : msg.slice(0, 160);
        store();
        out.ok = false;
        out.error = state.lastError;
      })
      .then(function () {
        busy = false;
        emit();
        return out;
      });
  }

  var FIELDS = 'files(id,name,createdTime,size)';
  var QUERY = "name contains 'my-income-backup-' and trashed = false";

  /* The backups already in his Drive, newest first, so he can choose which ones
     survive instead of only trusting the automatic prune. */
  function listBackups() {
    if (!state.connected) return Promise.reject(new Error('not_connected'));
    return requestToken(false, true).then(function (tk) {
      return fetch('https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(QUERY) +
        '&orderBy=createdTime desc&pageSize=100&fields=' + encodeURIComponent(FIELDS) + '&spaces=drive',
        { headers: { Authorization: 'Bearer ' + tk } }).then(check);
    }).then(function (r) {
      var keep = state.keep || [];
      return ((r && r.files) || [])
        .filter(function (f) { return /^my-income-backup-.*\.json$/.test(String(f.name || '')); })
        .map(function (f) {
          return { id: f.id, name: f.name, at: f.createdTime, size: +f.size || 0, keep: keep.indexOf(f.id) !== -1 };
        });
    });
  }

  function removeBackup(id) {
    if (!state.connected) return Promise.reject(new Error('not_connected'));
    return requestToken(false, true).then(function (tk) {
      return fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id), {
        method: 'DELETE', headers: { Authorization: 'Bearer ' + tk }
      });
    }).then(function (res) {
      /* DELETE answers 204 with no body */
      if (res && res.ok === false) throw new Error('drive_' + res.status);
      state.keep = (state.keep || []).filter(function (x) { return x !== id; });
      if (state.lastId === id) { state.lastName = null; state.lastAt = null; }
      store();
      emit();
      return true;
    });
  }

  function keepBackup(id, on) {
    var keep = (state.keep || []).filter(function (x) { return x !== id; });
    if (on) keep.push(id);
    state.keep = keep;
    store();
    emit();
    return keep.slice();
  }

  function downloadBackup(id) {
    if (!state.connected) return Promise.reject(new Error('not_connected'));
    return requestToken(false, true).then(function (tk) {
      return fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media', {
        headers: { Authorization: 'Bearer ' + tk }
      });
    }).then(function (res) {
      if (!res.ok) throw new Error('drive_' + res.status);
      return res.text();
    }).then(function (txt) {
      var data = null;
      try { data = JSON.parse(String(txt || '')); } catch (e) { data = null; }
      if (!data || !data.tables) throw new Error('not_a_backup');
      return data;
    });
  }

  function schedule() {
    if (!state.connected) return;
    clearTimeout(timer);
    timer = setTimeout(function () { backup('auto'); }, 5000);
  }

  /* On a phone Chrome the popup can come back blank and the app never sees the
     token, so the connect step uses Google's redirect mode instead: the page
     goes to Google, comes back to this same page with the token in the hash,
     and the app picks it up here and drops him back on الإعدادات. */
  function consumeRedirect() {
    var h = String(location.hash || '');
    if (h.indexOf('error=') !== -1 && h.indexOf('access_token=') === -1) {
      state.lastError = 'ما وافقتش على الوصول لـ Drive. النسخة التلقائية واقفة، والحفظ على السيرفر شغال عادي.';
      state.needsTap = true;
      store();
      try { history.replaceState(null, '', location.pathname + location.search + '#settings'); } catch (e) {}
      emit();
      return false;
    }
    if (h.indexOf('access_token=') === -1) return false;
    var params = {};
    h.replace(/^#/, '').split('&').forEach(function (kv) {
      var p = kv.split('=');
      if (!p[0]) return;
      params[decodeURIComponent(p[0])] = decodeURIComponent(String(p[1] || '').replace(/\+/g, ' '));
    });
    if (!params.access_token) return false;
    var scopes = String(params.scope || '');
    if (scopes.indexOf('drive.file') === -1 && scopes.indexOf('drive.appdata') === -1) return false;
    token = {
      value: params.access_token,
      exp: Date.now() + ((+params.expires_in || 3600) - 60) * 1000
    };
    state.connected = true;
    state.lastError = null;
    state.needsTap = false;
    store();
    try { history.replaceState(null, '', location.pathname + location.search + '#settings'); } catch (e) {}
    return true;
  }

  /* Android Chrome drops the popup: it opens, comes back blank, and the app
     never sees a token. So the connect step is a plain full-page redirect to
     Google, and the answer comes back in the address bar where consumeRedirect
     picks it up. No popup, nothing to block. */
  function redirectUri() {
    return location.origin + location.pathname;
  }

  /* The Android app gets its Drive token from Google's account picker, so there
     is no redirect and nothing to catch on the way back. */
  function adoptToken(value, seconds) {
    if (!value) return;
    token = { value: value, exp: Date.now() + ((+seconds || 3300) - 60) * 1000 };
    state.connected = true;
    state.lastError = null;
    state.needsTap = false;
    store(); emit();
    setTimeout(function () { backup('connect'); }, 3000);
  }

  /* A tap that goes nowhere must leave a screen behind that says why, in his
     words, with the device's own facts under it. A toast disappears; this does
     not, until he closes it. */
  function explain(msg) {
    var U = (typeof window !== 'undefined' && window.UI) ? window.UI : null;
    state.lastError = msg;
    store(); emit();
    var facts = '';
    var d = '';
    if (!U) { return; }
    try {
      if (window.MIAndroid && window.MIAndroid.driveDiagnose) d = String(window.MIAndroid.driveDiagnose() || '');
    } catch (e) { d = ''; }
    if (d) {
      try {
        var j = JSON.parse(d);
        facts = '<div class="tiny muted" style="margin-top:10px;line-height:1.9">' +
          'Play services: ' + (j.playServicesOk ? 'موجودة' : 'مش متاحة (كود ' + j.playServicesStatus + ')') +
          ' — نسخة ' + U.esc(j.gmsVersionName || 'مش معروفة') +
          '<br>حسابات جوجل على الجهاز: ' + j.googleAccounts +
          '<br>اختيار الحساب بيتفتح: ' + ((j.chooseAccountResolves || j.signInHubResolves) ? 'متاح' : 'مش متاح') +
          '<br>الجهاز: ' + U.esc(j.device || '') + ' — أندرويد ' + j.sdk + (j.darkMode ? ' — وضع ليلي' : '') +
          '</div>';
      } catch (e) { }
    }
    try {
      U.openSheet('Google Drive',
        '<div style="line-height:1.85">' + U.esc(msg) + '</div>' + facts +
        '<button class="btn block primary" data-action="drive-connect" type="button" style="margin-top:12px">جرّب تاني</button>' +
        '<button class="btn block ghost" data-action="close-sheet" type="button" style="margin-top:8px">قفل</button>');
    } catch (e) { try { U.toast(msg, 'bad'); } catch (e2) { } }
  }

  function connect() {
    /* In the Android app the page is a file:// page, so a Google redirect has
       nowhere to come back to. The account sheet is opened natively instead and
       hands the access token back to adoptToken. */
    if (window.MIAndroid && window.MIAndroid.connectDrive) {
      var cfgA = window.MY_INCOME_CONFIG || {};
      var webId = cfgA.FIREBASE_GOOGLE_WEB_CLIENT_ID || cfgA.GOOGLE_CLIENT_ID || '';
      state.needsTap = false;
      state.lastError = null;
      busy = true; emit();
      /* A tap must always lead somewhere. If Google never answers — no Google
         account on the device, Play services missing, the sheet dismissed by the
         system — this says so instead of leaving the screen exactly as it was. */
      if (state.timer) { clearTimeout(state.timer); state.timer = null; }
      state.timer = setTimeout(function () {
        if (!busy) return;
        busy = false;
        explain('جوجل مردّش خالص. اتأكد إن فيه حساب جوجل على الجهاز (الإعدادات ← الحسابات) وإن Play services متحدّثة، وبعدين جرّب تاني.');
      }, 12000);
      window.__miDriveToken = function (tok, email) {
        if (state.timer) { clearTimeout(state.timer); state.timer = null; }
        busy = false;
        if (!tok) {
          state.lastError = 'مقدرتش أوصّل جوجل درايف. جرّب تاني.';
          store(); emit();
          return;
        }
        try { if (U.sheetOpen && U.sheetOpen()) U.closeSheet(); } catch (e) { }
        adoptToken(tok, 3300);
        state.googleEmail = email || state.googleEmail || null;
        store(); emit();
      };
      window.__miDriveFail = function (why) {
        if (state.timer) { clearTimeout(state.timer); state.timer = null; }
        busy = false;
        /* say what is actually missing, in his words, not a code */
        var w = String(why || '');
        var msg;
        if (/play_services/.test(w)) {
          msg = 'خدمات جوجل (Play services) مش موجودة أو محتاجة تحديث على التابلت. من Play ستور: دوّر على «Google Play services» وحدّثها، وبعدين جرّب تاني.';
        } else if (/no_google_account/.test(w)) {
          msg = 'مفيش حساب جوجل متضاف على التابلت. من إعدادات الأندرويد: الحسابات ← ضيف حساب ← Google، وبعدين جرّب تاني.';
        } else if (/cancel|canceled|12501/i.test(w)) {
          msg = 'قفلت اختيار الحساب قبل ما تختار. جرّب تاني واختار حسابك.';
        } else {
          msg = 'مقدرتش أوصّل جوجل درايف (' + w + '). النسخة على الموبايل وعلى السيرفر شغالة عادي.';
        }
        explain(msg);
      };
      try { window.MIAndroid.connectDrive(webId); } catch (e) {
        if (state.timer) { clearTimeout(state.timer); state.timer = null; }
        busy = false;
        state.lastError = 'مقدرتش أفتح حساب جوجل. جرّب تاني.';
        store(); emit();
      }
      return Promise.resolve(null);
    }
    try {
      var params = [
        'client_id=' + encodeURIComponent(CFG.GOOGLE_CLIENT_ID),
        'redirect_uri=' + encodeURIComponent(redirectUri()),
        'response_type=token',
        'scope=' + encodeURIComponent(CFG.DRIVE_SCOPE || 'https://www.googleapis.com/auth/drive.file'),
        'include_granted_scopes=true',
        'prompt=consent',
        'state=myincome'
      ];
      location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + params.join('&');
      return Promise.resolve(null);
    } catch (e) {
      return Promise.reject(e);
    }
  }

  function disconnect() {
    state = {};
    token = null;
    clearTimeout(timer);
    store();
    emit();
  }

  /* Every write in db.js schedules one debounced copy: no save path has to know
     about Drive, and a failure can never block a save. */
  function installHooks() {
    if (!window.DB) return;
    Object.keys(DB).forEach(function (n) {
      if (!/^(add|save|update|delete|import|remove|set)/.test(n)) return;
      var fn = DB[n];
      if (typeof fn !== 'function' || fn._driveWrapped) return;
      var wrapped = function () {
        var out = fn.apply(DB, arguments);
        if (out && typeof out.then === 'function') {
          out.then(function () { schedule(); }, function () {});
        } else {
          schedule();
        }
        return out;
      };
      wrapped._driveWrapped = true;
      DB[n] = wrapped;
    });
  }

  function init(bridge) {
    app = bridge || null;
    installHooks();
    if (consumeRedirect()) {
      emit();
      setTimeout(function () { backup('connect'); }, 6000);
    }
    return status();
  }

  return {
    init: init,
    on: on,
    status: status,
    available: available,
    token: tokenFor,
    connect: connect,
    adoptToken: adoptToken,
    disconnect: disconnect,
    backupNow: function () { return backup('manual'); },
    listBackups: listBackups,
    removeBackup: removeBackup,
    keepBackup: keepBackup,
    downloadBackup: downloadBackup,
    schedule: schedule
  };
})();
