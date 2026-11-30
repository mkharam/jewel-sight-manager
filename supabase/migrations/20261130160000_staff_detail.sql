-- «أرقام البائعين»: الأرقام اللي ناقصة باش كل موظف يبان كامل في قائمة وحدة:
--  • السعر الحقيقي: كم يبيع الجرام عيار 18 وعيار 21 بالدينار (من سطور الفواتير).
--  • طرق الدفع: آجل (SELL) عدد وقيمة، كاش، حوالة.
--  • فواتير ممسوحة (ومنها بعد ما انطبعت)، وفواتير تعدّلت بعد تسجيلها بأكثر من 10 دقايق.
--  • التسجيل في أمارسوفت: في وقتها / نفس اليوم بعد ما مشى الزبون / في يوم بعده (_amarsoft_entry).
--  • أكبر فاتورة بالدينار.
-- نفس فلترة amarsoft_staff_eval: فواتير البيع في الفترة (sold_at)، بائع مسجّل، مش حساب المحل.
create or replace function public.amarsoft_staff_detail(p_start timestamptz, p_end timestamptz)
returns table (branch_code text, sman text,
               g18 numeric, lyd18 numeric, g21 numeric, lyd21 numeric,
               credit_inv bigint, credit_lyd numeric, cash_lyd numeric, bank_lyd numeric, card_lyd numeric,
               deleted_inv bigint, deleted_printed bigint, edited_inv bigint,
               on_time bigint, same_day_late bigint, late_entry bigint, entry_known bigint,
               biggest_lyd numeric)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor')) then raise exception 'admins only'; end if;
  return query
  with inv as (
    select a.branch_code, a.sman, a.invoice_no, a.invoice_date, a.is_deleted, a.items, a.details, a.net_dirhams
    from amarsoft_invoices a
    where a.kind = 'sale' and a.sman is not null and a.sold_at >= p_start and a.sold_at < p_end
      and not public.amarsoft_is_store_sman(a.branch_code, a.sman)
      and a.branch_code not in (select m.code from amarsoft_branch_map m where m.separate)
  ), ev as (
    select e.branch_code, e.trn_no, e.trn_date,
           min(e.at) filter (where e.status = 'A') a_at, max(e.at) filter (where e.status = 'E') e_at, bool_or(e.status = 'P') printed
    from amarsoft_doc_events e where e.trn_type = 'RSL'
    group by 1, 2, 3
  ), ent as (select * from public._amarsoft_entry()),
  ln as (
    select i.branch_code, i.sman, left(coalesce(it->>'code', ''), 2) k,
           coalesce((it->>'grams')::numeric, 0) g, coalesce((it->>'amount_dirhams')::numeric, 0) / 1000 amt
    from inv i, jsonb_array_elements(i.items) it where not i.is_deleted
  ), kar as (
    select l.branch_code, l.sman,
           sum(l.g) filter (where l.k = '18') g18, sum(l.amt) filter (where l.k = '18') lyd18,
           sum(l.g) filter (where l.k = '21') g21, sum(l.amt) filter (where l.k = '21') lyd21
    from ln l group by 1, 2
  ), pay as (
    select i.branch_code, i.sman, i.invoice_no, p->>'account' acc, coalesce((p->>'amount_dirhams')::numeric, 0) / 1000 amt
    from inv i, jsonb_array_elements(coalesce(i.details->'payments', '[]'::jsonb)) p where not i.is_deleted
  ), pays as (
    select y.branch_code, y.sman,
           count(distinct y.invoice_no) filter (where y.acc = 'SELL') credit_inv, sum(y.amt) filter (where y.acc = 'SELL') credit_lyd,
           sum(y.amt) filter (where y.acc = 'CASH') cash_lyd, sum(y.amt) filter (where y.acc = 'BANK') bank_lyd, sum(y.amt) filter (where y.acc = 'C') card_lyd
    from pay y group by 1, 2
  ), per as (
    select i.branch_code, i.sman,
           count(*) filter (where i.is_deleted) deleted_inv,
           count(*) filter (where i.is_deleted and coalesce(v.printed, false)) deleted_printed,
           count(*) filter (where not i.is_deleted and v.e_at > v.a_at + interval '10 minutes') edited_inv,
           count(*) filter (where not i.is_deleted and x.late_days = 0 and x.printed_ok) on_time,
           count(*) filter (where not i.is_deleted and x.late_days = 0 and not x.printed_ok) same_day_late,
           count(*) filter (where not i.is_deleted and x.late_days > 0) late_entry,
           count(*) filter (where not i.is_deleted and x.trn_no is not null) entry_known,
           max(i.net_dirhams / 1000) filter (where not i.is_deleted) biggest_lyd
    from inv i
    left join ev v on v.branch_code = i.branch_code and v.trn_no = i.invoice_no and v.trn_date = i.invoice_date
    left join ent x on x.branch_code = i.branch_code and x.trn_no = i.invoice_no and x.trn_date = i.invoice_date
    group by 1, 2
  )
  select p.branch_code, p.sman,
         round(coalesce(k.g18, 0), 2), round(coalesce(k.lyd18, 0), 0), round(coalesce(k.g21, 0), 2), round(coalesce(k.lyd21, 0), 0),
         coalesce(s.credit_inv, 0), round(coalesce(s.credit_lyd, 0), 0), round(coalesce(s.cash_lyd, 0), 0), round(coalesce(s.bank_lyd, 0), 0), round(coalesce(s.card_lyd, 0), 0),
         p.deleted_inv, p.deleted_printed, p.edited_inv, p.on_time, p.same_day_late, p.late_entry, p.entry_known,
         round(coalesce(p.biggest_lyd, 0), 0)
  from per p
  left join kar k on k.branch_code = p.branch_code and k.sman = p.sman
  left join pays s on s.branch_code = p.branch_code and s.sman = p.sman;
end $$;
grant execute on function public.amarsoft_staff_detail(timestamptz, timestamptz) to authenticated;
