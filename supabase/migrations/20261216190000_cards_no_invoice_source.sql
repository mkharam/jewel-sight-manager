-- «بطاقات جديدة بلا فاتورة»: منين طلعت كل بطاقة — الفرع، الطريقة (من البرنامج، QR الفرع، أول مسح، الإدارة…)،
-- ومين طلّعها من البرنامج.
drop function if exists public.loyalty_cards_no_invoice(integer);
create function public.loyalty_cards_no_invoice(p_days integer default 7)
returns table(customer_id text, full_name text, phone9 text, created_at timestamptz, branch_code text, issued_here boolean,
              how text, issuer text)
language sql stable security definer set search_path to 'public' as $function$
  with mine as (select code from loyalty_counter_branches()),
  lead as (select count(*) > 1 v from mine),
  cb as (select * from mstrmnd_customer_branches_all())
  select c.id, c.full_name, c.phone9, c.created_at,
         coalesce(i.branch_code, cb.branch_code), i.phone9 is not null,
         case when i.phone9 is not null then case when i.branch_code is null then 'من البرنامج (الإدارة)' else 'من البرنامج' end
              else cb.how end,
         nullif(p.full_name, '')
  from mstrmnd_customers c
  left join cb on cb.customer_id = c.id
  left join lateral (select x.phone9, x.branch_code, x.issued_by from mstrmnd_issued_cards x where x.phone9 = c.phone9 order by x.created_at desc limit 1) i on true
  left join profiles p on p.id = i.issued_by
  where c.created_at >= now() - make_interval(days => greatest(p_days, 1))
    and c.phone9 is not null
    and (coalesce(i.branch_code, cb.branch_code) in (select code from mine)
         or (coalesce(i.branch_code, cb.branch_code) is null and (select v from lead)))
    and not exists (
      select 1 from amarsoft_invoices a
      where a.kind = 'sale' and not a.is_deleted and a.sold_at >= c.created_at - interval '1 day'
        and right(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g'), 9) = c.phone9
    )
  order by c.created_at desc;
$function$;
revoke execute on function public.loyalty_cards_no_invoice(integer) from public, anon;
grant execute on function public.loyalty_cards_no_invoice(integer) to authenticated;
