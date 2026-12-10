-- البطاقة تنحسب للفرع والبائع اللي طلعت منهم فاتورة الزبون، مش للفرع اللي اختاروه في شاشة «بطاقة جديدة»
-- (مثال: فوزية بوخشيم — اختاروا الجرابة بالغلط، والفاتورة من القادسية).
-- المطابقة: أقرب فاتورة بيع بنفس الرقم (آخر 9 أرقام) من 3 أيام قبل البطاقة لـ7 أيام بعدها (الفاتورة ممكن تتسجّل بعدين).
-- اللي اختاروه يتحفظ في picked_branch. بطاقة «من الإدارة» (بلا فرع) تقعد للإدارة، وياخذ بس الفاتورة والبائع.

alter table public.mstrmnd_issued_cards
  add column if not exists picked_branch text,
  add column if not exists invoice_id bigint,
  add column if not exists sman text;

create or replace function public.mstrmnd_issued_cards_attach(p_id bigint default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with c as (
    select x.id, x.phone9, x.created_at from mstrmnd_issued_cards x
    where x.invoice_id is null and (p_id is null or x.id = p_id) and x.created_at > now() - interval '30 days'
  ), m as (
    select distinct on (c.id) c.id cid, a.id inv_id, a.branch_code, a.sman
    from c join amarsoft_invoices a
      on a.kind = 'sale' and not a.is_deleted
     and a.sold_at between c.created_at - interval '3 days' and c.created_at + interval '7 days'
     and right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) = c.phone9
    order by c.id, abs(extract(epoch from a.sold_at - c.created_at))
  )
  update mstrmnd_issued_cards x set
    picked_branch = coalesce(x.picked_branch, x.branch_code),
    branch_code = case when x.branch_code is null then null else m.branch_code end,
    invoice_id = m.inv_id, sman = nullif(m.sman, '')
  from m where x.id = m.cid;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.mstrmnd_issued_cards_attach(bigint) from public, anon, authenticated;

-- أول ما البطاقة تطلع: لو الفاتورة موجودة توا تنربط في نفس اللحظة.
create or replace function public.mstrmnd_issued_cards_attach_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.mstrmnd_issued_cards_attach(new.id);
  return null;
end $$;
drop trigger if exists mstrmnd_issued_cards_attach on public.mstrmnd_issued_cards;
create trigger mstrmnd_issued_cards_attach after insert on public.mstrmnd_issued_cards
  for each row execute function public.mstrmnd_issued_cards_attach_trg();

-- الفاتورة اللي تتسجّل بعد البطاقة: كل 10 دقايق.
select cron.unschedule(jobid) from cron.job where jobname = 'mstrmnd-issued-cards-attach';
select cron.schedule('mstrmnd-issued-cards-attach', '*/10 * * * *', $$select public.mstrmnd_issued_cards_attach()$$);

-- قائمة البطاقات الجديدة: البائع ورقم الفاتورة اللي البطاقة طلعت معاها.
drop function if exists public.loyalty_recent_cards(integer);
create function public.loyalty_recent_cards(p_hours integer default 3)
returns table(customer_id text, full_name text, phone9 text, at timestamptz, branch_code text, via_app boolean, cards jsonb,
              office boolean, used_code text, seller text, invoice_no text)
language sql stable security definer set search_path to 'public' as $function$
  with mine as (select code from loyalty_counter_branches()),
  lead as (select count(*) > 1 v from mine),
  since as (select now() - make_interval(hours => least(greatest(p_hours, 1), 48)) t),
  iss as (
    select distinct on (x.phone9) x.phone9, x.full_name, x.branch_code, x.created_at, x.sman, x.invoice_id
    from mstrmnd_issued_cards x
    where x.created_at >= (select t from since)
    order by x.phone9, x.created_at desc
  ),
  cb as (select * from mstrmnd_customer_branches_all()),
  r as (
    select c.id, coalesce(nullif(trim(c.full_name), ''), i.full_name) full_name, coalesce(c.phone9, i.phone9) phone9,
           greatest(c.created_at, i.created_at) at, coalesce(i.branch_code, cb.branch_code) branch_code,
           i.phone9 is not null via_app, c.cards,
           (i.phone9 is not null and i.branch_code is null) or coalesce(cb.office, false) office, cb.used_code,
           i.sman, i.invoice_id
    from mstrmnd_customers c
    full join iss i on i.phone9 = c.phone9
    left join cb on cb.customer_id = c.id
    where c.created_at >= (select t from since) or i.phone9 is not null
  )
  select r.id, r.full_name, r.phone9, r.at, r.branch_code, r.via_app,
         coalesce((select jsonb_agg(jsonb_build_object('template_id', (k->>'template_id')::int, 'status', k->>'status', 'level', k->>'level'))
                   from jsonb_array_elements(r.cards) k), '[]'::jsonb),
         r.office, r.used_code,
         (select coalesce(nullif(p.full_name, ''), s.name) from amarsoft_invoices a
            join amarsoft_salesmen s on s.branch_code = a.branch_code and s.sman = a.sman
            left join profiles p on p.id = s.profile_id where a.id = r.invoice_id),
         (select a.invoice_no from amarsoft_invoices a where a.id = r.invoice_id)
  from r
  where r.branch_code in (select code from mine) or (r.branch_code is null and (select v from lead))
  order by r.at desc nulls last
  limit 50;
$function$;
revoke execute on function public.loyalty_recent_cards(integer) from public, anon;
grant execute on function public.loyalty_recent_cards(integer) to authenticated;

-- البطاقات اللي فاتت (آخر 30 يوم).
select public.mstrmnd_issued_cards_attach();
