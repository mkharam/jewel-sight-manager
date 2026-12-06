-- الخصم من الشرية اللي توصّله للمستوى، مش من اللي بعدها: لو شرياته (على البطاقة ولا القديمة برقمه) مع الفاتورة هذي
-- توصل الذهبي (100,000) ولا الفضي، الفاتورة هذي نفسها خصمها 5% (ولا 3%) — حتى لو البطاقة لسه جديدة وشرياته القديمة
-- ما وصلتش ليها (تنضاف كل شوية). نفس الحسبة في «لوحة الولاء» (الخصم اللي يبان للموظف) وفي فحص الفواتير.

-- loyalty_card_pct_at: رابع اختياري p_invoice_id — لو موجود، الخصم = مستوى (اللي قبلها + قيمتها). بلاه = زي قبل.
drop function if exists public.loyalty_card_pct_at(jsonb, timestamptz, timestamptz);
create or replace function public.loyalty_card_pct_at(p_card jsonb, p_sold_at timestamptz, p_seen_at timestamptz, p_invoice_id bigint default null)
returns numeric
language sql stable security definer set search_path to 'public'
as $$
  with s as (select template_id from mstrmnd_sync_settings where id = 1),
  ls as (select (silver_points * ld_per_point)::numeric silver_ld, (gold_points * ld_per_point)::numeric gold_ld,
                bronze_discount, silver_discount, gold_discount from loyalty_settings where id = 1),
  cum as (
    select coalesce((p_card->>'purchases')::numeric,
             case (p_card->>'discount_pct')::numeric
               when ls.bronze_discount then ls.silver_ld - coalesce((p_card->>'to_next')::numeric, 0)
               when ls.silver_discount then ls.gold_ld - coalesce((p_card->>'to_next')::numeric, 0)
               else ls.gold_ld end)
           - coalesce((select sum(case when x.action = 'subtract' then -x.amount_ld else x.amount_ld end)
                       from mstrmnd_sync x join amarsoft_invoices xa on xa.id = x.invoice_id, s
                       where x.mode = 'live' and x.template_id = s.template_id and x.status = 'sent'
                         and x.card_id = (p_card->>'card_id')::bigint and xa.sold_at >= p_sold_at), 0) v
    from ls),
  -- الفاتورة نفسها: قيمتها قبل الخصم (البيع بس).
  inv as (
    select case when a.kind = 'sale' then (a.net_dirhams + coalesce((a.details->>'discount_dirhams')::numeric, 0)
                + coalesce((select sum((it->>'discount_dirhams')::numeric) from jsonb_array_elements(a.items) it), 0)) / 1000.0 else 0 end amt,
           right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) p9
    from amarsoft_invoices a where a.id = p_invoice_id),
  -- بطاقة جديدة (طلعت في آخر 3 أيام قبل الفاتورة): شرياته القديمة برقمه ممكن لسه ما وصلتش للبطاقة.
  hist as (
    select coalesce(sum(x.net_dirhams), 0) / 1000.0 h
    from amarsoft_invoices x, inv
    where length(inv.p9) = 9 and x.kind = 'sale' and not x.is_deleted and x.net_dirhams > 0 and x.sold_at < p_sold_at
      and (p_card->>'card_created') is not null
      and to_timestamp((p_card->>'card_created')::bigint) > p_sold_at - interval '3 days'
      and not public.amarsoft_internal_customer(x.details->>'customer')
      and right(regexp_replace(coalesce(x.details->>'phone', ''), '\D', '', 'g'), 9) = inv.p9),
  tot as (select greatest((select v from cum), coalesce((select h from hist), 0)) + coalesce((select amt from inv), 0) t)
  select case
    when p_card is null then null
    when (p_card->>'card_created') is not null and to_timestamp((p_card->>'card_created')::bigint) > p_seen_at then 0
    else (select case when tot.t >= ls.gold_ld then ls.gold_discount when tot.t >= ls.silver_ld then ls.silver_discount
                      else ls.bronze_discount end from tot, ls)
  end;
$$;
revoke execute on function public.loyalty_card_pct_at(jsonb, timestamptz, timestamptz, bigint) from public, anon;
grant execute on function public.loyalty_card_pct_at(jsonb, timestamptz, timestamptz, bigint) to authenticated, service_role;

-- كل اللي يحسبوا «الخصم المستحق» يبعتوا رقم الفاتورة.
do $$
declare
  r record;
  def text;
