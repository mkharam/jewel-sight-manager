-- «المنظومة طاحت» بالفاتورة بدل اليوم كامل (المالك: ظلم ينحسب يوم كامل وفيه فواتير تسجّلت في وقتها).
-- entry_outages.invoices = الفواتير المختارة؛ null = اليوم كامل (تبليغ الإدارة القديم). المشرف يختار من
-- «الفواتير اللي فيها شك» بس. موافقة الإدارة على يوم مقترح وحده = فواتيره المشكوك فيها بس.
alter table public.entry_outages add column if not exists invoices text[];

-- 1) الحسبة: تتجاهل الفواتير المختارة بس (ولا اليوم كامل لو invoices فاضية).
do $$
declare
  v_def text := pg_get_functiondef('public._amarsoft_entry()'::regprocedure);
  v_old text := $s$o.status = 'approved' and o.branch_code = z.branch_code and o.day = z.trn_date);$s$;
  v_new text := $s$o.status = 'approved' and o.branch_code = z.branch_code and o.day = z.trn_date
                      and (o.invoices is null or z.trn_no = any(o.invoices)));$s$;
begin
  if position(v_old in v_def) = 0 then raise exception '_amarsoft_entry: snippet missing'; end if;
  execute replace(v_def, v_old, v_new);
end $$;

-- 2) الفواتير المشكوك فيها + هل اختاروها.
drop function if exists public.entry_outage_suspects(date, date);
create function public.entry_outage_suspects(p_from date, p_to date)
returns table(branch_code text, day date, trn_no text, invoice_time text, added_at timestamptz, salesman text, late boolean, status text, picked boolean)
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
         coalesce(sm.name, nullif(i.sman, ''), '—'), x.late, o.status,
         (o.id is not null and (o.invoices is null or x.trn_no = any(o.invoices)))
  from sus x
  left join amarsoft_invoices i on i.branch_code = x.branch_code and i.invoice_no = x.trn_no and i.invoice_date = x.trn_date and i.kind = 'sale'
  left join amarsoft_salesmen sm on sm.branch_code = x.branch_code and sm.sman = coalesce(i.sman, '')
  left join entry_outages o on o.branch_code = x.branch_code and o.day = x.trn_date
  where x.n_day >= 2
  order by x.trn_date desc, x.branch_code, x.added_at;
end $function$;
revoke all on function public.entry_outage_suspects(date, date) from public, anon;
grant execute on function public.entry_outage_suspects(date, date) to authenticated;

-- 3) التبليغ: المشرف لازم يختار فواتير من المشكوك فيها في فرعه ونفس اليوم. الإدارة بلا فواتير = اليوم كامل.
drop function if exists public.entry_outage_report(date, text, text);
create function public.entry_outage_report(p_day date, p_note text default null, p_branch text default null, p_invoices text[] default null)
returns text
language plpgsql security definer set search_path = public
as $function$
declare
  v_admin boolean := public.has_role(auth.uid(), 'admin');
  v_today date := (now() at time zone 'Africa/Tripoli')::date;
  v_branch text;
  v_status text;
  v_inv text[];
begin
  if auth.uid() is null then raise exception 'سجّل دخول أول'; end if;
  if not (v_admin or public.has_role(auth.uid(), 'manager') or public.has_role(auth.uid(), 'supervisor')) then
    raise exception 'التبليغ للمشرف بس — قول لمشرف فرعك';
  end if;
  if v_admin and p_branch is not null then
    v_branch := p_branch;
  else
    select b.code into v_branch from profiles p join branches b on b.id = p.branch_id where p.id = auth.uid();
  end if;
  if v_branch is null then raise exception 'حسابك مش مربوط بفرع — اسأل الإدارة'; end if;
  if p_day is null or p_day > v_today or (not v_admin and p_day < v_today - 7) then
    raise exception 'اختار يوم من آخر 7 أيام';
  end if;
  if p_invoices is not null or not v_admin then
    select array_agg(distinct s.trn_no order by s.trn_no) into v_inv
    from public.entry_outage_suspects(p_day - 7, v_today) s
    where s.branch_code = v_branch and s.day = p_day and s.trn_no = any(coalesce(p_invoices, '{}'));
    if v_inv is null then raise exception 'اختار الفواتير اللي فيها شك'; end if;
  end if;
  insert into entry_outages (branch_code, day, note, status, source, reported_by, decided_by, decided_at, invoices)
  values (v_branch, p_day, nullif(left(btrim(coalesce(p_note, '')), 300), ''),
          case when v_admin then 'approved' else 'pending' end, 'report', auth.uid(),
          case when v_admin then auth.uid() end, case when v_admin then now() end, v_inv)
  on conflict (branch_code, day) do update
    set note = coalesce(excluded.note, entry_outages.note),
        invoices = case when v_admin or entry_outages.status = 'pending' then excluded.invoices else entry_outages.invoices end,
        reported_by = case when entry_outages.reported_by is null then excluded.reported_by else entry_outages.reported_by end,
        status = case when v_admin then 'approved' else entry_outages.status end,
        decided_by = case when v_admin then auth.uid() else entry_outages.decided_by end,
        decided_at = case when v_admin then now() else entry_outages.decided_at end
  returning status into v_status;
  return v_status;
