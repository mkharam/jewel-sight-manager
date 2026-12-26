-- «نتيجة العرض»: + holders = كل اللي بطاقتهم مركّبة توا ومتى ركّبوها (باش كل إشعار ينفتح على أسماء اللي وصلهم)، وآخر فرع شروا منه.
create or replace function public.loyalty_promo_report(p_promo bigint)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare p loyalty_promos; s timestamptz; e timestamptz; res jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then return null; end if;
  select * into p from loyalty_promos where id = p_promo;
  if not found then return null; end if;
  s := p.starts_at; e := least(p.ends_at, now());
  with c as materialized (
    select m.id cid, m.full_name, m.phone9, k card, to_timestamp((k->>'card_created')::bigint) made,
           coalesce((select min(t.created_at) from mstrmnd_transactions t where t.customer_id::text = m.id::text and t.template_id::text = '908119' and t.operation = 'Card installed'),
                    case when k->>'status' = 'installed' then to_timestamp((k->>'card_created')::bigint) end) inst
    from mstrmnd_customers m cross join lateral (select x k from jsonb_array_elements(m.cards) x where (x->>'template_id')::int = 908119 limit 1) q
  ), inv as materialized (
    select a.id, a.branch_code, a.invoice_no, a.net_dirhams / 1000.0 ld, a.sold_at, a.first_seen_at, coalesce((a.details->>'grams')::numeric, 0) grams,
           (coalesce((a.details->>'discount_dirhams')::numeric, 0)
            + coalesce((select sum((it->>'discount_dirhams')::numeric) from jsonb_array_elements(a.items) it), 0)) / 1000.0 disc,
           right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) p9
    from amarsoft_invoices a
    where a.kind = 'sale' and not a.is_deleted and a.sold_at < e and a.sold_at >= s - (e - s)
      and not public.amarsoft_internal_customer(a.details->>'customer')
  ), j as (select i.*, c.cid, c.full_name, c.card, c.made, c.inst from inv i left join c on c.phone9 = i.p9 and length(i.p9) = 9)
  select jsonb_build_object(
    'start', s, 'end', e,
    'installed_before', (select count(*) from c where inst < s), 'installed_now', (select count(*) from c where inst < e and card->>'status' = 'installed'),
    'new_cards', (select count(*) from c where made >= s and made < e),
    'sales', (select count(*) from inv where sold_at >= s), 'sales_ld', (select coalesce(sum(ld), 0) from inv where sold_at >= s),
    'prev_sales', (select count(*) from inv where sold_at < s), 'prev_sales_ld', (select coalesce(sum(ld), 0) from inv where sold_at < s),
    'no_phone', (select count(*) from inv where sold_at >= s and length(p9) < 9),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('cid', cid, 'name', full_name, 'phone9', p9, 'serial', card->>'serial',
        'made', made, 'inst', inst, 'status', card->>'status', 'invoice_id', id, 'branch_code', branch_code, 'invoice_no', invoice_no,
        'sold_at', sold_at, 'ld', ld, 'grams', grams, 'disc', disc) order by sold_at desc) from j where cid is not null and sold_at >= s), '[]'::jsonb),
    'holders', coalesce((select jsonb_agg(jsonb_build_object('cid', cid, 'name', full_name, 'phone9', phone9, 'inst', inst, 'branch_code', lb.branch_code) order by full_name)
        from c left join lateral (select a.branch_code from amarsoft_invoices a
          where a.kind = 'sale' and not a.is_deleted and length(c.phone9) = 9
            and right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) = c.phone9
          order by a.sold_at desc limit 1) lb on true
        where card->>'status' = 'installed' and inst is not null), '[]'::jsonb)
  ) into res;
  return res;
end $function$;
revoke all on function public.loyalty_promo_report(bigint) from public, anon;
grant execute on function public.loyalty_promo_report(bigint) to authenticated, service_role;
