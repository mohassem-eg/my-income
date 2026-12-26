-- ============================================================
-- My Income - Zakat tab tables
-- Run this once in the SQL Editor of the My income project.
-- Two tables, both private to the signed-in account (RLS on).
-- Nothing is deleted and no existing table is touched.
-- At the end you should see one row: zakat tables ready
-- ============================================================

create table if not exists public.zakat_years (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  year int not null,
  base numeric(14,2) not null default 0,
  rate numeric(6,3) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, year)
);

create table if not exists public.zakat_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  year int not null,
  month int not null check (month between 1 and 12),
  payee text not null default '',
  amount numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, year, month)
);

alter table public.zakat_years enable row level security;
alter table public.zakat_payments enable row level security;

drop policy if exists zakat_years_own on public.zakat_years;
create policy zakat_years_own on public.zakat_years
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists zakat_payments_own on public.zakat_payments;
create policy zakat_payments_own on public.zakat_payments
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.zakat_years from anon;
revoke all on public.zakat_payments from anon;
grant select, insert, update, delete on public.zakat_years to authenticated;
grant select, insert, update, delete on public.zakat_payments to authenticated;

drop trigger if exists mi_force_user_id on public.zakat_years;
create trigger mi_force_user_id before insert or update on public.zakat_years
  for each row execute function public.mi_force_user_id();

drop trigger if exists mi_force_user_id on public.zakat_payments;
create trigger mi_force_user_id before insert or update on public.zakat_payments
  for each row execute function public.mi_force_user_id();

drop trigger if exists mi_touch_updated_at on public.zakat_years;
create trigger mi_touch_updated_at before update on public.zakat_years
  for each row execute function public.mi_touch_updated_at();

drop trigger if exists mi_touch_updated_at on public.zakat_payments;
create trigger mi_touch_updated_at before update on public.zakat_payments
  for each row execute function public.mi_touch_updated_at();

select 'zakat tables ready' as done;
