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
      /* a new account, or a sign-in after using the app with none: the store is
         re-opened under that account so its rows go up */
      if (user) { try { if (!offlineStarted || offlineOwner !== user.uid) startOffline(); } catch (e) {} }
      /* signed out: the store goes back to the phone's own key, so what the next
         person signs in as never sees this account's rows */
      else if (offlineStarted && offlineOwner && offlineOwner !== 'local') { try { startOffline(); } catch (e) {} }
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
      /* deliberately not swallowed: a write that did not reach the phone has to
         reach the caller, or a save reports success it does not have */
      set: function (k, v) { root.localStorage.setItem(k, v); }
    };
  }

  /* Started the first time it is needed: a page that opens with no connection
     asks for the rows before the sign-in callback has fired, and the rows on the
     phone must still be there for it. */
  var offlineStarted = false;
  var offlineOwner = null;
  function offlineOn() {
    /* the phone's own copy is the source of truth: it works with no account too,
       and anything written then goes up when an account is connected */
    if (!OFFLINE || !OFFLINE.init) return false;
    if (!offlineStarted) { try { startOffline(); } catch (e) { return false; } }
    return offlineStarted;
  }

  function startOffline() {
    /* with no account the phone's own store still runs, under a local id, so
       everything he types is kept and goes up when an account is connected */
    if (!OFFLINE) return null;
    var owner = uid() || 'local';
    /* connecting an account: what was typed with no account is carried into it,
       so nothing he entered before signing in is left behind */
    /* Only a phone-only session hands its rows to an account. One account's
       queue is never replayed into another account: it stays on the phone under
       its own key until that account is signed in again. */
    var carry = null;
    if (offlineStarted && offlineOwner === 'local' && owner !== 'local' && OFFLINE.pending) {
      carry = OFFLINE.pending();
    }
    offlineOwner = owner;
    OFFLINE.init({
      uid: owner,
      storage: storage(),
      /* with no account there is nowhere to send anything: the phone's store is
         the only store, so a write is kept and waits instead of being refused */
      online: function () { return !!uid() && (root.navigator ? root.navigator.onLine !== false : true); },
      /* no account: the queue waits for one instead of trying and failing */
      canSync: function () { return !!uid(); },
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
          });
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
    /* opening an account's store: anything that was set aside while there was no
       account goes back in the queue, because now there is somewhere to send it */
    if (offlineStarted && owner !== 'local' && OFFLINE.retryFailed) {
      try { OFFLINE.retryFailed(); } catch (e) {}
    }
    if (carry && carry.length) {
      /* written again under the account's own store: the queue takes them, and
         the first flush sends them up */
      carry.forEach(function (op) {
        try { OFFLINE.write(op.table, op.id, op.kind, op.data, op.base); } catch (e) {}
      });
    }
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

  /* signInWithPopup is gone on purpose: inside the Android app it opens a Google
     browser flow from the WebView origin, which Google refuses with
     origin_mismatch, and the app's session is email and password only. Nothing
     called it. */

  function signOut() {
    if (!auth) return Promise.resolve(true);
    return auth.signOut().then(function () { return true; });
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
    /* the flag alone is not enough to skip the server: a WebView can report no
       connection while every request works. Only a request that actually failed
       sends the read to the phone's copy. */
    var confirmedOffline = !!(OFFLINE && OFFLINE.status && OFFLINE.status().netOk === false);
    /* with no account there is no server to ask: the phone's own rows are the
       answer, and an empty phone store is an empty answer, not an error */
    if (!uid()) {
      var mine0 = offlineOn() ? cached() : null;
      if (mine0) return Promise.resolve(mine0);
      return Promise.resolve({ sources: [], details: [], entries: [], marks: [], expenses: [],
        loadedAt: new Date().toISOString(), ms: Date.now() - started, fromCache: true });
    }
    if ((confirmedOffline || (isOffline() && !(OFFLINE && OFFLINE.status))) && offlineOn()) {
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

  /* One explicit pull-and-push against the server, separate from the Drive copy.
     It pushes what is waiting, then reads the server's own rows. Two rules:
     an empty server answer never replaces rows on the phone, and nothing local is
     deleted — a row the server does not have stays and goes up on the push. */
  function syncFromServer() {
    var started = new Date().toISOString();
    var out = { at: started, sent: 0, pulled: 0, keptLocal: [], tables: {}, refused: [], error: null, reason: null };
    if (!hasConfig || !hasConfig()) { out.error = 'no-config'; return Promise.resolve(out); }
    if (!uid()) { out.error = 'no-account'; return Promise.resolve(out); }
    var before = {};
    var TAB = ['income_sources', 'source_details', 'income_entries', 'month_marks', 'month_expenses',
      'zakat_years', 'zakat_payments', 'zakat_entries', 'expense_items', 'notes'];
    TAB.forEach(function (t) { before[t] = (OFFLINE && OFFLINE.rows) ? (OFFLINE.rows(t) || []).length : 0; });
    /* every row on the phone goes up first, not only what was changed while
       signed in: a fresh install with an empty phone then pulls it all back, and
       an account that only ever held a queue would never have his real data */
    var pushed = 0;
    var chain = Promise.resolve();
    TAB.forEach(function (t) {
      var local = (OFFLINE && OFFLINE.rows) ? (OFFLINE.rows(t) || []) : [];
      if (!local.length) return;
      chain = chain.then(function () {
        return importRows(t, local).then(function (r) {
          pushed += (r && r.written) || 0;
        }, function () { });
      });
    });
    return chain.then(function () { return flush(true); }).then(function (n) {
      out.sent = (n || 0) + pushed;
      return Promise.all([
        mine('income_sources').get(), mine('source_details').get(), mine('income_entries').get(),
        mine('month_marks').get(), mine('month_expenses').get(),
        mine('zakat_years').get(), mine('zakat_payments').get(), mine('zakat_entries').get()
      ]);
    }).then(function (r) {
      var server = {
        income_sources: docsToRows('income_sources', r[0], 'sort_order'),
        source_details: docsToRows('source_details', r[1], 'sort_order'),
        income_entries: docsToRows('income_entries', r[2], 'entry_date', 'desc'),
        month_marks: docsToRows('month_marks', r[3]),
        month_expenses: docsToRows('month_expenses', r[4]),
        zakat_years: docsToRows('zakat_years', r[5]),
        zakat_payments: docsToRows('zakat_payments', r[6]),
        zakat_entries: docsToRows('zakat_entries', r[7])
      };
      Object.keys(server).forEach(function (t) {
        var rows = server[t] || [];
        var local = (OFFLINE && OFFLINE.rows) ? (OFFLINE.rows(t) || []) : [];
        var pending = (OFFLINE && OFFLINE.applyQueue) ? OFFLINE.applyQueue(t, rows) : rows;
        /* an empty answer is not proof that his data is gone */
        if (!rows.length && local.length) {
          out.keptLocal.push({ table: t, rows: local.length });
          out.tables[t] = { server: 0, local: local.length, kept: true };
          return;
        }
        if (OFFLINE && OFFLINE.putCache) OFFLINE.putCache(t, pending);
        var seen = {};
        local.forEach(function (x) { seen[String(x.id)] = 1; });
        var fresh = rows.filter(function (x) { return !seen[String(x.id)]; }).length;
        out.pulled += fresh;
        out.tables[t] = { server: rows.length, local: local.length, new: fresh };
      });
      out.refused = (OFFLINE && OFFLINE.failedRows) ? OFFLINE.failedRows().slice(0, 20) : [];
      return out;
    }).catch(function (err) {
      var msg = String((err && err.message) || err);
      out.error = /network|offline|unavailable|timeout|failed to fetch|unreachable/i.test(msg) ? 'offline' : 'server';
      out.detail = msg.slice(0, 200);
      return out;
    });
  }

  function loadZakat() {
    if (!uid()) {
      if (!offlineOn()) return Promise.resolve({ ready: true, years: [], payments: [], entries: [], entriesReady: true, fromCache: true });
      return Promise.resolve({ ready: true,
        years: OFFLINE.applyQueue('zakat_years', OFFLINE.rows('zakat_years')),
        payments: OFFLINE.applyQueue('zakat_payments', OFFLINE.rows('zakat_payments')),
        entries: OFFLINE.applyQueue('zakat_entries', OFFLINE.rows('zakat_entries')),
        entriesReady: true, fromCache: true });
    }
    if (isOffline() && offlineOn()) {
      var years = OFFLINE.applyQueue('zakat_years', OFFLINE.rows('zakat_years'));
      if ((OFFLINE.has && OFFLINE.has('zakat_years')) || years.length || (OFFLINE.status && OFFLINE.status().at)) {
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
        /* what is still waiting is laid on top first, exactly as load() does, so
           an answer that arrived mid-flush cannot hide a change he just made */
        out.years = OFFLINE.applyQueue('zakat_years', out.years);
        out.payments = OFFLINE.applyQueue('zakat_payments', out.payments);
        out.entries = OFFLINE.applyQueue('zakat_entries', out.entries);
        OFFLINE.putCache('zakat_years', out.years);
        OFFLINE.putCache('zakat_payments', out.payments);
        OFFLINE.putCache('zakat_entries', out.entries);
      }
      return out;
    }).catch(function (err) {
      if (isMissing(err)) return { ready: false, years: [], payments: [], entries: [], entriesReady: false };
      if (String((err && err.code) || '') === 'permission-denied') throw err;
      if (OFFLINE && OFFLINE.rows && ((OFFLINE.has && OFFLINE.has('zakat_years')) || OFFLINE.rows('zakat_years').length)) {
        return { ready: true, fromCache: true, staleReason: describe(err),
          years: OFFLINE.applyQueue('zakat_years', OFFLINE.rows('zakat_years')),
          payments: OFFLINE.applyQueue('zakat_payments', OFFLINE.rows('zakat_payments')),
          entries: OFFLINE.applyQueue('zakat_entries', OFFLINE.rows('zakat_entries')), entriesReady: true };
      }
      throw err;
    });
  }

  function loadExpenseItems() {
    if (!uid()) {
      return Promise.resolve({ ready: true, fromCache: true,
        items: offlineOn() ? OFFLINE.applyQueue('expense_items', OFFLINE.rows('expense_items')) : [] });
    }
    if (isOffline() && offlineOn()) {
      var items = OFFLINE.applyQueue('expense_items', OFFLINE.rows('expense_items'));
      if (items.length || (OFFLINE.has && OFFLINE.has('expense_items'))) return Promise.resolve({ ready: true, items: items, fromCache: true });
    }
    return mine('expense_items').get().then(function (snap) {
      var out = { ready: true, items: docsToRows('expense_items', snap) };
      if (OFFLINE && OFFLINE.putCache && !isOffline()) {
        out.items = OFFLINE.applyQueue('expense_items', out.items);
        OFFLINE.putCache('expense_items', out.items);
      }
      return out;
    }).catch(function (err) {
      if (isMissing(err)) return { ready: false, items: [] };
      if (String((err && err.code) || '') === 'permission-denied') throw err;
      var cachedItems = (OFFLINE && OFFLINE.rows) ? OFFLINE.applyQueue('expense_items', OFFLINE.rows('expense_items')) : [];
      if (OFFLINE && ((OFFLINE.has && OFFLINE.has('expense_items')) || cachedItems.length)) {
        return { ready: true, items: cachedItems, fromCache: true, staleReason: describe(err) };
      }
      throw err;
    });
  }

  function loadNotes() {
    if (!uid()) {
      return Promise.resolve({ ready: true, fromCache: true,
        notes: offlineOn() ? OFFLINE.applyQueue('notes', OFFLINE.rows('notes')) : [] });
    }
    if (isOffline() && offlineOn()) {
      var notes = OFFLINE.applyQueue('notes', OFFLINE.rows('notes'));
      if (notes.length || (OFFLINE.has && OFFLINE.has('notes'))) return Promise.resolve({ ready: true, notes: notes, fromCache: true });
    }
    return mine('notes').get().then(function (snap) {
      var out = { ready: true, notes: docsToRows('notes', snap, 'updated_at', 'desc') };
      if (OFFLINE && OFFLINE.putCache && !isOffline()) {
        out.notes = OFFLINE.applyQueue('notes', out.notes);
        OFFLINE.putCache('notes', out.notes);
      }
      return out;
    }).catch(function (err) {
      if (isMissing(err)) return { ready: false, notes: [] };
      if (String((err && err.code) || '') === 'permission-denied') throw err;
      var cachedNotes = (OFFLINE && OFFLINE.rows) ? OFFLINE.applyQueue('notes', OFFLINE.rows('notes')) : [];
      if (OFFLINE && ((OFFLINE.has && OFFLINE.has('notes')) || cachedNotes.length)) {
        return { ready: true, notes: cachedNotes, fromCache: true, staleReason: describe(err) };
      }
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

  /* Expense-item labels are deliberately allowed to be empty: an empty label is
     what he typed, not a missing value, and the Supabase path keeps it as ''. */
  function cleanKeepEmpty(row) {
    var out = {};
    Object.keys(row || {}).forEach(function (k) {
      if (k === 'id') return;
      var v = row[k];
      out[k] = (typeof v === 'string') ? v.trim() : v;
    });
    return out;
  }

  function writeRow(table, row, opts) {
    var id = keyOf(table, row);
    var data = clean(row);
    data.user_id = uid() || 'local';
    if (offlineOn()) {
      /* stamped here, so the newer change can be told apart from the older one
         on any device */
      if (!data.updated_at) data.updated_at = new Date().toISOString();
      try { OFFLINE.write(table, id, 'set', data); }
      catch (e) { return Promise.reject(new Error('not_durable')); }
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
      try { OFFLINE.write('income_entries', String(id), 'set', row); }
      catch (e) { return Promise.reject(new Error('not_durable')); }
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
    /* through the phone's queue like every other edit, so an edit made with no
       connection is kept and sent later instead of failing */
    /* year, month and slot are the row's identity, not just its address: a patch
       written without them comes back as a row nobody can place in a month */
    if (offlineOn()) {
      var row = cleanKeepEmpty(patch);
      row.year = year; row.month = month; row.slot = slot;
      row.updated_at = new Date().toISOString();
      try { OFFLINE.write('expense_items', String(id), 'set', row); }
      catch (e) { return Promise.reject(new Error('not_durable')); }
      return Promise.resolve(true);
    }
    var full = cleanKeepEmpty(patch);
    full.year = year; full.month = month; full.slot = slot;
    return mine('expense_items').doc(id).set(full, { merge: true }).then(function () { return true; });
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
    if (offlineOn()) {
      var row = clean(patch);
      row.updated_at = new Date().toISOString();
      try { OFFLINE.write('zakat_entries', String(id), 'set', row); }
      catch (e) { return Promise.reject(new Error('not_durable')); }
      return Promise.resolve(true);
    }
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
  /* A restore adds to what is there and never deletes: merge, not replace.
     If a batch fails, the rows that did land stay counted and the ones that did
     not are handed back, so a half restore is visible and can be sent again. */
  /* A request that never answers is a request that failed. Without this a restore
     can sit forever on a dead connection instead of keeping his rows on the
     phone, which is the one thing it must never do. */
  function withTimeout(promise, ms, label) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        reject(new Error(label || 'timeout'));
      }, ms);
      Promise.resolve(promise).then(function (v) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(v);
      }, function (e) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(e);
      });
    });
  }

  function stampOf(row) {
    var v = (row && (row.updated_at || row.created_at)) || null;
    if (!v) return null;
    var t = (v && typeof v.toMillis === 'function') ? v.toMillis() : Date.parse(String(v));
    return isNaN(t) ? null : t;
  }

  /* A restore adds and updates, but it never puts an older copy over a newer one:
     a row from last week's backup cannot undo what he typed this morning. */
  function newerOnly(table, rows) {
    /* the newest copy may be the one still waiting on the phone, not the one the
       server has yet — both are checked before an older row is allowed in */
    var local = {};
    try {
      if (OFFLINE && OFFLINE.rows) {
        OFFLINE.applyQueue(table, OFFLINE.rows(table)).forEach(function (r) { local[String(r.id)] = r; });
      }
    } catch (e) { local = {}; }
    return withTimeout(mine(table).get(), 7000, 'compare_timeout').then(function (snap) {
      var have = {};
      snap.forEach(function (doc) { have[doc.id] = doc.data() || {}; });
      Object.keys(local).forEach(function (id) {
        have[id] = Object.assign({}, have[id] || {}, local[id]);
      });
      var keep = [];
      var skipped = 0;
      rows.forEach(function (row) {
        var id = keyOf(table, row);
        var old = have[id];
        if (old) {
          var a = stampOf(row), b = stampOf(old);
          /* no time on the incoming row: it cannot be shown to be newer, so the
             copy already here stays */
          if (a === null && b !== null) { skipped++; return; }
          if (a && b && a < b) { skipped++; return; }
        }
        keep.push(row);
      });
      return { keep: keep, skipped: skipped };
    }).catch(function (err) {
      /* the server could not be asked and the phone has nothing to compare with:
         the rows still come in, but they stay on the phone and he is told so */
      if (!Object.keys(local).length) return { keep: rows.slice(), skipped: 0, unverified: true };
      var keep2 = [];
      var skipped2 = 0;
      rows.forEach(function (row) {
        var id = keyOf(table, row);
        var old = local[id];
        if (old) {
          var a = stampOf(row), b = stampOf(old);
          if (a && b && a < b) { skipped2++; return; }
        }
        keep2.push(row);
      });
      return { keep: keep2, skipped: skipped2 };
    });
  }

  /* The same rule a typed entry has to pass: a positive amount, within range.
     A negative or nonsense amount must not enter through a backup and then sit
     invisible under a total that only adds positives. */
  function amountOk(v) {
    if (v === null || v === undefined || String(v).trim() === '') return false;
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[,\s]/g, ''));
    return isFinite(n) && n > 0 && n <= 99999999;
  }
  function rowIsValid(table, row) {
    if (!row) return false;
    if (table === 'income_entries' || table === 'zakat_entries' || table === 'zakat_payments') {
      return amountOk(row.amount);
    }
    if (table === 'month_expenses' || table === 'expense_items') {
      /* an expense figure is either a real positive number or absent */
      return row.amount === null || row.amount === undefined || amountOk(row.amount);
    }
    return true;
  }

  function importRows(table, rows) {
    if (!rows || !rows.length) return Promise.resolve({ written: 0, failed: 0, total: 0, failedRows: [] });
    if (TABLES.indexOf(table) === -1) return Promise.reject(new Error('unknown table ' + table));
    var valid = [];
    var invalid = 0;
    rows.forEach(function (row) { if (rowIsValid(table, row)) valid.push(row); else invalid++; });
    /* navigator.onLine is not a decision-maker here: the attempt is. A restore
       that believes it is offline and refuses his whole history is worse than a
       restore that tries and then keeps the rows on the phone. */
    return newerOnly(table, valid).then(function (pick) {
      if (pick.unverified) return queueImport(table, pick.keep, rows.length, pick.skipped, invalid, null);
      return writeImport(table, pick.keep, rows.length, pick.skipped, invalid).then(function (res) {
        if ((res.error || res.failed) && res.failedRows && res.failedRows.length) {
          return queueImport(table, res.failedRows, rows.length, pick.skipped, invalid, res);
        }
        return res;
      });
    });
  }

  /* The rows land on the phone and go up when they can: nothing of his is
     refused because a request could not be made right now. */
  function queueImport(table, rows, plannedTotal, skipped, invalid, before) {
    if (!OFFLINE || !OFFLINE.write) throw new Error('restore_unverified');
    var queued = 0;
    rows.forEach(function (row) {
      try {
        var data = clean(row);
        data.user_id = uid() || 'local';
        if (!data.updated_at) data.updated_at = new Date().toISOString();
        OFFLINE.write(table, keyOf(table, row), 'set', data);
        queued++;
      } catch (e) { /* this one could not be stored: it stays in the failed count */ }
    });
    return {
      written: queued, queued: queued, phoneOnly: true,
      failed: rows.length - queued, failedRows: [], total: plannedTotal,
      skipped: skipped || 0, invalid: invalid || 0,
      serverNote: before && before.error ? describe(before.error) : null
    };
  }

  function writeImport(table, rows, plannedTotal, skipped, invalid) {
    var list = rows.slice();
    var total = plannedTotal;
    var written = 0;
    var failedRows = [];
    function chunk() {
      if (!list.length) return Promise.resolve({ written: written, failed: failedRows.length, total: total, failedRows: failedRows.slice(), skipped: skipped || 0, invalid: invalid || 0 });
      var batch = db.batch();
      var part = list.splice(0, 400);
      var owner = uid();
      part.forEach(function (row) {
        var id = keyOf(table, row);
        var data = clean(row);
        data.user_id = owner;
        batch.set(mine(table).doc(id), data, { merge: true });
      });
      return withTimeout(batch.commit(), 9000, 'write_timeout').then(function () {
        written += part.length;
        return chunk();
      }).catch(function (err) {
        failedRows = failedRows.concat(part, list);
        list = [];
        return { written: written, failed: failedRows.length, total: total, failedRows: failedRows.slice(), skipped: skipped || 0, invalid: invalid || 0, error: err };
      });
    }
    return chunk();
  }

  /* ---------------- error text ---------------- */

  /* Only a genuinely absent collection counts as "this feature was never set up".
     A permission failure is an authorization problem and must be shown, not
     swallowed as if the table did not exist. */
  function isMissing(err) {
    var code = String((err && err.code) || '');
    return code.indexOf('not-found') !== -1;
  }

  function describe(err) {
    var msg = String((err && (err.message || err.code)) || err || '');
    var code = String((err && err.code) || '');
    if (!navigator.onLine) return 'مفيش اتصال بالإنترنت. اتأكد من الشبكة وجرّب تاني.';
    if (code === 'permission-denied') return 'مش مسموح بالوصول للبيانات دي بحسابك الحالي. سجّل الخروج وادخل تاني، ولو فضلت المشكلة قوللي.';
    if (/not_durable/.test(msg)) return 'مقدرتش أحفظ على الموبايل — يمكن المساحة مليانة. الحاجة اللي كتبتها لسه على الشاشة، جرّب تحفظ تاني بعد ما تفضى شوية مساحة.';
    if (/import_needs_connection/.test(msg)) return 'الاسترجاع محتاج نت. مش هينفع أرجّع نسخة من غير اتصال وأنا مش مضمون إنها تتسجل بأمان.';
    if (/restore_unverified/.test(msg)) return 'مقدرتش أتأكد إن النسخة دي مش هتمسح حاجة أحدث عندك. وصّل النت وجرّب تاني.';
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
    syncFromServer: syncFromServer,
    syncState: syncState,
    onSync: onSync,
    rawError: rawError
  };

  /* app.js waits for this before it boots, so the SDK is in place first. */
  root.DBReady = loadSdk();
})(typeof window !== 'undefined' ? window : globalThis);
