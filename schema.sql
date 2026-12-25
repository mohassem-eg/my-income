-- ============================================================================
-- My Income — Supabase schema
-- Run once in the Supabase SQL Editor (Dashboard → SQL → New query → Run).
-- Safe to run again: it never drops a table and never deletes a row.
--
-- Every table is protected by Row Level Security keyed to auth.uid(): a signed-in
-- account can only ever read and write its own rows. The client uses the public
-- (publishable / anon) key only — no service-role key is used anywhere.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables

create table if not exists public.income_sources (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  color       text not null default '#FFC94A',
  is_default  boolean not null default false,
  sort_order  integer not null default 100,
  created_at  timestamptz not null default now(),
  constraint income_sources_name_len check (char_length(btrim(name)) between 1 and 60),
  unique (user_id, name)
);

-- Sub-details the user keeps per source: Rent → Dar Misr, Shop, …; Eman → Clinic, Lab.
create table if not exists public.source_details (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  source_id   uuid not null references public.income_sources(id) on delete cascade,
  name        text not null,
  sort_order  integer not null default 100,
  created_at  timestamptz not null default now(),
  constraint source_details_name_len check (char_length(btrim(name)) between 1 and 60),
  unique (user_id, source_id, name)
);

create table if not exists public.income_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  entry_date  date not null,
  source_id   uuid not null references public.income_sources(id) on delete restrict,
  detail      text,
  amount      numeric(14,2) not null,
  place       text,
  person      text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint income_entries_amount_positive check (amount > 0)
);

-- Month marks are the user's own annotation. They are stored apart from every
-- amount, so they can never reach a total.
create table if not exists public.month_marks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  year        integer not null,
  month       integer not null,           -- 1 = January … 12 = December
  symbols     text[] not null default '{}',
  note        text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint month_marks_year_range check (year between 1900 and 2200),
  constraint month_marks_month_range check (month between 1 and 12),
  unique (user_id, year, month)
);

-- ---------------------------------------------------------------- upgrades
-- If an earlier draft of this schema was already run, bring it up to date
-- without losing anything.

alter table public.income_sources add column if not exists color      text not null default '#FFC94A';
alter table public.income_sources add column if not exists sort_order integer not null default 100;
alter table public.income_entries add column if not exists person     text;
alter table public.income_entries add column if not exists updated_at timestamptz not null default now();
alter table public.month_marks   add column if not exists updated_at  timestamptz not null default now();

-- An earlier draft numbered months 0-11. Move those rows to 1-12 once.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.month_marks'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%month%'
       and pg_get_constraintdef(oid) ilike '%0%'
       and pg_get_constraintdef(oid) ilike '%11%'
  loop
    execute format('alter table public.month_marks drop constraint %I', c.conname);
    update public.month_marks set month = month + 1 where month between 0 and 11;
    alter table public.month_marks add constraint month_marks_month_range check (month between 1 and 12);
  end loop;
end $$;

-- If the earlier draft stored symbols as one string, fold them into the array.
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'month_marks'
                and column_name = 'symbols' and data_type = 'text') then
    alter table public.month_marks
      alter column symbols type text[]
      using case when coalesce(btrim(symbols), '') = '' then '{}'::text[]
                 else regexp_split_to_array(btrim(symbols), '\s+') end;
    alter table public.month_marks alter column symbols set default '{}';
    alter table public.month_marks alter column symbols set not null;
  end if;
end $$;

-- ---------------------------------------------------------------- indexes

create index if not exists income_entries_user_date_idx   on public.income_entries (user_id, entry_date desc);
create index if not exists income_entries_user_source_idx on public.income_entries (user_id, source_id);
create index if not exists source_details_user_source_idx on public.source_details (user_id, source_id);
create index if not exists month_marks_user_year_idx      on public.month_marks (user_id, year);

-- ---------------------------------------------------------------- ownership guards
-- user_id is always taken from the signed-in account, whatever the client sends.
-- An entry may only point at a source that belongs to the same account.

create or replace function public.mi_force_user_id()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
  else
    new.user_id := old.user_id;
    if auth.uid() <> old.user_id then
      raise exception 'not your row' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.mi_check_source_owner()
returns trigger
language plpgsql
as $$
begin
  if not exists (select 1 from public.income_sources s
                  where s.id = new.source_id and s.user_id = new.user_id) then
    raise exception 'source does not belong to this account' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.mi_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists mi_force_user_id on public.income_sources;
create trigger mi_force_user_id before insert or update on public.income_sources
  for each row execute function public.mi_force_user_id();

drop trigger if exists mi_force_user_id on public.source_details;
create trigger mi_force_user_id before insert or update on public.source_details
  for each row execute function public.mi_force_user_id();

