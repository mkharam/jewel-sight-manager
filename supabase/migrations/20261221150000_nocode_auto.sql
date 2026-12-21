-- القطعة تكوّدت بعد البيع = تنحسب في وقتها وحدها (المالك: «خليها تنحسب وحدها»). الفاتورة اللي فيها قطعة دخلت المخزون
-- (received_on) بعد يوم البيع انباعت قبل ما يكون عندها باركود — زي بضاعة المورد بلعيد الوحيشي في نوفمبر 2026: باعوها في
-- الورق واستنوا الباركودات. نوفمبر–ديسمبر: 46 فاتورة هكي، كلها متأخرة. بلا تبليغ ولا موافقة — نفس «بضاعة بلا كود».
-- التفاصيل: excuse = 'nocode_auto'.
create or replace function public._amarsoft_entry()
returns table(branch_code text, trn_no text, trn_date date, added_at timestamptz, printed_at timestamptz, machine text,
              late_days integer, printed_ok boolean, run_id bigint, run_size bigint, run_late bigint)
language sql stable security definer set search_path to 'public'
as $function$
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
  ), z as (
    select r.branch_code, r.trn_no, r.trn_date, r.added_at, r.printed_at, trim(r.machine) machine, r.late,
           coalesce(r.printed_at between r.added_at - interval '1 minute' and r.added_at + interval '10 minutes', false) printed_ok,
           r.rid, count(*) over p run_size, count(*) filter (where r.late > 0) over p run_late
    from r window p as (partition by r.branch_code, r.rid)
  ), f as (
    select a.branch_code, a.invoice_no trn_no, a.invoice_date trn_date, a.first_seen_at added_at, null::timestamptz printed_at, '~'::text machine,
           greatest((((a.first_seen_at - interval '30 minutes') at time zone 'Africa/Tripoli')::date - a.invoice_date), 0)::int late,
           false printed_ok, -a.id rid, 1::bigint run_size,
           (((a.first_seen_at - interval '30 minutes') at time zone 'Africa/Tripoli')::date > a.invoice_date)::int::bigint run_late
    from amarsoft_invoices a
    where a.kind = 'sale' and a.invoice_date >= date '2026-12-01' and a.first_seen_at is not null
      and not exists (select 1 from ev where ev.branch_code = a.branch_code and ev.trn_no = a.invoice_no and ev.trn_date = a.invoice_date)
  ), u as (select * from z union all select * from f)
  , nc as (
    -- انباعت قبل ما يكون عندها كود: فيها قطعة دخلت المخزون بعد يوم البيع (القطعة تكوّدت بعدين).
    select distinct a.branch_code, a.invoice_no, a.invoice_date
    from amarsoft_invoices a cross join jsonb_array_elements(a.items) it
    join amarsoft_stock s on s.branch_code = a.branch_code and s.tag = it->>'tag'
    where a.kind = 'sale' and a.invoice_date >= date '2026-10-01' and s.received_on > a.invoice_date
  ), o as (
    select u.*, case when nc.invoice_no is not null then 'nocode' else
             (select x.reason from entry_outages x where x.status = 'approved' and x.branch_code = u.branch_code and x.day = u.trn_date
                and (x.invoices is null or u.trn_no = any(x.invoices)) limit 1) end reason
    from u left join nc on nc.branch_code = u.branch_code and nc.invoice_no = u.trn_no and nc.invoice_date = u.trn_date
  )
  -- «بضاعة بلا كود» الموافق عليها = في وقتها (كتبوها في الورق لين جت الكودات — دارو الصح). الأسباب الثانية ما تنحسبش.
  select o.branch_code, o.trn_no, o.trn_date, o.added_at, o.printed_at, o.machine,
         case when o.reason = 'nocode' then 0 else o.late end, o.printed_ok or coalesce(o.reason = 'nocode', false),
         o.rid, o.run_size, case when o.reason = 'nocode' then 0 else o.run_late end
  from o where o.reason is null or o.reason = 'nocode';
$function$;
revoke all on function public._amarsoft_entry() from public, anon, authenticated;

drop function if exists public.amarsoft_entry_invoices(text, date, date);
create function public.amarsoft_entry_invoices(p_branch text, p_start date, p_end date)
returns table(invoice_no text, invoice_date date, invoice_time text, salesman text, added_at timestamptz, late_days integer,
              run_size bigint, status text, excuse text, customer text, grams numeric, value_ld numeric, from_arrival boolean)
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
    case when exists (select 1 from jsonb_array_elements(a.items) it join amarsoft_stock s on s.branch_code = a.branch_code
                      and s.tag = it->>'tag' where s.received_on > a.invoice_date) and a.invoice_date >= date '2026-10-01'
         then 'nocode_auto' else o.reason end, nullif(btrim(coalesce(a.details->>'customer', '')), ''), round(nullif(a.details->>'grams', '')::numeric, 2),
    round(a.net_dirhams / 1000.0, 0), coalesce(x.machine = '~', false)
  from amarsoft_invoices a
  left join e x on x.trn_no = a.invoice_no and x.trn_date = a.invoice_date
  left join amarsoft_salesmen sm on sm.branch_code = a.branch_code and sm.sman = coalesce(a.sman, '')
  left join entry_outages o on o.status = 'approved' and o.branch_code = a.branch_code and o.day = a.invoice_date
                            and (o.invoices is null or a.invoice_no = any(o.invoices))
  where a.branch_code = p_branch and a.kind = 'sale' and a.invoice_date between p_start and p_end
  order by a.invoice_date desc, a.invoice_no desc;
end $function$;
revoke all on function public.amarsoft_entry_invoices(text, date, date) from public, anon;
grant execute on function public.amarsoft_entry_invoices(text, date, date) to authenticated;

