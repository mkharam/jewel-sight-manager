-- «المنظومة طاحت»: الفواتير اللي فيها شك (دخلت بعد يومها، ولا 3+ دخلت مع بعض في دقيقتين) — باش المشرف يشوفهم
-- ويختار اليوم. نفس حسبة entry_outage_days (الأيام اللي فيها 2+ فواتير مشكوك فيها). المشرف: فرعه وآخر 7 أيام.
-- بلا بيانات زباين: رقم الفاتورة ووقتها والبائع بس.
create or replace function public.entry_outage_suspects(p_from date, p_to date)
returns table(branch_code text, day date, trn_no text, invoice_time text, added_at timestamptz, salesman text, late boolean, status text)
language plpgsql stable security definer set search_path = public
as $function$
#variable_conflict use_column
declare
  v_admin boolean := public.has_role(auth.uid(), 'admin');
  v_today date := (now() at time zone 'Africa/Tripoli')::date;
  v_branch text;
  v_from date := p_from;
begin
  if not v_admin then
    if not (public.has_role(auth.uid(), 'manager') or public.has_role(auth.uid(), 'supervisor')) then
      raise exception 'للمشرف بس';
    end if;
    select b.code into v_branch from profiles p join branches b on b.id = p.branch_id where p.id = auth.uid();
    if v_branch is null then raise exception 'حسابك مش مربوط بفرع — اسأل الإدارة'; end if;
    v_from := greatest(p_from, v_today - 7);
  end if;
  return query
  with ev as (
    select e.branch_code, e.trn_no, e.trn_date, min(e.at) added_at
    from amarsoft_doc_events e
    where e.trn_type = 'RSL' and e.status = 'A' and e.trn_date between v_from and p_to
      and (v_branch is null or e.branch_code = v_branch)
    group by 1, 2, 3
  ), g as (
    select ev.*, ((ev.added_at at time zone 'Africa/Tripoli')::date > ev.trn_date) late,
           case when lag(ev.added_at) over w is null or ev.added_at - lag(ev.added_at) over w > interval '2 minutes' then 1 else 0 end brk
    from ev window w as (partition by ev.branch_code order by ev.added_at)
  ), r as (
    select g.*, sum(g.brk) over (partition by g.branch_code order by g.added_at rows unbounded preceding) rid from g
  ), s as (
    select r.*, count(*) over (partition by r.branch_code, r.rid) run_size from r
  ), sus as (
    select s.* , count(*) over (partition by s.branch_code, s.trn_date) n_day
    from s where s.late or s.run_size >= 3
  )
  select x.branch_code, x.trn_date, x.trn_no, i.invoice_time, x.added_at,
         coalesce(sm.name, nullif(i.sman, ''), '—'), x.late, o.status
  from sus x
  left join amarsoft_invoices i on i.branch_code = x.branch_code and i.invoice_no = x.trn_no and i.invoice_date = x.trn_date and i.kind = 'sale'
  left join amarsoft_salesmen sm on sm.branch_code = x.branch_code and sm.sman = coalesce(i.sman, '')
  left join entry_outages o on o.branch_code = x.branch_code and o.day = x.trn_date
  where x.n_day >= 2
  order by x.trn_date desc, x.branch_code, x.added_at;
end $function$;

revoke all on function public.entry_outage_suspects(date, date) from public, anon;
grant execute on function public.entry_outage_suspects(date, date) to authenticated;