end $function$;
revoke all on function public.entry_outage_report(date, text, text, text[]) from public, anon;
grant execute on function public.entry_outage_report(date, text, text, text[]) to authenticated;

-- 4) موافقة الإدارة على يوم مقترح وحده (بلا تبليغ): فواتيره المشكوك فيها بس، مش اليوم كامل.
create or replace function public.entry_outage_decide(p_branch text, p_day date, p_approve boolean)
returns void
language plpgsql security definer set search_path = public
as $function$
declare v_inv text[];
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'للإدارة بس'; end if;
  select array_agg(s.trn_no order by s.trn_no) into v_inv
  from public.entry_outage_suspects(p_day - 7, (now() at time zone 'Africa/Tripoli')::date) s where s.branch_code = p_branch and s.day = p_day;
  insert into entry_outages (branch_code, day, status, source, decided_by, decided_at, invoices)
  values (p_branch, p_day, case when p_approve then 'approved' else 'rejected' end, 'auto', auth.uid(), now(), v_inv)
  on conflict (branch_code, day) do update
    set status = excluded.status, decided_by = excluded.decided_by, decided_at = excluded.decided_at;
end $function$;

-- 5) قائمة الإدارة: كم فاتورة اختاروا (null = اليوم كامل).
drop function if exists public.entry_outage_days(date, date);
create function public.entry_outage_days(p_from date, p_to date)
returns table(branch_code text, day date, invoices bigint, late bigint, batched bigint, status text, source text, note text, picked integer)
language plpgsql stable security definer set search_path = public
as $function$
#variable_conflict use_column
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'للإدارة بس'; end if;
  return query
  with ev as (
    select e.branch_code, e.trn_no, e.trn_date, min(e.at) filter (where e.status = 'A') added_at
    from amarsoft_doc_events e
    where e.trn_type = 'RSL' and e.status = 'A' and e.trn_date between p_from and p_to
    group by 1, 2, 3
  ), g as (
    select ev.*, ((ev.added_at at time zone 'Africa/Tripoli')::date > ev.trn_date) late,
           case when lag(ev.added_at) over w is null or ev.added_at - lag(ev.added_at) over w > interval '2 minutes' then 1 else 0 end brk
    from ev window w as (partition by ev.branch_code order by ev.added_at)
  ), r as (
    select g.*, sum(g.brk) over (partition by g.branch_code order by g.added_at rows unbounded preceding) rid from g
  ), s as (
    select r.*, count(*) over (partition by r.branch_code, r.rid) run_size from r
  ), d as (
    select s.branch_code, s.trn_date as day, count(*) invoices, count(*) filter (where s.late) late,
           count(*) filter (where s.run_size >= 3 and not s.late) batched
    from s group by 1, 2
  )
  select coalesce(d.branch_code, o.branch_code), coalesce(d.day, o.day), coalesce(d.invoices, 0), coalesce(d.late, 0), coalesce(d.batched, 0),
         o.status, o.source, o.note, cardinality(o.invoices)
  from d full join (select x.* from entry_outages x where x.day between p_from and p_to) o on o.branch_code = d.branch_code and o.day = d.day
  where o.id is not null or d.late + d.batched >= 2
  order by 2 desc, 1;
end $function$;
revoke all on function public.entry_outage_days(date, date) from public, anon;
grant execute on function public.entry_outage_days(date, date) to authenticated;

-- 6) المالك: التبليغ اللي جرّبه من حساب علي (الجرابة، 11 ديسمبر) يتلغى.
delete from public.entry_outages
where branch_code = '03' and day = '2026-12-11' and status = 'pending' and source = 'report'
  and reported_by = (select id from public.profiles where full_name = 'علي');
