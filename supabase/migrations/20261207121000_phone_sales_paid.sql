-- «بيع من التلفون»: البيع بالآجل غالباً جزء مدفوع توا والباقي دين (في الجرابة: نقداً + آجل في نفس الفاتورة).
-- البياع يكتب المقدّم، وشاشة «فاتورة أمارسوفت» تقوله كم يكتب في كل طريقة دفع.
alter table public.phone_sales
  add column if not exists paid_dirhams bigint check (paid_dirhams is null or paid_dirhams >= 0);

drop function if exists public.phone_sales_list(date, text);
create function public.phone_sales_list(p_from date default null, p_branch text default null)
returns table(
  id uuid, branch_code text, created_at timestamptz, created_by uuid, seller text,
  customer_name text, customer_phone text, payment text, agreed_dirhams bigint, note text, items jsonb,
  status text, issues jsonb, matched_at timestamptz,
  invoice_id bigint, invoice_no text, invoice_net bigint, invoice_sman text, invoice_customer text, invoice_seen_at timestamptz,
  gross_dirhams bigint, loyalty_pct numeric, paid_dirhams bigint
)
language sql stable security definer set search_path = public as $$
  select p.id, p.branch_code, p.created_at, p.created_by, pr.full_name,
         p.customer_name, p.customer_phone, p.payment, p.agreed_dirhams, p.note, p.items,
         p.status, p.issues, p.matched_at,
         a.id, a.invoice_no, a.net_dirhams::bigint, coalesce(s.name, a.sman), nullif(trim(a.details->>'customer'), ''), a.first_seen_at,
         p.gross_dirhams, p.loyalty_pct, p.paid_dirhams
  from phone_sales p
  left join amarsoft_invoices a on a.id = p.invoice_id
  left join profiles pr on pr.id = p.created_by
  left join amarsoft_salesmen s on s.branch_code = a.branch_code and s.sman = a.sman
  where p.created_at >= (coalesce(p_from, (now() at time zone 'Africa/Tripoli')::date)::timestamp at time zone 'Africa/Tripoli')
    and (p_branch is null or p.branch_code = p_branch)
    and (
      p.created_by = auth.uid() or public.is_admin_or_supervisor(auth.uid())
      or (public.has_role(auth.uid(), 'manager') and p.branch_code = public.my_branch_code())
    )
  order by p.created_at desc
  limit 300
$$;

revoke execute on function public.phone_sales_list(date, text) from public, anon;
grant execute on function public.phone_sales_list(date, text) to authenticated;
