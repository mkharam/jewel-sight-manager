-- المتصدرون (الإدارة بس): فواتير بائع واحد في الفترة، كل فاتورة بشن ناقصها — في وقتها (وقت البيع، وقت ما دخلت
-- المنظومة، وقت الطباعة)، بطاقة الولاء، اسم ورقم الزبون، زبون راجع ولا جديد، والقطع القديمة (أكثر من سنة). نفس شروط leaderboard_quality بالضبط (نفس الفواتير ونفس الحسبة).
drop function if exists public.leaderboard_invoice_issues(timestamptz, timestamptz, text, text);
create function public.leaderboard_invoice_issues(p_start timestamptz, p_end timestamptz, p_branch text, p_sman text)
returns table(invoice_no text, invoice_date date, sold_at timestamptz, grams numeric, customer text, phone text,
              has_card boolean, added_at timestamptz, printed_at timestamptz, machine text, late_days int,
              printed_ok boolean, on_time boolean, outage boolean,
              repeat_customer boolean, pcs int, old_pcs int)
language plpgsql stable security definer set search_path = public
as $$
declare tpl int; stpl int;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'not allowed';
  end if;
  select s.template_id, s.stamp_template_id into tpl, stpl from mstrmnd_sync_settings s where s.id = 1;
  return query
  with inv as (
    select a.invoice_no, a.invoice_date, a.sold_at, a.branch_code, a.items,
           nullif(btrim(coalesce(a.details->>'customer', '')), '') cname,
           case when length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
                then right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) end p9
    from amarsoft_invoices a
    where a.kind = 'sale' and not a.is_deleted and a.branch_code = p_branch and a.sman = p_sman
      and a.sold_at >= p_start and a.sold_at < p_end
      and not public.amarsoft_internal_customer(a.details->>'customer')
  ),
  crd as (
    select c.phone9, bool_or((k->>'template_id')::int in (tpl, stpl)) has_card
    from mstrmnd_customers c, jsonb_array_elements(c.cards) k
    where c.phone9 in (select i.p9 from inv i) group by c.phone9
  ),
  ev as (
    select e.trn_no, e.trn_date,
           min(e.at) filter (where e.status = 'A') added_at,
           min(e.at) filter (where e.status = 'P') printed_at,
           min(trim(split_part(e.machine, '#', 2))) filter (where e.status = 'A') machine
    from amarsoft_doc_events e
    where e.trn_type = 'RSL' and e.status in ('A', 'P') and e.branch_code = p_branch
      and (e.trn_no, e.trn_date) in (select i.invoice_no, i.invoice_date from inv i)
    group by 1, 2
    having min(e.at) filter (where e.status = 'A') is not null
  ),
  first_buy as (
    select right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) p9, min(a.sold_at) first_at
    from amarsoft_invoices a where a.kind = 'sale' and not a.is_deleted and length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
      and right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) in (select i.p9 from inv i)
    group by 1
  )
  select i.invoice_no, i.invoice_date, i.sold_at,
         round((select coalesce(sum(coalesce((it->>'grams')::numeric, 0)), 0) from jsonb_array_elements(i.items) it), 2),
         i.cname, case when i.p9 is not null then '0' || i.p9 end,
         coalesce(c.has_card, false),
         v.added_at, v.printed_at, v.machine,
         case when v.added_at is not null then greatest((v.added_at at time zone 'Africa/Tripoli')::date - i.invoice_date, 0)::int end,
         case when v.added_at is not null then coalesce(v.printed_at between v.added_at - interval '1 minute' and v.added_at + interval '10 minutes', false) end,
         case when v.added_at is not null and not o.hit
              then (v.added_at at time zone 'Africa/Tripoli')::date <= i.invoice_date
                   and coalesce(v.printed_at between v.added_at - interval '1 minute' and v.added_at + interval '10 minutes', false) end,
         o.hit,
         case when i.p9 is not null then coalesce(f.first_at < i.sold_at, false) end,
         l.pcs, l.old_pcs
  from inv i
  left join first_buy f on f.p9 = i.p9
  cross join lateral (
    select coalesce(sum(coalesce((it->>'pcs')::numeric, 1)), 0)::int pcs,
           coalesce(sum(coalesce((it->>'pcs')::numeric, 1)) filter (where (i.sold_at at time zone 'Africa/Tripoli')::date
             - (select min(s.received_on) from amarsoft_stock s where s.tag = it->>'tag' and it->>'tag' is not null) > 365), 0)::int old_pcs
    from jsonb_array_elements(i.items) it) l
  left join crd c on c.phone9 = i.p9
  left join ev v on v.trn_no = i.invoice_no and v.trn_date = i.invoice_date
  cross join lateral (select exists (select 1 from entry_outages x where x.status = 'approved' and x.branch_code = i.branch_code
                        and x.day = i.invoice_date and (x.invoices is null or i.invoice_no = any(x.invoices))) hit) o
  order by i.sold_at desc;
end $$;

revoke all on function public.leaderboard_invoice_issues(timestamptz, timestamptz, text, text) from public, anon;
grant execute on function public.leaderboard_invoice_issues(timestamptz, timestamptz, text, text) to authenticated;
