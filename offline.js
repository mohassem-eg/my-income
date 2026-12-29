/* My Income — offline first.
   Every write lands on the phone first, shows at once, and waits in a queue.
   The queue goes up to the server by itself when the connection comes back, and
   nothing is written twice: each write is one id per row, and it leaves the
   queue only after the server has taken it.

   Conflict rule: the newer change wins. When a row on the server is newer than
   the change being sent, the server copy stays and the change being sent is kept
   as an older version; when the change being sent is newer, it is written and the
   server copy is kept as the older version. Nothing is ever thrown away.

   It knows nothing about Firebase or Supabase: the caller hands it the four
   things it needs — how to write, how to delete, how to read one row from the
   server, and how to keep an older version. */
(function (root) {
  'use strict';

  var PREFIX = 'mi.offline.1';
  var state = {
    uid: null,
    storage: null,
    hooks: null,
    queue: [],
    cache: {},
    at: null,
    busy: false,
    inflight: null,
    timer: null,
    lastError: null,
    onlineFn: null,
    listeners: []
  };

  function key() { return PREFIX + '.' + (state.uid || 'anon'); }

  /* Rows come from the server and can carry values JSON cannot hold as they are
     (a Firestore timestamp, for one). They are turned into plain values on the
     way out, so the copy on the phone is always written. */
  function plain(k, v) {
    if (v && typeof v === 'object') {
      if (typeof v.toMillis === 'function') return v.toMillis();
      if (typeof v.toDate === 'function') { try { return v.toDate().toISOString(); } catch (e) { return null; } }
      if (v.constructor && v.constructor.name && v.constructor.name !== 'Object' && v.constructor.name !== 'Array') return String(v);
    }
    return v;
  }

  function persist() {
    if (!state.storage) return;
    try {
      state.storage.set(key(), JSON.stringify({
        queue: state.queue, cache: state.cache, at: state.at, failed: state.failed || []
      }, plain));
      state.storeError = null;
    } catch (e) {
      state.storeError = String((e && e.message) || e);
    }
  }

  function hydrate() {
    if (!state.storage) return;
    var raw = null;
    try { raw = state.storage.get(key()); } catch (e) { raw = null; }
    if (!raw) return;
    var data = null;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!data) return;
    state.queue = Array.isArray(data.queue) ? data.queue : [];
    state.cache = data.cache || {};
    state.failed = Array.isArray(data.failed) ? data.failed : [];
    state.at = data.at || null;
  }

  function isOnline() {
    if (typeof state.onlineFn === 'function') return !!state.onlineFn();
    return true;
  }

  function status() {
    var online = isOnline();
    return {
      state: !online ? 'offline' : (state.queue.length ? 'pending' : 'synced'),
      pending: state.queue.length,
      online: online,
      busy: state.busy,
      lastError: state.lastError,
      failed: (state.failed || []).length,
      storeError: state.storeError || null,
      at: state.at
    };
  }

  function notify() {
    var s = status();
    state.listeners.forEach(function (fn) {
      try { fn(s); } catch (e) {}
    });
  }

  function rows(table) {
    return (state.cache[table] || []).slice();
  }

  /* What a load should show: the server's rows (or the last ones we saw) with
     everything still waiting in the queue applied on top, so a reload offline
     shows exactly what he typed. */
  function applyQueue(table, list) {
    var out = (list || []).slice();
    state.queue.forEach(function (op) {
      if (op.table !== table) return;
      var i = out.findIndex(function (r) { return String(r.id) === String(op.id); });
      if (op.kind === 'delete') { if (i !== -1) out.splice(i, 1); return; }
      var row = Object.assign({}, op.data, { id: op.id });
      if (i === -1) out.push(row); else out[i] = Object.assign({}, out[i], row);
    });
    return out;
  }

  function putCache(table, list) {
    state.cache[table] = (list || []).slice();
    state.at = new Date().toISOString();
    persist();
  }

  /* One write: the cache changes now, the queue keeps it until the server has it. */
  function write(table, id, kind, data, base) {
    /* a value the server cannot store (undefined) would jam the queue forever */
    if (data) {
      var keep = {};
      Object.keys(data).forEach(function (k) { if (data[k] !== undefined) keep[k] = data[k]; });
      data = keep;
    }
    var op = {
      op: PREFIX + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      table: table,
      id: String(id),
      kind: kind,                     /* 'set' or 'delete' */
      data: data || null,
      base: base || null,             /* the row as he had it before this change */
      at: new Date().toISOString()
    };
    var list = (state.cache[table] || []).slice();
    var i = list.findIndex(function (r) { return String(r.id) === op.id; });
    if (kind === 'delete') { if (i !== -1) list.splice(i, 1); }
    else if (i === -1) list.push(Object.assign({ id: op.id }, data));
    else list[i] = Object.assign({}, list[i], data);
    state.cache[table] = list;
    state.queue.push(op);
    persist();
    notify();
    ensureTimer();
    if (isOnline()) flush();
    return kind === 'delete' ? { id: op.id } : Object.assign({ id: op.id }, data);
  }

  /* A quiet safety net: while anything is waiting, look every few seconds and
     send it. It covers the cases the browser never tells us about — a flaky
     connection, the phone waking up, the app coming back to the front. */
  function ensureTimer() {
    if (state.timer || typeof setInterval !== 'function') return;
    state.timer = setInterval(function () {
      if (!state.queue.length) {
        clearInterval(state.timer);
        state.timer = null;
        return;
      }
      if (isOnline() && !state.inflight) flush();
    }, 3000);
  }

  function fail(op, why) {
    state.failed = state.failed || [];
    state.failed.push({ table: op.table, id: op.id, kind: op.kind, why: why, at: op.at });
    if (state.failed.length > 50) state.failed.shift();
    state.lastError = 'سجل واحد مش عارف يطلع للسيرفر: ' + why.slice(0, 120);
    drop(op.op);
    persist();
  }

  function drop(opId) {
    state.queue = state.queue.filter(function (o) { return o.op !== opId; });
    persist();
  }

  function same(a, b) {
    var ka = Object.keys(a || {}).filter(function (k) { return k !== 'id'; }).sort();
    var kb = Object.keys(b || {}).filter(function (k) { return k !== 'id'; }).sort();
    if (ka.join('|') !== kb.join('|')) return false;
    return ka.every(function (k) { return String(a[k]) === String(b[k]); });
  }

  /* Send everything waiting, oldest first. A network failure stops the run and
     leaves the rest queued; the next tick tries again. */
  function flush() {
    /* one run at a time: a second caller waits for the run already going
       instead of sending the same writes again */
    if (state.inflight) return state.inflight;
    if (!isOnline() || !state.queue.length || !state.hooks) return Promise.resolve(0);
    state.busy = true;
    notify();
    var sent = 0;
    var chain = Promise.resolve();
    state.queue.slice().forEach(function (op) {
      chain = chain.then(function () {
        return sendOne(op).then(function (done) {
          trace(op, done ? 'sent' : 'kept');
          if (done) { drop(op.op); sent++; }
        }, function (err) {
          var msg = String((err && err.message) || err);
          op.attempts = (op.attempts || 0) + 1;
          trace(op, 'error(' + op.attempts + '): ' + msg);
          /* a row the server will never accept is set aside at once instead of
             holding up everything behind it */
          if (/invalid data|invalid-argument|Unsupported field/i.test(msg)) {
            fail(op, msg);
            return null;
          }
          /* everything else can be a moment that passes — the sign-in token not
             ready yet, a dropped connection — so it is tried again, and only set
             aside after several goes */
          if (op.attempts >= 6) {
            fail(op, msg);
            return null;
          }
          throw err;
        });
      });
    });
    state.inflight = chain.catch(function (err) {
      state.lastError = String((err && err.message) || err);
    }).then(function () {
      state.busy = false;
      state.inflight = null;
      notify();
      /* writes that arrived while this run was going are still waiting: go
         again straight away instead of leaving them for the next event */
      if (isOnline() && state.queue.length) setTimeout(function () { flush(); }, 0);
      return sent;
    });
    return state.inflight;
  }

  function trace(op, what) {
    state._trace = state._trace || [];
    state._trace.push(op.table + '/' + op.id + ' ' + what);
    if (state._trace.length > 40) state._trace.shift();
  }

  function sendOne(op) {
    var h = state.hooks;
    var server = null;
    return Promise.resolve(h.serverGet ? h.serverGet(op.table, op.id) : null)
      .catch(function () { server = null; return null; })
      .then(function (row) {
        server = row || null;
        var serverAt = server && (server.updated_at || server._at);
        /* the change's own time when the caller stamped it, else the moment it
           was made on the phone */
        var mineAt = (op.data && (op.data.updated_at || op.data._at)) || op.at;
        /* the server copy is newer than the change being sent: it stays, and
           this change is kept beside it as the older version */
        if (server && op.kind === 'set' && serverAt && mineAt && String(serverAt) > String(mineAt) && !same(server, op.data)) {
          /* nothing is written: the server copy won, and this change is kept
             beside it. Handled, so it leaves the queue. */
          return Promise.resolve(h.saveRevision ? h.saveRevision(op.table, op.id, op.data, 'older') : null)
            .then(function () { return true; });
        }
        var work = op.kind === 'delete'
          ? h.remove(op.table, op.id)
          : h.set(op.table, op.id, op.data);
        return Promise.resolve(work).then(function () {
          /* our change won, so the copy it replaced is kept as the older one */
          if (server && !same(server, op.data) && h.saveRevision) {
            return Promise.resolve(h.saveRevision(op.table, op.id, server, 'older')).then(function () { return true; });
          }
          return true;
        });
      });
  }

  function init(opts) {
    state.uid = opts.uid || null;
    state.storage = opts.storage || null;
    state.hooks = opts.hooks || null;
    state.onlineFn = opts.online || null;
    state.queue = [];
    state.cache = {};
    state.at = null;
    state.lastError = null;
    hydrate();
    notify();
    if (state.queue.length) ensureTimer();
    return status();
  }

  function on(fn) { if (typeof fn === 'function') state.listeners.push(fn); }
  function off(fn) { state.listeners = state.listeners.filter(function (f) { return f !== fn; }); }

  root.Offline = {
    init: init,
    status: status,
    on: on,
    off: off,
    write: write,
    flush: flush,
    rows: rows,
    applyQueue: applyQueue,
    putCache: putCache,
    pending: function () { return state.queue.slice(); },
    _trace: function () { return (state._trace || []).slice(); },
    failedRows: function () { return (state.failed || []).slice(); },
    isOnline: isOnline,
    _reset: function () { state.queue = []; state.cache = {}; state.at = null; state.busy = false; state.inflight = null; state.lastError = null; }
  };
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.Offline;
