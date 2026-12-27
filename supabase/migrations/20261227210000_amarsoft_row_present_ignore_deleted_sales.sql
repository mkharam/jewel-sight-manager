-- A deleted Amarsoft sale leaves "last sale date" (LASTSDATE) on its pieces; Amarsoft does not clear it.
-- So a sold_on date only counts when a live (not deleted) sale invoice holds the piece, or when no
-- deleted sale on that date explains it (older sales may predate the invoices we have).
-- Applied to the live project on 2026-12-27 after test invoice 01/1359 marked 8 pieces sold.
create index if not exists amarsoft_invoices_items_gin on public.amarsoft_invoices using gin (items jsonb_path_ops);

create or replace function public.amarsoft_row_present(st amarsoft_stock)
returns boolean
language sql
stable
set search_path to 'public'
as $function$
  select st.in_stock
      or (coalesce(st.grams_in, 0) > 0
          and (st.sold_on is null
               or (exists (select 1 from amarsoft_invoices i
                           where i.is_deleted and i.kind = 'sale' and i.branch_code = st.branch_code
                             and i.invoice_date = st.sold_on
                             and i.items @> jsonb_build_array(jsonb_build_object('tag', st.tag)))
                   and not exists (select 1 from amarsoft_invoices i
                                   where not i.is_deleted and i.kind = 'sale'
                                     and i.items @> jsonb_build_array(jsonb_build_object('tag', st.tag))))))
$function$;