begin
  for r in select * from (values
    ('public.loyalty_counter_invoices(text, integer)', 'loyalty_card_pct_at(r.lc, r.sold_at, r.first_seen_at)', 'loyalty_card_pct_at(r.lc, r.sold_at, r.first_seen_at, r.id)'),
    ('public.loyalty_invoice_feed(integer)', 'loyalty_card_pct_at(r.lc, r.sold_at, r.first_seen_at)', 'loyalty_card_pct_at(r.lc, r.sold_at, r.first_seen_at, r.id)'),
    ('public.loyalty_card_review()', 'loyalty_card_pct_at(c.lc, i.sold_at, i.first_seen_at)', 'loyalty_card_pct_at(c.lc, i.sold_at, i.first_seen_at, i.id)'),
    ('public.daily_amarsoft(date)', 'loyalty_card_pct_at(v.lc, v.sold_at, v.first_seen_at)', 'loyalty_card_pct_at(v.lc, v.sold_at, v.first_seen_at, v.id)')
  ) v(fn, old, new)
  loop
    def := pg_get_functiondef(r.fn::regprocedure);
    if position(r.new in def) > 0 then continue; end if;
    if position(r.old in def) = 0 then raise exception '%: call not found', r.fn; end if;
    execute replace(def, r.old, r.new);
  end loop;
end $$;

-- «لوحة الولاء»: شرياته القديمة برقمه (history_ld) لكل زبون — حتى اللي عنده بطاقة جديدة لسه ما وصلتلها —
-- باش الخصم اللي يبان للموظف يحسب مستواه من (الأكبر: البطاقة ولا القديمة) + قيمة الفاتورة اللي يكتبها.
drop function if exists public.loyalty_lookup(text);
create or replace function public.loyalty_lookup(p_q text)
returns table(name text, phone9 text, has_card boolean, card_level text, card_pct numeric, card_installed boolean, to_next numeric,
  stamps_now integer, rewards_unused integer, last_at timestamptz, last_branch text, tier_if_joined text, pct_if_joined numeric,
  has_stamp_card boolean, stamp_installed boolean, purchases numeric, visits integer, history_ld numeric)
language plpgsql stable security definer set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  q text := trim(coalesce(p_q, ''));
  d text := regexp_replace(regexp_replace(coalesce(p_q, ''), '\D', '', 'g'), '^(00218|218|0)', '');
begin
  if auth.uid() is null or (length(d) < 4 and length(q) < 2) then return; end if;
  return query
  with s as (select * from mstrmnd_sync_settings where id = 1),
  people as (
    select c.full_name nm, c.phone9 p9, c.cards from mstrmnd_customers c where c.phone9 is not null
    union all
    select cu.full_name, right(regexp_replace(cu.phone, '\D', '', 'g'), 9), null::jsonb
    from customers cu where length(regexp_replace(coalesce(cu.phone, ''), '\D', '', 'g')) >= 9
  ),
  hit as (
    select distinct on (p.p9) p.nm, p.p9, p.cards from people p
    where case when length(d) >= 4 then p.p9 like '%' || d || '%' else p.nm ilike '%' || q || '%' end
    order by p.p9, (p.cards is null)
    limit 6
  )
  select h.nm, h.p9, k.lc is not null, nullif(trim(k.lc->>'level'), ''), (k.lc->>'discount_pct')::numeric,
         k.lc->>'status' = 'installed', (k.lc->>'to_next')::numeric,
         (k.sc->>'stamps_now')::int, (k.sc->>'rewards_unused')::int, lv.sold_at, lv.bname, j.tier, j.pct,
         k.sc is not null, k.sc->>'status' = 'installed',
         (k.lc->>'purchases')::numeric, coalesce((k.lc->>'visits')::int, (k.sc->>'visits')::int), round(hs.h)
  from hit h
  cross join s
  cross join lateral (
    select (select x from jsonb_array_elements(h.cards) x where (x->>'template_id')::int = s.template_id limit 1) lc,
           (select x from jsonb_array_elements(h.cards) x where (x->>'template_id')::int = s.stamp_template_id limit 1) sc
  ) k
  left join lateral (
    select a.sold_at, regexp_replace(coalesce(b.name, a.branch_code), '^\d+\s*-\s*', '') bname
    from amarsoft_invoices a
    left join amarsoft_branch_map bm on bm.code = a.branch_code left join branches b on b.id = bm.branch_id
    where a.kind = 'sale' and not a.is_deleted
      and right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) = h.p9
    order by a.sold_at desc limit 1
  ) lv on true
  left join lateral (
    select coalesce(sum(x.net_dirhams), 0) / 1000.0 h from amarsoft_invoices x
    where x.kind = 'sale' and not x.is_deleted and x.net_dirhams > 0
      and not public.amarsoft_internal_customer(x.details->>'customer')
      and right(regexp_replace(coalesce(x.details->>'phone', ''), '\D', '', 'g'), 9) = h.p9
  ) hs on true
  left join lateral (select t.tier, t.pct from public.loyalty_tier_for(hs.h) t where k.lc is null) j on true
  order by (k.lc is null), h.nm;
end $function$;
revoke execute on function public.loyalty_lookup(text) from public, anon;
grant execute on function public.loyalty_lookup(text) to authenticated, service_role;

-- البطاقة الجديدة: الشريات القديمة تنضاف كل 5 دقايق (كانت كل نص ساعة) — احتياط لـ mstrmnd-link اللي يضيفها
-- وقت ما تطلع البطاقة من البرنامج ولا تبان في «بطاقة جديدة».
select cron.alter_job((select jobid from cron.job where jobname = 'mstrmnd-backfill-new-members'), schedule := '*/5 * * * *');
