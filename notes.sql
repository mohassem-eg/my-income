-- ============================================================
-- My Income and Zakat - notes (ملاحظاتي)
-- Run once in the SQL Editor of the My income project.
-- One new table, private to the signed-in account (RLS on).
-- Nothing is deleted and no existing table is touched.
-- At the end you should see one row: notes ready
-- ============================================================

create table if not exists public.notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null default '',
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.notes enable row level security;

drop policy if exists notes_own on public.notes;
create policy notes_own on public.notes
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.notes from anon;
grant select, insert, update, delete on public.notes to authenticated;

select 'notes ready' as done;
