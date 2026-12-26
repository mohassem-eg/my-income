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

select 'expense_items ready' as done;
