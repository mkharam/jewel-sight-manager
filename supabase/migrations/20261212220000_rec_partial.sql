-- تسجيل الزبون بنسبة (ديسمبر 2026، المالك): اسم ورقم = فاتورة كاملة، رقم بس = ثلاث أرباع، اسم بس = ربع — باش ما يتظلمش
-- اللي الزبون رفض يعطيه رقمه. rec يقعد «اسم ورقم»، والجديد rec_name (اسم بس) و rec_phone (رقم بس) — النسبة في الواجهة.
drop function if exists public.leaderboard_quality(timestamptz, timestamptz);
create function public.leaderboard_quality(p_start timestamptz, p_end timestamptz)
returns table(branch_code text, sman text, salesman_name text, is_manager boolean, invoices bigint, rec bigint, cards bigint,
              customers bigint, returners bigint, on_time bigint, entry_known bigint, grams numeric, old_pieces bigint,
              pieces bigint, stock_old_share numeric, rec_name bigint, rec_phone bigint)
language plpgsql stable security definer set search_path to 'public'
as $function$
declare tpl int; stpl int;
begin
  if auth.uid() is null or not exists (select 1 from user_roles r where r.user_id = auth.uid()
                                          and r.role in ('admin', 'supervisor', 'manager', 'employee')) then
    raise exception 'not allowed';
  end if;
  select template_id, stamp_template_id into tpl, stpl from mstrmnd_sync_settings where id = 1;
  return query
  with inv as (
    select a.id, a.branch_code, a.sman, a.sold_at, a.invoice_no, a.invoice_date, a.items,
           nullif(btrim(coalesce(a.details->>'customer', '')), '') cname,
           case when length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
                then right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) end p9
    from amarsoft_invoices a
    where a.kind = 'sale' and not a.is_deleted and a.sman is not null and a.sold_at >= p_start and a.sold_at < p_end
      and a.branch_code not in (select code from amarsoft_branch_map where separate)
      and not public.amarsoft_is_store_sman(a.branch_code, a.sman)
      and not public.amarsoft_internal_customer(a.details->>'customer')
      and not exists (select 1 from amarsoft_salesmen s where s.branch_code = a.branch_code and s.sman = a.sman and s.shared)
  ),
  crd as (
    select c.phone9, bool_or((k->>'template_id')::int in (tpl, stpl)) has_card
    from mstrmnd_customers c, jsonb_array_elements(c.cards) k where c.phone9 is not null group by c.phone9
  ),
  first_buy as (
    select right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) p9, min(a.sold_at) first_at
    from amarsoft_invoices a where a.kind = 'sale' and not a.is_deleted and length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
    group by 1
  ),
  lines as (
    select i.branch_code, i.sman, i.sold_at, coalesce((it->>'grams')::numeric, 0) g, coalesce((it->>'pcs')::numeric, 1) pcs,
           (select min(s.received_on) from amarsoft_stock s where s.tag = it->>'tag' and it->>'tag' is not null) recv
    from inv i, jsonb_array_elements(i.items) it
  ),
  li as (
    select l.branch_code, l.sman, sum(l.g) grams, sum(l.pcs)::bigint pcs,
           sum(l.pcs) filter (where l.recv is not null and (l.sold_at at time zone 'Africa/Tripoli')::date - l.recv > 365)::bigint old_pieces
    from lines l group by 1, 2
  ),
  -- مخزون كل فرع أول الفترة: كم قطعة، وكم منها أكثر من سنة — القديم «على قد المخزون» لكل فرع.
  stk as (
    select s.branch_code, count(*) n,
           count(*) filter (where (p_start at time zone 'Africa/Tripoli')::date - s.received_on > 365) o
    from amarsoft_stock s
    where s.received_on < (p_start at time zone 'Africa/Tripoli')::date
      and (s.sold_on is null or s.sold_on >= (p_start at time zone 'Africa/Tripoli')::date)
    group by 1
  ),
  ent as (select * from public._amarsoft_entry())
  select i.branch_code, i.sman, max(coalesce(sm.name, i.sman)), bool_or(coalesce(sm.is_manager, false)),
         count(*),
         count(*) filter (where i.cname is not null and i.p9 is not null),
         count(*) filter (where c.has_card),
         count(distinct i.p9),
         count(distinct i.p9) filter (where f.first_at < i.sold_at),
         count(*) filter (where x.late_days = 0 and x.printed_ok),
         count(*) filter (where x.trn_no is not null),
         round(coalesce(max(li.grams), 0), 2),
         coalesce(max(li.old_pieces), 0),
         coalesce(max(li.pcs), 0),
         max(round(stk.o::numeric / nullif(stk.n, 0), 4)),
         count(*) filter (where i.cname is not null and i.p9 is null),
         count(*) filter (where i.cname is null and i.p9 is not null)
  from inv i
  left join crd c on c.phone9 = i.p9
  left join first_buy f on f.p9 = i.p9
  left join ent x on x.branch_code = i.branch_code and x.trn_no = i.invoice_no and x.trn_date = i.invoice_date
  left join amarsoft_salesmen sm on sm.branch_code = i.branch_code and sm.sman = i.sman
  left join li on li.branch_code = i.branch_code and li.sman = i.sman
  left join stk on stk.branch_code = i.branch_code
  group by i.branch_code, i.sman;
