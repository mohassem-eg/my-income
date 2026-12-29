/* My Income — the update path for the personal build.
   He keeps the personal APK in his own Google Drive. With the Google sign-in the
   app already has, it looks for one file there, my-income-update.json, and if it
   names a newer PERSONAL build it says so in Arabic, downloads it with the same
   token and hands it to the Android installer. The public build never enters this
   path, and a personal install never takes a public one. */
(function (root) {
  'use strict';

  var MANIFEST_NAME = 'my-income-update.json';
  var state = { busy: false, last: null, checkedAt: 0 };

  function cfg() { return root.MY_INCOME_CONFIG || {}; }
  function myVariant() { return (cfg().BUILD_VARIANT || 'personal'); }
  function myCode() { return +(cfg().BUILD_NUMBER || 0); }

  function api(path, token, asJson) {
    return fetch('https://www.googleapis.com/drive/v3/' + path, {
      headers: { Authorization: 'Bearer ' + token }
    }).then(function (r) {
      if (!r.ok) throw new Error('drive_' + r.status);
      return asJson ? r.json() : r.arrayBuffer();
    });
  }

  /* One file, found by name, read as JSON. Nothing else in his Drive is touched. */
  function findManifest(token) {
    var q = encodeURIComponent("name = '" + MANIFEST_NAME + "' and trashed = false");
    return api('files?q=' + q + '&fields=files(id,name,modifiedTime)&pageSize=5', token, true)
      .then(function (r) {
        var f = (r.files || [])[0];
        if (!f) return null;
        return api('files/' + f.id + '?alt=media', token, true);
      });
  }

  /* The rules, in one place: only a personal manifest, only a higher build number. */
  function decide(manifest) {
    if (!manifest) return { action: 'none', why: 'no_manifest' };
    if (String(manifest.variant || '') !== myVariant()) {
      return { action: 'refuse', why: 'variant', got: String(manifest.variant || '') };
    }
    if (myVariant() !== 'personal') return { action: 'refuse', why: 'not_personal_install' };
    var code = +manifest.versionCode || 0;
    if (!(code > myCode())) return { action: 'none', why: 'current' };
    if (!manifest.apkFileId) return { action: 'none', why: 'no_apk' };
    return { action: 'offer', manifest: manifest };
  }

  function check(opts) {
    opts = opts || {};
    if (state.busy) return Promise.resolve(state.last);
    if (!root.Drive || !root.Drive.token) return Promise.resolve(null);
    state.busy = true;
    return root.Drive.token(opts.interactive).then(function (t) {
      return findManifest(t).then(function (m) {
        state.last = decide(m);
        state.checkedAt = Date.now();
        return state.last;
      });
    }).catch(function (err) {
      state.last = { action: 'none', why: 'error', detail: String(err && err.message || err) };
      return state.last;
    }).then(function (r) {
      state.busy = false;
      return r;
    });
  }

  function download(manifest) {
    if (!root.Drive || !root.Drive.token) return Promise.reject(new Error('no_drive'));
    return root.Drive.token(false).then(function (t) {
      return api('files/' + manifest.apkFileId + '?alt=media', t, false);
    }).then(function (buf) {
      var bytes = new Uint8Array(buf);
      var s = '';
      for (var i = 0; i < bytes.length; i += 0x8000) {
        s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return root.btoa(s);
    });
  }

  function status() { return { checkedAt: state.checkedAt, last: state.last }; }

  root.Update = { check: check, download: download, decide: decide, status: status,
    variant: myVariant, build: myCode, manifestName: MANIFEST_NAME };
})(typeof window !== 'undefined' ? window : this);
