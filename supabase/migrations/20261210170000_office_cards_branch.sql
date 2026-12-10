-- بطاقة «من الإدارة»: أول ما الزبون يدير فاتورة يولّي زبون فرعها (زي بطاقة الفرع)، ولو يشري من فروع ثانية
-- يبان في قائمة زباين كل فرع شرى منه. («فواتير الفرع» أصلاً فيها كل فاتورة الفرع بأي بطاقة.)

-- 1) الربط بالفاتورة: بطاقة الإدارة تاخذ فرع الفاتورة كمان (picked_branch = 'office' باش نعرفو أصلها)،
--    ونافذتها أوسع (لين 90 يوم بعد البطاقة) لأنها تطلع بلا شرية.
create or replace function public.mstrmnd_issued_cards_attach(p_id bigint default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with c as (
    select x.id, x.phone9, x.created_at, x.branch_code is null office from mstrmnd_issued_cards x
    where x.invoice_id is null and (p_id is null or x.id = p_id) and x.created_at > now() - interval '90 days'
  ), m as (
    select distinct on (c.id) c.id cid, a.id inv_id, a.branch_code, a.sman
    from c join amarsoft_invoices a
      on a.kind = 'sale' and not a.is_deleted
     and a.sold_at between c.created_at - interval '3 days'
                       and c.created_at + case when c.office then interval '90 days' else interval '7 days' end
     and right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) = c.phone9
    order by c.id, abs(extract(epoch from a.sold_at - c.created_at))
  )
  update mstrmnd_issued_cards x set
    picked_branch = coalesce(x.picked_branch, x.branch_code, 'office'),
    branch_code = m.branch_code, invoice_id = m.inv_id, sman = nullif(m.sman, '')
  from m where x.id = m.cid;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.mstrmnd_issued_cards_attach(bigint) from public, anon, authenticated;

-- 2) فرع الزبون: فرع فاتورة البطاقة أول حاجة (قبل QR وأول مسح…).
create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;
do $$
declare d text;
begin
  d := pg_get_functiondef('public.mstrmnd_customer_branches_all()'::regprocedure);
  d := pg_temp.rep(d, '  use_b as (', '  iss_inv as (
    select distinct on (x.phone9) x.phone9, x.branch_code from mstrmnd_issued_cards x
    where x.invoice_id is not null and x.branch_code is not null order by x.phone9, x.created_at desc
  ),
  use_b as (');
  d := pg_temp.rep(d, 'else coalesce(qr.branch_code,', 'else coalesce(iss_inv.branch_code, qr.branch_code,');
  d := pg_temp.rep(d, 'when qr.branch_code is not null then', 'when iss_inv.branch_code is not null then ''فاتورة البطاقة''
              when qr.branch_code is not null then');
  d := pg_temp.rep(d, 'left join allb on allb.phone9 = c.phone9', 'left join allb on allb.phone9 = c.phone9
  left join iss_inv on iss_inv.phone9 = c.phone9');
  execute d;
end $$;

-- 3) قائمة زباين الفرع: كمان اللي شروا من الفرع (visited = كل الفروع اللي عندهم فيها فاتورة).
drop function if exists public.loyalty_branch_customers();
create function public.loyalty_branch_customers()
returns table(customer_id text, full_name text, phone9 text, branch_code text, used_code text, office boolean,
  card_created timestamptz, lvl_level text, lvl_pct numeric, lvl_purchases numeric, lvl_to_next numeric, lvl_status text,
  lvl_card_id bigint, stamp_now integer, stamp_rewards integer, stamp_status text, stamp_card_id bigint, invoices bigint,
  spend_ld numeric, last_at timestamptz, last_branch text, inv_names text[], visited text[])
language sql stable security definer set search_path to 'public' as $function$
  with mine as (select code from public.loyalty_counter_branches()),
  lead as (select count(*) > 1 v from mine),
  vis as (
    select right(regexp_replace(i.details->>'phone', '\D', '', 'g'), 9) p9, array_agg(distinct i.branch_code) codes
    from amarsoft_invoices i
    where i.kind = 'sale' and not i.is_deleted and length(regexp_replace(coalesce(i.details->>'phone', ''), '\D', '', 'g')) >= 9
    group by 1
  )
  select a.*, coalesce(vis.codes, '{}'::text[]) from public.loyalty_customers_all() a
  left join vis on vis.p9 = a.phone9
  where auth.uid() is not null
    and ((select v from lead) or a.branch_code in (select code from mine) or a.used_code in (select code from mine)
         or vis.codes && array(select code from mine)
         or (a.branch_code is null and a.used_code is null))
$function$;
revoke execute on function public.loyalty_branch_customers() from public, anon;
grant execute on function public.loyalty_branch_customers() to authenticated;

select public.mstrmnd_issued_cards_attach();
