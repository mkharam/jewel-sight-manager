-- Stock totals on every page sum amarsoft_stock.in_stock (Amarsoft's closing balance > 0). Some pieces have a zero
-- balance but were never sold (see amarsoft_row_present, 20261221220000): they may still be in the shop, or may have
-- gone back to the supplier. The synced data cannot tell which (the document log has no supplier-return type and no
-- tags), so confirmed totals stay as they are and these pieces are listed apart, with their own count and weight.

-- One list for all pages. Same rule as the stock count (amarsoft_count_result): present by amarsoft_row_present, zero
-- balance, and not in stock in another branch. A piece on a live sale invoice (not returned since) is sold.
-- entry_deleted: its receiving document (TSF) was deleted, so most likely it was re-entered under a new number.
create or replace function public.amarsoft_stock_uncertain()
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  with zero as materialized (
    select s.* from amarsoft_stock s
    where public.is_manager_or_admin(auth.uid()) and not s.in_stock and amarsoft_row_present(s)
      and not exists (select 1 from amarsoft_stock o where o.tag = s.tag and o.in_stock)
  ), sold as (
    select i->>'tag' tag
    from amarsoft_invoices a cross join jsonb_array_elements(a.items) i
    where not a.is_deleted and a.kind in ('sale', 'return') and i->>'tag' in (select z.tag from zero z)
    group by 1
    having max(a.sold_at) filter (where a.kind = 'sale') > coalesce(max(a.sold_at) filter (where a.kind = 'return'), '-infinity')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'tag', z.tag, 'branch_code', z.branch_code, 'type_name', coalesce(z.type_name, z.type_code), 'karat', z.karat,
           'grams', z.grams_in, 'received_on', z.received_on,
           'supplier_code', coalesce(nullif(z.supplier_code, ''), '—'), 'supplier_name', z.supplier_name,
           'entry_deleted', z.tag ~ '^\d{8}$' and exists (
             select 1 from amarsoft_doc_events e
             where e.trn_type = 'TSF' and e.status = 'D' and e.branch_code = left(z.tag, 2)
               and e.trn_date = z.received_on and ltrim(e.trn_no, '0') = ltrim(right(z.tag, 6), '0'))
         ) order by z.branch_code, z.grams_in desc, z.tag), '[]'::jsonb)
  from zero z
  where z.tag not in (select sold.tag from sold);
$function$;
revoke all on function public.amarsoft_stock_uncertain() from public, anon;
grant execute on function public.amarsoft_stock_uncertain() to authenticated;

-- Suppliers: "sold" was every piece with a zero balance, so never-sold pieces were reported as sold.
create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;

do $$
declare d text;
begin
  d := pg_get_functiondef('public.amarsoft_suppliers(date, date)'::regprocedure);
  d := pg_temp.rep(d, 'select st.*, coalesce(nullif(st.supplier_code, ''''), ''—'') code',
                      'select st.*, amarsoft_row_present(st) present, coalesce(nullif(st.supplier_code, ''''), ''—'') code');
  d := pg_temp.rep(d, 'count(*), count(*) filter (where not s.in_stock),', 'count(*), count(*) filter (where not s.present),');
  execute d;

  d := pg_get_functiondef('public.amarsoft_supplier_detail(text)'::regprocedure);
  d := pg_temp.rep(d, 'count(*) filter (where not in_stock) sold_pcs', 'count(*) filter (where not amarsoft_row_present(amarsoft_stock)) sold_pcs');
  execute d;
end $$;
