-- «موجودة و No Stock»: قطع فيه دليل إنها في المحل، وأمارسوفت ما يبيعهاش في الفرع هذا («No Stock Available»).
-- الدليل: قطعة متاحة في التطبيق (مسجّلة بصورتها)، ولا انمسحت في جرد بالباركود، ولا موظف بلّغ إنها ما تتباعش (آخر 90 يوم).
-- «ما يبيعهاش» = ما عندهاش رصيد في الفرع حسب حركاتها (amarsoft_row_present) — نفس حساب شاشة البيع في أمارسوفت
-- (الفاتورة التجريبية 1359 قبلت قطع رصيدها المخزّن صفر وحركاتها موجبة).
-- السبب: elsewhere (في فرع ثاني)، sold (آخر حركة بيع بفاتورة مازالت موجودة)، transferred (تحوّلت لفرع وما تستلمتش)،
-- entry_deleted (مستند إدخالها انمسح)، unknown_tag (الرقم مش في أمارسوفت)، zeroed (رصيدها صفر بلا سبب واضح).
create or replace function public.stock_nostock_present()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare v jsonb;
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager')) then
    raise exception 'managers only';
  end if;

  with app as (
    select distinct on (amarsoft_tag_key(p.barcode_value)) amarsoft_tag_key(p.barcode_value) tag, p.id, p.name, m.code br, p.created_at,
      (select jsonb_build_object('s', i.storage_path, 't', i.thumb_path) from product_images i where i.product_id = p.id order by i.is_primary desc nulls last, i.sort_order nulls last limit 1) img
    from products p left join amarsoft_branch_map m on m.branch_id = p.branch_id
    where p.status = 'available' and amarsoft_tag_key(p.barcode_value) ~ '^\d{6,}$'
    order by amarsoft_tag_key(p.barcode_value), p.created_at desc
  ),
  scans as (
    select cs.tag, max(cs.scanned_at) at, (array_agg(c.branch_code order by cs.scanned_at desc))[1] br
    from amarsoft_count_scans cs join amarsoft_counts c on c.id = cs.count_id
    where cs.scanned_at > now() - interval '90 days' and cs.tag ~ '^\d{6,}$' group by cs.tag
  ),
  reps as (
    select r.tag, max(r.reported_at) at, count(*) n, (array_agg(r.branch_code order by r.reported_at desc))[1] br,
           (array_agg(pr.full_name order by r.reported_at desc))[1] by_name, (array_agg(r.note order by r.reported_at desc))[1] note
    from stock_issue_reports r left join profiles pr on pr.id = r.reported_by
    where r.reported_at > now() - interval '90 days' group by r.tag
  ),
  ev as (
    select t.tag, coalesce(a.br, s.br, r.br) br, a.id product_id, a.name, a.img, s.at scanned_at,
           r.at reported_at, r.n reports, r.by_name reported_by, r.note report_note
    from (select tag from app union select tag from scans union select tag from reps) t
    left join app a on a.tag = t.tag left join scans s on s.tag = t.tag left join reps r on r.tag = t.tag
  ),
  x as (
    select e.*,
      (select array_agg(o.branch_code order by o.branch_code) from amarsoft_stock o where o.tag = e.tag and amarsoft_row_present(o)) live,
      h.branch_code home_br, h.type_name, h.karat, h.grams_in, h.received_on, h.mv_last_type, h.mv_last_no, h.mv_last_on,
      (select jsonb_build_object('no', a.invoice_no, 'branch', a.branch_code, 'at', a.sold_at)
         from amarsoft_invoices a, jsonb_array_elements(a.items) i
        where a.kind = 'sale' and not a.is_deleted and i->>'tag' = e.tag order by a.sold_at desc limit 1) sale,
      (select jsonb_build_object('at', d.at, 'machine', d.machine) from amarsoft_doc_events d
        where d.trn_type = 'TSF' and d.status = 'D' and e.tag ~ '^\d{8}$' and d.branch_code = left(e.tag, 2)
          and d.trn_no ~ '^\d+$' and d.trn_no::bigint = right(e.tag, 6)::bigint
          and (h.received_on is null or d.trn_date = h.received_on)
        order by d.at desc limit 1) entry_del,
      n.status note_status, n.note note_text
    from ev e
    left join lateral (select s.* from amarsoft_stock s where s.tag = e.tag
                       order by (s.branch_code = e.br) desc, s.updated_at desc limit 1) h on true
    left join stock_issue_notes n on n.tag = e.tag
  ),
  nostock as (
    select x.*,
      case when x.home_br is null then 'unknown_tag'
           when x.live is not null then 'elsewhere'
           when x.mv_last_type = 'RSL' and x.sale is not null then 'sold'
           when x.mv_last_type = 'STB' then 'transferred'
           when x.entry_del is not null then 'entry_deleted'
           else 'zeroed' end reason
    from x
    where not (x.br is not null and x.br = any(coalesce(x.live, '{}')))   -- يتباع عادي في الفرع اللي هو فيه
      and not (x.br is null and x.live is not null)
      and coalesce(x.note_status, 'note') not in ('not_in_shop', 'ignore')
  )
  select jsonb_build_object(
    'synced_at', (select max(updated_at) from amarsoft_stock),
    'items', coalesce((select jsonb_agg(to_jsonb(n) - 'home_br' order by
        case n.reason when 'entry_deleted' then 1 when 'sold' then 2 when 'transferred' then 3 when 'elsewhere' then 4 when 'zeroed' then 5 else 6 end,
        n.grams_in desc nulls last) from nostock n), '[]'::jsonb)
  ) into v;
  return v;
