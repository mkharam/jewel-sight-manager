-- متى تتسجّل فواتير البيع في أمارسوفت فعلاً، مقارنة بتاريخها.
-- في فروع يكتبوا الفاتورة على ورق ويستنّوا راجل المنظومة يجي يسجّلها: التاريخ يقعد تاريخ الورقة، لكن الوقت
-- يطلع وقت التسجيل (مثلاً الجرابة: 14 فاتورة متاع 27–28/11 تسجّلوا 30/11 من 3:27 لـ 3:43 العصر).
-- فـ«أوقات البيع» كانت تورّي وقت التسجيل مش وقت البيع. هنا:
--  • _amarsoft_entry: لكل فاتورة بيع، امتى انضافت (أول حدث A في سجل المستندات)، كم يوم بعد تاريخها،
--    وهل انضافت في دفعة (3 ولا أكثر ورا بعض، كل وحدة في ظرف دقيقتين من اللي قبلها).
--  • amarsoft_sales_heatmap: يحسب بس الفواتير اللي وقتها حقيقي (انضافت نفس اليوم ومش في دفعة؛ واللي ما عندهاش
--    حدث إضافة في السجل ما تنحسبش، لأننا ما نعرفوش امتى تسجّلت).
--  • amarsoft_entry_lag: لكل فرع — كم فاتورة في وقتها، كم متأخرة، متوسط وأكبر تأخير، وساعة التسجيل المعتادة.
--  • amarsoft_entry_sessions: جلسات التسجيل المتأخر (امتى، كم فاتورة، من أي تواريخ، أي جهاز).
--  • ops_problems: تنبيه «تسجيل متأخر»، ونص «فرع ساكت» يذكر إن ممكن يكونوا يستنّوا التسجيل.

create or replace function public._amarsoft_entry()
returns table (branch_code text, trn_no text, trn_date date, added_at timestamptz, machine text, late_days int, run_id bigint, run_size bigint)
language sql stable security definer set search_path = public as $$
  with ev as (
    select e.branch_code, e.trn_no, e.trn_date, min(e.at) added_at, min(split_part(e.machine, '#', 2)) machine
    from amarsoft_doc_events e where e.trn_type = 'RSL' and e.status = 'A'
    group by 1, 2, 3
  ), g as (
    select ev.*, case when lag(ev.added_at) over w is null or ev.added_at - lag(ev.added_at) over w > interval '2 minutes' then 1 else 0 end brk
    from ev window w as (partition by ev.branch_code order by ev.added_at)
  ), r as (
    select g.*, sum(g.brk) over (partition by g.branch_code order by g.added_at rows unbounded preceding) rid from g
  )
  select r.branch_code, r.trn_no, r.trn_date, r.added_at, trim(r.machine),
         greatest(((r.added_at at time zone 'Africa/Tripoli')::date - r.trn_date), 0)::int,
         r.rid, count(*) over (partition by r.branch_code, r.rid)
  from r;
$$;
revoke all on function public._amarsoft_entry() from public, anon, authenticated;

drop function if exists public.amarsoft_sales_heatmap(timestamptz, timestamptz, text);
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
    and (not p_real_only or (x.late_days = 0 and x.run_size < 3))
  group by 1, 2;
$$;

