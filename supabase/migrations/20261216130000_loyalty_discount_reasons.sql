-- للإدارة بس: فاتورة لزبون عنده بطاقة وما تسجّلش الخصم — هل البايع عطاه سعر جرام أقل بدل الخصم؟
-- سعر الفاتورة قدام السعر العادي في الفرع (وسيط سعر الجرام لنفس الصنف/الكود، آخر 30 يوم قبل الفاتورة).
create or replace function public.loyalty_discount_reasons(p_ids bigint[])
returns table(invoice_id bigint, rate_ld numeric, usual_ld numeric, below_pct numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  return query
  with ln as (
    select a.id, a.branch_code, a.sold_at, coalesce(it->>'code', '') code,
           coalesce((it->>'grams')::numeric, 0) g, coalesce((it->>'amount_dirhams')::numeric, 0) / 1000 amt
    from amarsoft_invoices a, jsonb_array_elements(a.items) it
    where a.id = any(p_ids[1:50]) and a.kind = 'sale'
  ), med as (
    select ln.*, (
      select percentile_cont(0.5) within group (order by (it2->>'rate_per_gram')::numeric)
      from amarsoft_invoices b, jsonb_array_elements(b.items) it2
      where b.branch_code = ln.branch_code and b.kind = 'sale' and not b.is_deleted and b.id <> ln.id
        and b.sold_at between ln.sold_at - interval '30 days' and ln.sold_at
        and coalesce(it2->>'code', '') = ln.code and (it2->>'rate_per_gram')::numeric > 0
    )::numeric m
    from ln where ln.g > 0
  )
  select med.id, round(sum(med.amt) / nullif(sum(med.g), 0), 0),
         round(sum(med.g * med.m) / nullif(sum(med.g) filter (where med.m is not null), 0), 0),
         round((1 - sum(med.amt) filter (where med.m is not null) / nullif(sum(med.g * med.m), 0)) * 100, 1)
  from med group by med.id;
end $$;
revoke execute on function public.loyalty_discount_reasons(bigint[]) from public, anon;
grant execute on function public.loyalty_discount_reasons(bigint[]) to authenticated;
