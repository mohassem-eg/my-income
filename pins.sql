-- ============================================================
-- My Income - remember which sources are pinned
-- Run once in the SQL Editor of the My income project.
-- One column, default false, no data is touched.
-- At the end you should see one row: pinned column ready
-- ============================================================

alter table public.income_sources
  add column if not exists pinned boolean not null default false;

select 'pinned column ready' as done;
