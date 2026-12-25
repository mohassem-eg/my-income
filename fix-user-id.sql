-- ============================================================
-- My Income — إصلاح تسجيل حساب جديد
-- المشكلة: أول ما بتعمل حساب، السيرفر بينشئ المصادر الستة قبل ما يكون فيه
-- جلسة دخول، فكان user_id بيتحول لـ NULL ويفشل التسجيل.
-- الحل: بناخد user_id من الجلسة بس لو فيه جلسة فعلاً.
-- الملف ده بيستبدل دالة واحدة بس. مفيش أي تغيير في الجداول ولا في البيانات.
-- الصق كله في SQL Editor ودوس Run.
-- ============================================================

create or replace function public.mi_force_user_id() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    -- A signed-in client always gets its own id, whatever it sent.
    -- With no session (the SECURITY DEFINER path that seeds a brand-new account)
    -- auth.uid() is NULL, so the id the caller supplied is kept.
    if auth.uid() is not null then
      new.user_id := auth.uid();
    end if;
  else
    new.user_id := old.user_id;
    if auth.uid() is not null and auth.uid() <> old.user_id then
      raise exception 'not your row' using errcode = '42501';
    end if;
  end if;
  return new;
end; $$;
