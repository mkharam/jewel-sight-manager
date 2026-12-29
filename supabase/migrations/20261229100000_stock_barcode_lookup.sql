-- بحث الرئيسية بالباركود: القطع في أمارسوفت اللي باركودها فيه الأرقام هذي، موجودة ولا لا (من الحركات)،
-- وهل عندها صورة في التطبيق. لأي موظف مسجّل؛ ما فيهاش بيانات زبائن.
create or replace function public.stock_barcode_lookup(p_q text, p_limit int default 8)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  with q as (select regexp_replace(coalesce(p_q, ''), '\D', '', 'g') d),
  hits as (
    select distinct on (s.tag) s.tag, s.branch_code, s.type_name, s.karat, s.grams_in, s.received_on
    from amarsoft_stock s, q
    where auth.uid() is not null and length(q.d) >= 3 and s.tag like '%' || q.d || '%'
    order by s.tag, amarsoft_row_present(s) desc, s.updated_at desc
  ),
  ranked as (
    select h.*, (h.tag like '%' || q.d) ends_with
    from hits h, q
    order by (h.tag like '%' || q.d) desc, h.tag
    limit greatest(least(coalesce(p_limit, 8), 30), 1)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'tag', r.tag, 'type', r.type_name, 'karat', r.karat, 'grams', r.grams_in, 'received_on', r.received_on,
      'present_in', (select array_agg(o.branch_code order by o.branch_code) from amarsoft_stock o where o.tag = r.tag and amarsoft_row_present(o)),
      'home', r.branch_code,
      'product', (select jsonb_build_object('id', p.id, 'sku', p.sku, 'name', p.name, 'status', p.status,
                    'img', (select jsonb_build_object('s', i.storage_path, 't', i.thumb_path) from product_images i
                            where i.product_id = p.id order by i.is_primary desc nulls last, i.sort_order nulls last limit 1))
                  from products p where amarsoft_tag_key(p.barcode_value) = r.tag and p.status::text <> 'archived'
                  order by (p.status::text = 'available') desc, p.created_at desc limit 1)
    ) order by r.ends_with desc, r.tag), '[]'::jsonb)
  from ranked r
$$;
revoke all on function public.stock_barcode_lookup(text, int) from public, anon;
grant execute on function public.stock_barcode_lookup(text, int) to authenticated;