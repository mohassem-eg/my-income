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
