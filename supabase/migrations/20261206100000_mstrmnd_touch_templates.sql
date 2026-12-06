-- طلب مرة وحدة: نعدّلو قوالب البطاقات تعديل بسيط ونرجّعوه، باش MSTRMND يبعت نسخة جديدة لكل البطاقات في التليفونات
-- (يبعتها بس لما القالب ولا إعدادات الحساب يتبدّلو). النتيجة في touch_result.
alter table public.mstrmnd_sync_settings
  add column if not exists touch_templates integer[],
  add column if not exists touch_result jsonb;
