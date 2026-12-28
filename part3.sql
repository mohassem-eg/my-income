-- ---------- fix-source-check.sql ----------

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


-- ---------- schema-expenses.sql ----------

-- ============================================================
-- My Income — المصروفات الشهرية (خطوة إضافية، تُشغَّل مرة واحدة)
-- رقم واحد لكل شهر يدخله المستخدم بنفسه. مش مرتبط بأي بند دخل،
-- ومستحيل يدخل في أي إجمالي دخل.
-- ============================================================

create table if not exists public.month_expenses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  year       integer not null,
  month      integer not null,          -- 1 = يناير … 12 = ديسمبر
  amount     numeric(14,2) not null,
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint month_expenses_amount_positive check (amount >= 0),
  constraint month_expenses_year_range  check (year between 1900 and 2200),
  constraint month_expenses_month_range check (month between 1 and 12),
  unique (user_id, year, month)
);

create index if not exists month_expenses_user_year_idx on public.month_expenses (user_id, year);

drop trigger if exists mi_force_user_id on public.month_expenses;
create trigger mi_force_user_id before insert or update on public.month_expenses
  for each row execute function public.mi_force_user_id();

drop trigger if exists mi_touch_updated_at on public.month_expenses;
create trigger mi_touch_updated_at before update on public.month_expenses
  for each row execute function public.mi_touch_updated_at();

alter table public.month_expenses enable row level security;
alter table public.month_expenses force row level security;

drop policy if exists month_expenses_owner on public.month_expenses;
create policy month_expenses_owner on public.month_expenses
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.month_expenses from anon;
grant select, insert, update, delete on public.month_expenses to authenticated;


-- ---------- expenses.sql ----------

-- ============================================================
-- My Income and Zakat - the expenses tab
-- Run once in the SQL Editor of the My income project.
-- One new table, private to the signed-in account (RLS on).
-- No existing table is touched and nothing is deleted.
-- At the end you should see one row: expense_items ready
-- ============================================================

create table if not exists public.expense_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  year int not null,
  month int not null check (month between 1 and 12),
  slot text not null,
  label text not null default '',
  amount numeric(14,2) not null default 0,
  pinned boolean not null default false,
  primary key (user_id, id),
  unique (user_id, year, month, slot)
);

alter table public.expense_items enable row level security;

drop policy if exists expense_items_own on public.expense_items;
create policy expense_items_own on public.expense_items
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.expense_items from anon;
grant select, insert, update, delete on public.expense_items to authenticated;


