-- «التسجيل في أمارسوفت» بالتفصيل (المالك: «خليني نعرف تفاصيل كل فرع، ومعنى مش معروف، وسبب التأخير — مرات ظالمينهم»).
-- 1) amarsoft_entry_lag: «مش معروف» كان يخلط حاجتين — نفرّقوهم:
--      excused = فواتير «المنظومة طاحت» اللي الإدارة وافقت عليها (ما تنحسبش لا ليهم ولا عليهم)،
--      unknown = فواتير ما لقيناش ليها أثر في سجل أمارسوفت (السجل ما وصلش — مزامنة، مش ذنب الفرع).
--    log_last = آخر حاجة وصلت من سجل الفرع (لو واقف من أيام = المزامنة واقفة).
-- 2) amarsoft_entry_invoices: فواتير فرع في الفترة، كل وحدة بحالتها وسببها، ومعاها الزبون والوزن والقيمة والبايع
--    (للإدارة والمشرف العام، ومشرف الفرع لفرعه بس — مش مفتوحة بلا تسجيل دخول).
drop function if exists public.amarsoft_entry_lag(date, date);
create function public.amarsoft_entry_lag(p_start date, p_end date)
returns table(branch_code text, invoices bigint, on_time bigint, same_day_late bigint, same_day_batch bigint, late bigint, unknown bigint,
              avg_late_days numeric, max_late_days integer, sessions bigint, usual_hour integer, last_added_at timestamptz,
              excused bigint, log_last timestamptz)
language plpgsql stable security definer set search_path to 'public'
as $function$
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
    select a.branch_code, x.trn_no is not null has_ev, x.late_days, public.entry_on_time(0, x.printed_ok, x.trn_date) printed_ok, x.run_size, x.run_late, x.run_id, x.added_at,
           x.trn_no is null and exists (select 1 from entry_outages o where o.status = 'approved' and o.branch_code = a.branch_code
                                          and o.day = a.invoice_date and (o.invoices is null or a.invoice_no = any(o.invoices))) exc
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
    count(*) filter (where not i.has_ev and not i.exc),
    round(avg(i.late_days) filter (where i.late_days > 0), 1),
    max(i.late_days),
    count(distinct i.run_id) filter (where i.late_days > 0 or (i.late_days = 0 and not i.printed_ok and i.run_size >= 3)),
    mode() within group (order by extract(hour from i.added_at at time zone 'Africa/Tripoli')::int) filter (where i.has_ev and not (i.late_days = 0 and i.printed_ok)),
    (select max(z.added_at) from e z where z.branch_code = i.branch_code),
    count(*) filter (where i.exc),
    (select max(d.at) from amarsoft_doc_events d where d.branch_code = i.branch_code)
  from inv i group by i.branch_code order by i.branch_code;
end $function$;
revoke all on function public.amarsoft_entry_lag(date, date) from public, anon;
grant execute on function public.amarsoft_entry_lag(date, date) to authenticated;

-- status: on_time / same_day (قبل ديسمبر: تسجّلت يومها بلا طباعة) / late (في يوم بعده) / excused / no_log.
-- run_size = كم فاتورة تسجّلت ورا بعض معاها (دفعة = 3 وفوق — غالباً من الورق).
drop function if exists public.amarsoft_entry_invoices(text, date, date);
create function public.amarsoft_entry_invoices(p_branch text, p_start date, p_end date)
returns table(invoice_no text, invoice_date date, invoice_time text, salesman text, added_at timestamptz, late_days integer,
              run_size bigint, status text, excuse text, customer text, grams numeric, value_ld numeric)
language plpgsql stable security definer set search_path to 'public'
as $function$
declare v_only text;
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor')) then
    if public.has_role(auth.uid(), 'manager') then
      select m.code into v_only from profiles p join amarsoft_branch_map m on m.branch_id = p.branch_id where p.id = auth.uid();
    end if;
    if v_only is null or v_only <> p_branch then raise exception 'admins only'; end if;
  end if;
  return query
  with e as (select * from public._amarsoft_entry() z where z.branch_code = p_branch)
  select a.invoice_no, a.invoice_date, a.invoice_time, coalesce(sm.name, nullif(a.sman, ''), '—'), x.added_at, x.late_days, x.run_size,
    case when x.trn_no is not null then
           case when x.late_days > 0 then 'late' when public.entry_on_time(0, x.printed_ok, x.trn_date) then 'on_time' else 'same_day' end
         when o.id is not null then 'excused' else 'no_log' end,
    o.reason, nullif(btrim(coalesce(a.details->>'customer', '')), ''), round(nullif(a.details->>'grams', '')::numeric, 2),
    round(a.net_dirhams / 1000.0, 0)
  from amarsoft_invoices a
  left join e x on x.trn_no = a.invoice_no and x.trn_date = a.invoice_date
  left join amarsoft_salesmen sm on sm.branch_code = a.branch_code and sm.sman = coalesce(a.sman, '')
  left join entry_outages o on x.trn_no is null and o.status = 'approved' and o.branch_code = a.branch_code and o.day = a.invoice_date
                            and (o.invoices is null or a.invoice_no = any(o.invoices))
  where a.branch_code = p_branch and a.kind = 'sale' and a.invoice_date between p_start and p_end
  order by a.invoice_date desc, a.invoice_no desc;
end $function$;
revoke all on function public.amarsoft_entry_invoices(text, date, date) from public, anon;
grant execute on function public.amarsoft_entry_invoices(text, date, date) to authenticated;
