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
      ('Rent', 'شقق دار مصر', 1),
      ('Rent', 'محل رقم ٢', 2),
      ('Rent', 'شقة الدور الخامس في النزهة', 3),
      ('Rent', 'المخزن + شقة الدور الأول (محمود)', 4)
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


-- ---------- fix-user-id.sql ----------

-- ============================================================
-- My Income — إصلاح تسجيل حساب جديد
-- المشكلة: أول ما بتعمل حساب، السيرفر بينشئ المصادر الستة قبل ما يكون فيه
-- جلسة دخول، فكان user_id بيتحول لـ NULL ويفشل التسجيل.
-- الحل: بناخد user_id من الجلسة بس لو فيه جلسة فعلاً.
-- الملف ده بيستبدل دالة واحدة بس. مفيش أي تغيير في الجداول ولا في البيانات.
-- الصق كله في SQL Editor ودوس Run.
-- ============================================================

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


