-- «تقرير الشهر»: أرقام التشغيل لكل فرع في فترة (اللي ما تجيش من فواتير البائعين):
-- الإقفال اليومي، المصروفات، الصيانة، طلبات الإعادة، التحويلات، البلاغات على القطع، الجرد، شراء الذهب، الحجوزات،
-- والفواتير على مستوى الفرع كامل (كل البائعين والحساب المشترك): ممسوحة (وبعد الطباعة)، معدّلة، مرتجعات، آجل وسداده.
create or replace function public.month_report_ops(p_from date, p_to date)
returns table (branch_code text, days int, closing_days bigint, cash_diff_lyd numeric,
               expenses_n bigint, expenses_lyd numeric,
               repairs_in bigint, repairs_delivered bigint, repairs_late bigint,
               reorders_n bigint, transfers_out bigint, transfers_in bigint,
               stock_reports bigint, counts_n bigint, count_scans bigint,
               buybacks_n bigint, buybacks_grams numeric, reservations_n bigint,
               deleted_inv bigint, deleted_printed bigint, edited_inv bigint, returns_n bigint,
               credit_inv bigint, credit_lyd numeric, credit_paid_lyd numeric)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  s timestamptz := (p_from::timestamp at time zone 'Africa/Tripoli');
  e timestamptz := ((p_to + 1)::timestamp at time zone 'Africa/Tripoli');
  nd int := greatest(least(p_to, (now() at time zone 'Africa/Tripoli')::date) - p_from + 1, 0);
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor')) then raise exception 'admins only'; end if;
  return query
  with br as (select m.code, m.branch_id from amarsoft_branch_map m where not m.separate),
  inv as (
    select a.branch_code, a.id, a.invoice_no, a.invoice_date, a.kind, a.is_deleted, a.details
    from amarsoft_invoices a where a.sold_at >= s and a.sold_at < e
  ), ev as (
    select x.branch_code, x.trn_no, x.trn_date, min(x.at) filter (where x.status = 'A') a_at,
           max(x.at) filter (where x.status = 'E') e_at, bool_or(x.status = 'P') printed
    from amarsoft_doc_events x where x.trn_type = 'RSL' group by 1, 2, 3
  ), invs as (
    select i.branch_code,
      count(*) filter (where i.kind = 'sale' and i.is_deleted) deleted_inv,
      count(*) filter (where i.kind = 'sale' and i.is_deleted and coalesce(v.printed, false)) deleted_printed,
      count(*) filter (where i.kind = 'sale' and not i.is_deleted and v.e_at > v.a_at + interval '10 minutes') edited_inv,
      count(*) filter (where i.kind = 'return' and not i.is_deleted) returns_n,
      count(*) filter (where i.kind = 'sale' and not i.is_deleted and exists (select 1 from jsonb_array_elements(coalesce(i.details->'payments', '[]'::jsonb)) p where p->>'account' = 'SELL')) credit_inv,
      coalesce(sum((select sum(coalesce((p->>'amount_dirhams')::numeric, 0)) from jsonb_array_elements(coalesce(i.details->'payments', '[]'::jsonb)) p where p->>'account' = 'SELL')) filter (where i.kind = 'sale' and not i.is_deleted), 0) / 1000 credit_lyd
    from inv i left join ev v on v.branch_code = i.branch_code and v.trn_no = i.invoice_no and v.trn_date = i.invoice_date
    group by i.branch_code
  )
  select b.code, nd,
    (select count(distinct d.closing_date) from daily_closings d where d.branch_id = b.branch_id and d.closing_date between p_from and p_to),
    (select coalesce(sum(abs(d.diff_cash)), 0) from daily_closings d where d.branch_id = b.branch_id and d.closing_date between p_from and p_to),
    (select count(*) from expenses x where x.branch_id = b.branch_id and x.expense_date between p_from and p_to),
    (select coalesce(sum(x.amount), 0) from expenses x where x.branch_id = b.branch_id and x.expense_date between p_from and p_to),
    (select count(*) from repair_tickets r where r.branch_id = b.branch_id and r.received_at >= s and r.received_at < e),
    (select count(*) from repair_tickets r where r.branch_id = b.branch_id and r.delivered_at >= s and r.delivered_at < e),
    (select count(*) from repair_tickets r where r.branch_id = b.branch_id and r.promised_at >= s and r.promised_at < e
       and r.cancelled_at is null and (r.delivered_at is null or r.delivered_at > r.promised_at) and coalesce(r.ready_at, r.delivered_at, now()) > r.promised_at),
    (select count(*) from product_reorder_requests q where q.branch_id = b.branch_id and q.created_at >= s and q.created_at < e),
    (select count(*) from transfers t where t.from_branch_id = b.branch_id and t.created_at >= s and t.created_at < e),
    (select count(*) from transfers t where t.to_branch_id = b.branch_id and t.created_at >= s and t.created_at < e),
    (select count(*) from stock_issue_reports r where r.branch_code = b.code and r.reported_at >= s and r.reported_at < e),
    (select count(*) from amarsoft_counts c where c.branch_code = b.code and c.started_at >= s and c.started_at < e),
    (select count(*) from amarsoft_count_scans cs join amarsoft_counts c on c.id = cs.count_id where c.branch_code = b.code and cs.scanned_at >= s and cs.scanned_at < e),
    (select count(*) from gold_buybacks g where g.branch_id = b.branch_id and g.created_at >= s and g.created_at < e),
    (select coalesce(sum(g.net_weight_grams), 0) from gold_buybacks g where g.branch_id = b.branch_id and g.created_at >= s and g.created_at < e),
    (select count(*) from reservations r where r.branch_id = b.branch_id and r.created_at >= s and r.created_at < e),
    coalesce(iv.deleted_inv, 0), coalesce(iv.deleted_printed, 0), coalesce(iv.edited_inv, 0), coalesce(iv.returns_n, 0),
    coalesce(iv.credit_inv, 0), round(coalesce(iv.credit_lyd, 0), 0),
    (select round(coalesce(sum(cp.amount_dirhams), 0) / 1000.0, 0) from credit_payments cp join amarsoft_invoices a on a.id = cp.invoice_id
      where a.branch_code = b.code and cp.paid_on between p_from and p_to)
  from br b left join invs iv on iv.branch_code = b.code
  order by b.code;
end $$;
grant execute on function public.month_report_ops(date, date) to authenticated;
