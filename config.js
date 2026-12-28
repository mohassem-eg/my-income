/* My Income — connection settings.
   Only public values belong here: the project URL and the publishable (anon) key.
   Never put a service-role key or a password in this file — every browser reads it. */
window.MY_INCOME_CONFIG = {
  /* Which backend the app talks to: 'supabase' or 'firebase'.
     One word here switches the whole data layer, and one word switches it back.
     While it says supabase, db-fb.js does nothing at all. */
  BACKEND: 'supabase',
  SUPABASE_URL: 'https://wrvtagvxbsibrgixycxo.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_8Pb-i0hRNwu-xlLYJz-W8Q_weKheDLN',
  /* Google sign-in for the Drive backup. A client id is public — it ships in
     every browser that opens the app. No secret is needed or stored here. */
  GOOGLE_CLIENT_ID: '1085321474398-ro5be8p5uniluetgop7ounm6pebojebh.apps.googleusercontent.com',
  DRIVE_SCOPE: 'https://www.googleapis.com/auth/drive.file'
};
