-- عدالة المقارنة (ديسمبر 2026): «أكثر واحد تحسّن» و«أحسن مشرف» يقارنوا الشهر بالشهور اللي قبله — لازم الزوز بنفس قاعدة
-- «في وقتها». من ديسمبر الطباعة مش شرط، فلو الشهر اللي قبل انحسب بالطباعة، الكل يبان «تحسّن» من تبديل القاعدة بس
-- (وأكثر حد اللي ما كانش يطبع). p_rule = أول يوم في الشهر اللي نحكموا عليه: قاعدته تنطبّق على كل الفترة.
-- بلا p_rule: كل فاتورة بقاعدة يومها (زي قبل).

create or replace function public.entry_on_time(p_late_days int, p_printed_ok boolean, p_trn_date date, p_rule date)
returns boolean language sql immutable set search_path = public as $$
  select public.entry_on_time(p_late_days, p_printed_ok, coalesce(p_rule, p_trn_date));
$$;
revoke all on function public.entry_on_time(int, boolean, date, date) from public, anon;
grant execute on function public.entry_on_time(int, boolean, date, date) to authenticated;

create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;

do $$
declare d text; f text;
begin
  foreach f in array array['leaderboard_quality', 'manager_team_rates'] loop
    d := pg_get_functiondef(format('public.%s(timestamptz, timestamptz)', f)::regprocedure);
    d := pg_temp.rep(d, format('public.%s(p_start timestamp with time zone, p_end timestamp with time zone)', f),
                        format('public.%s(p_start timestamp with time zone, p_end timestamp with time zone, p_rule date DEFAULT NULL::date)', f));
    d := pg_temp.rep(d, 'public.entry_on_time(x.late_days, x.printed_ok, x.trn_date)', 'public.entry_on_time(x.late_days, x.printed_ok, x.trn_date, p_rule)');
    execute format('drop function public.%s(timestamptz, timestamptz)', f);
    execute d;
    execute format('revoke all on function public.%s(timestamptz, timestamptz, date) from public, anon', f);
    execute format('grant execute on function public.%s(timestamptz, timestamptz, date) to authenticated', f);
  end loop;
end $$;
