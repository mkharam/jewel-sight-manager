-- «آخر التغييرات» في «شيّك قطعة» (قبل ما تبحث): كل قطعة صارلها حاجة — مستند إدخالها انمسح، فاتورة بيعها انمسحت
-- (وبالذات المسح «بدل فاتورة رجوع»: الفاتورة تطبعت ولا انمسحت في يوم غير يوم البيع)، تعدّل سطرها في فاتورة ولا
-- تشال منها، رجعت بفاتورة رجوع، تبدّلت في مخزون أمارسوفت، ولا تبلّغ عليها. من سجل مستندات أمارسوفت (من فبراير 2025)
-- ونسخ الفواتير القديمة وتبديلات المخزون.

create or replace function public.stock_recent_changes(p_days int default 30)
returns table (tag text, at timestamptz, kind text, branch_code text, machine text, detail jsonb)
language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => greatest(least(coalesce(p_days, 30), 800), 1));
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager')) then
    raise exception 'managers only';
  end if;
  return query
  -- (1) مستند إدخال انمسح (TSF رقم = رقم القطعة). date_match: تاريخ المستند = يوم دخول القطعة (أكيد نفس القطعة).
  select e.branch_code || lpad(e.trn_no, 6, '0'), e.at, 'entry_deleted'::text, e.branch_code, e.machine,
         jsonb_build_object('doc', e.trn_no, 'doc_date', e.trn_date,
           'date_match', exists (select 1 from amarsoft_stock s where s.tag = e.branch_code || lpad(e.trn_no, 6, '0') and s.received_on = e.trn_date),
           'in_stock', exists (select 1 from amarsoft_stock s where s.tag = e.branch_code || lpad(e.trn_no, 6, '0') and s.in_stock))
  from amarsoft_doc_events e
  where e.trn_type = 'TSF' and e.status = 'D' and e.trn_no ~ '^\d{1,6}$' and e.at >= since
    and exists (select 1 from amarsoft_stock s where s.tag = e.branch_code || lpad(e.trn_no, 6, '0'))

  union all
  -- (2) فاتورة بيع انمسحت: القطع اللي كانت فيها (من النسخة المحفوظة). printed/later_day = غالباً «مسح بدل رجوع».
  select i->>'tag', e.at, 'invoice_deleted', e.branch_code, e.machine,
         jsonb_build_object('invoice', e.trn_no, 'sale_date', e.trn_date, 'customer', h.customer, 'sman', h.sman, 'net', h.net_dirhams,
           'grams', i->'grams', 'amount', i->'amount_dirhams',
           'printed', exists (select 1 from amarsoft_doc_events p where p.trn_type = 'RSL' and p.branch_code = e.branch_code and p.trn_no = e.trn_no and p.status = 'P' and p.at < e.at),
           'later_day', (e.at at time zone 'Africa/Tripoli')::date > e.trn_date,
           'minutes', round(extract(epoch from e.at - coalesce((select min(a.at) from amarsoft_doc_events a where a.trn_type = 'RSL' and a.branch_code = e.branch_code and a.trn_no = e.trn_no and a.status = 'A'), e.at)) / 60),
           'in_stock', exists (select 1 from amarsoft_stock s where s.tag = i->>'tag' and s.in_stock),
           'returned', exists (select 1 from amarsoft_invoices r, jsonb_array_elements(r.items) ri where r.kind = 'return' and not r.is_deleted and ri->>'tag' = i->>'tag'))
  from amarsoft_doc_events e
  join lateral (select h.* from amarsoft_invoice_history h where h.branch_code = e.branch_code and h.invoice_no = e.trn_no and h.kind = 'sale'
                order by (h.source = 'deleted') desc, h.first_seen_at desc limit 1) h on true
  cross join lateral jsonb_array_elements(h.items) i
  where e.trn_type = 'RSL' and e.status = 'D' and e.at >= since and coalesce(i->>'tag', '') ~ '^\d{6,}$'

  union all
  -- (3) فاتورة تعدّلت: القطعة تشالت منها، ولا وزنها/سعرها تبدّل (نسخة قديمة مقابل الفاتورة توا).
  select i->>'tag', h.first_seen_at, case when cur.line is null then 'removed_from_invoice' else 'invoice_line_changed' end, h.branch_code,
         (select x.machine from amarsoft_doc_events x where x.trn_type = 'RSL' and x.branch_code = h.branch_code and x.trn_no = h.invoice_no and x.status = 'E'
            and x.at <= h.first_seen_at order by x.at desc limit 1),
         jsonb_build_object('invoice', h.invoice_no, 'old_grams', i->'grams', 'old_amount', i->'amount_dirhams',
           'new_grams', cur.line->'grams', 'new_amount', cur.line->'amount_dirhams', 'customer', coalesce(h.customer, cur.customer))
  from amarsoft_invoice_history h
  cross join lateral jsonb_array_elements(h.items) i
  join amarsoft_invoices a on a.branch_code = h.branch_code and a.invoice_no = h.invoice_no and a.kind = h.kind and not a.is_deleted
  left join lateral (select ai line, a.details->>'customer' customer from jsonb_array_elements(a.items) ai where ai->>'tag' = i->>'tag' limit 1) cur on true
  where h.source in ('previous', 'old_lines', 'old_version') and h.first_seen_at >= since and coalesce(i->>'tag', '') ~ '^\d{6,}$'
    and (cur.line is null or (cur.line->>'grams')::numeric is distinct from (i->>'grams')::numeric
         or (cur.line->>'amount_dirhams')::numeric is distinct from (i->>'amount_dirhams')::numeric)

  union all
  -- (4) رجعت بفاتورة رجوع.
  select i->>'tag', r.sold_at, 'returned', r.branch_code, null,
         jsonb_build_object('invoice', r.invoice_no, 'grams', i->'grams', 'amount', i->'amount_dirhams', 'customer', r.details->>'customer')
  from amarsoft_invoices r cross join lateral jsonb_array_elements(r.items) i
  where r.kind = 'return' and not r.is_deleted and r.sold_at >= since and coalesce(i->>'tag', '') ~ '^\d{6,}$'

  union all
  -- (5) تبدّلت في مخزون أمارسوفت (من 29 نوفمبر 2026) — ما عدا الخروج العادي بالبيع.
  select c.tag, c.at, 'stock_' || c.event, c.branch_code, null, c.changes
  from amarsoft_stock_history c
  where c.at >= since
    and not (c.event = 'changed' and c.changes ? 'in_stock' and (c.changes->'in_stock'->>1)::boolean = false
             and exists (select 1 from amarsoft_invoices a, jsonb_array_elements(a.items) ai
                         where a.kind = 'sale' and not a.is_deleted and ai->>'tag' = c.tag and a.sold_at > c.at - interval '2 days'))

  union all
  -- (6) بلاغات الموظفين.
  select r.tag, r.reported_at, 'reported', r.branch_code, null, jsonb_build_object('by', p.full_name, 'note', r.note)
  from stock_issue_reports r left join profiles p on p.id = r.reported_by
  where r.reported_at >= since;
