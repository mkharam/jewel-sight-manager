-- كشف التأخير في نفس اليوم كمان.
-- الدليل: الطباعة. الفاتورة اللي تتسجّل والزبون قدامك تنطبع له في ثواني (حي الأندلس: 89% من فواتير نفس اليوم
-- انطبعت، ونص دقيقة بعد الإضافة). الفواتير اللي تتسجّل بعدين من الورق ما تنطبعش أبداً (0% في كل الفروع
-- من الفواتير اللي تسجّلت في يوم بعده). فـ:
--  • في وقتها = تسجّلت نفس يوم البيع وانطبعت خلال 10 دقايق من إضافتها (الزبون كان قدامهم).
--  • نفس اليوم بعدين = تسجّلت نفس اليوم لكن ما انطبعتش وقتها → غالباً من الورق بعد ما مشى الزبون.
--    منها «دفعة» لو تسجّلت ورا بعض (3 ولا أكثر في ظرف دقيقتين) ولا مع فواتير أيام قبلها في نفس الجلسة.
--  • في يوم بعده = زي قبل.
-- أوقات البيع تاخذ «في وقتها» بس.

drop function if exists public._amarsoft_entry();
create function public._amarsoft_entry()
returns table (branch_code text, trn_no text, trn_date date, added_at timestamptz, printed_at timestamptz, machine text,
               late_days int, printed_ok boolean, run_id bigint, run_size bigint, run_late bigint)
language sql stable security definer set search_path = public as $$
  with ev as (
    select e.branch_code, e.trn_no, e.trn_date,
           min(e.at) filter (where e.status = 'A') added_at,
           min(e.at) filter (where e.status = 'P') printed_at,
           min(split_part(e.machine, '#', 2)) filter (where e.status = 'A') machine
    from amarsoft_doc_events e where e.trn_type = 'RSL' and e.status in ('A', 'P')
    group by 1, 2, 3
    having min(e.at) filter (where e.status = 'A') is not null
  ), g as (
    select ev.*, greatest(((ev.added_at at time zone 'Africa/Tripoli')::date - ev.trn_date), 0)::int late,
           case when lag(ev.added_at) over w is null or ev.added_at - lag(ev.added_at) over w > interval '2 minutes' then 1 else 0 end brk
    from ev window w as (partition by ev.branch_code order by ev.added_at)
  ), r as (
    select g.*, sum(g.brk) over (partition by g.branch_code order by g.added_at rows unbounded preceding) rid from g
  )
  select r.branch_code, r.trn_no, r.trn_date, r.added_at, r.printed_at, trim(r.machine), r.late,
         coalesce(r.printed_at between r.added_at - interval '1 minute' and r.added_at + interval '10 minutes', false),
         r.rid, count(*) over p, count(*) filter (where r.late > 0) over p
  from r window p as (partition by r.branch_code, r.rid);
$$;
revoke all on function public._amarsoft_entry() from public, anon, authenticated;

create or replace function public.amarsoft_sales_heatmap(p_start timestamptz, p_end timestamptz, p_branch text default null, p_real_only boolean default true)
returns table (dow int, hour int, invoices bigint, grams numeric)
language sql stable security definer set search_path = public as $$
  select extract(dow from a.sold_at at time zone 'Africa/Tripoli')::int,
         extract(hour from a.sold_at at time zone 'Africa/Tripoli')::int,
         count(*), round(sum((select coalesce(sum((i->>'grams')::numeric), 0) from jsonb_array_elements(a.items) i)), 1)
  from amarsoft_invoices a
  left join public._amarsoft_entry() x on x.branch_code = a.branch_code and x.trn_no = a.invoice_no and x.trn_date = a.invoice_date
  where public.has_role(auth.uid(), 'admin')
    and a.kind = 'sale' and not a.is_deleted and a.sold_at >= p_start and a.sold_at < p_end
    and (p_branch is null or a.branch_code = p_branch)
    and (not p_real_only or (x.late_days = 0 and x.printed_ok))
  group by 1, 2;
$$;

