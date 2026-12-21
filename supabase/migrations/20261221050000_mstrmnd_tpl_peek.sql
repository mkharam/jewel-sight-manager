-- طلب مرة وحدة: نقراو قالب MSTRMND كامل (قراية بس) باش نعرفو شن يطلّع العملة في بطاقة الهدايا.
alter table public.mstrmnd_sync_settings add column if not exists tpl_peek int[];
alter table public.mstrmnd_sync_settings add column if not exists tpl_peek_result jsonb;
