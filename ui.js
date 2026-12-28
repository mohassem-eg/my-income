/* My Income — small UI helpers shared by the views. */
(function (root) {
  'use strict';

  var C = root.Core;

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmt(n) { return C.formatEGP(n); }

  function money(n) {
    return '<span class="amount">' + esc(fmt(n)) + '</span><span class="currency">ج.م</span>';
  }

  function toast(msg, kind) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.hidden = true; }, kind === 'bad' ? 4200 : 2400);
  }

  /* ---------- bottom sheet ---------- */
  function openSheet(title, html) {
    var wrap = document.getElementById('sheetWrap');
    document.getElementById('sheetTitle').textContent = title || '';
    document.getElementById('sheetBody').innerHTML = html || '';
    wrap.hidden = false;
    document.body.style.overflow = 'hidden';
    return wrap;
  }

  function closeSheet() {
    var wrap = document.getElementById('sheetWrap');
    if (!wrap) return;
    wrap.hidden = true;
    document.getElementById('sheetBody').innerHTML = '';
    document.body.style.overflow = '';
  }

  function sheetOpen() {
    var wrap = document.getElementById('sheetWrap');
    return wrap && !wrap.hidden;
  }

  /* ---------- count-up for the headline numbers ---------- */
  function countUp(el, to, opts) {
    if (!el) return;
    var reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var target = Number(to) || 0;
    if (reduce || !root.requestAnimationFrame || Math.abs(target) < 1) {
      el.textContent = fmt(target);
      return;
    }
    var start = performance.now(), dur = (opts && opts.duration) || 720;
    var from = 0;
    function step(now) {
      var p = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(from + (target - from) * eased);
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = fmt(target);
    }
    requestAnimationFrame(step);
  }

  function runCountUps(scope) {
    (scope || document).querySelectorAll('[data-countup]').forEach(function (el) {
      var v = Number(el.getAttribute('data-countup'));
      countUp(el, v);
    });
  }

  /* ---------- misc ---------- */
  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms || 260);
    };
  }

  /* Every file this app writes for him goes through here, so he chooses where it
     lands instead of it always dropping into Downloads:
       1. the browser's own save dialog, when it has one (showSaveFilePicker) —
          he picks the folder and the name;
       2. otherwise the phone's share sheet, where he picks Drive, Files or
          anywhere else (Chrome on Android has no save dialog);
       3. and only if neither exists, the plain download, as before.
     Answers { ok, how, name } so the caller can say what happened. */
  function saveFile(filename, blob, mime, opts) {
    opts = opts || {};
    var type = mime || (blob && blob.type) || 'application/octet-stream';
    var plain = String(type).split(';')[0];
    var ext = '.' + (String(filename).split('.').pop() || 'dat');
    function shareOrDownload() {
      if (!opts.noShare && navigator.canShare && window.File) {
        var file = new File([blob], filename, { type: plain });
        if (navigator.canShare({ files: [file] })) {
          return navigator.share({ files: [file], title: filename }).then(function () {
            return { ok: true, how: 'share', name: filename };
          }).catch(function (err) {
            if (err && err.name === 'AbortError') return { ok: false, how: 'cancel', name: filename };
            return plainDownload();
          });
        }
      }
      return Promise.resolve(plainDownload());
    }
    function plainDownload() {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1200);
      return { ok: true, how: 'download', name: filename };
    }
    if (!opts.noPicker && typeof window.showSaveFilePicker === 'function') {
      var accept = {};
      accept[plain] = [ext];
      var types = [{ description: opts.label || filename, accept: accept }];
      return window.showSaveFilePicker({ suggestedName: filename, types: types }).then(function (handle) {
        return handle.createWritable().then(function (w) {
          return w.write(blob).then(function () { return w.close(); });
        }).then(function () {
          return { ok: true, how: 'picker', name: handle.name || filename };
        });
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return { ok: false, how: 'cancel', name: filename };
        return shareOrDownload();
      });
    }
    return shareOrDownload();
  }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: (mime || 'text/csv') + ';charset=utf-8' });
    return saveFile(filename, blob, mime || 'text/csv', { label: filename });
  }

  function ago(iso) {
    if (!iso) return '';
    var diff = Math.max(0, Date.now() - new Date(iso).getTime());
    var min = Math.floor(diff / 60000);
    if (min < 1) return 'الآن';
    if (min < 60) return 'من ' + min + ' دقيقة';
    var hr = Math.floor(min / 60);
    if (hr < 24) return 'من ' + hr + ' ساعة';
    var d = Math.floor(hr / 24);
    if (d < 30) return 'من ' + d + ' يوم';
    return 'من ' + Math.floor(d / 30) + ' شهر';
  }

  function clock(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' — ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function deltaBadge(change) {
    if (!change || !change.hasBoth) return '<span class="delta flat">لا مقارنة</span>';
    var up = change.delta > 0, same = change.delta === 0;
    var cls = same ? 'flat' : (up ? 'up' : 'down');
    var arrow = same ? '=' : (up ? '▲' : '▼');
    var txt = same ? 'زي الشهر اللي فات'
      : (up ? '+' : '−') + fmt(Math.abs(change.delta)) + ' ج.م';
    var pct = '';
    if (change.pct != null && !same) {
      pct = ' <bdi dir="ltr">' + (change.pct > 0 ? '+' : '−') + fmt(Math.abs(change.pct)) + '%</bdi>';
    }
    return '<span class="delta ' + cls + '">' + arrow + ' ' + txt + pct + '</span>';
  }

  root.UI = {
    esc: esc, fmt: fmt, money: money, toast: toast, saveFile: saveFile,
    openSheet: openSheet, closeSheet: closeSheet, sheetOpen: sheetOpen,
    countUp: countUp, runCountUps: runCountUps,
    debounce: debounce, download: download, ago: ago, clock: clock, deltaBadge: deltaBadge
  };
})(typeof window !== 'undefined' ? window : globalThis);