drop function if exists public.amarsoft_entry_lag(date, date);
create function public.amarsoft_entry_lag(p_start date, p_end date)
returns table (branch_code text, invoices bigint, on_time bigint, same_day_late bigint, same_day_batch bigint, late bigint, unknown bigint,
               avg_late_days numeric, max_late_days int, sessions bigint, usual_hour int, last_added_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_only text;
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor')) then
    if public.has_role(auth.uid(), 'manager') then
      select m.code into v_only from profiles p join amarsoft_branch_map m on m.branch_id = p.branch_id where p.id = auth.uid();
    end if;
    if v_only is null then raise exception 'admins only'; end if;
  end if;
  return query
  with e as (select * from public._amarsoft_entry()),
  inv as (
    select a.branch_code, x.trn_no is not null has_ev, x.late_days, x.printed_ok, x.run_size, x.run_late, x.run_id, x.added_at
    from amarsoft_invoices a
    left join e x on x.branch_code = a.branch_code and x.trn_no = a.invoice_no and x.trn_date = a.invoice_date
    where a.kind = 'sale' and a.invoice_date between p_start and p_end
      and (v_only is null or a.branch_code = v_only)
      and not exists (select 1 from amarsoft_branch_map m where m.code = a.branch_code and m.separate)
  )
  select i.branch_code, count(*),
    count(*) filter (where i.has_ev and i.late_days = 0 and i.printed_ok),
    count(*) filter (where i.has_ev and i.late_days = 0 and not i.printed_ok),
    count(*) filter (where i.has_ev and i.late_days = 0 and not i.printed_ok and (i.run_size >= 3 or i.run_late > 0)),
    count(*) filter (where i.late_days > 0),
    count(*) filter (where not i.has_ev),
    round(avg(i.late_days) filter (where i.late_days > 0), 1),
    max(i.late_days),
    count(distinct i.run_id) filter (where i.late_days > 0 or (i.late_days = 0 and not i.printed_ok and i.run_size >= 3)),
    mode() within group (order by extract(hour from i.added_at at time zone 'Africa/Tripoli')::int) filter (where i.has_ev and not (i.late_days = 0 and i.printed_ok)),
    (select max(z.added_at) from e z where z.branch_code = i.branch_code)
  from inv i group by i.branch_code order by i.branch_code;
end $$;

drop function if exists public.amarsoft_entry_sessions(text, int);
create function public.amarsoft_entry_sessions(p_branch text default null, p_days int default 30)
returns table (branch_code text, started_at timestamptz, ended_at timestamptz, invoices bigint, late bigint, same_day bigint,
               from_date date, to_date date, max_late_days int, machine text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor')) then raise exception 'admins only'; end if;
  return query
  select x.branch_code, min(x.added_at), max(x.added_at), count(*),
         count(*) filter (where x.late_days > 0),
         count(*) filter (where x.late_days = 0 and not x.printed_ok),
         min(x.trn_date), max(x.trn_date), max(x.late_days), min(x.machine)
  from public._amarsoft_entry() x
  where x.added_at >= now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 400))
    and (p_branch is null or x.branch_code = p_branch)
    and not exists (select 1 from amarsoft_branch_map m where m.code = x.branch_code and m.separate)
  group by x.branch_code, x.run_id
  having count(*) filter (where x.late_days > 0) > 0 or count(*) filter (where x.late_days = 0 and not x.printed_ok) >= 2
  order by min(x.added_at) desc
  limit 300;
end $$;

grant execute on function public.amarsoft_entry_lag(date, date) to authenticated;
grant execute on function public.amarsoft_entry_sessions(text, int) to authenticated;

-- تنبيه المشاكل: يحسب نفس اليوم كمان.
do $do$
declare d text := pg_get_functiondef('public.ops_problems()'::regprocedure);
begin
  d := replace(d, $$round(100.0 * l.late / nullif(l.invoices, 0)) || '% · متوسط ' || coalesce(l.avg_late_days, 0) || ' يوم'$$,
                  $$round(100.0 * (l.invoices - l.on_time) / nullif(l.invoices, 0)) || '%'$$);
  d := replace(d, $$where l.invoices >= 10 and l.late::numeric / l.invoices > 0.3;$$,
                  $$where l.invoices >= 10 and (l.invoices - l.on_time)::numeric / l.invoices > 0.3;$$);
  d := replace(d, $$' من فواتير آخر 30 يوم تسجّلت في أمارسوفت بعد يوم البيع. مبيعات اليوم والمخزون ناقصين لين تتسجّل، وأوقات البيع متاعهم مش حقيقية.'$$,
                  $$' من فواتير آخر 30 يوم تسجّلت في أمارسوفت بعد ما مشى الزبون (في يوم بعده، ولا نفس اليوم من غير طباعة). مبيعات اليوم والمخزون ناقصين لين تتسجّل، وأوقات البيع متاعهم مش حقيقية.'$$);
  execute d;
end $do$;
