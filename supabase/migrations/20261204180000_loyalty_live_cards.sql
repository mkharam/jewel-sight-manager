-- «بطاقة جديدة» تبيّن البطاقات وقتها: آخر البطاقات (اللي طلعت من البرنامج ولا الزبون سجّل بالـ QR)
-- وحالة كل بطاقة: انضافت لتليفون الزبون ولا لا. النسخة تتحدّث من MSTRMND عن طريق mstrmnd-link?action=live.

-- آخر مرة حدّثنا فيها النسخة «وقتياً» (مرة كل 5 ثواني على الأكثر مهما كانت الشاشات المفتوحة).
alter table public.mstrmnd_sync_settings add column if not exists live_at timestamptz;

create or replace function public.loyalty_recent_cards(p_hours integer default 3)
returns table(customer_id text, full_name text, phone9 text, at timestamptz, branch_code text, via_app boolean, cards jsonb)
language sql stable security definer set search_path to 'public' as $$
  with mine as (select code from loyalty_counter_branches()),
  since as (select now() - make_interval(hours => least(greatest(p_hours, 1), 48)) t),
  iss as (
    select distinct on (x.phone9) x.phone9, x.full_name, x.branch_code, x.created_at
    from mstrmnd_issued_cards x
    where x.created_at >= (select t from since)
    order by x.phone9, x.created_at desc
  ),
  cb as (select * from mstrmnd_customer_branches()),
  r as (
    select c.id, coalesce(nullif(trim(c.full_name), ''), i.full_name) full_name, coalesce(c.phone9, i.phone9) phone9,
           greatest(c.created_at, i.created_at) at, coalesce(i.branch_code, cb.branch_code) branch_code,
           i.phone9 is not null via_app, c.cards
    from mstrmnd_customers c
    full join iss i on i.phone9 = c.phone9
    left join cb on cb.customer_id = c.id
    where c.created_at >= (select t from since) or i.phone9 is not null
  )
  select r.id, r.full_name, r.phone9, r.at, r.branch_code, r.via_app,
         coalesce((select jsonb_agg(jsonb_build_object('template_id', (k->>'template_id')::int, 'status', k->>'status', 'level', k->>'level'))
                   from jsonb_array_elements(r.cards) k), '[]'::jsonb)
  from r
  where r.branch_code in (select code from mine)
  order by r.at desc nulls last
  limit 50;
$$;

revoke execute on function public.loyalty_recent_cards(integer) from public, anon;
grant execute on function public.loyalty_recent_cards(integer) to authenticated;
