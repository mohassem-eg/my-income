-- ============================================================
-- My Income and Zakat - zakat payments as lines
-- Run once in the SQL Editor of the My income project.
-- One new table, private to the signed-in account (RLS on).
-- Nothing is deleted and no existing table is touched.
-- At the end you should see one row: zakat_entries ready
-- ============================================================

create table if not exists public.zakat_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  year int not null,
  month int not null check (month between 1 and 12),
  payee text not null default '',
  amount numeric(14,2) not null default 0,
  primary key (user_id, id)
);

alter table public.zakat_entries enable row level security;

drop policy if exists zakat_entries_own on public.zakat_entries;
create policy zakat_entries_own on public.zakat_entries
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.zakat_entries from anon;
grant select, insert, update, delete on public.zakat_entries to authenticated;

select 'zakat_entries ready' as done;
