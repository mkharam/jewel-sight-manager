-- لكل بطاقة ولاء زوز حاجات منفصلين:
--   فرع البطاقة (branch_code): الفرع اللي جاب الزبون وطلّعله البطاقة — منه نعرفو أكثر فرع يطلّع بطاقات. ما تبدّلش.
--   وين تستعمل (used / used_code): فواتير أمارسوفت برقمه من يوم ما طلّعها، لكل فرع، والفرع اللي يستعملها فيه أكثر.
-- والإدارة تقدر تطلّع بطاقة «من الإدارة» بلا فرع (بالحساب الرئيسي في MSTRMND): ما تنحسبش لحتى فرع في البطاقات اللي طلّعها،
-- لكن وين تستعمل يتحسب عادي.

alter table public.mstrmnd_issued_cards alter column branch_code drop not null;

-- فرع كل زبون لكل الزبائن (داخلي، بلا شرط الدور): تستعمله الدوال اللي تحدّد بنفسها شن يشوف المستخدم.
create or replace function public.mstrmnd_customer_branches_all()
returns table(customer_id text, branch_code text, how text, used jsonb, used_code text, office boolean)
language sql stable security definer set search_path to 'public' as $$
  with c as (select id, phone9, created_at from mstrmnd_customers),
  qr as (
    select distinct on (t.customer_id) t.customer_id id, substring(t.utm from '^b(\d{2})$') branch_code
    from mstrmnd_transactions t
    where t.operation = 'Card installed' and t.utm ~ '^b\d{2}$'
    order by t.customer_id, t.created_at
  ),
  inv as (
    select a.branch_code, a.sold_at, a.net_dirhams, right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) p9
    from amarsoft_invoices a
    where not a.is_deleted and a.kind = 'sale' and length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
  ),
  near as (
    select distinct on (c.id) c.id, i.branch_code
    from c join inv i on i.p9 = c.phone9 and abs(extract(epoch from (i.sold_at - c.created_at))) <= 36 * 3600
    order by c.id, abs(extract(epoch from (i.sold_at - c.created_at)))
  ),
  -- الـ QR كان ظاهر على شاشة فرع واحد بس وقت ما الزبون سجّل
  shown as (
    select c.id, min(s.branch_code) branch_code
    from c join loyalty_qr_shows s on c.created_at between s.shown_at and s.last_at + interval '20 minutes'
    group by c.id having count(distinct s.branch_code) = 1
  ),
  scan as (
    select distinct on (t.customer_id) t.customer_id id, mstrmnd_location_branch(t.location) branch_code
    from mstrmnd_transactions t
    where mstrmnd_location_branch(t.location) is not null
    order by t.customer_id, t.created_at
  ),
  most as (
    select distinct on (c.id) c.id, i.branch_code
    from c join inv i on i.p9 = c.phone9
    group by c.id, i.branch_code
    order by c.id, count(*) desc
  ),
  reg as (
    select distinct on (c.id) c.id, l.branch_code
    from c join amarsoft_customer_links l on right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 9) = c.phone9
    order by c.id, l.branch_code
  ),
  -- آخر مرة البطاقة طلعت من البرنامج: بلا فرع = طلّعتها الإدارة.
  allb as (
    select distinct on (x.phone9) x.phone9, x.branch_code is null v
    from mstrmnd_issued_cards x
    order by x.phone9, x.created_at desc
  ),
  -- وين يستعمل البطاقة: فواتيره من يوم قبل ما طلّعها، لكل فرع. الأكثر فواتير، وبعدين الأكثر مبلغ، وبعدين الأحدث.
  use_b as (
    select c.id, i.branch_code, count(*) n, sum(abs(coalesce(i.net_dirhams, 0))) total, max(i.sold_at) last_at
    from c join inv i on i.p9 = c.phone9 and i.sold_at >= c.created_at - interval '1 day'
    group by c.id, i.branch_code
  ),
  used as (
    select id,
           jsonb_agg(jsonb_build_object('code', branch_code, 'invoices', n) order by n desc, total desc, last_at desc) list,
           (array_agg(branch_code order by n desc, total desc, last_at desc))[1] top
    from use_b group by id
  )
  select c.id,
         case when allb.v then null
              else coalesce(qr.branch_code, near.branch_code, shown.branch_code, scan.branch_code, most.branch_code, reg.branch_code) end,
         case when allb.v then 'طلّعتها الإدارة (مش فرع)'
              when qr.branch_code is not null then 'ركّبها من QR الفرع'
              when near.branch_code is not null then 'فاتورة يوم البطاقة'
              when shown.branch_code is not null then 'QR الفرع كان مفتوح وقت التسجيل'
              when scan.branch_code is not null then 'أول مسح'
              when most.branch_code is not null then 'أكثر فرع يشري منه'
              when reg.branch_code is not null then 'مسجّل في الفرع'
              else 'غير معروف' end,
         coalesce(used.list, '[]'::jsonb),
         used.top,
         coalesce(allb.v, false)
  from c
  left join qr on qr.id = c.id
  left join near on near.id = c.id
  left join shown on shown.id = c.id
  left join scan on scan.id = c.id
  left join most on most.id = c.id
  left join reg on reg.id = c.id
  left join allb on allb.phone9 = c.phone9
  left join used on used.id = c.id;