end $$;
revoke all on function public.stock_recent_changes(int) from public, anon;
grant execute on function public.stock_recent_changes(int) to authenticated;

-- «قطع مختفية»: «مستند إدخالها انمسح» بس لو تاريخ المستند = يوم دخول القطعة (أكيد نفس القطعة)، وإلا «وزنها صفر».
do $do$
declare d text := pg_get_functiondef('public.stock_issues()'::regprocedure);
begin
  d := replace(d, $$when ent.del_at is not null then 'entry_deleted'$$, $$when ent.del_at is not null and ent.doc_date = st.received_on then 'entry_deleted'$$);
  d := replace(d, $$select e.branch_code b, e.trn_no::bigint n, max(e.at) filter (where e.status = 'D') del_at,$$,
                  $$select e.branch_code b, e.trn_no::bigint n, max(e.at) filter (where e.status = 'D') del_at, max(e.trn_date) doc_date,$$);
  execute d;
end $do$;

-- فاتورة انمسحت: هل القطعة تسجّلت في فاتورة ثانية بعدها (تصحيح)؟ لو لا ورجعت للمخزون = مسح بدل فاتورة رجوع.
do $do$
declare d text := pg_get_functiondef('public.stock_recent_changes(int)'::regprocedure);
begin
  d := replace(d, $$'returned', exists (select 1 from amarsoft_invoices r, jsonb_array_elements(r.items) ri where r.kind = 'return' and not r.is_deleted and ri->>'tag' = i->>'tag'))$$,
                  $$'returned', exists (select 1 from amarsoft_invoices r, jsonb_array_elements(r.items) ri where r.kind = 'return' and not r.is_deleted and ri->>'tag' = i->>'tag'),
           'resold', (select jsonb_build_object('invoice', s.invoice_no, 'branch', s.branch_code, 'at', s.sold_at) from amarsoft_invoices s, jsonb_array_elements(s.items) si
                      where s.kind = 'sale' and not s.is_deleted and si->>'tag' = i->>'tag' and s.sold_at >= e.trn_date::timestamptz - interval '1 day'
                        and not (s.branch_code = e.branch_code and s.invoice_no = e.trn_no) order by s.sold_at limit 1))$$);
  if d !~ 'resold' then raise exception 'patch failed'; end if;
  execute d;
end $do$;

-- «سجل القطعة»: نسخ الفواتير القديمة (المنمسحة بالذات) معاها حركاتها — امتى انمسحت، تطبعت قبل، ومن أنهي جهاز.
do $do$
declare d text := pg_get_functiondef('public.stock_tag_history(text)'::regprocedure);
begin
  if d ~ $$'line', i,\s*'events'$$ then return; end if;
  d := replace(d, $$'seen', h.first_seen_at, 'date', h.invoice_date, 'sman', h.sman, 'customer', h.customer, 'net', h.net_dirhams, 'line', i)$$,
                  $$'seen', h.first_seen_at, 'date', h.invoice_date, 'sman', h.sman, 'customer', h.customer, 'net', h.net_dirhams, 'line', i,
        'events', coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.at, 'machine', e.machine) order by e.at)
          from amarsoft_doc_events e where e.branch_code = h.branch_code and e.trn_no = h.invoice_no
            and e.trn_type = case h.kind when 'sale' then 'RSL' else 'SRT' end), '[]'::jsonb))$$);
  execute d;
end $do$;
