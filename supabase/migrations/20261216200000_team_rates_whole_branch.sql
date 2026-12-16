-- «أكثر فرع تطوّر» (المالك، 16 ديسمبر 2026): الفرع ينقارن بنفسه مش بالوزن بس — تسجيل الزبون والولاء و«في وقتها»
-- قدام الثلاث شهور اللي قبل. p_all = الفرع كامل (حتى المشرف والبيعة المشتركة؛ حساب المخزن لا)، باش الشهر والشهور اللي قبل
-- (قبل نوفمبر 2026 الفواتير بلا بائع) يتقارنوا بنفس الفواتير. بلا p_all: فريق المشرف (زي قبل).
create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;

do $$
declare d text;
begin
  d := pg_get_functiondef('public.manager_team_rates(timestamptz, timestamptz, date)'::regprocedure);
  d := pg_temp.rep(d, 'p_rule date DEFAULT NULL::date)', 'p_rule date DEFAULT NULL::date, p_all boolean DEFAULT false)');
  d := pg_temp.rep(d, '      and not exists (select 1 from amarsoft_salesmen s where s.branch_code = a.branch_code and s.sman = coalesce(a.sman, '''') and (s.shared or s.is_manager))',
                      '      and (p_all or not exists (select 1 from amarsoft_salesmen s where s.branch_code = a.branch_code and s.sman = coalesce(a.sman, '''') and (s.shared or s.is_manager)))');
  drop function public.manager_team_rates(timestamptz, timestamptz, date);
  execute d;
end $$;
revoke all on function public.manager_team_rates(timestamptz, timestamptz, date, boolean) from public, anon;
grant execute on function public.manager_team_rates(timestamptz, timestamptz, date, boolean) to authenticated;
