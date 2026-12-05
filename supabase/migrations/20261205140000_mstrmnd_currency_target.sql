-- طلب مرة وحدة بعملة معيّنة (currency_target، رقم العملة في MSTRMND) بدل عملة القالب — مثلاً نرجّعو الدينار (146).
alter table public.mstrmnd_sync_settings add column if not exists currency_target integer;