$$;
revoke execute on function public.mstrmnd_customer_branches_all() from public, anon, authenticated;

-- نفسها للإدارة (صفحات الولاء)، والـ cron بلا مستخدم.
drop function if exists public.mstrmnd_customer_branches();
create function public.mstrmnd_customer_branches()
returns table(customer_id text, branch_code text, how text, used jsonb, used_code text, office boolean)
language sql stable security definer set search_path to 'public' as $$
  select * from mstrmnd_customer_branches_all() where public.has_role(auth.uid(), 'admin') or auth.uid() is null;
$$;
revoke execute on function public.mstrmnd_customer_branches() from public, anon;
grant execute on function public.mstrmnd_customer_branches() to authenticated, service_role;

-- «بطاقة جديدة»: اللي طلّعتها الإدارة تبان للي يشوف كل الفروع، وفرع الزبون يتحسب حتى للموظف (كان للإدارة بس)،
-- ومعاه الفرع اللي يستعملها فيه أكثر.
drop function if exists public.loyalty_recent_cards(integer);
create function public.loyalty_recent_cards(p_hours integer default 3)
returns table(customer_id text, full_name text, phone9 text, at timestamptz, branch_code text, via_app boolean, cards jsonb, office boolean, used_code text)
language sql stable security definer set search_path to 'public' as $$
  with mine as (select code from loyalty_counter_branches()),
  lead as (select count(*) > 1 v from mine),
  since as (select now() - make_interval(hours => least(greatest(p_hours, 1), 48)) t),
  iss as (
    select distinct on (x.phone9) x.phone9, x.full_name, x.branch_code, x.created_at
    from mstrmnd_issued_cards x
    where x.created_at >= (select t from since)
    order by x.phone9, x.created_at desc
  ),
  cb as (select * from mstrmnd_customer_branches_all()),
  r as (
    select c.id, coalesce(nullif(trim(c.full_name), ''), i.full_name) full_name, coalesce(c.phone9, i.phone9) phone9,
           greatest(c.created_at, i.created_at) at, coalesce(i.branch_code, cb.branch_code) branch_code,
           i.phone9 is not null via_app, c.cards,
           (i.phone9 is not null and i.branch_code is null) or coalesce(cb.office, false) office, cb.used_code
    from mstrmnd_customers c
    full join iss i on i.phone9 = c.phone9
    left join cb on cb.customer_id = c.id
    where c.created_at >= (select t from since) or i.phone9 is not null
  )
  select r.id, r.full_name, r.phone9, r.at, r.branch_code, r.via_app,
         coalesce((select jsonb_agg(jsonb_build_object('template_id', (k->>'template_id')::int, 'status', k->>'status', 'level', k->>'level'))
                   from jsonb_array_elements(r.cards) k), '[]'::jsonb),
         r.office, r.used_code
  from r
  where r.branch_code in (select code from mine) or (r.branch_code is null and (select v from lead))
  order by r.at desc nulls last
  limit 50;
$$;
revoke execute on function public.loyalty_recent_cards(integer) from public, anon;
grant execute on function public.loyalty_recent_cards(integer) to authenticated;

-- بطاقات جديدة بلا فاتورة: نفس الشي (فرع الزبون للموظف، واللي طلّعتها الإدارة للي يشوف كل الفروع).
create or replace function public.loyalty_cards_no_invoice(p_days integer default 7)
returns table(customer_id text, full_name text, phone9 text, created_at timestamptz, branch_code text, issued_here boolean)
language sql stable security definer set search_path to 'public' as $$
  with mine as (select code from loyalty_counter_branches()),
  lead as (select count(*) > 1 v from mine),
  cb as (select * from mstrmnd_customer_branches_all())
  select c.id, c.full_name, c.phone9, c.created_at,
         coalesce(i.branch_code, cb.branch_code), i.phone9 is not null
  from mstrmnd_customers c
  left join cb on cb.customer_id = c.id
  left join lateral (select x.phone9, x.branch_code from mstrmnd_issued_cards x where x.phone9 = c.phone9 order by x.created_at desc limit 1) i on true
  where c.created_at >= now() - make_interval(days => greatest(p_days, 1))
    and c.phone9 is not null
    and (coalesce(i.branch_code, cb.branch_code) in (select code from mine)
         or (coalesce(i.branch_code, cb.branch_code) is null and (select v from lead)))
    and not exists (
      select 1 from amarsoft_invoices a
      where a.kind = 'sale' and not a.is_deleted and a.sold_at >= c.created_at - interval '1 day'
        and right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) = c.phone9
    )
  order by c.created_at desc;
$$;
