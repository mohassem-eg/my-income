-- ============================================================
-- My Income — إصلاح إضافة سجل دخل
-- المشكلة: التحقق من ملكية المصدر بيشتغل قبل ما user_id يتثبت،
-- فبيرفض المصدر بتاع نفس الحساب.
-- الحل: التحقق يقارن مع الجلسة نفسها.
-- دالة واحدة بس. مفيش تغيير في الجداول ولا في البيانات.
-- 1) الصق كله في SQL Editor (اتأكد إن المشروع اسمه My income)
-- 2) دوس Run
-- 3) لازم تشوف جدول صغير فيه عمود "تم" وقيمته true
--    لو شفت false أو ظهر خطأ، يبقى الكود ده ما اشتغلش في المشروع الصح
-- ============================================================

create or replace function public.mi_check_source_owner() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from public.income_sources s
                  where s.id = new.source_id
                    and s.user_id = coalesce(auth.uid(), new.user_id)) then
    raise exception 'source does not belong to this account' using errcode = '42501';
  end if;
  return new;
end; $$;

-- تأكيد إن الإصلاح بقى شغال فعلاً
select position('coalesce(auth.uid()' in pg_get_functiondef('public.mi_check_source_owner'::regproc)) > 0 as "تم";
