-- ============================================================
-- My Income — إصلاح إضافة سجل دخل
-- المشكلة: التحقق من ملكية المصدر كان بيشتغل قبل ما user_id يتثبت،
-- فكان بيرفض المصدر بتاع نفس الحساب.
-- الحل: التحقق بقى يقارن مع الجلسة نفسها.
-- دالة واحدة بس. مفيش تغيير في الجداول ولا في البيانات.
-- الصق كله في SQL Editor ودوس Run.
-- ============================================================

create or replace function public.mi_check_source_owner() returns trigger
language plpgsql as $$
begin
  -- Triggers of the same timing fire in name order, and this one runs before
  -- mi_force_user_id, so new.user_id is not settled yet. Compare against the
  -- session when there is one, and against the supplied id only in the
  -- sessionless SECURITY DEFINER path.
  if not exists (select 1 from public.income_sources s
                  where s.id = new.source_id
                    and s.user_id = coalesce(auth.uid(), new.user_id)) then
    raise exception 'source does not belong to this account' using errcode = '42501';
  end if;
  return new;
end; $$;
