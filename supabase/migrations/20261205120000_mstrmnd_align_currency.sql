-- طلب مرة وحدة: الربط يبدّل عملة حساب MSTRMND (والمدراء) لعملة قالب بطاقة الولاء، ويسجّل النتيجة.
-- السبب: البطاقات الجديدة صارت تكتب الأرقام بعملة الحساب (دينار = 3 أرقام بعد الفاصلة: 70,000.000).
alter table public.mstrmnd_sync_settings
  add column if not exists align_currency boolean not null default false,
  add column if not exists align_result jsonb;
