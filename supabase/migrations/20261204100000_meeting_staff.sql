-- «للاجتماع»: أرقام كل بائع كأعداد (مش نسب) — كم فاتورة، كم فيها اسم الزبون ورقمه، كم لزبون عنده بطاقة
-- المستويات، وكم لزبون عنده بطاقة الخمس شريات، كم زبون رجع وكم جديد، كم قطعة باع وكم منها قديمة
-- (عمرها في المحل أكثر من p_old_days يوم يوم البيع — من تاريخ دخولها لأمارسوفت)، وكم فاتورة خفيفة/متوسطة/تقيلة.
create or replace function public.meeting_staff(p_start timestamptz, p_end timestamptz, p_old_days int default 365)
returns table (branch_code text, sman text, salesman_name text, invoices bigint, with_name bigint, with_phone bigint, with_both bigint,
               level_card bigint, stamp_card bigint, customers bigint, returners bigint, pieces bigint, old_pieces bigint, new_pieces bigint,
               aged_pieces bigint, light bigint, mid bigint, heavy bigint)
language plpgsql stable security definer set search_path = public as $$
declare tpl int; stpl int;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  select template_id, stamp_template_id into tpl, stpl from mstrmnd_sync_settings where id = 1;
  return query
  with inv as (
    select a.id, a.branch_code, a.sman, a.sold_at, a.items,
           nullif(btrim(coalesce(a.details->>'customer', '')), '') cname,
           case when length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
                then right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) end p9,
           public.amarsoft_internal_customer(a.details->>'customer') internal
    from amarsoft_invoices a
    where a.kind = 'sale' and not a.is_deleted and a.sman is not null and a.sold_at >= p_start and a.sold_at < p_end
      and a.branch_code not in (select code from amarsoft_branch_map where separate)
      and not public.amarsoft_is_store_sman(a.branch_code, a.sman)
  ),
  cards as (
    select c.phone9, bool_or((k->>'template_id')::int = tpl) lvl, bool_or((k->>'template_id')::int = stpl) stm
    from mstrmnd_customers c, jsonb_array_elements(c.cards) k where c.phone9 is not null group by c.phone9
  ),
  lines as (
    select i.id, i.branch_code, i.sman, i.sold_at, coalesce((it->>'grams')::numeric, 0) g, coalesce((it->>'pcs')::numeric, 1) pcs,
           (select min(s.received_on) from amarsoft_stock s where s.tag = it->>'tag' and it->>'tag' is not null) recv
    from inv i, jsonb_array_elements(i.items) it
  ),
  per_inv as (select id, sum(g) g from lines group by id),
  first_buy as (
    select right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) p9, min(a.sold_at) first_at
    from amarsoft_invoices a where a.kind = 'sale' and not a.is_deleted and length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
    group by 1
  ),
  li as (
    select l.branch_code, l.sman,
           sum(l.pcs)::bigint pieces,
           sum(l.pcs) filter (where l.recv is not null and (l.sold_at at time zone 'Africa/Tripoli')::date - l.recv > p_old_days)::bigint old_pieces,
           sum(l.pcs) filter (where l.recv is not null and (l.sold_at at time zone 'Africa/Tripoli')::date - l.recv <= 90)::bigint new_pieces,
           sum(l.pcs) filter (where l.recv is not null)::bigint aged
    from lines l group by 1, 2
  )
  select i.branch_code, i.sman, max(coalesce(sm.name, i.sman)),
         count(*), count(*) filter (where i.cname is not null and not i.internal), count(*) filter (where i.p9 is not null and not i.internal),
         count(*) filter (where i.cname is not null and i.p9 is not null and not i.internal),
         count(*) filter (where not i.internal and c.lvl), count(*) filter (where not i.internal and c.stm),
         count(distinct i.p9) filter (where not i.internal),
         count(distinct i.p9) filter (where not i.internal and f.first_at < i.sold_at),
         coalesce(max(li.pieces), 0), coalesce(max(li.old_pieces), 0), coalesce(max(li.new_pieces), 0), coalesce(max(li.aged), 0),
         count(*) filter (where pi.g < 5), count(*) filter (where pi.g >= 5 and pi.g < 20), count(*) filter (where pi.g >= 20)
  from inv i
  left join cards c on c.phone9 = i.p9
  left join first_buy f on f.p9 = i.p9
  left join per_inv pi on pi.id = i.id
  left join li on li.branch_code = i.branch_code and li.sman = i.sman
  left join amarsoft_salesmen sm on sm.branch_code = i.branch_code and sm.sman = i.sman
  group by i.branch_code, i.sman;
end $$;
revoke all on function public.meeting_staff(timestamptz, timestamptz, int) from public, anon;
grant execute on function public.meeting_staff(timestamptz, timestamptz, int) to authenticated;

-- كل فرع: كم زبون عنده بطاقة الخمس شريات، كم مكمّل ختمات، وكم عنده هدية ما استعملهاش.
create or replace function public.meeting_stamps()
returns table (branch_code text, holders bigint, in_progress bigint, rewards_unused bigint, rewards_received bigint)
language plpgsql stable security definer set search_path = public as $$
declare stpl int;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  select stamp_template_id into stpl from mstrmnd_sync_settings where id = 1;
  return query
  select coalesce(ic.branch_code, '—'), count(distinct c.phone9),
         count(distinct c.phone9) filter (where coalesce((k->>'stamps_now')::int, 0) > 0),
         coalesce(sum((k->>'rewards_unused')::int), 0)::bigint, coalesce(sum((k->>'rewards_received')::int), 0)::bigint
  from mstrmnd_customers c, jsonb_array_elements(c.cards) k
  -- فرع الزبون: اللي يشري منه أكثر (ولا اللي طلّع منه البطاقة).
  left join lateral (
    select coalesce(
      (select a.branch_code from amarsoft_invoices a
        where a.kind = 'sale' and not a.is_deleted and right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) = c.phone9
        group by a.branch_code order by count(*) desc limit 1),
      (select x.branch_code from mstrmnd_issued_cards x where x.phone9 = c.phone9 order by x.created_at limit 1)) branch_code
  ) ic on true
  where (k->>'template_id')::int = stpl
  group by 1;
end $$;
revoke all on function public.meeting_stamps() from public, anon;
grant execute on function public.meeting_stamps() to authenticated;
