-- «تقرير الشهر» — للعرض على مجلس الإدارة:
--  • month_report_trend: آخر N شهور لكل فرع: الوزن، القيمة، الفواتير (للرسم).
--  • month_report_gold: متوسط سعر الجرام الخام (18 و21) كل شهر من الأونصة × دولار السوق — باش يبان لو القيمة طلعت
--    بسبب غلاء الذهب مش بسبب البيع.
--  • month_report_stock: المخزون توا لكل فرع (قطع، جرامات، 18/21، والقديم أكثر من 6 شهور).
create or replace function public.month_report_trend(p_to date, p_months int default 12)
returns table (ym text, branch_code text, grams numeric, lyd numeric, invoices bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  m int := least(greatest(coalesce(p_months, 12), 1), 36);
  s timestamptz := ((date_trunc('month', p_to) - make_interval(months => m - 1))::date::timestamp at time zone 'Africa/Tripoli');
  e timestamptz := ((p_to + 1)::timestamp at time zone 'Africa/Tripoli');
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor')) then raise exception 'admins only'; end if;
  return query
  select to_char(a.sold_at at time zone 'Africa/Tripoli', 'YYYY-MM'), a.branch_code,
         round(sum((select coalesce(sum((i->>'grams')::numeric), 0) from jsonb_array_elements(a.items) i)), 1),
         round(sum(a.net_dirhams) / 1000.0, 0), count(*)
  from amarsoft_invoices a
  where a.kind = 'sale' and not a.is_deleted and a.sold_at >= s and a.sold_at < e
    and a.branch_code not in (select x.code from amarsoft_branch_map x where x.separate)
  group by 1, 2 order by 1, 2;
end $$;

create or replace function public.month_report_gold(p_to date, p_months int default 12)
returns table (ym text, raw18 numeric, raw21 numeric, days bigint)
language sql stable security definer set search_path = public as $$
  select to_char(r.day, 'YYYY-MM'),
         round(avg(r.xau_usd_oz / 31.1035 * r.usd_lyd_market * 0.75), 0),
         round(avg(r.xau_usd_oz / 31.1035 * r.usd_lyd_market * 0.875), 0),
         count(*)
  from market_rates r
  where r.usd_lyd_market is not null and r.xau_usd_oz is not null
    and r.day >= (date_trunc('month', p_to) - make_interval(months => least(greatest(coalesce(p_months, 12), 1), 36) - 1))::date and r.day <= p_to
    and (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor'))
  group by 1 order by 1;
$$;

create or replace function public.month_report_stock()
returns table (branch_code text, pieces bigint, grams numeric, g18 numeric, g21 numeric, old_pieces bigint, old_grams numeric)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor')) then raise exception 'admins only'; end if;
  return query
  select s.branch_code, count(*), round(sum(s.grams_in), 1),
         round(coalesce(sum(s.grams_in) filter (where s.karat = '18'), 0), 1), round(coalesce(sum(s.grams_in) filter (where s.karat = '21'), 0), 1),
         count(*) filter (where s.received_on < (now() at time zone 'Africa/Tripoli')::date - 180),
         round(coalesce(sum(s.grams_in) filter (where s.received_on < (now() at time zone 'Africa/Tripoli')::date - 180), 0), 1)
  from amarsoft_stock s
  where s.in_stock and s.branch_code not in (select x.code from amarsoft_branch_map x where x.separate)
  group by 1 order by 1;
end $$;

grant execute on function public.month_report_trend(date, int) to authenticated;
grant execute on function public.month_report_gold(date, int) to authenticated;
grant execute on function public.month_report_stock() to authenticated;
