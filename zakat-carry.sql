alter table public.zakat_years
  add column if not exists carry_override numeric(14,2);

select 'zakat_years.carry_override ready' as done;
