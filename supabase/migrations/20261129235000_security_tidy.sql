-- ترتيب أمان: دوال ما تحتاجش تنادى بلا تسجيل دخول، وsearch_path ثابت، وسجل المزامنة آخر 30 يوم بس.
revoke execute on function public.loyalty_cards_no_invoice(int) from anon, public;
revoke execute on function public.bekam_status() from anon, public;
revoke execute on function public.amarsoft_stock_log() from anon, authenticated, public;
revoke execute on function public.amarsoft_invoices_kick_mstrmnd() from anon, authenticated, public;
alter function public.eval_week(date) set search_path = public;
alter function public.loyalty_level_key(text) set search_path = public;
alter function public.staff_evaluations_period() set search_path = public;
alter function public.stock_norm_tag(text) set search_path = public;
delete from public.amarsoft_sync_log where received_at < now() - interval '30 days';
select cron.unschedule('amarsoft-sync-log-cleanup') where exists (select 1 from cron.job where jobname = 'amarsoft-sync-log-cleanup');
select cron.schedule('amarsoft-sync-log-cleanup', '41 3 * * *', $$delete from public.amarsoft_sync_log where received_at < now() - interval '30 days'$$);
