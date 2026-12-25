-- ============================================================
-- My Income — Supabase schema
-- الصق كل الملف ده في SQL Editor مرة واحدة، وبعدين دوس Run.
-- آمن لو اتشغّل تاني: مش بيمسح جدول ومش بيمسح صف.
-- مفيش أي مفتاح إداري هنا، والواجهة بتستخدم المفتاح العام بس.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- الجداول ----------
create table if not exists public.income_sources (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null,
  color      text not null default '#FFC94A',
  is_default boolean not null default false,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  constraint income_sources_name_len check (char_length(btrim(name)) between 1 and 60),
  unique (user_id, name)
);

create table if not exists public.source_details (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  source_id  uuid not null references public.income_sources(id) on delete cascade,
  name       text not null,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  constraint source_details_name_len check (char_length(btrim(name)) between 1 and 60),
  unique (user_id, source_id, name)
);

create table if not exists public.income_entries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  source_id  uuid not null references public.income_sources(id) on delete restrict,
  detail     text,
  amount     numeric(14,2) not null,
  place      text,
  person     text,
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint income_entries_amount_positive check (amount > 0)
);

-- علامات الشهور: رموز وملاحظات بس. مفيش أي مبلغ هنا، فمستحيل تدخل في حساب.
create table if not exists public.month_marks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  year       integer not null,
  month      integer not null,          -- 1 = يناير … 12 = ديسمبر
  symbols    text[] not null default '{}',
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint month_marks_year_range  check (year between 1900 and 2200),
  constraint month_marks_month_range check (month between 1 and 12),
  unique (user_id, year, month)
);

create index if not exists income_entries_user_date_idx   on public.income_entries (user_id, entry_date desc);
create index if not exists income_entries_user_source_idx on public.income_entries (user_id, source_id);
create index if not exists source_details_user_source_idx on public.source_details (user_id, source_id);
create index if not exists month_marks_user_year_idx      on public.month_marks (user_id, year);

-- ---------- حماية الملكية ----------
-- user_id بيتحدد من الجلسة على السيرفر، مش من المتصفح.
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

-- سجل الدخل لا يقبل إلا مصدراً يملكه نفس الحساب.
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

create or replace function public.mi_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end; $$;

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

-- ---------- Row Level Security ----------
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
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists source_details_owner on public.source_details;
create policy source_details_owner on public.source_details
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from public.income_sources s
                 where s.id = source_id and s.user_id = auth.uid()));

drop policy if exists income_entries_owner on public.income_entries;
create policy income_entries_owner on public.income_entries
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from public.income_sources s
                 where s.id = source_id and s.user_id = auth.uid()));

drop policy if exists month_marks_owner on public.month_marks;
create policy month_marks_owner on public.month_marks
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.income_sources from anon;
revoke all on public.source_details from anon;
revoke all on public.income_entries from anon;
revoke all on public.month_marks   from anon;

grant select, insert, update, delete on public.income_sources to authenticated;
grant select, insert, update, delete on public.source_details to authenticated;
grant select, insert, update, delete on public.income_entries to authenticated;
grant select, insert, update, delete on public.month_marks   to authenticated;

-- ---------- المصادر الستة ----------
-- بتتعمل تلقائياً لكل حساب جديد، وبرضه للحسابات الموجودة وقت تشغيل الملف.
-- ألوان ثابتة لكل مصدر، ومفيش أي مبالغ هنا.
create or replace function public.mi_seed_default_sources(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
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
end; $$;

create or replace function public.mi_on_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.mi_seed_default_sources(new.id);
  return new;
end; $$;

drop trigger if exists mi_on_new_user on auth.users;
create trigger mi_on_new_user
  after insert on auth.users
  for each row execute function public.mi_on_new_user();

do $$
declare u record;
begin
  for u in select id from auth.users loop
    perform public.mi_seed_default_sources(u.id);
  end loop;
end $$;

-- خلاص. باقي خطوة واحدة في لوحة Supabase:
-- Authentication ← Sign In / Providers ← Email ← اقفل «Confirm email» ← Save.
