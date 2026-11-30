-- «الفواتير في وقتها» دخلت في تقييم المشرفين والفروع: مشرف الفرع يشوف نسبة فرعه هو بس
-- (المدير العام والمشرف العام: كل الفروع زي قبل).
create or replace function public.amarsoft_entry_lag(p_start date, p_end date)
returns table (branch_code text, invoices bigint, on_time bigint, same_day_batch bigint, late bigint, unknown bigint,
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
    select a.branch_code, x.trn_no is not null has_ev, x.late_days, x.run_size, x.run_id, x.added_at
    from amarsoft_invoices a
    left join e x on x.branch_code = a.branch_code and x.trn_no = a.invoice_no and x.trn_date = a.invoice_date
    where a.kind = 'sale' and a.invoice_date between p_start and p_end
      and (v_only is null or a.branch_code = v_only)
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