end $function$;

revoke all on function public.stock_nostock_present() from public, anon;
grant execute on function public.stock_nostock_present() to authenticated;

-- قطع التطبيق اللي المزامنة علّمتها «مباعة» لأن أمارسوفت شالها (بلا فاتورة بيع) — زي 01002147 لما انمسح مستند إدخالها.
do $$
declare d text := pg_get_functiondef('public.stock_nostock_present()'::regprocedure); n text;
begin
  n := replace(d,
    $a$select distinct on (amarsoft_tag_key(p.barcode_value)) amarsoft_tag_key(p.barcode_value) tag, p.id, p.name, m.code br, p.created_at,$a$,
    $a$select distinct on (amarsoft_tag_key(p.barcode_value)) amarsoft_tag_key(p.barcode_value) tag, p.id, p.name, m.code br, p.created_at, (p.status::text = 'sold') app_marked_sold,$a$);
  n := replace(n,
    $a$where p.status = 'available' and amarsoft_tag_key(p.barcode_value) ~ '^\d{6,}$'
    order by amarsoft_tag_key(p.barcode_value), p.created_at desc$a$,
    $a$where amarsoft_tag_key(p.barcode_value) ~ '^\d{6,}$'
      and (p.status = 'available'
           or (p.status::text = 'sold' and p.amarsoft_status = 'sold'
               and not exists (select 1 from amarsoft_invoices a, jsonb_array_elements(a.items) ai
                               where a.kind = 'sale' and not a.is_deleted and ai->>'tag' = amarsoft_tag_key(p.barcode_value))))
    order by amarsoft_tag_key(p.barcode_value), (p.status = 'available') desc, p.created_at desc$a$);
  n := replace(n, $a$select t.tag, coalesce(a.br, s.br, r.br) br, a.id product_id, a.name, a.img, s.at scanned_at,$a$,
                  $a$select t.tag, coalesce(a.br, s.br, r.br) br, a.id product_id, a.name, a.img, a.app_marked_sold, s.at scanned_at,$a$);
  if position('a.app_marked_sold' in n) = 0 or position('or (p.status::text' in n) = 0 then raise exception 'pattern mismatch'; end if;
  execute n;
end $$;