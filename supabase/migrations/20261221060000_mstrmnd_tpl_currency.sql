-- طلب مرة وحدة: عملة قالب واحد (بطاقة الهدايا ترجع للدينار).
alter table public.mstrmnd_sync_settings add column if not exists tpl_currency jsonb;
alter table public.mstrmnd_sync_settings add column if not exists tpl_currency_result jsonb;
