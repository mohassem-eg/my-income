/* My Income — data layer.
   Talks to Supabase with the public (publishable / anon) key only.
   Every row is filtered by Row Level Security on the server; the client never
   holds an admin key and never decides who may read what. */
(function (root) {
  'use strict';

  var client = null;
  var cfg = { url: '', key: '' };
  var listeners = [];

  function hasConfig() {
    return !!(cfg.url && cfg.key &&
      cfg.url.indexOf('http') === 0 &&
      cfg.key.length > 20);
  }

  function configure(url, key) {
    cfg.url = String(url || '').trim().replace(/\/+$/, '');
    cfg.key = String(key || '').trim();
    if (!hasConfig()) return false;
    if (client) return true;
    if (!root.supabase || !root.supabase.createClient) return false;
    client = root.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    client.auth.onAuthStateChange(function (event, session) {
      listeners.forEach(function (fn) { try { fn(event, session); } catch (e) {} });
    });
    return true;
  }

  function onChange(fn) { if (typeof fn === 'function') listeners.push(fn); }

  /* null means "there is no session"; a rejection means "the session could not be
     checked". Turning a network blip into null would sign a signed-in person out
     on screen, so the two are kept apart. */
  function getUser() {
    if (!client) return Promise.resolve(null);
    return client.auth.getSession().then(function (s) {
      var session = (s && s.data && s.data.session) || null;
      if (!session) return null;
      return client.auth.getUser().then(function (r) {
        if (r && r.data && r.data.user) return r.data.user;
        if (r && r.error) throw r.error;
        return null;
      });
    });
  }

  function signIn(email, password) {
    return client.auth.signInWithPassword({ email: email, password: password })
      .then(function (r) {
        if (r.error) throw r.error;
        return r.data.user;
      });
  }

  function signUp(email, password) {
    return client.auth.signUp({ email: email, password: password })
      .then(function (r) {
        if (r.error) throw r.error;
        /* With "Confirm email" on, Supabase returns a user but no session. */
        var needsConfirm = !r.data.session;
        return { user: r.data.user, needsConfirm: needsConfirm };
      });
  }

  function signOut() {
    if (!client) return Promise.resolve(true);
    return client.auth.signOut().then(function (r) {
      if (r && r.error) throw r.error;
      return true;
    });
  }

  function resetPassword(email, redirectTo) {
    return client.auth.resetPasswordForEmail(email, { redirectTo: redirectTo })
      .then(function (r) { if (r.error) throw r.error; return true; });
  }

  /* ---------------- data ---------------- */

  function unwrap(promise) {
    return promise.then(function (r) {
      if (r.error) throw r.error;
      return r.data;
    });
  }

  /* The expenses table is optional: an install that predates it must still load. */
  function loadExpenses() {
    return client.from('month_expenses').select('*').then(function (r) {
      if (r.error) {
        var m = String(r.error.message || '');
        if (r.error.code === 'PGRST205' || m.indexOf('Could not find the table') !== -1 ||
          m.indexOf('schema cache') !== -1) return [];
        throw r.error;
      }
      return r.data || [];
    });
  }

  /* Zakat lives in its own two tables. Until the SQL has been run they are missing,
     and that must never break the rest of the app. */
  function missingTable(err) {
    var m = String((err && err.message) || '');
    return (err && (err.code === 'PGRST205' || err.code === '42P01')) ||
      m.indexOf('Could not find the table') !== -1 || m.indexOf('schema cache') !== -1;
  }

  function loadZakat() {
    return Promise.all([
      client.from('zakat_years').select('*'),
      client.from('zakat_payments').select('*'),
      client.from('zakat_entries').select('*')
    ]).then(function (r) {
      var bad = r.slice(0, 2).filter(function (x) { return x.error; })[0];
      if (bad) {
        if (missingTable(bad.error)) return { ready: false, years: [], payments: [], entries: [], entriesReady: false };
        throw bad.error;
      }
      var e = r[2];
      var entriesReady = true;
      if (e.error) {
        if (!missingTable(e.error)) throw e.error;
        entriesReady = false;
      }
      return { ready: true, years: r[0].data || [], payments: r[1].data || [],
        entries: e.error ? [] : (e.data || []), entriesReady: entriesReady };
    });
  }

  /* These two tables have no triggers: the client sets user_id and RLS checks it. */
  function loadExpenseItems() {
    return client.from('expense_items').select('*').then(function (r) {
      if (r.error) {
        if (missingTable(r.error)) return { ready: false, items: [] };
        throw r.error;
      }
      return { ready: true, items: r.data || [] };
    });
  }

  /* These two write and then the caller re-reads the table. They never ask the
     write itself to hand a row back: an upsert can land while the returned
     representation comes back empty, and treating that as a failure left a
     pinned line and its slot both holding the amount. */
  function saveExpenseItem(userId, year, month, slot, label, amount, pinned) {
    var row = { user_id: userId, year: year, month: month, slot: slot, label: label || '',
      amount: amount || 0, pinned: !!pinned };
    return client.from('expense_items')
      .upsert(row, { onConflict: 'user_id,year,month,slot' })
      .then(function (r) { if (r.error) throw r.error; return row; });
  }

  /* label is `not null`, so an emptied label has to stay '' and not become null */
  function cleanKeepEmpty(row) {
    var out = {};
    Object.keys(row || {}).forEach(function (k) {
      var v = row[k];
      out[k] = typeof v === 'string' ? v.trim() : v;
    });
    return out;
  }

  function updateExpenseItem(userId, year, month, slot, patch) {
    return client.from('expense_items').update(cleanKeepEmpty(patch))
      .eq('user_id', userId).eq('year', year).eq('month', month).eq('slot', slot)
      .then(function (r) { if (r.error) throw r.error; return true; });
  }

  /* zakat_entries: any number of payment lines per month, primary key (user_id, id).
     Same as the expense writes: write, then let the caller re-read. */
  function newId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (ch) {
      var r = Math.random() * 16 | 0, v = ch === 'x' ? r : ((r & 0x3) | 0x8);
      return v.toString(16);
    });
  }

  function saveZakatEntry(userId, id, year, month, payee, amount, what) {
    var row = { user_id: userId, id: id || newId(), year: year, month: month,
      payee: payee || '', amount: amount || 0, what: what || '' };
    return client.from('zakat_entries')
      .upsert(row, { onConflict: 'user_id,id' })
      .then(function (r) { if (r.error) throw r.error; return row; });
  }

  function updateZakatEntry(userId, id, patch) {
    return client.from('zakat_entries').update(cleanKeepEmpty(patch))
      .eq('user_id', userId).eq('id', id)
      .then(function (r) {
        if (r.error) {
          /* the «عبارة عن إيه» column may not exist yet: save the rest rather than
             losing what he typed */
          if (patch && patch.what !== undefined && /what/i.test(String(r.error.message || ''))) {
            var without = {};
            Object.keys(patch).forEach(function (k) { if (k !== 'what') without[k] = patch[k]; });
            return client.from('zakat_entries').update(cleanKeepEmpty(without))
              .eq('user_id', userId).eq('id', id)
              .then(function (r2) { if (r2.error) throw r2.error; return true; });
          }
          throw r.error;
        }
        return true;
      });
  }

  function deleteZakatEntry(userId, id) {
    return client.from('zakat_entries').delete()
      .eq('user_id', userId).eq('id', id)
      .then(function (r) { if (r.error) throw r.error; return true; });
  }

  /* notes: pasted text, kept exactly as it was pasted */
  function loadNotes() {
    return client.from('notes').select('*').order('updated_at', { ascending: false }).then(function (r) {
      if (r.error) {
        if (missingTable(r.error)) return { ready: false, notes: [] };
        throw r.error;
      }
      return { ready: true, notes: r.data || [] };
    });
  }

  function saveNote(userId, id, title, body) {
    var row = { user_id: userId, id: id || newId(), title: title || '', body: body == null ? '' : body,
      updated_at: new Date().toISOString() };
    return client.from('notes')
      .upsert(row, { onConflict: 'user_id,id' })
      .then(function (r) { if (r.error) throw r.error; return row; });
  }

  function deleteNote(userId, id) {
    return client.from('notes').delete().eq('user_id', userId).eq('id', id)
      .then(function (r) { if (r.error) throw r.error; return true; });
  }

  /* Backup restore: every table upserts on its own key, so restoring twice does
     not duplicate anything. */
  var CONFLICT = {
    income_sources: 'user_id,id', source_details: 'user_id,id', income_entries: 'user_id,id',
    month_marks: 'user_id,id', month_expenses: 'user_id,year,month', zakat_years: 'user_id,year',
    zakat_payments: 'user_id,year,month', zakat_entries: 'user_id,id', expense_items: 'user_id,id',
    notes: 'user_id,id'
  };

  function importRows(table, rows) {
    if (!rows || !rows.length) return Promise.resolve({ written: 0, failed: 0, total: 0, failedRows: [] });
    var onConflict = CONFLICT[table];
    if (!onConflict) return Promise.reject(new Error('unknown table ' + table));
    return client.from(table).upsert(rows, { onConflict: onConflict })
      .then(function (r) {
        if (r.error) return { written: 0, failed: rows.length, total: rows.length, failedRows: rows.slice(), error: r.error };
        return { written: rows.length, failed: 0, total: rows.length, failedRows: [] };
      });
  }

  function saveZakatYear(userId, year, base, rate, carryOverride) {
    var row = { user_id: userId, year: year, base: base, rate: rate };
    if (carryOverride !== undefined) row.carry_override = carryOverride;
    return client.from('zakat_years')
      .upsert(row, { onConflict: 'user_id,year' })
      .then(function (r) {
        if (r.error) {
          /* the column may not exist yet: save the rest rather than losing it */
          if (carryOverride !== undefined && /carry_override/i.test(String(r.error.message || ''))) {
            delete row.carry_override;
            return client.from('zakat_years').upsert(row, { onConflict: 'user_id,year' })
              .then(function (r2) { if (r2.error) throw r2.error; return row; });
          }
          throw r.error;
        }
        return row;
      });
  }

  function saveZakatPayment(userId, year, month, payee, amount) {
    return unwrap(client.from('zakat_payments')
      .upsert({ user_id: userId, year: year, month: month, payee: payee || '', amount: amount },
        { onConflict: 'user_id,year,month' })
      .select().single());
  }

  /* Every entry, a page at a time. A single capped query would silently drop the
     oldest rows and every total built on them, so the read keeps going until a
     short page says there is nothing left. The order carries id as a tie-break so
     two rows on the same date cannot swap places between pages. */
  var ENTRY_PAGE = 1000;
  function loadAllEntries(from, out) {
    var start = from || 0;
    var acc = out || [];
    return unwrap(client.from('income_entries').select('*')
      .order('entry_date', { ascending: false })
      .order('id', { ascending: false })
      .range(start, start + ENTRY_PAGE - 1)).then(function (rows) {
      var page = rows || [];
      var all = acc.concat(page);
      if (page.length < ENTRY_PAGE) return all;
      return loadAllEntries(start + ENTRY_PAGE, all);
    });
  }

  function load() {
    var started = Date.now();
    return Promise.all([
      unwrap(client.from('income_sources').select('*').order('sort_order', { ascending: true })),
      unwrap(client.from('source_details').select('*').order('sort_order', { ascending: true })),
      loadAllEntries(0, []),
      unwrap(client.from('month_marks').select('*')),
      loadExpenses()
    ]).then(function (r) {
      return {
        sources: r[0] || [],
        details: r[1] || [],
        entries: r[2] || [],
        marks: r[3] || [],
        expenses: r[4] || [],
        loadedAt: new Date().toISOString(),
        ms: Date.now() - started
      };
    });
  }

  function addEntry(row) {
    return unwrap(client.from('income_entries').insert(clean(row)).select().single());
  }

  function updateEntry(id, patch) {
    return unwrap(client.from('income_entries').update(clean(patch)).eq('id', id).select().single());
  }

  function deleteEntry(id) {
    return unwrap(client.from('income_entries').delete().eq('id', id).select());
  }

  function addSource(row) {
    return unwrap(client.from('income_sources').insert(clean(row)).select().single());
  }

  function updateSource(id, patch) {
    return unwrap(client.from('income_sources').update(clean(patch)).eq('id', id).select().single());
  }

  function deleteSource(id) {
    return unwrap(client.from('income_sources').delete().eq('id', id).select());
  }

  function addDetail(row) {
    return unwrap(client.from('source_details').insert(clean(row)).select().single());
  }

  function deleteDetail(id) {
    return unwrap(client.from('source_details').delete().eq('id', id).select());
  }

  function saveExpense(year, month, amount, note) {
    return unwrap(client.from('month_expenses')
      .upsert({ year: year, month: month, amount: amount, note: note || '' },
        { onConflict: 'user_id,year,month' })
      .select().single());
  }

  function deleteExpense(year, month) {
    return unwrap(client.from('month_expenses').delete().eq('year', year).eq('month', month).select());
  }

  function saveMark(year, month, symbols, note) {
    return unwrap(client.from('month_marks')
      .upsert({ year: year, month: month, symbols: symbols || [], note: note || '' },
        { onConflict: 'user_id,year,month' })
      .select().single());
  }

  function deleteMark(year, month) {
    return unwrap(client.from('month_marks').delete().eq('year', year).eq('month', month).select());
  }

  /* Blank strings become null so the database stays clean; amounts stay numeric. */
  function clean(row) {
    var out = {};
    Object.keys(row || {}).forEach(function (k) {
      var v = row[k];
      if (typeof v === 'string') { v = v.trim(); if (v === '') { out[k] = null; return; } }
      out[k] = v;
    });
    return out;
  }

  /* ---------------- error text ---------------- */

  function describe(err) {
    var msg = String((err && (err.message || err.error_description || err.msg)) || err || '');
    var code = String((err && (err.code || err.status)) || '');
    var low = msg.toLowerCase();
    if (!navigator.onLine) return 'مفيش اتصال بالإنترنت. اتأكد من الشبكة وجرّب تاني.';
    if (low.indexOf('invalid login credentials') !== -1) return 'الإيميل أو الباسورد مش صح.';
    if (low.indexOf('email not confirmed') !== -1) return 'الحساب محتاج تأكيد الإيميل الأول.';
    if (low.indexOf('user already registered') !== -1 || low.indexOf('already been registered') !== -1) {
      return 'فيه حساب بالإيميل ده بالفعل — دوس «دخول» بدل «إنشاء حساب».';
    }
    if (low.indexOf('password should be at least') !== -1) return 'الباسورد قصير — لازم 6 حروف أو أرقام على الأقل.';
    if (low.indexOf('unable to validate email') !== -1 || low.indexOf('invalid email') !== -1) {
      return 'الإيميل مش مكتوب صح.';
    }
    if (low.indexOf('rate limit') !== -1 || low.indexOf('too many') !== -1 || code === '429') {
      return 'محاولات كتير في وقت قصير. استنى شوية وجرّب تاني.';
    }
    if (low.indexOf('row-level security') !== -1) {
      return 'السيرفر رفض العملية: مش من حق الحساب ده يكتب الصف ده.';
    }
    if (low.indexOf('source does not belong') !== -1) {
      return 'المصدر ده مش تابع لحسابك. اختار مصدر من عندك.';
    }
    if (low.indexOf('duplicate key') !== -1) return 'الاسم ده موجود بالفعل.';
    /* PostgREST says «schema cache» for a missing column too, which used to be
       reported as «the tables are not created» — wrong and confusing. Name the
       column instead, so the fix is obvious. */
    var missCol = /could not find the '([a-z0-9_]+)' column of '([a-z0-9_]+)'/i.exec(String((err && err.message) || ''));
    if (missCol) {
      return 'فيه خانة لسه مش متعملة في قاعدة البيانات: ' + missCol[1] + ' في جدول ' + missCol[2] +
        '. محتاج تشغّل آخر بلوك SQL وصلك مني مرة واحدة.';
    }
    if (low.indexOf('could not find the table') !== -1 || low.indexOf('pgrst205') !== -1 ||
      low.indexOf('schema cache') !== -1) {
      return 'جداول التطبيق لسه مش متعملة في Supabase. محتاج تشغّل ملف schema.sql مرة واحدة من SQL Editor.';
    }
    if (low.indexOf('permission denied') !== -1 || code === '401' || code === '403') {
      return 'السيرفر رفض الوصول. لو أول مرة، اتأكد إن ملف schema.sql اتشغّل على المشروع الصح.';
    }
    if (low.indexOf('invalid api key') !== -1 || low.indexOf('no api key') !== -1) {
      return 'مفتاح المشروع مش مقبول. راجع config.js.';
    }
    if (low.indexOf('failed to fetch') !== -1 || low.indexOf('networkerror') !== -1 ||
      low.indexOf('load failed') !== -1) {
      return 'مش قادر أوصل للسيرفر. اتأكد من الإنترنت وجرّب تاني.';
    }
    if (low.indexOf('jwt') !== -1) return 'الجلسة انتهت. سجّل الدخول تاني.';
    return msg || 'حصل خطأ غير متوقع. جرّب تاني.';
  }

  /* The exact words the server sent, for the screen. describe() turns them into
     something he can act on; this keeps the original so a failure can be read and
     quoted instead of guessed at. */
  function rawError(err) {
    if (!err) return '';
    var bits = [];
    var code = err.code || err.status || err.statusCode;
    if (code) bits.push('code=' + code);
    if (err.message) bits.push('message=' + err.message);
    if (err.error_description) bits.push('description=' + err.error_description);
    if (err.details) bits.push('details=' + err.details);
    if (err.hint) bits.push('hint=' + err.hint);
    if (!bits.length) bits.push(String(err));
    return bits.join(' | ').slice(0, 400);
  }

  root.DB = {
    configure: configure,
    hasConfig: hasConfig,
    onChange: onChange,
    getUser: getUser,
    signIn: signIn,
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
    rawError: rawError
  };
})(typeof window !== 'undefined' ? window : globalThis);
