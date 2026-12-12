-- «أحسن مشرف» (ديسمبر 2026): تحسّن فريق كل مشرف على الثلاث شهور اللي قبل. leaderboard_quality يحتاج البائع
-- (الفواتير قبل نوفمبر بلا sman)، فهذي نفس قواعده بالفرع: تسجيل الزبون (اسم ورقم)، بطاقة الولاء، والفاتورة في وقتها —
-- بلا الحساب المشترك والمحل والزباين الداخليين والفرع المنفصل. أعداد بس بالفرع (بلا بيانات زباين).
create or replace function public.manager_team_rates(p_start timestamptz, p_end timestamptz)
returns table(branch_code text, invoices bigint, rec bigint, cards bigint, on_time bigint, entry_known bigint)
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
         count(*) filter (where x.trn_no is not null)
  from inv i
  left join crd c on c.phone9 = i.p9
  left join ent x on x.branch_code = i.branch_code and x.trn_no = i.invoice_no and x.trn_date = i.invoice_date
  group by i.branch_code;
end $function$;
revoke all on function public.manager_team_rates(timestamptz, timestamptz) from public, anon;
grant execute on function public.manager_team_rates(timestamptz, timestamptz) to authenticated;
