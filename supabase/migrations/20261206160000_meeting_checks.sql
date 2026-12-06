-- «قبل الاجتماع — تصليحات»: فواتير الشهر اللي تبي مراجعة قبل ما تنعلن الأرقام.
--   internal:  فواتير مسبوك/كسر/بضاعة — طالعة من الحسبة (للعلم).
--   suspect:   فاتورة بلا اسم زبون، 50 جم وفوق، وسعر الجرام أقل من 85% من المعتاد في الفرع (عيار 18) —
--              غالباً جملة ولا مسبوك ما تكتبش اسمه، وتنحسب للبائع وللفرع لين يتصلّح اسمها في أمارسوفت.
--   no_seller: فواتير بلا اسم بائع — ما تنحسب لحتى حد في الجوايز.
create or replace function public.meeting_checks(p_start timestamptz, p_end timestamptz)
returns jsonb
language sql stable security definer set search_path to 'public'
as $$
  with inv as (
    select a.branch_code, a.invoice_no, a.invoice_date, a.sman, a.details->>'customer' customer,
           public.amarsoft_internal_customer(a.details->>'customer') internal,
           (select coalesce(sum((i->>'grams')::numeric), 0) from jsonb_array_elements(a.items) i) g,
           (select count(*) from jsonb_array_elements(a.items) i) lines,
           a.net_dirhams
    from amarsoft_invoices a
    where public.has_role(auth.uid(), 'admin')
      and a.kind = 'sale' and not a.is_deleted and a.sold_at >= p_start and a.sold_at < p_end
      and a.branch_code not in (select x.code from amarsoft_branch_map x where x.separate)
  ), med as (
    select a.branch_code,
           percentile_cont(0.5) within group (order by (i->>'amount_dirhams')::numeric / 1000 / (i->>'grams')::numeric) m
    from amarsoft_invoices a cross join jsonb_array_elements(a.items) i
    where a.kind = 'sale' and not a.is_deleted and a.sold_at >= p_start and a.sold_at < p_end
      and not public.amarsoft_internal_customer(a.details->>'customer')
      and (i->>'grams')::numeric > 0 and (i->>'amount_dirhams')::numeric > 0
      and public.amarsoft_karat_of((i->>'purity')::numeric) = '18'
    group by 1
  )
  select jsonb_build_object(
    'internal', (select coalesce(jsonb_agg(jsonb_build_object('branch_code', branch_code, 'invoice_no', invoice_no, 'date', invoice_date,
                   'customer', customer, 'grams', round(g, 2)) order by invoice_date, invoice_no), '[]'::jsonb)
                 from inv where internal),
    'suspect', (select coalesce(jsonb_agg(jsonb_build_object('branch_code', i.branch_code, 'invoice_no', i.invoice_no, 'date', i.invoice_date,
                   'seller', coalesce(nullif(btrim(s.name), ''), i.sman), 'grams', round(i.g, 2), 'lines', i.lines,
                   'rate', round(i.net_dirhams / 1000.0 / i.g), 'usual', round(m.m::numeric)) order by i.invoice_date, i.invoice_no), '[]'::jsonb)
                from inv i
                join med m on m.branch_code = i.branch_code
                left join amarsoft_salesmen s on s.branch_code = i.branch_code and s.sman = i.sman
                where not i.internal and nullif(btrim(coalesce(i.customer, '')), '') is null
                  and i.g >= 50 and i.net_dirhams / 1000.0 / i.g < 0.85 * m.m),
    'no_seller', (select coalesce(jsonb_agg(jsonb_build_object('branch_code', branch_code, 'invoices', n, 'grams', round(g, 1)) order by branch_code), '[]'::jsonb)
                  from (select branch_code, count(*) n, sum(g) g from inv where sman is null and not internal group by 1) x)
  )
$$;

revoke execute on function public.meeting_checks(timestamptz, timestamptz) from public, anon;
grant execute on function public.meeting_checks(timestamptz, timestamptz) to authenticated;