drop trigger if exists mi_force_user_id on public.income_entries;
create trigger mi_force_user_id before insert or update on public.income_entries
  for each row execute function public.mi_force_user_id();

drop trigger if exists mi_force_user_id on public.month_marks;
create trigger mi_force_user_id before insert or update on public.month_marks
  for each row execute function public.mi_force_user_id();

drop trigger if exists mi_check_source_owner on public.income_entries;
create trigger mi_check_source_owner before insert or update on public.income_entries
  for each row execute function public.mi_check_source_owner();

drop trigger if exists mi_check_source_owner on public.source_details;
create trigger mi_check_source_owner before insert or update on public.source_details
  for each row execute function public.mi_check_source_owner();

drop trigger if exists mi_touch_updated_at on public.income_entries;
create trigger mi_touch_updated_at before update on public.income_entries
  for each row execute function public.mi_touch_updated_at();

drop trigger if exists mi_touch_updated_at on public.month_marks;
create trigger mi_touch_updated_at before update on public.month_marks
  for each row execute function public.mi_touch_updated_at();

-- ---------------------------------------------------------------- row level security

alter table public.income_sources enable row level security;
alter table public.source_details enable row level security;
alter table public.income_entries enable row level security;
alter table public.month_marks   enable row level security;

alter table public.income_sources force row level security;
alter table public.source_details force row level security;
alter table public.income_entries force row level security;
alter table public.month_marks   force row level security;

drop policy if exists income_sources_owner on public.income_sources;
create policy income_sources_owner on public.income_sources
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists source_details_owner on public.source_details;
create policy source_details_owner on public.source_details
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.income_sources s
                 where s.id = source_id and s.user_id = auth.uid())
  );

drop policy if exists income_entries_owner on public.income_entries;
create policy income_entries_owner on public.income_entries
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.income_sources s
                 where s.id = source_id and s.user_id = auth.uid())
  );

drop policy if exists month_marks_owner on public.month_marks;
create policy month_marks_owner on public.month_marks
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- The public key is not given table access at all; only signed-in sessions are.
revoke all on public.income_sources from anon;
revoke all on public.source_details from anon;
revoke all on public.income_entries from anon;
revoke all on public.month_marks   from anon;

grant select, insert, update, delete on public.income_sources to authenticated;
grant select, insert, update, delete on public.source_details to authenticated;
grant select, insert, update, delete on public.income_entries to authenticated;
grant select, insert, update, delete on public.month_marks   to authenticated;

-- ---------------------------------------------------------------- the six sources
-- Created automatically for every new account, and added to an existing account
-- the first time this script runs. Colours are fixed per source so a source keeps
-- the same colour in every month and every year. No amounts are created here.

create or replace function public.mi_seed_default_sources(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.income_sources (user_id, name, color, is_default, sort_order)
  values
    (p_user, 'Side Clinic',       '#FFC94A', true, 1),
    (p_user, 'Operations',        '#4EA8FF', true, 2),
    (p_user, 'Eman',              '#FF7A9A', true, 3),
    (p_user, 'Pharmacy',          '#7BD88F', true, 4),
    (p_user, 'Government Salary', '#B388FF', true, 5),
    (p_user, 'Rent',              '#FF9F45', true, 6)
  on conflict (user_id, name) do nothing;

  -- Sub-details named in the requirements document, editable and deletable.
  insert into public.source_details (user_id, source_id, name, sort_order)
  select s.user_id, s.id, d.name, d.ord
    from public.income_sources s
    join (values
      ('Operations', 'Administration fees', 1),
      ('Operations', 'Outside operations', 2),
      ('Eman', 'Clinic', 1),
      ('Eman', 'Lab', 2),
      ('Rent', 'Dar Misr', 1),
      ('Rent', 'Shop / محل', 2),
      ('Rent', '5th floor flat', 3),
      ('Rent', '1st floor flat – Mahmoud', 4),
      ('Rent', 'Underground store (share)', 5)
    ) as d(source_name, name, ord) on d.source_name = s.name
   where s.user_id = p_user and s.is_default
  on conflict (user_id, source_id, name) do nothing;
end;
$$;

create or replace function public.mi_on_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.mi_seed_default_sources(new.id);
  return new;
end;
$$;

drop trigger if exists mi_on_new_user on auth.users;
create trigger mi_on_new_user
  after insert on auth.users
  for each row execute function public.mi_on_new_user();

-- Backfill: every account that exists right now gets the six sources.
do $$
declare u record;
begin
  for u in select id from auth.users loop
    perform public.mi_seed_default_sources(u.id);
  end loop;
end $$;

-- ---------------------------------------------------------------- done
-- After this: Authentication → Sign In / Providers → Email → turn "Confirm email"
-- off, so the first sign-in works without waiting for an email. Then copy the
-- Project URL and the publishable (anon) key from Project Settings → API.
