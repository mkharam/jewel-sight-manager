-- «المتابعة»: فايدة بطاقة الولاء — كل شرية لزبون عنده بطاقة في يوم بعد يوم البطاقة (رجع)، والفرع اللي رجعله،
-- والخصم المسجّل، وأقصى خصم لو انعطى كامل (نسبة بطاقته يومها + العرض المؤقت). للإدارة بس.
create or replace function public.loyalty_benefit(p_start timestamptz, p_end timestamptz)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare res jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then return null; end if;
  with c as materialized (
    select m.id cid, m.full_name, m.phone9, m.created_at, (m.created_at at time zone 'Africa/Tripoli')::date cd, cb.branch_code card_branch,
           (select k from jsonb_array_elements(m.cards) k where (k->>'template_id')::int = 908119 limit 1) card
    from mstrmnd_customers m left join mstrmnd_customer_branches() cb on cb.customer_id = m.id
    where m.phone9 ~ '^\d{9}$'
  ), inv as materialized (
    select a.id, a.branch_code, a.invoice_no, a.net_dirhams / 1000.0 ld, a.sold_at, a.first_seen_at,
           (a.sold_at at time zone 'Africa/Tripoli')::date d,
           coalesce((a.details->>'grams')::numeric, 0) grams,
           (coalesce((a.details->>'discount_dirhams')::numeric, 0)
            + coalesce((select sum((it->>'discount_dirhams')::numeric) from jsonb_array_elements(a.items) it), 0)) / 1000.0 disc,
           right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) p9
    from amarsoft_invoices a
    where a.kind = 'sale' and not a.is_deleted and not public.amarsoft_internal_customer(a.details->>'customer')
  ), ret as (
    select c.*, i.id iid, i.branch_code, i.invoice_no, i.ld, i.sold_at, i.grams, i.disc,
           coalesce(public.loyalty_card_pct_at(c.card, i.sold_at, i.first_seen_at, i.id), 0)
           + case when c.card is null then 0 else coalesce((select max(p.extra_pct) from loyalty_promos p
               where i.sold_at >= p.starts_at and i.sold_at < p.ends_at), 0) end pct
    from c join inv i on i.p9 = c.phone9
    where i.d > c.cd and i.sold_at >= p_start and i.sold_at < p_end
  ), fst as (
    select p9, min(d) d0, count(distinct d) days from inv where length(p9) = 9 group by 1
  ), coh as (
    select (c.cid is not null) member, count(*) n, count(*) filter (where f.days > 1) again
    from fst f left join c on c.phone9 = f.p9
    where f.d0 >= date '2026-11-01' and (c.cid is null or f.d0 between c.cd - 1 and c.cd + 1)
    group by 1
  )
  select jsonb_build_object(
    'members', (select count(*) from c where c.created_at < p_end),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'cid', cid, 'name', full_name, 'phone9', phone9, 'card_at', cd, 'card_branch', card_branch, 'invoice_id', iid,
        'branch_code', branch_code, 'invoice_no', invoice_no, 'sold_at', sold_at, 'ld', ld, 'grams', grams, 'disc', disc,
        'max_disc', round(ld * pct / 100.0)) order by sold_at desc) from ret), '[]'::jsonb),
    'sales', coalesce((select jsonb_object_agg(branch_code, ld) from
        (select branch_code, sum(ld) ld from inv where sold_at >= p_start and sold_at < p_end group by 1) s), '{}'::jsonb),
    'compare', coalesce((select jsonb_agg(jsonb_build_object('member', member, 'n', n, 'again', again)) from coh), '[]'::jsonb)
  ) into res;
  return res;
end $function$;
revoke all on function public.loyalty_benefit(timestamptz, timestamptz) from public, anon;
grant execute on function public.loyalty_benefit(timestamptz, timestamptz) to authenticated, service_role;
