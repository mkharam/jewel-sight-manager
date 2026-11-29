-- صفحة الولاء: (1) كل زبون ومستواه اللي يستاهله من مشترياته، وعنده بطاقة ولا لا، ومستوى البطاقة يطابق ولا لا.
-- (2) كل بطاقة انصنعت: مين صنعها (لو من التطبيق)، وهل فيه فاتورة بيع لنفس الرقم — باش نعرفوا البطاقات المصنوعة بلا شراء.

-- مستوى البطاقة في MSTRMND بالعربي («فضي » فيها فراغ) ← gold / silver / bronze.
create or replace function public.loyalty_level_key(p text) returns text language sql immutable as $$
  select case trim(coalesce(p, '')) when 'ذهبي' then 'gold' when 'فضي' then 'silver' when 'برونزي' then 'bronze' else null end
$$;

create or replace function public.loyalty_levels()
returns table (phone9 text, full_name text, branch_code text, total_ld numeric, window_ld numeric, visits bigint, last_at timestamptz,
               deserved text, has_card boolean, card_level text, installed boolean, card_created timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare tpl int; win int;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  select template_id into tpl from mstrmnd_sync_settings where id = 1;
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
    select p9, (array_agg(customer order by sold_at desc) filter (where customer is not null))[1] customer,
           (select i2.branch_code from inv i2 where i2.p9 = inv.p9 group by i2.branch_code order by count(*) desc limit 1) bc,
           round(sum(ld)) total, round(sum(ld) filter (where sold_at >= now() - make_interval(months => coalesce(win, 12)))) wtotal,
           count(distinct d) filter (where ld > 0) days, max(sold_at) last_at
    from inv group by p9
  ),
  mc as (
    select c.phone9, max(c.full_name) nm, bool_or(k->>'status' = 'installed') inst,
           (array_agg(public.loyalty_level_key(k->>'level') order by case public.loyalty_level_key(k->>'level') when 'gold' then 1 when 'silver' then 2 else 3 end))[1] lvl, min(c.created_at) created
    from mstrmnd_customers c, jsonb_array_elements(c.cards) k
    where c.phone9 is not null and (k->>'template_id')::int = tpl group by c.phone9
  ),
  cb as (select x.customer_id, x.branch_code from mstrmnd_customer_branches() x)
  select coalesce(per.p9, mc.phone9), coalesce(per.customer, mc.nm, 'بلا اسم'),
         coalesce(per.bc, (select cb.branch_code from mstrmnd_customers c join cb on cb.customer_id = c.id where c.phone9 = mc.phone9 limit 1)),
         coalesce(per.total, 0), coalesce(per.wtotal, 0), coalesce(per.days, 0), per.last_at,
         (public.loyalty_tier_for(coalesce(per.wtotal, 0))).tier, mc.phone9 is not null, mc.lvl, coalesce(mc.inst, false), mc.created
  from per full join mc on mc.phone9 = per.p9;
end $$;
revoke all on function public.loyalty_levels() from public, anon;
grant execute on function public.loyalty_levels() to authenticated;

-- كل بطاقة (القالب الرئيسي) انصنعت في الفترة، ومين صنعها، وأول فاتورة بيع لنفس الرقم.
create or replace function public.loyalty_cards_audit(p_start timestamptz, p_end timestamptz)
returns table (customer_id text, full_name text, phone9 text, created_at timestamptz, branch_code text,
               via_app boolean, issued_by_name text, installed boolean,
               invoice_no text, invoice_at timestamptz, invoice_branch text, invoice_seller text,
               similar_cards bigint)
language plpgsql stable security definer set search_path = public as $$
declare tpl int;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  select template_id into tpl from mstrmnd_sync_settings where id = 1;
  return query
  with cards as (
    select c.id, c.full_name, c.phone9, c.created_at, bool_or(k->>'status' = 'installed') inst
    from mstrmnd_customers c, jsonb_array_elements(c.cards) k
    where (k->>'template_id')::int = tpl and c.created_at >= p_start and c.created_at < p_end
    group by c.id, c.full_name, c.phone9, c.created_at
  ),
  cb as (select x.customer_id, x.branch_code from mstrmnd_customer_branches() x)
  select k.id, k.full_name, k.phone9, k.created_at,
         coalesce(i.branch_code, inv.branch_code, (select cb.branch_code from cb where cb.customer_id = k.id limit 1)),
         i.id is not null, coalesce(p.full_name, case when i.id is not null then 'حساب غير معروف' end), k.inst,
         inv.invoice_no, inv.sold_at, inv.branch_code, inv.seller,
         (select count(*) from mstrmnd_customers o where o.id <> k.id and trim(o.full_name) = trim(k.full_name)
            and abs(extract(epoch from o.created_at - k.created_at)) < 7 * 86400)
  from cards k
  left join lateral (select x.* from mstrmnd_issued_cards x where x.phone9 = k.phone9
                     and abs(extract(epoch from x.created_at - k.created_at)) < 3600 order by x.created_at limit 1) i on true
  left join profiles p on p.id = i.issued_by
  left join lateral (
    select a.invoice_no, a.sold_at, a.branch_code, coalesce(sm.name, a.sman) seller
    from amarsoft_invoices a left join amarsoft_salesmen sm on sm.branch_code = a.branch_code and sm.sman = a.sman
    where a.kind = 'sale' and not a.is_deleted and a.sold_at >= k.created_at - interval '1 day'
      and right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) = k.phone9
    order by a.sold_at limit 1) inv on true
  order by k.created_at desc;
end $$;
revoke all on function public.loyalty_cards_audit(timestamptz, timestamptz) from public, anon;
grant execute on function public.loyalty_cards_audit(timestamptz, timestamptz) to authenticated;