end $function$;

revoke all on function public.leaderboard_quality(timestamptz, timestamptz) from public, anon;
grant execute on function public.leaderboard_quality(timestamptz, timestamptz) to authenticated;

drop function if exists public.manager_team_rates(timestamptz, timestamptz);
create function public.manager_team_rates(p_start timestamptz, p_end timestamptz)
returns table(branch_code text, invoices bigint, rec bigint, cards bigint, on_time bigint, entry_known bigint, rec_name bigint, rec_phone bigint)
language plpgsql stable security definer set search_path = public
as $function$
declare tpl int; stpl int;
begin
  if auth.uid() is null or not exists (select 1 from user_roles r where r.user_id = auth.uid()
                                          and r.role in ('admin', 'supervisor', 'manager', 'employee')) then
    raise exception 'not allowed';
  end if;
  select template_id, stamp_template_id into tpl, stpl from mstrmnd_sync_settings where id = 1;
  return query
  with inv as (
    select a.branch_code, a.invoice_no, a.invoice_date,
           nullif(btrim(coalesce(a.details->>'customer', '')), '') cname,
           case when length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
                then right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) end p9
    from amarsoft_invoices a
    where a.kind = 'sale' and not a.is_deleted and a.sold_at >= p_start and a.sold_at < p_end
      and a.branch_code not in (select code from amarsoft_branch_map where separate)
      and not public.amarsoft_is_store_sman(a.branch_code, coalesce(a.sman, ''))
      and not public.amarsoft_internal_customer(a.details->>'customer')
      and not exists (select 1 from amarsoft_salesmen s where s.branch_code = a.branch_code and s.sman = coalesce(a.sman, '') and s.shared)
  ),
  crd as (
    select c.phone9, bool_or((k->>'template_id')::int in (tpl, stpl)) has_card
    from mstrmnd_customers c, jsonb_array_elements(c.cards) k where c.phone9 is not null group by c.phone9
  ),
  ent as (select * from public._amarsoft_entry())
  select i.branch_code, count(*),
         count(*) filter (where i.cname is not null and i.p9 is not null),
         count(*) filter (where c.has_card),
         count(*) filter (where x.late_days = 0 and x.printed_ok),
         count(*) filter (where x.trn_no is not null),
         count(*) filter (where i.cname is not null and i.p9 is null),
         count(*) filter (where i.cname is null and i.p9 is not null)
  from inv i
  left join crd c on c.phone9 = i.p9
  left join ent x on x.branch_code = i.branch_code and x.trn_no = i.invoice_no and x.trn_date = i.invoice_date
  group by i.branch_code;
end $function$;
revoke all on function public.manager_team_rates(timestamptz, timestamptz) from public, anon;
grant execute on function public.manager_team_rates(timestamptz, timestamptz) to authenticated;
