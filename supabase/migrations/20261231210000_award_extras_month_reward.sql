-- مكافأة شهر واحد (المالك، 31 ديسمبر 2026): للي ما خذاش جايزة، من برا الميزانية، ومعاها السبب.
-- period = 'YYYY-MM' (فاضي = كل شهر زي قبل)، reason = السبب اللي يبان في الاجتماع.
alter table public.award_extras
  add column if not exists period text check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  add column if not exists reason text;
