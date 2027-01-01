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
  /* ---------- native bridge (Android app) ----------
     Google's Authorization API and every Drive REST call live in Java: the
     access token never reaches this layer, and no intent is built here, so
     package visibility cannot block the account sheet. */
  var nseq = 0, npend = {};
  window.__miDriveCb = function (id, json) {
    var r = npend[id];
    if (!r) return;
    delete npend[id];
    var o;
    try { o = JSON.parse(json); } catch (e) { o = { ok: false, reason: 'internal' }; }
    r(o || { ok: false, reason: 'internal' });
  };
  function nativeDrive() {
    return !!(window.MIAndroid && window.MIAndroid.driveConnect && window.MIAndroid.driveBackup);
  }
  function nat(method) {
    var args = Array.prototype.slice.call(arguments, 1);
    return new Promise(function (resolve) {
      if (!window.MIAndroid || !window.MIAndroid[method]) { resolve({ ok: false, reason: 'no-bridge' }); return; }
      var id = 'd' + (++nseq);
      npend[id] = resolve;
      try { window.MIAndroid[method].apply(window.MIAndroid, [id].concat(args)); }
      catch (e) { delete npend[id]; resolve({ ok: false, reason: 'internal' }); }
    });
  }
  /* his words for each reason the native side can return */
  function reasonText(r) {
    var w = String(r || '');
    if (w === 'no-account') return 'جوجل مردّش يلاقي حساب جاهز للتطبيق. لو الجهاز مفيهوش حساب جوجل، اضغط «ضيف حساب» وهنفتحلك شاشة الحسابات، وبعدها ارجع وجرّب تاني.';
    if (w === 'play-missing') return 'التطبيق مش قادر يستخدم خدمات Google Play دلوقتي. جرّب تاني بعد شوية.';
    if (w === 'play-outdated') return 'خدمات Google Play قديمة. حدّثها من متجر Play وجرّب تاني.';
    if (w === 'play-disabled') return 'خدمات Google Play متقفلة. فعّلها من الإعدادات ← التطبيقات، وجرّب تاني.';
    if (w === 'play-invalid') return 'خدمات Google Play على الجهاز مش سليمة. جرّب تحدّثها من متجر Play.';
    if (w === 'play-unavailable') return 'جوجل مردّش يفتح خدمات Play. اقفل التطبيق وافتحه وجرّب تاني.';
    if (/^wrong-target/.test(w)) return 'التطبيق مش لاقي شاشة تسجيل جوجل الرسمية، فمش بيفتح أي تطبيق تاني. جرّب تحدّث خدمات Google Play، ولو حصل تاني ابعتلي الرسالة اللي تحت.';
    if (w === 'gms-version-missing') return 'التطبيق ناقصه سطر إعدادات جوجل في ملفه، فجوجل مش بيرضى يفتح اختيار الحساب. دي غلطة في بناء النسخة، وهتتصلح في النسخة الجديدة.';
    if (w === 'developer-error') return 'إعدادات جوجل في التطبيق مش مطابقة للنسخة المسطبة. البلاغ اتسجل، وجرّب النسخة الجديدة.';
    if (w === 'network') return 'مفيش نت. النسخة محفوظة على الموبايل وهنرفعها لدرايف أول ما النت يرجع.';
    if (/^network-/.test(w)) return 'الطلب مامشيش من الموبايل للنت (' + w + '). النسخة محفوظة على الموبايل، وجرّب تاني.';
    if (w === 'http-401') return 'صلاحية الوصول لدرايف خلصت. دوس «اربط Google Drive» مرة تانية.';
    if (w === 'http-403') return 'جوجل رفض الطلب (403). غالبًا الحساب مش مسموح له أو الموافقة اتشالت — من الإعدادات: «بدّل الحساب».';
    if (w === 'http-404') return 'الملف أو المجلد مش موجود على Drive. جرّب «نسخة على Drive الآن» تاني.';
    if (/^http-5/.test(w)) return 'جوجل رد بخطأ من عنده (' + w + '). بياناتك على الموبايل زي ما هي، وجرّب بعد شوية.';
    if (/^http-/.test(w)) return 'جوجل رد بـ ' + w + '. بياناتك على الموبايل زي ما هي.';
    if (w === 'needs-ui') return 'محتاج تدوس «اربط Google Drive» مرة تانية عشان جوجل ياخد موافقتك من جديد.';
    if (w === 'expired') return 'صلاحية الوصول لدرايف خلصت. دوس «اربط Google Drive» مرة تانية.';
    if (w === 'cancelled') return 'ماختارتش حساب، فمفيش ربط حصل. جرّب تاني واختار حسابك من الشاشة اللي هتفتح.';
    if (w === 'cancelled-12501') return 'قفلت اختيار الحساب قبل ما تختار. جرّب تاني واختار حسابك من الشاشة اللي هتفتح.';
    if (w === 'result-no-data') return 'اختيار الحساب رجع من غير بيانات. جرّب تاني.';
    if (w === 'result-error') return 'اختيار الحساب رجع بخطأ. جرّب تاني.';
    return 'حصل خطأ من جوجل. جرّب تاني بعد شوية.';
  }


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
      linkedAt: state.linkedAt || null,
      lastSize: state.lastSize || null,
      needsTap: !!state.needsTap,
      email: state.googleEmail || null,
      prompted: !!state.prompted,
      busy: busy,
      connecting: !!state.timer
    };
  }

  function available() {
    /* in the Android app there is no browser Google flow at all */
    if (window.MIAndroid) return false;
    return !!(CFG.GOOGLE_CLIENT_ID && window.google && google.accounts && google.accounts.oauth2);
  }

  function requestToken(interactive, gentle) {
    return new Promise(function (resolve, reject) {
      if (window.MIAndroid) { reject(new Error('native_only')); return; }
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

  /* ---------- the Drive REST layer, copied from Black List 1.67 ----------
     The page holds the token (native hands it over), api() retries exactly once
     after a 401/403 by asking for a fresh token, and the snapshot is one file
     that is PATCHed by its stored id, created only when it is not there. */
  var gtoken = null, remoteFileId = null, pendingTokenResolve = null;
  window.__miDriveTokenHook = function (t) {
    gtoken = t || null;
    var r = pendingTokenResolve;
    pendingTokenResolve = null;
    if (r) r(t);
  };
  var DRIVE = 'https://www.googleapis.com/drive/v3';
  var UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  var SNAPSHOT_NAME = 'my-income-backup.json';

  /* A token refresh asks the native side for a token and NOTHING ELSE. It used to
     call driveConnect, which is the account picker: the automatic copy fires on
     every write, so typing a number in the app put the account list on screen.
     Only the «اربط حساب جوجل» chip may open a screen. */
  function newToken() {
    return new Promise(function (resolve, reject) {
      var settled = false;
      pendingTokenResolve = function (tok) { if (!settled) { settled = true; resolve(tok); } };
      try {
        if (!window.MIAndroid || !window.MIAndroid.driveToken) {
          settled = true; reject(new Error('drive_needs_grant')); return;
        }
        nat('driveToken').then(function (r) {
          if (!settled && (!r || !r.ok)) { settled = true; reject(new Error('drive_needs_grant')); }
        });
      } catch (e) { settled = true; reject(e); }
      setTimeout(function () { if (!settled) { settled = true; reject(new Error('token_timeout')); } }, 20000);
    });
  }

  function api(url, opts, retried) {
    opts = opts || {};
    opts.headers = Object.assign({}, opts.headers || {}, { Authorization: 'Bearer ' + gtoken });
    return fetch(url, opts).then(function (r) {
      if ((r.status === 401 || r.status === 403) && !retried) {
        gtoken = '';
        return newToken().then(function (t) { gtoken = t; return api(url, opts, true); });
      }
      if (!r.ok) throw new Error('drive_' + r.status);
      return r;
    });
  }

  function is404(e) { return !!(e && /drive_404/.test(String(e.message || ''))); }

  function multipartBody(boundary, meta, body) {
    var head = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta +
      '\r\n--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n';
    var tail = '\r\n--' + boundary + '--';
    try { return new Blob([head, body, tail], { type: 'multipart/related; boundary=' + boundary }); }
    catch (e) { return head + body + tail; }
  }

  function findSnapshot() {
    var q = encodeURIComponent("name='" + SNAPSHOT_NAME + "' and trashed=false");
    return api(DRIVE + '/files?spaces=drive&fields=files(id,name,modifiedTime)&q=' + q)
      .then(function (r) { return r.json(); })
      .then(function (d) { return (d && d.files && d.files[0]) || null; });
  }

  function createSnapshotFile(body) {
    var b = 'mi' + Math.random().toString(16).slice(2);
    var meta = JSON.stringify({ name: SNAPSHOT_NAME });
    return api(UPLOAD + '/files?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + b },
      body: multipartBody(b, meta, body)
    }).then(function (r) { return r.json(); }).then(function (d) { remoteFileId = d.id; return d.id; });
  }

  var DATED_PREFIX = 'my-income-backup-';
  var KEEP_DATED = 5;

  function createDatedFile(name, body) {
    var b = 'mi' + Math.random().toString(16).slice(2);
    var meta = JSON.stringify({ name: name });
    return api(UPLOAD + '/files?uploadType=multipart&fields=id,name,createdTime', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + b },
      body: multipartBody(b, meta, body)
    }).then(function (r) { return r.json(); });
  }

  /* the five newest dated copies stay; older ones go, so the history he asked
     for exists without the folder growing without limit */
  function pruneDated() {
    var q = encodeURIComponent("name contains '" + DATED_PREFIX + "' and trashed=false");
    return api(DRIVE + '/files?spaces=drive&orderBy=createdTime desc&pageSize=50&fields=files(id,name,createdTime)&q=' + q)
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var files = ((d && d.files) || []).filter(function (f) { return f.name !== SNAPSHOT_NAME; });
        var extra = files.slice(KEEP_DATED);
        return Promise.all(extra.map(function (f) {
          return api(DRIVE + '/files/' + encodeURIComponent(f.id), { method: 'DELETE' }).catch(function () { });
        }));
      })
      .catch(function () { });
  }

  function writeSnapshot(body) {
    if (remoteFileId) {
      return api(UPLOAD + '/files/' + remoteFileId + '?uploadType=media', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: body
      }).catch(function (e) {
        if (!is404(e)) throw e;
        remoteFileId = null;
        return createSnapshotFile(body);
      });
    }
    return createSnapshotFile(body);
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
    if (nativeDrive()) {
      return nat('driveBackup', name, json).then(function (r) {
        if (!r || !r.ok) throw new Error('drive_' + ((r && r.reason) || 'internal'));
        return r;
      });
    }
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
    if (nativeDrive()) {
      return listBackups().then(function (items) {
        var keep = state.keep || [];
        var extra = (items || []).slice(KEEP).filter(function (f) { return keep.indexOf(f.id) === -1; });
        return Promise.all(extra.map(function (f) { return removeBackup(f.id).catch(function () {}); }));
      }).catch(function () { });
    }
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
    var out = { ok: false, name: SNAPSHOT_NAME, at: null, error: null };
    if (busy) { out.error = 'فيه نسخة شغالة دلوقتي، استنى ثانية'; return Promise.resolve(out); }
    if (!state.connected) { out.error = 'لسه مش مربوط بـ Google Drive'; return Promise.resolve(out); }
    if (!app) { out.error = 'التطبيق لسه بيقوم'; return Promise.resolve(out); }
    if (manual) clearTimeout(timer);
    busy = true;
    emit();
    var body = null;
    return Promise.resolve()
      .then(function () { return app.backupPayload(); })
      .then(function (data) {
        if (!manual && !hasAnything(data)) { out.skipped = true; return null; }
        body = JSON.stringify(data, null, 1);
        if (!gtoken) return newToken().then(function (t) { if (!t) throw new Error('drive_needs_grant'); });
        return null;
      })
      .then(function () {
        if (!body) return null;
        return writeSnapshot(body);
      })
      .then(function (res) {
        if (!body) return null;
        var name = 'my-income-backup-' + stamp() + '.json';
        return createDatedFile(name, body).then(function (f) {
          out.dated = f && f.name;
          return pruneDated();
        }).catch(function () { /* the live copy is what matters; a missed dated copy is not a failed save */ });
      })
      .then(function (id) {
        if (!body) return null;
        state.lastAt = new Date().toISOString();
        state.lastName = SNAPSHOT_NAME;
        state.lastSize = body.length;
        state.lastError = null;
        if (!manual) state.lastAutoAt = new Date().toISOString();
        store();
        out.ok = true;
        out.name = SNAPSHOT_NAME;
        out.at = state.lastAt;
        out.id = remoteFileId || (typeof id === 'string' ? id : null);
        return null;
      })
      .catch(function (err) {
        var msg = String((err && err.message) || err);
        state.needsTap = /needs_grant|token_timeout|drive_401|drive_403/.test(msg);
        state.lastError = state.needsTap
          ? 'محتاج تدوس «اربط Google Drive» مرة تانية عشان النسخة الجديدة تكمل. بياناتك على الموبايل زي ما هي.'
          : msg.slice(0, 160);
        store();
        out.ok = false;
        out.error = state.lastError;
        out.reason = msg.slice(0, 80);
      })
      .then(function () {
        busy = false;
        emit();
        return out;
      });
  }

  var FIELDS = 'files(id,name,createdTime,size)';
  var QUERY = "name = '" + SNAPSHOT_NAME + "' and trashed = false";

  function listBackups() {
    if (!state.connected) return Promise.reject(new Error('not_connected'));
    var q = encodeURIComponent("name contains '" + DATED_PREFIX + "' and trashed=false");
    return Promise.all([
      findSnapshot(),
      api(DRIVE + '/files?spaces=drive&orderBy=createdTime desc&pageSize=50&fields=files(id,name,createdTime,size)&q=' + q)
        .then(function (r) { return r.json(); })
        .then(function (d) { return (d && d.files) || []; })
        .catch(function () { return []; })
    ]).then(function (r) {
      var live = r[0] ? [{ id: r[0].id, name: r[0].name, at: r[0].modifiedTime, size: 0, live: true, keep: true }] : [];
      var dated = (r[1] || []).filter(function (f) { return f.name !== SNAPSHOT_NAME; })
        .map(function (f) { return { id: f.id, name: f.name, at: f.createdTime, size: +f.size || 0 }; });
      return live.concat(dated);
    });
  }

  function removeBackup(id) {
    if (!state.connected) return Promise.reject(new Error('not_connected'));
    return api(DRIVE + '/files/' + encodeURIComponent(id), { method: 'DELETE' }).then(function () {
      if (remoteFileId === id) remoteFileId = null;
      state.lastName = null; state.lastAt = null;
      store(); emit();
      return true;
    });
  }

  function keepBackup() { return []; }

  function downloadLatest() {
    return findSnapshot().then(function (f) {
      if (!f) throw new Error('drive_404');
      remoteFileId = f.id;
      return downloadBackup(f.id);
    });
  }

  function downloadBackup(id) {
    if (!state.connected) return Promise.reject(new Error('not_connected'));
    return api(DRIVE + '/files/' + encodeURIComponent(id || '') + '?alt=media')
      .then(function (r) { return r.text(); })
      .then(function (txt) {
        var data = null;
        try { data = JSON.parse(String(txt || '')); } catch (e) { data = null; }
        if (!data || !data.tables) throw new Error('not_a_backup');
        return data;
      });
  }

  /* The automatic copy: five seconds after the last edit, but never more often
     than once every ten minutes. The first edit starts the window; edits inside
     it wait for it to expire. A copy he presses himself always goes through. */
  var AUTO_MIN_GAP_MS = 10 * 60 * 1000;
  var AUTO_DEBOUNCE_MS = 5000;

  function autoDelay(now) {
    var t = (typeof now === 'number') ? now : Date.now();
    var since = state.lastAutoAt ? (t - new Date(state.lastAutoAt).getTime()) : Infinity;
    if (!(since >= 0)) since = Infinity;
    var left = AUTO_MIN_GAP_MS - since;
    return left > AUTO_DEBOUNCE_MS ? left : AUTO_DEBOUNCE_MS;
  }

  function schedule() {
    if (!state.connected) return;
    clearTimeout(timer);
    timer = setTimeout(function () { backup('auto'); }, autoDelay());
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
  function explain(msg, reason) {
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
        var lines = [];
        if (j.playServicesOk === true) {
          lines.push('Play services: متسطبة' + (j.gmsVersionName ? ' — نسخة ' + U.esc(j.gmsVersionName) : ''));
        } else if (typeof j.playServicesStatus === 'number') {
          lines.push('Play services: مش متاحة (كود ' + j.playServicesStatus + ')' +
            (j.gmsVersionName ? ' — نسخة ' + U.esc(j.gmsVersionName) : ''));
        } else {
          lines.push('Play services: مش معروفة');
        }
        if (typeof j.googleAccounts === 'number' && j.googleAccounts > 0) {
          lines.push('حسابات جوجل على الجهاز: ' + j.googleAccounts);
        }
        if (j.chooseAccountResolves === true || j.signInHubResolves === true) {
          lines.push('اختيار الحساب بيتفتح: متاح');
        } else if (j.chooseAccountResolves === false && j.signInHubResolves === false) {
          lines.push('اختيار الحساب بيتفتح: مش متاح');
        }
        if (j.device) {
          lines.push('الجهاز: ' + U.esc(j.device) + (typeof j.sdk === 'number' ? ' — أندرويد ' + j.sdk : '') + (j.darkMode === true ? ' — وضع ليلي' : ''));
        }
        if (j.savedEmail) {
          lines.push('الحساب اللي اتجرّب: <bdi dir="ltr">' + U.esc(j.savedEmail) + '</bdi>');
        } else {
          lines.push('الحساب اللي اتجرّب: مفيش حساب متسجل لسه');
        }
        lines.push('اختيار الحساب: ' + (j.chooserLaunched === true ? 'اتفتح' : 'مافتحش'));
        if (j.versionName) lines.push('إصدار التطبيق: ' + U.esc(j.versionName) + ' (' + j.versionCode + ')');
        /* the old sign-in-hub path needed androidx.loader; the Drive flow no longer
           uses it, so its absence is not something he should have to read about */
        if (j.tokenRoute) lines.push('مسار التوكن: <bdi dir="ltr">' + U.esc(j.tokenRoute) + '</bdi>');
        try {
          if (window.MIAndroid && window.MIAndroid.driveLastIntent) {
            var li = String(window.MIAndroid.driveLastIntent() || '');
            if (li) lines.push('آخر Intent: <bdi dir="ltr">' + U.esc(li) + '</bdi>');
          }
        } catch (e) { }
        facts = '<div class="tiny muted" style="margin-top:10px;line-height:1.9">' + lines.join('<br>') + '</div>';
      } catch (e) { }
    }
    try {
      var add = (window.MIAndroid && window.MIAndroid.driveAddAccount)
        ? '<button class="btn block primary" data-action="drive-add-account" type="button" style="margin-top:12px">ضيف حساب</button>'
        : '';
      /* the stage and Google's own code, in Latin, under the Arabic sentence:
         without it the sheet cannot say what happened */
      var codeLine = reason
        ? '<div class="tiny muted" dir="ltr" style="margin-top:8px;text-align:start;line-height:1.6">stage: ' +
          U.esc(String(reason)) + '</div>'
        : '';
      U.openSheet('Google Drive',
        '<div style="line-height:1.85">' + U.esc(msg) + '</div>' + codeLine + facts +
        '<button class="btn block ' + (add ? 'ghost' : 'primary') + '" data-action="drive-connect" type="button" style="margin-top:12px">جرّب تاني</button>' +
        add +
        '<button class="btn block ghost" data-action="close-sheet" type="button" style="margin-top:8px">قفل</button>');
    } catch (e) { try { U.toast(msg, 'bad'); } catch (e2) { } }
  }

  /* The link is a fact he must be able to see: the account and the time, on a
     sheet that stays until he closes it. A toast would be gone before he looks. */
  function linkedSheet(email, at) {
    var U = (typeof window !== 'undefined' && window.UI) ? window.UI : null;
    if (!U) return;
    var when = '';
    try { when = U.clock(new Date(at)); } catch (e) { when = ''; }
    U.openSheet('تم الربط',
      '<div class="notice good" style="line-height:1.9">' +
      'حساب جوجل اتـربط: <bdi dir="ltr">' + U.esc(String(email || '')) + '</bdi>' +
      (when ? '<div style="margin-top:6px">الوقت: ' + U.esc(when) + '</div>' : '') +
      '<div style="margin-top:6px">من دلوقتي النسخة بتتحفظ على درايف بعد أي تعديل، والنسخ القديمة محفوظة عنده.</div>' +
      '</div>' +
      '<button class="btn block primary" data-action="close-sheet" type="button">تمام</button>');
  }

  function connect() {
    /* In the Android app every Google call is native: Play services' own
       Authorization API builds the account sheet, and the token stays in Java.
       Nothing here builds an intent or resolves one. */
    if (nativeDrive()) {
      state.needsTap = false;
      state.lastError = null;
      busy = true; emit();
      if (state.timer) { clearTimeout(state.timer); state.timer = null; }
      state.timer = setTimeout(function () {
        if (!busy) return;
        busy = false;
        explain('جوجل مردّش خالص. جرّب تاني بعد شوية، ولو نفس الحاجة حصلت اقفل التطبيق وافتحه.');
      }, 45000);
      var webId = (window.MY_INCOME_CONFIG || {}).FIREBASE_GOOGLE_WEB_CLIENT_ID || (window.MY_INCOME_CONFIG || {}).GOOGLE_CLIENT_ID || '';
      return nat('driveConnect', webId).then(function (r) {
        if (state.timer) { clearTimeout(state.timer); state.timer = null; }
        busy = false;
        if (r && r.ok) {
          try { if (U.sheetOpen && U.sheetOpen()) U.closeSheet(); } catch (e) { }
          state.connected = true;
          state.googleEmail = r.email || state.googleEmail || null;
          state.linkedAt = Date.now();
          state.lastError = null;
          state.needsTap = false;
          store(); emit();
          linkedSheet(state.googleEmail, state.linkedAt);
          setTimeout(function () { backup('connect'); }, 2500);
          return { ok: true };
        }
        var why = (r && r.reason) || 'internal';
        /* a cancelled picker is not a silent return: he is told nothing was linked */
        explain(reasonText(why), why);
        return { ok: false, reason: why };
      });
    }
    if (window.MIAndroid) {
      /* the app has a bridge but no Drive methods: say so, do not open a browser */
      busy = false;
      explain('النسخة دي من التطبيق مش بتوصّل جوجل درايف. نزّل النسخة الجديدة، أو استخدم ملف JSON من «المشاركة وتصدير البيانات».');
      return Promise.resolve({ ok: false, reason: 'no-bridge' });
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

  /* the first-run card: shown once, skippable, and never again after a choice */
  function shouldPrompt() {
    if (!nativeDrive()) return false;
    if (state.connected) return false;
    return !state.prompted;
  }

  function markPrompted() {
    state.prompted = true;
    store(); emit();
  }

  /* the saved address, even before a token: the native side keeps it */
  function knownEmail() {
    if (state.googleEmail) return state.googleEmail;
    try {
      if (window.MIAndroid && window.MIAndroid.driveDiagnose) {
        var j = JSON.parse(String(window.MIAndroid.driveDiagnose() || '{}'));
        if (j && j.savedEmail) { state.googleEmail = j.savedEmail; return j.savedEmail; }
      }
    } catch (e) { }
    return null;
  }

  /* the system add-account screen, so a device with no Google account is one tap
     away from working instead of a dead end */
  function addAccount() {
    if (!window.MIAndroid || !window.MIAndroid.driveAddAccount) return Promise.resolve(false);
    return nat('driveAddAccount').then(function (r) { return !!(r && r.ok); });
  }

  /* after he comes back from the add-account screen: re-check and carry on with
     the copy he was trying to make */
  function recheck() {
    if (!nativeDrive()) return Promise.resolve(null);
    var webId2 = (window.MY_INCOME_CONFIG || {}).FIREBASE_GOOGLE_WEB_CLIENT_ID || (window.MY_INCOME_CONFIG || {}).GOOGLE_CLIENT_ID || '';
    return nat('driveConnect', webId2).then(function (r) {
      if (r && r.ok) {
        state.connected = true;
        state.googleEmail = r.email || state.googleEmail || null;
        state.linkedAt = Date.now();
        state.lastError = null;
        store(); emit();
        linkedSheet(state.googleEmail, state.linkedAt);
        setTimeout(function () { backup('connect'); }, 2500);
      }
      return r;
    });
  }

  function disconnect() {
    if (nativeDrive()) { try { nat('driveDisconnect'); } catch (e) { } }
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
    /* an outcome that arrived while the page was reloading is shown here instead
       of being lost: the result must always land somewhere he can see */
    function takeOutcome() {
      var raw = '';
      try { if (window.MIAndroid && window.MIAndroid.driveTakeOutcome) raw = String(window.MIAndroid.driveTakeOutcome() || ''); } catch (e) { return; }
      if (!raw) return;
      var o = null;
      try { o = JSON.parse(raw); } catch (e) { return; }
      if (!o) return;
      if (o.ok) {
        state.connected = true;
        state.googleEmail = o.email || state.googleEmail || null;
        state.lastError = null;
        store(); emit();
        var U = window.UI;
        if (U) {
          U.openSheet('اتربط حساب جوجل',
            '<div class="notice good" style="line-height:1.9">الحساب اتضاف: <bdi dir="ltr">' +
            U.esc(o.email || '') + '</bdi>. النسخة هتتحفظ على Drive بعد أي تعديل.</div>' +
            '<button class="btn block ghost" data-action="close-sheet" type="button" style="margin-top:10px">تمام</button>');
        }
        setTimeout(function () { backup('connect'); }, 2000);
      } else {
        explain(reasonText(o.reason || 'internal'), o.reason || 'internal');
      }
    }
    setTimeout(takeOutcome, 1200);
    try {
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) takeOutcome();
      });
    } catch (e) { }
    /* a crash in the Google path leaves a note: show it once, in Latin, so the
       next screenshot names the exception instead of the app just closing */
    try {
      setTimeout(function () {
        var txt = '';
        var blocked = '';
        try { if (window.MIAndroid && window.MIAndroid.driveLastCrash) txt = String(window.MIAndroid.driveLastCrash() || ''); } catch (e) { txt = ''; }
        try { if (window.MIAndroid && window.MIAndroid.driveLastBlockedUrl) blocked = String(window.MIAndroid.driveLastBlockedUrl() || ''); } catch (e) { blocked = ''; }
        if (!txt && !blocked) return;
        if (!txt) txt = 'اتمنع فتح لينك برّه التطبيق: ' + blocked;
        var U = window.UI;
        if (!U) return;
        var head = '';
        var m = /build=([^\s]+)\s+\(([0-9]+)\)/.exec(txt);
        if (m) {
          head = '<div class="kv" style="margin-bottom:8px"><span>الإصدار اللي قفل</span><span>' +
            U.esc(m[1]) + ' (' + U.esc(m[2]) + ')</span></div>';
        }
        var nowBuild = '';
        try { nowBuild = window.appBuildLabel ? String(window.appBuildLabel()) : ''; } catch (e) { }
        U.openSheet('آخر مرة التطبيق قفل',
          (nowBuild ? '<div class="kv" style="margin-bottom:8px"><span>إنت على النسخة</span><span dir="ltr">' +
            U.esc(nowBuild) + '</span></div>' : '') +
          head + '<div style="line-height:1.85">التطبيق قفل آخر مرة وهو بيكلم جوجل. ده اللي حصل، ومحتاجينه عشان يتصلح:</div>' +
          '<div class="tiny" dir="ltr" style="margin-top:10px;white-space:pre-wrap;text-align:start;line-height:1.5;max-height:240px;overflow:auto">' +
          U.esc(txt.slice(0, 1200)) + '</div>' +
          '<button class="btn block ghost" data-action="drive-clear-crash" type="button" style="margin-top:10px">امسح الرسالة دي</button>' +
          '<button class="btn block ghost" data-action="close-sheet" type="button" style="margin-top:8px">قفل</button>');
      }, 6000);
    } catch (e) { }
    /* coming back from the system add-account screen: check again and carry on */
    try {
      document.addEventListener('visibilitychange', function () {
        if (document.hidden || !window.__driveAwaitAccount) return;
        window.__driveAwaitAccount = false;
        recheck().then(function (r) {
          if (r && r.ok) { try { if (window.UI) UI.toast('اتربط جوجل درايف ✓', 'good'); } catch (e) { } }
        });
      });
    } catch (e) { }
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
    addAccount: addAccount,
    shouldPrompt: shouldPrompt,
    autoDelay: autoDelay,
    markPrompted: markPrompted,
    knownEmail: knownEmail,
    recheck: recheck,
    disconnect: disconnect,
    backupNow: function () { return backup('manual'); },
    listBackups: listBackups,
    removeBackup: removeBackup,
    keepBackup: keepBackup,
    downloadBackup: downloadBackup,
    downloadLatest: downloadLatest,
    schedule: schedule
  };
})();
