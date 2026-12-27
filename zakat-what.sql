alter table public.zakat_entries
  add column if not exists what text not null default '';

select 'zakat_entries.what ready' as done;
