/* My Income — the same data layer, over Firebase instead of Supabase.
   It is switched on by one word in config.js: BACKEND: 'firebase'. Until then this
   file does nothing at all and db.js (Supabase) stays in charge, so switching back
   is the same one word.

   Layout: every row lives under this app's own corner, then the signed-in user —
     apps/income/users/{uid}/income_entries/{id}
   (the shared project also holds My Black List under apps/blacklist and the
   pharma app under apps/pharma, so nothing can collide)
   and the Firestore rules allow a user to touch nothing outside their own uid.
   Row ids are the same uuid strings the app already uses, so a backup taken on
   Supabase restores here unchanged, and a backup taken here restores there.
   Tables that are keyed by a period instead of an id get a readable document id:
     month_expenses/{2026-02}  month_marks/{2026-02}  zakat_years/{2026}
     zakat_payments/{2026-02}  expense_items/{2026-02-fuel}                     */
(function (root) {
  'use strict';

  var CFG = root.MY_INCOME_CONFIG || {};
  if (CFG.BACKEND !== 'firebase') return;   /* Supabase keeps the app */

  var APP = 'income';          /* this app's corner of the shared project */
  var SDK = '10.14.1';
  var FILES = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];
  var app = null, db = null, auth = null;
  var listeners = [];
  var TABLES = ['income_sources', 'source_details', 'income_entries', 'month_marks', 'month_expenses',
    'zakat_years', 'zakat_payments', 'zakat_entries', 'expense_items', 'notes'];

  /* ---------------- loading the SDK ---------------- */

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { resolve(true); };
      s.onerror = function () { reject(new Error('firebase_sdk_failed')); };
      document.head.appendChild(s);
    });
  }

  function loadSdk() {
    if (root.firebase && root.firebase.initializeApp) return Promise.resolve(root.firebase);
    var base = CFG.FIREBASE_SDK_BASE || 'vendor/firebase/';
    return FILES.reduce(function (chain, f) {
      return chain.then(function () { return loadScript(base + f); });
    }, Promise.resolve()).then(function () { return root.firebase; });
  }

  /* ---------------- the user's own corner ---------------- */

  function uid() {
    var u = auth && auth.currentUser;
    return u ? (u.uid || u.id || null) : null;   /* Firebase calls it uid */
  }

  function mine(name) {
    var id = uid();
    if (!id) {
      /* signed out: hand back an object whose calls all reject cleanly, so a
         screen that renders before the session is ready shows its empty state
         instead of throwing on undefined methods */
      var no = function () { return Promise.reject(new Error('not_signed_in')); };
      return { get: no, add: no, doc: function () { return { get: no, set: no, update: no, delete: no }; },
               where: function () { return { get: no, orderBy: function () { return { get: no }; } }; } };
    }
    return db.collection('apps').doc(APP).collection('users').doc(id).collection(name);
  }

  function keyOf(table, row) {
    function pad(n) { return ('0' + n).slice(-2); }
    if (table === 'month_expenses' || table === 'month_marks') return row.year + '-' + pad(row.month);
    if (table === 'zakat_years') return String(row.year);
    if (table === 'zakat_payments') return row.year + '-' + pad(row.month);
    if (table === 'expense_items') return row.year + '-' + pad(row.month) + '-' + String(row.slot);
    return row.id || newId();
  }

  function withId(table, id, data) {
    var row = {};
    Object.keys(data || {}).forEach(function (k) { row[k] = data[k]; });
    row.id = id;
    return row;
  }

  /* Firestore's orderBy leaves out any document that does not carry the field it
     sorts on — a row written by an older version, or one restored from an old
     backup, would simply not be there. So the read is unordered and the order is
     applied here, where a missing field costs nothing. */
  function docsToRows(table, snap, sortBy, dir) {
    var out = [];
    snap.forEach(function (doc) { out.push(withId(table, doc.id, doc.data())); });
    if (sortBy) {
      out.sort(function (a, b) {
        var av = a[sortBy], bv = b[sortBy];
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        var cmp = av < bv ? -1 : av > bv ? 1 : 0;
        return dir === 'desc' ? -cmp : cmp;
      });
    }
    return out;
  }

  /* ---------------- auth ---------------- */

  function hasConfig() {
    return !!(CFG.FIREBASE && CFG.FIREBASE.apiKey && CFG.FIREBASE.projectId && root.firebase);
  }

  function configure() {
    if (app) return true;
    if (!root.firebase || !CFG.FIREBASE || !CFG.FIREBASE.apiKey) return false;
    app = root.firebase.apps && root.firebase.apps.length
      ? root.firebase.app()
      : root.firebase.initializeApp(CFG.FIREBASE);
    db = root.firebase.firestore ? root.firebase.firestore(app) : null;
    auth = root.firebase.auth(app);
    auth.onAuthStateChanged(function (user) {
      var session = user ? { user: { id: user.uid, email: user.email } } : null;
      if (user && !offlineStarted) { try { startOffline(); } catch (e) {} }
      listeners.forEach(function (fn) {
        try { fn(user ? 'SIGNED_IN' : 'SIGNED_OUT', session); } catch (e) {}
      });
    });
    return !!db;
  }

  /* ---------------- offline first ---------------- */
  /* Every write lands on the phone first (offline.js), shows at once, and goes
     up when the connection is back. Without that module the app keeps the plain
     direct-to-server behaviour, which is what the node tests run against. */
  var OFFLINE = root.Offline || null;

  function storage() {
    return {
      get: function (k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } },
      set: function (k, v) { try { root.localStorage.setItem(k, v); } catch (e) {} }
    };
  }

  /* Started the first time it is needed: a page that opens with no connection
     asks for the rows before the sign-in callback has fired, and the rows on the
     phone must still be there for it. */
  var offlineStarted = false;
  function offlineOn() {
    if (!OFFLINE || !OFFLINE.init || !uid()) return false;
    if (!offlineStarted) { try { startOffline(); } catch (e) { return false; } }
    return offlineStarted;
  }

  function startOffline() {
    if (!OFFLINE || !uid()) return null;
    OFFLINE.init({
      uid: uid(),
      storage: storage(),
      online: function () { return root.navigator ? root.navigator.onLine !== false : true; },
      hooks: {
        set: function (table, id, data) {
          return mine(table).doc(String(id)).set(clean(data), { merge: true });
        },
        remove: function (table, id) {
          return mine(table).doc(String(id)).delete();
        },
        serverGet: function (table, id) {
          return mine(table).doc(String(id)).get().then(function (doc) {
            return doc && doc.exists ? withId(table, doc.id, doc.data()) : null;
          }).catch(function () { return null; });
        },
        /* the version that lost is kept, never thrown away */
        saveRevision: function (table, id, row) {
          var stamp = String((row && row.updated_at) || new Date().toISOString()).replace(/[^0-9]/g, '');
          return mine('revisions').doc(table + '_' + id + '_' + stamp)
            .set({ table: table, row_id: String(id), row: row || {}, kept_at: new Date().toISOString() }, { merge: true })
            .catch(function () { return null; });
        }
      }
    });
    /* anything left over from the last time the app was open goes up now */
    offlineStarted = true;
    setTimeout(function () { if (OFFLINE.status && OFFLINE.status().pending) OFFLINE.flush(); }, 0);
    return OFFLINE;
  }

  function flush() {
    if (!OFFLINE || !OFFLINE.flush) return Promise.resolve(0);
    return OFFLINE.flush();
  }

  function syncState() {
    if (!OFFLINE || !OFFLINE.status) return { state: 'synced', pending: 0 };
    return OFFLINE.status();
  }

  function onSync(fn) { if (OFFLINE && OFFLINE.on) OFFLINE.on(fn); }

  function onChange(fn) { if (typeof fn === 'function') listeners.push(fn); }

  function shaped(user) {
    return user ? { id: user.uid, email: user.email } : null;
  }

  function getUser() {
    if (!auth) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var done = false;
      var stop = auth.onAuthStateChanged(function (user) {
        if (done) return;
        done = true;
        try { stop(); } catch (e) {}
        resolve(shaped(user));
      }, function () { if (!done) { done = true; resolve(null); } });
    });
  }

  function signIn(email, password) {
    return auth.signInWithEmailAndPassword(email, password).then(function (r) { return shaped(r.user); });
  }

  function signUp(email, password) {
    return auth.createUserWithEmailAndPassword(email, password).then(function (r) {
      /* Firebase signs him in straight away; only a project that requires a
         verified email comes back without a user */
      return { user: shaped(r.user), needsConfirm: !r.user };
    });
  }

  /* Google sign-in for the account itself: the browser hands back an ID token
     (popup, or the system browser with a deep link in the Android app) and
     Firebase turns it into a session. No password needed. */
  function signInWithGoogle(idToken) {
    if (!idToken) return Promise.reject(new Error('no_google_token'));
    var cred = root.firebase.auth.GoogleAuthProvider.credential(idToken);
    return auth.signInWithCredential(cred).then(function (r) { return shaped(r.user); });
  }

  function signInWithGooglePopup() {
    var provider = new root.firebase.auth.GoogleAuthProvider();
    provider.addScope('profile');
    provider.addScope('email');
    return auth.signInWithPopup(provider).then(function (r) { return shaped(r.user); });
  }

  function signOut() {
    if (!auth) return Promise.resolve();
    return auth.signOut().catch(function () {});
  }

  function resetPassword(email) {
    return auth.sendPasswordResetEmail(email).then(function () { return true; });
  }

  /* ---------------- reads ---------------- */

  /* What the phone already has, with everything still waiting applied on top. */
  function cached() {
    if (!OFFLINE || !OFFLINE.rows) return null;
    var out = {
      sources: OFFLINE.applyQueue('income_sources', OFFLINE.rows('income_sources')),
      details: OFFLINE.applyQueue('source_details', OFFLINE.rows('source_details')),
      entries: OFFLINE.applyQueue('income_entries', OFFLINE.rows('income_entries')),
      marks: OFFLINE.applyQueue('month_marks', OFFLINE.rows('month_marks')),
      expenses: OFFLINE.applyQueue('month_expenses', OFFLINE.rows('month_expenses')),
      loadedAt: new Date().toISOString(),
      ms: 0,
      fromCache: true
    };
    return (out.sources.length || out.entries.length || out.details.length ||
      out.marks.length || out.expenses.length || (OFFLINE.status && OFFLINE.status().at)) ? out : null;
  }

  function isOffline() {
    return !!(root.navigator && root.navigator.onLine === false);
  }

  function load() {
    var started = Date.now();
    if (isOffline() && offlineOn()) {
      var local = cached();
      if (local) return Promise.resolve(local);
    }
    return Promise.all([
      mine('income_sources').get(),
      mine('source_details').get(),
      mine('income_entries').get(),
      mine('month_marks').get(),
      mine('month_expenses').get()
    ]).then(function (r) {
      var out = {
        sources: docsToRows('income_sources', r[0], 'sort_order'),
        details: docsToRows('source_details', r[1], 'sort_order'),
        entries: docsToRows('income_entries', r[2], 'entry_date', 'desc'),
        marks: docsToRows('month_marks', r[3]),
        expenses: docsToRows('month_expenses', r[4]),
        loadedAt: new Date().toISOString(),
        ms: Date.now() - started
      };
      if (OFFLINE && OFFLINE.putCache && !isOffline()) {
        /* the phone keeps the server's own rows, and what is still waiting is
           laid on top of them — so a write made a second ago never disappears
           because a read came back without it yet */
        /* what is still waiting goes into the phone's copy too, not only into
           the screen: a server answer taken mid-flush is a partial one, and the
           next offline open must not inherit that gap */
        out.sources = OFFLINE.applyQueue('income_sources', out.sources);
        out.details = OFFLINE.applyQueue('source_details', out.details);
        out.entries = OFFLINE.applyQueue('income_entries', out.entries);
        out.marks = OFFLINE.applyQueue('month_marks', out.marks);
        out.expenses = OFFLINE.applyQueue('month_expenses', out.expenses);
        OFFLINE.putCache('income_sources', out.sources);
        OFFLINE.putCache('source_details', out.details);
        OFFLINE.putCache('income_entries', out.entries);
        OFFLINE.putCache('month_marks', out.marks);
        OFFLINE.putCache('month_expenses', out.expenses);
      }
      return out;
    }).catch(function (err) {
      /* no connection: the rows on the phone are the truth he sees */
      var local = offlineOn() ? cached() : null;
      if (local) return local;
      throw err;
    });
  }

  function loadZakat() {
    if (isOffline() && offlineOn()) {
      var years = OFFLINE.applyQueue('zakat_years', OFFLINE.rows('zakat_years'));
      if (years.length || (OFFLINE.status && OFFLINE.status().at)) {
        return Promise.resolve({ ready: true, years: years,
          payments: OFFLINE.applyQueue('zakat_payments', OFFLINE.rows('zakat_payments')),
          entries: OFFLINE.applyQueue('zakat_entries', OFFLINE.rows('zakat_entries')), entriesReady: true, fromCache: true });
      }
    }
    return Promise.all([
      mine('zakat_years').get(),
      mine('zakat_payments').get(),
      mine('zakat_entries').get()
    ]).then(function (r) {
      var out = { ready: true, years: docsToRows('zakat_years', r[0]),
        payments: docsToRows('zakat_payments', r[1]),
        entries: docsToRows('zakat_entries', r[2]), entriesReady: true };
      if (OFFLINE && OFFLINE.putCache && !isOffline()) {
        OFFLINE.putCache('zakat_years', out.years);
        OFFLINE.putCache('zakat_payments', out.payments);
        OFFLINE.putCache('zakat_entries', out.entries);
      }
      return out;
    }).catch(function (err) {
      if (isMissing(err)) return { ready: false, years: [], payments: [], entries: [], entriesReady: false };
      throw err;
    });
  }

  function loadExpenseItems() {
    if (isOffline() && offlineOn()) {
      var items = OFFLINE.applyQueue('expense_items', OFFLINE.rows('expense_items'));
      if (items.length) return Promise.resolve({ ready: true, items: items, fromCache: true });
    }
    return mine('expense_items').get().then(function (snap) {
      var out = { ready: true, items: docsToRows('expense_items', snap) };
      if (OFFLINE && OFFLINE.putCache && !isOffline()) OFFLINE.putCache('expense_items', out.items);
      return out;
    }).catch(function (err) {
      if (isMissing(err)) return { ready: false, items: [] };
      throw err;
    });
  }

  function loadNotes() {
    if (isOffline() && offlineOn()) {
      var notes = OFFLINE.applyQueue('notes', OFFLINE.rows('notes'));
      if (notes.length) return Promise.resolve({ ready: true, notes: notes, fromCache: true });
    }
    return mine('notes').get().then(function (snap) {
      var out = { ready: true, notes: docsToRows('notes', snap, 'updated_at', 'desc') };
      if (OFFLINE && OFFLINE.putCache && !isOffline()) OFFLINE.putCache('notes', out.notes);
      return out;
    }).catch(function (err) {
      if (isMissing(err)) return { ready: false, notes: [] };
      throw err;
    });
  }

  /* ---------------- writes ---------------- */

  function newId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (ch) {
      var r = Math.random() * 16 | 0, v = ch === 'x' ? r : ((r & 0x3) | 0x8);
      return v.toString(16);
    });
  }

  /* Blank strings become null so the data stays clean; amounts stay numeric. */
  function clean(row) {
    var out = {};
    Object.keys(row || {}).forEach(function (k) {
      if (k === 'id') return;                 /* the document id is the id */
      var v = row[k];
      if (typeof v === 'string') { v = v.trim(); if (v === '') { out[k] = null; return; } }
      out[k] = v;
    });
    return out;
  }

  function writeRow(table, row, opts) {
    var id = keyOf(table, row);
    var data = clean(row);
    data.user_id = uid();
    if (offlineOn()) {
      /* stamped here, so the newer change can be told apart from the older one
         on any device */
      if (!data.updated_at) data.updated_at = new Date().toISOString();
      OFFLINE.write(table, id, 'set', data);
      return Promise.resolve(withId(table, id, data));
    }
    var merge = !(opts && opts.replace);
    return mine(table).doc(id).set(data, { merge: merge }).then(function () {
      return withId(table, id, data);
    });
  }

  function addEntry(row) { return writeRow('income_entries', row); }
  function addSource(row) { return writeRow('income_sources', row); }
  function addDetail(row) { return writeRow('source_details', row); }

  function updateEntry(id, patch) {
    if (offlineOn()) {
      var row = clean(patch);
      row.updated_at = new Date().toISOString();
      /* the change has to go through the queue like any other write, or it is
         only in the answer and never on the phone or the server */
      OFFLINE.write('income_entries', String(id), 'set', row);
      return Promise.resolve(withId('income_entries', String(id), row));
    }
    return mine('income_entries').doc(String(id)).set(clean(patch), { merge: true })
      .then(function () { return mine('income_entries').doc(String(id)).get(); })
      .then(function (doc) { return withId('income_entries', doc.id, doc.data()); });
  }

  function updateSource(id, patch) {
    if (offlineOn()) {
      var row = clean(patch);
      row.updated_at = new Date().toISOString();
      OFFLINE.write('income_sources', String(id), 'set', row);
      return Promise.resolve(withId('income_sources', String(id), row));
    }
    return mine('income_sources').doc(String(id)).set(clean(patch), { merge: true })
      .then(function () { return mine('income_sources').doc(String(id)).get(); })
      .then(function (doc) { return withId('income_sources', doc.id, doc.data()); });
  }

  function removeDoc(table, id) {
    if (offlineOn()) {
      OFFLINE.write(table, String(id), 'delete');
      return Promise.resolve(true);
    }
    return mine(table).doc(String(id)).delete().then(function () { return true; });
  }

  /* a generic remove, for the tables that have no delete button of their own */
  function removeRow(table, id) { return removeDoc(table, id); }
  function deleteEntry(id) { return removeDoc('income_entries', id); }
  function deleteSource(id) { return removeDoc('income_sources', id); }
  function deleteDetail(id) { return removeDoc('source_details', id); }

  function saveExpenseItem(userId, year, month, slot, label, amount, pinned) {
    return writeRow('expense_items', { year: year, month: month, slot: slot, label: label || '',
      amount: amount || 0, pinned: !!pinned });
  }

  function updateExpenseItem(userId, year, month, slot, patch) {
    var id = keyOf('expense_items', { year: year, month: month, slot: slot });
    return mine('expense_items').doc(id).set(clean(patch), { merge: true }).then(function () { return true; });
  }

  function saveExpense(year, month, amount, note) {
    return writeRow('month_expenses', { year: year, month: month, amount: amount, note: note || '' });
  }

  function deleteExpense(year, month) {
    return removeDoc('month_expenses', keyOf('month_expenses', { year: year, month: month }));
  }

  function saveMark(year, month, symbols, note) {
    return writeRow('month_marks', { year: year, month: month, symbols: symbols || [], note: note || '' });
  }

  function deleteMark(year, month) {
    return removeDoc('month_marks', keyOf('month_marks', { year: year, month: month }));
  }

  function saveZakatYear(userId, year, base, rate, carryOverride) {
    var row = { year: year, base: base, rate: rate };
    if (carryOverride !== undefined) row.carry_override = carryOverride;
    return writeRow('zakat_years', row);
  }

  function saveZakatEntry(userId, id, year, month, payee, amount, what) {
    return writeRow('zakat_entries', { id: id || newId(), year: year, month: month,
      payee: payee || '', amount: amount || 0, what: what || '' });
  }

  function updateZakatEntry(userId, id, patch) {
    return mine('zakat_entries').doc(String(id)).set(clean(patch), { merge: true }).then(function () { return true; });
  }

  function deleteZakatEntry(userId, id) { return removeDoc('zakat_entries', id); }

  function saveZakatPayment(userId, year, month, payee, amount) {
    return writeRow('zakat_payments', { year: year, month: month, payee: payee || '', amount: amount });
  }

  function saveNote(userId, id, title, body) {
    return writeRow('notes', { id: id || newId(), title: title || '',
      body: body == null ? '' : body, updated_at: new Date().toISOString() });
  }

  function deleteNote(userId, id) { return removeDoc('notes', id); }

  /* Backup restore: every row is written to its own document id, so restoring
     twice does not duplicate anything — the same promise the Supabase layer made. */
  function importRows(table, rows) {
    if (!rows || !rows.length) return Promise.resolve(0);
    if (TABLES.indexOf(table) === -1) return Promise.reject(new Error('unknown table ' + table));
    var list = rows.slice();
    var written = 0;
    function chunk() {
      if (!list.length) return Promise.resolve(written);
      var batch = db.batch();
      var part = list.splice(0, 400);
      var owner = uid();
      part.forEach(function (row) {
        var id = keyOf(table, row);
        var data = clean(row);
        data.user_id = owner;
        batch.set(mine(table).doc(id), data, { merge: true });
        written++;
      });
      return batch.commit().then(chunk);
    }
    return chunk();
  }

  /* ---------------- error text ---------------- */

  function isMissing(err) {
    var code = String((err && err.code) || '');
    return code.indexOf('not-found') !== -1 || code === 'permission-denied';
  }

  function describe(err) {
    var msg = String((err && (err.message || err.code)) || err || '');
    var code = String((err && err.code) || '');
    if (!navigator.onLine) return 'مفيش اتصال بالإنترنت. اتأكد من الشبكة وجرّب تاني.';
    if (code === 'auth/invalid-login-credentials' || code === 'auth/wrong-password' ||
      code === 'auth/user-not-found' || /invalid-credential/i.test(msg)) {
      return 'الإيميل أو الباسورد مش صح.';
    }
    if (code === 'auth/email-already-in-use') return 'فيه حساب بالإيميل ده بالفعل — دوس «دخول» بدل «إنشاء حساب».';
    if (code === 'auth/weak-password') return 'الباسورد قصير — لازم ٦ حروف أو أرقام على الأقل.';
    if (code === 'auth/invalid-email' || /invalid email/i.test(msg)) return 'الإيميل مش مكتوب صح.';
    if (code === 'auth/too-many-requests') return 'محاولات كتير في وقت قصير. استنى شوية وجرّب تاني.';
    if (code === 'auth/network-request-failed' || code === 'unavailable') return 'مش قادر أوصل للسيرفر. اتأكد من الإنترنت وجرّب تاني.';
    if (code === 'permission-denied') return 'السيرفر رفض الوصول: صلاحيات الحساب ده مش مظبوطة. كلّم اللي ظبط التطبيق.';
    if (code === 'not_signed_in') return 'الجلسة انتهت. سجّل الدخول تاني.';
    return msg || 'حصل خطأ غير متوقع. جرّب تاني.';
  }

  function rawError(err) {
    if (!err) return '';
    var bits = [];
    if (err.code) bits.push('code=' + err.code);
    if (err.message) bits.push('message=' + err.message);
    return bits.length ? bits.join(' | ').slice(0, 400) : String(err).slice(0, 400);
  }

  root.DB = {
    backend: 'firebase',
    configure: configure,
    hasConfig: hasConfig,
    onChange: onChange,
    getUser: getUser,
    signIn: signIn,
    signInWithGoogle: signInWithGoogle,
    signInWithGooglePopup: signInWithGooglePopup,
    signUp: signUp,
    signOut: signOut,
    resetPassword: resetPassword,
    load: load,
    loadZakat: loadZakat,
    loadExpenseItems: loadExpenseItems,
    saveExpenseItem: saveExpenseItem,
    updateExpenseItem: updateExpenseItem,
    saveZakatYear: saveZakatYear,
    importRows: importRows,
    loadNotes: loadNotes,
    saveNote: saveNote,
    deleteNote: deleteNote,
    saveZakatEntry: saveZakatEntry,
    updateZakatEntry: updateZakatEntry,
    deleteZakatEntry: deleteZakatEntry,
    newId: newId,
    saveZakatPayment: saveZakatPayment,
    addEntry: addEntry,
    updateEntry: updateEntry,
    deleteEntry: deleteEntry,
    removeRow: removeRow,
    addSource: addSource,
    updateSource: updateSource,
    deleteSource: deleteSource,
    addDetail: addDetail,
    deleteDetail: deleteDetail,
    saveExpense: saveExpense,
    deleteExpense: deleteExpense,
    saveMark: saveMark,
    deleteMark: deleteMark,
    describe: describe,
    flush: flush,
    syncState: syncState,
    onSync: onSync,
    rawError: rawError
  };

  /* app.js waits for this before it boots, so the SDK is in place first. */
  root.DBReady = loadSdk();
})(typeof window !== 'undefined' ? window : globalThis);
