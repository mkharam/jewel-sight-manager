-- «مستويات الزباين»: كانت تحسب بطاقة الولاء (المستويات) بس. توا تجيب زادة أصحاب بطاقة الأختام وبطاقة الهدايا
-- (other_cards: stamp / gift، والمحذوفة ما تنحسبش)، حتى اللي ما عندهمش بطاقة مستويات.
drop function if exists public.loyalty_levels();
create function public.loyalty_levels()
 returns table(phone9 text, full_name text, branch_code text, total_ld numeric, window_ld numeric, visits bigint, last_at timestamptz,
               deserved text, has_card boolean, card_level text, installed boolean, card_created timestamptz,
               other_cards text[], other_installed boolean)
 language plpgsql stable security definer set search_path to 'public'
as $function$
declare tpl int; stpl int; win int;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  select template_id, stamp_template_id into tpl, stpl from mstrmnd_sync_settings where id = 1;
  select window_months into win from loyalty_settings where id = 1;
  return query
  with inv as (
    select right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) p9, nullif(trim(a.details->>'customer'), '') customer,
           a.branch_code, a.sold_at, a.net_dirhams / 1000.0 * case when a.kind = 'return' then -1 else 1 end ld,
           (a.sold_at at time zone 'Africa/Tripoli')::date d
    from amarsoft_invoices a
    where a.kind in ('sale', 'return') and not a.is_deleted
      and length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
      and not public.amarsoft_internal_customer(a.details->>'customer')
      and a.branch_code not in (select code from amarsoft_branch_map where separate)
  ),
  per as (
    select inv.p9, (array_agg(customer order by sold_at desc) filter (where customer is not null))[1] customer,
           (select i2.branch_code from inv i2 where i2.p9 = inv.p9 group by i2.branch_code order by count(*) desc limit 1) bc,
           round(sum(ld)) total, round(sum(ld) filter (where sold_at >= now() - make_interval(months => coalesce(win, 12)))) wtotal,
           count(distinct d) filter (where ld > 0) days, max(sold_at) last_at
    from inv group by inv.p9
  ),
  mc as (
    select c.phone9, max(c.full_name) nm, bool_or(k->>'status' = 'installed') inst,
           (array_agg(public.loyalty_level_key(k->>'level') order by case public.loyalty_level_key(k->>'level') when 'gold' then 1 when 'silver' then 2 else 3 end))[1] lvl,
           min(c.created_at) created
    from mstrmnd_customers c, jsonb_array_elements(c.cards) k
    where c.phone9 is not null and (k->>'template_id')::int = tpl group by c.phone9
  ),
  oc as (
    select c.phone9, max(c.full_name) nm,
           array_agg(distinct case when (k->>'template_id')::int = stpl then 'stamp' else 'gift' end) kinds,
           bool_or(k->>'status' = 'installed') inst
    from mstrmnd_customers c, jsonb_array_elements(c.cards) k
    where c.phone9 is not null and (k->>'template_id')::int <> tpl and coalesce(k->>'status', '') <> 'deleted'
    group by c.phone9
  ),
  cb as (select x.customer_id, x.branch_code from mstrmnd_customer_branches() x),
  j as (
    select coalesce(per.p9, mc.phone9) p9, per.customer, per.bc, per.total, per.wtotal, per.days, per.last_at,
           mc.phone9 mc9, mc.nm mnm, mc.lvl, mc.inst, mc.created
    from per full join mc on mc.phone9 = per.p9
  )
  select coalesce(j.p9, oc.phone9), coalesce(j.customer, j.mnm, oc.nm, 'بلا اسم'),
         coalesce(j.bc, (select cb.branch_code from mstrmnd_customers c join cb on cb.customer_id = c.id
                         where c.phone9 = coalesce(j.mc9, oc.phone9) limit 1)),
         coalesce(j.total, 0), coalesce(j.wtotal, 0), coalesce(j.days, 0), j.last_at,
         (public.loyalty_tier_for(coalesce(j.wtotal, 0))).tier, j.mc9 is not null, j.lvl, coalesce(j.inst, false), j.created,
         coalesce(oc.kinds, '{}'::text[]), coalesce(oc.inst, false)
  from j full join oc on oc.phone9 = j.p9;
end $function$;
revoke all on function public.loyalty_levels() from public, anon;
grant execute on function public.loyalty_levels() to authenticated;
grant execute on function public.loyalty_levels() to service_role;
