-- طلب مرة وحدة: تصليح رقم زبون على بطاقته في MSTRMND (مثلاً رقم تركي اتسجّل +218 غلط)، ينفّذه الربط في دورته الجاية.
-- card_fix = {serial, phone, expect9, write}: يلقى البطاقة بالرقم التسلسلي، ويكتب الرقم الجديد بس لو الرقم القديم آخره expect9.
alter table public.mstrmnd_sync_settings add column if not exists card_fix jsonb, add column if not exists card_fix_result jsonb;