create or replace function public.amarsoft_entry_lag(p_start date, p_end date)
returns table (branch_code text, invoices bigint, on_time bigint, same_day_batch bigint, late bigint, unknown bigint,
               avg_late_days numeric, max_late_days int, sessions bigint, usual_hour int, last_added_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor')) then raise exception 'admins only'; end if;
  return query
  with e as (select * from public._amarsoft_entry()),
  inv as (
    select a.branch_code, x.trn_no is not null has_ev, x.late_days, x.run_size, x.run_id, x.added_at
    from amarsoft_invoices a
    left join e x on x.branch_code = a.branch_code and x.trn_no = a.invoice_no and x.trn_date = a.invoice_date
    where a.kind = 'sale' and a.invoice_date between p_start and p_end
      and not exists (select 1 from amarsoft_branch_map m where m.code = a.branch_code and m.separate)
  )
  select i.branch_code, count(*),
    count(*) filter (where i.has_ev and i.late_days = 0 and i.run_size < 3),
    count(*) filter (where i.has_ev and i.late_days = 0 and i.run_size >= 3),
    count(*) filter (where i.late_days > 0),
    count(*) filter (where not i.has_ev),
    round(avg(i.late_days) filter (where i.late_days > 0), 1),
    max(i.late_days),
    count(distinct i.run_id) filter (where i.late_days > 0),
    mode() within group (order by extract(hour from i.added_at at time zone 'Africa/Tripoli')::int) filter (where i.late_days > 0),
    (select max(z.added_at) from e z where z.branch_code = i.branch_code)
  from inv i group by i.branch_code order by i.branch_code;
end $$;

create or replace function public.amarsoft_entry_sessions(p_branch text default null, p_days int default 30)
returns table (branch_code text, started_at timestamptz, ended_at timestamptz, invoices bigint, late bigint,
               from_date date, to_date date, max_late_days int, machine text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor')) then raise exception 'admins only'; end if;
  return query
  select x.branch_code, min(x.added_at), max(x.added_at), count(*), count(*) filter (where x.late_days > 0),
         min(x.trn_date), max(x.trn_date), max(x.late_days), min(x.machine)
  from public._amarsoft_entry() x
  where x.added_at >= now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 400))
    and (p_branch is null or x.branch_code = p_branch)
    and not exists (select 1 from amarsoft_branch_map m where m.code = x.branch_code and m.separate)
  group by x.branch_code, x.run_id
  having count(*) filter (where x.late_days > 0) > 0 or count(*) >= 3
  order by min(x.added_at) desc
  limit 300;
end $$;

grant execute on function public.amarsoft_sales_heatmap(timestamptz, timestamptz, text, boolean) to authenticated;
grant execute on function public.amarsoft_entry_lag(date, date) to authenticated;
grant execute on function public.amarsoft_entry_sessions(text, int) to authenticated;

-- ops_problems: «تسجيل متأخر» + توضيح «فرع ساكت».
do $do$
declare d text := pg_get_functiondef('public.ops_problems()'::regprocedure);
begin
  d := replace(d, $$ولا فاتورة ولا مستند. يا الفرع ما يبيعش، يا أمارسوفت في الفرع ما يحفظش على السيرفر (شيّك الجهاز والشبكة).$$,
                  $$ولا فاتورة ولا مستند. يا يكتبوا على ورق ويستنّوا اللي يسجّل في المنظومة، يا الفرع ما يبيعش، يا أمارسوفت في الفرع ما يحفظش على السيرفر.$$);
  if d !~ 'late_entry' then
    d := replace(d, $$  begin
    j := public.stock_issues_recent();$$, $$  begin
    select string_agg(regexp_replace(coalesce(b.name, l.branch_code), '^\d+\s*-\s*', '') || ' ' || round(100.0 * l.late / nullif(l.invoices, 0)) || '% · متوسط ' || coalesce(l.avg_late_days, 0) || ' يوم', '، '), count(*)
      into t, n
    from public.amarsoft_entry_lag(((now() at time zone 'Africa/Tripoli')::date - 30), (now() at time zone 'Africa/Tripoli')::date) l
    join amarsoft_branch_map m on m.code = l.branch_code left join branches b on b.id = m.branch_id
    where l.invoices >= 10 and l.late::numeric / l.invoices > 0.3;
    if n > 0 then
      out := out || jsonb_build_object('key', 'late_entry', 'level', 'amber', 'count', n, 'title', n || ' فرع يسجّل الفواتير متأخر',
        'detail', t || ' من فواتير آخر 30 يوم تسجّلت في أمارسوفت بعد يوم البيع. مبيعات اليوم والمخزون ناقصين لين تتسجّل، وأوقات البيع متاعهم مش حقيقية.', 'link', '/shops?tab=entry');
    end if;
  exception when others then null; end;

  begin
    j := public.stock_issues_recent();$$);
  end if;
  execute d;
end $do$;
