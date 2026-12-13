-- 1) السبب في التبليغ: «المنظومة طاحت» ولا «بضاعة بلا كود» (زي بضاعة العيد — اللي يدير الكودات يدور على
--    الفروع ويسجّلها بعدين من الورق، والفرع مش ذنبه) ولا سبب ثاني. نفس الحسبة: الفواتير الموافق عليها ما تنحسبش.
--    مبني على 20261212180000 (بالفاتورة) — يزيد p_reason بس.
-- 2) award_extras.manager: المشرف المريض (غازي) ياخذ برضو من «أحسن مشرف» لو اللي مكانه ربحها بأرقام فرعه.
alter table public.entry_outages add column if not exists reason text not null default 'down';
alter table public.entry_outages drop constraint if exists entry_outages_reason_check;
alter table public.entry_outages add constraint entry_outages_reason_check check (reason in ('down', 'nocode', 'other'));
alter table public.award_extras add column if not exists manager boolean not null default false;
update public.award_extras set manager = true where sman = '01' and name like 'غازي%';

drop function if exists public.entry_outage_report(date, text, text, text);
drop function if exists public.entry_outage_report(date, text, text, text[]);
create function public.entry_outage_report(p_day date, p_note text default null, p_branch text default null, p_invoices text[] default null, p_reason text default 'down')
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
  if p_reason is null or p_reason not in ('down', 'nocode', 'other') then raise exception 'سبب غلط'; end if;
  insert into entry_outages (branch_code, day, reason, note, status, source, reported_by, decided_by, decided_at, invoices)
  values (v_branch, p_day, p_reason, nullif(left(btrim(coalesce(p_note, '')), 300), ''),
          case when v_admin then 'approved' else 'pending' end, 'report', auth.uid(),
          case when v_admin then auth.uid() end, case when v_admin then now() end, v_inv)
  on conflict (branch_code, day) do update
    set note = coalesce(excluded.note, entry_outages.note), reason = excluded.reason,
        invoices = case when v_admin or entry_outages.status = 'pending' then excluded.invoices else entry_outages.invoices end,
        reported_by = case when entry_outages.reported_by is null then excluded.reported_by else entry_outages.reported_by end,
        status = case when v_admin then 'approved' else entry_outages.status end,
        decided_by = case when v_admin then auth.uid() else entry_outages.decided_by end,
        decided_at = case when v_admin then now() else entry_outages.decided_at end
  returning status into v_status;
  return v_status;
end $function$;
revoke all on function public.entry_outage_report(date, text, text, text[], text) from public, anon;
grant execute on function public.entry_outage_report(date, text, text, text[], text) to authenticated;

drop function if exists public.entry_outage_days(date, date);
create function public.entry_outage_days(p_from date, p_to date)
returns table(branch_code text, day date, invoices bigint, late bigint, batched bigint, status text, source text, note text, picked integer, reason text)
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
         o.status, o.source, o.note, cardinality(o.invoices), o.reason
  from d full join (select x.* from entry_outages x where x.day between p_from and p_to) o on o.branch_code = d.branch_code and o.day = d.day
  where o.id is not null or d.late + d.batched >= 2
  order by 2 desc, 1;
end $function$;
revoke all on function public.entry_outage_days(date, date) from public, anon;
grant execute on function public.entry_outage_days(date, date) to authenticated;

