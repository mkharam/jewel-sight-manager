-- حالة الربط في صفحة «بطاقات الزبائن»: الخطأ من دورة الربط نفسها (mstrmnd_sync_settings.last_error) بدل خطأ الدخول
-- القديم (mstrmnd_auth.last_error)، اللي يقعد ظاهر توا بعد ما الربط صار بالمفتاح. نفس الأعمدة باش الصفحة ما تتبدّلش.
create or replace function public.mstrmnd_link_status()
 returns table(mode text, live_start_at timestamptz, last_run_at timestamptz, last_result jsonb, mirror_at timestamptz,
               auth_error text, auth_updated_at timestamptz)
 language sql stable security definer set search_path to 'public'
as $$
  select s.mode, s.live_start_at, s.last_run_at, s.last_result, s.mirror_at, s.last_error, s.last_error_at
  from mstrmnd_sync_settings s
  where s.id = 1 and public.has_role(auth.uid(), 'admin');
$$;

-- الشريط الأحمر يقرا الربط من ops_problems، فهذي ما عادش حد يناديها.
drop function if exists public.mstrmnd_link_health();
