/* My Income — connection settings.
   Only public values belong here: the project URL and the publishable (anon) key.
   Never put a service-role key or a password in this file — every browser reads it. */
window.MY_INCOME_CONFIG = {
  /* Which backend the app talks to: 'supabase' or 'firebase'.
     One word here switches the whole data layer, and one word switches it back.
     While it says supabase, db-fb.js does nothing at all. */
  BACKEND: 'firebase',
  SUPABASE_URL: 'https://wrvtagvxbsibrgixycxo.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_8Pb-i0hRNwu-xlLYJz-W8Q_weKheDLN',
  /* Google sign-in for the Drive backup. A client id is public — it ships in
     every browser that opens the app. No secret is needed or stored here. */
  /* The shared Firebase project (assem-apps). These values are public — every
     browser that opens the app reads them, exactly like the Supabase ones.
     They are only used once BACKEND above says 'firebase'. */
  FIREBASE: {
    apiKey: 'AIzaSyBjfeqkgb7t9FXn_cgtFgCFB9Q9szwpCys',
    authDomain: 'assem-apps.firebaseapp.com',
    projectId: 'assem-apps',
    storageBucket: 'assem-apps.firebasestorage.app',
    messagingSenderId: '632577444392',
    appId: '1:632577444392:web:31d2a612de8085d157c31d'
  },
  /* The Web client id of the Firebase project (assem-apps). The in-app account
     picker asks Google for an ID token addressed to THIS client, and Firebase
     accepts it only if the client belongs to the same project as the app. */
  /* This app's own Android client in assem-apps (package com.myidea.income and
     the keystore's SHA-1). Google matches the app by package + fingerprint, so
     the picker is not given this value; it is recorded here so the app and its
     project stay paired on paper. */
  ANDROID_GOOGLE_CLIENT_ID: '632577444392-og14ardqr8esshgc6jvi3204rm7bas7m.apps.googleusercontent.com',
  FIREBASE_GOOGLE_WEB_CLIENT_ID: '632577444392-oeee0mi4at4hn4s1jqoc5i8p0aas726k.apps.googleusercontent.com',
  GOOGLE_CLIENT_ID: '632577444392-oeee0mi4at4hn4s1jqoc5i8p0aas726k.apps.googleusercontent.com',
  /* drive.file only: the backups the app makes itself. Updates come from the
     public feed below, not from anyone's Drive. */
  DRIVE_SCOPE: 'https://www.googleapis.com/auth/drive.file',
  /* where the app looks for a newer build of its own variant */
  UPDATE_FEED: 'feed.json',
  /* which build this is, so the app can tell whether Drive holds a newer one */
  BUILD_VARIANT: 'personal',
  BUILD_NUMBER: 15
};
