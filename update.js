/* My Income — updates from the same public feed everyone uses.
   No files in anyone's Drive: the app reads feed.json from the site, finds the
   entry that matches its own variant (personal or public) and, if that entry is
   a higher build, downloads that APK and hands it to Android's installer. The
   personal app never takes the public build, and the public app never takes the
   personal one. */
(function (root) {
  'use strict';

  var state = { busy: false, last: null, checkedAt: 0 };

  function cfg() { return root.MY_INCOME_CONFIG || {}; }
  function myVariant() { return String(cfg().BUILD_VARIANT || 'personal'); }
  function myCode() { return +(cfg().BUILD_NUMBER || 0); }
  function feedUrl() { return String(cfg().UPDATE_FEED || 'feed.json'); }

  function fetchJson(url) {
    return fetch(url + (url.indexOf('?') === -1 ? '?' : '&') + 't=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('feed_' + r.status); return r.json(); });
  }

  /* One rule set, in one place: same variant, higher build, a file to fetch. */
  function decide(feed) {
    if (!feed || !feed.variants) return { action: 'none', why: 'no_feed' };
    var mine = feed.variants[myVariant()];
    if (!mine) return { action: 'none', why: 'no_entry' };
    if (String(mine.variant || myVariant()) !== myVariant()) return { action: 'refuse', why: 'variant' };
    if (!(+mine.versionCode > myCode())) return { action: 'none', why: 'current' };
    if (!mine.file) return { action: 'none', why: 'no_file' };
    return { action: 'offer', entry: mine };
  }

  function check(opts) {
    opts = opts || {};
    if (state.busy) return Promise.resolve(state.last);
    state.busy = true;
    return fetchJson(feedUrl()).then(function (feed) {
      state.last = decide(feed);
      state.checkedAt = Date.now();
      return state.last;
    }).catch(function (err) {
      state.last = { action: 'none', why: 'error', detail: String(err && err.message || err) };
      return state.last;
    }).then(function (r) { state.busy = false; return r; });
  }

  function download(entry) {
    return fetch(entry.file, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('apk_' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      var bytes = new Uint8Array(buf), s = '';
      for (var i = 0; i < bytes.length; i += 0x8000) {
        s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return root.btoa(s);
    });
  }

  root.Update = { check: check, download: download, decide: decide,
    status: function () { return { checkedAt: state.checkedAt, last: state.last }; },
    variant: myVariant, build: myCode };
})(typeof window !== 'undefined' ? window : this);
