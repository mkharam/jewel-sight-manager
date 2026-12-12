-- «المنظومة طاحت»: في بعض الفروع أمارسوفت يفصل، فيكتبوا في الورق ويدخّلوا الفواتير بعدين — هذا يطيّح «في وقتها»
-- عليهم بلا ذنب. الحل:
--   * أي واحد عنده حساب في فرع يبلّغ «المنظومة طاحت يوم كذا» (لين 7 أيام لورا) — يستنى موافقة الإدارة.
--   * الإدارة تشوف اقتراحات وحدها: أيام فيها فواتير دخلت بعد يومها ولا مع بعض (3 وفوق ورا بعض).
--   * اليوم اللي توافق عليه الإدارة: فواتيره (بتاريخ الفاتورة — وقتها في أمارسوفت وقت الإدخال، التاريخ بس صحيح)
--     ما تنحسبش في «في وقتها» لا ليهم ولا عليهم — _amarsoft_entry ما يرجّعهمش، فكل الحسبات (الجوايز، المتصدرين،
--     الأرقام، المشاكل) تتجاهلهم وحدها.
create table if not exists public.entry_outages (
  id uuid primary key default gen_random_uuid(),
  branch_code text not null,
  day date not null,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  source text not null default 'report' check (source in ('report', 'auto')),
  reported_by uuid references auth.users(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (branch_code, day)
);
alter table public.entry_outages enable row level security;
drop policy if exists entry_outages_read on public.entry_outages;
create policy entry_outages_read on public.entry_outages for select to authenticated
  using (public.has_role(auth.uid(), 'admin')
         or branch_code = (select b.code from profiles p join branches b on b.id = p.branch_id where p.id = auth.uid()));
revoke insert, update, delete on public.entry_outages from anon, authenticated;

-- الفاتورة في يوم «المنظومة طاحت» (موافق عليه) ما ترجعش — كأن وقت إدخالها مش معروف.
create or replace function public._amarsoft_entry()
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
  ), z as (
    select r.branch_code, r.trn_no, r.trn_date, r.added_at, r.printed_at, trim(r.machine) machine, r.late,
           coalesce(r.printed_at between r.added_at - interval '1 minute' and r.added_at + interval '10 minutes', false) printed_ok,
           r.rid, count(*) over p run_size, count(*) filter (where r.late > 0) over p run_late
    from r window p as (partition by r.branch_code, r.rid)
  )
  select z.* from z
  where not exists (select 1 from entry_outages o where o.status = 'approved' and o.branch_code = z.branch_code and o.day = z.trn_date);
$$;
revoke all on function public._amarsoft_entry() from public, anon, authenticated;

-- تبليغ: الموظف/المشرف لفرعه (لين 7 أيام لورا)، والإدارة لأي فرع (وموافق عليه على طول).
create or replace function public.entry_outage_report(p_day date, p_note text default null, p_branch text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean := public.has_role(auth.uid(), 'admin');
  v_today date := (now() at time zone 'Africa/Tripoli')::date;
  v_branch text;
  v_status text;
begin
  if auth.uid() is null then raise exception 'سجّل دخول أول'; end if;
  if v_admin and p_branch is not null then
    v_branch := p_branch;
  else
    select b.code into v_branch from profiles p join branches b on b.id = p.branch_id where p.id = auth.uid();
  end if;
  if v_branch is null then raise exception 'حسابك مش مربوط بفرع — اسأل الإدارة'; end if;
  if p_day is null or p_day > v_today or (not v_admin and p_day < v_today - 7) then
    raise exception 'اختار يوم من آخر 7 أيام';
  end if;
  insert into entry_outages (branch_code, day, note, status, source, reported_by, decided_by, decided_at)
  values (v_branch, p_day, nullif(left(btrim(coalesce(p_note, '')), 300), ''),
          case when v_admin then 'approved' else 'pending' end, 'report', auth.uid(),
          case when v_admin then auth.uid() end, case when v_admin then now() end)
  on conflict (branch_code, day) do update
    set note = coalesce(excluded.note, entry_outages.note),
        status = case when v_admin then 'approved' else entry_outages.status end,
        decided_by = case when v_admin then auth.uid() else entry_outages.decided_by end,
        decided_at = case when v_admin then now() else entry_outages.decided_at end
  returning status into v_status;
  return v_status;
end $$;
revoke all on function public.entry_outage_report(date, text, text) from public, anon;
grant execute on function public.entry_outage_report(date, text, text) to authenticated;

-- موافقة ولا رفض (الإدارة) — على تبليغ ولا على اقتراح.
create or replace function public.entry_outage_decide(p_branch text, p_day date, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'للإدارة بس'; end if;
  insert into entry_outages (branch_code, day, status, source, decided_by, decided_at)
  values (p_branch, p_day, case when p_approve then 'approved' else 'rejected' end, 'auto', auth.uid(), now())
  on conflict (branch_code, day) do update
    set status = excluded.status, decided_by = excluded.decided_by, decided_at = excluded.decided_at;
end $$;
revoke all on function public.entry_outage_decide(text, date, boolean) from public, anon;
grant execute on function public.entry_outage_decide(text, date, boolean) to authenticated;

-- الأيام اللي تستنى قرار (الإدارة): التبليغات، وأيام فيها فواتير دخلت بعد يومها ولا مع بعض (2 وفوق).
-- الحسبة على الأحداث نفسها (مش _amarsoft_entry) باش اليوم الموافق عليه يبان برضو بأرقامه.
create or replace function public.entry_outage_days(p_from date, p_to date)
returns table (branch_code text, day date, invoices bigint, late bigint, batched bigint, status text, source text, note text)
language plpgsql stable security definer set search_path = public as $$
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
         o.status, o.source, o.note
  from d full join (select x.* from entry_outages x where x.day between p_from and p_to) o on o.branch_code = d.branch_code and o.day = d.day
  where o.id is not null or d.late + d.batched >= 2
  order by 2 desc, 1;
end $$;
revoke all on function public.entry_outage_days(date, date) from public, anon;
grant execute on function public.entry_outage_days(date, date) to authenticated;
