-- Amarsoft's stk4wd closing balance (GRCLSQTY) stays 0 for some pieces that were never sold (no sale date, no
-- invoice) while Amarsoft's own screen shows them in stock (checked 21/12: 11 photographed sets in 01, لوزان/الفيحاء).
-- For matching app pieces, such a row counts as in stock: in_stock, or never sold and received with a weight.
create or replace function public.amarsoft_row_present(st public.amarsoft_stock)
returns boolean language sql immutable set search_path to 'public' as $$
  select st.in_stock or (st.sold_on is null and coalesce(st.grams_in, 0) > 0)
$$;

create or replace function public.products_check_amarsoft()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  v_tag text := amarsoft_tag_key(new.barcode_value);
  s record;
begin
  if tg_op = 'UPDATE' and new.barcode_value is not distinct from old.barcode_value
     and new.branch_id is not distinct from old.branch_id then
    return new;
  end if;
  if v_tag is null then
    new.amarsoft_status := null; new.amarsoft_branch_code := null; new.amarsoft_checked_at := null;
    return new;
  end if;
  select st.branch_code, st.in_stock, amarsoft_row_present(st) present, coalesce(nullif(st.grams, 0), st.grams_in) grams, st.karat into s
  from amarsoft_stock st where st.tag = v_tag
  order by amarsoft_row_present(st) desc, st.in_stock desc, (st.branch_id = new.branch_id) desc, st.updated_at desc limit 1;
  new.amarsoft_status := case when s.branch_code is null then 'pending' when s.present then 'matched' else 'sold' end;
  new.amarsoft_branch_code := s.branch_code;
  new.amarsoft_checked_at := now();
  if s.present then
    if new.weight_grams is null and s.grams > 0 then new.weight_grams := s.grams; end if;
    if new.karat is null and s.karat in ('18', '21', '24') then new.karat := s.karat || 'K'; end if;
  end if;
  return new;
end $function$;

create or replace function public.amarsoft_recheck_pending()
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare v_pending int; v_sold int; v_weights int; v_branch int;
begin
  with hit as (
    select distinct on (p.id) p.id, st.branch_code, amarsoft_row_present(st) present
    from products p join amarsoft_stock st on st.tag = amarsoft_tag_key(p.barcode_value)
    where p.amarsoft_status = 'pending'
    order by p.id, amarsoft_row_present(st) desc, st.in_stock desc, (st.branch_id = p.branch_id) desc, st.updated_at desc
  )
  update products p set amarsoft_status = case when hit.present then 'matched' else 'sold' end,
         amarsoft_branch_code = hit.branch_code, amarsoft_checked_at = now()
  from hit where p.id = hit.id;
  get diagnostics v_pending = row_count;

  update products p set amarsoft_status = 'sold', amarsoft_checked_at = now(),
         status = case when p.status::text = 'available' then 'sold'::product_status else p.status end
  where p.amarsoft_status = 'matched'
    and not exists (select 1 from amarsoft_stock st where st.tag = amarsoft_tag_key(p.barcode_value) and amarsoft_row_present(st))
    and exists (select 1 from amarsoft_stock st where st.tag = amarsoft_tag_key(p.barcode_value));
  get diagnostics v_sold = row_count;

  -- Matched piece now in stock in its own branch (moved there in Amarsoft): follow it.
  update products p set amarsoft_branch_code = m.code, amarsoft_checked_at = now()
  from amarsoft_branch_map m
  where m.branch_id = p.branch_id and p.amarsoft_status = 'matched' and p.amarsoft_branch_code is distinct from m.code
    and exists (select 1 from amarsoft_stock st where st.tag = amarsoft_tag_key(p.barcode_value)
                and st.branch_code = m.code and amarsoft_row_present(st));
  get diagnostics v_branch = row_count;

  with w as (
    select distinct on (p.id) p.id, coalesce(nullif(st.grams, 0), st.grams_in) grams, st.karat
    from products p join amarsoft_stock st on st.tag = amarsoft_tag_key(p.barcode_value) and amarsoft_row_present(st)
    where p.amarsoft_status = 'matched' and (p.weight_grams is null or p.karat is null)
    order by p.id, (st.branch_id = p.branch_id) desc, st.updated_at desc
  )
  update products p set weight_grams = coalesce(p.weight_grams, nullif(w.grams, 0)),
         karat = coalesce(p.karat, case when w.karat in ('18', '21', '24') then w.karat || 'K' end)
  from w where p.id = w.id;
  get diagnostics v_weights = row_count;

  return v_pending + v_sold + v_branch + v_weights;
end $function$;

-- Pieces marked sold only because of that zero balance (still on display in the app) go back to matched.
update products p set amarsoft_status = 'pending' where p.status = 'available' and p.amarsoft_status = 'sold';
select public.amarsoft_recheck_pending();
