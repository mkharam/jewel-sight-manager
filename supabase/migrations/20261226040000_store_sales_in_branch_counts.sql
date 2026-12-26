-- بيع حساب «محل» (النوفليين) ينحسب للفرع في عدد الفواتير والتسجيل والولاء والقديم، زي الوزن وزي «SHOP» و«بيعة مشتركة»
-- في باقي الفروع. ما يمشيش لأي موظف (shared). فريق المشرف (p_all = false) ما يتبدّلش.
create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;

do $$
begin
  execute pg_temp.rep(pg_get_functiondef('public.meeting_staff(timestamptz, timestamptz, integer)'::regprocedure),
    'and not public.amarsoft_is_store_sman(a.branch_code, a.sman)', '');
  execute pg_temp.rep(pg_get_functiondef('public.manager_team_rates(timestamptz, timestamptz, date, boolean)'::regprocedure),
    'and not public.amarsoft_is_store_sman(a.branch_code, coalesce(a.sman, ''''))',
    'and (p_all or not public.amarsoft_is_store_sman(a.branch_code, coalesce(a.sman, '''')))');
end $$;
