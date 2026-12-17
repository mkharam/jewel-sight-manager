-- «لوحة الولاء»: فواتير الزبون برقمه (آخر 9 أرقام) من كل الفروع، باش لما يسأل على فاتورة نوصلولها بسرعة.
-- لكل فاتورة: الفرع والرقم والوقت والبايع والقيمة والوزن والخصم، والقطع (الوصف والعيار والوزن والسعر).
-- للموظفين اللي عندهم فرع في «لوحة الولاء» بس (loyalty_counter_branches)؛ الزباين الداخليين (مسبوك/كسر) برّا.
create or replace function public.loyalty_customer_invoices(p_phone9 text)
returns table(invoice_id bigint, branch_code text, branch_name text, invoice_no text, kind text, sold_at timestamptz,
              net_ld numeric, grams numeric, discount_ld numeric, salesman text, is_deleted boolean, customer_name text, pieces jsonb)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
begin
  if p_phone9 !~ '^\d{9}$' or not exists (select 1 from public.loyalty_counter_branches()) then return; end if;
  return query
  select a.id, a.branch_code, regexp_replace(coalesce(b.name, a.branch_code), '^\d+\s*-\s*', ''), a.invoice_no, a.kind, a.sold_at,
         a.net_dirhams / 1000.0, coalesce((a.details->>'grams')::numeric, 0),
         (coalesce((a.details->>'discount_dirhams')::numeric, 0)
          + coalesce((select sum((it->>'discount_dirhams')::numeric) from jsonb_array_elements(a.items) it), 0)) / 1000.0,
         case when sm.shared then 'بيعة مشتركة' else coalesce(nullif(trim(sm.name), ''), nullif(trim(a.sman), '')) end,
         a.is_deleted, nullif(trim(a.details->>'customer'), ''),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'desc', nullif(trim(it->>'desc'), ''), 'code', nullif(trim(it->>'code'), ''),
                     'grams', (it->>'grams')::numeric, 'pcs', (it->>'pcs')::numeric,
                     'ld', round(coalesce((it->>'amount_dirhams')::numeric, 0) / 1000.0))
                   order by ord)
                   from jsonb_array_elements(a.items) with ordinality x(it, ord)), '[]'::jsonb)
  from amarsoft_invoices a
  left join amarsoft_branch_map bm on bm.code = a.branch_code
  left join branches b on b.id = bm.branch_id
  left join amarsoft_salesmen sm on sm.branch_code = a.branch_code and sm.sman = a.sman
  where a.kind in ('sale', 'return')
    and right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) = p_phone9
    and not public.amarsoft_internal_customer(a.details->>'customer')
  order by a.sold_at desc
  limit 200;
end $$;
revoke all on function public.loyalty_customer_invoices(text) from public, anon;
grant execute on function public.loyalty_customer_invoices(text) to authenticated, service_role;
