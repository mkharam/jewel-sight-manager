-- «فواتير الفرع» في الولاء: الموظف اللي طلّع بطاقة الزبون من «بطاقة جديدة» (آخر بطاقة طلعت لرقمه، mstrmnd_issued_cards)،
-- وهل هو نفسه بايع الفاتورة (حسابه مربوط بنفس رمز البايع في amarsoft_salesmen.profile_id). البطاقة اللي الزبون طلّعها
-- بروحه بالـQR ما عندهاش موظف (null).
drop function if exists public.loyalty_counter_invoices(text, integer);
create function public.loyalty_counter_invoices(p_branch text default null, p_limit integer default 15)
 returns table(invoice_id bigint, branch_code text, branch_name text, invoice_no text, kind text, sold_at timestamptz, net_ld numeric, grams numeric,
   discount_ld numeric, customer_name text, phone9 text, is_deleted boolean, has_card boolean, card_level text, card_installed boolean, pct_due numeric,
   stamps_now integer, rewards_unused integer, to_next numeric, on_card text, on_card_reason text, stamp_on_card text, tier_if_joined text,
   pct_if_joined numeric, has_stamp_card boolean, stamp_installed boolean, salesman text,
   card_issuer text, issuer_sold boolean)
 language plpgsql stable security definer set search_path to 'public'
as $function$
#variable_conflict use_column
declare allowed text[];
begin
  allowed := array(select c.code from public.loyalty_counter_branches() c where p_branch is null or c.code = p_branch);
  return query
  with s as (select * from mstrmnd_sync_settings where id = 1),
  inv as (
    select a.*, case when length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
                     then right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) end p9
    from amarsoft_invoices a
    where a.branch_code = any(allowed) and a.kind in ('sale', 'return') and a.sold_at > now() - interval '3 days'
      and not public.amarsoft_internal_customer(a.details->>'customer')
    order by a.sold_at desc
    limit least(greatest(p_limit, 1), 50)
  ),
  rw as (
    select i.*, m.full_name m_name,
           (select k from jsonb_array_elements(m.cards) k, s where (k->>'template_id')::int = s.template_id limit 1) lc,
           (select k from jsonb_array_elements(m.cards) k, s where (k->>'template_id')::int = s.stamp_template_id limit 1) sc
    from inv i
    left join lateral (select c.full_name, c.cards from mstrmnd_customers c where i.p9 is not null and c.phone9 = i.p9 limit 1) m on true
  )
  select r.id, r.branch_code, regexp_replace(coalesce(b.name, r.branch_code), '^\d+\s*-\s*', ''), r.invoice_no, r.kind,
         r.sold_at, r.net_dirhams / 1000.0, coalesce((r.details->>'grams')::numeric, 0),
         (coalesce((r.details->>'discount_dirhams')::numeric, 0)
          + coalesce((select sum((it->>'discount_dirhams')::numeric) from jsonb_array_elements(r.items) it), 0)) / 1000.0,
         coalesce(nullif(r.details->>'customer', ''), r.m_name), r.p9, r.is_deleted,
         r.lc is not null, nullif(trim(r.lc->>'level'), ''), r.lc->>'status' = 'installed',
         public.loyalty_card_pct_at(r.lc, r.sold_at, r.first_seen_at, r.id),
         (r.sc->>'stamps_now')::int, (r.sc->>'rewards_unused')::int, (r.lc->>'to_next')::numeric,
         l.status, l.reason, st.status, j.tier, j.pct,
         r.sc is not null, r.sc->>'status' = 'installed',
         coalesce(nullif(trim(sm.name), ''), nullif(trim(r.sman), '')),
         nullif(trim(ip.full_name), ''),
         case when ic.issued_by is null or r.sman is null
                or not exists (select 1 from amarsoft_salesmen x where x.profile_id = ic.issued_by) then null  -- حسابه مش مربوط ببايع: ما نعرفوش
              else exists (select 1 from amarsoft_salesmen x where x.profile_id = ic.issued_by and x.branch_code = r.branch_code and x.sman = r.sman) end
  from rw r
  cross join s
  left join amarsoft_branch_map bm on bm.code = r.branch_code
  left join branches b on b.id = bm.branch_id
  left join amarsoft_salesmen sm on sm.branch_code = r.branch_code and sm.sman = r.sman
  left join lateral (select x.issued_by from mstrmnd_issued_cards x where r.p9 is not null and x.phone9 = r.p9 order by x.created_at desc limit 1) ic on true
  left join profiles ip on ip.id = ic.issued_by
  left join mstrmnd_sync l on l.invoice_id = r.id and l.mode = 'live' and l.template_id = s.template_id
  left join mstrmnd_sync st on st.invoice_id = r.id and st.mode = 'live' and st.template_id = s.stamp_template_id
  left join lateral (
    select t.tier, t.pct from public.loyalty_tier_for((
      select coalesce(sum(x.net_dirhams), 0) / 1000.0 from amarsoft_invoices x
      where x.kind = 'sale' and not x.is_deleted and x.net_dirhams > 0 and x.sold_at < r.sold_at
        and right(regexp_replace(coalesce(x.details->>'phone', ''), '\D', '', 'g'), 9) = r.p9)) t
    where r.lc is null and r.p9 is not null
  ) j on true
  order by r.sold_at desc;
end $function$;
revoke all on function public.loyalty_counter_invoices(text, integer) from public, anon;
grant execute on function public.loyalty_counter_invoices(text, integer) to authenticated, service_role;
