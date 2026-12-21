-- جرد الفرع بالصور: قطع التطبيق المصوّرة (بباركود) مقارنة بمخزون أمارسوفت للفرع.
-- يرجّع: الأرقام، الأنواع (كم في أمارسوفت وكم صوّرنا)، القطع المصوّرة اللي أمارسوفت يقول مش موجودة
-- (بالسبب والصورة)، وحسابات أمارسوفت اللي تشتغل في الفرع ومين مسح مستندات قطعه.
create or replace function public.branch_photo_inventory(p_branch text)
returns jsonb language plpgsql security definer set search_path = public stable as $$
declare v_bid uuid; v jsonb;
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager')) then
    raise exception 'managers only';
  end if;
  select branch_id into v_bid from amarsoft_branch_map where code = p_branch;
  if v_bid is null then raise exception 'unknown branch'; end if;

  with app as (
    select distinct on (p.barcode_value) p.id, p.barcode_value tag, p.name, p.created_at,
      (select jsonb_build_object('s', i.storage_path, 't', i.thumb_path) from product_images i where i.product_id = p.id order by i.sort_order nulls last limit 1) img
    from products p
    where p.branch_id = v_bid and p.status = 'available' and p.barcode_value ~ '^\d{8}$'
      and exists (select 1 from product_images i where i.product_id = p.id)
    order by p.barcode_value, p.created_at desc
  ),
  am as (select tag, max(type_name) t, max(karat) k, sum(grams) g from amarsoft_stock where branch_code = p_branch and in_stock group by tag),
  iss as (select * from public.stock_issues()),
  live as (select tag, array_agg(distinct branch_code) b from amarsoft_stock where in_stock group by tag),
  sold as (
    select i->>'tag' t, max(a.invoice_no) no, max(a.branch_code) b, max(a.sold_at) at
    from amarsoft_invoices a, jsonb_array_elements(a.items) i
    where a.kind = 'sale' and not a.is_deleted and i->>'tag' in (select tag from app) group by 1
  ),
  info as (select tag, max(type_name) t, max(karat) k, max(grams_in) gi from amarsoft_stock where tag in (select tag from app) group by tag),
  prob as (
    select a.id, a.tag, a.name, a.img, f.t type_name, f.k karat, f.gi grams_in,
      coalesce(s.reason, case when l.b is not null then 'elsewhere' when so.t is not null then 'sold' when f.tag is null then 'unknown_tag' else 'zeroed' end) reason,
      s.zeroed_at, s.entry_deleted_at, s.entry_deleted_on, s.replaced_by,
      coalesce(s.invoice_no, so.no) invoice_no, coalesce(s.invoice_at, so.at) invoice_at, coalesce(s.live_branches, l.b) live_branches
    from app a
    left join iss s on s.tag = a.tag
    left join live l on l.tag = a.tag
    left join sold so on so.t = a.tag
    left join info f on f.tag = a.tag
    where a.tag not in (select tag from am)
  ),
  acc as (
    select trim(split_part(machine, '#', 2)) acct, count(*) n,
      count(*) filter (where status = 'D' and trn_type = 'TSF') del
    from amarsoft_doc_events where branch_code = p_branch and at >= now() - interval '6 months' group by 1
  ),
  lost as (
    select trim(split_part(entry_deleted_on, '#', 2)) acct,
      jsonb_agg(jsonb_build_object('tag', tag, 'type', type_name, 'grams', grams_in, 'at', entry_deleted_at, 'new', replaced_by) order by entry_deleted_at) items
    from iss where reason = 'entry_deleted' and branch_code = p_branch group by 1
  )
  select jsonb_build_object(
    'photographed', (select count(*) from app),
    'matched', (select count(*) from am where tag in (select tag from app)),
    'matched_grams', (select round(coalesce(sum(g), 0)) from am where tag in (select tag from app)),
    'amarsoft', (select count(*) from am),
    'amarsoft_grams', (select round(coalesce(sum(g), 0)) from am),
    'no_code', (select count(*) from products p where p.branch_id = v_bid and p.status = 'available' and (p.barcode_value is null or p.barcode_value !~ '^\d{8}$')),
    'types', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
      select t type, k karat, count(*) n, round(sum(g)) grams, count(*) filter (where tag in (select tag from app)) photographed from am group by 1, 2) x),
    'problems', (select coalesce(jsonb_agg(to_jsonb(p) order by p.reason, p.tag), '[]') from prob p),
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object('acct', a.acct, 'person', m.person, 'n', a.n, 'deleted', a.del,
        'lost', coalesce(l.items, '[]')) order by a.n desc), '[]')
      from acc a left join amarsoft_machines m on m.machine = a.acct left join lost l on l.acct = a.acct),
    'lost_other', (select coalesce(jsonb_agg(jsonb_build_object('acct', l.acct, 'person', m.person, 'lost', l.items)), '[]')
      from lost l left join amarsoft_machines m on m.machine = l.acct where l.acct not in (select acct from acc))
  ) into v;
  return v;
end $$;
revoke all on function public.branch_photo_inventory(text) from public, anon;
grant execute on function public.branch_photo_inventory(text) to authenticated;
