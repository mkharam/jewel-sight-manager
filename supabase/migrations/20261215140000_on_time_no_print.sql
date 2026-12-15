-- «في وقتها» بلا طباعة من ديسمبر 2026 (المالك: الطابعة توقف مرات في الفروع): الفاتورة في وقتها لو دخلت أمارسوفت نفس
-- يوم البيع. قبل ديسمبر تقعد القاعدة القديمة (نفس اليوم وانطبعت في 10 دقايق) — جوايز نوفمبر تعطت بيها.
-- مكان وحيد للقاعدة: public.entry_on_time. الطباعة تقعد معلومة بس (printed_at)، وخريطة ساعات البيع والجلسات المشكوك فيها ما تغيّروش.

create or replace function public.entry_on_time(p_late_days int, p_printed_ok boolean, p_trn_date date)
returns boolean language sql immutable set search_path = public as $$
  select p_late_days = 0 and (coalesce(p_printed_ok, false) or p_trn_date >= date '2026-12-01');
$$;

create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;

do $$
declare d text;
begin
  d := pg_get_functiondef('public.leaderboard_quality(timestamptz, timestamptz)'::regprocedure);
  d := pg_temp.rep(d, 'count(*) filter (where x.late_days = 0 and x.printed_ok)', 'count(*) filter (where public.entry_on_time(x.late_days, x.printed_ok, x.trn_date))');
  execute d;

  d := pg_get_functiondef('public.manager_team_rates(timestamptz, timestamptz)'::regprocedure);
  d := pg_temp.rep(d, 'count(*) filter (where x.late_days = 0 and x.printed_ok)', 'count(*) filter (where public.entry_on_time(x.late_days, x.printed_ok, x.trn_date))');
  execute d;

  d := pg_get_functiondef('public.amarsoft_staff_detail(timestamptz, timestamptz)'::regprocedure);
  d := pg_temp.rep(d, 'x.late_days = 0 and x.printed_ok) on_time', 'public.entry_on_time(x.late_days, x.printed_ok, x.trn_date)) on_time');
  d := pg_temp.rep(d, 'x.late_days = 0 and not x.printed_ok) same_day_late', 'x.late_days = 0 and not public.entry_on_time(x.late_days, x.printed_ok, x.trn_date)) same_day_late');
  execute d;

  -- تقرير «التسجيل في أمارسوفت»: printed_ok هنا = «في وقتها نفس اليوم» (من ديسمبر نفس اليوم يكفي).
  d := pg_get_functiondef('public.amarsoft_entry_lag(date, date)'::regprocedure);
  d := pg_temp.rep(d, 'x.late_days, x.printed_ok,', 'x.late_days, public.entry_on_time(0, x.printed_ok, x.trn_date) printed_ok,');
  execute d;

  d := pg_get_functiondef('public.leaderboard_invoice_issues(timestamptz, timestamptz, text, text)'::regprocedure);
  d := pg_temp.rep(d, 'then (v.added_at at time zone ''Africa/Tripoli'')::date <= i.invoice_date
                   and coalesce(v.printed_at between v.added_at - interval ''1 minute'' and v.added_at + interval ''10 minutes'', false) end',
    'then public.entry_on_time(greatest((v.added_at at time zone ''Africa/Tripoli'')::date - i.invoice_date, 0)::int,
                   coalesce(v.printed_at between v.added_at - interval ''1 minute'' and v.added_at + interval ''10 minutes'', false), i.invoice_date) end');
  execute d;
end $$;

revoke all on function public.entry_on_time(int, boolean, date) from public, anon;
grant execute on function public.entry_on_time(int, boolean, date) to authenticated;
