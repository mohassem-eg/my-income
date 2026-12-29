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
  FIREBASE_GOOGLE_WEB_CLIENT_ID: '1085321474398-ro5be8p5uniluetgop7ounm6pebojebh.apps.googleusercontent.com',
  GOOGLE_CLIENT_ID: '1085321474398-ro5be8p5uniluetgop7ounm6pebojebh.apps.googleusercontent.com',
  /* Google sign-in for the account inside the Android app: an Android OAuth
     client, package com.myidea.income. Public, like everything else here. */
  ANDROID_GOOGLE_CLIENT_ID: '1085321474398-8rat0ui7k39ea3u3gptje0d90qqjjvt3.apps.googleusercontent.com',
  DRIVE_SCOPE: 'https://www.googleapis.com/auth/drive.file'
};
