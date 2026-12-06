-- «زباين الفرع» (صفحة الولاء، كل الموظفين): كل فرع يشوف زباينه اللي عندهم بطاقة وبطاقاتهم، باش يلقى الزبون
-- حتى لو نسي الاسم اللي سجّل بيه ولا الرقم: يدوّر بجزء من الاسم، كم رقم من التليفون، ولا الأسماء اللي في فواتيره.
-- الفرع = الفرع اللي طلّع البطاقة ولا اللي يشري منه أكثر. المشرف والإدارة: كل الفروع. اللي بلا فرع معروف تبان للكل.
create or replace function public.loyalty_branch_customers()
returns table(
  customer_id text, full_name text, phone9 text, branch_code text, used_code text, office boolean, card_created timestamptz,
  lvl_level text, lvl_pct numeric, lvl_purchases numeric, lvl_to_next numeric, lvl_status text,
  stamp_now int, stamp_rewards int, stamp_status text,
  invoices bigint, spend_ld numeric, last_at timestamptz, last_branch text, inv_names text[]
)
language sql stable security definer set search_path to 'public'
as $$
  with mine as (select code from public.loyalty_counter_branches()),
  lead as (select count(*) > 1 v from mine),
  st as (select template_id tpl, stamp_template_id stpl from mstrmnd_sync_settings where id = 1),
  cb as (select * from public.mstrmnd_customer_branches_all()),
  inv as (
    select right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) p9,
           count(*) filter (where a.kind = 'sale') n,
           round(sum(case when a.kind = 'return' then -1 else 1 end * a.net_dirhams) / 1000.0) spend,
           max(a.sold_at) filter (where a.kind = 'sale') last_at,
           (array_agg(a.branch_code order by a.sold_at desc) filter (where a.kind = 'sale'))[1] last_branch,
           array_remove(array_agg(distinct nullif(btrim(a.details->>'customer'), '')), null) names
    from amarsoft_invoices a
    where not a.is_deleted and a.kind in ('sale', 'return')
      and length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
      and not public.amarsoft_internal_customer(a.details->>'customer')
    group by 1
  )
  select c.id, c.full_name, c.phone9, cb.branch_code, cb.used_code, coalesce(cb.office, false),
         (select to_timestamp(min((e->>'card_created')::bigint)) from jsonb_array_elements(c.cards) e),
         l.card->>'level', (l.card->>'discount_pct')::numeric, (l.card->>'purchases')::numeric, (l.card->>'to_next')::numeric, l.card->>'status',
         (s.card->>'stamps_now')::int, (s.card->>'rewards_unused')::int, s.card->>'status',
         coalesce(inv.n, 0), coalesce(inv.spend, 0), inv.last_at, inv.last_branch, coalesce(inv.names, '{}')
  from mstrmnd_customers c
  cross join st
  left join lateral (select e card from jsonb_array_elements(c.cards) e where (e->>'template_id')::int = st.tpl limit 1) l on true
  left join lateral (select e card from jsonb_array_elements(c.cards) e where (e->>'template_id')::int = st.stpl limit 1) s on true
  left join cb on cb.customer_id = c.id
  left join inv on inv.p9 = c.phone9
  where auth.uid() is not null
    and jsonb_array_length(coalesce(c.cards, '[]'::jsonb)) > 0
    and ((select v from lead) or cb.branch_code in (select code from mine) or cb.used_code in (select code from mine)
         -- بلا فرع معروف (طلّعها بروحه بالـ QR وما اشراش بالرقم، ولا من الإدارة): تبان لكل الفروع في مجموعة لحالها.
         or (cb.branch_code is null and cb.used_code is null))
$$;

revoke execute on function public.loyalty_branch_customers() from public, anon;
grant execute on function public.loyalty_branch_customers() to authenticated;
